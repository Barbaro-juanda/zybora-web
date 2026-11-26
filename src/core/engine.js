import * as THREE from 'three';
import { buildStudioEnvironment } from './studio-env.js';
import { damp } from './ease.js';

/* Renderer, luces, sombra de contacto, bucle, pausa y calidad adaptativa. */
export function createEngine(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.3;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // la sombra solo se recalcula cuando algo se mueve
  renderer.shadowMap.needsUpdate = true;

  const scene = new THREE.Scene();
  const background = new THREE.Color('#3A0A12');
  scene.background = background;
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 80);

  scene.environment = buildStudioEnvironment(renderer);
  scene.environmentIntensity = 1.6;

  /* luces: llave cálida, relleno rosado, dos contraluces (las mismas del archivo de Blender) */
  const key = new THREE.DirectionalLight('#FFE9D6', 4.4);
  key.position.set(2.4, 3.6, 3.2);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -1.4, right: 1.4, top: 1.9, bottom: -1.2, near: 0.5, far: 12 });
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; key.shadow.radius = 5;
  scene.add(key);
  const fill = new THREE.DirectionalLight('#FFC1D6', 0.8); fill.position.set(-3.2, 1.6, 2.2); scene.add(fill);
  const rim = new THREE.DirectionalLight('#FFB487', 1.8); rim.position.set(-1.6, 2.4, -3.4); scene.add(rim);
  const rim2 = new THREE.DirectionalLight('#E3A6FF', 1.0); rim2.position.set(3.0, 1.2, -2.6); scene.add(rim2);

  /* luz cálida dentro de la vitrina */
  [[-0.1, 1.12, 0.12], [-0.1, 0.87, 0.12], [-0.1, 0.62, 0.12]].forEach(([x, y, z]) => {
    const l = new THREE.PointLight('#FFE0C4', 1.5, 1.2, 1.6); l.position.set(x, y, z); scene.add(l);
  });

  /* sombra de contacto: una elipse borrosa bajo la máquina + sombra proyectada suave */
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.ShadowMaterial({ opacity: 0.22, color: 0x3a0a12 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(128, 128, 10, 128, 128, 128);
  grad.addColorStop(0, 'rgba(0,0,0,0.6)'); grad.addColorStop(0.55, 'rgba(0,0,0,0.25)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.45), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0.4 }));
  contact.rotation.x = -Math.PI / 2; contact.position.y = 0.002; contact.position.z = -0.02; scene.add(contact);

  /* bucle */
  const subs = new Set();
  let last = performance.now(), elapsed = 0;
  let running = true;
  const api = {
    renderer, scene, camera, background,
    onFrame(fn) { subs.add(fn); return () => subs.delete(fn); },
    size() { const r = canvas.getBoundingClientRect(); return [Math.max(1, r.width), Math.max(1, r.height)]; },
    resize() {
      const [w, h] = api.size();
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    },
    fps: 60,
  };

  /* --- rendimiento: una sola función de bucle, todo en función de dt, resolución por escalones --- */
  const LADDER = [2, 1.5, 1.25, 1].filter((r) => r <= Math.max(1, window.devicePixelRatio || 1) + 0.001);
  if (!LADDER.length) LADDER.push(1);
  let rung = 0;
  const perf = { hz: 60, budget: 1000 / 60, fps: 0, ms: 0, worst: 0, calls: 0, tris: 0, ratio: LADDER[0], over: 0, under: 0, ring: new Float32Array(120), n: 0 };
  api.perf = perf;
  function setRung(i) {
    rung = Math.max(0, Math.min(LADDER.length - 1, i));
    perf.ratio = LADDER[rung]; renderer.setPixelRatio(perf.ratio); api.resize();
  }
  setRung(0);
  api.detectHz = () => new Promise((res) => {
    const t = []; let prev = performance.now();
    const step = (now) => { t.push(now - prev); prev = now; if (now - t0 < 500) requestAnimationFrame(step); else done(); };
    const t0 = prev;
    const done = () => {
      const d = t.slice(2).sort((a, b) => a - b); const med = d[Math.floor(d.length / 2)] || 16.7;
      const hz = [60, 75, 90, 120, 144, 165].reduce((best, h) => (Math.abs(1000 / h - med) < Math.abs(1000 / best - med) ? h : best), 60);
      perf.hz = hz; perf.budget = 1000 / hz; res(hz);
    };
    requestAnimationFrame(step);
  });

  function loop() {
    if (!running) return;
    const now = performance.now();
    const frameMs = now - last;
    const dt = Math.min(frameMs / 1000, 0.05); last = now; elapsed += dt;
    const t = elapsed;
    subs.forEach((fn) => fn(dt, t));
    renderer.render(scene, camera);

    /* medición */
    perf.ring[perf.n++ % 120] = frameMs;
    if (perf.n % 15 === 0) {
      let sum = 0, worst = 0; const m = Math.min(perf.n, 120);
      for (let i = 0; i < m; i++) { sum += perf.ring[i]; if (perf.ring[i] > worst) worst = perf.ring[i]; }
      perf.ms = sum / m; perf.worst = worst; perf.fps = 1000 / perf.ms;
      perf.calls = renderer.info.render.calls; perf.tris = renderer.info.render.triangles;
    }
    /* escalera 2.0 → 1.5 → 1.25 → 1.0: baja tras 30 cuadros seguidos fuera de presupuesto; sube solo con margen estable (5 s) */
    if (frameMs > perf.budget * 1.4) { perf.over++; perf.under = 0; } else if (frameMs < perf.budget * 1.12) { perf.under++; perf.over = 0; } else { perf.over = 0; }
    if (perf.over >= 30 && rung < LADDER.length - 1) { setRung(rung + 1); perf.over = 0; perf.under = 0; }
    else if (perf.under >= perf.hz * 5 && rung > 0) { setRung(rung - 1); perf.under = 0; }
    if (!api.external) requestAnimationFrame(loop);
  }
  /* external = true: otro reloj (gsap.ticker) llama a api.tick(); así hay un solo requestAnimationFrame */
  api.external = false;
  api.tick = loop;
  api.start = () => { running = true; last = performance.now(); if (!api.external) requestAnimationFrame(loop); };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) running = false;
    else if (!running) { running = true; last = performance.now(); if (!api.external) requestAnimationFrame(loop); }
  });
  window.addEventListener('resize', api.resize);
  api.resize();
  api.setTransparent = (on) => { scene.background = on ? null : background; };
  api.lerpBackground = (target, dt, k = 4) => background.lerp(target, damp(dt, k));
  return api;
}

import * as THREE from 'three';
import { ease, lerp, clamp, damp, reduceMotion } from './ease.js';

/* Dirige la cámara: poses fijas por escena, transiciones de ~1 s con la curva de la marca,
   giro con inercia (arrastrar) que vuelve a la pose, zoom con límites y modo exploración. */
const FOV = 28;
const T = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const KEYS = ['az', 'el', 'dist', 'tx', 'ty', 'tz', 'sx', 'sy'];

export function createDirector(engine, machine, { onPick, onHover } = {}) {
  const { camera, renderer } = engine;
  const canvas = renderer.domElement;
  const cam = { az: 34, el: 7, dist: 3.4, tx: 0, ty: 0.62, tz: 0, sx: 0, sy: 0 };
  let from = { ...cam }, to = { ...cam }, t0 = 0, dur = 0;
  let pose = null;
  const user = { yaw: 0, pitch: 0, vyaw: 0, vpitch: 0, zoom: 1, drag: false, last: 0, moved: 0, gestured: false };
  const state = { explore: false, idleSpin: 0, onGesture: null, lock: false, noDrag: false, wheelZoom: true };

  const MH = machine.size.y || 1.29, MW = Math.max(machine.size.x, 0.9), MD = Math.max(machine.size.z, 0.75);
  const MCY = machine.center.y || 0.64;

  /* Convierte una pose "de autor" en números de cámara según el formato de la pantalla.
     fill = qué fracción del alto ocupa la máquina; side = en qué lado queda la máquina. */
  function resolve(p) {
    const [w, h] = engine.size();
    const aspect = w / h;
    const stack = aspect < 1.1 || w < 760;
    const band = h < window.innerHeight * 0.7;   // modo web en celular: el canvas es solo la franja de arriba
    const fill = band ? 0.74 : (stack ? p.fillStack ?? 0.32 : p.fill ?? 0.72);
    const az = THREE.MathUtils.degToRad(p.az ?? 0);
    const ext = MW * Math.abs(Math.cos(az)) + MD * Math.abs(Math.sin(az)) + 0.12;
    const hFov = 2 * Math.atan(T * aspect);
    const col = stack ? 0.86 : (p.side === 'center' ? 0.62 : 0.46);
    const dH = (MH * 1.08) / (2 * T * fill);
    const dW = ext / (2 * Math.tan(hFov / 2) * col);
    let sx = 0, sy = 0;
    if (stack) sy = band ? 0 : (p.sy ?? 0.24);
    else {
      sy = p.sy ?? 0;
      if (p.side === 'right') sx = -0.235;   // texto a la derecha → máquina a la izquierda
      else if (p.side === 'left') sx = 0.235; // texto a la izquierda → máquina a la derecha
    }
    const tgt = p.target || [0, MCY, 0];
    return { az: p.az ?? 0, el: p.el ?? 5, dist: Math.max(dH, dW) * (p.zoom ?? 1), tx: tgt[0], ty: tgt[1], tz: tgt[2], sx, sy };
  }

  function goTo(p, seconds = 1.0) {
    if (state.lock) { pose = p; return; }
    pose = p;
    to = resolve(p);
    from = { ...cam };
    t0 = performance.now();
    dur = reduceMotion() ? 0 : seconds * 1000;
    state.idleSpin = p.spin ?? 0;
    if (dur === 0) Object.assign(cam, to);
  }
  window.addEventListener('resize', () => { if (pose) { to = resolve(pose); if (performance.now() - t0 > dur) Object.assign(cam, to); } });

  /* ---------- entrada del usuario ---------- */
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function pickAt(x, y) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(machine.pickables, false)[0];
    if (!hit) return null;
    const m = /([ABC][1-6])/.exec(hit.object.name.replace(/^(prod|spiral_hub|spiral|slot)_/, ''));
    return m ? m[1] : null;
  }
  let down = null, pointers = new Map(), pinch0 = 0, zoom0 = 1;
  canvas.addEventListener('pointerdown', (e) => {
    if (state.noDrag) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); zoom0 = user.zoom; }
    user.drag = true; user.moved = 0; down = { x: e.clientX, y: e.clientY };
    canvas.classList.add('drag');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch0 > 0) user.zoom = clamp(zoom0 * (pinch0 / d), 0.4, 1.5);
      user.moved += 10; markGesture();
      return;
    }
    if (user.drag) {
      const dx = e.movementX || 0, dy = e.movementY || 0;
      user.moved += Math.abs(dx) + Math.abs(dy);
      user.yaw += dx * 0.0062; user.pitch = clamp(user.pitch + dy * 0.0036, state.explore ? -0.9 : -0.32, state.explore ? 1.2 : 0.4);
      user.vyaw = clamp(dx * 0.0062 * 60, -5, 5); user.last = performance.now();
      if (user.moved > 6) markGesture();
    } else {
      const id = pickAt(e.clientX, e.clientY);
      canvas.classList.toggle('hot', !!id);
      onHover?.(id, e.clientX, e.clientY);
    }
  });
  const up = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch0 = 0;
    if (!user.drag) return;
    const click = user.moved < 6;
    user.drag = pointers.size > 0; user.last = performance.now();
    canvas.classList.remove('drag');
    if (click) { const id = pickAt(e.clientX, e.clientY); if (id) onPick?.(id); }
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', () => onHover?.(null));
  canvas.addEventListener('wheel', (e) => {
    if (state.noDrag || !state.wheelZoom) return;
    e.preventDefault();
    user.zoom = clamp(user.zoom * (1 + e.deltaY * 0.0012), 0.4, 1.5);
    user.last = performance.now(); markGesture();
  }, { passive: false });
  function markGesture() { if (!user.gestured) { user.gestured = true; state.onGesture?.(); } }

  /* ---------- cuadro a cuadro ---------- */
  function update(dt) {
    if (dur > 0) {
      const k = clamp((performance.now() - t0) / dur, 0, 1);
      const e = ease(k);
      KEYS.forEach((key) => { cam[key] = lerp(from[key], to[key], e); });
      if (k >= 1) dur = 0;
    }
    const idle = performance.now() - user.last > 3000;
    if (!user.drag) {
      user.yaw += user.vyaw * dt; user.vyaw *= 1 - damp(dt, 3.2);
      if (!state.explore && idle) {
        const b = damp(dt, 1.2);
        user.yaw -= user.yaw * b; user.pitch -= user.pitch * b; user.zoom += (1 - user.zoom) * b;
      }
    }
    if (state.idleSpin && !reduceMotion() && !user.drag && (idle || !user.gestured)) user.yaw += state.idleSpin * dt;

    const az = THREE.MathUtils.degToRad(cam.az) + user.yaw;
    const el = THREE.MathUtils.degToRad(cam.el) + user.pitch;
    const d = cam.dist * user.zoom;
    camera.position.set(
      cam.tx + d * Math.sin(az) * Math.cos(el),
      cam.ty + d * Math.sin(el),
      cam.tz + d * Math.cos(az) * Math.cos(el));
    camera.lookAt(cam.tx, cam.ty, cam.tz);
    const [W, H] = engine.size();
    camera.setViewOffset(W, H, -cam.sx * W, cam.sy * H, W, H);
  }
  engine.onFrame(update);

  const ray2 = new THREE.Raycaster(), ndc2 = new THREE.Vector2();
  function raycast(x, y, objects) {
    const r = canvas.getBoundingClientRect();
    ndc2.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    ray2.setFromCamera(ndc2, camera);
    return ray2.intersectObjects(objects, false)[0] || null;
  }

  /* modo scroll: la cámara se calcula entre dos poses según el avance k (0 a 1), sin tiempos propios */
  function setCam(o) { Object.assign(cam, o); dur = 0; }
  function scrubPose(a, b, k) {
    const A = resolve(a), B = resolve(b);
    KEYS.forEach((key) => { cam[key] = lerp(A[key], B[key], k); });
    dur = 0; pose = k < 0.5 ? a : b;
  }

  return {
    goTo, state, user, cam, pickAt, raycast, canvas, resolve, scrubPose, setCam,
    setExplore(on) { state.explore = on; if (!on) { user.last = 0; } },
    /* acerca la cámara a un punto 3D exacto (por ejemplo el panel de pago) sin perder la columna de texto */
    focusAt(target, { dist = 0.8, az = 8, el = 2, seconds = 1.0 } = {}) {
      if (state.lock) return;
      const base = pose ? resolve(pose) : { sx: 0, sy: 0 };
      const [w, h] = engine.size();
      const k = (w / h < 1.1 || w < 760) ? 1.5 : 1;
      from = { ...cam };
      to = { az, el, dist: dist * k, tx: target.x, ty: target.y, tz: target.z, sx: base.sx, sy: base.sy };
      t0 = performance.now();
      dur = reduceMotion() ? 0 : seconds * 1000;
      if (dur === 0) Object.assign(cam, to);
    },
    /* la cámara se acerca a un punto (por ejemplo un espacio de la vitrina) sin perder la columna de texto */
    focus(point, { dist = 1.7, az = 6, el = 3, seconds = 0.9 } = {}) {
      if (state.lock) return;
      const base = pose ? resolve(pose) : { sx: 0, sy: 0 };
      const [w, h] = engine.size();
      const k = (w / h < 1.1 || w < 760) ? 1.35 : 1;
      from = { ...cam };
      to = { az, el, dist: dist * k, tx: point.x * 0.7, ty: point.y - 0.1, tz: 0.1, sx: base.sx, sy: base.sy };
      t0 = performance.now();
      dur = reduceMotion() ? 0 : seconds * 1000;
      if (dur === 0) Object.assign(cam, to);
    },
  };
}

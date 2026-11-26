import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const SLOT_RE = /^(?:prod|spiral|spiral_hub|slot)_([ABC][1-6])(?:_|$)/;
export const slotOf = (name) => { const m = SLOT_RE.exec(name || ''); return m ? m[1] : null; };

/* Fusiona las mallas fijas de cada grupo por material: menos llamadas de dibujo, mismo aspecto.
   No toca lo animado, el vidrio ni los nodos que otras partes buscan por nombre. */
const PROTEGIDOS = new Set(['marquee', 'terminal_housing', 'keypad_housing', 'vitrina_glass', 'screen_display', 'side_screen', 'dispense_flap', 'reader_screen', 'lcd_display', 'hero_display']);
function mergeStatic(root, clips) {
  const animated = new Set();
  Object.values(clips).forEach((c) => c.tracks.forEach((t) => animated.add(t.name.split('.')[0])));
  root.updateMatrixWorld(true);
  const buckets = new Map();
  root.traverse((o) => {
    if (!o.isMesh || Array.isArray(o.material) || o.material.transmission > 0) return;
    let grp = null;
    for (let p = o; p; p = p.parent) {
      if (p.name?.startsWith('grp_')) { grp = p; break; }
      if (animated.has(p.name) || PROTEGIDOS.has(p.name)) return;
    }
    if (!grp) return;
    const key = `${grp.uuid}|${o.material.uuid}`;
    if (!buckets.has(key)) buckets.set(key, { grp, material: o.material, meshes: [] });
    buckets.get(key).meshes.push(o);
  });
  let merged = 0;
  buckets.forEach(({ grp, material, meshes }) => {
    if (meshes.length < 2) return;
    const inv = grp.matrixWorld.clone().invert();
    const geos = meshes.map((m) => {
      const g = m.geometry.clone();
      g.applyMatrix4(inv.clone().multiply(m.matrixWorld));
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      if (!g.attributes.normal) g.computeVertexNormals();
      return g.index ? g.toNonIndexed() : g;
    });
    const geo = mergeGeometries(geos, false);
    if (!geo) return;
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = `${grp.name}_fusion`;
    grp.add(mesh);
    meshes.forEach((m) => { m.parent?.remove(m); m.geometry.dispose(); });
    merged += meshes.length;
  });
  return merged;
}

/* Carga el GLB y expone lo que necesitan las escenas: reproducir clips, restaurar la pose,
   puntos de interés y objetos "tocables". No cambia colores ni materiales. */
export async function loadMachine(engine, url, onProgress) {
  const gltf = await new Promise((res, rej) => new GLTFLoader().load(url, res,
    (e) => e.total && onProgress?.(e.loaded / e.total), rej));

  const root = gltf.scene;
  const pickables = [];
  const byName = new Map();
  const rest = new Map();

  /* correcciones de posición (antes de guardar la pose de reposo): el rótulo "mini skincare · 24/7"
     quedaba tapado por la ranura de billetes */
  const AJUSTES = { txt_panel_label: [0, -0.016, 0.004] };
  root.traverse((o) => { const a = AJUSTES[o.name]; if (a) o.position.add(new THREE.Vector3(...a)); });
  root.traverse((o) => {
    byName.set(o.name, o);
    rest.set(o, { p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() });
    if (!o.isMesh) return;
    const m = o.material;
    o.castShadow = !(m.transmission > 0);
    o.receiveShadow = true;
    if (slotOf(o.name)) pickables.push(o);
  });
  engine.scene.add(root);
  root.updateMatrixWorld(true);

  const mixer = new THREE.AnimationMixer(root);
  const clips = {};
  /* cada clip empieza en 0 s: se resta el primer instante de todas sus pistas */
  gltf.animations.forEach((c) => {
    const start = Math.min(...c.tracks.map((t) => t.times[0]));
    if (start > 0.01) {
      /* varias pistas comparten el mismo arreglo de tiempos: se resta una sola vez por arreglo */
      new Set(c.tracks.map((t) => t.times)).forEach((arr) => { for (let i = 0; i < arr.length; i++) arr[i] -= start; });
      c.resetDuration();
    }
    clips[c.name] = c;
  });
  const fusionadas = new URLSearchParams(location.search).has('nomerge') ? 0 : mergeStatic(root, clips);
  const allMeshes = [];
  root.traverse((o) => { if (o.isMesh) allMeshes.push(o); });
  root.traverse((o) => { byName.set(o.name, o); });

  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());

  const api = {
    root, pickables, clips, box, size, center, fusionadas,
    busy: false,
    node: (n) => byName.get(n),
    worldPos(name, out = new THREE.Vector3()) {
      const o = byName.get(name);
      if (!o) return null;
      root.updateMatrixWorld(true);
      return new THREE.Box3().setFromObject(o).getCenter(out);
    },
    slotPos(id) {
      const o = byName.get(`slot_${id}`);
      return o ? o.getWorldPosition(new THREE.Vector3()) : null;
    },
    resetPose() {
      rest.forEach((r, o) => { o.position.copy(r.p); o.quaternion.copy(r.q); o.scale.copy(r.s); });
      root.updateMatrixWorld(true);
    },
    stop() { mixer.stopAllAction(); api._scrubs?.clear(); api.resetPose(); api.busy = false; engine.renderer.shadowMap.needsUpdate = true; },
    play(name, { speed = 1, loop = false, onDone, clamp = false } = {}) {
      const clip = clips[name];
      if (!clip) return null;
      mixer.stopAllAction();
      api.resetPose();
      const a = mixer.clipAction(clip);
      a.reset();
      a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
      a.clampWhenFinished = clamp;
      a.timeScale = speed;
      if (speed < 0) a.time = clip.duration;
      a.play();
      api.busy = true;
      const done = (e) => {
        if (e.action !== a) return;
        mixer.removeEventListener('finished', done);
        api.busy = false;
        engine.renderer.shadowMap.needsUpdate = true;
        onDone?.();
      };
      mixer.addEventListener('finished', done);
      return a;
    },
    /* dispensa un espacio; al terminar vuelve todo a su pose de reposo */
    dispense(id, { speed = 1.35, onDone } = {}) {
      return api.play(`dispense_${id}`, { speed, onDone: () => { api.stop(); onDone?.(); } });
    },
    /* vista explosionada: las partes se separan y se quedan así; al revés, se arma */
    explode(onDone) { return api.play('explode', { speed: 1, clamp: true, onDone }); },
    assemble(onDone) { return api.play('explode', { speed: -1.6, onDone: () => { api.stop(); onDone?.(); } }); },
    /* animaciones controladas por el scroll: varios clips a la vez (cada uno mueve nodos distintos) */
    _scrubs: new Map(),
    scrubSet(map) {
      if (api.busy) return;
      for (const [name, f] of map) {
        const clip = clips[name]; if (!clip) continue;
        let a = api._scrubs.get(name);
        if (!a) { a = mixer.clipAction(clip); a.reset(); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.play(); a.paused = true; api._scrubs.set(name, a); }
        a.time = Math.min(Math.max(f, 0), 1) * clip.duration * 0.999;
      }
      for (const [name, a] of [...api._scrubs]) if (!map.has(name)) { a.stop(); api._scrubs.delete(name); }
      mixer.update(0);
      engine.renderer.shadowMap.needsUpdate = true;
    },
    scrub(name, f) { api.scrubSet(new Map([[name, f]])); },
    scrubStop() { if (api._scrubs.size) { mixer.stopAllAction(); api.resetPose(); api._scrubs.clear(); engine.renderer.shadowMap.needsUpdate = true; } },
    get groups() { return root.children.filter((o) => o.name.startsWith('grp_')).map((o) => o.name); },
    groupOf(obj) { for (let o = obj; o; o = o.parent) if (o.name?.startsWith('grp_')) return o.name; return null; },
    allMeshes,
    update(dt) { mixer.update(dt); if (api.busy) engine.renderer.shadowMap.needsUpdate = true; },
  };
  engine.onFrame((dt) => api.update(dt));
  engine.renderer.shadowMap.needsUpdate = true;
  return api;
}

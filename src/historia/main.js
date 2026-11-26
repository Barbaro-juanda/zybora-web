import '@fontsource-variable/bodoni-moda';
import '@fontsource-variable/instrument-sans';
import '../styles/tokens.css';
import './historia.css';
import './survey.js';
import * as THREE from 'three';
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { createEngine } from '../core/engine.js';
import { loadMachine } from '../core/machine.js';

/* ---------- 5 escenas (en unidades de vh de scroll) ----------
   Cada escena dura 150–200 vh y entre una y otra hay ~50 vh de pausa donde la máquina solo respira. */
const ESC = [[0, 150], [200, 380], [430, 610], [660, 840], [890, 1090]];
const TOTAL = 1190;
const PRODUCTO = 'A1'; // el que cae en la escena 5
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s) => document.querySelector(s);
const pow3 = gsap.parseEase('power3.inOut');
const pow2 = gsap.parseEase('power2.inOut');

/* progreso del clip `explode` (0–1) según el scroll; las ventanas de cada grupo vienen en partes_v18.json
   pantalla .00–.22 · pago .28–.50 · vidrio .56–.68 · productos .62–.84 · entrega .86–1.0 */
// Cada pieza sale y vuelve a su lugar antes de que comience la siguiente escena.
const MOTION = {
  pantalla: [[235, 0], [330, 0.22], [365, 0.22], [425, 0]],
  pago: [[465, 0.28], [550, 0.50], [590, 0.50], [645, 0.28]],
  vidrio: [[695, 0.56], [770, 0.68], [840, 0.68], [890, 0.56]],
  productos: [[695, 0.62], [800, 0.84], [840, 0.84], [890, 0.62]],
};
const DISPENSE = [925, 1065]; // escena 5: el producto cae

function sample(keys, p, def = 0) {
  if (p <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i += 2) {
    const [a, va] = keys[i], [b, vb] = keys[i + 1];
    if (p >= a && p <= b) return va + (vb - va) * pow2((p - a) / (b - a));
    const nxt = keys[i + 2];
    if (nxt && p > b && p < nxt[0]) return vb;
  }
  return keys[keys.length - 1][1];
}

/* ---------- textos: una frase, palabra por palabra ---------- */
document.querySelectorAll('.frase').forEach((el) => {
  el.setAttribute('aria-label', el.dataset.f);
  el.innerHTML = el.dataset.f.split(' ').map((w, i) => `<span class="w" aria-hidden="true"><span style="--i:${i}">${w}</span></span>`).join(' ').replace(/> </g, '><');
});
const escEls = [...document.querySelectorAll('.esc')];

/* ---------- carga ---------- */
const fill = $('#loader-fill'), bar = $('.loader-bar');
const setProg = (p) => { const v = Math.round(Math.min(1, p) * 100); fill.style.width = v + '%'; bar.setAttribute('aria-valuenow', v); };

const engine = createEngine($('#gl'));
engine.setTransparent(true);
engine.external = true;

let machine = null;
for (const f of ['zybora_maquina_v18_corregida.glb']) {
  try { machine = await loadMachine(engine, `${import.meta.env.BASE_URL}models/${f}`, setProg); break; } catch (e) { console.warn('GLB', f, e); }
}
if (!machine) throw new Error('sin modelo');
// Reduce únicamente el desplazamiento de la pantalla, sin alterar los demás grupos.
const screenTrack = machine.clips.explode?.tracks.find((track) => track.name === 'grp_pantalla.position');
if (screenTrack) {
  const start = Array.from(screenTrack.values.slice(0, 3));
  for (let i = 0; i < screenTrack.values.length; i++) {
    const axis = i % 3;
    screenTrack.values[i] = start[axis] + (screenTrack.values[i] - start[axis]) * 0.55;
  }
}
// Los productos se acercan sin salir demasiado de la vitrina.
const productTrack = machine.clips.explode?.tracks.find((track) => track.name === 'grp_productos.position');
if (productTrack) {
  const start = Array.from(productTrack.values.slice(0, 3));
  for (let i = 0; i < productTrack.values.length; i++) {
    const axis = i % 3;
    productTrack.values[i] = start[axis] + (productTrack.values[i] - start[axis]) * 0.35;
  }
}
// Se separan las pistas del clip original para controlar cada pieza de forma independiente.
for (const name of Object.keys(MOTION)) {
  const source = machine.clips.explode;
  const tracks = source.tracks.filter((track) => track.name.startsWith(`grp_${name}.`));
  if (!tracks.length) throw new Error(`Falta la animación de ${name}`);
  machine.clips[`pieza_${name}`] = new THREE.AnimationClip(`pieza_${name}`, source.duration, tracks);
}
await document.fonts.ready;
await Promise.race([engine.detectHz(), new Promise((r) => setTimeout(r, 1500))]);

/* ---------- puntos de la máquina (se miden una vez) ---------- */
const box = machine.box, size = machine.size;
const MH = size.y, cx = machine.center.x, cy = machine.center.y, cz = machine.center.z;
function groupCenter(name, e) {
  const g = machine.node(name); if (!g) return new THREE.Vector3(cx, cy, cz);
  machine.scrubSet(new Map([['explode', e]]));
  const c = new THREE.Box3().setFromObject(g).getCenter(new THREE.Vector3());
  machine.scrubStop();
  return c;
}
const rest = (n) => machine.worldPos(n) || new THREE.Vector3(cx, cy, cz);
const mid = (a, b) => a.clone().lerp(b, 0.5);
const pPantalla = mid(rest('grp_pantalla'), groupCenter('grp_pantalla', 0.22));
const pPago = mid(rest('grp_pago'), groupCenter('grp_pago', 0.5));
const pProd = mid(rest('grp_productos'), groupCenter('grp_productos', 0.84));
const pBandeja = rest('dispense_tray');
window.__pts = { pPantalla, pPago, pProd, pBandeja };

/* ---------- cámara: poses por escena y spline entre ellas ----------
   az/el en grados; d = distancia (m); t = punto al que mira; sx = desplazamiento horizontal (fracción del ancho) */
const T = Math.tan(THREE.MathUtils.degToRad(engine.camera.fov / 2));
const D0 = (MH * 1.1) / (2 * T * 0.7);   // distancia para ver la máquina entera al 70 % del alto
const v = (p, dy = 0) => [p.x, p.y + dy, p.z];
/* fotogramas clave de cámara: [vh de scroll, pose]. La cámara nunca se queda quieta: durante cada escena
   se mueve (órbita + acercamiento) acompañando la pieza que sale, y entre escenas sigue la misma curva. */
const kf = (p, az, el, d, t, sx, sy = 0) => ({ p, az, el, d: D0 * d, tx: t[0], ty: t[1], tz: t[2], sx, sy });
const C = [cx, cy - 0.02, cz];
const KF = [
  kf(0, 26, 5, 1.0, C, 0, 0.04),
  kf(150, 38, 7, 0.94, C, 0, 0.04),
  kf(240, -22, 6, 1.05, [cx - 0.1, cy - 0.04, cz], -0.16),
  kf(345, -70, 9, 1.08, [cx - 0.1, cy - 0.04, cz], -0.13),
  kf(385, -64, 8, 1.08, [cx - 0.1, cy - 0.04, cz], -0.13),
  kf(455, -8, 4, 1.3, [cx + 0.3, pPago.y - 0.2, cz + 0.1], 0.1),
  kf(575, 34, 3, 1.05, [cx + 0.3, pPago.y - 0.2, cz + 0.1], 0.12),
  kf(615, 30, 3, 1.1, [cx + 0.3, pPago.y - 0.2, cz + 0.1], 0.12),
  kf(690, 5, 3, 1.2, [cx, cy - 0.04, cz], 0.18),
  kf(805, 0, 3, 1.0, [cx, cy - 0.04, cz + 0.08], 0.18),
  kf(845, 0, 3, 1.05, [cx, cy - 0.04, cz + 0.08], 0.18),
  kf(905, 0, 3, 1.15, [cx, cy - 0.1, cz], -0.25),
  kf(1010, 10, 5, 1.08, [cx, cy - 0.24, cz + 0.1], -0.2),
  kf(1090, 8, 5, 1.1, [cx, cy - 0.22, cz + 0.1], -0.2),
  kf(1190, 8, 5, 1.05, C, 0.25),
];
const KEYS = ['az', 'el', 'd', 'tx', 'ty', 'tz', 'sx', 'sy'];
const cr = (p0, p1, p2, p3, t) => 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
function camAt(p) {
  let i = 0;
  while (i < KF.length - 2 && p > KF[i + 1].p) i++;
  const A = KF[i], B = KF[i + 1];
  const t = Math.min(Math.max((p - A.p) / (B.p - A.p), 0), 1);
  const o = {};
  KEYS.forEach((k) => { o[k] = cr(KF[Math.max(i - 1, 0)][k], A[k], B[k], KF[Math.min(i + 2, KF.length - 1)][k], t); });
  return o;
}

/* ---------- scroll: Lenis + gsap.ticker (un solo requestAnimationFrame) ---------- */
const lenis = new Lenis({ lerp: reduce ? 1 : 0.07, wheelMultiplier: 0.9, smoothWheel: true, autoRaf: false });
gsap.ticker.lagSmoothing(0);
let ps = 0;                         // progreso suavizado (en vh)
const vh = () => window.innerHeight;
const mobileQuery = matchMedia('(max-width: 760px)');
const mobileStops = [0, 345, 560, 800, 1030, 1190];
let mobileStep = 0;
const nav = $('#mobile-nav'), prev = $('#story-prev'), next = $('#story-next'), count = $('#story-count');
function syncMobile() {
  const mobile = mobileQuery.matches;
  document.body.classList.toggle('mobile-story', mobile && mobileStep < 5);
  document.body.classList.toggle('mobile-survey', mobile && mobileStep === 5);
  nav.hidden = !mobile || mobileStep === 5;
  prev.disabled = mobileStep === 0;
  count.textContent = `${Math.min(mobileStep + 1, 5)} de 5`;
  next.setAttribute('aria-label', mobileStep === 4 ? 'Ir a la encuesta' : 'Escena siguiente');
  if (mobile) { lenis.scrollTo(0, { immediate: true }); window.scrollTo(0, 0); }
}
prev.addEventListener('click', () => { mobileStep = Math.max(0, mobileStep - 1); syncMobile(); });
next.addEventListener('click', () => { mobileStep = Math.min(5, mobileStep + 1); syncMobile(); if (mobileStep === 5) $('#survey-title').focus({ preventScroll: true }); });
$('#return-story').addEventListener('click', () => { mobileStep = 4; syncMobile(); next.focus(); });
mobileQuery.addEventListener('change', () => { mobileStep = 0; syncMobile(); });
syncMobile();
const wanted = () => mobileQuery.matches ? mobileStops[mobileStep] : (lenis.scroll / vh()) * 100;
const K = reduce ? 40 : 5;          // equivale a lerp 0.08 por cuadro a 60 Hz, pero con dt
let active = -1;
const camera = engine.camera;
const [bobX] = [0];
const hint = $('#hint');
const dbg = $('#dbg');
let lastMotion = '';

function frame(dt, t) {
  const target = Math.min(wanted(), TOTAL);
  ps += (target - ps) * (1 - Math.exp(-dt * K));
  if (Math.abs(target - ps) < 0.01) ps = target;

  /* escena activa (texto) */
  let a = -1;
  ESC.forEach(([s, e], i) => { if (ps >= s + (i === 0 ? -1 : 28) && ps <= e - (i === ESC.length - 1 ? -10 : 24)) a = i; });
  if (a !== active) { active = a; escEls.forEach((el, i) => el.classList.toggle('on', i === a)); hint.classList.toggle('off', ps > 20); }
  document.documentElement.style.setProperty('--px', (50 - camAt(ps).sx * 100 + 20) + '%');

  /* la máquina: explode y dispense, siempre suavizados */
  const positions = Object.fromEntries(Object.entries(MOTION).map(([name, keys]) => [name, sample(keys, ps)]));
  const dsp = ps > 1090 ? 0 : Math.min(Math.max((ps - DISPENSE[0]) / (DISPENSE[1] - DISPENSE[0]), 0), 1);
  const signature = [...Object.values(positions), dsp].map((n) => n.toFixed(4)).join(',');
  if (signature !== lastMotion) {
    lastMotion = signature;
    const m = new Map();
    for (const [name, value] of Object.entries(positions)) {
      const rest = MOTION[name][0][1];
      if (value > rest + 0.0001) m.set(`pieza_${name}`, value);
    }
    if (dsp > 0.001) m.set(`dispense_${PRODUCTO}`, dsp);
    if (m.size) machine.scrubSet(m); else machine.scrubStop();
  }

  // En la escena de productos se ocultan el vidrio y su marco para despejar la vista.
  const glass = machine.node('grp_vidrio');
  const showGlass = ps < 660 || ps >= 890;
  if (glass && glass.visible !== showGlass) {
    glass.visible = showGlass;
    engine.renderer.shadowMap.needsUpdate = true;
  }

  /* cámara */
  const c = camAt(ps);
  const [W, H] = engine.size();
  const stack = W / H < 1.1 || W < 760;
  const k = stack ? 1.55 : 1;
  const breathe = reduce ? 0 : 1;
  const pause = ESC.some(([, en], i) => i < ESC.length - 1 && ps > en + 10 && ps < ESC[i + 1][0] - 10) ? 1 : 0.45;
  const az = THREE.MathUtils.degToRad(c.az + Math.sin(t * 0.45) * 1.6 * pause * breathe * (ps < 1180 ? 1 : 0));
  const el = THREE.MathUtils.degToRad(c.el + Math.sin(t * 0.33 + 1) * 0.5 * pause * breathe * (ps < 1180 ? 1 : 0));
  const d = c.d * k;
  camera.position.set(c.tx + d * Math.sin(az) * Math.cos(el), c.ty + d * Math.sin(el), c.tz + d * Math.cos(az) * Math.cos(el));
  camera.lookAt(c.tx, c.ty, c.tz);
  const sx = stack ? 0 : c.sx, sy = stack ? (ps > 1100 ? 0.31 : 0.2) : c.sy;
  camera.setViewOffset(W, H, -sx * W, sy * H, W, H);

  if (!dbg.hidden) {
    const p = engine.perf;
    dbg.textContent = `Hz ${p.hz}  fps ${p.fps.toFixed(0)}  ${p.ms.toFixed(1)} ms\npeor ${p.worst.toFixed(1)} ms  escala x${p.ratio}\nllamadas ${p.calls}  tri ${(p.tris / 1000).toFixed(0)}k\nscroll ${ps.toFixed(0)} vh  escena ${active + 1}`;
  }
}
engine.onFrame(frame);
gsap.ticker.add((time) => { lenis.raf(time * 1000); engine.tick(); });
addEventListener('keydown', (ev) => { if (ev.key === 'g' || ev.key === 'G') dbg.hidden = !dbg.hidden; });
addEventListener('resize', () => engine.resize());
document.documentElement.classList.add('lenis');

try { await engine.renderer.compileAsync(engine.scene, engine.camera); } catch (e) { /* no pasa nada */ }
engine.start();
$('#loader').classList.add('done');

/* medición: recorre todo el scroll a velocidad constante y devuelve fps promedio y mínimo */
window.__zy = {
  engine, machine, lenis, camAt,
  go: (vhPos) => { lenis.scrollTo(vhPos * vh() / 100, { immediate: true }); },
  bench(seconds = 60) {
    return new Promise((res) => {
      const ms = []; let last = performance.now(); const t0 = last;
      const off = engine.onFrame(() => { const n = performance.now(); ms.push(n - last); last = n; });
      lenis.scrollTo(0, { immediate: true });
      const step = () => {
        const f = (performance.now() - t0) / (seconds * 1000);
        if (f >= 1) { off(); const s = ms.slice(5); const sum = s.reduce((a, b) => a + b, 0); const sorted = [...s].sort((a, b) => a - b);
          res({ frames: s.length, fpsProm: +(1000 * s.length / sum).toFixed(1), fpsMin: +(1000 / sorted[sorted.length - 1]).toFixed(1), p99ms: +sorted[Math.floor(sorted.length * 0.99)].toFixed(1), peorMs: +sorted[sorted.length - 1].toFixed(1), hz: engine.perf.hz, escala: engine.perf.ratio }); return; }
        lenis.scrollTo(f * TOTAL * vh() / 100, { immediate: true });
        setTimeout(step, 30);
      };
      step();
    });
  },
};

import '@fontsource-variable/bodoni-moda';
import '@fontsource-variable/instrument-sans';
import '../styles/tokens.css';
import './explorar.css';
import * as THREE from 'three';
import Lenis from 'lenis';

import { createEngine } from '../core/engine.js';
import { loadMachine } from '../core/machine.js';
import { createDirector } from '../core/director.js';
import { ease, lerp, clamp, damp, reduceMotion } from '../core/ease.js';
import { loadCatalogo } from '../data/catalogo.js';
import { NOMBRES } from '../data/productos.js';
import pago from '../scenes/06-pago.js';
import escenasCfg from '../data/escenas.json';
import { Kinetic, decipher, skewFromVelocity, breathe, magnetic } from './kinetic.js';
import { PIEZAS, ORDEN, HOTSPOTS, RUTAS, MINI, AVISO_INTERIOR } from './piezas.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const hex = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const mixHex = (a, b, k) => { const A = hex(a), B = hex(b); return `rgb(${Math.round(lerp(A[0], B[0], k))},${Math.round(lerp(A[1], B[1], k))},${Math.round(lerp(A[2], B[2], k))})`; };
const BASE = import.meta.env.BASE_URL;
/* Contacto: solo se muestra si se define aquí (por ahora no hay destino y no se muestra nada). */
const CONTACTO_CORREO = '';

/* ------------------------------------------------------------------ carga */
const loaderFill = $('#loader-fill'), loaderNote = $('#loader-note'), loaderBar = $('.loader-bar');
const setProgress = (p) => { const pct = Math.round(Math.min(1, p) * 100); loaderFill.style.width = pct + '%'; loaderBar.setAttribute('aria-valuenow', pct); loaderNote.textContent = `Cargando la máquina ${pct}%`; };
setProgress(0);
const gl = $('#gl');
const engine = createEngine(gl);
engine.setTransparent(true);
const hzPromise = engine.detectHz();
let machine;
const glbs = ['zybora_maquina_v17.glb', 'zybora_maquina_v16.glb'];
for (const f of glbs) {
  try { machine = await loadMachine(engine, `${BASE}models/${f}`, (p) => setProgress(p * 0.9)); break; } catch (e) { console.warn('No cargó', f, e); }
}
if (!machine) { loaderNote.textContent = 'No se pudo cargar el modelo 3D. Recarga la página.'; throw new Error('sin modelo'); }
await document.fonts.load('700 1em "Bodoni Moda Variable"').then(() => document.fonts.ready);
const catalogo = await loadCatalogo();
await Promise.race([hzPromise, new Promise((r) => setTimeout(r, 1500))]);   // si la pestaña no dibuja, se sigue con 60 Hz
engine.renderer.compileAsync?.(engine.scene, engine.camera).catch(() => {});
setProgress(1);

const MCY = machine.center.y || 0.64;
const director = createDirector(engine, machine, {
  onPick(id) { if (cur?.id === 'vende') seleccionarSlot(id); },
});
director.state.wheelZoom = false;
director.state.onGesture = () => { $('#hint').classList.add('off'); director.state.idleSpin = 0; };

/* ------------------------------------------------------------------ interior: pulsos de luz por los cables */
const pulsos = new THREE.Group(); pulsos.visible = false;
const rutas = [];
(function construirRutas() {
  machine.root.updateMatrixWorld(true);
  const grp = machine.node('grp_cableado');
  if (!grp) return;
  const inv = grp.matrixWorld.clone().invert();
  const mundo = (n) => machine.worldPos(n);
  RUTAS.forEach((r) => {
    const o = machine.node(r.nodo); if (!o) return;
    const pts = [];
    o.traverse((m) => { if (!m.isMesh) return; const pos = m.geometry.attributes.position; const M = inv.clone().multiply(m.matrixWorld); const v = new THREE.Vector3(); for (let i = 0; i < pos.count; i += 2) { v.fromBufferAttribute(pos, i).applyMatrix4(M); pts.push(v.clone()); } });
    if (pts.length < 6) return;
    const box = new THREE.Box3().setFromPoints(pts); const sz = box.getSize(new THREE.Vector3());
    const ax = sz.x >= sz.y && sz.x >= sz.z ? 'x' : (sz.y >= sz.z ? 'y' : 'z');
    const N = 28, bins = Array.from({ length: N }, () => ({ s: new THREE.Vector3(), n: 0 }));
    pts.forEach((p) => { const k = clamp(Math.floor(((p[ax] - box.min[ax]) / (sz[ax] || 1)) * N), 0, N - 1); bins[k].s.add(p); bins[k].n++; });
    let line = bins.filter((b) => b.n).map((b) => b.s.clone().divideScalar(b.n));
    const dst = mundo(r.destino); if (!dst) return;
    const dl = dst.clone().applyMatrix4(inv);
    const dA = line[0].distanceTo(dl), dB = line[line.length - 1].distanceTo(dl);
    /* 'control': fluye hacia el destino; 'desde': sale del destino hacia el otro extremo */
    const alFinal = r.hacia === 'control' ? dB < dA : dA < dB;
    if (!alFinal) line = line.reverse();
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 10), new THREE.MeshBasicMaterial({ color: r.color, depthTest: false }));
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), new THREE.MeshBasicMaterial({ color: r.color, transparent: true, opacity: 0.4, depthWrite: false, depthTest: false }));
    core.renderOrder = 10; halo.renderOrder = 9;
    core.add(halo); core.frustumCulled = false; grp.add(core); core.visible = false;
    rutas.push({ line, core, s: Math.random(), vel: 0.35 + Math.random() * 0.2, etiqueta: r.etiqueta });
  });
})();
let pulsosOn = false;
function setPulsos(on) { pulsosOn = on; rutas.forEach((r) => { r.core.visible = on; }); }
function actualizarPulsos(dt) {
  if (!pulsosOn) return;
  rutas.forEach((r) => {
    r.s = (r.s + dt * r.vel) % 1;
    const f = r.s * (r.line.length - 1), i = Math.floor(f), k = f - i;
    const a = r.line[i], b = r.line[Math.min(i + 1, r.line.length - 1)];
    r.core.position.lerpVectors(a, b, k);
    r.core.scale.setScalar(0.8 + 0.5 * Math.sin(r.s * Math.PI));
  });
}

/* rayos X: se ocultan las cubiertas para ver el interior */
const CUBIERTAS = ['grp_lateral_izq', 'grp_lateral_der', 'grp_trasera', 'grp_carcasa', 'grp_pantalla_lateral', 'grp_panel_marca'];
let xray = false;
function setXray(on) { xray = on; CUBIERTAS.forEach((n) => { const o = machine.node(n); if (o) o.visible = !on; }); engine.renderer.shadowMap.needsUpdate = true; }

/* ------------------------------------------------------------------ aviso de retiro */
const avisoEl = $('#aviso'); let avisoHasta = 0;
const flapPos = machine.worldPos('dispense_flap'); const vv = new THREE.Vector3();
function aviso(t) { avisoEl.textContent = t; avisoEl.hidden = false; avisoHasta = performance.now() + 3600; }
function posAviso() {
  if (avisoEl.hidden) return;
  if (performance.now() > avisoHasta) { avisoEl.hidden = true; return; }
  const [W, H] = engine.size(); vv.copy(flapPos).project(engine.camera);
  const r = avisoEl.getBoundingClientRect(), x = (vv.x * 0.5 + 0.5) * W, y = (-vv.y * 0.5 + 0.5) * H;
  avisoEl.style.left = clamp(x - r.width / 2, 8, W - r.width - 8) + 'px'; avisoEl.style.top = clamp(y - r.height - 18, 76, H - r.height - 8) + 'px';
}

/* ------------------------------------------------------------------ capítulos */
const MINI_HTML = MINI.map(([n, t, p, c]) => `<li class="mini-card"><span class="chip-c ${c}" aria-hidden="true"></span><h3>${n}</h3><p><b>${t}.</b> ${p}</p></li>`).join('');
const CHIPS = (cls) => `<div class="chips ${cls}">${catalogo.items.map((it) => `<button type="button" data-slot="${it.id}" aria-label="Espacio ${it.id}${it.id === 'C4' ? '' : ': ' + it.nombre}">${it.id}</button>`).join('')}</div>`;
const PASOS = ['Elegir el espacio', 'Pagar', 'Gira la espiral', 'Cae el producto', 'Se abre la compuerta', 'Retirar'];

const CAPS = [
  { id: 'portada', nav: 'Inicio', vh: 230, lado: 'izq', tone: ['#3A0A12', '#7E141F', '#F2B3C7'], palabra: 'ZYBORA',
    html: `<h1 data-k="head">ZYBORA</h1><p class="lead" data-k="plain">Una máquina de cuidado personal que puedes girar, desarmar y entender pieza por pieza.</p><p data-k="plain"><a class="btn" href="#conoce" data-go="conoce">Empezar a explorar</a></p>`,
    pose: (t) => ({ az: 28 + t * 30, el: 7, side: 'left', fill: 0.78 }) },
  { id: 'conoce', nav: 'Conoce', vh: 260, lado: 'der', tone: ['#4a1020', '#8a2a3a', '#FFB487'], palabra: 'MÁQUINA',
    html: `<h2 data-k="head">Conoce la máquina</h2><p class="lead" data-k="words">Gírala con el dedo o el mouse. Toca los puntos que laten para saber qué hace cada parte por fuera.</p>`,
    pose: () => ({ az: 24, el: 6, side: 'right', fill: 0.78 }) },
  { id: 'dentro', nav: 'Por dentro', vh: 520, lado: 'izq', tone: ['#2e0a1c', '#5a1a4a', '#E3A6FF'], palabra: 'POR DENTRO',
    html: `<h2 data-k="head">Por dentro</h2><p class="lead" data-k="words">La máquina se desarma con el scroll: puertas, repisas, espirales, motores, tarjetas, energía y cableado. Pasa el cursor sobre una pieza para ver qué hace y por qué existe.</p>`,
    pose: (t) => ({ az: lerp(18, 70, smooth(0, 0.45, t)) - smooth(0.5, 1, t) * 95, el: lerp(14, 6, smooth(0, 0.6, t)), side: 'left', fill: 0.78, fillStack: 0.6, zoom: lerp(2.7, 2.0, smooth(0.15, 0.55, t)) + smooth(0.7, 1, t) * 0.5, target: [-0.1, 0.5, 0] }) },
  { id: 'funciona', nav: 'Cómo funciona', vh: 440, lado: 'der', tone: ['#3a1410', '#8a4a2a', '#FFB487'], palabra: 'CÓMO FUNCIONA',
    html: `<h2 data-k="head">Cómo funciona</h2><p class="lead" data-k="plain">Elige un espacio y mira la secuencia real: el pedido viaja por los cables, el motor gira la espiral y el producto cae.</p><div data-k="plain"><ol class="pasos" id="pasos">${PASOS.map((p) => `<li>${p}</li>`).join('')}</ol></div><div data-k="plain">${CHIPS('elige')}</div><p class="leyenda-cable" data-k="plain" id="leyenda-cable">Luz por los cables: motores → control · pago → control · energía → todo.</p><p class="nota" data-k="plain">${AVISO_INTERIOR}</p>`,
    pose: (t) => ({ az: 16 + Math.sin(t * 3) * 8, el: 6, side: 'right', fill: 0.78, zoom: 1.7, target: [-0.05, 0.55, 0] }) },
  { id: 'vende', nav: 'Lo que vende', vh: 320, lado: 'izq', tone: ['#3A0A12', '#7a1a3a', '#F2B3C7'], palabra: 'MINI',
    html: `<h2 data-k="head">Lo que vende</h2><p class="lead" data-k="plain">Cinco líneas ZYBORA Mini para el imprevisto. Toca un espacio y el producto se levanta y gira.</p><ul class="minis" data-k="plain">${MINI_HTML}</ul><div data-k="plain">${CHIPS('esp')}</div>`,
    pose: () => ({ az: 14, el: 5, side: 'left', fill: 0.8 }) },
  { id: 'donde', nav: 'Dónde vive', vh: 300, lado: 'izq', tone: ['#2a0a10', '#5a1010', '#C9A24B'], palabra: 'LUGARES', clase: 'donde',
    html: `<h2 data-k="head">Dónde vive</h2><p class="lead" id="donde-texto" data-k="plain"></p><div class="tabs" role="tablist" id="tabs" data-k="plain"></div><p class="nota" data-k="plain">Toca la máquina para usarla aquí mismo.</p>`,
    pose: () => ({ az: 20, el: 5, side: 'left', fill: 0.7 }) },
  { id: 'libre', nav: 'Explora libre', vh: 220, lado: 'izq', tone: ['#2e0a1c', '#5a1a4a', '#E3A6FF'], palabra: 'ENTRA',
    html: `<h2 data-k="head">Explora libre</h2><p class="lead" data-k="plain">Entra en la máquina: gira con inercia, muévete con WASD, activa rayos X y haz doble clic en una pieza para ir hasta ella.</p><p data-k="plain"><button type="button" class="btn" id="btn-entrar">Entrar en la máquina</button></p>`,
    pose: () => ({ az: 30, el: 9, side: 'left', fill: 0.78 }) },
  { id: 'cierre', nav: 'Cierre', vh: 220, lado: 'izq', tone: ['#3A0A12', '#7E141F', '#C9A24B'], palabra: 'ZYBORA',
    html: `<h2 data-k="head">Cuidado personal, a un paso.</h2>${CONTACTO_CORREO ? `<p data-k="plain"><a class="btn" href="mailto:${CONTACTO_CORREO}">Escríbenos</a></p>` : ''}<p class="pie-eq" data-k="plain">Equipo ZYBORA: Carolina Salazar Duque, Nataly Aristizábal Ocampo, Thomas Quintero Gallego y Juan David Escobar Guiral.</p>`,
    pose: () => ({ az: 30, el: 7, side: 'left', fill: 0.62, zoom: 1.05 }) },
];

/* construir DOM */
const capas = $('#capas'), palabras = $('#palabras');
CAPS.forEach((c, i) => {
  const w = document.createElement('section');
  w.className = `cap ${c.lado} ${c.clase || ''}`; w.id = `cap-${c.id}`; w.setAttribute('aria-label', c.nav);
  w.innerHTML = `<div class="blk">${c.html}</div>`;
  capas.appendChild(w); c.el = w;
  c.k = $$('[data-k]', w).map((e) => new Kinetic(e, e.dataset.k));
  c.skew = [$('.blk', w)];
  const pw = document.createElement('p'); pw.className = 'pw'; pw.textContent = c.palabra; palabras.appendChild(pw); c.pw = pw;
  const a = document.createElement('a'); a.href = `#${c.id}`; a.dataset.go = c.id; a.textContent = c.nav; $('#capitulos-nav').appendChild(a); c.nav_a = a;
});
const espacio = $('#scroll-espacio');
let tops = [], total = 0;
function medir() { const vh = innerHeight; tops = []; total = 0; CAPS.forEach((c) => { tops.push(total); total += (c.vh / 100) * vh; }); espacio.style.height = `${total + vh}px`; }
medir(); window.addEventListener('resize', medir);
$$('.btn, .mini, .hs, .tabs button, .chips button').forEach((b) => magnetic(b));

/* ------------------------------------------------------------------ selección de espacios */
let slotElegido = 'B4';
const cap = (id) => CAPS.find((c) => c.id === id);
function marcarChips() { $$('.chips button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.slot === slotElegido))); }
let foco = null;            // { id, hasta } cámara que mira un espacio (capítulo "Lo que vende")
let levantando = null;
function levantar(id) {
  /* se busca el primer producto de ese espacio */
  let prod = null; machine.root.traverse((n) => { if (!prod && n.name && n.name.startsWith(`prod_${id}_`) && n.name.endsWith('_1')) prod = n; });
  if (!prod) return;
  levantando = { prod, y0: prod.position.y, r0: prod.rotation.y, t0: performance.now() };
}
function actualizarLevantar() {
  if (!levantando) return;
  const k = clamp((performance.now() - levantando.t0) / 2600, 0, 1);
  const e = ease(k), env = Math.sin(Math.PI * k);
  levantando.prod.position.y = levantando.y0 + 0.05 * env;
  levantando.prod.rotation.y = levantando.r0 + Math.PI * 2 * e;
  engine.renderer.shadowMap.needsUpdate = true;
  if (k >= 1) { levantando.prod.position.y = levantando.y0; levantando.prod.rotation.y = levantando.r0; levantando = null; }
}
function seleccionarSlot(id) {
  slotElegido = id; marcarChips();
  if (cur?.id === 'vende') { foco = { id, hasta: performance.now() + 5200 }; levantar(id); }
}
$$('.chips.esp button').forEach((b) => b.addEventListener('click', () => seleccionarSlot(b.dataset.slot)));
$$('.chips.elige button').forEach((b) => b.addEventListener('click', () => { slotElegido = b.dataset.slot; marcarChips(); }));
marcarChips();

/* ------------------------------------------------------------------ hotspots (capítulo "Conoce") */
const hsHost = $('#hotspots'); const fichaEl = $('#ficha');
const hs = HOTSPOTS.map((h) => {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'hs'; b.setAttribute('aria-label', h.titulo);
  b.innerHTML = `<span class="hs-n">${h.titulo}</span>`; hsHost.appendChild(b); magnetic(b);
  const pos = machine.worldPos(h.nodo);
  b.addEventListener('click', () => abrirFicha(h.titulo, h.frase, ''));
  return { h, b, pos };
});
function abrirFicha(t, p, s) { $('#ficha-p').textContent = p; $('#ficha-s').textContent = s; fichaEl.hidden = false; decipher($('#ficha-t'), t); }
$('#ficha-x').addEventListener('click', () => { fichaEl.hidden = true; pin = null; });

/* ------------------------------------------------------------------ piezas (capítulo "Por dentro" y modo libre) */
const etHost = $('#etiquetas');
const ets = ORDEN.map((id) => { const d = document.createElement('div'); d.className = 'et'; d.textContent = PIEZAS[id][0]; etHost.appendChild(d); return { id, d, g: machine.node(id) }; });
const INTERIOR = new Set(['grp_motores', 'grp_control', 'grp_pago_electronica', 'grp_energia', 'grp_cableado']);
let hoverPieza = null, pin = null, avisoDado = false;
const avisoInt = $('#aviso-interior');
function mostrarPieza(id) {
  const [n, q, por] = PIEZAS[id];
  abrirFicha(n, `${q} ${por}`, INTERIOR.has(id) ? AVISO_INTERIOR : '');
}
gl.addEventListener('pointermove', (e) => {
  if (!(cur?.id === 'dentro' || libre) || director.user.drag) return;
  const hit = director.raycast(e.clientX, e.clientY, machine.allMeshes);
  const g = hit ? machine.groupOf(hit.object) : null;
  if (g !== hoverPieza) { hoverPieza = g; if (g && !pin) mostrarPieza(g); }
});
gl.addEventListener('click', (e) => {
  if (director.user.moved > 6) return;
  if (cur?.id === 'dentro' || libre) { if (hoverPieza) { pin = hoverPieza; mostrarPieza(pin); } return; }
  if (cur?.id === 'donde' && !compraAbierta) {
    const hit = director.raycast(e.clientX, e.clientY, machine.allMeshes);
    if (hit) abrirCompra();
  }
});

/* ------------------------------------------------------------------ dónde vive: 3 escenas con la máquina 3D anclada a la imagen */
const dondeCap = cap('donde');
const escEl = $('#escena'), escImg = $('#escena-img'), cortina = $('#cortina'), zonaBlur = $('#zona-blur');
const ESC = JSON.parse(JSON.stringify(escenasCfg.escenas)); const IMG = escenasCfg.imagen;
let escId = 'centro-comercial', calibrando = false, zoomK = 0, zoomObj = 0; const par = { x: 0, y: 0, tx: 0, ty: 0 };
const tabs = $('#tabs');
Object.entries(ESC).forEach(([id, e]) => { const b = document.createElement('button'); b.type = 'button'; b.role = 'tab'; b.dataset.id = id; b.textContent = e.titulo; b.addEventListener('click', () => cambiarEscena(id)); tabs.appendChild(b); magnetic(b); });
function pintarEscena(id) { escId = id; const e = ESC[id]; escImg.style.backgroundImage = `url(${BASE}${e.imagen})`; $('#donde-texto').textContent = e.texto; $$('#tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.id === id))); }
function rebote() {
  if (reduceMotion()) return;
  const root = machine.root, scr = machine.node('screen_display')?.material, base = scr?.emissiveIntensity ?? 1, t0 = performance.now();
  const step = (now) => { const t = (now - t0) / 700; const s = t < 0.55 ? lerp(0.9, 1.035, ease(t / 0.55)) : lerp(1.035, 1, ease((t - 0.55) / 0.45)); root.scale.setScalar(clamp(s, 0.5, 1.2)); if (scr) scr.emissiveIntensity = base + 2.4 * Math.sin(Math.PI * clamp(t, 0, 1)); if (t < 1) requestAnimationFrame(step); else { root.scale.setScalar(1); if (scr) scr.emissiveIntensity = base; } };
  requestAnimationFrame(step);
}
function cambiarEscena(id) {
  if (id === escId) return;
  cerrarCompra();
  if (reduceMotion()) { pintarEscena(id); rebote(); return; }
  const a = cortina.animate([{ transform: 'translateX(-101%)' }, { transform: 'translateX(0)' }], { duration: 300, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' });
  a.onfinish = () => { pintarEscena(id); rebote(); cortina.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(101%)' }], { duration: 300, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' }); };
}
pintarEscena(escId);
const T14 = Math.tan(THREE.MathUtils.degToRad(14));
function camDonde() {
  const [W, H] = engine.size(); const bleed = 16;
  const rw = W + 2 * bleed, rh = H + 2 * bleed, sc = Math.max(rw / IMG.ancho, rh / IMG.alto), iw = IMG.ancho * sc, ih = IMG.alto * sc;
  const e = ESC[escId];
  let ox = (W - iw) / 2, oy = (H - ih) / 2;
  if (W < H) ox = clamp(W / 2 - e.x * iw, W - iw, 0);
  const vertical = W < H;   // en celular la máquina se limita al ancho y queda sobre la hoja de texto
  const px = ox + e.x * iw + par.x, hpx = vertical ? Math.min(e.h * ih, W * 0.95) : e.h * ih;
  const py = vertical ? Math.min(oy + e.y * ih + par.y, H * 0.6) : oy + e.y * ih + par.y;
  const dist = ((machine.size.y || 1.288) / (2 * T14)) * (H / hpx);
  const base = { az: e.az, el: e.el, dist, tx: 0, ty: MCY, tz: 0, sx: (px - W / 2) / W, sy: -(py - (H / 2 + hpx / 2)) / H };
  const panel = machine.worldPos('screen_display');
  if (zoomK > 0.001 && panel) { const z = { az: 8, el: 2, dist: 1.5, tx: panel.x, ty: panel.y, tz: panel.z, sx: -0.18, sy: 0 }; Object.keys(base).forEach((k) => { base[k] = lerp(base[k], z[k], zoomK); }); }
  escImg.style.transform = `translate(${par.x}px, ${par.y}px)`;
  const zl = e.zona_logos;
  if (escenasCfg.OCULTAR_LOGOS_EN_ESCENAS && zl) { zonaBlur.hidden = false; zonaBlur.style.cssText = `left:${ox + zl.x0 * iw + par.x}px;top:${oy + zl.y0 * ih + par.y}px;width:${(zl.x1 - zl.x0) * iw}px;height:${(zl.y1 - zl.y0) * ih}px`; } else zonaBlur.hidden = true;
  return base;
}
window.addEventListener('mousemove', (e) => { par.tx = (e.clientX / innerWidth - 0.5) * 24; par.ty = (e.clientY / innerHeight - 0.5) * 24; });
window.addEventListener('deviceorientation', (e) => { if (e.gamma == null) return; par.tx = clamp(e.gamma / 45, -1, 1) * 12; par.ty = clamp((e.beta - 45) / 45, -1, 1) * 12; });

/* compra simulada en la escena (reutiliza la máquina de estados de "Cómo se paga") */
const drawer = document.createElement('div'); drawer.className = 'compra-drawer'; drawer.hidden = true;
drawer.innerHTML = '<button type="button" class="cerrar" aria-label="Cerrar">Cerrar</button><div class="cuerpo"></div>';
document.body.appendChild(drawer);
const drawerBody = $('.cuerpo', drawer); const compra = { ...pago }; let compraAbierta = false;
const directorFijo = { focusAt() {}, focus() {}, goTo() {} };
function abrirCompra() { if (compraAbierta) return; compraAbierta = true; drawer.hidden = false; drawerBody.innerHTML = pago.html(); $$('[data-lines]', drawerBody).forEach((n) => n.removeAttribute('data-lines')); $$('.fade', drawerBody).forEach((n) => n.classList.remove('fade')); compra.enter({ el: drawerBody, machine, director: directorFijo, engine, catalogo, aviso, web: true }); zoomObj = 1; }
function cerrarCompra() { if (!compraAbierta) return; compraAbierta = false; drawer.hidden = true; zoomObj = 0; compra.exit?.(); machine.stop(); drawerBody.innerHTML = ''; }
$('.cerrar', drawer).addEventListener('click', cerrarCompra);
const st = document.createElement('style'); st.textContent = `.compra-drawer{position:fixed;z-index:58;right:var(--gutter);top:88px;bottom:70px;width:min(26rem,calc(100% - 2*var(--gutter)));overflow:auto;background:#F7ECDD;color:#3A0A12;--ink:#3A0A12;--accent:#7E141F;--bg:#F7ECDD;border-radius:24px;padding:22px}.compra-drawer[hidden]{display:none}.compra-drawer .cerrar{all:unset;cursor:pointer;float:right;padding:8px 14px;border-radius:999px;background:#3A0A12;color:#F7ECDD;font-weight:600;min-height:40px}`;
document.head.appendChild(st);
/* calibrador K */
const cal = document.createElement('pre'); cal.hidden = true; cal.style.cssText = 'position:fixed;z-index:70;left:12px;bottom:80px;margin:0;padding:10px 14px;background:#000c;color:#9be3a8;border-radius:12px;font-size:12px;pointer-events:none'; document.body.appendChild(cal);
function pintarCal() { const e = ESC[escId]; cal.textContent = JSON.stringify({ [escId]: { x: +e.x.toFixed(3), y: +e.y.toFixed(3), h: +e.h.toFixed(3) } }, null, 2) + '\n(copia a src/data/escenas.json)'; }
let arrastrando = false;
gl.addEventListener('pointerdown', (ev) => { if (calibrando) { arrastrando = true; gl.setPointerCapture(ev.pointerId); } });
gl.addEventListener('pointerup', () => { arrastrando = false; });
gl.addEventListener('pointermove', (ev) => { if (!calibrando || !arrastrando) return; const [W, H] = engine.size(); const sc = Math.max((W + 32) / IMG.ancho, (H + 32) / IMG.alto); ESC[escId].x += ev.movementX / (IMG.ancho * sc); ESC[escId].y += ev.movementY / (IMG.alto * sc); pintarCal(); });
gl.addEventListener('wheel', (ev) => { if (calibrando) { ev.preventDefault(); ESC[escId].h = clamp(ESC[escId].h * (1 - ev.deltaY * 0.001), 0.15, 1.2); pintarCal(); } else if (libre) { ev.preventDefault(); director.user.zoom = clamp(director.user.zoom * (1 + ev.deltaY * 0.0012), 0.25, 1.8); } }, { passive: false });
function toggleCal() { if (cur?.id !== 'donde') return; calibrando = !calibrando; cal.hidden = !calibrando; director.state.noDrag = calibrando; if (calibrando) pintarCal(); }

/* ------------------------------------------------------------------ modo libre: entrar en la máquina */
let libre = false; const teclas = new Set(); const objetivoLibre = new THREE.Vector3(0, MCY, 0); let distLibre = 2.6;
function entrarLibre() {
  if (libre) return; libre = true; document.body.classList.add('libre'); $('#libre-ui').hidden = false;
  lenis.stop(); director.state.lock = true; director.state.wheelZoom = true; director.setExplore(true); setPulsos(true);
  machine.scrubSet(new Map([['explode', 0.62]]));
  director.setCam({ az: 25, el: 12, dist: 3.4, tx: 0, ty: MCY, tz: 0, sx: 0, sy: 0 }); objetivoLibre.set(0, MCY, 0); distLibre = 3.4;
  setXray(true); $('#libre-xray').setAttribute('aria-pressed', 'true'); directorHint();
}
function directorHint() { $('#hint').classList.add('off'); }
function salirLibre() {
  if (!libre) return; libre = false; document.body.classList.remove('libre'); $('#libre-ui').hidden = true;
  lenis.start(); director.state.lock = false; director.state.wheelZoom = false; director.setExplore(false); director.user.zoom = 1; director.user.yaw = 0; director.user.pitch = 0;
  setXray(false); setPulsos(false); machine.scrubStop(); fichaEl.hidden = true; pin = null;
}
$('#btn-entrar').addEventListener('click', entrarLibre);
$('#btn-explorar-libre').addEventListener('click', () => { lenis.scrollTo(tops[CAPS.findIndex((c) => c.id === 'libre')] + 2, { immediate: true }); entrarLibre(); });
$('#libre-salir').addEventListener('click', salirLibre);
$('#libre-xray').addEventListener('click', () => { setXray(!xray); $('#libre-xray').setAttribute('aria-pressed', String(xray)); });
gl.addEventListener('dblclick', (e) => {
  if (!libre) return;
  const hit = director.raycast(e.clientX, e.clientY, machine.allMeshes);
  const g = hit ? machine.groupOf(hit.object) : null;
  if (!g) return;
  const c = new THREE.Box3().setFromObject(machine.node(g)).getCenter(new THREE.Vector3());
  objetivoLibre.copy(c); distLibre = 1.5; mostrarPieza(g); pin = g;
});

/* ------------------------------------------------------------------ teclado */
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = (e.target?.tagName || '').toLowerCase(); if (['input', 'select', 'textarea'].includes(tag)) return;
  const k = e.key;
  if (k === 'g' || k === 'G') { const d = $('#dbg'); d.hidden = !d.hidden; return; }
  if (k === 'Escape') { if (libre) salirLibre(); else if (compraAbierta) cerrarCompra(); else fichaEl.hidden = true; return; }
  if (k === 'k' || k === 'K') { toggleCal(); return; }
  if (cur?.id === 'donde' && compraAbierta && compra.onKey?.(e)) { e.preventDefault(); return; }
  if (libre) { if (k === 'x' || k === 'X') { setXray(!xray); $('#libre-xray').setAttribute('aria-pressed', String(xray)); } else teclas.add(k.toLowerCase()); }
});
window.addEventListener('keyup', (e) => teclas.delete(e.key.toLowerCase()));

/* ------------------------------------------------------------------ fondo, partículas, cursor, depuración */
const fondo = $('#fondo'); const pc = $('#particulas'); const pctx = pc.getContext('2d');
const part = Array.from({ length: 36 }, () => ({ x: Math.random(), y: Math.random(), r: 0.6 + Math.random() * 1.8, v: 0.01 + Math.random() * 0.03, ph: Math.random() * 6.28 }));
function dibujarParticulas(dt, t) {
  const w = Math.round(innerWidth / 2), h = Math.round(innerHeight / 2);
  if (pc.width !== w || pc.height !== h) { pc.width = w; pc.height = h; }
  pctx.clearRect(0, 0, w, h); pctx.fillStyle = 'rgba(247,236,221,0.7)';
  part.forEach((p) => { p.y -= p.v * dt; p.x += Math.sin(t * 0.4 + p.ph) * 0.004 * dt * 10; if (p.y < -0.02) { p.y = 1.02; p.x = Math.random(); } pctx.beginPath(); pctx.arc(p.x * w, p.y * h, p.r, 0, 6.283); pctx.fill(); });
}
const cursor = $('#cursor'); const cur_ = { x: -100, y: -100, tx: -100, ty: -100, s: 1 };
const fino = matchMedia('(pointer: fine)').matches;
if (fino) { window.addEventListener('pointermove', (e) => { cur_.tx = e.clientX; cur_.ty = e.clientY; cursor.style.opacity = 1; const inter = e.target.closest?.('button, a, .hs, .chips button'); cur_.s = inter ? 1.8 : 1; }); }
const dbg = $('#dbg');

/* ------------------------------------------------------------------ bucle único */
const lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 0.95, smoothWheel: true });
let cur = null, introP = 0, introOn = false, introReverse = false, tonoActual = null;
$$('[data-go]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); const i = CAPS.findIndex((c) => c.id === a.dataset.go); if (i >= 0) lenis.scrollTo(tops[i] + 2, { duration: reduceMotion() ? 0 : 1.6 }); }));

function activar(c) {
  const prev = cur; cur = c;
  if (prev?.id === 'donde') { cerrarCompra(); calibrando = false; cal.hidden = true; director.state.noDrag = false; }
  if (prev?.id === 'vende') { foco = null; }
  if (prev?.id === 'conoce') director.state.idleSpin = 0;
  if (prev?.id === 'dentro' || prev?.id === 'funciona') { setXray(false); setPulsos(false); }
  fichaEl.hidden = true; pin = null; hoverPieza = null;
  $$('#capitulos-nav a').forEach((a) => a.setAttribute('aria-current', String(a.dataset.go === c.id)));
  $('#hint').classList.toggle('off', c.id !== 'portada' || director.user.gestured);
  if (c.id === 'conoce' && !director.user.gestured) director.state.idleSpin = 0.35;
  if (c.id === 'dentro') { director.setExplore(true); if (!avisoDado) { avisoDado = true; avisoInt.textContent = 'Interior ilustrativo del prototipo.'; avisoInt.hidden = false; setTimeout(() => { avisoInt.hidden = true; }, 4200); } }
  else director.setExplore(false);
  if (c.id === 'funciona') { setPulsos(true); setXray(true); }
  if (c.id === 'donde') { director.state.wheelZoom = false; }
  escEl.style.opacity = 0;
}
let ultimoPulso = 0;
function frame(dt, t) {
  lenis.raf(performance.now());
  const y = lenis.scroll, vel = lenis.velocity || 0, vh = innerHeight, vw = innerWidth;
  let i = 0; for (let k = 0; k < CAPS.length; k++) if (tops[k] <= y + 2) i = k;
  const c = CAPS[i], next = CAPS[Math.min(i + 1, CAPS.length - 1)];
  const len = (c.vh / 100) * vh, tt = clamp((y - tops[i]) / Math.max(1, len), 0, 1);
  if (c !== cur) activar(c);
  par.x += (par.tx - par.x) * damp(dt, 5); par.y += (par.ty - par.y) * damp(dt, 5);
  zoomK += (zoomObj - zoomK) * damp(dt, 4);

  /* animación de la portada: las piezas se arman solas al cargar */
  if (introOn) { introP = Math.min(1, introP + dt / 1.8); }

  /* cámara */
  if (libre) {
    const sp = 1.2 * dt * (teclas.has('shift') ? 2 : 1);
    const cam = director.cam; const ya = THREE.MathUtils.degToRad(cam.az) + director.user.yaw;
    const fx = -Math.sin(ya), fz = -Math.cos(ya), rx = Math.cos(ya), rz = -Math.sin(ya);
    if (teclas.has('w')) { objetivoLibre.x += fx * sp; objetivoLibre.z += fz * sp; }
    if (teclas.has('s')) { objetivoLibre.x -= fx * sp; objetivoLibre.z -= fz * sp; }
    if (teclas.has('a')) { objetivoLibre.x -= rx * sp; objetivoLibre.z -= rz * sp; }
    if (teclas.has('d')) { objetivoLibre.x += rx * sp; objetivoLibre.z += rz * sp; }
    if (teclas.has('q')) objetivoLibre.y -= sp; if (teclas.has('e')) objetivoLibre.y += sp;
    const k = damp(dt, 5);
    director.setCam({ tx: lerp(cam.tx, objetivoLibre.x, k), ty: lerp(cam.ty, objetivoLibre.y, k), tz: lerp(cam.tz, objetivoLibre.z, k), dist: lerp(cam.dist, distLibre, k) });
  } else {
    const kb = i < CAPS.length - 1 ? ease(smooth(0.82, 1, tt)) : 0;
    const pA = c.pose(tt), pB = next.pose(0);
    if (c.id === 'donde') { escEl.style.opacity = smooth(0.04, 0.14, tt) * (1 - smooth(0.86, 0.96, tt)); if (escEl.style.opacity > 0.01) director.setCam(camDonde()); else director.scrubPose(pA, pB, kb); }
    else if (foco && c.id === 'vende' && performance.now() < foco.hasta) {
      const sp = machine.slotPos(foco.id); if (sp) { const base = director.resolve(pA); director.setCam({ az: 6, el: 3, dist: 1.5, tx: sp.x * 0.7, ty: sp.y - 0.1, tz: 0.1, sx: base.sx, sy: base.sy }); }
    } else { foco = null; director.scrubPose(pA, pB, kb); }
  }

  /* animaciones de la máquina ligadas al scroll */
  if (!libre && !compraAbierta) {
    if (c.id === 'dentro') {
      const f = tt < 0.78 ? smooth(0.1, 0.5, tt) : 1 - smooth(0.78, 0.95, tt);
      machine.scrubSet(new Map([['explode', f]]));
      if (xray) setXray(false);
    } else if (c.id === 'funciona') {
      const u = clamp((tt - 0.14) / 0.72, 0, 0.9999) * PASOS.length;
      const paso = Math.floor(u);
      const f = clamp((u - 2) / 3.4, 0, 1);
      const m = new Map([['explode', 0.55]]); m.set(`dispense_${slotElegido}`, f);
      machine.scrubSet(m);
      $$('#pasos li').forEach((li, k) => li.classList.toggle('on', k === paso));
    } else if (c.id === 'portada' && introOn && !introReverse) {
      /* se arma solo: el clip explode al revés, con el tiempo */
      introReverse = true; machine.assemble();
    } else if (machine._scrubs.size) { machine.scrubStop(); }
  }
  actualizarPulsos(dt); actualizarLevantar();

  /* texto cinético: entra y sale según el scroll */
  CAPS.forEach((k, j) => {
    const activo = j === i;
    let inn = activo ? smooth(0.05, 0.17, tt) : (j === i - 1 ? 1 : 0), out = activo ? smooth(0.84, 0.95, tt) : (j === i - 1 ? 1 : 0);
    if (k.id === 'portada' && activo) inn = Math.max(inn, introP);
    const vis = inn * (1 - out);
    k.el.style.visibility = vis > 0.01 ? 'visible' : 'hidden'; k.el.style.opacity = vis > 0.01 ? 1 : 0;
    const blk = $('.blk', k.el); blk.style.pointerEvents = vis > 0.5 ? 'auto' : 'none';
    if (vis > 0.01) {
      const p = out > 0 ? 1 - out : inn;
      k.k.forEach((kk, n) => { kk.set(kk.variant === 'words' ? (activo ? smooth(0.1, 0.55, tt) : 1) * (out > 0 ? 1 - out : 1) : clamp(p * 1.4 - n * 0.05, 0, 1)); });
      skewFromVelocity(k.skew, activo ? vel : 0);
    }
    /* palabras gigantes en contorno, detrás de la máquina, en sentido contrario al scroll */
    const o = activo ? vis : 0;
    k.pw.style.opacity = o * 0.9;
    if (o > 0.01) k.pw.style.transform = `translate3d(${vw * 0.1 - (y - tops[j]) * 0.18}px, -50%, 0)`;
  });
  breathe($$('.cap.izq h2, .cap.der h2').filter((_, n) => n === i), y);

  /* fondo continuo: color por capítulo, charco de luz que sigue a la máquina */
  const kt = i < CAPS.length - 1 ? ease(smooth(0.8, 1, tt)) : 0;
  const A = c.tone, B = next.tone;
  const key = `${i}:${Math.round(kt * 200)}`;
  if (key !== tonoActual) { tonoActual = key; fondo.style.setProperty('--c1', mixHex(A[0], B[0], kt)); fondo.style.setProperty('--c2', mixHex(A[1], B[1], kt)); fondo.style.setProperty('--pool', mixHex(A[2], B[2], kt)); }
  const [W, H] = engine.size(); vv.set(0, MCY, 0).project(engine.camera);
  fondo.style.setProperty('--mx', `${((vv.x * 0.5 + 0.5) * 100).toFixed(1)}%`); fondo.style.setProperty('--my', `${((-vv.y * 0.5 + 0.5) * 100).toFixed(1)}%`);
  dibujarParticulas(dt, t);

  /* hotspots y etiquetas de piezas */
  const camPos = engine.camera.position; const dc = camPos.distanceTo(new THREE.Vector3(0, MCY, 0));
  engine.camera.updateMatrixWorld(true); engine.camera.matrixWorldInverse.copy(engine.camera.matrixWorld).invert();
  const showHs = c.id === 'conoce' && !libre;
  hs.forEach((h) => { if (!h.pos) return; if (!showHs) { h.b.style.opacity = 0; h.b.style.pointerEvents = 'none'; return; } vv.copy(h.pos).project(engine.camera); const behind = camPos.distanceTo(h.pos) > dc + 0.12; h.b.style.opacity = behind ? 0 : 1; h.b.style.pointerEvents = behind ? 'none' : 'auto'; h.b.style.transform = `translate(${(vv.x * 0.5 + 0.5) * W}px, ${(-vv.y * 0.5 + 0.5) * H}px)`; });
  const showEt = (c.id === 'dentro' && tt > 0.2 && tt < 0.8) || libre;
  ets.forEach((e) => { if (!showEt || !e.g) { e.d.style.opacity = 0; e.d.classList.remove('on'); return; } e.g.updateWorldMatrix(true, true); const ct = new THREE.Box3().setFromObject(e.g).getCenter(vv).project(engine.camera); e.d.style.transform = `translate(${(ct.x * 0.5 + 0.5) * W}px, ${(-ct.y * 0.5 + 0.5) * H}px) translate(-50%,-50%)`; e.d.style.opacity = ct.z < 1 ? 0.9 : 0; e.d.classList.toggle('on', e.id === (hoverPieza || pin)); });
  posAviso();

  /* cursor propio con inercia (solo mouse) */
  if (fino) { cur_.x += (cur_.tx - cur_.x) * damp(dt, 18); cur_.y += (cur_.ty - cur_.y) * damp(dt, 18); cursor.style.transform = `translate3d(${cur_.x}px, ${cur_.y}px, 0) scale(${cur_.s})`; }

  /* panel de depuración (G) */
  if (!dbg.hidden && (t - ultimoPulso) > 0.25) {
    ultimoPulso = t; const p = engine.perf;
    dbg.textContent = `Hz detectados: ${p.hz}\nfps: ${p.fps.toFixed(1)}\ncuadro: ${p.ms.toFixed(1)} ms (peor ${p.worst.toFixed(1)} ms)\npresupuesto: ${p.budget.toFixed(1)} ms\nllamadas: ${p.calls}  triángulos: ${p.tris}\nresolución: x${p.ratio}`;
  }
}
engine.onFrame(frame);

/* ------------------------------------------------------------------ arranque */
engine.start();
$$('#capitulos-nav a').forEach((a) => magnetic(a));
setTimeout(() => {
  $('#loader').classList.add('done');
  setTimeout(() => { introOn = true; }, 250);
}, 350);
window.__zy = { engine, machine, director, lenis, CAPS, get cur() { return cur; }, get libre() { return libre; } };

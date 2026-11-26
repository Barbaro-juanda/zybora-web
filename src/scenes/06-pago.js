import * as THREE from 'three';
import { NOMBRES, ESPACIOS } from '../data/productos.js';

/* Cómo se paga: simulación en la pantalla de la máquina con una máquina de estados explícita.
   inactivo → seleccion → pago → dispensando → retiro → inactivo */
const ORDEN = ['inactivo', 'seleccion', 'pago', 'dispensando', 'retiro'];
const ROTULO = { inactivo: 'En espera', seleccion: 'Selección', pago: 'Pago', dispensando: 'Dispensando', retiro: 'Retiro' };
const TRANSICIONES = {
  inactivo: ['seleccion'],
  seleccion: ['pago', 'inactivo'],
  pago: ['dispensando', 'seleccion'],
  dispensando: ['retiro'],
  retiro: ['inactivo'],
};
const METODOS = { tarjeta: 'Tarjeta', contacto: 'Sin contacto', efectivo: 'Efectivo' };

export default {
  id: 'pago',
  bg: '#F7ECDD', ink: '#3A0A12', accent: '#7E141F', dark: true,
  pose: { az: 8, el: 4, side: 'left', fill: 0.74, fillStack: 0.28 },
  side: 'left',
  html: () => `
    <h2 data-lines>Cómo se paga.</h2>
    <p class="lead fade">Elige un espacio con el teclado, paga y retira. Todo pasa en la pantalla de la máquina.</p>
    <div class="pantalla-sim grande fade" id="pantalla" aria-live="polite"></div>
    <ol class="estados fade" id="estados" aria-label="Estado de la compra">
      ${ORDEN.map((e) => `<li data-e="${e}">${ROTULO[e]}</li>`).join('')}
    </ol>
    <div class="teclado fade" id="teclado" role="group" aria-label="Teclado de la máquina">
      ${['A', 'B', 'C', '1', '2', '3', '4', '5', '6'].map((k) => `<button type="button" data-k="${k}">${k}</button>`).join('')}
      <button type="button" data-k="borrar" aria-label="Borrar">⌫</button>
      <button type="button" data-k="ok" class="ok">OK</button>
    </div>
    <div class="metodos fade" id="metodos" role="group" aria-label="Medio de pago" hidden>
      ${Object.entries(METODOS).map(([k, n]) => `<button type="button" data-m="${k}">${n}</button>`).join('')}
    </div>
    <p class="fade"><button type="button" class="btn" id="demo-auto">Demostración automática</button></p>
    <p class="fuente fade">Simulación: no se cobra nada.</p>`,

  enter(ctx) {
    const { machine, director, engine, catalogo } = ctx;
    const host = document.getElementById('labels');
    const ov = ctx.el.querySelector('#pantalla');
    const svg = document.getElementById('labels-svg');
    const NS = 'http://www.w3.org/2000/svg';
    const line = document.createElementNS(NS, 'line'); svg.appendChild(line);
    const dot = document.createElementNS(NS, 'circle'); dot.setAttribute('r', '5'); svg.appendChild(dot);
    host.classList.add('on');
    const estadosEl = [...ctx.el.querySelectorAll('#estados li')];
    const metodos = ctx.el.querySelector('#metodos');
    const tecl = ctx.el.querySelector('#teclado');
    const screen = machine.node('screen_display');
    const panel = machine.worldPos('screen_display');
    const tray = machine.worldPos('dispense_flap');
    const box = new THREE.Box3(), v = new THREE.Vector3();
    const timers = new Set();
    const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };

    const S = { estado: null, codigo: '', metodo: null, aprobado: false, auto: false };

    function cam(estado) {
      if (estado === 'dispensando') director.goTo(this_pose, 1.0);
      else if (estado === 'retiro') director.focusAt(tray, { dist: 2.0, az: 6, el: 6 });
      else director.focusAt(panel, { dist: 1.9, az: 8, el: 2 });
    }
    const this_pose = this.pose;

    function pintar() {
      estadosEl.forEach((li) => { li.classList.toggle('on', li.dataset.e === S.estado); li.classList.toggle('hecho', ORDEN.indexOf(li.dataset.e) < ORDEN.indexOf(S.estado)); });
      metodos.hidden = S.estado !== 'pago' || S.aprobado;
      const nombre = NOMBRES[S.codigo] || '';
      const html = {
        inactivo: `<b class="t">ZYBORA</b><span class="s">Toca una tecla para empezar</span>`,
        seleccion: `<span class="s">Elige tu producto</span><b class="code">${(S.codigo + '__').slice(0, 2).split('').map((c) => c === '_' ? '<i>_</i>' : c).join('')}</b><span class="s">${ESPACIOS.includes(S.codigo) ? nombre : 'Letra A, B o C y número 1 al 6'}</span>`,
        pago: S.aprobado
          ? `<b class="t ok">Aprobado ✓</b><span class="s">${METODOS[S.metodo]}</span>`
          : (S.metodo ? `<span class="s">Procesando…</span><b class="t">${METODOS[S.metodo]}</b>` : `<span class="s">${S.codigo}</span><b class="t">${nombre}</b><span class="s">Elige cómo pagar</span>`),
        dispensando: `<span class="s">${S.codigo} · ${nombre}</span><b class="t">Dispensando…</b>`,
        retiro: `<b class="t ok">Retira tu producto</b><span class="s">en la bandeja de abajo</span>`,
      }[S.estado];
      ov.innerHTML = `<div class="pantalla-in">${html}</div>`;
    }

    /* única puerta de cambio de estado: solo pasan las transiciones declaradas */
    function ir(nuevo) {
      if (S.estado && !TRANSICIONES[S.estado].includes(nuevo)) return false;
      S.estado = nuevo;
      if (nuevo === 'inactivo') { S.codigo = ''; S.metodo = null; S.aprobado = false; }
      if (nuevo === 'seleccion') { S.codigo = ''; S.metodo = null; S.aprobado = false; }
      pintar(); cam(nuevo);
      if (nuevo === 'dispensando') {
        machine.dispense(S.codigo, { speed: 1, onDone: () => ir('retiro') });
      }
      if (nuevo === 'retiro') later(() => { S.auto = false; ir('inactivo'); }, S.auto ? 3200 : 5000);
      return true;
    }
    S.estado = 'inactivo'; pintar(); cam('inactivo');

    function tecla(k) {
      if (S.estado === 'inactivo') ir('seleccion');
      if (S.estado !== 'seleccion') return;
      if (k === 'borrar') S.codigo = S.codigo.slice(0, -1);
      else if (k === 'ok') { if (ESPACIOS.includes(S.codigo)) { ir('pago'); return; } }
      else if (/^[ABC]$/.test(k) && S.codigo.length === 0) S.codigo = k;
      else if (/^[1-6]$/.test(k) && S.codigo.length === 1) S.codigo += k;
      pintar();
    }
    function pagar(m) {
      if (S.estado !== 'pago' || S.metodo) return;
      S.metodo = m; pintar();
      later(() => { S.aprobado = true; pintar(); later(() => ir('dispensando'), 900); }, 1100);
    }
    tecl.addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) tecla(b.dataset.k); });
    metodos.addEventListener('click', (e) => { const b = e.target.closest('[data-m]'); if (b) pagar(b.dataset.m); });
    ctx.el.querySelector('#demo-auto').addEventListener('click', () => {
      timers.forEach(clearTimeout); timers.clear(); machine.stop();
      S.auto = true; S.estado = 'retiro'; ir('inactivo');
      const code = ESPACIOS[Math.floor(Math.random() * ESPACIOS.length)];
      later(() => ir('seleccion'), 700);
      later(() => tecla(code[0]), 1500);
      later(() => tecla(code[1]), 2200);
      later(() => tecla('ok'), 3000);
      later(() => pagar(['tarjeta', 'contacto', 'efectivo'][Math.floor(Math.random() * 3)]), 4300);
    });

    /* una línea une la pantalla ampliada con la pantalla real del modelo */
    const off = engine.onFrame(() => {
      if (!screen) return;
      engine.camera.updateMatrixWorld(true);
      engine.camera.matrixWorldInverse.copy(engine.camera.matrixWorld).invert();
      screen.updateWorldMatrix(true, false);
      box.setFromObject(screen);
      const [W, H] = engine.size();
      box.getCenter(v).project(engine.camera);
      const px = (v.x * 0.5 + 0.5) * W, py = (-v.y * 0.5 + 0.5) * H;
      const r = ov.getBoundingClientRect();
      line.setAttribute('x1', r.right); line.setAttribute('y1', r.top + r.height / 2);
      line.setAttribute('x2', px); line.setAttribute('y2', py);
      dot.setAttribute('cx', px); dot.setAttribute('cy', py);
    });

    this._cleanup = () => { off(); line.remove(); dot.remove(); host.classList.remove('on'); timers.forEach(clearTimeout); timers.clear(); };
    this._tecla = tecla;
  },

  onKey(e) {
    const k = e.key.toUpperCase();
    if (/^[ABC1-6]$/.test(k)) { this._tecla(k); return true; }
    if (e.key === 'Backspace') { this._tecla('borrar'); return true; }
    if (e.key === 'Enter') { this._tecla('ok'); return true; }
    return false;
  },
  exit() { this._cleanup?.(); },
};

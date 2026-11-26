import { ease, clamp, lerp } from '../core/ease.js';

/* Tipografía cinética reutilizable. Todo se calcula a partir de un avance p (0..1) que llega del scroll,
   así avanza y retrocede con el dedo. Solo se anima transform, opacity y un blur pequeño por letra. */

const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Variantes:
   head   → titular: letras que suben desde una máscara con stagger, giro leve y blur 8px → 0
   words  → frase larga: palabra por palabra según el scroll ("léela con el dedo")
   plain  → bloque simple: sube y aparece
   Cada instancia guarda sus piezas para actualizarlas sin tocar el DOM de más. */
export class Kinetic {
  constructor(el, variant = 'plain') {
    this.el = el; this.variant = variant; this.parts = []; this.p = -1;
    if (variant === 'head') this._chars();
    else if (variant === 'words') this._words();
    else this.parts = [el];
    this.set(1);
  }
  _chars() {
    const walk = (node, out) => {
      [...node.childNodes].forEach((n) => {
        if (n.nodeType === 3) {
          const frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach((tok) => {
            if (!tok) return;
            if (/^\s+$/.test(tok)) { frag.appendChild(document.createTextNode(' ')); return; }
            const w = document.createElement('span'); w.className = 'kw';
            [...tok].forEach((ch) => { const m = document.createElement('span'); m.className = 'km'; const c = document.createElement('span'); c.className = 'kc'; c.textContent = ch; m.appendChild(c); w.appendChild(m); out.push(c); });
            frag.appendChild(w);
          });
          n.replaceWith(frag);
        } else if (n.nodeType === 1 && n.tagName !== 'BR') walk(n, out);
      });
    };
    walk(this.el, this.parts);
    this.el.setAttribute('aria-label', this.el.textContent);
  }
  _words() {
    const out = [];
    const walk = (node) => {
      [...node.childNodes].forEach((n) => {
        if (n.nodeType === 3) {
          const frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach((tok) => {
            if (!tok) return;
            if (/^\s+$/.test(tok)) { frag.appendChild(document.createTextNode(' ')); return; }
            const w = document.createElement('span'); w.className = 'kword'; w.textContent = tok; out.push(w); frag.appendChild(w);
          });
          n.replaceWith(frag);
        } else if (n.nodeType === 1) walk(n);
      });
    };
    walk(this.el); this.parts = out;
  }
  /* p: 0 = oculto abajo, 1 = completo. */
  set(p) {
    p = clamp(p, 0, 1);
    if (reduce()) p = 1;
    if (Math.abs(p - this.p) < 0.0005) return;
    this.p = p;
    const n = this.parts.length;
    if (this.variant === 'head') {
      /* stagger de 12 a 25 ms equivalente: cada letra arranca un poco después de la anterior */
      const span = 0.55;
      for (let i = 0; i < n; i++) {
        const k = ease(clamp((p - (i / Math.max(1, n - 1)) * span) / (1 - span), 0, 1));
        const c = this.parts[i];
        c.style.transform = `translateY(${(1 - k) * 105}%) rotate(${(1 - k) * 6}deg)`;
        c.style.filter = k < 0.999 ? `blur(${(1 - k) * 8}px)` : '';
        c.style.opacity = k;
      }
    } else if (this.variant === 'words') {
      for (let i = 0; i < n; i++) { const k = clamp(p * (n + 3) - i, 0, 1); this.parts[i].style.opacity = 0.14 + 0.86 * k; }
    } else {
      this.el.style.opacity = p; this.el.style.transform = `translateY(${(1 - ease(p)) * 28}px)`;
    }
  }
}

/* Los nombres se "descifran" letra por letra cuando aparece una ficha. */
export function decipher(el, text, ms = 520) {
  const chars = 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ';
  if (reduce()) { el.textContent = text; return; }
  const t0 = performance.now();
  cancelAnimationFrame(el._dec);
  const step = (now) => {
    const k = clamp((now - t0) / ms, 0, 1);
    const fixed = Math.floor(k * text.length);
    el.textContent = text.slice(0, fixed) + [...text.slice(fixed)].map((c) => (c === ' ' ? ' ' : chars[(Math.random() * chars.length) | 0])).join('');
    if (k < 1) el._dec = requestAnimationFrame(step); else el.textContent = text;
  };
  el._dec = requestAnimationFrame(step);
}

/* Inclinación según la velocidad del scroll: skew 0 a 6 grados y vuelve a 0 al parar. */
export function skewFromVelocity(els, v) {
  const s = reduce() ? 0 : clamp(v / 2600, -1, 1) * 6;
  els.forEach((e) => { e.style.transform = `skewY(${s.toFixed(2)}deg)`; });
}

/* Palabras clave que respiran con el scroll: espaciado (y peso si la fuente es variable). */
export function breathe(els, scroll) {
  if (reduce()) return;
  const w = 0.5 + 0.5 * Math.sin(scroll * 0.0021);
  els.forEach((e) => { e.style.letterSpacing = `${lerp(-0.02, 0.05, w)}em`; e.style.fontVariationSettings = `"wght" ${Math.round(lerp(520, 760, w))}`; });
}

/* Efecto magnético sutil (máximo 6 px) en botones y hotspots. */
export function magnetic(el, max = 6) {
  if (reduce() || !matchMedia('(pointer: fine)').matches) return;
  el.addEventListener('pointermove', (e) => {
    const r = el.getBoundingClientRect();
    const x = clamp(((e.clientX - r.left) / r.width - 0.5) * 2, -1, 1) * max, y = clamp(((e.clientY - r.top) / r.height - 0.5) * 2, -1, 1) * max;
    el.style.transform = `translate(${x}px, ${y}px)`;
  });
  el.addEventListener('pointerleave', () => { el.style.transform = ''; });
}

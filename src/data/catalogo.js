import { NOMBRES, ESPACIOS } from './productos.js';

/* Une los nombres del prototipo con unidades y animaciones de productos_v15.json */
export async function loadCatalogo() {
  const res = await fetch(`${import.meta.env.BASE_URL}data/productos_v15.json`);
  const j = await res.json();
  const porEspacio = {};
  j.productos.forEach((p) => { porEspacio[p.espacio] = p; });
  const items = ESPACIOS.map((id) => ({
    id,
    nombre: NOMBRES[id],
    unidades: porEspacio[id]?.unidades ?? null,
    clip: porEspacio[id]?.animacion ?? `dispense_${id}`,
  }));
  return { items, grupos: j.grupos };
}

export const PARTES = [
  ['grp_letrero', 'Letrero'], ['grp_neon', 'Neón'], ['grp_vitrina', 'Vitrina'], ['grp_divisores', 'Divisores'],
  ['grp_productos_a', 'Productos A'], ['grp_productos_b', 'Productos B'], ['grp_productos_c', 'Productos C'], ['grp_espirales', 'Espirales'],
  ['grp_repisas', 'Repisas'], ['grp_fondo', 'Fondo interior'], ['grp_terminal', 'Terminal de pago'], ['grp_lector', 'Lector'],
  ['grp_teclado', 'Teclado'], ['grp_monedero', 'Monedero'], ['grp_panel_marco', 'Marco del panel'], ['grp_compuerta', 'Compuerta'],
  ['grp_bandeja', 'Bandeja'], ['grp_pantalla_lateral', 'Pantalla lateral'], ['grp_lateral_izq', 'Lateral izq.'], ['grp_lateral_der', 'Lateral der.'],
  ['grp_trasera', 'Tapa trasera'], ['grp_panel_marca', 'Panel de marca'], ['grp_zocalo', 'Zócalo'], ['grp_patas', 'Patas'], ['grp_carcasa', 'Tornillos'],
].map(([id, nombre]) => ({ id, nombre }));

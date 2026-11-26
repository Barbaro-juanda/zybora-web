/* Nombre corto, qué hace y por qué existe cada grupo del GLB v17. Textos basados en partes_v17.json.
   El interior técnico (motores, tarjetas, fuente, cableado) es ILUSTRATIVO del prototipo. */
export const AVISO_INTERIOR = 'Interior ilustrativo, no es el diseño final de ingeniería.';

export const PIEZAS = {
  grp_letrero: ['Letrero', 'Muestra el nombre y la pantalla de marca en lo alto.', 'Para que la máquina se reconozca de lejos.'],
  grp_neon: ['Neón', 'Línea de luz LED que enmarca la vitrina.', 'Hace visible la máquina y guía la mirada al producto.'],
  grp_vitrina: ['Vitrina', 'Vidrio frontal con empaques alrededor.', 'Deja ver los productos y los protege.'],
  grp_divisores: ['Divisores', 'Separan cada columna de la repisa.', 'Mantienen cada producto en su espacio.'],
  grp_productos_a: ['Productos A', 'Fila superior de productos con sus etiquetas.', 'Cada espacio A1 a A6 tiene su producto.'],
  grp_productos_b: ['Productos B', 'Fila media de productos con sus etiquetas.', 'Cada espacio B1 a B6 tiene su producto.'],
  grp_productos_c: ['Productos C', 'Fila inferior de productos con sus etiquetas.', 'Cada espacio C1 a C6 tiene su producto.'],
  grp_espirales: ['Espirales', 'Resortes que giran y empujan el producto hacia adelante.', 'Así cada producto cae solo cuando se elige.'],
  grp_motores: ['Motores', 'Motor: gira el espiral y empuja el producto.', 'Un motor por espiral permite entregar uno a la vez.'],
  grp_repisas: ['Repisas', 'Tres niveles con luz LED que sostienen los espirales.', 'Ordenan los 18 espacios en filas.'],
  grp_control: ['Control', 'Tarjeta que coordina motores, pago y conectividad.', 'Es el cerebro: decide qué motor gira y cuándo.'],
  grp_fondo: ['Fondo interior', 'Pared y piso de la vitrina.', 'Dan fondo oscuro para que los productos resalten.'],
  grp_terminal: ['Terminal de pago', 'Pago sin contacto (NFC) con su pantalla.', 'Permite pagar acercando la tarjeta o el teléfono.'],
  grp_lector: ['Lector', 'Lector de tarjeta y pantalla de estado.', 'Muestra si el pago fue aprobado.'],
  grp_teclado: ['Teclado', 'Teclado numérico y cerradura.', 'Sirve para elegir el espacio y da acceso al personal.'],
  grp_monedero: ['Monedero', 'Aceptador de billetes y monedas.', 'Deja pagar en efectivo a quien lo prefiera.'],
  grp_pago_electronica: ['Electrónica de pago', 'Tarjetas del terminal, lector y teclado, validador de billetes y módulo de conectividad.', 'Convierte cada pago en una orden para el control.'],
  grp_panel_marco: ['Marco del panel', 'Marco, placa y columna del panel de pago.', 'Sostienen y protegen los componentes de pago.'],
  grp_compuerta: ['Compuerta', 'Puerta con bisagra y guías que se abre al entregar.', 'Evita que se saquen productos sin pagar.'],
  grp_bandeja: ['Bandeja', 'Bandeja y ducto donde cae el producto.', 'Amortigua la caída y deja el producto a la mano.'],
  grp_pantalla_lateral: ['Pantalla lateral', 'Pantalla publicitaria en el costado.', 'Espacio para mensajes visibles desde el pasillo.'],
  grp_lateral_izq: ['Lateral izquierdo', 'Panel izquierdo de la carcasa.', 'Cierra y protege el interior.'],
  grp_lateral_der: ['Lateral derecho', 'Panel derecho de la carcasa.', 'Cierra y protege el interior.'],
  grp_trasera: ['Tapa trasera', 'Tapa con ventilas y entrada de energía.', 'Da servicio al interior y deja respirar la máquina.'],
  grp_panel_marca: ['Panel de marca', 'Panel bajo la vitrina con franjas de color.', 'Lleva el nombre de la marca a la altura de los ojos.'],
  grp_zocalo: ['Zócalo', 'Base de la máquina con luz inferior.', 'Da estabilidad y un remate limpio.'],
  grp_patas: ['Patas', 'Patas niveladoras.', 'Mantienen la máquina firme en pisos desiguales.'],
  grp_energia: ['Energía', 'Fuente de poder, breaker, relés y ventilador.', 'Convierte y reparte la energía, y enfría el interior.'],
  grp_cableado: ['Cableado', 'Cables de motores, alimentación, pago, validador y energía.', 'Conectan cada pieza con el control y con la energía.'],
  grp_carcasa: ['Tornillos', 'Tornillos y herrajes de la carcasa.', 'Unen los paneles entre sí.'],
};

/* Orden en que se muestran las etiquetas. */
export const ORDEN = Object.keys(PIEZAS);

/* Hotspots del capítulo "Conoce la máquina". */
export const HOTSPOTS = [
  { id: 'vitrina', nodo: 'vitrina_glass', titulo: 'Vitrina', frase: 'Muestra los 18 espacios y protege los productos.' },
  { id: 'pago', nodo: 'terminal_housing', titulo: 'Panel de pago', frase: 'Terminal sin contacto, lector de tarjeta y teclado, todo en un panel.' },
  { id: 'bandeja', nodo: 'dispense_flap', titulo: 'Bandeja', frase: 'Aquí cae el producto; la compuerta se abre para retirarlo.' },
  { id: 'lateral', nodo: 'side_screen', titulo: 'Pantalla lateral', frase: 'Una pantalla en el costado para mensajes visibles desde el pasillo.' },
  { id: 'neon', nodo: 'led_strip_top', titulo: 'Neón', frase: 'Una línea de luz que enmarca la vitrina y se ve desde lejos.' },
  { id: 'espacios', nodo: 'slot_B3', titulo: 'Espacios', frase: '18 espirales: cada una empuja un producto hacia la bandeja.' },
];

/* Rutas del cableado para el pulso de luz: destino = hacia dónde fluye. */
export const RUTAS = [
  { nodo: 'cable_motores', destino: 'ctrl_pcb', color: '#FFB487', hacia: 'control', etiqueta: 'motores → control' },
  { nodo: 'cable_pago_azul', destino: 'ctrl_pcb', color: '#7fb4ff', hacia: 'control', etiqueta: 'pago → control' },
  { nodo: 'cable_validador_amarillo', destino: 'ctrl_pcb', color: '#ffe27a', hacia: 'control', etiqueta: 'billetes → control' },
  { nodo: 'cable_alimentacion_rojo', destino: 'psu_main', color: '#ff7a7a', hacia: 'desde', etiqueta: 'energía → todo' },
  { nodo: 'cable_energia_rojo', destino: 'psu_main', color: '#ff7a7a', hacia: 'desde', etiqueta: 'energía → todo' },
  { nodo: 'cable_energia_negro', destino: 'psu_main', color: '#f7ecdd', hacia: 'desde', etiqueta: 'energía → todo' },
];

/* Los 5 productos ZYBORA Mini (de PRODUCTOS_ZYBORA_Mini.md). Sin precios ni márgenes. */
export const MINI = [
  ['Fresh Mini', 'Desodorante en spray', 'Frescura todo el día, tamaño de bolso.', 'vino'],
  ['Lip Mini', 'Bálsamo labial', 'Hidratar y proteger los labios.', 'rosa'],
  ['Glow Kit', 'Kit de piel de viaje', 'Limpiar, hidratar y proteger del sol sin frascos grandes.', 'kit'],
  ['Smile Kit', 'Kit dental de viaje', 'Higiene bucal en la mochila, la oficina o el gimnasio.', 'dental'],
  ['Carry Mini', 'Neceser con cierre', 'Organizar y llevar los productos.', 'carry'],
];

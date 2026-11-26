import * as THREE from 'three';

/* Estudio procedural: cajas de luz suaves sobre un cuarto oscuro cálido.
   No necesita HDR externo (funciona sin internet) y da reflejos creíbles al vidrio y la laca. */
export function buildStudioEnvironment(renderer) {
  const env = new THREE.Scene();
  env.background = new THREE.Color('#1d0a0f');

  const room = new THREE.Mesh(
    new THREE.BoxGeometry(20, 12, 20),
    new THREE.MeshBasicMaterial({ color: '#34161c', side: THREE.BackSide }),
  );
  room.position.y = 5;
  env.add(room);

  const box = (w, h, color, intensity, x, y, z, ry = 0) => {
    const c = new THREE.Color(color).multiplyScalar(intensity);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.rotation.y = ry;
    env.add(m);
  };
  /* softbox principal, relleno rosado, contraluz durazno y techo difuso */
  box(6, 4.5, '#fff1e2', 9, 4.5, 4.4, 6.5, -0.65);
  box(4, 6, '#ffc6d8', 4.2, -7, 3.2, 3, 1.25);
  box(8, 2.2, '#ffb487', 6.5, -2, 4.6, -8.5, 0);
  box(3, 6, '#e3a6ff', 3.2, 8.5, 3, -2.5, -1.45);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe9d8').multiplyScalar(2.2) }));
  ceil.rotation.x = Math.PI / 2; ceil.position.y = 10.8;
  env.add(ceil);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env, 0.035).texture;
  pmrem.dispose();
  return tex;
}

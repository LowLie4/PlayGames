// Piezas comunes de las vistas de las carreras hacia delante (puertas, tobogán, avalancha):
// pista, línea de meta, avatares que corren y cámara que sigue desde detrás.
import { THREE, mat, makeAvatars, animateAnimal } from '../render.js';

/** Suelo, pista con bordes y meta a cuadros. Devuelve el grupo de la pista. */
export function buildTrack(W, { half, z0, z1, color = '#f1faee', alt = '#a8dadc', side = '#457b9d', ground = '#9ad1d4', tile = 1.5, y = 0, walls = true }) {
  const len = z0 - z1;
  const mid = (z0 + z1) / 2;
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.PlaneGeometry(120, len + 80), mat(ground));
  base.rotation.x = -Math.PI / 2;
  base.position.set(0, y - 0.6, mid);
  g.add(base);
  const cols = Math.round((half * 2) / tile);
  for (let r = 0, z = z1 - 3; z < z0 + 4; z += tile, r++) {
    for (let i = 0; i < cols; i++) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(tile, 0.2, tile), mat((r + i) % 2 ? color : alt));
      t.position.set(-half + (i + 0.5) * tile, y - 0.1, z);
      t.receiveShadow = true;
      g.add(t);
    }
  }
  if (walls) for (const s of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, len + 8), mat(side));
    wall.position.set(s * (half + 0.25), y + 0.25, mid + 0.5);
    g.add(wall);
  }
  g.add(finishLine(half, z1, y));
  W.add(g);
  return g;
}

/** Meta a cuadros con un arco. */
export function finishLine(half, z, y = 0) {
  const g = new THREE.Group();
  const n = 10;
  for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) {
    const c = new THREE.Mesh(new THREE.BoxGeometry((half * 2) / n, 0.05, 0.5), mat((i + j) % 2 ? '#24203f' : '#ffffff'));
    c.position.set(-half + (i + 0.5) * ((half * 2) / n), y + 0.03, z - 0.25 + j * 0.5);
    g.add(c);
  }
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 4.5, 10), mat('#ff5a5f'));
    post.position.set(s * (half + 0.6), y + 2.25, z);
    g.add(post);
  }
  const top = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 1.8, 0.7, 0.4), mat('#ffd23f'));
  top.position.set(0, y + 4.5, z);
  g.add(top);
  return g;
}

/** Avatares de los corredores, mirando hacia delante (-z). */
export function raceAvatars(W, players, pids) {
  const av = makeAvatars(players, pids);
  for (const pid of pids) { av[pid].rotation.y = Math.PI; W.add(av[pid]); }
  return av;
}

/** Coloca y anima un avatar. */
export function poseRunner(av, p, time, { y = 0, air = false, stun = 0, lean = 0 } = {}) {
  av.visible = p.connected !== false;
  av.position.set(p.x, y, p.z);
  const sp = Math.hypot(p.vx || 0, p.vz || 0);
  if (sp > 0.3 && !stun) av.rotation.y = Math.atan2(p.vx || 0, p.vz || 0);
  av.rotation.x = lean;
  av.rotation.z = stun > 0 ? Math.sin(time * 25) * 0.35 : 0;
  animateAnimal(av, time, { speed: sp, air, happy: !!p.done, sad: stun > 0 });
}

/**
 * Cámara de carrera: detrás y por encima de quien se sigue (uno mismo o el que va primero).
 * Devuelve una función `update(dt, target)`.
 */
export function raceCamera(gfx, { height = 7, back = 9, ahead = 6, xk = 0.4, y = () => 0 } = {}) {
  const P = new THREE.Vector3(), L = new THREE.Vector3();
  let first = true;
  return (dt, t) => {
    if (!t) return;
    const yy = y(t);
    P.set(t.x * xk, yy + height, t.z + back);
    L.set(t.x * xk, yy + 1, t.z - ahead);
    gfx.setCamera(P, L, first ? 1 : Math.min(1, dt * 4));
    first = false;
  };
}

/** A quién sigue la cámara: a uno mismo; si no juega, al que va primero (z más baja). */
export function leader(sim, selfPid) {
  const me = sim.P[selfPid];
  if (me) return me;
  return sim.pids.map((p) => sim.P[p]).filter((p) => p.connected !== false).sort((a, b) => a.z - b.z)[0];
}

export { THREE, mat };

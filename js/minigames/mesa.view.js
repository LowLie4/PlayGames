// Piezas comunes de las vistas de mesa (ping pong y hockey): marcador flotante, rival de la
// máquina y cámara detrás de tu lado de la mesa.
import { THREE, makeAnimal, makeLabel } from '../render.js';

/** Marcador «2 - 1» flotante con los colores de cada lado. set(a, b, colA, colB). */
export function scoreSprite() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 96;
  const x = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(1.8, 0.68, 1);
  s.renderOrder = 11;
  let last = '';
  s.userData.set = (a, b, colA = '#fff', colB = '#fff', mid = '-') => {
    const key = `${a}|${b}|${colA}|${colB}|${mid}`;
    if (key === last) return;
    last = key;
    x.clearRect(0, 0, 256, 96);
    x.fillStyle = 'rgba(20,20,40,0.7)';
    x.beginPath(); x.roundRect(8, 8, 240, 80, 30); x.fill();
    x.font = '900 52px Nunito, sans-serif';
    x.textBaseline = 'middle'; x.textAlign = 'center';
    x.fillStyle = colA; x.fillText(String(a), 70, 50);
    x.fillStyle = '#ffffff'; x.fillText(mid, 128, 48);
    x.fillStyle = colB; x.fillText(String(b), 186, 50);
    tex.needsUpdate = true;
  };
  return s;
}

/** Rival de la máquina: un robot gris con su etiqueta. */
export function cpuAvatar() {
  const g = makeAnimal('oso', '#adb5bd', { sombrero: 'casco', gafas: 'sol', cuello: 'ninguno', piel: 'lisa' });
  const l = makeLabel('🤖 Máquina');
  l.position.y = 2.3;
  g.add(l);
  return g;
}

/**
 * Cámara detrás del lado `side` (0 = cercano, z positiva; 1 = lejano) de la mesa en x = tx.
 * Sin lado (espectador) mira la mesa desde arriba.
 */
export function tableCamera(gfx, { tx, side, dist, height, look = 0.6, k = 1 }) {
  const s = side === 1 ? -1 : 1;
  if (side == null) gfx.setCamera(new THREE.Vector3(tx, height + 3, dist * 0.35), new THREE.Vector3(tx, 0, 0), k);
  else gfx.setCamera(new THREE.Vector3(tx, height, s * dist), new THREE.Vector3(tx, look, -s * 0.6), k);
}

/** Cámara general sobre todas las mesas (para quien mira sin jugar). */
export function overviewCamera(gfx, count, gap, k = 1) {
  const w = Math.max(1, count) * gap;
  gfx.setCamera(new THREE.Vector3(0, 4 + w * 0.55, 3 + w * 0.5), new THREE.Vector3(0, 0, 0), k);
}

export { THREE };

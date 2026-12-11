// Vista del Tobogán: una rampa azul que baja entre bordes de colores. Rocas grises, vallas de rayas,
// charcos de barro, turbos con flechas y rampas amarillas. La cámara va detrás, a ras de pista.
import { finishLine, raceAvatars, poseRunner, raceCamera, leader, THREE, mat } from './carrera.view.js';
import { TB_HALF, TB_LEN } from './tobogan.js';

const SLOPE = 0.12;
export const yAt = (z) => z * SLOPE; // la pista baja según avanzas (z negativa)

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const ang = -Math.atan(SLOPE); // la parte de atrás (z positiva) queda más alta
  const len = TB_LEN + 30;
  const tilt = (m, z) => { m.rotation.x = ang; m.position.z = z; return m; };
  // Pista: tramos de color alterno para notar la velocidad
  for (let z = 10; z > -TB_LEN - 20; z -= 10) {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(TB_HALF * 2, 0.3, 10.05), mat(Math.round(z / 10) % 2 ? '#48cae4' : '#00b4d8'));
    tilt(seg, z - 5);
    seg.position.y = yAt(z - 5) - 0.15;
    seg.receiveShadow = true;
    W.add(seg);
    for (const s of [-1, 1]) {
      const rim = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1, 10.05), mat(Math.round(z / 10) % 2 ? '#ffd23f' : '#ff8c42'));
      tilt(rim, z - 5);
      rim.position.set(s * (TB_HALF + 0.25), yAt(z - 5) + 0.3, z - 5);
      W.add(rim);
    }
  }
  // Monte debajo (para que no flote) y meta
  const hill = new THREE.Mesh(new THREE.BoxGeometry(60, 6, len), mat('#7bc950'));
  tilt(hill, -TB_LEN / 2);
  hill.position.y = yAt(-TB_LEN / 2) - 3.4;
  W.add(hill);
  const fin = finishLine(TB_HALF, -TB_LEN, yAt(-TB_LEN));
  W.add(fin);

  for (const o of sim.plan) {
    const y = yAt(o.z);
    let m;
    if (o.k === 'roca') {
      m = new THREE.Mesh(new THREE.DodecahedronGeometry(o.w + 0.1, 0), mat('#8d99ae'));
      m.position.set(o.x, y + 0.55, o.z);
      m.rotation.set(o.x, o.z, 0);
      m.castShadow = true;
    } else if (o.k === 'valla') {
      m = new THREE.Group();
      for (let i = 0; i < 8; i++) {
        const b = new THREE.Mesh(new THREE.BoxGeometry((TB_HALF * 2) / 8, 0.25, 0.25), mat(i % 2 ? '#ffffff' : '#ff5a5f'));
        b.position.set(-TB_HALF + ((i + 0.5) * TB_HALF * 2) / 8, 0.45, 0);
        m.add(b);
      }
      for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.6, 0.15), mat('#ffffff')); p.position.set(s * (TB_HALF - 0.3), 0.3, 0); m.add(p); }
      m.position.set(0, y, o.z);
    } else if (o.k === 'barro') {
      m = new THREE.Mesh(new THREE.BoxGeometry(o.w * 2, 0.06, o.d * 2), mat('#7f5539'));
      tilt(m, o.z);
      m.position.set(o.x, y + 0.04, o.z);
    } else if (o.k === 'turbo') {
      m = new THREE.Group();
      const pad = new THREE.Mesh(new THREE.BoxGeometry(o.w * 2, 0.06, o.d * 2), mat('#3ec300', { emissive: '#3ec300', emissiveIntensity: 0.4 }));
      m.add(pad);
      for (let i = 0; i < 2; i++) {
        const ar = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.6, 3), mat('#ffffff'));
        ar.rotation.x = -Math.PI / 2;
        ar.position.set(0, 0.06, -0.3 + i * 0.6 - 0.1);
        m.add(ar);
      }
      tilt(m, o.z);
      m.position.set(o.x, y + 0.04, o.z);
    } else if (o.k === 'rampa') {
      m = new THREE.Mesh(new THREE.BoxGeometry(o.w * 2, 0.15, o.d * 2.4), mat('#ffd23f'));
      m.rotation.x = ang + 0.35;
      m.position.set(o.x, y + 0.3, o.z);
    }
    if (m) W.add(m);
  }

  const avatars = raceAvatars(W, players, sim.pids);
  const cam = raceCamera(gfx, { height: 4.5, back: 8, ahead: 8, xk: 0.5, y: (t) => yAt(t.z) });
  let time = 0, hint = 3.5;
  ctx.ui.prompt('🛝 ←/→ para girar · [A] para saltar');

  function update(dt) {
    time += dt;
    if (hint > 0) { hint -= dt; if (hint <= 0) ctx.ui.prompt(''); }
    for (const pid of sim.pids) {
      const p = sim.P[pid];
      poseRunner(avatars[pid], { ...p, vz: -p.v }, time, { y: yAt(p.z) + p.y, air: p.y > 0.05, stun: p.stun, lean: p.y > 0.05 ? -0.2 : 0.15 });
      avatars[pid].rotation.y = Math.PI + Math.atan2(-p.vx, p.v || 1) * 0.6;
    }
    cam(dt, leader(sim, selfPid));
    for (const e of sim.fx) {
      const p = sim.P[e.pid];
      if (!p) continue;
      const at = new THREE.Vector3(p.x, yAt(p.z) + 1 + p.y, p.z);
      const mine = e.pid === selfPid;
      if (e.k === 'hit') { gfx.burst(at, '#8d99ae', 10, 4); if (mine) { ctx.sfx('bonk'); gfx.shake(0.4); ctx.rumble(200, 0.8); } }
      if (e.k === 'turbo') { gfx.burst(at, '#3ec300', 10, 4); if (mine) { ctx.sfx('dash'); ctx.ui.big('¡TURBO!', '#3ec300'); } }
      if (e.k === 'ramp' && mine) ctx.sfx('jump');
      if (e.k === 'jump' && mine) ctx.sfx('jump');
      if (e.k === 'goal') {
        gfx.burst(at, players[e.pid]?.color ?? '#fff', 18, 5);
        if (mine) { ctx.sfx('fanfare'); ctx.ui.big('¡META!', '#3ec300'); gfx.confetti(80); } else ctx.sfx('good');
      }
    }
    sim.fx.length = 0;
  }

  return { update, dispose() { ctx.ui.prompt(''); } };
}

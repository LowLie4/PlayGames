// Vista de Avalancha: una ladera nevada con pilares de piedra. Las bolas (de nieve, con rayas para
// que se note que ruedan) bajan desde la cima; al chocar con un pilar revientan en una nube blanca.
import { finishLine, raceAvatars, poseRunner, raceCamera, leader, THREE, mat } from './carrera.view.js';
import { AV_HALF, AV_START, AV_GOAL, AV_TOP, PILLAR, ballAt } from './avalancha.js';

const SLOPE = 0.14;
const yAt = (z) => -z * SLOPE; // la cuesta sube hacia la cima (z negativa)

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const ang = Math.atan(SLOPE); // la parte de delante (z negativa) más alta
  const tilt = (m, z) => { m.rotation.x = ang; m.position.z = z; return m; };
  for (let z = AV_START + 12; z > AV_TOP - 12; z -= 8) {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(AV_HALF * 2, 0.3, 8.05), mat(Math.round(z / 8) % 2 ? '#f1faee' : '#e3f2fd'));
    tilt(seg, z - 4);
    seg.position.y = yAt(z - 4) - 0.15;
    seg.receiveShadow = true;
    W.add(seg);
    for (const s of [-1, 1]) {
      const rim = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.2, 8.05), mat('#6d6875'));
      tilt(rim, z - 4);
      rim.position.set(s * (AV_HALF + 0.3), yAt(z - 4) + 0.4, z - 4);
      W.add(rim);
    }
  }
  const hill = new THREE.Mesh(new THREE.BoxGeometry(80, 8, 110), mat('#b7e4c7'));
  tilt(hill, (AV_START + AV_TOP) / 2);
  hill.position.y = yAt((AV_START + AV_TOP) / 2) - 4.4;
  W.add(hill);
  W.add(finishLine(AV_HALF, AV_GOAL, yAt(AV_GOAL)));
  for (const q of sim.plan.pillars) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(PILLAR * 2, 2.6, PILLAR * 2), mat('#8d99ae'));
    m.position.set(q.x, yAt(q.z) + 1.3, q.z);
    m.castShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(PILLAR * 2.4, 0.3, PILLAR * 2.4), mat('#adb5bd'));
    cap.position.set(q.x, yAt(q.z) + 2.7, q.z);
    W.add(m, cap);
  }
  // Bolas: se crean al salir y se quitan al reventar
  const ballMat = mat('#ffffff'), stripe = mat('#90e0ef');
  const live = new Map();
  function makeBall(b) {
    const g = new THREE.Group();
    const s = new THREE.Mesh(new THREE.SphereGeometry(b.r, 14, 10), ballMat);
    s.castShadow = true;
    const band = new THREE.Mesh(new THREE.TorusGeometry(b.r * 1.0, b.r * 0.08, 6, 18), stripe);
    band.rotation.y = Math.PI / 2;
    g.add(s, band);
    W.add(g);
    return g;
  }

  const avatars = raceAvatars(W, players, sim.pids);
  const cam = raceCamera(gfx, { height: 6, back: 8.5, ahead: 6, y: (t) => yAt(t.z) });
  let time = 0, hint = 4;
  ctx.ui.prompt('⛰️ ¡Arriba! [A] saltar · [B] empujar');

  function update(dt) {
    time += dt;
    if (hint > 0) { hint -= dt; if (hint <= 0) ctx.ui.prompt(''); }
    sim.plan.balls.forEach((b, i) => {
      const z = ballAt(b, sim.t);
      let g = live.get(i);
      if (z == null) {
        if (g) {
          W.remove(g);
          live.delete(i);
          if (sim.t > b.t0 && Math.abs(b.zEnd - gfx.camLook.z) < 20) {
            gfx.burst(new THREE.Vector3(b.x, yAt(b.zEnd) + b.r, b.zEnd), '#ffffff', 16, 5);
            ctx.sfx('smash');
          }
        }
        return;
      }
      if (!g) { g = makeBall(b); live.set(i, g); }
      g.position.set(b.x, yAt(z) + b.r, z);
      g.rotation.x = (z - AV_TOP) / b.r;
    });
    for (const pid of sim.pids) {
      const p = sim.P[pid];
      poseRunner(avatars[pid], p, time, { y: yAt(p.z) + p.y, air: p.y > 0.05, stun: p.stun, lean: p.dashT > 0 ? -0.5 : 0 });
      if (p.stun > 0.3 && p.hits) avatars[pid].rotation.x = time * 12; // rodando cuesta abajo
    }
    cam(dt, leader(sim, selfPid));
    for (const e of sim.fx) {
      const p = sim.P[e.pid];
      const mine = e.pid === selfPid;
      if (e.k === 'hit' && p) {
        gfx.burst(new THREE.Vector3(p.x, yAt(p.z) + 1, p.z), '#ffffff', 14, 5);
        if (mine) { ctx.sfx('bonk'); ctx.ui.big('¡ARROLLADO!', '#00a6ed'); gfx.shake(0.6); ctx.rumble(300, 1); } else ctx.sfx('bump');
      }
      if (e.k === 'jump' && mine) ctx.sfx('jump');
      if (e.k === 'shove' && mine) ctx.sfx('dash');
      if (e.k === 'shoved') {
        if (mine) { ctx.sfx('bump'); ctx.ui.big('¡EMPUJÓN!', '#ff8c42'); ctx.rumble(120, 0.6); }
        else if (e.by === selfPid) ctx.sfx('smash');
      }
      if (e.k === 'goal' && p) {
        gfx.burst(new THREE.Vector3(p.x, yAt(p.z) + 1.2, p.z), players[e.pid]?.color ?? '#fff', 18, 5);
        if (mine) { ctx.sfx('fanfare'); ctx.ui.big('¡CIMA!', '#3ec300'); gfx.confetti(80); } else ctx.sfx('good');
      }
    }
    sim.fx.length = 0;
  }

  return {
    update,
    dispose() { ctx.ui.prompt(''); for (const g of live.values()) W.remove(g); live.clear(); },
  };
}

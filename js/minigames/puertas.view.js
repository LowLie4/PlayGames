// Vista de Muro de puertas: muros de colores con puertas amarillas iguales. Al abrirse una buena
// cae hacia delante; las de pega se vuelven rojas con una cruz para todos.
import { buildTrack, raceAvatars, poseRunner, raceCamera, leader, THREE, mat } from './carrera.view.js';
import { PU_HALF, PU_START, PU_GOAL, DOOR } from './puertas.js';

const WALL_H = 3.2, DOOR_H = 2.4, THICK = 0.35;
const WALL_COLORS = ['#9b5de5', '#00a6ed', '#f15bb5', '#3ec300', '#ff8c42', '#457b9d'];

function crossMesh() {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.5, 0.05), mat('#ffffff'));
    bar.rotation.z = s * Math.PI / 4;
    g.add(bar);
  }
  return g;
}

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  buildTrack(W, { half: PU_HALF, z0: PU_START + 4, z1: PU_GOAL, color: '#fff7e0', alt: '#ffe8b0', side: '#e76f51' });
  const doors = sim.plan.map((w, k) => {
    const col = WALL_COLORS[k % WALL_COLORS.length];
    // Postes entre puertas y dintel
    const starts = [-PU_HALF, ...w.doors.map((d) => d.x + d.hw)];
    const ends = [...w.doors.map((d) => d.x - d.hw), PU_HALF];
    for (let i = 0; i < starts.length; i++) {
      const a = starts[i], b = ends[i];
      if (b - a < 0.01) continue;
      const post = new THREE.Mesh(new THREE.BoxGeometry(b - a, WALL_H, THICK), mat(col));
      post.position.set((a + b) / 2, WALL_H / 2, w.z);
      post.castShadow = true;
      W.add(post);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(PU_HALF * 2, WALL_H - DOOR_H, THICK), mat(col));
    lintel.position.set(0, DOOR_H + (WALL_H - DOOR_H) / 2, w.z);
    W.add(lintel);
    return w.doors.map((d) => {
      // Bisagra abajo: al abrirse la puerta cae hacia delante (-z)
      const hinge = new THREE.Group();
      hinge.position.set(d.x, 0, w.z - THICK / 2);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(d.hw * 2, DOOR_H, THICK * 0.8), mat('#ffd23f'));
      panel.position.set(0, DOOR_H / 2, THICK / 2);
      panel.castShadow = true;
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), mat('#8d6e63'));
      knob.position.set(d.hw * 0.6, DOOR_H * 0.45, THICK * 0.9);
      const q = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.07, 6, 14, Math.PI * 1.4), mat('#ffffff'));
      q.position.set(0, DOOR_H * 0.62, THICK * 0.9);
      q.rotation.z = -Math.PI * 0.2;
      const x = crossMesh();
      x.position.set(0, DOOR_H * 0.5, THICK * 0.95);
      x.visible = false;
      hinge.add(panel, knob, q, x);
      W.add(hinge);
      return { hinge, panel, q, x, open: 0, st: DOOR.UNKNOWN, shake: 0 };
    });
  });

  const avatars = raceAvatars(W, players, sim.pids);
  const cam = raceCamera(gfx, { height: 6.5, back: 8.5, ahead: 6 });
  let time = 0, hint = 4;
  ctx.ui.prompt('🚪 ¡Elige puerta! Algunas son de pega');

  function update(dt) {
    time += dt;
    if (hint > 0) { hint -= dt; if (hint <= 0) ctx.ui.prompt(''); }
    sim.state.forEach((row, k) => row.forEach((st, i) => {
      const d = doors[k][i];
      if (st !== d.st) {
        d.st = st;
        if (st === DOOR.FAKE) { d.panel.material = mat('#ff5a5f'); d.q.visible = false; d.x.visible = true; d.shake = 0.4; }
      }
      if (st === DOOR.OPEN) d.open = Math.min(1, d.open + dt * 3);
      d.hinge.rotation.x = -d.open * Math.PI / 2 * 0.95;
      d.shake = Math.max(0, d.shake - dt);
      d.hinge.position.x = sim.plan[k].doors[i].x + Math.sin(time * 60) * d.shake * 0.15;
    }));
    for (const pid of sim.pids) {
      const p = sim.P[pid];
      const diving = p.dive > 0;
      poseRunner(avatars[pid], p, time, { y: diving ? 0.35 : 0, stun: p.stun, lean: diving ? -1.2 : 0 });
    }
    cam(dt, leader(sim, selfPid));
    for (const e of sim.fx) {
      const p = sim.P[e.pid];
      const d = e.w != null ? sim.plan[e.w] : null;
      if (e.k === 'open' && d) {
        gfx.burst(new THREE.Vector3(d.doors[e.i].x, 1.2, d.z), '#ffd23f', 12, 4);
        if (Math.abs(d.z - gfx.camLook.z) < 14) ctx.sfx('bump');
      }
      if (e.k === 'fake' && d) {
        gfx.burst(new THREE.Vector3(d.doors[e.i].x, 1.4, d.z + 0.3), '#ff5a5f', 10, 3);
        if (Math.abs(d.z - gfx.camLook.z) < 14) ctx.sfx('bad');
      }
      if ((e.k === 'fake' || e.k === 'bump') && e.pid === selfPid) { ctx.sfx('bonk'); ctx.ui.big('¡DE PEGA!', '#ff5a5f'); gfx.shake(0.4); ctx.rumble(200, 0.8); }
      if (e.k === 'dive' && e.pid === selfPid) ctx.sfx('whoosh');
      if (e.k === 'goal' && p) {
        gfx.burst(new THREE.Vector3(p.x, 1.2, p.z), players[e.pid]?.color ?? '#fff', 18, 5);
        if (e.pid === selfPid) { ctx.sfx('fanfare'); ctx.ui.big('¡META!', '#3ec300'); gfx.confetti(80); } else ctx.sfx('good');
      }
    }
    sim.fx.length = 0;
  }

  return { update, dispose() { ctx.ui.prompt(''); } };
}

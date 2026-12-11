// PINTURA — pinta el suelo de tu color pisándolo. Con A lanzas un chapuzón de pintura
// alrededor (recarga lenta) y los botes que aparecen pintan todavía más. Gana quien tenga más casillas.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, moveXZ, collideDiscs, reconcile, syncTime, steer, r3 } from './common.js';

export const PI_DURATION = 40;
export const PI_G = 20; // casillas por lado
export const PI_CELL = 0.9;
export const PI_HALF = (PI_G * PI_CELL) / 2;
export const PI_SPLASH_CD = 3;
const BUCKET_TIMES = [6, 13, 20, 27, 33];
const BUCKET_LIFE = 6;

export const cellOf = (x, z) => {
  const i = Math.floor((x + PI_HALF) / PI_CELL), j = Math.floor((z + PI_HALF) / PI_CELL);
  return i < 0 || j < 0 || i >= PI_G || j >= PI_G ? -1 : j * PI_G + i;
};
export const cellCenter = (c) => [((c % PI_G) + 0.5) * PI_CELL - PI_HALF, (Math.floor(c / PI_G) + 0.5) * PI_CELL - PI_HALF];

export function createSim(seed, pids) {
  const rng = makeRng(mixSeed(seed, 'pintura'));
  const buckets = BUCKET_TIMES.map((t) => ({ t, x: r3(rng.range(-PI_HALF + 1.5, PI_HALF - 1.5)), z: r3(rng.range(-PI_HALF + 1.5, PI_HALF - 1.5)), taken: -1 }));
  const grid = new Uint8Array(PI_G * PI_G); // 0 = vacía, i+1 = jugador i (índice en pids)
  const P = {};
  const n = pids.length;
  pids.forEach((pid, i) => {
    const a = (i / n) * Math.PI * 2 + Math.PI / 4;
    P[pid] = { pid, idx: i, x: Math.cos(a) * 6, z: Math.sin(a) * 6, vx: 0, vz: 0, face: a + Math.PI, cd: 1, cells: 0, connected: true };
  });
  const list = pids.map((p) => P[p]);
  const sim = {
    t: 0, done: false, pids, P, grid, buckets, fx: [], remote: false, dirty: true,
    step(dt, inputs) {
      if (sim.done) return;
      sim.t += dt;
      for (const p of list) {
        if (!p.connected) continue;
        const inp = inputs[p.pid] || {};
        p.cd = Math.max(0, p.cd - dt);
        moveXZ(p, inp, dt, { accel: 34, max: 6, friction: 5 });
        const lim = PI_HALF - 0.35;
        if (Math.abs(p.x) > lim) { p.x = Math.sign(p.x) * lim; p.vx *= -0.3; }
        if (Math.abs(p.z) > lim) { p.z = Math.sign(p.z) * lim; p.vz *= -0.3; }
        if (inp.aPress && p.cd <= 0) {
          p.cd = PI_SPLASH_CD;
          if (!sim.remote) paintDisc(p, 2.3);
          sim.fx.push({ k: 'splash', pid: p.pid, x: p.x, z: p.z, r: 2.3 });
        }
      }
      collideDiscs(list.filter((p) => p.connected), 0.45, { restitution: 0.7 });
      if (!sim.remote) {
        for (const p of list) if (p.connected) paint(cellOf(p.x, p.z), p.idx);
        for (const b of buckets) {
          if (b.taken >= 0 || sim.t < b.t || sim.t > b.t + BUCKET_LIFE) continue;
          for (const p of list) {
            if (!p.connected || Math.hypot(p.x - b.x, p.z - b.z) > 0.9) continue;
            b.taken = p.idx;
            paintDisc({ x: b.x, z: b.z, idx: p.idx }, 3.6);
            sim.fx.push({ k: 'bucket', pid: p.pid, x: b.x, z: b.z, r: 3.6 });
            break;
          }
        }
        if (sim.t >= PI_DURATION) sim.done = true;
      }
      recount();
    },
    action() {},
    results() {
      return rankEntries(list.map((p) => ({ pid: p.pid, score: p.cells })));
    },
    snapshot() {
      let g = '';
      for (let i = 0; i < grid.length; i++) g += grid[i];
      return [
        [r3(sim.t), sim.done ? 1 : 0, buckets.map((b) => b.taken).join(',')],
        list.map((p) => [r3(p.x), r3(p.z), r3(p.vx), r3(p.vz), r3(p.face), r3(p.cd), p.connected ? 1 : 0]),
        g,
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows, g] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      String(h[2] || '').split(',').forEach((v, i) => {
        const b = buckets[i];
        if (!b) return;
        const tk = Number(v);
        if (b.taken < 0 && tk >= 0) { const who = list[tk]; sim.fx.push({ k: 'bucket', pid: who?.pid ?? -1, x: b.x, z: b.z, r: 3.6 }); }
        b.taken = tk;
      });
      if (typeof g === 'string' && g.length === grid.length) {
        for (let i = 0; i < grid.length; i++) {
          const v = g.charCodeAt(i) - 48;
          if (grid[i] !== v) { grid[i] = v; sim.dirty = true; }
        }
      }
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        p.connected = !!row[6];
        const remote = { x: row[0], z: row[1] };
        if (p.pid === selfPid) {
          reconcile(p, remote, ['x', null, 'z'], { snap: 1.6, blend: 0.12 });
          if (row[5] > p.cd + 0.5) p.cd = row[5];
          return;
        }
        Object.assign(p, remote);
        p.vx = row[2]; p.vz = row[3]; p.face = row[4]; p.cd = row[5];
      });
      recount();
    },
    botInput(pid, rng2) {
      const p = P[pid];
      p.retarget = (p.retarget ?? 0) - 1 / 60;
      for (const b of buckets) {
        if (b.taken < 0 && sim.t >= b.t && sim.t < b.t + BUCKET_LIFE && Math.hypot(b.x - p.x, b.z - p.z) < 7) return steer(p, b.x, b.z, 0.3);
      }
      if (p.retarget <= 0 || p.tx === undefined) {
        p.retarget = rng2.range(0.4, 0.9);
        let best = null, bs = -1e9;
        for (let k = 0; k < 14; k++) {
          const c = rng2.int(0, grid.length - 1);
          const [cx, cz] = cellCenter(c);
          const d = Math.hypot(cx - p.x, cz - p.z);
          const own = grid[c] === p.idx + 1;
          const sc = (own ? -6 : grid[c] ? 3 : 2) - d * 0.45 + countAround(cx, cz, 1.8, p.idx) * 0.4;
          if (sc > bs) { bs = sc; best = [cx, cz]; }
        }
        [p.tx, p.tz] = best;
      }
      const inp = steer(p, p.tx, p.tz, 0.4);
      if (p.cd <= 0 && countAround(p.x, p.z, 2.3, p.idx) >= 9 && rng2.chance(0.2)) inp.aPress = true;
      return inp;
    },
    dropPlayer(pid) { if (P[pid]) P[pid].connected = false; },
    hud(pid) {
      const p = P[pid];
      const total = PI_G * PI_G;
      if (!p) return `Líder: ${Math.max(...list.map((o) => o.cells))} casillas`;
      return `🎨 ${Math.round((p.cells / total) * 100)} %` + (p.cd > 0 ? ` · chapuzón en ${Math.ceil(p.cd)}` : ' · ¡chapuzón listo! ([A])');
    },
  };
  function paint(c, idx) {
    if (c < 0 || grid[c] === idx + 1) return;
    grid[c] = idx + 1;
    sim.dirty = true;
  }
  function paintDisc(p, r) {
    for (let j = 0; j < PI_G; j++) for (let i = 0; i < PI_G; i++) {
      const c = j * PI_G + i;
      const [cx, cz] = cellCenter(c);
      if (Math.hypot(cx - p.x, cz - p.z) <= r) paint(c, p.idx);
    }
  }
  function countAround(x, z, r, idx) {
    let k = 0;
    const i0 = Math.max(0, Math.floor((x - r + PI_HALF) / PI_CELL)), i1 = Math.min(PI_G - 1, Math.floor((x + r + PI_HALF) / PI_CELL));
    const j0 = Math.max(0, Math.floor((z - r + PI_HALF) / PI_CELL)), j1 = Math.min(PI_G - 1, Math.floor((z + r + PI_HALF) / PI_CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const c = j * PI_G + i;
      const [cx, cz] = cellCenter(c);
      if (Math.hypot(cx - x, cz - z) <= r && grid[c] !== idx + 1) k++;
    }
    return k;
  }
  function recount() {
    const cnt = new Array(n).fill(0);
    for (let i = 0; i < grid.length; i++) if (grid[i]) cnt[grid[i] - 1]++;
    list.forEach((p, i) => (p.cells = cnt[i]));
  }
  return sim;
}

export default {
  id: 'pintura',
  name: 'Pintura',
  icon: '🎨',
  kind: 'Territorio',
  desc: 'Pinta el suelo de tu color pisándolo y pisa la pintura de los demás. [A] = chapuzón de pintura; los botes pintan aún más.',
  controls: { move: true, a: 'Chapuzón', keys: 'WASD/flechas para moverte, ESPACIO para el chapuzón' },
  duration: PI_DURATION,
  resultLabel: (e) => `${e.score} casillas`,
  createSim,
  loadView: () => import('./pintura.view.js'),
};

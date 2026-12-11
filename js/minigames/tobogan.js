// TOBOGÁN — carrera cuesta abajo en la que avanzas solo: tú solo giras y saltas. Esquiva rocas,
// salta vallas y charcos de barro, pisa los turbos y las rampas. Los corredores no chocan entre sí.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, r3, syncTime, reconcile } from './common.js';

export const TB_DURATION = 50;
export const TB_HALF = 4;
export const TB_LEN = 260; // la meta está en z = -TB_LEN
export const TB_LAST = 8;
export const BASE = 11, TURBO = 17, MUD = 4.5, SLOW = 2.5, ACC = 6, STEER = 7;
export const GRAV = 26, JUMP = 8.5, RAMP = 11;
export const ROCK_R = 0.7, PR = 0.35;

/**
 * Obstáculos por tramos: {k: 'roca'|'valla'|'barro'|'turbo'|'rampa', x, z, w (medio ancho), d (medio largo)}.
 */
export function toboganPlan(seed) {
  const rng = makeRng(mixSeed(seed, 'tobogan'));
  const obs = [];
  const add = (k, x, z, w, d) => obs.push({ k, x: r3(x), z: r3(z), w: r3(w), d: r3(d) });
  let z = -18;
  const kinds = ['rocas', 'valla', 'barro', 'slalom', 'rampa', 'rocas', 'barro', 'valla', 'slalom', 'rocas', 'rampa', 'valla'];
  const order = rng.shuffle(kinds);
  for (const kind of order) {
    if (z < -TB_LEN + 25) break;
    switch (kind) {
      case 'rocas': {
        // Fila de rocas con uno o dos huecos
        const holes = new Set(rng.shuffle([0, 1, 2, 3, 4]).slice(0, rng.int(1, 2)));
        for (let i = 0; i < 5; i++) if (!holes.has(i)) add('roca', -TB_HALF + 0.8 + i * 1.6, z, ROCK_R, ROCK_R);
        if (rng.chance(0.6)) { const i = [...holes][0]; add('turbo', -TB_HALF + 0.8 + i * 1.6, z - 4, 0.6, 1); }
        z -= 16;
        break;
      }
      case 'valla':
        add('valla', 0, z, TB_HALF, 0.25);
        z -= 15;
        break;
      case 'barro': {
        // Charco que ocupa casi todo: por un lado hay turbo, por el otro hay que saltar
        const side = rng.chance(0.5) ? -1 : 1;
        add('barro', -side * 0.8, z - 3, TB_HALF - 1.4, 3.5);
        add('turbo', side * (TB_HALF - 0.7), z - 3, 0.6, 1.2);
        z -= 18;
        break;
      }
      case 'slalom':
        for (let i = 0; i < 4; i++) add('roca', (i % 2 ? 1 : -1) * rng.range(0.6, 2.2), z - i * 4.5, ROCK_R, ROCK_R);
        z -= 22;
        break;
      case 'rampa': {
        const x = rng.range(-2, 2);
        add('rampa', x, z, 1.3, 0.9);
        for (let i = 0; i < 3; i++) add('roca', clamp(x + (i - 1) * 1.6, -TB_HALF + 0.7, TB_HALF - 0.7), z - 6, ROCK_R, ROCK_R);
        add('turbo', -x * 0.8, z - 12, 0.6, 1);
        z -= 20;
        break;
      }
    }
  }
  return obs;
}

/** ¿Toca p (en x, z) el obstáculo o? */
const touching = (o, x, z, r = 0) => Math.abs(x - o.x) < o.w + r && Math.abs(z - o.z) < o.d + r;

export function createSim(seed, pids) {
  const plan = toboganPlan(seed);
  const P = {};
  const n = pids.length;
  pids.forEach((pid, i) => {
    const x = (i - (n - 1) / 2) * Math.min(0.9, (TB_HALF * 2 - 1) / Math.max(1, n - 1));
    P[pid] = { pid, x, z: 0, y: 0, vy: 0, v: 0, vx: 0, vz: 0, stun: 0, turbo: 0, hits: 0, turbos: 0, done: false, place: -1, doneT: 0, connected: true, used: {} };
  });
  const list = pids.map((p) => P[p]);
  let order = 0;
  const sim = {
    t: 0, done: false, pids, P, plan, fx: [], remote: false, endAt: 0,
    step(dt, inputs) {
      if (sim.done) return;
      sim.t += dt;
      for (const p of list) {
        if (!p.connected) continue;
        p.stun = Math.max(0, p.stun - dt);
        p.turbo = Math.max(0, p.turbo - dt);
        if (p.done) { p.v *= 0.95; p.z -= p.v * dt; p.vz = -p.v; continue; }
        const inp = sim.remote && inputs[p.pid] === undefined ? {} : inputs[p.pid] || {};
        const ground = p.y <= 0.001;
        // Velocidad hacia delante: base, turbo o barro
        let target = p.turbo > 0 ? TURBO : BASE;
        if (ground && plan.some((o) => o.k === 'barro' && touching(o, p.x, p.z))) target = MUD;
        if (p.stun > 0) target = SLOW;
        p.v += (target - p.v) * Math.min(1, ACC * dt / 4);
        const mx = p.stun > 0 ? 0 : clamp(inp.mx || 0, -1, 1);
        p.vx += (mx * STEER - p.vx) * Math.min(1, 12 * dt);
        p.x = clamp(p.x + p.vx * dt, -TB_HALF + PR, TB_HALF - PR);
        const z0 = p.z;
        p.z -= p.v * dt;
        p.vz = -p.v;
        if (ground && inp.aPress && p.stun <= 0) { p.vy = JUMP; if (!sim.remote) sim.fx.push({ k: 'jump', pid: p.pid }); }
        p.vy -= GRAV * dt;
        p.y = Math.max(0, p.y + p.vy * dt);
        if (p.y <= 0) p.vy = Math.max(0, p.vy);
        for (let i = 0; i < plan.length; i++) {
          const o = plan[i];
          if (Math.abs(o.z - p.z) > 3) continue;
          if (o.k === 'roca' && p.y < 1.1 && p.stun <= 0 && touching(o, p.x, p.z, PR)) {
            p.stun = 0.55; p.v = 2;
            p.x = clamp(o.x + Math.sign(p.x - o.x || 1) * (o.w + PR + 0.05), -TB_HALF + PR, TB_HALF - PR);
            if (!sim.remote) { p.hits++; sim.fx.push({ k: 'hit', pid: p.pid }); }
          } else if (o.k === 'valla' && p.y < 0.55 && p.stun <= 0 && z0 > o.z && p.z <= o.z) {
            p.stun = 0.5; p.v = 2; p.z = o.z + 0.3;
            if (!sim.remote) { p.hits++; sim.fx.push({ k: 'hit', pid: p.pid }); }
          } else if (o.k === 'turbo' && p.y < 0.3 && touching(o, p.x, p.z, PR) && !p.used[i]) {
            p.used[i] = 1; p.turbo = 1.6;
            if (!sim.remote) { p.turbos++; sim.fx.push({ k: 'turbo', pid: p.pid }); }
          } else if (o.k === 'rampa' && p.y < 0.3 && touching(o, p.x, p.z, PR) && p.vy <= 0) {
            p.vy = RAMP;
            if (!sim.remote) sim.fx.push({ k: 'ramp', pid: p.pid });
          }
        }
        if (sim.remote) continue;
        if (p.z <= -TB_LEN) {
          p.done = true; p.place = order++; p.doneT = r3(sim.t);
          if (!sim.endAt) sim.endAt = r3(sim.t + TB_LAST);
          sim.fx.push({ k: 'goal', pid: p.pid });
        }
      }
      if (sim.remote) return;
      const left = list.filter((p) => p.connected && !p.done).length;
      if (left === 0 || sim.t >= TB_DURATION || (sim.endAt && sim.t >= sim.endAt)) sim.done = true;
    },
    action() {},
    results() {
      return rankEntries(list.map((p) => ({ pid: p.pid, score: !p.connected ? -9999 : p.done ? 1000 - p.place : r3(-p.z) - TB_LEN, tie: p.turbos - p.hits })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.endAt],
        list.map((p) => [r3(p.x), r3(p.z), r3(p.y), r3(p.vy), r3(p.v), r3(p.stun), r3(p.turbo), p.hits, p.turbos, p.done ? 1 : 0, p.place, p.connected ? 1 : 0, p.doneT]),
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      sim.endAt = h[2] || 0;
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        if (row[7] > p.hits) sim.fx.push({ k: 'hit', pid: p.pid });
        if (row[8] > p.turbos) sim.fx.push({ k: 'turbo', pid: p.pid });
        if (row[9] && !p.done) sim.fx.push({ k: 'goal', pid: p.pid });
        p.hits = row[7]; p.turbos = row[8]; p.done = !!row[9]; p.place = row[10]; p.connected = !!row[11]; p.doneT = row[12];
        if (p.pid === selfPid && !p.done) {
          reconcile(p, { x: row[0], z: row[1] }, ['x', null, 'z'], { snap: 3, blend: 0.15 });
          p.stun = Math.max(p.stun, row[5]); p.turbo = Math.max(p.turbo, row[6]);
          return;
        }
        p.x = row[0]; p.z = row[1]; p.y = row[2]; p.vy = row[3]; p.v = row[4]; p.stun = row[5]; p.turbo = row[6];
      });
    },
    botInput(pid, rng) {
      const p = P[pid];
      if (p.done) return {};
      p.skill ??= rng.range(0.55, 0.95);
      // Mira lo que viene en los próximos metros y busca el carril más libre (con turbos, mejor)
      const look = 4 + p.v * 0.9 * p.skill;
      const ahead = plan.filter((o) => o.z < p.z && o.z > p.z - look);
      let jump = false;
      for (const o of ahead) {
        const dist = p.z - o.z - o.d;
        if ((o.k === 'valla' || (o.k === 'barro' && Math.abs(p.x - o.x) < o.w)) && dist < p.v * 0.22 && dist > 0) jump = rng.chance(p.skill);
      }
      if (sim.t >= (p.rethink ?? 0)) {
        p.rethink = sim.t + 0.25;
        let best = p.x, bestV = -Infinity;
        for (let x = -TB_HALF + 0.6; x <= TB_HALF - 0.6; x += 0.4) {
          let v = -Math.abs(x - p.x) * 0.3;
          for (const o of ahead) {
            if (o.k === 'roca' && Math.abs(x - o.x) < o.w + PR + 0.25) v -= 10;
            if (o.k === 'turbo' && Math.abs(x - o.x) < o.w) v += 3;
            if (o.k === 'barro' && Math.abs(x - o.x) < o.w) v -= 2;
          }
          v += rng.range(0, 1 - p.skill);
          if (v > bestV) { bestV = v; best = x; }
        }
        p.aimX = best;
      }
      return { mx: clamp((p.aimX - p.x) * 2.5, -1, 1), my: 0, aPress: jump };
    },
    dropPlayer(pid) { if (P[pid]) P[pid].connected = false; },
    hud(pid) {
      const p = P[pid];
      const rest = sim.endAt ? ` · ⏱️ ${Math.max(0, Math.ceil(sim.endAt - sim.t))} s` : '';
      if (!p) return `En meta: ${list.filter((o) => o.done).length}` + rest;
      if (p.done) return `🏁 ¡En meta! (${p.place + 1}.º)` + rest;
      return `🛝 Faltan ${Math.max(0, Math.round(TB_LEN + p.z))} m` + (p.turbo > 0 ? ' · ⚡ ¡TURBO!' : '') + rest;
    },
  };
  return sim;
}

export default {
  id: 'tobogan',
  name: 'Tobogán',
  icon: '🛝',
  kind: 'Carrera',
  desc: 'Bajas por un tobogán gigante sin poder frenar: solo giras y saltas. Esquiva las rocas, salta las vallas y el barro, y pisa los turbos ⚡ y las rampas. ¡El primero abajo gana!',
  controls: { move: true, a: 'Saltar', keys: '←/→ (o A/D) para girar, [A] para saltar' },
  duration: TB_DURATION,
  resultLabel: (e) => (e.score >= 900 ? `🏁 ${1000 - e.score + 1}.º en llegar` : e.score <= -9999 ? 'Se fue' : `a ${Math.max(0, Math.round(-e.score))} m`),
  createSim,
  loadView: () => import('./tobogan.view.js'),
};

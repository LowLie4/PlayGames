// ESTATUAS — corre hacia la meta mientras el búho duerme. Cuando se gira, ¡quieto!
// Si te ve moverte, te manda atrás. Ojo: frenar cuesta (hay inercia) y a veces el búho amaga.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, reconcile, syncTime, r3 } from './common.js';

export const ES_DURATION = 50;
export const ES_START = 11; // z de salida
export const ES_GOAL = -11; // z de la meta
export const ES_PENALTY = 6; // metros que retrocedes si te pilla
export const ES_MOVE_TOL = 0.45; // velocidad que el búho tolera
export const ES_LAST = 15; // segundos que quedan cuando llega el primero
const ACCEL = 7, DECEL = 6, MAX = 2.0, SIDE = 3;
// Estados del búho
export const OWL = { SLEEP: 0, TURN: 1, WATCH: 2, FAKE: 3 };

/** Plan del búho: tramos [{s: estado, t0, d}] seguidos hasta el final. */
export function owlPlan(seed) {
  const rng = makeRng(mixSeed(seed, 'estatuas'));
  const seg = [];
  let t = 0;
  const push = (s, d) => { seg.push({ s, t0: r3(t), d: r3(d) }); t += d; };
  push(OWL.SLEEP, rng.range(2.4, 3.4));
  while (t < ES_DURATION + 5) {
    const k = Math.min(1, t / ES_DURATION);
    if (rng.chance(0.22 + k * 0.1)) { push(OWL.FAKE, rng.range(0.35, 0.6)); push(OWL.SLEEP, rng.range(0.6, 1.6)); continue; }
    push(OWL.TURN, rng.range(0.5, 0.75) - k * 0.15);
    push(OWL.WATCH, rng.range(1.2, 2.6));
    push(OWL.SLEEP, rng.range(1.2, 4.0) - k * 0.6);
  }
  return seg;
}

/** Estado del búho en el instante t: {s, u (0..1 dentro del tramo)} */
export function owlAt(plan, t) {
  let lo = 0, hi = plan.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (plan[m].t0 <= t) lo = m; else hi = m - 1; }
  const g = plan[lo];
  return { s: g.s, u: clamp((t - g.t0) / g.d, 0, 1), i: lo };
}

export function createSim(seed, pids) {
  const plan = owlPlan(seed);
  const P = {};
  const n = pids.length;
  pids.forEach((pid, i) => {
    const x = (i - (n - 1) / 2) * Math.min(2, 13 / Math.max(1, n));
    P[pid] = { pid, x, z: ES_START, vz: 0, vx: 0, face: Math.PI, done: false, doneT: 0, best: ES_START, stun: 0, caught: 0, connected: true };
  });
  const list = pids.map((p) => P[p]);
  let order = 0;
  const sim = {
    t: 0, done: false, pids, P, plan, fx: [], remote: false, endAt: 0,
    owl() { return owlAt(plan, sim.t); },
    step(dt, inputs) {
      if (sim.done) return;
      sim.t += dt;
      const owl = owlAt(plan, sim.t);
      for (const p of list) {
        if (!p.connected || p.done) continue;
        p.stun = Math.max(0, p.stun - dt);
        const inp = p.stun > 0 ? {} : inputs[p.pid] || {};
        // Adelante = flecha arriba (o el stick hacia arriba); también vale A mantenido
        const want = clamp(-(inp.my || 0), 0, 1) || (inp.a ? 1 : 0);
        if (want > 0.1) p.vz = Math.max(-MAX * want, p.vz - ACCEL * dt);
        else p.vz = Math.min(0, p.vz + DECEL * dt);
        p.vx = (inp.mx || 0) * SIDE;
        p.z += p.vz * dt;
        p.x = clamp(p.x + p.vx * dt, -7, 7);
        p.z = Math.min(ES_START, p.z);
        p.best = Math.min(p.best, p.z);
        if (p.z <= ES_GOAL) {
          p.done = true; p.doneT = r3(sim.t); p.place = order++;
          if (!sim.endAt) sim.endAt = r3(sim.t + ES_LAST);
          sim.fx.push({ k: 'goal', pid: p.pid });
          continue;
        }
        // El búho mira: si te mueves (pasado el instante de reacción), te pilla
        if (!sim.remote && owl.s === OWL.WATCH && sim.t - plan[owl.i].t0 > 0.25 && p.stun <= 0) {
          if (Math.hypot(p.vz, p.vx) > ES_MOVE_TOL) {
            p.caught++;
            p.stun = 1.1;
            p.vz = 0;
            p.z = Math.min(ES_START, p.z + ES_PENALTY);
            sim.fx.push({ k: 'caught', pid: p.pid });
          }
        }
      }
      if (!sim.remote) {
        const left = list.filter((p) => p.connected && !p.done).length;
        if (left === 0 || sim.t >= ES_DURATION || (sim.endAt && sim.t >= sim.endAt)) sim.done = true;
      }
    },
    action() {},
    results() {
      // Primero quien llegó (por orden); después, quien quedó más cerca de la meta
      return rankEntries(list.map((p) => ({
        pid: p.pid,
        score: !p.connected ? -999 : p.done ? 1000 - p.place : -r3(p.z),
        tie: -p.caught,
      })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.endAt],
        list.map((p) => [r3(p.x), r3(p.z), r3(p.vz), r3(p.vx), p.done ? 1 : 0, p.place ?? -1, r3(p.stun), p.caught, p.connected ? 1 : 0, r3(p.doneT)]),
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
        if (row[7] > p.caught) { sim.fx.push({ k: 'caught', pid: p.pid }); if (p.pid === selfPid) { p.z = row[1]; p.vz = 0; } }
        if (row[4] && !p.done) sim.fx.push({ k: 'goal', pid: p.pid });
        p.caught = row[7]; p.done = !!row[4]; p.place = row[5] >= 0 ? row[5] : undefined; p.connected = !!row[8]; p.doneT = row[9];
        if (p.pid === selfPid && !p.done) {
          p.stun = Math.max(p.stun, row[6]);
          reconcile(p, { x: row[0], z: row[1] }, ['x', null, 'z'], { snap: 2, blend: 0.15 });
          return;
        }
        p.x = row[0]; p.z = row[1]; p.vz = row[2]; p.vx = row[3]; p.stun = row[6];
      });
    },
    botInput(pid, rng) {
      const p = P[pid];
      if (p.done) return {};
      p.react ??= rng.range(0.15, 0.45);
      p.greed ??= rng.range(0, 0.35);
      const owl = owlAt(plan, sim.t);
      const g = plan[owl.i];
      const since = sim.t - g.t0;
      // A veces se despistan o apuran demasiado
      if (p.seg !== owl.i) { p.seg = owl.i; p.extra = rng.chance(0.2 + p.greed) ? rng.range(0.1, 0.5) : 0; }
      // Duerme: a correr. Se gira (o amaga): frena tras su tiempo de reacción (los avariciosos, un poco tarde)
      if (owl.s === OWL.SLEEP) return { my: -1 };
      if (owl.s === OWL.TURN || owl.s === OWL.FAKE) return since < p.react + p.greed * 0.4 + p.extra ? { my: -1 } : {};
      return {};
    },
    dropPlayer(pid) { if (P[pid]) P[pid].connected = false; },
    hud(pid) {
      const p = P[pid];
      const done = list.filter((o) => o.done).length;
      const rest = sim.endAt ? ` · ⏱️ ${Math.max(0, Math.ceil(sim.endAt - sim.t))} s` : '';
      if (!p) return `En meta: ${done}` + rest;
      if (p.done) return `🏁 ¡En meta! (${p.place + 1}.º)` + rest;
      return `Faltan ${Math.max(0, Math.round(p.z - ES_GOAL))} m` + (done ? ` · en meta: ${done}` : '') + rest;
    },
  };
  return sim;
}

export default {
  id: 'estatuas',
  name: 'Estatuas',
  icon: '🦉',
  kind: 'Nervios',
  desc: 'Corre hacia la meta mientras el búho duerme. Cuando se gire, ¡quieto como una estatua! Si te ve moverte, vuelves atrás. Frenar cuesta… y a veces amaga.',
  controls: { move: true, a: 'Correr', keys: 'Mantén ↑ (o W, o ESPACIO) para correr; suelta para frenar' },
  duration: ES_DURATION,
  resultLabel: (e) => (e.score >= 900 ? `🏁 ${1000 - e.score + 1}.º en llegar` : e.score <= -999 ? 'Se fue' : `a ${Math.round(-e.score - ES_GOAL)} m`),
  createSim,
  loadView: () => import('./estatuas.view.js'),
};

// CARRERA DE CARACOLES — alterna A y B para que tu caracol avance. Repetir botón le hace
// resbalar. Cuantas más alternancias seguidas, más racha (y más empuje). A mitad hay una
// cuesta que frena y luego una bajada. Por orden de llegada.
import { rankEntries } from '../points.js';
import { clamp, syncTime, r3 } from './common.js';

export const CA_DURATION = 35;
export const CA_LEN = 30;
export const CA_LAST = 8; // segundos que quedan cuando llega el primero
export const CA_IMP = 0.6; // empuje por pulsación buena
export const CA_DRAG = 1.5;
export const CA_SLIP = 0.4; // segundos resbalando
export const CA_STREAK_MAX = 20;
export const CA_MAX_RATE = 12; // pulsaciones por segundo que empujan como mucho (contra autoclics)
export const HILL = [12, 17, 22]; // empieza la cuesta, cima, fin de la bajada
export const HILL_H = 1.6;

/** Altura de la pista en x (cuesta suave y bajada). */
export function trackY(x) {
  const [a, b, c] = HILL;
  if (x <= a || x >= c) return 0;
  const u = x < b ? (x - a) / (b - a) : 1 - (x - b) / (c - b);
  return HILL_H * u * u * (3 - 2 * u);
}
/** Multiplicador del rozamiento: la subida frena, la bajada ayuda. */
export const dragAt = (x) => (x > HILL[0] && x < HILL[1] ? 1.9 : x >= HILL[1] && x < HILL[2] ? 0.55 : 1);
export const streakMult = (s) => 1 + Math.min(s, CA_STREAK_MAX) / (CA_STREAK_MAX * 2);

/**
 * Convierte el input de un tick en una secuencia de pulsaciones (0 = A, 1 = B). Con contadores
 * (los que viajan por la red) no se pierde ninguna; el orden dentro del tick se supone el mejor.
 */
export function pressesFrom(p, inp) {
  let da, db;
  if (inp.aCount !== undefined && inp.bCount !== undefined) {
    if (p.ca === undefined) { p.ca = inp.aCount; p.cb = inp.bCount; return []; }
    da = clamp(inp.aCount - p.ca, 0, 4); db = clamp(inp.bCount - p.cb, 0, 4);
    p.ca = inp.aCount; p.cb = inp.bCount;
  } else { da = inp.aPress ? 1 : 0; db = inp.bPress ? 1 : 0; }
  const out = [];
  let last = p.lastK;
  while (da > 0 || db > 0) {
    const k = last === 0 ? (db > 0 ? 1 : 0) : last === 1 ? (da > 0 ? 0 : 1) : (da > 0 ? 0 : 1);
    if (k === 0) da--; else db--;
    out.push(k);
    last = k;
  }
  return out;
}

export function createSim(seed, pids) {
  const P = {};
  pids.forEach((pid, i) => {
    P[pid] = { pid, i, x: 0, v: 0, tok: 2, lastK: -1, streak: 0, best: 0, slip: 0, slips: 0, done: false, place: -1, doneT: 0, connected: true, ca: undefined, cb: undefined };
  });
  const list = pids.map((p) => P[p]);
  let order = 0;
  const sim = {
    t: 0, done: false, pids, P, fx: [], remote: false, endAt: 0,
    step(dt, inputs) {
      if (sim.done) return;
      sim.t += dt;
      for (const p of list) {
        if (!p.connected) continue;
        const inp = inputs[p.pid] || {};
        const seq = p.done ? [] : pressesFrom(p, inp);
        p.slip = Math.max(0, p.slip - dt);
        p.tok = Math.min(2, p.tok + CA_MAX_RATE * dt);
        if (p.done) { p.v *= Math.max(0, 1 - 3 * dt); p.x += p.v * dt; continue; }
        for (const k of seq) {
          if (p.slip > 0) continue; // mientras resbala no cuenta
          if (k === p.lastK) {
            p.slip = CA_SLIP; p.slips++; p.v *= 0.35; p.streak = 0;
            sim.fx.push({ k: 'slip', pid: p.pid });
          } else {
            p.streak++;
            p.best = Math.max(p.best, p.streak);
            if (p.tok >= 1) { p.tok -= 1; p.v += CA_IMP * streakMult(p.streak); }
            if (p.streak === 10 || p.streak === CA_STREAK_MAX) sim.fx.push({ k: 'streak', pid: p.pid, n: p.streak });
          }
          p.lastK = k;
        }
        p.v *= Math.max(0, 1 - CA_DRAG * dragAt(p.x) * dt);
        p.x += p.v * dt;
        if (p.x >= CA_LEN && !p.done) {
          p.done = true; p.place = order++; p.doneT = r3(sim.t);
          if (!sim.endAt) sim.endAt = r3(sim.t + CA_LAST);
          sim.fx.push({ k: 'goal', pid: p.pid });
        }
      }
      if (!sim.remote) {
        const left = list.filter((p) => p.connected && !p.done).length;
        if (left === 0 || sim.t >= CA_DURATION || (sim.endAt && sim.t >= sim.endAt)) sim.done = true;
      }
    },
    action() {},
    results() {
      return rankEntries(list.map((p) => ({
        pid: p.pid,
        score: !p.connected ? -999 : p.done ? 1000 - p.place : r3(p.x),
        tie: -p.slips,
      })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.endAt],
        list.map((p) => [r3(p.x), r3(p.v), p.done ? 1 : 0, p.place, r3(p.slip), p.streak, p.connected ? 1 : 0, p.doneT, p.slips]),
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
        if (row[2] && !p.done) sim.fx.push({ k: 'goal', pid: p.pid });
        p.done = !!row[2]; p.place = row[3]; p.connected = !!row[6]; p.doneT = row[7];
        if (p.pid === selfPid) {
          // Nuestro caracol lo mueve nuestra pantalla; solo corregimos si se aleja mucho
          const err = row[0] - p.x;
          if (Math.abs(err) > 2.5) p.x = row[0]; else p.x += err * 0.08;
          if (row[8] > p.slips && p.slip <= 0) { p.slips = row[8]; }
          return;
        }
        if (row[8] > p.slips) sim.fx.push({ k: 'slip', pid: p.pid });
        p.x = row[0]; p.v = row[1]; p.slip = row[4]; p.streak = row[5]; p.slips = row[8];
      });
    },
    botInput(pid, rng) {
      const p = P[pid];
      p.rate ??= rng.range(5.2, 8.2);
      p.err ??= rng.range(0.03, 0.1);
      p.acc ??= 0;
      p.ba ??= 0; p.bb ??= 0;
      p.bk ??= 1;
      p.acc += p.rate * (1 / 60) * rng.range(0.6, 1.4);
      while (p.acc >= 1) {
        p.acc -= 1;
        const k = rng.chance(p.err) ? p.bk : 1 - p.bk;
        if (k === 0) p.ba++; else p.bb++;
        p.bk = k;
      }
      return { aCount: p.ba, bCount: p.bb };
    },
    dropPlayer(pid) { if (P[pid]) P[pid].connected = false; },
    hud(pid) {
      const p = P[pid];
      const rest = sim.endAt ? ` · ⏱️ ${Math.max(0, Math.ceil(sim.endAt - sim.t))} s` : '';
      if (!p) return `En meta: ${list.filter((o) => o.done).length}` + rest;
      if (p.done) return `🏁 ¡En meta! (${p.place + 1}.º)` + rest;
      return `Faltan ${Math.max(0, Math.ceil(CA_LEN - p.x))} m · racha ${p.streak}` + rest;
    },
  };
  return sim;
}

export default {
  id: 'caracoles',
  name: 'Carrera de caracoles',
  icon: '🐌',
  kind: 'Machacar botones',
  desc: 'Alterna [A] y [B] sin parar para que tu caracol avance. Si repites botón, resbala. Las rachas largas empujan más. ¡Ojo con la cuesta!',
  controls: { move: false, a: 'Pie izq.', b: 'Pie der.', tap: 'Alterna los botones A y B', keys: 'Alterna ESPACIO y SHIFT (o J y K)' },
  duration: CA_DURATION,
  showTimer: false,
  resultLabel: (e) => (e.score >= 900 ? `🏁 ${1000 - e.score + 1}.º en llegar` : e.score <= -999 ? 'Se fue' : `${Math.round(e.score)} m`),
  createSim,
  loadView: () => import('./caracoles.view.js'),
};

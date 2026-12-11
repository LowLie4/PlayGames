// PARA EL RELOJ — un cronómetro gigante corre deprisa y hay que pararlo (A) lo más cerca posible
// del objetivo. En las últimas rondas el reloj se apaga a mitad de camino: ¡cuenta de cabeza!
// Cada ronda, el más cercano gana más puntos; clavarlo da extra.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, syncTime, r3 } from './common.js';

export const PH = { READY: 0, RUN: 1, REVEAL: 2 };
export const READY = 2.2, REVEAL = 3.2, OVER = 2.5; // el reloj sigue hasta objetivo + OVER
export const RL_POINTS = [5, 4, 3, 2]; // por cercanía; el resto que paró, 1
export const EXACT = 0.02, EXACT_BONUS = 2;
export const LAG = 0.35; // diferencia máxima aceptada entre lo que vio el jugador y el anfitrión

/** Rondas: {target, speed, hide (valor al que se apaga, o 0)} */
export function relojPlan(seed) {
  const rng = makeRng(mixSeed(seed, 'reloj'));
  const base = [
    { t: [2.5, 4], sp: 1, hide: 0 },
    { t: [4, 6], sp: 1.3, hide: 0 },
    { t: [3.5, 5], sp: 1, hide: 0.45 },
    { t: [5, 7.5], sp: 1.15, hide: 0.4 },
    { t: [5, 8], sp: 1.35, hide: 0.3 },
  ];
  return base.map((b) => {
    const target = Math.round(rng.range(b.t[0], b.t[1]) * 4) / 4; // múltiplos de 0,25
    return { target, speed: b.sp, hide: b.hide ? r3(target * b.hide) : 0 };
  });
}
const MAX_TIME = Math.ceil(5 * (READY + (8 + OVER) / 1 + REVEAL)) + 1;

/** Puntos de una ronda según los errores {pid: err}; los que no pararon no puntúan. */
export function roundPoints(errs) {
  const list = Object.entries(errs).filter(([, e]) => e >= 0).sort((a, b) => a[1] - b[1]);
  const out = {};
  let rank = 0, prev = -1;
  list.forEach(([pid, e], i) => {
    if (Math.abs(e - prev) > 1e-6) rank = i;
    prev = e;
    out[pid] = (RL_POINTS[rank] ?? 1) + (e <= EXACT ? EXACT_BONUS : 0);
  });
  return out;
}

export function createSim(seed, pids) {
  const plan = relojPlan(seed);
  const P = {};
  for (const pid of pids) P[pid] = { pid, active: true, v: -1, score: 0, gained: 0, errSum: 0, exact: 0 };
  const sim = {
    t: 0, done: false, pids, P, plan, ri: 0, ph: PH.READY, phT: 0, fx: [], remote: false,
    get round() { return plan[sim.ri]; },
    /** Valor del reloj ahora mismo. */
    value(phT = sim.phT) { return sim.ph === PH.RUN ? Math.min(sim.round.target + OVER, phT * sim.round.speed) : sim.ph === PH.READY ? 0 : sim.round.target + OVER; },
    step(dt) {
      if (sim.done) return;
      sim.t += dt;
      sim.phT += dt;
      if (sim.remote) return;
      const r = sim.round;
      if (sim.ph === PH.READY && sim.phT >= READY) go(PH.RUN);
      else if (sim.ph === PH.RUN) {
        const pend = pids.some((pid) => P[pid].active && P[pid].v < 0);
        if (!pend || sim.value() >= r.target + OVER) {
          // Fin de la ronda: puntos por cercanía
          const errs = {};
          for (const pid of pids) errs[pid] = P[pid].v >= 0 ? r3(Math.abs(P[pid].v - r.target)) : -1;
          const pts = roundPoints(errs);
          for (const pid of pids) {
            const p = P[pid];
            p.gained = pts[pid] || 0;
            p.score += p.gained;
            p.errSum = r3(p.errSum + (errs[pid] >= 0 ? errs[pid] : OVER));
            if (errs[pid] >= 0 && errs[pid] <= EXACT) p.exact++;
          }
          go(PH.REVEAL);
        }
      } else if (sim.ph === PH.REVEAL && sim.phT >= REVEAL) {
        if (sim.ri + 1 >= plan.length) { sim.done = true; return; }
        sim.ri++;
        for (const pid of pids) Object.assign(P[pid], { v: -1, gained: 0 });
        go(PH.READY);
      }
    },
    /** data = {k:'stop', ri, v: lo que marcaba el reloj al pulsar} */
    action(pid, data) {
      const p = P[pid];
      if (!p || !p.active || data?.k !== 'stop' || data.ri !== sim.ri || sim.ph !== PH.RUN || p.v >= 0) return;
      const now = sim.value();
      const v = Number.isFinite(+data.v) ? clamp(+data.v, Math.max(0, now - LAG), now) : now;
      p.v = r3(v);
      sim.fx.push({ k: 'stop', pid });
    },
    results() {
      return rankEntries(pids.map((pid) => ({ pid, score: P[pid].score, tie: -P[pid].errSum })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.ri, sim.ph, r3(sim.phT)],
        pids.map((pid) => { const p = P[pid]; return [p.v, p.score, p.active ? 1 : 0, p.gained, p.errSum, p.exact]; }),
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      if (h[2] !== sim.ri || h[3] !== sim.ph) {
        if (h[2] !== sim.ri) for (const pid of pids) Object.assign(P[pid], { v: -1, gained: 0 });
        sim.ri = h[2]; sim.ph = h[3]; sim.phT = h[4];
        sim.fx.push({ k: 'phase', ph: sim.ph });
      } else if (Math.abs(sim.phT - h[4]) > 0.25) sim.phT = h[4];
      rows.forEach((row, i) => {
        const pid = pids[i], p = P[pid];
        if (!p) return;
        p.active = !!row[2];
        if (pid !== selfPid && row[0] >= 0 && p.v < 0) sim.fx.push({ k: 'stop', pid });
        if (!(pid === selfPid && p.v >= 0 && row[0] < 0)) p.v = row[0]; // nuestra parada aún viaja
        p.score = row[1]; p.gained = row[3]; p.errSum = row[4]; p.exact = row[5];
      });
    },
    botAction(pid, rng) {
      const p = P[pid];
      if (sim.ph !== PH.RUN || p.v >= 0 || !p.active) { p.aim = undefined; return null; }
      const r = sim.round;
      if (p.aim === undefined) {
        p.sk ??= rng.range(0.6, 1.4);
        const hidden = r.hide ? (r.target - r.hide) / r.target : 0;
        const sd = (0.05 + hidden * 0.5) * p.sk * r.speed;
        p.aim = r.target + (rng.next() + rng.next() + rng.next() - 1.5) * sd * 2;
      }
      return sim.value() >= p.aim ? { k: 'stop', ri: sim.ri, v: sim.value() } : null;
    },
    botInput() { return null; },
    dropPlayer(pid) { if (P[pid]) P[pid].active = false; },
    hud(pid) {
      const p = P[pid];
      return `Ronda ${sim.ri + 1}/${plan.length}` + (p ? ` · ${p.score} puntos` : '');
    },
  };
  function go(ph) {
    sim.ph = ph;
    sim.phT = 0;
    sim.fx.push({ k: 'phase', ph });
  }
  return sim;
}

export const fmt = (v) => (v < 0 ? '–' : v.toFixed(2).replace('.', ','));

export default {
  id: 'reloj',
  name: 'Para el reloj',
  icon: '⏱️',
  kind: 'Precisión',
  desc: 'Un cronómetro gigante corre deprisa: páralo ([A]) lo más cerca posible del número objetivo. En las últimas rondas el reloj se apaga a mitad de camino… ¡cuenta de cabeza! El más cercano gana más puntos y clavarlo da extra.',
  controls: { move: false, a: 'Parar', tap: 'Toca para parar', keys: 'ESPACIO para parar el reloj' },
  duration: MAX_TIME,
  showTimer: false,
  resultLabel: (e) => `${e.score} ${e.score === 1 ? 'punto' : 'puntos'}`,
  createSim,
  loadView: () => import('./reloj.view.js'),
};

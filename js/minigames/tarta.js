// CORTAR LA TARTA — un cuchillo va y viene sobre tu bizcocho. Pulsa A para cortar: hay que dejar
// trozos lo más iguales posible (2, 3, 4, 5 y, al final, 3 a toda prisa) y el cuchillo cada vez va más rápido.
// Cada ronda da hasta 100 puntos de precisión.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, syncTime, r3 } from './common.js';

export const PH = { READY: 0, CUT: 1, REVEAL: 2 };
export const READY = 2, CUT_MAX = 9, REVEAL = 3.4;
export const LAG = 0.35;
export const MAX_CUTS = 4;
const ROUNDS = [{ k: 2, sp: 0.55 }, { k: 3, sp: 0.62 }, { k: 4, sp: 0.7 }, { k: 5, sp: 0.8 }, { k: 3, sp: 1.05 }];

/** Rondas: {k trozos, speed (largos de tarta por segundo), off (fase inicial del cuchillo)} */
export function tartaPlan(seed) {
  const rng = makeRng(mixSeed(seed, 'tarta'));
  return ROUNDS.map((r) => ({ k: r.k, speed: r.sp, off: r3(rng.range(0, 2)) }));
}

/** Posición del cuchillo (0..1 a lo largo de la tarta) u segundos después de empezar a cortar. */
export function knifeAt(r, u) {
  const w = (((u * r.speed + r.off) % 2) + 2) % 2;
  return w < 1 ? w : 2 - w;
}

/** Tamaños de los trozos según los cortes (0..1). */
export function pieces(cuts) {
  const c = [0, ...cuts.slice().sort((a, b) => a - b), 1];
  const out = [];
  for (let i = 1; i < c.length; i++) out.push(c[i] - c[i - 1]);
  return out;
}

/** Precisión 0..100: 100 = trozos clavados; sin cortes = 0. */
export function accuracy(cuts, k) {
  const ps = pieces(cuts);
  while (ps.length < k) ps.push(0);
  const err = ps.reduce((a, p) => a + Math.abs(p - 1 / k), 0);
  return Math.max(0, Math.round(100 * (1 - err / (2 * (1 - 1 / k)))));
}

export function createSim(seed, pids) {
  const plan = tartaPlan(seed);
  const P = {};
  for (const pid of pids) P[pid] = { pid, active: true, cuts: [], score: 0, acc: 0, perfect: 0 };
  const sim = {
    t: 0, done: false, pids, P, plan, ri: 0, ph: PH.READY, phT: 0, fx: [], remote: false,
    get round() { return plan[sim.ri]; },
    knife(phT = sim.phT) { return sim.ph === PH.CUT ? knifeAt(sim.round, phT) : sim.ph === PH.READY ? knifeAt(sim.round, 0) : 0.5; },
    step(dt) {
      if (sim.done) return;
      sim.t += dt;
      sim.phT += dt;
      if (sim.remote) return;
      const r = sim.round;
      if (sim.ph === PH.READY && sim.phT >= READY) go(PH.CUT);
      else if (sim.ph === PH.CUT) {
        const pend = pids.some((pid) => P[pid].active && P[pid].cuts.length < r.k - 1);
        if (!pend || sim.phT >= CUT_MAX) {
          for (const pid of pids) {
            const p = P[pid];
            p.acc = accuracy(p.cuts, r.k);
            p.score += p.acc;
            if (p.acc >= 97) p.perfect++;
          }
          go(PH.REVEAL);
        }
      } else if (sim.ph === PH.REVEAL && sim.phT >= REVEAL) {
        if (sim.ri + 1 >= plan.length) { sim.done = true; return; }
        sim.ri++;
        for (const pid of pids) Object.assign(P[pid], { cuts: [], acc: 0 });
        go(PH.READY);
      }
    },
    /** data = {k:'cut', ri, u: segundos de corte cuando se pulsó} */
    action(pid, data) {
      const p = P[pid];
      if (!p || !p.active || data?.k !== 'cut' || data.ri !== sim.ri || sim.ph !== PH.CUT) return;
      if (p.cuts.length >= sim.round.k - 1) return;
      const u = Number.isFinite(+data.u) ? clamp(+data.u, Math.max(0, sim.phT - LAG), sim.phT) : sim.phT;
      p.cuts.push(r3(knifeAt(sim.round, u)));
      sim.fx.push({ k: 'cut', pid, x: p.cuts[p.cuts.length - 1] });
    },
    results() {
      return rankEntries(pids.map((pid) => ({ pid, score: P[pid].score, tie: P[pid].perfect })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.ri, sim.ph, r3(sim.phT)],
        pids.map((pid) => { const p = P[pid]; return [p.score, p.active ? 1 : 0, p.acc, p.perfect, p.cuts.length, ...[0, 1, 2, 3].map((i) => p.cuts[i] ?? -1)]; }),
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      if (h[2] !== sim.ri || h[3] !== sim.ph) {
        if (h[2] !== sim.ri) for (const pid of pids) Object.assign(P[pid], { cuts: [], acc: 0 });
        sim.ri = h[2]; sim.ph = h[3]; sim.phT = h[4];
        sim.fx.push({ k: 'phase', ph: sim.ph });
      } else if (Math.abs(sim.phT - h[4]) > 0.25) sim.phT = h[4];
      rows.forEach((row, i) => {
        const pid = pids[i], p = P[pid];
        if (!p) return;
        p.score = row[0]; p.active = !!row[1]; p.acc = row[2]; p.perfect = row[3];
        const cuts = row.slice(5, 5 + row[4]);
        if (pid === selfPid && sim.ph === PH.CUT && cuts.length < p.cuts.length) return; // nuestros cortes aún viajan
        if (pid !== selfPid && cuts.length > p.cuts.length) for (const x of cuts.slice(p.cuts.length)) sim.fx.push({ k: 'cut', pid, x });
        p.cuts = cuts;
      });
    },
    botAction(pid, rng) {
      const p = P[pid];
      if (sim.ph !== PH.CUT || !p.active) { p.aims = null; return null; }
      const r = sim.round;
      if (!p.aims) {
        p.sk ??= rng.range(0.012, 0.045);
        p.aims = [];
        for (let j = 1; j < r.k; j++) p.aims.push(j / r.k + (rng.next() + rng.next() - 1) * p.sk * 2 * (1 + sim.ri * 0.3));
        p.prevX = sim.knife();
      }
      const x = sim.knife(), px = p.prevX;
      p.prevX = x;
      const i = p.aims.findIndex((a) => (px - a) * (x - a) <= 0 && px !== x);
      if (i < 0 || p.cuts.length >= r.k - 1) return null;
      p.aims.splice(i, 1);
      return { k: 'cut', ri: sim.ri, u: sim.phT };
    },
    botInput() { return null; },
    dropPlayer(pid) { if (P[pid]) P[pid].active = false; },
    hud(pid) {
      const p = P[pid];
      const r = sim.round;
      return `Ronda ${sim.ri + 1}/${plan.length}: ${r.k} trozos` + (p ? ` · cortes ${p.cuts.length}/${r.k - 1} · ${p.score} puntos` : '');
    },
  };
  function go(ph) {
    sim.ph = ph;
    sim.phT = 0;
    sim.fx.push({ k: 'phase', ph });
  }
  return sim;
}

export default {
  id: 'tarta',
  name: 'Cortar la tarta',
  icon: '🍰',
  kind: 'Precisión',
  desc: 'Un cuchillo va y viene sobre tu tarta. Pulsa [A] para cortar y deja trozos lo más iguales posible: primero 2, luego 3, 4, 5… y al final 3 a toda velocidad. Cada ronda el cuchillo va más rápido. Hasta 100 puntos por ronda.',
  controls: { move: false, a: 'Cortar', tap: 'Toca para cortar', keys: 'ESPACIO para cortar' },
  duration: Math.ceil(ROUNDS.length * (READY + CUT_MAX + REVEAL)) + 1,
  showTimer: false,
  resultLabel: (e) => `${e.score} puntos`,
  createSim,
  loadView: () => import('./tarta.view.js'),
};

// REFLEJOS — pulsa en cuanto la señal se ponga verde. Adelantarse penaliza.
// Desde la 3.ª ronda aparecen señales trampa. Gana quien sume menos milisegundos.
// También es el minijuego de desempate (versión corta de 3 rondas).
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, r3, syncTime } from './common.js';

export const REF_ROUNDS = 5;
export const REF_SHORT = 3;
export const REF_PENALTY = 1000; // ms por adelantarse o no pulsar
export const REF_SIGNAL_MAX = 1.6; // s que dura la señal como mucho
export const REF_RESULT = 1.6;
export const PH = { WAIT: 0, SIGNAL: 1, RESULT: 2 };

export function reflejosPlan(seed, rounds = REF_ROUNDS) {
  const rng = makeRng(mixSeed(seed, 'reflejos'));
  return Array.from({ length: rounds }, (_, i) => {
    const wait = rng.range(1.6, 4.2);
    const hasDecoy = i >= Math.min(2, rounds - 1) && rng.chance(0.75);
    return { wait, decoy: hasDecoy ? rng.range(0.6, wait - 0.6) : -1, decoyKind: rng.int(0, 2) };
  });
}

export function createSim(seed, pids, opts = {}) {
  const plan = reflejosPlan(seed, opts.short ? REF_SHORT : REF_ROUNDS);
  const P = {};
  for (const pid of pids) P[pid] = { active: true, pressed: false, rt: -1, early: false, total: 0, best: 9999, botT: 0, botEarly: -1 };
  const sim = {
    t: 0, done: false, plan, pids, P, ri: 0, ph: PH.WAIT, phT: 0, fx: [],
    get round() { return plan[sim.ri]; },
    step(dt) {
      if (sim.done) return;
      sim.t += dt;
      sim.phT += dt;
      const r = sim.round;
      if (sim.ph === PH.WAIT && sim.phT >= r.wait) go(PH.SIGNAL);
      else if (sim.ph === PH.SIGNAL) {
        const pend = pids.some((p) => P[p].active && !P[p].pressed);
        if (!pend || sim.phT >= REF_SIGNAL_MAX) {
          for (const pid of pids) {
            const p = P[pid];
            if (!p.pressed) { p.pressed = true; p.rt = REF_PENALTY; p.total += REF_PENALTY; }
          }
          go(PH.RESULT);
        }
      } else if (sim.ph === PH.RESULT && sim.phT >= REF_RESULT) {
        if (sim.ri + 1 >= plan.length) { sim.done = true; return; }
        sim.ri++;
        for (const pid of pids) Object.assign(P[pid], { pressed: false, rt: -1, early: false, botT: 0, botEarly: -1 });
        go(PH.WAIT);
      }
    },
    /** data = {k:'press', ri, rt?: ms desde que vio la señal, early?: bool} */
    action(pid, data) {
      const p = P[pid];
      if (!p || data?.k !== 'press' || data.ri !== sim.ri || p.pressed) return;
      if (sim.ph === PH.RESULT && !(data.rt >= 0)) return;
      p.pressed = true;
      if (data.early || (sim.ph === PH.WAIT && !(data.rt >= 0))) {
        p.early = true; p.rt = REF_PENALTY;
        sim.fx.push({ k: 'early', pid });
      } else {
        p.rt = Math.round(clamp(data.rt ?? sim.phT * 1000, 0, REF_PENALTY));
        p.best = Math.min(p.best, p.rt);
        sim.fx.push({ k: 'press', pid, rt: p.rt });
      }
      p.total += p.rt;
    },
    results() {
      return rankEntries(pids.map((pid) => ({ pid, score: P[pid].total, tie: P[pid].best })), { higherBetter: false, tieHigherBetter: false });
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.ri, sim.ph, r3(sim.phT)],
        pids.map((pid) => { const p = P[pid]; return [p.pressed ? 1 : 0, p.rt, p.total, p.early ? 1 : 0, p.active ? 1 : 0, p.best]; }),
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows] = s;
      syncTime(sim, h[0]);
      if (h[2] !== sim.ri || h[3] !== sim.ph) {
        if (h[2] !== sim.ri) for (const pid of pids) Object.assign(P[pid], { pressed: false, rt: -1, early: false });
        sim.ri = h[2]; sim.ph = h[3]; sim.phT = h[4];
        sim.fx.push({ k: 'phase', ph: sim.ph });
      }
      sim.done = !!h[1];
      rows.forEach((row, i) => {
        const pid = pids[i], p = P[pid];
        if (!p) return;
        p.active = !!row[4];
        p.total = row[2]; p.best = row[5];
        if (pid === selfPid && p.pressed && !row[0]) return; // nuestra pulsación aún viaja
        if (!p.pressed && row[0]) sim.fx.push({ k: row[3] ? 'early' : 'press', pid, rt: row[1] });
        p.pressed = !!row[0]; p.rt = row[1]; p.early = !!row[3];
      });
    },
    botAction(pid, rng) {
      const p = P[pid];
      if (p.pressed) return null;
      if (sim.ph === PH.WAIT) {
        if (p.botEarly === -1) {
          const r = sim.round;
          p.botEarly = rng.chance(r.decoy >= 0 ? 0.12 : 0.04) ? (r.decoy >= 0 ? r.decoy + rng.range(0.15, 0.3) : rng.range(0.5, r.wait)) : -2;
        }
        if (p.botEarly > 0 && sim.phT >= p.botEarly) return { k: 'press', ri: sim.ri, early: true };
        return null;
      }
      if (sim.ph !== PH.SIGNAL) return null;
      if (!p.botT) p.botT = clamp(0.24 + rng.next() * 0.22 + (rng.chance(0.1) ? 0.3 : 0), 0.18, 1.2);
      if (sim.phT >= p.botT) return { k: 'press', ri: sim.ri, rt: Math.round(sim.phT * 1000) };
      return null;
    },
    botInput() { return null; },
    dropPlayer(pid) { if (P[pid]) P[pid].active = false; },
    hud(pid) {
      const p = P[pid];
      return `Ronda ${sim.ri + 1}/${plan.length}` + (p ? ` · ${p.total} ms` : '');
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
  id: 'reflejos',
  name: 'Reflejos',
  icon: '⚡',
  kind: 'Reflejos',
  desc: 'Cuando el cartel se ponga VERDE, ¡pulsa! Si te adelantas, penalización. Cuidado con las señales trampa.',
  controls: { move: false, a: '¡Pulsa!', tap: 'Toca la pantalla', keys: 'ESPACIO (o clic) cuando salga el verde' },
  duration: 40,
  showTimer: false,
  resultLabel: (e) => `${e.score} ms en total`,
  createSim,
  loadView: () => import('./reflejos.view.js'),
};

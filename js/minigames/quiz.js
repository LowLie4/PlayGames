// Lógica común de los minijuegos de «ronda con pregunta» (¿Quién falta?, Sombras): cada ronda
// pasa por unas fases con tiempos (p. ej. mirar → apagón → responder → solución). En la fase de
// responder cada uno elige una opción; el primero que acierta gana más puntos. Si fallas, te
// quedas sin ronda. Lógica pura.
import { rankEntries } from '../points.js';
import { r3, syncTime } from './common.js';

export const QZ_POINTS = [5, 4, 3, 2]; // por orden de acierto; el resto que acierta, 1

/**
 * plan[ri] = { ans, n, phases: [segundos de cada fase] } y `askPh` = índice de la fase de responder.
 * bot(ri, rng) → {acc: probabilidad de acertar, t0, t1: cuándo contesta}.
 */
export function createQuizSim(pids, plan, { askPh, bot }) {
  const P = {};
  for (const pid of pids) P[pid] = { pid, active: true, pick: -1, ok: false, lock: false, score: 0, tie: 0, gained: 0, botT: 0, hits: 0 };
  let order = 0;
  const sim = {
    t: 0, done: false, plan, pids, P, ri: 0, ph: 0, phT: 0, fx: [],
    get round() { return plan[sim.ri]; },
    get asking() { return sim.ph === askPh; },
    phaseLeft() { return Math.max(0, sim.round.phases[sim.ph] - sim.phT); },
    step(dt) {
      if (sim.done) return;
      sim.t += dt;
      sim.phT += dt;
      const r = sim.round;
      if (sim.ph === askPh) {
        const pend = pids.some((p) => P[p].active && !P[p].ok && !P[p].lock);
        if (!pend || sim.phT >= r.phases[askPh]) next();
      } else if (sim.phT >= r.phases[sim.ph]) next();
    },
    /** data = {k:'pick', ri, c} */
    action(pid, data) {
      const p = P[pid];
      if (!p || data?.k !== 'pick' || sim.ph !== askPh || data.ri !== sim.ri || p.ok || p.lock || !p.active) return;
      const c = data.c | 0;
      if (c < 0 || c >= sim.round.n) return;
      p.pick = c;
      if (c === sim.round.ans) {
        p.ok = true;
        p.gained = QZ_POINTS[order] ?? 1;
        order++;
        p.score += p.gained;
        p.hits++;
        p.tie += sim.round.phases[askPh] - sim.phT;
        sim.fx.push({ k: 'ok', pid, pts: p.gained });
      } else {
        p.lock = true;
        sim.fx.push({ k: 'wrong', pid, c });
      }
    },
    results() {
      return rankEntries(pids.map((pid) => ({ pid, score: P[pid].score, tie: r3(P[pid].tie) })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.ri, sim.ph, r3(sim.phT)],
        pids.map((pid) => { const p = P[pid]; return [p.ok ? 1 : 0, p.lock ? 1 : 0, p.score, r3(p.tie), p.active ? 1 : 0, p.gained, p.pick, p.hits]; }),
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows] = s;
      syncTime(sim, h[0]);
      if (h[2] !== sim.ri || h[3] !== sim.ph) {
        if (h[2] !== sim.ri) for (const pid of pids) Object.assign(P[pid], { ok: false, lock: false, gained: 0, pick: -1 });
        sim.ri = h[2]; sim.ph = h[3];
        sim.fx.push({ k: 'phase', ph: sim.ph });
      }
      sim.phT = h[4];
      sim.done = !!h[1];
      rows.forEach((row, i) => {
        const pid = pids[i], p = P[pid];
        if (!p) return;
        p.active = !!row[4];
        if (pid === selfPid && (p.ok || p.lock) && !row[0] && !row[1]) return; // nuestra respuesta aún viaja
        if (pid !== selfPid && row[0] && !p.ok) sim.fx.push({ k: 'ok', pid, pts: row[5] });
        if (pid !== selfPid && row[1] && !p.lock) sim.fx.push({ k: 'wrong', pid, c: row[6] });
        p.ok = !!row[0]; p.lock = !!row[1]; p.score = row[2]; p.tie = row[3]; p.gained = row[5]; p.pick = row[6]; p.hits = row[7];
      });
    },
    botAction(pid, rng) {
      const p = P[pid];
      if (sim.ph !== askPh || p.ok || p.lock || !p.active) return null;
      const b = bot(sim.ri, rng);
      if (!p.botT) { p.botT = rng.range(b.t0, b.t1); p.botOk = rng.chance(b.acc); }
      if (sim.phT < p.botT) return null;
      const r = sim.round;
      let c = r.ans;
      if (!p.botOk && r.n > 1) { c = rng.int(0, r.n - 2); if (c >= r.ans) c++; }
      return { k: 'pick', ri: sim.ri, c };
    },
    botInput() { return null; },
    dropPlayer(pid) { if (P[pid]) P[pid].active = false; },
    hud(pid) {
      const p = P[pid];
      return `Ronda ${sim.ri + 1}/${plan.length}` + (p ? ` · ${p.score} puntos` : '');
    },
  };
  function next() {
    sim.phT = 0;
    if (sim.ph + 1 < sim.round.phases.length) { sim.ph++; sim.fx.push({ k: 'phase', ph: sim.ph }); return; }
    if (sim.ri + 1 >= plan.length) { sim.done = true; return; }
    sim.ri++;
    sim.ph = 0;
    order = 0;
    for (const pid of pids) Object.assign(P[pid], { ok: false, lock: false, gained: 0, botT: 0, pick: -1 });
    sim.fx.push({ k: 'phase', ph: 0, round: true });
  }
  return sim;
}

/** Tiempo máximo de un plan (para `duration`). */
export const planTime = (plan) => plan.reduce((a, r) => a + r.phases.reduce((x, y) => x + y, 0), 0);

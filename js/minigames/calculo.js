// CÁLCULO RELÁMPAGO — sale una cuenta en la pizarra y cuatro respuestas. Todos contestan a la
// vez: acertar da 1 punto y los más rápidos ganan extra (+3, +2, +1). Fallar resta 1 y te deja
// sin esa pregunta. Las cuentas se complican (prioridad de operaciones, paréntesis) y la última
// vale doble. Lógica pura.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { r3, syncTime } from './common.js';

export const CQ_COUNT = 10; // preguntas
export const ASK_T = 4.6; // segundos para contestar
export const REVEAL_T = 1.4; // se enseña la solución
export const START_T = 1.2; // pausa antes de la primera
export const LAG = 0.35; // margen hacia atrás que se acepta por la latencia
export const SPEED_BONUS = [3, 2, 1]; // extra por orden de acierto (según el instante que vio cada uno)
export const WRONG = -1;
export const PH = { WAIT: 0, ASK: 1, REVEAL: 2 };
export const CQ_DURATION = Math.ceil(START_T + CQ_COUNT * (ASK_T + REVEAL_T)) + 1;

/** Nivel de dificultad de la pregunta qi (0 fácil … 4 difícil). */
export const tierOf = (qi) => [0, 0, 1, 1, 2, 2, 3, 3, 4, 4][Math.min(qi, 9)];

/**
 * Una pregunta: {text, ans, opts:[4 números distintos], c: índice correcto, tier, mult}.
 * Los distractores imitan errores típicos: saltarse la prioridad, ±1, ±10, cifras cambiadas…
 */
export function makeQuestion(rng, tier) {
  let text, ans;
  const wrong = new Set();
  const I = (a, b) => rng.int(a, b);
  if (tier === 0) {
    if (rng.chance(0.5)) { const a = I(6, 39), b = I(5, 29); text = `${a} + ${b}`; ans = a + b; }
    else { const a = I(20, 60), b = I(4, 19); text = `${a} − ${b}`; ans = a - b; wrong.add(a + b); }
  } else if (tier === 1) {
    if (rng.chance(0.55)) { const a = I(3, 9), b = I(3, 9); text = `${a} × ${b}`; ans = a * b; wrong.add(a * b + a); wrong.add(a * b - b); wrong.add(a + b); }
    else { const a = I(52, 95), b = I(17, 48); text = `${a} − ${b}`; ans = a - b; wrong.add(ans + 10); wrong.add(ans - 10); }
  } else if (tier === 2) {
    // a + b × c: el error típico es ir de izquierda a derecha
    const a = I(2, 12), b = I(2, 9), c = I(2, 9);
    if (rng.chance(0.5)) { text = `${a} + ${b} × ${c}`; ans = a + b * c; wrong.add((a + b) * c); }
    else { const big = b * c + I(3, 20); text = `${big} − ${b} × ${c}`; ans = big - b * c; wrong.add((big - b) * c); }
  } else if (tier === 3) {
    // Paréntesis
    const a = I(2, 9), b = I(2, 9), c = I(3, 8);
    if (rng.chance(0.5)) { text = `(${a} + ${b}) × ${c}`; ans = (a + b) * c; wrong.add(a + b * c); }
    else { const s = I(12, 30); text = `${c} × (${s} − ${a})`; ans = c * (s - a); wrong.add(c * s - a); }
  } else {
    const a = I(4, 9), b = I(4, 9), c = I(2, 5), d = I(2, 3); // a × b > c × d: nunca da negativo
    const k = rng.int(0, 2);
    if (k === 0) { text = `${a} × ${b} − ${c} × ${d}`; ans = a * b - c * d; wrong.add((a * b - c) * d); }
    else if (k === 1) { const m = c * I(2, 9); text = `${m} ÷ ${c} + ${a} × ${b}`; ans = m / c + a * b; wrong.add((m / c + a) * b); }
    else { text = `${a} × ${b} + ${c} × ${d}`; ans = a * b + c * d; wrong.add((a * b + c) * d); }
  }
  // Errores «listos» (los de arriba) y errores de despiste (±1, ±10, cifras cambiadas…)
  const ok = (v) => v !== ans && v >= 0 && Number.isInteger(v);
  const smart = [...wrong].filter(ok);
  const sloppy = [1, -1, 10, -10, 2, -2].map((d) => ans + d);
  if (ans >= 10 && ans < 100 && ans % 10) sloppy.push((ans % 10) * 10 + Math.floor(ans / 10)); // cifras cambiadas
  const picks = [...rng.shuffle(smart).slice(0, 2), ...rng.shuffle(sloppy.filter(ok))];
  const opts = [ans];
  for (const v of picks) { if (opts.length >= 4) break; if (!opts.includes(v)) opts.push(v); }
  let extra = 3;
  while (opts.length < 4) { if (!opts.includes(ans + extra)) opts.push(ans + extra); extra++; }
  const shuffled = rng.shuffle(opts);
  return { text, ans, opts: shuffled, c: shuffled.indexOf(ans), tier };
}

/** Las preguntas de la partida (la última vale doble). */
export function calculoPlan(seed) {
  const rng = makeRng(mixSeed(seed, 'calculo'));
  return [...Array(CQ_COUNT).keys()].map((qi) => ({ ...makeQuestion(rng, tierOf(qi)), mult: qi === CQ_COUNT - 1 ? 2 : 1 }));
}

/** Puntos de una pregunta para cada jugador: {pid: puntos}, según quién acertó antes (u = instante). */
export function questionPoints(answers, mult = 1) {
  const out = {};
  const ok = answers.filter((a) => a.ok).sort((a, b) => a.u - b.u || a.pid - b.pid);
  ok.forEach((a, i) => { out[a.pid] = (1 + (SPEED_BONUS[i] ?? 0)) * mult; });
  for (const a of answers) if (!a.ok) out[a.pid] = WRONG * mult;
  return out;
}

export function createSim(seed, pids) {
  const plan = calculoPlan(seed);
  const P = {};
  const brng = makeRng(mixSeed(seed, 'calculo-bots'));
  for (const pid of pids) {
    P[pid] = { pid, active: true, score: 0, base: 0, qpts: 0, pick: -1, state: 0, u: 0, hits: 0, tie: 0, tieBase: 0, botT: 0, botOk: false, skill: brng.range(0.62, 1) };
  }
  let answers = []; // [{pid, c, ok, u}] de la pregunta actual
  const sim = {
    t: 0, done: false, plan, pids, P, qi: 0, ph: PH.WAIT, phT: 0, askT0: 0, askEnd: -1, fx: [],
    get q() { return plan[sim.qi]; },
    get asking() { return sim.ph === PH.ASK; },
    phaseLeft() { return Math.max(0, (sim.ph === PH.ASK ? ASK_T : sim.ph === PH.REVEAL ? REVEAL_T : START_T) - sim.phT); },
    step(dt) {
      if (sim.done) return;
      sim.t = r3(sim.t + dt);
      sim.phT += dt;
      if (sim.ph === PH.WAIT) { if (sim.phT >= START_T) startAsk(); }
      else if (sim.ph === PH.ASK) {
        const pend = pids.some((pid) => P[pid].active && P[pid].state === 0);
        if (!pend && sim.phT >= 0.3) toReveal(); // todos han contestado
        else if (sim.phT >= ASK_T) toReveal();
      } else if (sim.phT >= REVEAL_T) {
        if (sim.qi + 1 >= plan.length) { sim.done = true; return; }
        sim.qi++;
        startAsk();
      }
    },
    /** data = {k:'ans', qi, c, t: instante que veía el jugador al contestar} */
    action(pid, data) {
      const p = P[pid];
      if (!p || !p.active || data?.k !== 'ans' || data.qi !== sim.qi || p.state !== 0) return;
      const now = sim.t;
      const t = Number.isFinite(+data.t) ? Math.min(+data.t, now) : now;
      if (t < now - LAG) return; // demasiado antiguo
      // Durante la pregunta, o justo después si se contestó antes de que acabara (latencia)
      if (sim.ph === PH.REVEAL ? !(sim.askEnd >= 0 && t <= sim.askEnd) : sim.ph !== PH.ASK) return;
      const c = data.c | 0;
      if (c < 0 || c > 3) return;
      const ok = c === sim.q.c;
      const u = r3(Math.max(0, t - sim.askT0));
      answers.push({ pid, c, ok, u });
      p.pick = c; p.state = ok ? 1 : 2; p.u = u;
      if (ok) { p.hits++; p.tie = p.tieBase + r3(ASK_T - u); }
      recount();
      sim.fx.push({ k: ok ? 'ok' : 'wrong', pid, c });
    },
    results() {
      return rankEntries(pids.map((pid) => ({ pid, score: P[pid].score, tie: r3(P[pid].tie), hits: P[pid].hits })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.qi, sim.ph, r3(sim.phT), r3(sim.askT0)],
        pids.map((pid) => { const p = P[pid]; return [p.score, p.pick, p.state, p.qpts, p.active ? 1 : 0, p.hits, r3(p.tie)]; }),
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows] = s;
      syncTime(sim, h[0]);
      if (h[2] !== sim.qi || h[3] !== sim.ph) {
        const newQ = h[2] !== sim.qi;
        sim.qi = h[2]; sim.ph = h[3];
        if (newQ) for (const pid of pids) Object.assign(P[pid], { pick: -1, state: 0, qpts: 0 });
        sim.fx.push({ k: 'phase', ph: sim.ph, newQ });
      }
      sim.phT = h[4]; sim.askT0 = h[5];
      sim.done = !!h[1];
      rows.forEach((row, i) => {
        const pid = pids[i], p = P[pid];
        if (!p) return;
        p.active = !!row[4];
        if (pid === selfPid && p.state !== 0 && row[2] === 0 && sim.ph === PH.ASK) return; // nuestra respuesta aún viaja
        if (pid !== selfPid && row[2] && !p.state) sim.fx.push({ k: row[2] === 1 ? 'ok' : 'wrong', pid, c: row[1] });
        p.score = row[0]; p.pick = row[1]; p.state = row[2]; p.qpts = row[3]; p.hits = row[5]; p.tie = row[6];
      });
    },
    botAction(pid, rng) {
      const p = P[pid];
      if (sim.ph !== PH.ASK || p.state !== 0 || !p.active) return null;
      const tier = sim.q.tier;
      if (!p.botT) {
        p.botT = r3(rng.range(1.1, 2.4) + tier * rng.range(0.25, 0.55) + (1 - p.skill) * 1.6);
        p.botOk = rng.chance(Math.min(0.97, p.skill - tier * 0.07 + 0.08));
      }
      if (sim.phT < p.botT) return null;
      if (p.botT > ASK_T - 0.1 && !rng.chance(0.02)) return null; // no le ha dado tiempo
      let c = sim.q.c;
      if (!p.botOk) { c = rng.int(0, 2); if (c >= sim.q.c) c++; }
      return { k: 'ans', qi: sim.qi, c, t: sim.t };
    },
    botInput() { return null; },
    dropPlayer(pid) { if (P[pid]) P[pid].active = false; },
    hud(pid) {
      const p = P[pid];
      const dbl = sim.q.mult > 1 ? ' · ⭐ ¡vale doble!' : '';
      return `Pregunta ${sim.qi + 1}/${plan.length}` + (p ? ` · ${p.score} ${p.score === 1 ? 'punto' : 'puntos'}` : '') + dbl;
    },
  };
  function startAsk() {
    sim.ph = PH.ASK; sim.phT = 0; sim.askT0 = sim.t; sim.askEnd = -1;
    answers = [];
    for (const pid of pids) Object.assign(P[pid], { base: P[pid].score, tieBase: P[pid].tie, qpts: 0, pick: -1, state: 0, u: 0, botT: 0 });
    sim.fx.push({ k: 'phase', ph: PH.ASK, newQ: true });
  }
  function toReveal() {
    sim.ph = PH.REVEAL; sim.phT = 0; sim.askEnd = sim.t;
    sim.fx.push({ k: 'phase', ph: PH.REVEAL });
  }
  function recount() {
    const pts = questionPoints(answers, sim.q.mult);
    for (const pid of pids) {
      const p = P[pid];
      p.qpts = pts[pid] ?? 0;
      p.score = Math.max(0, p.base + p.qpts);
    }
  }
  return sim;
}

export default {
  id: 'calculo',
  name: 'Cálculo relámpago',
  icon: '➗',
  kind: 'Cabeza',
  desc: 'Sale una cuenta en la pizarra y cuatro respuestas: elige la buena antes que nadie. Acertar da 1 punto y los tres más rápidos ganan +3, +2 y +1; fallar resta 1. ¡Ojo con la prioridad de las operaciones! La última vale doble.',
  controls: { move: false, a: 'Responder', tap: 'Toca tu respuesta', keys: 'Flechas ↑ ← → ↓ (o 1-4) para responder, o haz clic en la respuesta' },
  duration: CQ_DURATION,
  showTimer: false,
  resultLabel: (e) => `${e.score} ${e.score === 1 ? 'punto' : 'puntos'} · ${e.hits ?? 0} aciertos`,
  createSim,
  loadView: () => import('./calculo.view.js'),
};

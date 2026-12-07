// OVEJAS — por el prado pasan oleadas de animales mezclados. Cuenta SOLO los de la especie pedida.
// Tres rondas al azar y cada vez más liosas: animales que se paran a pastar, que vienen por los dos lados,
// arbustos que los tapan y, a veces, una pregunta sorpresa que no se conoce hasta el final.
// Puntos: exacto 5, a uno 3, a dos 2, a tres 1.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, r3, syncTime } from './common.js';

// ¡Solo crece al final! (el índice viaja en el plan)
export const SPECIES = [
  { id: 'oveja', name: 'ovejas blancas', f: true },
  { id: 'cerdo', name: 'cerditos', f: false },
  { id: 'pollito', name: 'pollitos', f: false },
  { id: 'negra', name: 'ovejas negras', f: true },
  { id: 'cabra', name: 'cabras', f: true },
];
// Con quién se confunde cada especie (los despistes de las rondas difíciles)
const LOOKALIKE = { 0: [4, 3, 1], 1: [2, 0], 2: [1, 0], 3: [0, 4], 4: [0, 3] };
const TARGETS = [[0, 1, 2], [0, 1, 2, 4], [3, 4, 0]];
export const OV_ANSWER = 6;
export const OV_REVEAL = 2.8;
export const OV_X = 11; // los animales cruzan de -X a X
export const OV_ROUNDS = 3;
export const PH = { WATCH: 0, ANSWER: 1, REVEAL: 2 };

/**
 * Plan por ronda: {target, answer, animals, waves (instantes), bushes, surprise, watch}.
 * Animal: {t, z, v, sp, dir, pd (distancia donde se para a pastar, -1 = no), pt (segundos parado)}.
 */
export function ovejasPlan(seed) {
  const rng = makeRng(mixSeed(seed, 'ovejas'));
  let prevTarget = -1;
  const rounds = [];
  for (let ri = 0; ri < OV_ROUNDS; ri++) {
    let target = rng.pick(TARGETS[ri]);
    if (target === prevTarget) target = rng.pick(TARGETS[ri].filter((x) => x !== prevTarget));
    prevTarget = target;
    // Despistes: uno al principio; luego los que más se parecen
    const look = LOOKALIKE[target];
    const others = ri === 0 ? [rng.pick(look)] : ri === 1 ? look.slice(0, 2) : look.slice();
    const animals = [], waves = [];
    const add = (t, sp, dir) => {
      const grazes = rng.chance(0.12 + ri * 0.12);
      animals.push({
        t: r3(t), z: r3(rng.range(-3.4, 3.4)), v: r3(rng.range(3.3, 5.2) * (sp === 2 ? 1.25 : 1)), sp, dir,
        pd: grazes ? r3(rng.range(5, OV_X * 2 - 5)) : -1, pt: grazes ? r3(rng.range(0.6, 1.5)) : 0,
      });
    };
    const nWaves = 3 + (ri === 2 ? 1 : 0) + (rng.chance(0.4) ? 1 : 0);
    let t = 1.2;
    for (let w = 0; w < nWaves; w++) {
      waves.push(r3(t));
      const size = rng.int(3, 5 + ri);
      const share = rng.range(0.3, 0.7);
      const waveDir = rng.chance(0.5) ? 1 : -1;
      for (let k = 0; k < size; k++) {
        const sp = rng.chance(share) ? target : rng.pick(others);
        const dir = ri === 2 && rng.chance(0.45) ? -waveDir : ri === 1 && rng.chance(0.2) ? -waveDir : waveDir;
        add(t + rng.range(0, 0.9 + ri * 0.35), sp, dir);
      }
      const gap = rng.range(1.6, 2.4) - ri * 0.2;
      // Algún rezagado suelto entre oleadas
      if (rng.chance(0.4 + ri * 0.15)) add(t + gap * rng.range(0.4, 0.8), rng.chance(0.5) ? target : rng.pick(others), rng.chance(0.5) ? 1 : -1);
      t += gap;
    }
    animals.sort((a, b) => a.t - b.t);
    const answer = animals.filter((a) => a.sp === target).length;
    const watch = Math.max(...animals.map((a) => a.t + (OV_X * 2) / a.v + a.pt)) + 0.5;
    const bushes = [];
    for (let i = 0; i < ri; i++) bushes.push({ x: r3(rng.range(-6, 6)), z: r3(rng.range(1.6, 3.6)), r: r3(rng.range(0.9, 1.3)) });
    rounds.push({ target, answer, animals, waves, bushes, surprise: ri === 2 && rng.chance(0.5), watch: r3(watch) });
  }
  return rounds;
}

/** Distancia recorrida por un animal a los `te` segundos de entrar (con la parada a pastar). */
function walked(a, te) {
  if (a.pd < 0 || te * a.v < a.pd) return te * a.v;
  if (te < a.pd / a.v + a.pt) return a.pd;
  return (te - a.pt) * a.v;
}

/** Posición x de un animal en el instante `t` de la ronda (null si no está en el prado). */
export function animalX(a, t) {
  const te = t - a.t;
  if (te < 0) return null;
  const d = walked(a, te);
  if (d > OV_X * 2) return null;
  return a.dir > 0 ? -OV_X + d : OV_X - d;
}

/** ¿Está parado pastando en el instante t? */
export function isGrazing(a, t) {
  const te = t - a.t;
  return a.pd >= 0 && te >= a.pd / a.v && te < a.pd / a.v + a.pt;
}

export const pointsFor = (ans, real) => [5, 3, 2, 1][Math.abs(ans - real)] ?? 0;

export function createSim(seed, pids) {
  const plan = ovejasPlan(seed);
  const P = {};
  for (const pid of pids) P[pid] = { active: true, ans: -1, ansT: 0, score: 0, tie: 0, last: 0, botWait: 0 };
  const sim = {
    t: 0, done: false, plan, pids, P, ri: 0, ph: PH.WATCH, phT: 0, fx: [],
    get round() { return plan[sim.ri]; },
    step(dt) {
      if (sim.done) return;
      sim.t += dt;
      sim.phT += dt;
      if (sim.ph === PH.WATCH && sim.phT >= sim.round.watch) go(PH.ANSWER);
      else if (sim.ph === PH.ANSWER) {
        const pend = pids.filter((p) => P[p].active && P[p].ans < 0);
        if ((pend.length === 0 && sim.phT > 0.5) || sim.phT >= OV_ANSWER) {
          for (const pid of pids) {
            const p = P[pid];
            p.last = p.ans >= 0 ? pointsFor(p.ans, sim.round.answer) : 0;
            p.score += p.last;
            if (p.last > 0) p.tie += OV_ANSWER - p.ansT;
          }
          go(PH.REVEAL);
        }
      } else if (sim.ph === PH.REVEAL && sim.phT >= OV_REVEAL) {
        if (sim.ri + 1 >= plan.length) { sim.done = true; return; }
        sim.ri++;
        for (const pid of pids) Object.assign(P[pid], { ans: -1, ansT: 0, last: 0, botWait: 0 });
        go(PH.WATCH);
      }
    },
    /** data = {k:'ans', ri, n} */
    action(pid, data) {
      const p = P[pid];
      if (!p || data?.k !== 'ans' || sim.ph !== PH.ANSWER || data.ri !== sim.ri || p.ans >= 0) return;
      p.ans = clamp(data.n | 0, 0, 60);
      p.ansT = r3(sim.phT);
      sim.fx.push({ k: 'ans', pid });
    },
    results() {
      return rankEntries(pids.map((pid) => ({ pid, score: P[pid].score, tie: r3(P[pid].tie) })));
    },
    snapshot() {
      const reveal = sim.ph === PH.REVEAL;
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.ri, sim.ph, r3(sim.phT)],
        pids.map((pid) => { const p = P[pid]; return [p.ans >= 0 ? 1 : 0, reveal ? p.ans : -1, p.score, r3(p.tie), p.active ? 1 : 0, reveal ? p.last : 0]; }),
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows] = s;
      syncTime(sim, h[0]);
      if (h[2] !== sim.ri || h[3] !== sim.ph) {
        if (h[2] !== sim.ri) for (const pid of pids) Object.assign(P[pid], { ans: -1, last: 0 });
        sim.ri = h[2]; sim.ph = h[3];
        sim.fx.push({ k: 'phase', ph: sim.ph });
      }
      sim.phT = h[4];
      sim.done = !!h[1];
      rows.forEach((row, i) => {
        const pid = pids[i], p = P[pid];
        if (!p) return;
        p.score = row[2]; p.tie = row[3]; p.active = !!row[4]; p.last = row[5];
        if (row[1] >= 0) p.ans = row[1];
        else if (pid === selfPid) return; // nuestra respuesta la sabemos nosotros
        else if (row[0] && p.ans < 0) p.ans = 99; // respondió, pero es secreto
        else if (!row[0]) p.ans = -1;
      });
    },
    botAction(pid, rng) {
      const p = P[pid];
      if (sim.ph !== PH.ANSWER || p.ans >= 0) return null;
      if (!p.botWait) p.botWait = rng.range(1, 4);
      if (sim.phT < p.botWait) return null;
      // Error de -3 a +3; más fino al principio y peor con la pregunta sorpresa
      const sharp = [0.42, 0.32, 0.24][sim.ri] * (sim.round.surprise ? 0.6 : 1);
      const side = (1 - sharp) / 2;
      const spread = [0.15, 0.4, 0.45].map((w) => w * side);
      const weights = [spread[2], spread[1], spread[0], sharp, spread[0], spread[1], spread[2]];
      let r = rng.next(), off = -3;
      for (const w of weights) { if ((r -= w) < 0) break; off++; }
      return { k: 'ans', ri: sim.ri, n: Math.max(0, sim.round.answer + Math.min(3, off)) };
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

export default {
  id: 'ovejas',
  name: 'Cuenta ovejas',
  icon: '🐑',
  kind: 'Observación',
  desc: 'Por el prado pasan oleadas de animales mezclados. Cuenta SOLO los que te pidan (¡a veces te lo dicen al final!). Exacto: 5 puntos; por uno: 3; por dos: 2; por tres: 1.',
  controls: { move: false, a: '', tap: 'Usa los botones − / + / OK', keys: '←/→ (o ↑/↓) para cambiar el número, ESPACIO para responder' },
  duration: 76,
  showTimer: false,
  music: true,
  resultLabel: (e) => `${e.score} ${e.score === 1 ? 'punto' : 'puntos'}`,
  createSim,
  loadView: () => import('./ovejas.view.js'),
};

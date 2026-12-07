// OVEJAS — cuenta cuántos animales de la especie pedida cruzan el prado.
// Tres rondas cada vez más liosas. Exacto = 3 puntos, a uno = 2, a dos = 1.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, r3, syncTime } from './common.js';

export const SPECIES = [
  { id: 'oveja', name: 'ovejas', f: true },
  { id: 'cerdo', name: 'cerditos', f: false },
  { id: 'pollito', name: 'pollitos', f: false },
  { id: 'negra', name: 'ovejas negras', f: true },
];
export const OV_ANSWER = 6;
export const OV_REVEAL = 3;
export const OV_LEAD = 1.4; // segundos antes de que entre el primer animal
export const OV_X = 12; // los animales cruzan de -X a X
export const PH = { WATCH: 0, ANSWER: 1, REVEAL: 2 };

const ROUNDS = [
  { target: 0, others: [1], n: [6, 9], extra: [3, 5], dur: 8, both: false },
  { target: 1, others: [0, 2], n: [7, 11], extra: [7, 9], dur: 9, both: false },
  { target: 3, others: [0, 1], n: [6, 10], extra: [10, 13], dur: 10, both: true },
];
export const OV_ROUNDS = ROUNDS.length;

/** Plan: por ronda, especie objetivo, respuesta y lista de animales {t, z, v, sp, dir}. */
export function ovejasPlan(seed) {
  const rng = makeRng(mixSeed(seed, 'ovejas'));
  return ROUNDS.map((cfg) => {
    const count = rng.int(cfg.n[0], cfg.n[1]);
    const extra = rng.int(cfg.extra[0], cfg.extra[1]);
    const kinds = [...Array(count).fill(cfg.target), ...Array.from({ length: extra }, () => rng.pick(cfg.others))];
    rng.shuffle(kinds);
    const animals = [];
    const span = cfg.dur - OV_LEAD;
    kinds.forEach((sp, i) => {
      // Repartidos por el tiempo (con algo de azar); los últimos corren más para salir a tiempo
      const t = clamp(OV_LEAD + (i / kinds.length) * (span - 2.8) + rng.range(-0.3, 0.3), OV_LEAD, cfg.dur - 2.8);
      const v = Math.max(rng.range(4.5, 8.5) * (sp === 2 ? 1.25 : 1), (OV_X * 2) / (cfg.dur - t - 0.15));
      animals.push({ t: r3(t), z: r3(rng.range(-3.2, 3.2)), v: r3(v), sp, dir: cfg.both && rng.chance(0.4) ? -1 : 1 });
    });
    animals.sort((a, b) => a.t - b.t);
    return { target: cfg.target, answer: count, animals, watch: cfg.dur + 0.4 };
  });
}

/** Posición x de un animal en el instante `t` de la ronda (null si no está en el prado). */
export function animalX(a, t) {
  const d = (t - a.t) * a.v;
  if (d < 0 || d > OV_X * 2) return null;
  return a.dir > 0 ? -OV_X + d : OV_X - d;
}

export const pointsFor = (ans, real) => {
  const d = Math.abs(ans - real);
  return d === 0 ? 3 : d === 1 ? 2 : d === 2 ? 1 : 0;
};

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
      const spread = [[0.06, 0.16, 0.56, 0.16, 0.06], [0.08, 0.2, 0.44, 0.2, 0.08], [0.12, 0.22, 0.32, 0.22, 0.12]][sim.ri] || [0.2, 0.2, 0.2, 0.2, 0.2];
      let r = rng.next(), off = -2;
      for (const w of spread) { if ((r -= w) < 0) break; off++; }
      return { k: 'ans', ri: sim.ri, n: Math.max(0, sim.round.answer + Math.min(2, off)) };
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
  desc: 'Por el prado pasan animales. Cuenta SOLO los que te pidan y di cuántos eran. Exacto: 3 puntos; fallando por uno: 2; por dos: 1.',
  controls: { move: false, a: '', tap: 'Usa los botones − / + / OK', keys: '←/→ (o ↑/↓) para cambiar el número, ESPACIO para responder' },
  duration: 64,
  showTimer: false,
  music: true,
  resultLabel: (e) => `${e.score} ${e.score === 1 ? 'punto' : 'puntos'}`,
  createSim,
  loadView: () => import('./ovejas.view.js'),
};

// INTRUSO — en la cuadrícula hay un objeto distinto a los demás. Encuéntralo antes que nadie.
// Si te equivocas, te quedas sin ronda. Cada ronda la cuadrícula crece y la diferencia es más sutil.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { r3, syncTime } from './common.js';

export const IN_TIME = 9;
export const IN_REVEAL = 1.7;
export const PH = { FIND: 0, REVEAL: 1 };
export const ITEMS = ['seta', 'cactus', 'pollito', 'flor'];
// Diferencias: color (tono), giro, tamaño, detalle (le falta una pieza).
// La ronda final es muy difícil (un tono casi igual o una pieza diminuta de menos), da más tiempo y vale el doble.
const ROUNDS = [
  { g: 3, diffs: ['color'], mag: 1 },
  { g: 4, diffs: ['giro', 'tam'], mag: 1 },
  { g: 4, diffs: ['detalle'], mag: 1 },
  { g: 5, diffs: ['color', 'tam'], mag: 0.55 },
  { g: 5, diffs: ['detalle', 'giro'], mag: 0.6 },
  { g: 5, diffs: ['color', 'pieza'], mag: 0.2, final: true },
];
export const FINAL_MULT = 2;
export const IN_TIME_FINAL = 13;
const findTime = (r) => (r?.final ? IN_TIME_FINAL : IN_TIME);
export const IN_ROUNDS = ROUNDS.length;
export const POINTS = [5, 4, 3, 2];

export function intrusoPlan(seed) {
  const rng = makeRng(mixSeed(seed, 'intruso'));
  let lastItem = -1;
  return ROUNDS.map((cfg) => {
    let item = rng.int(0, ITEMS.length - 1);
    if (item === lastItem) item = (item + 1) % ITEMS.length;
    lastItem = item;
    return {
      g: cfg.g, item,
      diff: rng.pick(cfg.diffs),
      mag: cfg.mag,
      final: !!cfg.final,
      odd: rng.int(0, cfg.g * cfg.g - 1),
      hue: rng.next(), // color base
      sign: rng.chance(0.5) ? 1 : -1,
    };
  });
}

export function createSim(seed, pids) {
  const plan = intrusoPlan(seed);
  const P = {};
  for (const pid of pids) P[pid] = { active: true, found: false, lock: false, score: 0, tie: 0, gained: 0, botT: 0 };
  let order = 0;
  const sim = {
    t: 0, done: false, plan, pids, P, ri: 0, ph: PH.FIND, phT: 0, fx: [],
    get round() { return plan[sim.ri]; },
    step(dt) {
      if (sim.done) return;
      sim.t += dt;
      sim.phT += dt;
      if (sim.ph === PH.FIND) {
        const pend = pids.some((p) => P[p].active && !P[p].found && !P[p].lock);
        if (!pend || sim.phT >= findTime(sim.round)) go(PH.REVEAL);
      } else if (sim.phT >= IN_REVEAL) {
        if (sim.ri + 1 >= plan.length) { sim.done = true; return; }
        sim.ri++;
        order = 0;
        for (const pid of pids) Object.assign(P[pid], { found: false, lock: false, gained: 0, botT: 0 });
        go(PH.FIND);
      }
    },
    /** data = {k:'pick', ri, cell} */
    action(pid, data) {
      const p = P[pid];
      if (!p || data?.k !== 'pick' || sim.ph !== PH.FIND || data.ri !== sim.ri || p.found || p.lock || !p.active) return;
      const cell = data.cell | 0;
      if (cell === sim.round.odd) {
        p.found = true;
        p.gained = (POINTS[order] ?? 1) * (sim.round.final ? FINAL_MULT : 1);
        order++;
        p.score += p.gained;
        p.tie += findTime(sim.round) - sim.phT;
        sim.fx.push({ k: 'found', pid, pts: p.gained });
      } else {
        p.lock = true;
        sim.fx.push({ k: 'wrong', pid, cell });
      }
    },
    results() {
      return rankEntries(pids.map((pid) => ({ pid, score: P[pid].score, tie: r3(P[pid].tie) })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.ri, sim.ph, r3(sim.phT)],
        pids.map((pid) => { const p = P[pid]; return [p.found ? 1 : 0, p.lock ? 1 : 0, p.score, r3(p.tie), p.active ? 1 : 0, p.gained]; }),
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows] = s;
      syncTime(sim, h[0]);
      if (h[2] !== sim.ri || h[3] !== sim.ph) {
        if (h[2] !== sim.ri) for (const pid of pids) Object.assign(P[pid], { found: false, lock: false, gained: 0 });
        sim.ri = h[2]; sim.ph = h[3];
        sim.fx.push({ k: 'phase', ph: sim.ph });
      }
      sim.phT = h[4];
      sim.done = !!h[1];
      rows.forEach((row, i) => {
        const pid = pids[i], p = P[pid];
        if (!p) return;
        p.active = !!row[4];
        if (pid === selfPid && (p.found || p.lock) && !row[0] && !row[1]) return; // nuestra elección aún viaja
        if (pid !== selfPid && row[0] && !p.found) sim.fx.push({ k: 'found', pid, pts: row[5] });
        if (pid !== selfPid && row[1] && !p.lock) sim.fx.push({ k: 'wrong', pid, cell: -1 });
        p.found = !!row[0]; p.lock = !!row[1]; p.score = row[2]; p.tie = row[3]; p.gained = row[5];
      });
    },
    botAction(pid, rng) {
      const p = P[pid];
      if (sim.ph !== PH.FIND || p.found || p.lock) return null;
      if (!p.botT) p.botT = rng.range(1.4, 4.6) * (1 + sim.ri * 0.18);
      if (sim.phT < p.botT) return null;
      const r = sim.round;
      let cell = r.odd;
      if (!rng.chance(0.86 - sim.ri * 0.07)) { cell = rng.int(0, r.g * r.g - 2); if (cell >= r.odd) cell++; }
      return { k: 'pick', ri: sim.ri, cell };
    },
    botInput() { return null; },
    dropPlayer(pid) { if (P[pid]) P[pid].active = false; },
    hud(pid) {
      const p = P[pid];
      const ronda = sim.round.final ? `🔥 Ronda final (puntos ×${FINAL_MULT})` : `Ronda ${sim.ri + 1}/${plan.length}`;
      return ronda + (p ? ` · ${p.score} puntos` : '');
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
  id: 'intruso',
  name: 'El intruso',
  icon: '🔍',
  kind: 'Observación',
  desc: 'Todos los objetos son iguales… menos uno. Encuéntralo antes que nadie. Si fallas, te quedas sin ronda. La ronda final es dificilísima y vale el doble.',
  controls: { move: false, a: '', tap: 'Toca el objeto distinto', keys: 'Flechas/WASD para mover el cursor, ESPACIO para elegir (o haz clic)' },
  duration: 70,
  showTimer: false,
  resultLabel: (e) => `${e.score} ${e.score === 1 ? 'punto' : 'puntos'}`,
  createSim,
  loadView: () => import('./intruso.view.js'),
};

// TRILEROS — observación. Una bola bajo un vaso; los vasos se mezclan cada vez más rápido.
// La mezcla sale de la semilla compartida: todos ven exactamente lo mismo.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { r3, syncTime } from './common.js';

export const TRI_ROUNDS = [
  { cups: 3, swaps: 5, dur: 0.5 },
  { cups: 4, swaps: 7, dur: 0.4 },
  { cups: 4, swaps: 9, dur: 0.32 },
  { cups: 5, swaps: 11, dur: 0.26 },
];
export const TRI_SHOW = 2.0;
export const TRI_CHOOSE = 6;
export const TRI_REVEAL = 2.4;
export const PH = { SHOW: 0, SHUFFLE: 1, CHOOSE: 2, REVEAL: 3 };

/** Plan completo de la partida: bola inicial, intercambios y posición final de la bola. */
export function trilerosPlan(seed) {
  const rng = makeRng(mixSeed(seed, 'trileros'));
  return TRI_ROUNDS.map((cfg) => {
    const ball = rng.int(0, cfg.cups - 1); // índice de vaso (empieza en su hueco)
    const swaps = [];
    let prev = '';
    while (swaps.length < cfg.swaps) {
      const a = rng.int(0, cfg.cups - 1);
      let b = rng.int(0, cfg.cups - 2);
      if (b >= a) b++;
      const key = Math.min(a, b) + '-' + Math.max(a, b);
      if (key === prev) continue; // no repetir el mismo cruce seguido (sería "deshacer")
      prev = key;
      swaps.push([a, b]);
    }
    const cupAt = [...Array(cfg.cups).keys()];
    for (const [a, b] of swaps) [cupAt[a], cupAt[b]] = [cupAt[b], cupAt[a]];
    return { ...cfg, ball, swaps, ballSlot: cupAt.indexOf(ball) };
  });
}

/**
 * Posición de cada vaso en un instante de la mezcla.
 * @returns [{x, z}] por vaso, con x en unidades de hueco (0..cups-1) y z la profundidad del arco.
 */
export function cupLayoutAt(round, elapsed) {
  const cupAt = [...Array(round.cups).keys()];
  const k = Math.min(round.swaps.length, Math.floor(elapsed / round.dur));
  for (let i = 0; i < k; i++) {
    const [a, b] = round.swaps[i];
    [cupAt[a], cupAt[b]] = [cupAt[b], cupAt[a]];
  }
  const pos = [];
  cupAt.forEach((cup, slot) => (pos[cup] = { x: slot, z: 0 }));
  if (k < round.swaps.length) {
    const u = (elapsed - k * round.dur) / round.dur;
    const e = u * u * (3 - 2 * u);
    const [a, b] = round.swaps[k];
    const ca = cupAt[a], cb = cupAt[b];
    const depth = 0.55 * Math.sin(Math.PI * e) * Math.min(1.6, Math.abs(b - a));
    pos[ca] = { x: a + (b - a) * e, z: depth };
    pos[cb] = { x: b + (a - b) * e, z: -depth };
  }
  return pos;
}

export function phaseLength(round, ph) {
  return ph === PH.SHOW ? TRI_SHOW : ph === PH.SHUFFLE ? round.swaps.length * round.dur + 0.25 : ph === PH.CHOOSE ? TRI_CHOOSE : TRI_REVEAL;
}

const BOT_ACC = [0.92, 0.78, 0.62, 0.5];

export function createSim(seed, pids) {
  const plan = trilerosPlan(seed);
  const P = {};
  for (const pid of pids) P[pid] = { active: true, choice: -1, score: 0, tie: 0, botWait: 0 };
  const sim = {
    t: 0, done: false, plan, pids, P, ri: 0, ph: PH.SHOW, phT: 0, fx: [],
    get round() { return plan[sim.ri]; },
    step(dt) {
      if (sim.done) return;
      sim.t += dt;
      sim.phT += dt;
      if (sim.ph === PH.CHOOSE) {
        const pend = pids.filter((p) => P[p].active && P[p].choice < 0);
        if (pend.length === 0 && sim.phT > 0.6) sim.phT = Math.max(sim.phT, TRI_CHOOSE);
      }
      if (sim.phT >= phaseLength(sim.round, sim.ph)) nextPhase();
    },
    action(pid, data) {
      const p = P[pid];
      if (!p || sim.ph !== PH.CHOOSE || p.choice >= 0 || data?.k !== 'pick') return;
      const slot = data.slot | 0;
      if (slot < 0 || slot >= sim.round.cups) return;
      p.choice = slot;
      p.chooseT = sim.phT;
      sim.fx.push({ k: 'pick', pid, slot });
    },
    results() {
      return rankEntries(pids.map((pid) => ({ pid, score: P[pid].score, tie: r3(P[pid].tie) })));
    },
    snapshot(forReveal = false) {
      const showChoice = sim.ph === PH.REVEAL || forReveal;
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.ri, sim.ph, r3(sim.phT)],
        pids.map((pid) => { const p = P[pid]; return [p.choice >= 0 ? 1 : 0, showChoice ? p.choice : -1, p.score, r3(p.tie), p.active ? 1 : 0]; }),
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows] = s;
      syncTime(sim, h[0]);
      if (h[2] !== sim.ri || h[3] !== sim.ph) {
        // Cambio de fase decidido por el anfitrión
        if (h[2] !== sim.ri) for (const pid of pids) P[pid].choice = -1;
        sim.ri = h[2]; sim.ph = h[3];
        sim.fx.push({ k: 'phase', ph: sim.ph });
      }
      sim.phT = h[4];
      sim.done = !!h[1];
      rows.forEach((row, i) => {
        const p = P[pids[i]];
        if (!p) return;
        p.score = row[2]; p.tie = row[3]; p.active = !!row[4];
        if (pids[i] === selfPid) { if (row[1] >= 0) p.choice = row[1]; return; }
        if (row[1] >= 0) p.choice = row[1];
        else if (row[0] && p.choice < 0) p.choice = 99; // eligió, pero aún es secreto
        else if (!row[0]) p.choice = -1;
      });
    },
    botAction(pid, rng) {
      const p = P[pid];
      if (sim.ph !== PH.CHOOSE || p.choice >= 0) return null;
      if (!p.botWait) p.botWait = rng.range(0.8, 3.5);
      if (sim.phT < p.botWait) return null;
      p.botWait = 0;
      const r = sim.round;
      let slot = r.ballSlot;
      if (!rng.chance(BOT_ACC[sim.ri])) { slot = rng.int(0, r.cups - 2); if (slot >= r.ballSlot) slot++; }
      return { k: 'pick', slot };
    },
    botInput() { return null; },
    dropPlayer(pid) { if (P[pid]) P[pid].active = false; },
    hud(pid) {
      const p = P[pid];
      return `Ronda ${sim.ri + 1}/${plan.length} · ${p ? p.score : 0} aciertos`;
    },
  };
  function nextPhase() {
    const r = sim.round;
    if (sim.ph === PH.CHOOSE) {
      for (const pid of pids) {
        const p = P[pid];
        if (p.choice === r.ballSlot) { p.score++; p.tie += TRI_CHOOSE - (p.chooseT ?? TRI_CHOOSE); }
      }
    }
    sim.phT = 0;
    if (sim.ph === PH.REVEAL) {
      if (sim.ri + 1 >= plan.length) { sim.done = true; return; }
      sim.ri++;
      for (const pid of pids) { P[pid].choice = -1; P[pid].chooseT = null; }
      sim.ph = PH.SHOW;
    } else sim.ph++;
    sim.fx.push({ k: 'phase', ph: sim.ph });
  }
  return sim;
}

export default {
  id: 'trileros',
  name: 'Trileros',
  icon: '🥤',
  kind: 'Observación',
  desc: 'Sigue la bola con la vista. Los vasos se mezclan cada vez más rápido: elige en secreto dónde está.',
  controls: { move: false, a: 'Elegir', tap: 'Toca un vaso', keys: '←/→ para mover, ESPACIO para elegir (o haz clic en un vaso)' },
  duration: 60,
  showTimer: false,
  resultLabel: (e) => `${e.score} ${e.score === 1 ? 'acierto' : 'aciertos'}`,
  createSim,
  loadView: () => import('./trileros.view.js'),
};

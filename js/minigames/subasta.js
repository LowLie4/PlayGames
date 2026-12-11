// SUBASTA RELÁMPAGO — salen 6 cajas a subasta y todos empiezan con 12 monedas. A puja +1, B puja +3.
// Cada puja reinicia la cuenta atrás; cuando se agota, la caja es del último que pujó, que paga.
// Cada tipo de caja tiene sus premios posibles (¡algunos restan!). Al final, cada moneda que te
// sobre vale 1 punto: gana quien sume más entre premios y monedas.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { syncTime, r3 } from './common.js';

export const PH = { SHOW: 0, BID: 1, OPEN: 2 };
export const SHOW = 1.8, OPEN = 3.2;
export const BID_OPEN = 4; // cuenta atrás inicial
export const BID_RESET = 2.5; // cada puja deja al menos esto
export const BID_MAX = 13; // tope de una subasta
export const COINS = 12, LOTS = 6;

/** Tipos de caja: premios posibles (en puntos). Los jugadores ven el tipo, no el premio. */
export const KINDS = [
  { id: 'madera', name: 'Caja de madera', vals: [2, 4, 4, 6, -3] },
  { id: 'dorada', name: 'Cofre dorado', vals: [6, 8, 10, 12, -6] },
  { id: 'regalo', name: 'Regalo sorpresa', vals: [12, 1, -4, 8, 3] },
  { id: 'tictac', name: 'Caja tictac', vals: [-8, 15] },
];
export const ev = (kind) => KINDS[kind].vals.reduce((a, v) => a + v, 0) / KINDS[kind].vals.length;

/** Lotes: {kind, value}. Siempre hay al menos un cofre dorado y una caja tictac. */
export function subastaPlan(seed) {
  const rng = makeRng(mixSeed(seed, 'subasta'));
  const kinds = rng.shuffle([0, 1, 2, 3, rng.int(0, 3), rng.int(0, 3)]);
  return kinds.map((kind) => ({ kind, value: rng.pick(KINDS[kind].vals) }));
}

export function createSim(seed, pids) {
  const plan = subastaPlan(seed);
  const P = {};
  for (const pid of pids) P[pid] = { pid, active: true, coins: COINS, pts: 0, won: 0, gain: 0 };
  const sim = {
    t: 0, done: false, pids, P, plan, li: 0, ph: PH.SHOW, phT: 0, price: 0, leader: -1, end: BID_OPEN, fx: [], remote: false,
    get lot() { return plan[sim.li]; },
    /** Segundos que le quedan a la puja. */
    left() { return sim.ph === PH.BID ? Math.max(0, sim.end - sim.phT) : 0; },
    /** ¿Puede pid pujar d ahora mismo? */
    canBid(pid, d = 1) {
      const p = P[pid];
      return !!p && p.active && sim.ph === PH.BID && sim.leader !== pid && p.coins >= sim.price + d;
    },
    step(dt) {
      if (sim.done) return;
      sim.t += dt;
      sim.phT += dt;
      if (sim.remote) return;
      if (sim.ph === PH.SHOW && sim.phT >= SHOW) { sim.price = 0; sim.leader = -1; sim.end = BID_OPEN; go(PH.BID); }
      else if (sim.ph === PH.BID && sim.phT >= sim.end) {
        const w = P[sim.leader];
        for (const pid of pids) P[pid].gain = 0;
        if (w) {
          w.coins -= sim.price;
          w.gain = sim.lot.value;
          w.pts += w.gain;
          w.won++;
        }
        go(PH.OPEN);
        sim.fx.push({ k: 'open', pid: sim.leader, v: sim.lot.value });
      } else if (sim.ph === PH.OPEN && sim.phT >= OPEN) {
        if (sim.li + 1 >= plan.length) { sim.done = true; return; }
        sim.li++;
        sim.price = 0;
        sim.leader = -1;
        go(PH.SHOW);
      }
    },
    /** data = {k:'bid', li, d: 1|3}: la puja es relativa al precio actual del anfitrión. */
    action(pid, data) {
      if (data?.k !== 'bid' || data.li !== sim.li) return;
      const d = data.d === 3 ? 3 : 1;
      if (!sim.canBid(pid, d)) return;
      sim.price += d;
      sim.leader = pid;
      sim.end = Math.min(BID_MAX, Math.max(sim.end, sim.phT + BID_RESET));
      sim.fx.push({ k: 'bid', pid, price: sim.price, d });
    },
    score(pid) { return P[pid].pts + P[pid].coins; },
    results() {
      return rankEntries(pids.map((pid) => ({ pid, score: sim.score(pid), tie: P[pid].coins })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.li, sim.ph, r3(sim.phT), sim.price, sim.leader, r3(sim.end)],
        pids.map((pid) => { const p = P[pid]; return [p.coins, p.pts, p.active ? 1 : 0, p.won, p.gain]; }),
      ];
    },
    applySnapshot(s) {
      const [h, rows] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      const newPhase = h[2] !== sim.li || h[3] !== sim.ph;
      if (newPhase) { sim.li = h[2]; sim.ph = h[3]; sim.phT = h[4]; }
      else if (Math.abs(sim.phT - h[4]) > 0.25) sim.phT = h[4];
      if (h[6] !== sim.leader || h[5] !== sim.price) {
        if (h[6] >= 0 && h[5] > sim.price) sim.fx.push({ k: 'bid', pid: h[6], price: h[5], d: h[5] - sim.price });
        sim.price = h[5];
        sim.leader = h[6];
      }
      sim.end = h[7];
      rows.forEach((row, i) => {
        const p = P[pids[i]];
        if (!p) return;
        p.coins = row[0]; p.pts = row[1]; p.active = !!row[2]; p.won = row[3]; p.gain = row[4];
      });
      if (newPhase) {
        sim.fx.push({ k: 'phase', ph: sim.ph });
        if (sim.ph === PH.OPEN) sim.fx.push({ k: 'open', pid: sim.leader, v: sim.lot.value });
      }
    },
    botAction(pid, rng) {
      const p = P[pid];
      if (sim.ph !== PH.BID || !p.active) { p.max = undefined; return null; }
      if (p.max === undefined) {
        const lotsLeft = plan.length - sim.li;
        p.max = Math.min(p.coins, Math.round(ev(sim.lot.kind) * rng.range(0.5, 1.3) + (p.coins / lotsLeft) * rng.range(0, 0.6)));
      }
      if (!sim.canBid(pid) || sim.price + 1 > p.max) return null;
      // Reacción con algo de calma; con poco tiempo, más prisa
      if (!rng.chance(sim.left() < 1 ? 0.08 : 0.02)) return null;
      const d = sim.price + 3 <= p.max && rng.chance(0.3) && sim.canBid(pid, 3) ? 3 : 1;
      return { k: 'bid', li: sim.li, d };
    },
    botInput() { return null; },
    dropPlayer(pid) { if (P[pid]) P[pid].active = false; },
    hud(pid) {
      const p = P[pid];
      return `Lote ${sim.li + 1}/${plan.length}` + (p ? ` · 🪙 ${p.coins} · premios ${p.pts}` : '');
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
  id: 'subasta',
  name: 'Subasta relámpago',
  icon: '🔨',
  kind: 'Estrategia',
  desc: 'Salen 6 cajas a subasta y empiezas con 12 monedas. [A] puja +1 y [B] puja +3; cada puja reinicia la cuenta atrás y gana el último en pujar. Sabes de qué tipo es cada caja, pero no lo que trae… ¡y algunas restan! Cada moneda que te sobre vale 1 punto.',
  controls: { move: false, a: 'Pujar +1', b: 'Pujar +3', tap: 'Toca a la izquierda +1, a la derecha +3', keys: 'ESPACIO +1 · SHIFT +3' },
  duration: Math.ceil(LOTS * (SHOW + BID_MAX + OPEN)) + 1,
  showTimer: false,
  resultLabel: (e) => `${e.score} puntos`,
  createSim,
  loadView: () => import('./subasta.view.js'),
};

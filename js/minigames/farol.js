// EL FAROL — en cada ronda un jugador es el cajero: ve en secreto qué hay en los tres cofres
// (💰 tesoro, 🪙 moneda, 💣 bomba) y anuncia en cuál está el tesoro… diciendo la verdad o no.
// Los demás eligen a la vez qué cofre abren: el del anuncio («me lo creo») u otro («¡es un farol!»).
// Cada votante se lleva lo que hay en su cofre (+3, +1 o −2) y el cajero gana por cada uno que
// pica: 3 por cada bomba abierta y 1 por cada moneda (repartido entre los votantes).
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { syncTime, r3 } from './common.js';

export const PH = { SAY: 0, VOTE: 1, REVEAL: 2 };
export const SAY_T = 5, VOTE_T = 5, REVEAL_T = 3;
export const MIN_SAY = 0.8; // el anuncio no cuenta antes (da tiempo a ver los cofres)
export const MAX_ROUNDS = 5;
/** Contenidos posibles: lo que gana el votante que lo abre y lo que vale para el cajero. */
export const LOOT = [
  { id: 'tesoro', icon: '💰', name: 'el tesoro', v: 3, cash: 0 },
  { id: 'moneda', icon: '🪙', name: 'una moneda', v: 1, cash: 1 },
  { id: 'bomba', icon: '💣', name: 'una bomba', v: -2, cash: 3 },
];
export const TREASURE = 0;

/** Número de rondas: con 2 jugadores cada uno es cajero dos veces; si no, una (5 como mucho). */
export const roundsFor = (n) => (n <= 2 ? 2 * Math.max(1, n) : Math.min(n, MAX_ROUNDS));

/** Plan: [{cashier, chests:[loot de cofre 0, 1, 2]}] a partir de la semilla. */
export function farolPlan(seed, pids) {
  const rng = makeRng(mixSeed(seed, 'farol'));
  const order = rng.shuffle(pids.slice());
  const n = roundsFor(pids.length);
  const plan = [];
  for (let i = 0; i < n; i++) plan.push({ cashier: order[i % order.length], chests: rng.shuffle([0, 1, 2]) });
  return plan;
}

/**
 * Puntos de una ronda. chests = contenido de cada cofre; votes = {pid: cofre o -1};
 * devuelve {pid: puntos} (incluido el cajero). Pura, para los tests.
 */
export function roundPoints(chests, cashier, votes) {
  const out = { [cashier]: 0 };
  const voters = Object.keys(votes).map(Number).filter((pid) => pid !== cashier);
  let cash = 0;
  for (const pid of voters) {
    const c = votes[pid];
    if (c >= 0 && c < 3) {
      const loot = LOOT[chests[c]];
      out[pid] = loot.v;
      cash += loot.cash;
    } else out[pid] = 0;
  }
  // El cajero gana como si hubiera 3 votantes, sean los que sean (no depende de cuántos jueguen)
  out[cashier] = voters.length ? Math.round((cash * 3) / voters.length) : 0;
  return out;
}

export function createSim(seed, pids) {
  const plan = farolPlan(seed, pids);
  const rng = makeRng(mixSeed(seed, 'farol-azar'));
  const P = {};
  for (const pid of pids) P[pid] = { pid, active: true, pts: 0, vote: -1, gain: 0, fooled: 0 };
  const sim = {
    t: 0, done: false, pids, P, plan, ri: 0, ph: PH.SAY, phT: 0, said: -1, fx: [], remote: false,
    get round() { return plan[sim.ri]; },
    get cashier() { return plan[sim.ri].cashier; },
    voters() { return pids.filter((pid) => pid !== sim.cashier); },
    step(dt) {
      if (sim.done) return;
      sim.t += dt;
      sim.phT += dt;
      if (sim.remote) return;
      if (sim.ph === PH.SAY) {
        // Si el cajero no se decide (o no está), el anuncio sale al azar
        if (sim.phT >= SAY_T || (!P[sim.cashier].active && sim.phT >= MIN_SAY)) say(rng.int(0, 2), true);
        else if (sim.said >= 0 && sim.phT >= MIN_SAY) go(PH.VOTE);
      } else if (sim.ph === PH.VOTE) {
        const pend = sim.voters().some((pid) => P[pid].active && P[pid].vote < 0);
        if (!pend || sim.phT >= VOTE_T) reveal();
      } else if (sim.ph === PH.REVEAL && sim.phT >= REVEAL_T) {
        if (sim.ri + 1 >= plan.length) { sim.done = true; return; }
        sim.ri++;
        sim.said = -1;
        for (const pid of pids) { P[pid].vote = -1; P[pid].gain = 0; }
        go(PH.SAY);
      }
    },
    /** data = {k:'say', ri, c} (cajero) o {k:'vote', ri, c} (votantes). */
    action(pid, data) {
      const p = P[pid];
      if (!p || !p.active || data?.ri !== sim.ri) return;
      const c = data.c | 0;
      if (c < 0 || c > 2) return;
      if (data.k === 'say' && sim.ph === PH.SAY && pid === sim.cashier && sim.said < 0) say(c, false);
      else if (data.k === 'vote' && sim.ph === PH.VOTE && pid !== sim.cashier && p.vote < 0) {
        p.vote = c;
        sim.fx.push({ k: 'vote', pid });
      }
    },
    results() {
      return rankEntries(pids.map((pid) => ({ pid, score: P[pid].pts, tie: P[pid].fooled })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.ri, sim.ph, r3(sim.phT), sim.said],
        pids.map((pid) => { const p = P[pid]; return [p.pts, p.active ? 1 : 0, p.vote, p.gain, p.fooled]; }),
      ];
    },
    applySnapshot(s) {
      const [h, rows] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      const newPhase = h[2] !== sim.ri || h[3] !== sim.ph;
      if (newPhase) { sim.ri = h[2]; sim.ph = h[3]; sim.phT = h[4]; }
      else if (Math.abs(sim.phT - h[4]) > 0.25) sim.phT = h[4];
      if (h[5] !== sim.said && h[5] >= 0) sim.fx.push({ k: 'say', c: h[5], auto: false });
      sim.said = h[5];
      rows.forEach((row, i) => {
        const p = P[pids[i]];
        if (!p) return;
        if (row[2] >= 0 && p.vote < 0) sim.fx.push({ k: 'vote', pid: p.pid });
        p.pts = row[0]; p.active = !!row[1]; p.vote = row[2]; p.gain = row[3]; p.fooled = row[4];
      });
      if (newPhase) {
        sim.fx.push({ k: 'phase', ph: sim.ph });
        if (sim.ph === PH.REVEAL) sim.fx.push({ k: 'reveal' });
      }
    },
    botAction(pid, rng) {
      const p = P[pid];
      if (!p.active) return null;
      if (sim.ph === PH.SAY && pid === sim.cashier && sim.said < 0) {
        if (sim.phT < 1 || !rng.chance(0.05)) return null;
        // A veces dice la verdad, a veces señala la bomba, a veces la moneda
        const r = rng.next();
        const want = r < 0.4 ? 0 : r < 0.75 ? 2 : 1;
        return { k: 'say', ri: sim.ri, c: sim.round.chests.indexOf(want) };
      }
      if (sim.ph === PH.VOTE && pid !== sim.cashier && p.vote < 0) {
        if (sim.phT < 0.7 || !rng.chance(0.05)) return null;
        if (rng.chance(0.5)) return { k: 'vote', ri: sim.ri, c: sim.said };
        const others = [0, 1, 2].filter((c) => c !== sim.said);
        return { k: 'vote', ri: sim.ri, c: rng.pick(others) };
      }
      return null;
    },
    botInput() { return null; },
    dropPlayer(pid) { if (P[pid]) P[pid].active = false; },
    hud(pid) {
      const p = P[pid];
      const role = pid === sim.cashier ? ' · 🎭 eres el cajero' : '';
      return `Ronda ${sim.ri + 1}/${plan.length}` + (p ? ` · ⭐ ${p.pts}` : '') + role;
    },
  };
  function go(ph) {
    sim.ph = ph;
    sim.phT = 0;
    sim.fx.push({ k: 'phase', ph });
  }
  function say(c, auto) {
    sim.said = c;
    sim.fx.push({ k: 'say', c, auto });
    if (auto) go(PH.VOTE);
  }
  function reveal() {
    const votes = {};
    for (const pid of sim.voters()) votes[pid] = P[pid].vote;
    const gains = roundPoints(sim.round.chests, sim.cashier, votes);
    for (const pid of pids) {
      const g = gains[pid] ?? 0;
      P[pid].gain = g;
      P[pid].pts += g;
    }
    // Desempate: cuántas veces has engañado como cajero
    P[sim.cashier].fooled += sim.voters().filter((pid) => P[pid].vote >= 0 && sim.round.chests[P[pid].vote] !== TREASURE).length;
    go(PH.REVEAL);
    sim.fx.push({ k: 'reveal' });
  }
  return sim;
}

export default {
  id: 'farol',
  name: 'El farol',
  icon: '🎭',
  kind: 'Engaño',
  desc: 'Por turnos, uno es el cajero: ve qué hay en los 3 cofres (💰 +3, 🪙 +1, 💣 −2) y anuncia dónde está el tesoro… ¿verdad o farol? Los demás eligen a la vez qué cofre abren y se llevan lo que haya. El cajero gana por cada uno que abre la bomba o la moneda. Elige con ←/→ y [A], o toca el cofre.',
  controls: { move: false, a: 'Elegir cofre', tap: 'Toca un cofre', keys: '←/→ + ESPACIO, o clic en el cofre' },
  duration: MAX_ROUNDS * (SAY_T + VOTE_T + REVEAL_T) + 1,
  showTimer: false,
  resultLabel: (e) => `${e.score} puntos`,
  createSim,
  loadView: () => import('./farol.view.js'),
};

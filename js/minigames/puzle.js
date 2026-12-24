// PUZLE EXPRÉS — todos reciben la misma imagen partida y desordenada de la misma forma. Hay que
// ponerla bien intercambiando piezas (clic en una, clic en otra). Primero un 3×3 y luego un 4×4:
// quien termina antes suma más. El anfitrión guarda el tablero de cada jugador.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { syncTime, r3 } from './common.js';

export const PZ_ROUNDS = [
  { n: 3, time: 18 },
  { n: 4, time: 30 },
];
export const SHOW_T = 2; // se ve la imagen entera antes de desordenarla
export const END_T = 2.5; // fin de ronda: la imagen completa y las posiciones
export const PH = { SHOW: 0, PLAY: 1, END: 2 };
export const POINTS = [5, 3, 2, 1]; // por orden de terminar (el resto que termina, 1)
export const SCENES = ['granja', 'mar', 'noche', 'volcan']; // imágenes (las dibuja la vista)
export const PZ_DURATION = Math.ceil(PZ_ROUNDS.reduce((a, r) => a + SHOW_T + r.time + END_T, 0)) + 1;
const LOCAL_HOLD = 0.6; // en un invitado, segundos que manda su propio tablero tras mover

/** Plan: [{n, time, scene, order}] con order[pos] = pieza que hay en pos al empezar. */
export function puzlePlan(seed) {
  const rng = makeRng(mixSeed(seed, 'puzle'));
  const scenes = rng.shuffle(SCENES.slice());
  return PZ_ROUNDS.map((r, i) => ({ ...r, scene: scenes[i], order: scramble(rng, r.n * r.n) }));
}

/** Desorden con como mucho una pieza en su sitio. */
export function scramble(rng, total) {
  for (;;) {
    const o = rng.shuffle([...Array(total).keys()]);
    if (correctCount(o) <= 1) return o;
  }
}

export const correctCount = (board) => board.reduce((n, piece, pos) => n + (piece === pos ? 1 : 0), 0);
export const isSolved = (board) => board.every((piece, pos) => piece === pos);

/** Intercambio que coloca la primera pieza mal puesta (lo que haría alguien que no se equivoca). */
export function nextGoodSwap(board) {
  const a = board.findIndex((piece, pos) => piece !== pos);
  if (a < 0) return null;
  return [a, board.indexOf(a)];
}

export function createSim(seed, pids) {
  const plan = puzlePlan(seed);
  const P = {};
  for (const pid of pids) P[pid] = { pid, score: 0, best: 0, board: plan[0].order.slice(), fin: 0, finT: 0, connected: true, botT: 0, localT: -9 };
  const list = pids.map((p) => P[p]);
  const sim = {
    t: 0, done: false, pids, P, plan, fx: [], remote: false, ri: 0, ph: PH.SHOW, phT: 0, finished: 0,
    get round() { return plan[sim.ri]; },
    step(dt) {
      if (sim.done) return;
      sim.t += dt;
      sim.phT += dt;
      if (sim.remote) return;
      if (sim.ph === PH.SHOW && sim.phT >= SHOW_T) go(PH.PLAY);
      else if (sim.ph === PH.PLAY) {
        const pend = list.some((p) => p.connected && !p.fin);
        if (!pend || sim.phT >= sim.round.time) endRound();
      } else if (sim.ph === PH.END && sim.phT >= END_T) {
        if (sim.ri + 1 >= plan.length) { sim.done = true; return; }
        sim.ri++;
        sim.finished = 0;
        for (const p of list) Object.assign(p, { board: sim.round.order.slice(), fin: 0, finT: 0, botT: 0 });
        go(PH.SHOW);
      }
    },
    /** data = {k:'swap', ri, a, b}: intercambia las piezas de las casillas a y b de tu tablero. */
    action(pid, data) {
      const p = P[pid];
      if (!p || !p.connected || data?.k !== 'swap' || data.ri !== sim.ri || sim.ph !== PH.PLAY || p.fin) return;
      const total = sim.round.n * sim.round.n;
      const a = data.a | 0, b = data.b | 0;
      if (a === b || a < 0 || b < 0 || a >= total || b >= total || a !== +data.a || b !== +data.b) return;
      [p.board[a], p.board[b]] = [p.board[b], p.board[a]];
      sim.fx.push({ k: 'swap', pid, a, b });
      if (sim.remote) { p.localT = sim.t; return; } // predicción: el anfitrión decide el resto
      if (isSolved(p.board)) {
        sim.finished++;
        p.fin = sim.finished;
        p.finT = r3(sim.phT);
        const v = POINTS[p.fin - 1] ?? 1;
        p.score += v;
        sim.fx.push({ k: 'fin', pid, place: p.fin, v });
      }
    },
    results() {
      return rankEntries(list.map((p) => ({ pid: p.pid, score: p.connected ? p.score : -1, tie: p.best })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.ri, sim.ph, r3(sim.phT), sim.finished],
        list.map((p) => [p.score, p.fin, p.connected ? 1 : 0, p.best, ...p.board]),
      ];
    },
    applySnapshot(s, selfPid) {
      sim.remote = true;
      const [h, rows] = s;
      syncTime(sim, h[0]);
      if (h[2] !== sim.ri) {
        sim.ri = h[2];
        for (const p of list) Object.assign(p, { fin: 0, localT: -9 });
      }
      if (h[3] !== sim.ph) { sim.ph = h[3]; sim.fx.push({ k: 'phase', ph: sim.ph }); }
      sim.phT = h[4];
      sim.done = !!h[1];
      sim.finished = h[5];
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        if (row[1] && !p.fin) sim.fx.push({ k: 'fin', pid: p.pid, place: row[1], v: row[0] - p.score });
        p.score = row[0]; p.fin = row[1]; p.connected = !!row[2]; p.best = row[3];
        // Mi tablero: si acabo de mover, mando yo un momento (para que no parpadee)
        if (p.pid === selfPid && sim.t - p.localT < LOCAL_HOLD && !p.fin) return;
        p.board = row.slice(4);
      });
    },
    botAction(pid, rng) {
      const p = P[pid];
      if (sim.ph !== PH.PLAY || p.fin || !p.connected) return null;
      p.speed ??= rng.range(0.65, 1.9); // segundos por movimiento
      if (!p.botT) p.botT = sim.phT + rng.range(0.8, 1.8); // primero se lo mira
      if (sim.phT < p.botT) return null;
      p.botT = sim.phT + p.speed * rng.range(0.7, 1.4);
      const total = sim.round.n * sim.round.n;
      let sw = nextGoodSwap(p.board);
      if (!sw) return null;
      if (rng.chance(0.15)) sw = [rng.int(0, total - 1), rng.int(0, total - 1)]; // se equivoca
      if (sw[0] === sw[1]) return null;
      return { k: 'swap', ri: sim.ri, a: sw[0], b: sw[1] };
    },
    botInput() { return null; },
    dropPlayer(pid) { if (P[pid]) P[pid].connected = false; },
    hud(pid) {
      const p = P[pid], r = sim.round;
      let s = `Ronda ${sim.ri + 1}/${plan.length} · ${r.n}×${r.n}`;
      if (p) {
        s += ` · ${p.score} ${p.score === 1 ? 'punto' : 'puntos'}`;
        if (sim.ph === PH.PLAY && !p.fin) s += ` · ${correctCount(p.board)}/${r.n * r.n} bien`;
        if (p.fin) s += ` · ✔ ${p.fin}.º`;
      }
      return s;
    },
  };
  function go(ph) {
    sim.ph = ph;
    sim.phT = 0;
    sim.fx.push({ k: 'phase', ph });
  }
  function endRound() {
    // Desempate: las piezas bien puestas de quien no terminó (y un extra por terminar)
    for (const p of list) p.best += p.fin ? 100 + Math.round(10 * (sim.round.time - p.finT)) : correctCount(p.board);
    go(PH.END);
  }
  return sim;
}

export default {
  id: 'puzle',
  name: 'Puzle exprés',
  icon: '🧩',
  kind: 'Rapidez',
  desc: 'Todos tenéis la misma imagen desordenada: ponla bien intercambiando piezas (clic en una y clic en otra, o arrastra). Primero un 3×3 y luego un 4×4. Terminar antes da más puntos: 5/3/2/1.',
  controls: { move: true, mouse: true, a: 'Coger / soltar', tap: 'Joystick para elegir pieza, A para cogerla y otra vez A para cambiarla', keys: '[CLIC] en una pieza y [CLIC] en otra para cambiarlas (o arrastra). Con teclado: WASD/flechas y [A]' },
  duration: PZ_DURATION,
  showTimer: false,
  resultLabel: (e) => (e.score < 0 ? 'Se fue' : `${e.score} ${e.score === 1 ? 'punto' : 'puntos'}`),
  createSim,
  loadView: () => import('./puzle.view.js'),
};

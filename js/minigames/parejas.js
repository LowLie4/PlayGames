// PAREJAS — memoria por turnos sobre un tablero de cartas boca abajo. En tu turno levantas dos:
// si son pareja te la llevas y vuelves a jugar; si no, se ven un momento (¡todos las memorizan!)
// y le toca al siguiente. Cada jugada tiene un tiempo máximo. La pareja de estrellas doradas vale 3.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { syncTime, r3 } from './common.js';

export const PA_DURATION = 170; // tope; normalmente acaba antes, al llevarse la última pareja
export const BOARDS = [[4, 4], [5, 4], [6, 4]]; // columnas, filas
export const GOLD = 12; // símbolo de la pareja dorada
export const NSYM = 12;
export const SHOW_MATCH = 0.6; // segundos que se ven las dos antes de llevártelas
export const SHOW_MISS = 1.4; // segundos que se ven si fallas (antes de pasar el turno)
export const TURN_TIME = 10; // segundos por jugada (levantar las dos cartas)
export const NEXT_BOARD = 1.4; // pausa tras la última pareja antes de terminar
export const CARD = { DOWN: 0, UP: 1, TAKEN: 2 };

/** Tablero según el número de jugadores: más gente, más cartas. */
export const boardFor = (n) => (n <= 3 ? 1 : 2);

/** Tablero bi: {cols, rows, syms[]} (siempre igual para la misma semilla). */
export function parejasBoard(seed, bi) {
  const rng = makeRng(mixSeed(seed, 'parejas', bi));
  const [cols, rows] = BOARDS[Math.min(bi, BOARDS.length - 1)];
  const pairs = (cols * rows) / 2;
  const syms = rng.shuffle([...Array(NSYM).keys()]).slice(0, pairs - 1);
  syms.push(GOLD);
  return { cols, rows, syms: rng.shuffle([...syms, ...syms]) };
}
export const pairPoints = (sym) => (sym === GOLD ? 3 : 1);

/** Orden de turnos (índices de jugador), igual para todos con la misma semilla. */
export function turnOrder(seed, n) {
  return makeRng(mixSeed(seed, 'parejas-turnos')).shuffle([...Array(n).keys()]);
}

export function createSim(seed, pids) {
  const P = {};
  pids.forEach((pid, i) => { P[pid] = { pid, i, score: 0, pairs: 0, misses: 0, sel: [], cd: 0, res: 0, active: true, mem: null }; });
  const list = pids.map((p) => P[p]);
  const order = turnOrder(seed, pids.length);
  const bi = boardFor(pids.length);
  const board = parejasBoard(seed, bi);
  const cards = board.syms.map((sym) => ({ sym, st: CARD.DOWN, by: -1 }));
  const sim = {
    t: 0, done: false, pids, P, fx: [], remote: false, bi, clearAt: 0, order,
    turn: order[0], // índice (p.i) del jugador al que le toca; -1 = esperando al anfitrión
    turnEnd: TURN_TIME,
    get board() { return board; },
    get cards() { return cards; },
    /** pid del jugador en turno (o undefined). */
    get turnPid() { return pids[sim.turn]; },
    step(dt) {
      if (sim.done) return;
      sim.t += dt;
      const cur = list[sim.turn];
      if (cur && cur.sel.length === 2 && sim.t >= cur.res) resolve(cur);
      for (const p of list) p.cd = Math.max(0, p.cd - dt);
      if (!sim.clearAt && cards.every((c) => c.st === CARD.TAKEN)) {
        sim.clearAt = r3(sim.t + NEXT_BOARD);
        sim.fx.push({ k: 'clear' });
      }
      if (!sim.remote) {
        if (sim.clearAt) { if (sim.t >= sim.clearAt) sim.done = true; }
        else if (!cur || !cur.active) nextTurn();
        else if (cur.sel.length < 2 && sim.t >= sim.turnEnd) {
          // Se acabó el tiempo de la jugada: se tapa lo levantado y pasa el turno
          for (const i of cur.sel) if (cards[i].st === CARD.UP) { cards[i].st = CARD.DOWN; cards[i].by = -1; }
          cur.sel = [];
          cur.misses++;
          sim.fx.push({ k: 'timeout', pid: cur.pid });
          nextTurn();
        }
      }
      if (sim.t >= PA_DURATION) sim.done = true;
    },
    /** data = {k:'flip', b: tablero, c: carta} */
    action(pid, data) {
      const p = P[pid];
      if (!p || !p.active || data?.k !== 'flip' || data.b !== sim.bi || sim.clearAt) return;
      if (sim.turn !== p.i || p.sel.length >= 2 || p.cd > 0) return;
      const c = cards[data.c];
      if (!c || c.st !== CARD.DOWN) return;
      c.st = CARD.UP; c.by = p.i;
      p.sel.push(data.c);
      if (sim.remote) (p.pend ||= []).push({ c: data.c, at: sim.t });
      sim.fx.push({ k: 'flip', pid, c: data.c });
      if (p.sel.length === 2) {
        const [a, b] = p.sel.map((i) => cards[i]);
        p.res = sim.t + (a.sym === b.sym ? SHOW_MATCH : SHOW_MISS);
      }
    },
    results() {
      return rankEntries(list.map((p) => ({ pid: p.pid, score: p.score, tie: -p.misses })));
    },
    snapshot() {
      const flat = [];
      for (const c of cards) flat.push(c.st, c.by);
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.bi, sim.clearAt, sim.turn, r3(sim.turnEnd)],
        list.map((p) => [p.score, p.pairs, p.sel[0] ?? -1, p.sel[1] ?? -1, r3(p.cd), p.misses, p.active ? 1 : 0, r3(Math.max(0, p.res - sim.t))]),
        flat,
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows, flat] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      sim.clearAt = h[3];
      if (h[4] !== sim.turn && h[4] >= 0) sim.fx.push({ k: 'turn', pid: pids[h[4]] });
      sim.turn = h[4];
      sim.turnEnd = h[5];
      const me = P[selfPid];
      // Las cartas que acabamos de levantar nosotros se respetan hasta que el anfitrión se entere
      if (me?.pend) me.pend = me.pend.filter((x) => sim.t - x.at < 0.6);
      const pending = new Set((me?.pend || []).map((x) => x.c));
      cards.forEach((c, i) => {
        const st = flat[i * 2], by = flat[i * 2 + 1];
        if (pending.has(i) && st === CARD.DOWN) return;
        if (st === CARD.TAKEN && c.st !== CARD.TAKEN) sim.fx.push({ k: 'take', c: i, pid: pids[by] });
        else if (st === CARD.UP && c.st === CARD.DOWN && pids[by] !== selfPid) sim.fx.push({ k: 'flip', pid: pids[by], c: i });
        else if (st === CARD.DOWN && c.st === CARD.UP && !pending.has(i)) sim.fx.push({ k: 'down', c: i });
        c.st = st; c.by = by;
      });
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        if (row[1] > p.pairs) sim.fx.push({ k: 'match', pid: p.pid, pts: row[0] - p.score });
        if (row[5] > p.misses) sim.fx.push({ k: 'miss', pid: p.pid });
        p.score = row[0]; p.pairs = row[1]; p.misses = row[5]; p.active = !!row[6];
        const sel = [row[2], row[3]].filter((x) => x >= 0);
        if (p === me) for (const x of pending) if (!sel.includes(x) && sel.length < 2) sel.push(x);
        p.sel = sel;
        p.cd = p === me && sim.turn === p.i ? Math.max(p.cd, row[4]) : row[4];
        if (p.sel.length === 2) p.res = sim.t + row[7];
      });
    },
    botAction(pid, rng) {
      const p = P[pid];
      p.skill ??= rng.range(0.45, 0.9);
      p.wait ??= rng.range(0.7, 1.3);
      p.vis ??= new Set();
      p.mem ??= new Map();
      // Memorizar (o no) cada carta en el momento en que se destapa
      cards.forEach((c, i) => {
        if (c.st === CARD.UP) {
          if (!p.vis.has(i)) { p.vis.add(i); if (c.by === p.i || rng.chance(0.25 + p.skill * 0.65)) p.mem.set(i, c.sym); }
        } else p.vis.delete(i);
        if (c.st === CARD.TAKEN) p.mem.delete(i);
      });
      // Y de vez en cuando se olvida de algo
      if (p.mem.size && rng.chance((1 - p.skill) * 0.004)) p.mem.delete(rng.pick([...p.mem.keys()]));
      if (sim.turn !== p.i || p.sel.length >= 2 || sim.clearAt) { p.wait = rng.range(0.7, 1.4); return null; }
      p.wait -= 1 / 60;
      if (p.wait > 0) return null;
      p.wait = rng.range(0.6, 1.3) / (0.6 + p.skill * 0.5);
      const down = cards.map((c, i) => (c.st === CARD.DOWN ? i : -1)).filter((i) => i >= 0);
      if (!down.length) return null;
      let pick = -1;
      if (p.sel.length === 1) {
        const sym = cards[p.sel[0]].sym;
        for (const [i, s] of p.mem) if (s === sym && i !== p.sel[0] && cards[i].st === CARD.DOWN) pick = i;
      } else {
        // ¿Conozco una pareja entera?
        const seen = new Map();
        for (const [i, s] of p.mem) {
          if (cards[i].st !== CARD.DOWN) continue;
          if (seen.has(s)) { pick = seen.get(s); break; }
          seen.set(s, i);
        }
      }
      if (pick < 0) {
        const unknown = down.filter((i) => !p.mem.has(i) && !p.sel.includes(i));
        pick = rng.pick(unknown.length ? unknown : down);
      }
      return { k: 'flip', b: sim.bi, c: pick };
    },
    botInput() { return null; },
    dropPlayer(pid) {
      const p = P[pid];
      if (!p) return;
      p.active = false;
      for (const i of p.sel) if (cards[i].st === CARD.UP) { cards[i].st = CARD.DOWN; cards[i].by = -1; }
      p.sel = [];
    },
    hud(pid) {
      const p = P[pid];
      const left = cards.filter((c) => c.st !== CARD.TAKEN).length / 2;
      return `Quedan ${left} parejas` + (p ? ` · ${p.score} puntos` : '');
    },
  };
  function nextTurn() {
    const at = order.indexOf(sim.turn);
    for (let k = 1; k <= order.length; k++) {
      const i = order[(at + k) % order.length];
      if (list[i].active) {
        sim.turn = i;
        sim.turnEnd = r3(sim.t + TURN_TIME);
        sim.fx.push({ k: 'turn', pid: pids[i] });
        return;
      }
    }
    sim.done = true; // no queda nadie
  }
  function resolve(p) {
    const [ia, ib] = p.sel;
    const a = cards[ia], b = cards[ib];
    p.sel = [];
    if (a.st !== CARD.UP || b.st !== CARD.UP) return;
    if (a.sym === b.sym) {
      a.st = b.st = CARD.TAKEN;
      const pts = pairPoints(a.sym);
      p.score += pts; p.pairs++;
      sim.fx.push({ k: 'match', pid: p.pid, pts, c: [ia, ib] });
      if (!sim.remote) sim.turnEnd = r3(sim.t + TURN_TIME); // acierto: vuelve a jugar
    } else {
      a.st = b.st = CARD.DOWN; a.by = b.by = -1;
      p.misses++;
      sim.fx.push({ k: 'miss', pid: p.pid, c: [ia, ib] });
      if (sim.remote) p.cd = 1; // el invitado espera a que el anfitrión pase el turno
      else nextTurn();
    }
  }
  return sim;
}

export default {
  id: 'parejas',
  name: 'Parejas',
  icon: '🃏',
  kind: 'Memoria',
  desc: 'Por turnos: en tu turno levanta dos cartas. Si son pareja te la llevas y vuelves a jugar; si no, se tapan y le toca al siguiente. ¡Fíjate en lo que levantan los demás! Tienes 10 s por jugada y las estrellas doradas valen 3.',
  controls: { move: false, a: 'Levantar', tap: 'Toca una carta', keys: 'Flechas/WASD para mover el cursor, ESPACIO para levantar (o haz clic)' },
  duration: PA_DURATION,
  resultLabel: (e) => `${e.score} ${e.score === 1 ? 'punto' : 'puntos'}`,
  createSim,
  loadView: () => import('./parejas.view.js'),
};

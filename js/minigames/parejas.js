// PAREJAS — un tablero de cartas boca abajo para todos. Cada uno levanta dos a la vez (con su
// cursor): si son pareja se la lleva; si no, se vuelven a tapar y espera un momento. Lo que
// levantan los demás también lo ves… ¡memoriza! La pareja de estrellas doradas vale 3.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { syncTime, r3 } from './common.js';

export const PA_DURATION = 75;
export const BOARDS = [[4, 4], [5, 4], [6, 4]]; // columnas, filas
export const GOLD = 12; // símbolo de la pareja dorada
export const NSYM = 12;
export const SHOW_MATCH = 0.45; // segundos que se ven las dos antes de llevártelas
export const SHOW_MISS = 1.0; // segundos que se ven si fallas (y no puedes levantar otra)
export const NEXT_BOARD = 1.4;
export const HOLD_MAX = 4; // una carta sola no se puede retener más de esto
export const CARD = { DOWN: 0, UP: 1, TAKEN: 2 };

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

export function createSim(seed, pids) {
  const P = {};
  pids.forEach((pid, i) => { P[pid] = { pid, i, score: 0, pairs: 0, misses: 0, sel: [], cd: 0, res: 0, active: true, mem: null }; });
  const list = pids.map((p) => P[p]);
  let board = parejasBoard(seed, 0);
  let cards = board.syms.map((sym) => ({ sym, st: CARD.DOWN, by: -1 }));
  const sim = {
    t: 0, done: false, pids, P, fx: [], remote: false, bi: 0, clearAt: 0,
    get board() { return board; },
    get cards() { return cards; },
    step(dt) {
      if (sim.done) return;
      sim.t += dt;
      const anyDown = cards.some((c) => c.st === CARD.DOWN);
      for (const p of list) {
        p.cd = Math.max(0, p.cd - dt);
        if (p.sel.length === 2 && sim.t >= p.res) resolve(p);
        // Nadie puede acaparar una carta: si la tienes sola demasiado (o ya no quedan más), se tapa
        if (!sim.remote && p.sel.length === 1 && (sim.t - p.selAt > HOLD_MAX || (!anyDown && sim.t - p.selAt > 0.8))) {
          const c = cards[p.sel[0]];
          if (c.st === CARD.UP) { c.st = CARD.DOWN; c.by = -1; }
          p.sel = [];
          sim.fx.push({ k: 'release', pid: p.pid });
        }
      }
      if (!sim.clearAt && cards.every((c) => c.st === CARD.TAKEN)) {
        sim.clearAt = r3(sim.t + NEXT_BOARD);
        sim.fx.push({ k: 'clear' });
      }
      if (!sim.remote && sim.clearAt && sim.t >= sim.clearAt) {
        if (sim.bi + 1 >= BOARDS.length) { sim.done = true; return; }
        newBoard(sim.bi + 1);
      }
      if (sim.t >= PA_DURATION) sim.done = true;
    },
    /** data = {k:'flip', b: tablero, c: carta} */
    action(pid, data) {
      const p = P[pid];
      if (!p || !p.active || data?.k !== 'flip' || data.b !== sim.bi || sim.clearAt) return;
      const c = cards[data.c];
      if (!c || c.st !== CARD.DOWN || p.sel.length >= 2 || p.cd > 0) return;
      c.st = CARD.UP; c.by = p.i;
      p.sel.push(data.c);
      if (p.sel.length === 1) p.selAt = sim.t;
      if (sim.remote) (p.pend ||= []).push({ c: data.c, at: sim.t });
      sim.fx.push({ k: 'flip', pid, c: data.c });
      if (p.sel.length === 2) {
        const [a, b] = p.sel.map((i) => cards[i]);
        p.res = sim.t + (a.sym === b.sym ? SHOW_MATCH : SHOW_MISS);
        if (a.sym !== b.sym) p.cd = SHOW_MISS;
      }
    },
    results() {
      return rankEntries(list.map((p) => ({ pid: p.pid, score: p.score, tie: -p.misses })));
    },
    snapshot() {
      const flat = [];
      for (const c of cards) flat.push(c.st, c.by);
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.bi, sim.clearAt],
        list.map((p) => [p.score, p.pairs, p.sel[0] ?? -1, p.sel[1] ?? -1, r3(p.cd), p.misses, p.active ? 1 : 0, r3(Math.max(0, p.res - sim.t))]),
        flat,
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows, flat] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      if (h[2] !== sim.bi) newBoard(h[2]);
      sim.clearAt = h[3];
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
        if (sel.length === 1 && p.sel.length !== 1) p.selAt = sim.t;
        p.sel = sel;
        p.cd = row[4];
        if (p.sel.length === 2) p.res = sim.t + row[7];
      });
    },
    botAction(pid, rng) {
      const p = P[pid];
      p.skill ??= rng.range(0.45, 0.9);
      p.wait ??= rng.range(0.5, 1.2);
      if (!p.mem || p.memB !== sim.bi) { p.mem = new Map(); p.memB = sim.bi; }
      // Recordar lo que está a la vista
      cards.forEach((c, i) => { if (c.st === CARD.UP && !p.mem.has(i) && rng.chance(p.skill * 0.08)) p.mem.set(i, c.sym); });
      for (const i of p.mem.keys()) if (cards[i].st === CARD.TAKEN) p.mem.delete(i);
      if (p.sel.length >= 2 || p.cd > 0 || sim.clearAt) return null;
      p.wait -= 1 / 60;
      if (p.wait > 0) return null;
      p.wait = rng.range(0.45, 1.1) / (0.6 + p.skill * 0.5);
      const down = cards.map((c, i) => (c.st === CARD.DOWN ? i : -1)).filter((i) => i >= 0);
      if (!down.length) return null;
      let pick = -1;
      if (p.sel.length === 1) {
        const sym = cards[p.sel[0]].sym;
        p.mem.set(p.sel[0], sym);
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
        const unknown = down.filter((i) => !p.mem.has(i));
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
      return `Tablero ${sim.bi + 1}/${BOARDS.length} · quedan ${left} parejas` + (p ? ` · ${p.score} puntos` : '');
    },
  };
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
    } else {
      a.st = b.st = CARD.DOWN; a.by = b.by = -1;
      p.misses++;
      sim.fx.push({ k: 'miss', pid: p.pid, c: [ia, ib] });
    }
  }
  function newBoard(bi) {
    sim.bi = bi;
    board = parejasBoard(seed, bi);
    cards = board.syms.map((sym) => ({ sym, st: CARD.DOWN, by: -1 }));
    sim.clearAt = 0;
    for (const p of list) { p.sel = []; p.cd = 0; p.pend = []; }
    sim.fx.push({ k: 'board', bi });
  }
  return sim;
}

export default {
  id: 'parejas',
  name: 'Parejas',
  icon: '🃏',
  kind: 'Memoria',
  desc: 'Todos juegan a la vez sobre el mismo tablero: levanta dos cartas; si son pareja te la llevas. Fíjate también en lo que levantan los demás. Las estrellas doradas valen 3.',
  controls: { move: false, a: 'Levantar', tap: 'Toca una carta', keys: 'Flechas/WASD para mover el cursor, ESPACIO para levantar (o haz clic)' },
  duration: PA_DURATION,
  resultLabel: (e) => `${e.score} ${e.score === 1 ? 'punto' : 'puntos'}`,
  createSim,
  loadView: () => import('./parejas.view.js'),
};

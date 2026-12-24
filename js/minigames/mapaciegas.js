// MAPA A CIEGAS — un suelo de baldosas sobre el abismo: solo unas forman el camino seguro.
// Primero brillan unos segundos; luego se apagan y hay que cruzar de memoria saltando de baldosa en
// baldosa. Pisar una trampa te tira abajo y vuelves a la salida, y la trampa queda marcada en rojo
// para todos. Tres rondas, cada vez con un mapa más grande. Llegar antes da más puntos.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { syncTime, r3 } from './common.js';

export const MC_ROUNDS = 3;
export const SIZES = [{ c: 5, l: 7 }, { c: 6, l: 9 }, { c: 7, l: 11 }];
export const SHOW_T = [3.5, 3, 2.6]; // segundos que brilla el camino en cada ronda
export const ROUND_T = 25; // tiempo para cruzar
export const PAUSE_T = 2.2; // pausa entre rondas (se ve el camino)
export const PH = { SHOW: 0, DARK: 1, PAUSE: 2 };
export const POINTS = [5, 3, 2, 1]; // por orden de llegada (el resto que llega, 1)
export const HOP_CD = 0.18, HOLD_REPEAT = 0.32, FALL_T = 1.2;
export const START_ROW = -1; // plataforma de salida (fila -1); la meta es la fila l
export const MC_DURATION = Math.ceil(SHOW_T.reduce((a, b) => a + b, 0) + MC_ROUNDS * (ROUND_T + PAUSE_T)) + 2;

/** Camino seguro de un mapa: lista de casillas [col, row] conexas (vecinos en 4 direcciones). */
function makePath(rng, c, l) {
  for (;;) {
    let col = rng.int(0, c - 1);
    const path = [[col, 0]];
    let turns = 0;
    for (let row = 0; row < l; row++) {
      // Tramo lateral en esta fila (casi siempre en las filas centrales)
      if (rng.chance(row === 0 || row === l - 1 ? 0.35 : 0.7)) {
        // Desplazamiento lateral de 1 a 3 casillas, sin salirse
        const dist = rng.int(1, Math.min(3, c - 1));
        let t = col + (rng.chance(0.5) ? dist : -dist);
        if (t < 0 || t >= c) t = col + (t < 0 ? dist : -dist);
        t = Math.max(0, Math.min(c - 1, t));
        if (t !== col) {
          const s = Math.sign(t - col);
          while (col !== t) { col += s; path.push([col, row]); }
          turns++;
        }
      }
      if (row < l - 1) path.push([col, row + 1]);
    }
    // Con giros, y que la mitad larga del suelo sean trampas
    if (turns >= Math.max(2, Math.floor(l / 3)) && path.length <= c * l * 0.55) return path;
  }
}

/** Plan de las tres rondas: [{c, l, path, safe:Set(idx), start}] (idx = row * c + col). */
export function mapaPlan(seed) {
  const rng = makeRng(mixSeed(seed, 'mapaciegas'));
  return SIZES.map(({ c, l }) => {
    const path = makePath(rng, c, l);
    return { c, l, path, safe: new Set(path.map(([x, y]) => y * c + x)), start: Math.floor(c / 2) };
  });
}

/** ¿Es segura la casilla (col, row) del mapa? La salida y la meta siempre lo son. */
export function isSafe(round, col, row) {
  if (col < 0 || col >= round.c) return false;
  if (row <= START_ROW || row >= round.l) return true;
  return round.safe.has(row * round.c + col);
}

export function createSim(seed, pids) {
  const plan = mapaPlan(seed);
  const P = {};
  for (const pid of pids) P[pid] = { pid, col: 0, row: START_ROW, fallT: 0, arrived: false, order: -1, score: 0, connected: true, maxRow: START_ROW, progress: 0, cd: 0, lastDir: 0, holdT: 0, hops: 0 };
  const list = pids.map((p) => P[p]);
  let revealed = new Set(); // trampas pisadas en esta ronda (marcadas para todos)
  let arrivals = 0;

  const sim = {
    t: 0, done: false, pids, P, plan, fx: [], remote: false, ri: 0, ph: PH.SHOW, phT: 0,
    get round() { return plan[sim.ri]; },
    get revealed() { return revealed; },
    step(dt, inputs) {
      if (sim.done) return;
      sim.t += dt;
      sim.phT += dt;
      const R = plan[sim.ri];
      if (sim.remote) return;
      if (sim.ph === PH.SHOW) {
        if (sim.phT >= SHOW_T[sim.ri]) go(PH.DARK);
        return;
      }
      if (sim.ph === PH.PAUSE) {
        if (sim.phT >= PAUSE_T) {
          if (sim.ri + 1 >= MC_ROUNDS) { sim.done = true; return; }
          sim.ri++;
          resetRound();
          go(PH.SHOW);
        }
        return;
      }
      // DARK: se juega
      for (const p of list) {
        if (!p.connected || p.arrived) continue;
        p.cd = Math.max(0, p.cd - dt);
        if (p.fallT > 0) {
          p.fallT -= dt;
          if (p.fallT <= 0) { p.fallT = 0; p.col = R.start; p.row = START_ROW; sim.fx.push({ k: 'respawn', pid: p.pid }); }
          continue;
        }
        const inp = inputs[p.pid] || {};
        const mx = inp.mx || 0, my = inp.my || 0;
        // Dirección dominante: 1 adelante, 2 atrás, 3 izquierda, 4 derecha
        let dir = 0;
        if (Math.max(Math.abs(mx), Math.abs(my)) > 0.5) dir = Math.abs(my) >= Math.abs(mx) ? (my < 0 ? 1 : 2) : mx < 0 ? 3 : 4;
        if (!dir) { p.lastDir = 0; p.holdT = 0; continue; }
        let hop = false;
        if (dir !== p.lastDir) { hop = true; p.holdT = 0; } else if ((p.holdT += dt) >= HOLD_REPEAT) { hop = true; p.holdT = HOLD_REPEAT - 0.14; }
        if (hop && p.cd > 0) { if (dir !== p.lastDir) p.lastDir = 0; continue; } // se reintentará en el siguiente tick
        p.lastDir = dir;
        if (hop) move(p, dir, R);
      }
      const live = list.filter((p) => p.connected);
      if (sim.phT >= ROUND_T || live.every((p) => p.arrived)) endRound();
    },
    action() {},
    results() {
      return rankEntries(list.map((p) => ({ pid: p.pid, score: p.connected ? p.score : -1, tie: p.progress })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.ri, sim.ph, r3(sim.phT)],
        list.map((p) => [p.col, p.row, p.fallT > 0 ? 1 : 0, p.arrived ? 1 : 0, p.order, p.score, p.connected ? 1 : 0, p.maxRow]),
        [...revealed],
      ];
    },
    applySnapshot(s) {
      const [h, rows, traps] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      if (h[2] !== sim.ri || h[3] !== sim.ph) {
        if (h[2] !== sim.ri) revealed = new Set();
        sim.ri = h[2]; sim.ph = h[3];
        sim.fx.push({ k: 'phase', ph: sim.ph });
      }
      sim.phT = h[4];
      for (const idx of traps || []) if (!revealed.has(idx)) { revealed.add(idx); sim.fx.push({ k: 'trap', idx }); }
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        const fell = !!row[2] && !(p.fallT > 0);
        if (fell) sim.fx.push({ k: 'fall', pid: p.pid });
        if (row[3] && !p.arrived) sim.fx.push({ k: 'goal', pid: p.pid, pts: POINTS[row[4]] ?? 1, order: row[4] });
        if ((row[0] !== p.col || row[1] !== p.row) && !row[2]) sim.fx.push({ k: 'hop', pid: p.pid });
        p.col = row[0]; p.row = row[1]; p.fallT = row[2] ? FALL_T : 0; p.arrived = !!row[3]; p.order = row[4];
        p.score = row[5]; p.connected = !!row[6]; p.maxRow = row[7];
      });
    },
    botInput(pid, rng) {
      const p = P[pid];
      if (sim.ph !== PH.DARK || p.arrived || p.fallT > 0) return {};
      p.skill ??= rng.range(0.8, 0.96);
      p.think = (p.think ?? 0) - 1 / 60;
      if (p.think > 0 || p.cd > 0) return {};
      p.think = rng.range(0.22, 0.5);
      const R = plan[sim.ri];
      const dir = botDir(p, R, rng);
      return dir ? [{}, { my: -1 }, { my: 1 }, { mx: -1 }, { mx: 1 }][dir] : {};
    },
    dropPlayer(pid) { if (P[pid]) P[pid].connected = false; },
    hud(pid) {
      const p = P[pid];
      const head = `Ronda ${sim.ri + 1}/${MC_ROUNDS}`;
      if (!p) return head;
      let st = '';
      if (sim.ph === PH.SHOW) st = ' · 👀 ¡Memoriza el camino!';
      else if (sim.ph === PH.PAUSE) st = ' · Fin de la ronda';
      else if (p.arrived) st = ' · 🏁 ¡En la meta!';
      else if (p.fallT > 0) st = ' · 💥 ¡Trampa!';
      return `${head} · ${p.score} puntos${st}`;
    },
  };

  function go(ph) {
    sim.ph = ph;
    sim.phT = 0;
    sim.fx.push({ k: 'phase', ph });
  }

  function resetRound() {
    revealed = new Set();
    arrivals = 0;
    const R = plan[sim.ri];
    for (const p of list) Object.assign(p, { col: R.start, row: START_ROW, fallT: 0, arrived: false, order: -1, maxRow: START_ROW, cd: 0, lastDir: 0, holdT: 0 });
  }

  function move(p, dir, R) {
    let { col, row } = p;
    if (dir === 1) row++;
    else if (dir === 2) row--;
    else if (dir === 3) col--;
    else col++;
    if (col < 0 || col >= R.c || row < START_ROW) return; // borde: no se salta al vacío
    p.col = col; p.row = row; p.cd = HOP_CD; p.hops++;
    sim.fx.push({ k: 'hop', pid: p.pid });
    if (row >= R.l) {
      p.arrived = true;
      p.order = arrivals++;
      const pts = POINTS[p.order] ?? 1;
      p.score += pts;
      p.maxRow = R.l;
      p.progress += R.l + (ROUND_T - sim.phT) / ROUND_T;
      sim.fx.push({ k: 'goal', pid: p.pid, pts, order: p.order });
      return;
    }
    if (!isSafe(R, col, row)) {
      p.fallT = FALL_T;
      const idx = row * R.c + col;
      if (!revealed.has(idx)) { revealed.add(idx); sim.fx.push({ k: 'trap', idx }); }
      sim.fx.push({ k: 'fall', pid: p.pid });
      return;
    }
    p.maxRow = Math.max(p.maxRow, row);
  }

  function endRound() {
    const R = plan[sim.ri];
    for (const p of list) {
      if (p.arrived || !p.connected) continue;
      // Sin llegar: 1 punto si pasaste de la mitad
      if (p.maxRow >= Math.floor(R.l / 2)) { p.score += 1; }
      p.progress += Math.max(0, p.maxRow + 1) / (R.l + 1);
    }
    go(PH.PAUSE);
  }

  /** Bot: sigue el camino que recuerda; a veces se equivoca (menos si la trampa ya está marcada). */
  function botDir(p, R, rng) {
    const target = (() => {
      if (p.row === START_ROW) {
        const [c0] = R.path[0];
        return p.col === c0 ? [c0, 0] : [p.col + Math.sign(c0 - p.col), START_ROW];
      }
      const i = R.path.findIndex(([x, y]) => x === p.col && y === p.row);
      if (i < 0) return [p.col, p.row + 1];
      return i + 1 < R.path.length ? R.path[i + 1] : [p.col, R.l];
    })();
    let [tc, tr] = target;
    if (tr >= 0 && tr < R.l && rng.chance(1 - p.skill)) {
      // Se equivoca: una vecina al azar que no esté marcada como trampa
      const opts = [[p.col, p.row + 1], [p.col - 1, p.row], [p.col + 1, p.row]].filter(([x, y]) => x >= 0 && x < R.c && !revealed.has(y * R.c + x) && !(x === tc && y === tr));
      if (opts.length) [tc, tr] = rng.pick(opts);
    }
    if (tr > p.row) return 1;
    if (tr < p.row) return 2;
    if (tc < p.col) return 3;
    if (tc > p.col) return 4;
    return 0;
  }

  resetRound();
  return sim;
}

export default {
  id: 'mapaciegas',
  name: 'Mapa a ciegas',
  icon: '🗺️',
  kind: 'Memoria',
  desc: 'Memoriza el camino seguro mientras brilla. Luego se apaga: crúzalo de memoria saltando de baldosa en baldosa. Si pisas una trampa, caes y vuelves a empezar (y la trampa queda marcada para todos). Tres rondas, cada vez más grandes.',
  controls: { move: true, a: '', tap: 'Joystick para saltar de baldosa', keys: 'WASD/flechas para saltar de baldosa en baldosa' },
  duration: MC_DURATION,
  showTimer: false,
  resultLabel: (e) => (e.score < 0 ? 'Se fue' : `${e.score} ${e.score === 1 ? 'punto' : 'puntos'}`),
  createSim,
  loadView: () => import('./mapaciegas.view.js'),
};

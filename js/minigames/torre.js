// TORRE DE CAJAS — por turnos, todos apilan cajas en la MISMA torre. Una grúa pasea tu caja de lado a
// lado: pulsa [A] para soltarla. Si la torre queda descompensada (el peso de lo de arriba cae fuera de la
// caja que lo sostiene), se derrumba desde ese punto. +1 por caja, +2 extra si cae clavada encima;
// tirar solo tu caja resta 1 y derribar más cajas resta 3. La grúa va más rápida cuanto más alta es la torre.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, syncTime, r3 } from './common.js';

export const PH = { AIM: 0, FALL: 1 };
export const TURN_TIME = 5.5; // si se agota, la caja cae donde esté
export const FALL = 0.9, CRASH = 1.5; // duración de la caída (y del derrumbe, si lo hay)
export const LAG = 0.35;
export const BASE_W = 3.2, BOX_H = 0.7, AMP = 2.8;
export const PERFECT = 0.1;
export const PTS = { BOX: 1, PERFECT: 2, MISS: -1, CRASH: -3 };

export const turnsPer = (n) => (n <= 2 ? 6 : n <= 4 ? 4 : 3);

/** Plan: orden de turnos (índices de jugador), y por turno el ancho de la caja y la fase de la grúa. */
export function torrePlan(seed, n) {
  const rng = makeRng(mixSeed(seed, 'torre'));
  const order = rng.shuffle([...Array(n).keys()]);
  const turns = [];
  for (let r = 0; r < turnsPer(n); r++) for (const i of order) turns.push({ i, w: r3(rng.range(1.3, 2.1)), off: r3(rng.range(0, 2)) });
  return turns;
}

/** Velocidad de la grúa (anchos de vaivén por segundo) según la altura de la torre. */
export const craneSpeed = (h) => 0.42 + Math.min(0.6, h * 0.045);

/** Posición x de la grúa u segundos después de empezar el turno. */
export function craneAt(turn, h, u) {
  const w = (((u * craneSpeed(h) + turn.off) % 2) + 2) % 2;
  return -AMP + (w < 1 ? w : 2 - w) * 2 * AMP;
}

/**
 * Índice del nivel más bajo que se cae (o -1 si la torre aguanta). blocks = [{x, w}] de abajo arriba.
 * Para cada nivel i, el centro de masas de i..arriba (peso ∝ ancho) debe quedar sobre lo que lo sostiene.
 */
export function collapseFrom(blocks) {
  for (let i = 0; i < blocks.length; i++) {
    let m = 0, mx = 0;
    for (let j = i; j < blocks.length; j++) { m += blocks[j].w; mx += blocks[j].w * blocks[j].x; }
    const com = mx / m;
    const sup = i === 0 ? { x: 0, w: BASE_W } : blocks[i - 1];
    if (Math.abs(com - sup.x) > sup.w / 2) return i;
  }
  return -1;
}

export function createSim(seed, pids) {
  const P = {};
  pids.forEach((pid, i) => { P[pid] = { pid, i, active: true, score: 0, placed: 0, perfect: 0, crashes: 0 }; });
  const plan = torrePlan(seed, pids.length);
  const sim = {
    t: 0, done: false, pids, P, plan, ti: 0, ph: PH.AIM, phT: 0, fx: [], remote: false,
    tower: [], // [{x, w, pid}]
    last: null, // última caída: {x, w, pid, from (nivel desde el que se cayó, -1 si aguanta), pts, fallen: [{x,w,pid}]}
    get turn() { return plan[sim.ti]; },
    get turnPid() { return pids[sim.turn?.i ?? 0]; },
    crane(u = sim.phT) { return craneAt(sim.turn, sim.tower.length, Math.min(u, TURN_TIME)); },
    fallTime() { return sim.last && sim.last.from >= 0 ? FALL + CRASH : FALL; },
    step(dt) {
      if (sim.done) return;
      sim.t += dt;
      sim.phT += dt;
      if (sim.remote) return;
      if (sim.ph === PH.AIM) {
        if (!P[sim.turnPid].active) nextTurn();
        else if (sim.phT >= TURN_TIME) drop(TURN_TIME);
      } else if (sim.ph === PH.FALL && sim.phT >= sim.fallTime()) nextTurn();
    },
    /** data = {k:'drop', ti, u: segundos de turno al pulsar} */
    action(pid, data) {
      if (data?.k !== 'drop' || data.ti !== sim.ti || sim.ph !== PH.AIM || pid !== sim.turnPid || !P[pid]?.active) return;
      const u = Number.isFinite(+data.u) ? clamp(+data.u, Math.max(0, sim.phT - LAG), sim.phT) : sim.phT;
      drop(u);
    },
    results() {
      return rankEntries(pids.map((pid) => ({ pid, score: P[pid].score, tie: P[pid].perfect * 10 - P[pid].crashes })));
    },
    snapshot() {
      const l = sim.last;
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.ti, sim.ph, r3(sim.phT), l ? l.x : 0, l ? l.w : 0, l ? l.pid : -1, l ? l.from : -1, l ? l.pts : 0],
        pids.map((pid) => { const p = P[pid]; return [p.score, p.active ? 1 : 0, p.placed, p.perfect, p.crashes]; }),
        [sim.tower.flatMap((b) => [b.x, b.w, b.pid]), l ? l.fallen.flatMap((b) => [b.x, b.w, b.pid]) : []],
      ];
    },
    applySnapshot(s) {
      const [h, rows, extra] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      const triples = (a) => { const out = []; for (let i = 0; i + 2 < a.length; i += 3) out.push({ x: a[i], w: a[i + 1], pid: a[i + 2] }); return out; };
      const changed = h[2] !== sim.ti || h[3] !== sim.ph;
      sim.tower = triples(extra[0]);
      if (changed) {
        sim.ti = h[2]; sim.ph = h[3]; sim.phT = h[4];
        sim.last = h[7] >= 0 ? { x: h[5], w: h[6], pid: h[7], from: h[8], pts: h[9], fallen: triples(extra[1]) } : null;
        if (sim.ph === PH.FALL && sim.last) sim.fx.push({ k: 'drop', ...sim.last });
        if (sim.ph === PH.AIM) sim.fx.push({ k: 'turn', pid: sim.turnPid });
      } else if (Math.abs(sim.phT - h[4]) > 0.25) sim.phT = h[4];
      rows.forEach((row, i) => {
        const p = P[pids[i]];
        if (!p) return;
        p.score = row[0]; p.active = !!row[1]; p.placed = row[2]; p.perfect = row[3]; p.crashes = row[4];
      });
    },
    botAction(pid, rng) {
      const p = P[pid];
      if (sim.ph !== PH.AIM || pid !== sim.turnPid || !p.active) { p.aim = undefined; return null; }
      if (p.aim === undefined) {
        p.sk ??= rng.range(0.6, 1.4);
        const top = sim.tower[sim.tower.length - 1] ?? { x: 0, w: BASE_W };
        // Apunta encima de la última caja, corrigiendo un poco hacia el centro si la torre va torcida
        let m = 0, mx = 0;
        for (const b of sim.tower) { m += b.w; mx += b.w * b.x; }
        const lean = m ? mx / m : 0;
        const want = top.x - clamp(lean * 0.3, -top.w * 0.3, top.w * 0.3);
        p.aim = clamp(want + (rng.next() + rng.next() - 1) * 0.75 * p.sk * (1 + sim.tower.length * 0.06), -AMP, AMP);
        p.prevX = sim.crane();
        p.wait = rng.range(0.3, 1.2);
      }
      const x = sim.crane(), px = p.prevX;
      p.prevX = x;
      if (sim.phT < p.wait) return null;
      return (px - p.aim) * (x - p.aim) <= 0 && px !== x ? { k: 'drop', ti: sim.ti, u: sim.phT } : null;
    },
    botInput() { return null; },
    dropPlayer(pid) { if (P[pid]) P[pid].active = false; },
    hud(pid) {
      const p = P[pid];
      return `Turno ${sim.ti + 1}/${plan.length} · altura ${sim.tower.length}` + (p ? ` · ${p.score} puntos` : '');
    },
  };
  function drop(u) {
    const turn = sim.turn, pid = sim.turnPid, p = P[pid];
    const x = r3(craneAt(turn, sim.tower.length, u));
    const below = sim.tower[sim.tower.length - 1] ?? { x: 0, w: BASE_W };
    const blocks = [...sim.tower, { x, w: turn.w, pid }];
    const from = collapseFrom(blocks);
    let pts;
    if (from < 0) {
      const perfect = Math.abs(x - below.x) <= PERFECT;
      pts = PTS.BOX + (perfect ? PTS.PERFECT : 0);
      p.placed++;
      if (perfect) p.perfect++;
    } else {
      pts = from === blocks.length - 1 ? PTS.MISS : PTS.CRASH;
      p.crashes++;
    }
    p.score += pts;
    sim.last = { x, w: turn.w, pid, from, pts, fallen: from < 0 ? [] : blocks.slice(from) };
    sim.tower = from < 0 ? blocks : blocks.slice(0, from);
    sim.ph = PH.FALL;
    sim.phT = 0;
    sim.fx.push({ k: 'drop', ...sim.last });
  }
  function nextTurn() {
    if (sim.ti + 1 >= plan.length) { sim.done = true; return; }
    sim.ti++;
    sim.ph = PH.AIM;
    sim.phT = 0;
    sim.fx.push({ k: 'turn', pid: sim.turnPid });
  }
  return sim;
}

export default {
  id: 'torre',
  name: 'Torre de cajas',
  icon: '🏗️',
  kind: 'Precisión',
  desc: 'Por turnos, todos apiláis cajas en la misma torre. La grúa pasea tu caja de lado a lado: pulsa [A] para soltarla. Si lo de arriba queda descompensado, ¡la torre se derrumba! +1 por caja, +2 si cae clavada; tirar tu caja resta 1 y derribar la torre, 3.',
  controls: { move: false, a: 'Soltar caja', tap: 'Toca para soltar', keys: 'ESPACIO para soltar' },
  duration: Math.ceil(8 * turnsPer(8) * (TURN_TIME + FALL + CRASH)) + 1,
  showTimer: false,
  resultLabel: (e) => `${e.score} ${Math.abs(e.score) === 1 ? 'punto' : 'puntos'}`,
  createSim,
  loadView: () => import('./torre.view.js'),
};

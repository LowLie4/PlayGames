// TIRO AL PLATO — las lanzadoras disparan platos de arcilla que cruzan el cielo en parábola.
// Apunta con tu mirilla (ratón o WASD) y rómpelos: normal +1, dorado +3; los rojos son de pega y
// restan 2. Todos disparan a los mismos platos: el primer acierto se lo lleva.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, syncTime, r3 } from './common.js';

export const TP_DURATION = 40;
export const TP_W = 9; // semiancho de la zona de tiro (x)
export const TP_TOP = 10; // altura máxima de la mirilla
export const TP_G = 6; // gravedad de los platos
export const TP_SHOT_CD = 0.35;
const AIM_SPEED = 11;
export const KINDS = [
  { v: 1, r: 0.6 }, // normal (naranja)
  { v: 3, r: 0.45 }, // dorado
  { v: -2, r: 0.6 }, // de pega (rojo)
];

/** Plan de platos: [{id, t, x0, y0, vx, vy, kind}] (más dobles con el tiempo). */
export function tiroplatoPlan(seed) {
  const rng = makeRng(mixSeed(seed, 'tiroplato'));
  const list = [];
  let t = 0.8;
  const one = (t, k) => {
    const roll = rng.next();
    const kind = roll < 0.12 + k * 0.05 ? 1 : roll < 0.26 + k * 0.08 ? 2 : 0;
    const from = rng.int(0, 2); // 0 izquierda, 1 derecha, 2 abajo-delante
    const fast = kind === 1 ? 1.25 : 1;
    let x0, y0, vx, vy;
    if (from === 2) {
      x0 = rng.range(-TP_W * 0.6, TP_W * 0.6); y0 = -0.5;
      vx = rng.range(-2.5, 2.5); vy = rng.range(9, 11.5);
    } else {
      const s = from === 0 ? -1 : 1;
      x0 = s * (TP_W + 1); y0 = rng.range(0.5, 2.5);
      vx = -s * rng.range(4.5, 6.5) * (1 + k * 0.3); vy = rng.range(6.5, 9);
    }
    list.push({ id: list.length, t: r3(t), x0: r3(x0), y0: r3(y0), vx: r3(vx * fast), vy: r3(vy * fast), kind });
  };
  while (t < TP_DURATION - 3) {
    const k = t / TP_DURATION;
    one(t, k);
    if (rng.chance(0.15 + k * 0.45)) one(t + rng.range(0, 0.25), k);
    t += rng.range(0.75, 1.35) * (1 - k * 0.4);
  }
  list.sort((a, b) => a.t - b.t);
  list.forEach((p, i) => (p.id = i));
  return list;
}

/** Posición de un plato en el instante t (null si aún no ha salido o ya cayó/se fue). */
export function clayPos(c, t) {
  const dt = t - c.t;
  if (dt < 0) return null;
  const x = c.x0 + c.vx * dt;
  const y = c.y0 + c.vy * dt - 0.5 * TP_G * dt * dt;
  if (y < -1.5 || Math.abs(x) > TP_W + 3) return null;
  return { x, y };
}

export function createSim(seed, pids) {
  const plan = tiroplatoPlan(seed);
  const P = {};
  const n = pids.length;
  pids.forEach((pid, i) => {
    P[pid] = { pid, ax: ((i + 0.5) / n - 0.5) * TP_W * 1.4, ay: 5, score: 0, hits: 0, cd: 0, connected: true };
  });
  const list = pids.map((p) => P[p]);
  const broken = new Map(); // id → pid
  const sim = {
    t: 0, done: false, pids, P, plan, broken, fx: [], remote: false,
    step(dt, inputs) {
      if (sim.done) return;
      sim.t += dt;
      for (const p of list) {
        if (!p.connected) continue;
        const inp = inputs[p.pid];
        p.cd = Math.max(0, p.cd - dt);
        if (!inp) continue;
        if (inp.aim) {
          p.ax = clamp(+inp.tx || 0, -TP_W, TP_W);
          p.ay = clamp(+inp.tz || 0, 0, TP_TOP);
        } else {
          p.ax = clamp(p.ax + (inp.mx || 0) * AIM_SPEED * dt, -TP_W, TP_W);
          p.ay = clamp(p.ay - (inp.my || 0) * AIM_SPEED * dt, 0, TP_TOP);
        }
        // Los disparos llegan siempre como acción {k:'shot'} (vista o bot)
      }
      if (sim.t >= TP_DURATION) sim.done = true;
    },
    /** data = {k:'shot', x, y} */
    action(pid, data) {
      const p = P[pid];
      if (!p || data?.k !== 'shot' || !p.connected) return;
      const x = clamp(+data.x || 0, -TP_W - 1, TP_W + 1), y = clamp(+data.y || 0, -1, TP_TOP + 1);
      p.ax = clamp(x, -TP_W, TP_W); p.ay = clamp(y, 0, TP_TOP);
      shoot(p, x, y);
    },
    results() {
      return rankEntries(list.map((p) => ({ pid: p.pid, score: p.score, tie: p.hits })));
    },
    snapshot() {
      const flat = [];
      for (const [id, pid] of broken) flat.push(id, pid);
      return [
        [r3(sim.t), sim.done ? 1 : 0],
        list.map((p) => [r3(p.ax), r3(p.ay), p.score, p.hits, p.connected ? 1 : 0]),
        flat,
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows, flat] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      for (let i = 0; i < flat.length; i += 2) {
        const id = flat[i], pid = flat[i + 1];
        const prev = broken.get(id);
        if (prev === undefined) {
          broken.set(id, pid);
          const c = plan[id], pos = c && clayPos(c, sim.t);
          if (pos) sim.fx.push({ k: 'break', id, pid, x: pos.x, y: pos.y, kind: c.kind });
        } else if (prev !== pid) broken.set(id, pid);
      }
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        p.score = row[2]; p.hits = row[3]; p.connected = !!row[4];
        if (p.pid === selfPid) return; // nuestra mirilla es nuestra
        p.ax = row[0]; p.ay = row[1];
      });
    },
    botInput(pid, rng) {
      const p = P[pid];
      p.react ??= rng.range(0.2, 0.45);
      p.skill ??= rng.range(0.7, 1);
      p.retarget = (p.retarget ?? 0) - 1 / 60;
      const lost = p.tgt === undefined || p.tgt < 0 || broken.has(p.tgt) || !clayPos(plan[p.tgt], sim.t);
      if (lost || p.retarget <= 0) {
        p.retarget = rng.range(0.6, 1.4);
        let best = -1, bs = -1e9;
        for (const c of plan) {
          if (c.t > sim.t) break;
          if (broken.has(c.id)) continue;
          const pos = clayPos(c, sim.t);
          if (!pos || Math.abs(pos.x) > TP_W || pos.y < 0.3) continue;
          const v = KINDS[c.kind].v;
          if (v < 0 && rng.chance(0.97)) continue;
          const sc = v * 2 - Math.hypot(pos.x - p.ax, pos.y - p.ay) * 0.5 + rng.range(-1, 1);
          if (sc > bs) { bs = sc; best = c.id; }
        }
        p.tgt = best;
        p.lock = 0;
      }
      if (p.tgt < 0) return { mx: 0, my: 0 };
      const pos = clayPos(plan[p.tgt], sim.t + 0.12);
      if (!pos) { p.tgt = undefined; return {}; }
      const dx = pos.x - p.ax, dy = pos.y - p.ay;
      const d = Math.hypot(dx, dy);
      const k = d < 0.5 ? d / 0.5 : 1;
      const inp = { mx: (dx / (d || 1)) * k * p.skill, my: (-dy / (d || 1)) * k * p.skill };
      if (d < 0.5) { p.lock += 1 / 60; if (p.lock > p.react && p.cd <= 0) { p.wantShot = true; p.lock = 0; } }
      return inp;
    },
    botAction(pid, rng) {
      const p = P[pid];
      if (!p.wantShot) return null;
      p.wantShot = false;
      const e = 0.5 * (1.1 - p.skill);
      return { k: 'shot', x: p.ax + rng.range(-e, e), y: p.ay + rng.range(-e, e) };
    },
    dropPlayer(pid) { if (P[pid]) P[pid].connected = false; },
    hud(pid) {
      const p = P[pid];
      const leader = Math.max(...list.map((o) => o.score));
      return p ? `🎯 ${p.score} puntos` + (leader > p.score ? ` · líder ${leader}` : ' · ¡vas primero!') : `Líder: ${leader}`;
    },
  };
  function shoot(p, x, y) {
    if (p.cd > 0) return;
    p.cd = TP_SHOT_CD;
    sim.fx.push({ k: 'shot', pid: p.pid, x, y });
    let hit = null, hd = 1e9;
    for (const c of plan) {
      if (c.t > sim.t) break;
      if (broken.has(c.id)) continue;
      // Margen para la latencia: posición actual y la de hace un instante
      for (const lag of [0, 0.1]) {
        const pos = clayPos(c, sim.t - lag);
        if (!pos) continue;
        const d = Math.hypot(pos.x - x, pos.y - y);
        if (d < KINDS[c.kind].r + 0.12 && d < hd) { hd = d; hit = c; }
      }
    }
    if (!hit) return;
    broken.set(hit.id, p.pid);
    const v = KINDS[hit.kind].v;
    p.score = Math.max(0, p.score + v);
    if (v > 0) p.hits++;
    const pos = clayPos(hit, sim.t) || { x, y };
    sim.fx.push({ k: 'break', id: hit.id, pid: p.pid, x: pos.x, y: pos.y, kind: hit.kind });
  }
  return sim;
}

export default {
  id: 'tiroplato',
  name: 'Tiro al plato',
  icon: '🎯',
  kind: 'Puntería',
  desc: 'Apunta con el ratón y haz [CLIC] para romper los platos: normales +1, dorados +3. ¡No dispares a los rojos, que restan 2!',
  controls: { move: true, mouse: true, a: 'Disparar', tap: 'Toca un plato', keys: 'Ratón para apuntar y [CLIC] para disparar (o WASD/flechas y [A])' },
  duration: TP_DURATION,
  resultLabel: (e) => `${e.score} ${e.score === 1 ? 'punto' : 'puntos'}`,
  createSim,
  loadView: () => import('./tiroplato.view.js'),
};

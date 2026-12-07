// GLOBOS — suben globos; apunta con tu mirilla y revienta los que puedas.
// Normal = 1, dorado (pequeño y rápido) = 3, con cara de enfado = −3. Gana quien más puntos sume.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, syncTime, r3 } from './common.js';

export const GL_DURATION = 35;
export const GL_W = 8.5; // semiancho de la zona de tiro
export const GL_TOP = 9.5;
export const GL_BOTTOM = -0.5;
export const GL_SHOT_CD = 0.22;
const AIM_SPEED = 10;
export const KINDS = [
  { v: 1, r: 0.62 },
  { v: 3, r: 0.45 },
  { v: -3, r: 0.62 },
];

/** Plan de globos: [{id, t, x, vy, kind, sway}] */
export function globosPlan(seed) {
  const rng = makeRng(mixSeed(seed, 'globos'));
  const list = [];
  let t = 0.4;
  while (t < GL_DURATION - 2) {
    const k = t / GL_DURATION;
    const roll = rng.next();
    const kind = roll < 0.1 + k * 0.04 ? 1 : roll < 0.22 + k * 0.1 ? 2 : 0;
    list.push({ id: list.length, t: r3(t), x: r3(rng.range(-GL_W + 0.8, GL_W - 0.8)), vy: r3(rng.range(1.6, 2.6) * (kind === 1 ? 1.7 : 1) * (1 + k * 0.5)), kind, sway: r3(rng.range(0, 6.28)) });
    t += rng.range(0.22, 0.5) * (1 - k * 0.45);
  }
  return list;
}

/** Posición de un globo en el instante t (null si aún no ha salido o ya se fue). */
export function balloonPos(b, t) {
  const dt = t - b.t;
  if (dt < 0) return null;
  const y = GL_BOTTOM + dt * b.vy;
  if (y > GL_TOP + 1) return null;
  return { x: b.x + Math.sin(dt * 1.8 + b.sway) * 0.5, y };
}

export function createSim(seed, pids) {
  const plan = globosPlan(seed);
  const P = {};
  const n = pids.length;
  pids.forEach((pid, i) => {
    P[pid] = { pid, ax: ((i + 0.5) / n - 0.5) * GL_W * 1.4, ay: 4.5, score: 0, pops: 0, cd: 0, connected: true };
  });
  const list = pids.map((p) => P[p]);
  const popped = new Map(); // id → pid
  const sim = {
    t: 0, done: false, pids, P, plan, popped, fx: [], remote: false,
    step(dt, inputs) {
      if (sim.done) return;
      sim.t += dt;
      for (const p of list) {
        if (!p.connected) continue;
        const inp = inputs[p.pid] || {};
        p.cd = Math.max(0, p.cd - dt);
        p.ax = clamp(p.ax + (inp.mx || 0) * AIM_SPEED * dt, -GL_W, GL_W);
        p.ay = clamp(p.ay - (inp.my || 0) * AIM_SPEED * dt, 0, GL_TOP);
        // Los disparos llegan siempre como acción {k:'shot'} (la vista o el bot), nunca por el input
      }
      if (sim.t >= GL_DURATION) sim.done = true;
    },
    /** data = {k:'shot', x, y} — disparo de un invitado (o un toque en pantalla) */
    action(pid, data) {
      const p = P[pid];
      if (!p || data?.k !== 'shot') return;
      const x = clamp(+data.x || 0, -GL_W - 1, GL_W + 1), y = clamp(+data.y || 0, -1, GL_TOP + 1);
      p.ax = clamp(x, -GL_W, GL_W); p.ay = clamp(y, 0, GL_TOP);
      shoot(p, x, y);
    },
    results() {
      return rankEntries(list.map((p) => ({ pid: p.pid, score: p.score, tie: p.pops })));
    },
    snapshot() {
      const flat = [];
      for (const [id, pid] of popped) flat.push(id, pid);
      return [
        [r3(sim.t), sim.done ? 1 : 0],
        list.map((p) => [r3(p.ax), r3(p.ay), p.score, p.pops, p.connected ? 1 : 0]),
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
        const prev = popped.get(id);
        if (prev === undefined) {
          popped.set(id, pid);
          const b = plan[id], pos = b && balloonPos(b, sim.t);
          if (pos) sim.fx.push({ k: 'pop', id, pid, x: pos.x, y: pos.y, kind: b.kind });
        } else if (prev !== pid) popped.set(id, pid);
      }
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        p.score = row[2]; p.pops = row[3]; p.connected = !!row[4];
        if (p.pid === selfPid) return; // nuestra mirilla es nuestra
        p.ax = row[0]; p.ay = row[1];
      });
    },
    botInput(pid, rng) {
      const p = P[pid];
      p.react ??= rng.range(0.18, 0.4);
      p.skill ??= rng.range(0.75, 1);
      p.retarget = (p.retarget ?? 0) - 1 / 60;
      const lost = p.tgt === undefined || p.tgt < 0 || popped.has(p.tgt) || !balloonPos(plan[p.tgt], sim.t);
      if (lost || p.retarget <= 0) {
        p.retarget = lost && p.tgt !== undefined ? rng.range(0.1, 0.3) : rng.range(0.8, 1.6);
        let best = -1, bs = -1e9;
        for (const b of plan) {
          if (b.t > sim.t) break;
          if (popped.has(b.id)) continue;
          const pos = balloonPos(b, sim.t);
          if (!pos || pos.y > GL_TOP - 1) continue;
          const v = KINDS[b.kind].v;
          if (v < 0 && rng.chance(0.97)) continue;
          const sc = v * 2 - Math.hypot(pos.x - p.ax, pos.y - p.ay) * 0.6 + rng.range(-1, 1);
          if (sc > bs) { bs = sc; best = b.id; }
        }
        p.tgt = best;
        p.lock = 0;
      }
      if (p.tgt < 0) return { mx: 0, my: 0 };
      const pos = balloonPos(plan[p.tgt], sim.t + 0.15);
      if (!pos) { p.tgt = undefined; return {}; }
      const dx = pos.x - p.ax, dy = pos.y - p.ay;
      const d = Math.hypot(dx, dy);
      const k = d < 0.4 ? d / 0.4 : 1;
      const inp = { mx: (dx / (d || 1)) * k * p.skill, my: (-dy / (d || 1)) * k * p.skill };
      if (d < 0.45) { p.lock += 1 / 60; if (p.lock > p.react && p.cd <= 0) { p.wantShot = true; p.lock = 0; } }
      return inp;
    },
    botAction(pid, rng) {
      const p = P[pid];
      if (!p.wantShot) return null;
      p.wantShot = false;
      return { k: 'shot', x: p.ax + rng.range(-0.15, 0.15), y: p.ay + rng.range(-0.15, 0.15) };
    },
    dropPlayer(pid) { if (P[pid]) P[pid].connected = false; },
    hud(pid) {
      const p = P[pid];
      const leader = Math.max(...list.map((o) => o.score));
      return p ? `🎈 ${p.score} puntos` + (leader > p.score ? ` · líder ${leader}` : ' · ¡vas primero!') : `Líder: ${leader}`;
    },
  };
  function shoot(p, x, y) {
    if (p.cd > 0) return;
    p.cd = GL_SHOT_CD;
    sim.fx.push({ k: 'shot', pid: p.pid, x, y });
    let hit = null, hd = 1e9;
    for (const b of plan) {
      if (b.t > sim.t) break;
      if (popped.has(b.id)) continue;
      // Un poco de margen para la latencia: se mira la posición actual y la de hace un instante
      for (const lag of [0, 0.1]) {
        const pos = balloonPos(b, sim.t - lag);
        if (!pos) continue;
        const d = Math.hypot(pos.x - x, pos.y - y);
        if (d < KINDS[b.kind].r + 0.12 && d < hd) { hd = d; hit = b; }
      }
    }
    if (!hit) return;
    popped.set(hit.id, p.pid);
    const v = KINDS[hit.kind].v;
    p.score = Math.max(0, p.score + v);
    if (v > 0) p.pops++;
    const pos = balloonPos(hit, sim.t) || { x, y };
    sim.fx.push({ k: 'pop', id: hit.id, pid: p.pid, x: pos.x, y: pos.y, kind: hit.kind });
  }
  return sim;
}

export default {
  id: 'globos',
  name: 'Globos',
  icon: '🎈',
  kind: 'Puntería',
  desc: 'Mueve tu mirilla y revienta globos: normales 1 punto, dorados 3. ¡Ojo con los enfadados, que restan 3!',
  controls: { move: true, a: 'Disparar', tap: 'Toca un globo', keys: 'WASD/flechas para apuntar, ESPACIO para disparar (o haz clic)' },
  duration: GL_DURATION,
  resultLabel: (e) => `${e.score} ${e.score === 1 ? 'punto' : 'puntos'}`,
  createSim,
  loadView: () => import('./globos.view.js'),
};

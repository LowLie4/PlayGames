// TOPOS — salen topos de los agujeros que comparten todos. Corre y dales con el martillo (A):
// el primero que acierta se lleva el punto. Con casco hacen falta dos golpes; el dorado vale 3
// y los topos-bomba restan 3 y te dejan aturdido.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, moveXZ, collideDiscs, reconcile, syncTime, steer, r3 } from './common.js';

export const TO_DURATION = 40;
export const TO_COLS = 4, TO_ROWS = 3, TO_GAP = 3.2;
export const TO_SWING_CD = 0.4;
// tipo: puntos, golpes
export const MOLES = [
  { name: 'topo', pts: 1, hp: 1 },
  { name: 'con casco', pts: 2, hp: 2 },
  { name: 'dorado', pts: 3, hp: 1 },
  { name: 'bomba', pts: -3, hp: 1 },
];
export const holePos = (h) => [((h % TO_COLS) - (TO_COLS - 1) / 2) * TO_GAP, (Math.floor(h / TO_COLS) - (TO_ROWS - 1) / 2) * TO_GAP];
const HALF_X = ((TO_COLS - 1) / 2) * TO_GAP + 2.2, HALF_Z = ((TO_ROWS - 1) / 2) * TO_GAP + 2.2;

/** Plan de topos: [{id, t, hole, kind, up}] sin dos topos a la vez en el mismo agujero. */
export function toposPlan(seed) {
  const rng = makeRng(mixSeed(seed, 'topos'));
  const list = [];
  const busy = new Array(TO_COLS * TO_ROWS).fill(0);
  let t = 1;
  while (t < TO_DURATION - 1.2) {
    const k = t / TO_DURATION;
    const free = busy.map((b, i) => (b <= t ? i : -1)).filter((i) => i >= 0);
    if (free.length) {
      const hole = rng.pick(free);
      const roll = rng.next();
      const kind = roll < 0.08 ? 2 : roll < 0.24 ? 1 : roll < 0.24 + 0.08 + k * 0.08 ? 3 : 0;
      const up = r3((kind === 2 ? 0.9 : kind === 1 ? 2.2 : 1.6) * (1 - k * 0.3) * rng.range(0.85, 1.15));
      list.push({ id: list.length, t: r3(t), hole, kind, up });
      busy[hole] = t + up + 0.4;
    }
    t += rng.range(0.3, 0.75) * (1 - k * 0.4);
  }
  return list;
}

export function createSim(seed, pids) {
  const plan = toposPlan(seed);
  const P = {};
  const n = pids.length;
  pids.forEach((pid, i) => {
    const a = (i / n) * Math.PI * 2 + 0.3;
    P[pid] = { pid, x: Math.cos(a) * 3, z: Math.sin(a) * 2, vx: 0, vz: 0, face: 0, score: 0, hits: 0, cd: 0, swing: 0, stun: 0, connected: true };
  });
  const list = pids.map((p) => P[p]);
  const state = new Map(); // id → {hp, by (-1 = vivo), at}
  const sim = {
    t: 0, done: false, pids, P, plan, state, fx: [], remote: false,
    /** Topos visibles ahora: [{m, st}] */
    upNow() {
      const out = [];
      for (const m of plan) {
        if (m.t > sim.t) break;
        const st = state.get(m.id);
        if (sim.t > m.t + m.up && !(st && st.by >= 0 && sim.t < st.at + 0.5)) continue;
        out.push({ m, st });
      }
      return out;
    },
    step(dt, inputs) {
      if (sim.done) return;
      sim.t += dt;
      for (const p of list) {
        if (!p.connected) continue;
        p.cd = Math.max(0, p.cd - dt);
        p.swing = Math.max(0, p.swing - dt);
        p.stun = Math.max(0, p.stun - dt);
        const inp = p.stun > 0 ? {} : inputs[p.pid] || {};
        moveXZ(p, inp, dt, { accel: 40, max: 7, friction: 7 });
        if (Math.abs(p.x) > HALF_X) { p.x = Math.sign(p.x) * HALF_X; p.vx = 0; }
        if (Math.abs(p.z) > HALF_Z) { p.z = Math.sign(p.z) * HALF_Z; p.vz = 0; }
        if (inp.aPress && p.cd <= 0) {
          p.cd = TO_SWING_CD; p.swing = 0.25;
          sim.fx.push({ k: 'swing', pid: p.pid });
          if (!sim.remote) whack(p);
        }
      }
      collideDiscs(list.filter((p) => p.connected), 0.5, { restitution: 0.5 });
      if (sim.t >= TO_DURATION) sim.done = true;
    },
    action() {},
    results() {
      return rankEntries(list.map((p) => ({ pid: p.pid, score: p.score, tie: p.hits })));
    },
    snapshot() {
      const flat = [];
      for (const [id, st] of state) if (sim.t - st.at < 3) flat.push(id, st.hp, st.by);
      return [
        [r3(sim.t), sim.done ? 1 : 0],
        list.map((p) => [r3(p.x), r3(p.z), r3(p.vx), r3(p.vz), r3(p.face), p.score, p.hits, r3(p.stun), p.connected ? 1 : 0]),
        flat,
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows, flat] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      for (let i = 0; i < flat.length; i += 3) {
        const id = flat[i], hp = flat[i + 1], by = flat[i + 2];
        const old = state.get(id);
        if (!old || old.hp !== hp || old.by !== by) {
          const m = plan[id];
          if (by >= 0 && (!old || old.by < 0)) sim.fx.push({ k: 'whack', id, pid: by, kind: m.kind });
          else if (!old || hp < old.hp) sim.fx.push({ k: 'dent', id });
          state.set(id, { hp, by, at: sim.t });
        }
      }
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        if (row[7] > p.stun + 0.3) p.stun = row[7];
        p.score = row[5]; p.hits = row[6]; p.connected = !!row[8];
        const remote = { x: row[0], z: row[1] };
        if (p.pid === selfPid) { reconcile(p, remote, ['x', null, 'z'], { snap: 1.6, blend: 0.15 }); return; }
        Object.assign(p, remote);
        p.vx = row[2]; p.vz = row[3]; p.face = row[4]; p.stun = row[7];
      });
    },
    botInput(pid, rng) {
      const p = P[pid];
      p.react ??= rng.range(0.15, 0.45);
      p.wx ??= 0; p.wz ??= 0;
      let best = null, bd = 1e9;
      for (const { m, st } of sim.upNow()) {
        if (st && st.by >= 0) continue;
        if (sim.t - m.t < p.react) continue;
        if (m.kind === 3 && rng.chance(0.96)) continue;
        const [hx, hz] = holePos(m.hole);
        const d = Math.hypot(hx - p.x, hz - p.z) - (m.kind === 2 ? 2 : 0);
        if (d < bd) { bd = d; best = m; }
      }
      if (!best) {
        if (rng.chance(0.02)) { p.wx = rng.range(-4, 4); p.wz = rng.range(-2, 2); }
        return steer(p, p.wx, p.wz, 1);
      }
      const [hx, hz] = holePos(best.hole);
      // Ponerse al lado del agujero mirando hacia él
      const inp = steer(p, hx, hz + 0.9, 0.3);
      const close = Math.hypot(hx - p.x, hz + 0.9 - p.z) < 0.5;
      if (close) { p.face = Math.PI; if (p.cd <= 0 && rng.chance(0.35)) inp.aPress = true; }
      return inp;
    },
    dropPlayer(pid) { if (P[pid]) P[pid].connected = false; },
    hud(pid) {
      const p = P[pid];
      const leader = Math.max(...list.map((o) => o.score));
      return p ? `🔨 ${p.score} puntos` + (leader > p.score ? ` · líder ${leader}` : ' · ¡vas primero!') : `Líder: ${leader}`;
    },
  };
  function whack(p) {
    // Golpe un poco por delante del jugador
    const hx = p.x + Math.sin(p.face) * 0.9, hz = p.z + Math.cos(p.face) * 0.9;
    let best = null, bd = 1.25;
    for (const { m, st } of sim.upNow()) {
      if (st && st.by >= 0) continue;
      if (sim.t > m.t + m.up) continue;
      const [x, z] = holePos(m.hole);
      const d = Math.min(Math.hypot(x - hx, z - hz), Math.hypot(x - p.x, z - p.z) + 0.25);
      if (d < bd) { bd = d; best = m; }
    }
    if (!best) return;
    const st = state.get(best.id) || { hp: MOLES[best.kind].hp, by: -1, at: sim.t };
    st.hp--; st.at = sim.t;
    if (st.hp > 0) { state.set(best.id, st); sim.fx.push({ k: 'dent', id: best.id }); return; }
    st.by = p.pid;
    state.set(best.id, st);
    const pts = MOLES[best.kind].pts;
    p.score = Math.max(0, p.score + pts);
    if (pts > 0) p.hits++;
    if (best.kind === 3) {
      p.stun = 1.3;
      const [x, z] = holePos(best.hole);
      for (const o of list) {
        const dx = o.x - x, dz = o.z - z, d = Math.hypot(dx, dz) || 1;
        if (d < 2.5) { o.vx += (dx / d) * 9; o.vz += (dz / d) * 9; }
      }
    }
    sim.fx.push({ k: 'whack', id: best.id, pid: p.pid, kind: best.kind });
  }
  return sim;
}

export default {
  id: 'topos',
  name: 'Topos',
  icon: '🔨',
  kind: 'Reflejos',
  desc: 'Corre hasta el agujero y dale al topo con el martillo antes que nadie. Con casco: dos golpes. Dorado: 3 puntos. ¡Los de la mecha son bombas!',
  controls: { move: true, a: 'Martillazo', keys: 'WASD/flechas para moverte, ESPACIO para dar un martillazo' },
  duration: TO_DURATION,
  resultLabel: (e) => `${e.score} ${e.score === 1 ? 'punto' : 'puntos'}`,
  createSim,
  loadView: () => import('./topos.view.js'),
};

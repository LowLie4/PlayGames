// MURO DE PUERTAS — carrera hacia delante cruzando muros llenos de puertas iguales. Unas se abren
// al empujarlas y otras son de pega: rebotas y pierdes tiempo. Las que alguien ya ha abierto o
// descubierto se quedan así para todos, así que ir el primero es arriesgado… y seguir a otro, lento.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, r3, syncTime, reconcile, collideDiscs } from './common.js';

export const PU_DURATION = 60;
export const PU_HALF = 4.5; // medio ancho de la pista
export const PU_START = 8;
export const PU_WALLS = 8;
export const PU_GAP = 10; // distancia entre muros
export const PU_FIRST = -4; // z del primer muro
export const PU_GOAL = PU_FIRST - (PU_WALLS - 1) * PU_GAP - 8;
export const PU_LAST = 12; // segundos que quedan cuando llega el primero
export const PU_R = 0.4; // radio del jugador
export const SPEED = 5.2, ACCEL = 20;
export const DIVE_T = 0.45, DIVE_SPEED = 9, DIVE_REST = 0.35, DIVE_CD = 1.2;
export const BOUNCE_STUN = 0.6;
export const DOOR = { UNKNOWN: 0, OPEN: 1, FAKE: 2 };

/** Muros: {z, doors: [{x, hw, real}]}. Siempre hay al menos una puerta buena. */
export function puertasPlan(seed) {
  const rng = makeRng(mixSeed(seed, 'puertas'));
  const walls = [];
  for (let k = 0; k < PU_WALLS; k++) {
    const n = k < 2 ? 4 : 5;
    const real = [2, 2, 2, 1, 2, 1, 2, 1][k];
    const good = new Set(rng.shuffle([...Array(n).keys()]).slice(0, real));
    const w = (PU_HALF * 2) / n;
    walls.push({ z: PU_FIRST - k * PU_GAP, doors: [...Array(n).keys()].map((i) => ({ x: r3(-PU_HALF + (i + 0.5) * w), hw: r3(w / 2 - 0.22), real: good.has(i) })) });
  }
  return walls;
}

/** Puerta por la que cabe alguien en x, o -1 si da contra un poste. */
export function doorAt(wall, x) {
  return wall.doors.findIndex((d) => Math.abs(x - d.x) <= d.hw - PU_R * 0.5);
}

export function createSim(seed, pids) {
  const plan = puertasPlan(seed);
  const state = plan.map((w) => w.doors.map(() => DOOR.UNKNOWN));
  const P = {};
  const n = pids.length;
  pids.forEach((pid, i) => {
    const x = (i - (n - 1) / 2) * Math.min(1, (PU_HALF * 2 - 1) / Math.max(1, n - 1));
    P[pid] = { pid, x, z: PU_START, vx: 0, vz: 0, done: false, place: -1, doneT: 0, stun: 0, dive: 0, cd: 0, bumps: 0, opened: 0, connected: true };
  });
  const list = pids.map((p) => P[p]);
  let order = 0;

  /** Cruce del plano de un muro entre z0 y z1 (se mueve hacia -z). */
  function crossWalls(p, z0) {
    for (let k = 0; k < plan.length; k++) {
      const w = plan[k];
      if (z0 > w.z && p.z <= w.z) {
        const i = doorAt(w, p.x);
        if (i < 0) { p.z = w.z + PU_R; p.vz = Math.max(0, p.vz); return; }
        const d = w.doors[i];
        if (d.real) {
          if (!sim.remote && state[k][i] !== DOOR.OPEN) { state[k][i] = DOOR.OPEN; p.opened++; sim.fx.push({ k: 'open', pid: p.pid, w: k, i }); }
          return;
        }
        // De pega: rebote (en el invitado solo se predice el movimiento)
        p.z = w.z + PU_R + 0.3;
        p.vz = 5; p.vx *= 0.3;
        p.stun = BOUNCE_STUN; p.dive = 0;
        if (!sim.remote) {
          p.bumps++;
          if (state[k][i] !== DOOR.FAKE) state[k][i] = DOOR.FAKE;
          sim.fx.push({ k: 'fake', pid: p.pid, w: k, i });
        }
        return;
      }
      // Hacia atrás no se vuelve a cruzar
      if (z0 < w.z && p.z >= w.z) { p.z = w.z - PU_R; p.vz = Math.min(0, p.vz); return; }
    }
  }

  const sim = {
    t: 0, done: false, pids, P, plan, state, fx: [], remote: false, endAt: 0,
    step(dt, inputs) {
      if (sim.done) return;
      sim.t += dt;
      for (const p of list) {
        if (!p.connected) continue;
        p.stun = Math.max(0, p.stun - dt);
        p.cd = Math.max(0, p.cd - dt);
        if (p.done) { p.vx *= 0.9; p.vz *= 0.9; p.z += p.vz * dt; continue; }
        const inp = sim.remote && inputs[p.pid] === undefined ? {} : inputs[p.pid] || {};
        if (p.dive > 0) {
          // Zambullida: hacia delante muy rápido y luego un momento en el suelo
          p.dive -= dt;
          p.vz = -DIVE_SPEED;
          if (p.dive <= 0) p.stun = DIVE_REST;
        } else if (p.stun > 0) {
          p.vx *= 0.88; p.vz *= 0.88;
        } else {
          let mx = inp.mx || 0, mz = inp.my || 0;
          const m = Math.hypot(mx, mz);
          if (m > 1) { mx /= m; mz /= m; }
          const k = Math.min(1, (ACCEL * dt) / SPEED);
          p.vx += (mx * SPEED - p.vx) * k;
          p.vz += (mz * SPEED - p.vz) * k;
          if (inp.aPress && p.cd <= 0) { p.dive = DIVE_T; p.cd = DIVE_CD; if (!sim.remote) sim.fx.push({ k: 'dive', pid: p.pid }); }
        }
        const z0 = p.z;
        p.x = clamp(p.x + p.vx * dt, -PU_HALF + PU_R, PU_HALF - PU_R);
        p.z = Math.min(PU_START + 1, p.z + p.vz * dt);
        crossWalls(p, z0);
        if (sim.remote) continue;
        if (p.z <= PU_GOAL) {
          p.done = true; p.place = order++; p.doneT = r3(sim.t);
          if (!sim.endAt) sim.endAt = r3(sim.t + PU_LAST);
          sim.fx.push({ k: 'goal', pid: p.pid });
        }
      }
      if (sim.remote) return;
      // Empujones entre corredores (sin atravesar muros: se corrige en el siguiente paso)
      const racing = list.filter((p) => p.connected && !p.done);
      for (const p of racing) p._z = p.z;
      collideDiscs(racing, PU_R, { restitution: 0.4 });
      for (const p of racing) {
        p.x = clamp(p.x, -PU_HALF + PU_R, PU_HALF - PU_R);
        for (const w of plan) {
          if ((p._z > w.z) !== (p.z > w.z) && doorAt(w, p.x) < 0) p.z = p._z;
        }
      }
      const left = list.filter((p) => p.connected && !p.done).length;
      if (left === 0 || sim.t >= PU_DURATION || (sim.endAt && sim.t >= sim.endAt)) sim.done = true;
    },
    action() {},
    results() {
      return rankEntries(list.map((p) => ({
        pid: p.pid,
        score: !p.connected ? -999 : p.done ? 1000 - p.place : -r3(p.z),
        tie: p.opened - p.bumps,
      })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.endAt],
        list.map((p) => [r3(p.x), r3(p.z), r3(p.vx), r3(p.vz), p.done ? 1 : 0, p.place, r3(p.stun), p.bumps, p.connected ? 1 : 0, p.doneT, r3(p.dive), p.opened]),
        state.map((w) => w.join('')),
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows, doors] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      sim.endAt = h[2] || 0;
      (doors || []).forEach((str, k) => {
        for (let i = 0; i < str.length && state[k]; i++) {
          const v = Number(str[i]);
          if (v !== state[k][i]) sim.fx.push({ k: v === DOOR.OPEN ? 'open' : 'fake', w: k, i, pid: -1 });
          state[k][i] = v;
        }
      });
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        if (row[4] && !p.done) sim.fx.push({ k: 'goal', pid: p.pid });
        if (row[7] > p.bumps) sim.fx.push({ k: 'bump', pid: p.pid });
        p.done = !!row[4]; p.place = row[5]; p.bumps = row[7]; p.connected = !!row[8]; p.doneT = row[9]; p.opened = row[11] ?? 0;
        if (p.pid === selfPid && !p.done) {
          reconcile(p, { x: row[0], z: row[1] }, ['x', null, 'z'], { snap: 2, blend: 0.15 });
          return;
        }
        p.x = row[0]; p.z = row[1]; p.vx = row[2]; p.vz = row[3]; p.stun = row[6]; p.dive = row[10];
      });
    },
    botInput(pid, rng) {
      const p = P[pid];
      if (p.done || p.stun > 0 || p.dive > 0) return {};
      const k = plan.findIndex((w) => w.z < p.z - 0.05);
      if (k < 0) return { mx: 0, my: -1 };
      const w = plan[k];
      p.pick ||= {};
      let i = p.pick[k];
      const open = w.doors.map((_, j) => j).filter((j) => state[k][j] === DOOR.OPEN);
      if (open.length) {
        if (!open.includes(i)) i = open.reduce((a, j) => (Math.abs(w.doors[j].x - p.x) < Math.abs(w.doors[a].x - p.x) ? j : a), open[0]);
      } else if (i === undefined || state[k][i] === DOOR.FAKE) {
        const cand = w.doors.map((_, j) => j).filter((j) => state[k][j] !== DOOR.FAKE);
        i = cand[Math.floor(rng.next() * cand.length)];
      }
      p.pick[k] = i;
      const d = w.doors[i];
      const dx = d.x - p.x, dist = p.z - w.z;
      const mx = clamp(dx * 2, -1, 1);
      const aligned = Math.abs(dx) < d.hw * 0.5;
      return { mx, my: aligned || dist > 2.5 ? -1 : 0, aPress: aligned && dist > 2 && dist < 3.2 && rng.chance(0.02) };
    },
    dropPlayer(pid) { if (P[pid]) P[pid].connected = false; },
    hud(pid) {
      const p = P[pid];
      const rest = sim.endAt ? ` · ⏱️ ${Math.max(0, Math.ceil(sim.endAt - sim.t))} s` : '';
      if (!p) return `En meta: ${list.filter((o) => o.done).length}` + rest;
      if (p.done) return `🏁 ¡En meta! (${p.place + 1}.º)` + rest;
      const k = plan.filter((w) => w.z >= p.z).length;
      return `🚪 Muro ${Math.min(PU_WALLS, k + 1)}/${PU_WALLS}` + (p.bumps ? ` · 💥 ${p.bumps}` : '') + rest;
    },
  };
  return sim;
}

export default {
  id: 'puertas',
  name: 'Muro de puertas',
  icon: '🚪',
  kind: 'Carrera',
  desc: 'Carrera hacia delante: cruza 8 muros llenos de puertas iguales. Unas se abren y otras son de pega y te rebotan. Lo que alguien descubre se queda a la vista de todos: ¿te arriesgas el primero o sigues a los demás? [A] = zambullida.',
  controls: { move: true, a: 'Zambullida', keys: 'WASD/flechas para correr, [A] para zambullirte hacia delante' },
  duration: PU_DURATION,
  resultLabel: (e) => (e.score >= 900 ? `🏁 ${1000 - e.score + 1}.º en llegar` : e.score <= -999 ? 'Se fue' : `a ${Math.max(0, Math.round(-e.score - PU_GOAL))} m`),
  createSim,
  loadView: () => import('./puertas.view.js'),
};

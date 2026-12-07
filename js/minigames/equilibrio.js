// EQUILIBRIO — caos físico. Plataforma redonda que se inclina y encoge; empuja a los demás.
// Último en pie gana; el resto se ordena por cuánto aguantó.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, lerp, moveXZ, collideDiscs, steer, reconcile, syncTime, r3 } from './common.js';

export const EQ_DURATION = 50;
export const EQ_RADIUS = 0.6;
const R0 = 8.5, R1 = 3.2;

/** Radio de la plataforma en el instante t. */
export function platformRadius(t) {
  return lerp(R0, R1, clamp((t - 6) / 34, 0, 1));
}

/** Inclinación (vector en XZ, radianes) en el instante t, derivada de la semilla. */
export function platformTilt(seed, t) {
  const rng = makeRng(mixSeed(seed, 'equilibrio'));
  const ph = rng.range(0, Math.PI * 2), sp = rng.range(0.35, 0.55) * (rng.chance(0.5) ? 1 : -1);
  const w = rng.range(0.5, 0.9);
  const mag = clamp(0.04 + t * 0.006, 0, 0.3) * (0.7 + 0.3 * Math.sin(t * w + ph));
  const ang = ph + t * sp;
  return { x: Math.cos(ang) * mag, z: Math.sin(ang) * mag };
}

export function createSim(seed, pids) {
  const P = {};
  const n = pids.length;
  pids.forEach((pid, i) => {
    const a = (i / n) * Math.PI * 2;
    const rr = n > 1 ? 3.5 : 0;
    P[pid] = { pid, x: Math.cos(a) * rr, z: Math.sin(a) * rr, vx: 0, vz: 0, y: 0, vy: 0, active: true, alive: true, elimT: -1, face: a + Math.PI, dashCd: 0, dashT: 0, connected: true };
  });
  const list = pids.map((p) => P[p]);
  const sim = {
    t: 0, done: false, pids, P, fx: [], seed,
    step(dt, inputs) {
      if (sim.done) return;
      sim.t += dt;
      const R = platformRadius(sim.t);
      const tilt = platformTilt(seed, sim.t);
      for (const p of list) {
        if (!p.alive) {
          if (p.y > -30) { p.vy -= 25 * dt; p.y += p.vy * dt; p.x += p.vx * dt; p.z += p.vz * dt; }
          continue;
        }
        const inp = (p.connected && inputs[p.pid]) || {};
        p.dashCd = Math.max(0, p.dashCd - dt);
        p.dashT = Math.max(0, p.dashT - dt);
        if (inp.aPress && p.dashCd <= 0) {
          p.vx += Math.sin(p.face) * 9; p.vz += Math.cos(p.face) * 9;
          p.dashT = 0.28; p.dashCd = 1.3;
          sim.fx.push({ k: 'dash', pid: p.pid });
        }
        // La pendiente empuja hacia el borde que baja
        p.vx += tilt.x * 14 * dt;
        p.vz += tilt.z * 14 * dt;
        moveXZ(p, inp, dt, { accel: 32, max: 6.5, friction: 3.2 });
      }
      const alive = list.filter((p) => p.alive);
      for (const [a, b, rv] of collideDiscs(alive, EQ_RADIUS, { restitution: 1.1, dashBoost: 0 })) {
        // Embestida: el que va lanzado gana el choque
        if (a.dashT > 0 && b.dashT <= 0) knock(a, b);
        else if (b.dashT > 0 && a.dashT <= 0) knock(b, a);
        if (rv < -2) sim.fx.push({ k: 'bump', pid: a.pid, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, power: -rv });
      }
      for (const p of alive) {
        if (Math.hypot(p.x, p.z) > R + EQ_RADIUS * 0.3) {
          p.alive = false; p.elimT = r3(sim.t); p.vy = 2;
          sim.fx.push({ k: 'fall', pid: p.pid });
        }
      }
      const left = list.filter((p) => p.alive && p.connected);
      if ((n > 1 && left.length <= 1) || left.length === 0 || sim.t >= EQ_DURATION) sim.done = true;
    },
    action() {},
    results() {
      return rankEntries(list.map((p) => ({ pid: p.pid, score: p.alive && p.connected ? 999 : Math.max(0, p.elimT) })));
    },
    snapshot() {
      return [[r3(sim.t), sim.done ? 1 : 0], list.map((p) => [r3(p.x), r3(p.z), r3(p.vx), r3(p.vz), p.alive ? 1 : 0, p.elimT, r3(p.y), r3(p.face), r3(p.dashCd), r3(p.dashT), p.connected ? 1 : 0])];
    },
    applySnapshot(s, selfPid) {
      const [h, rows] = s;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        const remote = { x: row[0], z: row[1], vx: row[2], vz: row[3] };
        const wasAlive = p.alive;
        p.alive = !!row[4]; p.elimT = row[5]; p.connected = !!row[10];
        if (wasAlive && !p.alive) sim.fx.push({ k: 'fall', pid: p.pid });
        if (p.pid === selfPid && p.alive) {
          reconcile(p, remote, ['x', null, 'z'], { snap: 1.6, blend: 0.15 });
          if (Math.hypot(p.vx - remote.vx, p.vz - remote.vz) > 4) { p.vx = remote.vx; p.vz = remote.vz; }
          return;
        }
        Object.assign(p, remote);
        p.y = row[6]; p.face = row[7]; p.dashCd = row[8]; p.dashT = row[9];
      });
    },
    botInput(pid, rng) {
      const p = P[pid];
      if (!p.alive) return {};
      const R = platformRadius(sim.t);
      const tilt = platformTilt(seed, sim.t);
      // Compensar la pendiente y buscar al rival más cercano
      let tx = -tilt.x * 6, tz = -tilt.z * 6;
      let best = null, bd = 1e9;
      for (const o of list) {
        if (o === p || !o.alive) continue;
        const d = Math.hypot(o.x - p.x, o.z - p.z);
        if (d < bd) { bd = d; best = o; }
      }
      const dc = Math.hypot(p.x, p.z);
      const safe = dc < R * 0.55;
      if (best && safe && (p.botMood ??= rng.next()) > 0.35) { tx = best.x; tz = best.z; }
      if (rng.chance(0.004)) p.botMood = rng.next();
      const inp = steer(p, tx, tz, 0.8);
      inp.aPress = !!(best && bd < 2.2 && safe && rng.chance(0.08));
      if (!safe && dc > R * 0.8) { inp.mx = -p.x / dc; inp.my = -p.z / dc; }
      return inp;
    },
    dropPlayer(pid) {
      const p = P[pid];
      if (!p) return;
      p.connected = false;
      if (p.alive) { p.alive = false; p.elimT = r3(sim.t); p.vy = 2; }
    },
    hud(pid) {
      const vivos = list.filter((p) => p.alive).length;
      return `En pie: ${vivos}/${n}` + (P[pid] && !P[pid].alive ? ' · ¡FUERA!' : '');
    },
  };
  function knock(from, to) {
    let nx = to.x - from.x, nz = to.z - from.z;
    const d = Math.hypot(nx, nz) || 1;
    nx /= d; nz /= d;
    to.vx += nx * 7; to.vz += nz * 7;
    from.vx *= 0.4; from.vz *= 0.4;
    from.dashT = 0;
    sim.fx.push({ k: 'smash', pid: to.pid, x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 });
  }
  return sim;
}

export default {
  id: 'equilibrio',
  name: 'Equilibrio',
  icon: '⚖️',
  kind: 'Caos físico',
  desc: 'La plataforma se inclina y se encoge. Embiste a los demás para tirarlos. ¡El último en pie gana!',
  controls: { move: true, a: 'Embestir', keys: 'WASD/flechas para moverte, ESPACIO para embestir' },
  duration: EQ_DURATION,
  resultLabel: (e) => (e.score >= 999 ? '¡Aguantó en pie!' : `Cayó a los ${Math.round(e.score)} s`),
  createSim,
  loadView: () => import('./equilibrio.view.js'),
};

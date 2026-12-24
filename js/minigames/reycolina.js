// REY DE LA COLINA — todos a la vez en una colina redonda. Quien está solo en la cima suma un punto
// por segundo; si hay varios arriba, cada uno suma mucho menos. La ladera te hace resbalar hacia abajo
// y con ESPACIO embistes para echar a los demás. La cima se encoge con el tiempo.
import { rankEntries } from '../points.js';
import { clamp, lerp, moveXZ, collideDiscs, steer, reconcile, syncTime, r3 } from './common.js';

export const RC_DURATION = 45;
export const RC_RADIUS = 0.55; // radio de cada jugador
export const RC_EDGE = 10; // borde de la explanada (hay valla)
export const RC_HEIGHT = 2.6; // altura de la cima
export const SOLO_RATE = 1; // puntos por segundo si estás solo arriba
export const SHARED_RATE = 0.3; // si compartes la cima: 0,3 entre dos, menos cuantos más seáis
const SLIDE = 9; // empuje ladera abajo
const DASH_V = 10, DASH_T = 0.28, DASH_CD = 1.2, KNOCK = 10;

/** Radio de la cima en el instante t (se encoge). */
export function topRadius(t) {
  return lerp(2.8, 1.5, clamp((t - 8) / 30, 0, 1));
}

/** Altura del terreno a una distancia r del centro (para la vista). */
export function hillY(r, t) {
  const R = topRadius(t);
  if (r <= R) return RC_HEIGHT;
  const u = clamp((r - R) / (RC_EDGE - 1 - R), 0, 1);
  return RC_HEIGHT * (1 - u * u * (3 - 2 * u));
}

/** ¿Está en la cima? */
export const onTop = (p, t) => Math.hypot(p.x, p.z) <= topRadius(t) + RC_RADIUS * 0.3;

export function createSim(seed, pids) {
  const n = pids.length;
  const P = {};
  pids.forEach((pid, i) => {
    const a = (i / n) * Math.PI * 2;
    P[pid] = { pid, x: Math.cos(a) * 8, z: Math.sin(a) * 8, vx: 0, vz: 0, face: a + Math.PI, pts: 0, kingT: 0, dashT: 0, dashCd: 0, stun: 0, connected: true, top: false };
  });
  const list = pids.map((p) => P[p]);
  let king = -1; // quien está solo en la cima (-1 nadie)

  const sim = {
    t: 0, done: false, pids, P, fx: [], remote: false,
    get king() { return king; },
    step(dt, inputs) {
      if (sim.done) return;
      sim.t += dt;
      const R = topRadius(sim.t);
      for (const p of list) {
        if (!p.connected) continue;
        const inp = sim.remote && inputs[p.pid] === undefined ? null : inputs[p.pid] || {};
        p.dashT = Math.max(0, p.dashT - dt);
        p.dashCd = Math.max(0, p.dashCd - dt);
        p.stun = Math.max(0, p.stun - dt);
        if (!inp) { p.x += p.vx * dt; p.z += p.vz * dt; continue; }
        if (inp.aPress && p.dashCd <= 0 && p.stun <= 0) {
          p.vx += Math.sin(p.face) * DASH_V; p.vz += Math.cos(p.face) * DASH_V;
          p.dashT = DASH_T; p.dashCd = DASH_CD;
          sim.fx.push({ k: 'dash', pid: p.pid });
        }
        // La ladera empuja hacia fuera (más cuanto más empinada)
        const r = Math.hypot(p.x, p.z);
        if (r > R && r < RC_EDGE - 0.5) {
          const u = clamp((r - R) / (RC_EDGE - 1 - R), 0, 1);
          const steep = 6 * u * (1 - u) + 0.35;
          p.vx += (p.x / r) * SLIDE * steep * dt;
          p.vz += (p.z / r) * SLIDE * steep * dt;
        }
        moveXZ(p, p.stun > 0 ? {} : inp, dt, { accel: 30, max: 6, friction: 3.4 });
        const r2 = Math.hypot(p.x, p.z);
        if (r2 > RC_EDGE - RC_RADIUS) { // valla
          const k = (RC_EDGE - RC_RADIUS) / r2;
          p.x *= k; p.z *= k;
          const vn = (p.vx * p.x + p.vz * p.z) / (RC_EDGE - RC_RADIUS);
          if (vn > 0) { p.vx -= (vn * p.x) / (RC_EDGE - RC_RADIUS) * 1.5; p.vz -= (vn * p.z) / (RC_EDGE - RC_RADIUS) * 1.5; }
        }
      }
      if (sim.remote) return;
      const live = list.filter((p) => p.connected);
      for (const [a, b, rv] of collideDiscs(live, RC_RADIUS, { restitution: 1 })) {
        if (a.dashT > 0 && b.dashT <= 0) knock(a, b);
        else if (b.dashT > 0 && a.dashT <= 0) knock(b, a);
        else if (rv < -3) sim.fx.push({ k: 'bump', x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
      }
      // Puntos de la cima
      const tops = live.filter((p) => onTop(p, sim.t));
      for (const p of list) p.top = tops.includes(p);
      const newKing = tops.length === 1 ? tops[0].pid : -1;
      if (newKing !== king) { king = newKing; if (king >= 0) sim.fx.push({ k: 'king', pid: king }); }
      for (const p of tops) {
        p.pts += (tops.length === 1 ? SOLO_RATE : SHARED_RATE / (tops.length - 1)) * dt;
        if (tops.length === 1) p.kingT += dt;
      }
      if (sim.t >= RC_DURATION) sim.done = true;
    },
    action() {},
    results() {
      return rankEntries(list.map((p) => ({ pid: p.pid, score: p.connected ? Math.floor(p.pts) : -1, tie: r3(p.pts) })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, king],
        list.map((p) => [r3(p.x), r3(p.z), r3(p.vx), r3(p.vz), r3(p.face), r3(p.pts), p.dashT > 0 ? 1 : 0, p.connected ? 1 : 0, p.top ? 1 : 0, r3(p.stun)]),
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      if (h[2] !== king) { king = h[2]; if (king >= 0) sim.fx.push({ k: 'king', pid: king }); }
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        p.pts = row[5]; p.connected = !!row[7]; p.top = !!row[8]; p.stun = row[9];
        const remote = { x: row[0], z: row[1], vx: row[2], vz: row[3] };
        if (p.pid === selfPid) {
          reconcile(p, remote, ['x', null, 'z'], { snap: 1.4, blend: 0.18 });
          if (Math.hypot(p.vx - remote.vx, p.vz - remote.vz) > 4) { p.vx = remote.vx; p.vz = remote.vz; }
          return;
        }
        Object.assign(p, remote);
        p.face = row[4];
        p.dashT = row[6] ? DASH_T : 0;
      });
    },
    botInput(pid, rng) {
      const p = P[pid];
      p.mood ??= rng.range(0.3, 1);
      const R = topRadius(sim.t);
      const r = Math.hypot(p.x, p.z);
      // Busca la cima; si hay alguien arriba cerca, a por él
      let target = { x: 0, z: 0 };
      let best = null, bd = 1e9;
      for (const o of list) {
        if (o === p || !o.connected) continue;
        const d = Math.hypot(o.x - p.x, o.z - p.z);
        if (onTop(o, sim.t) && d < bd) { bd = d; best = o; }
      }
      if (best && rng.chance(p.mood)) target = { x: best.x * 0.6, z: best.z * 0.6 };
      // Si la cima está abarrotada, algunos esperan en la ladera a que se peleen
      const crowd = list.filter((o) => o.connected && onTop(o, sim.t)).length;
      if (crowd >= 2 && !onTop(p, sim.t) && p.mood < 0.65) {
        const a = Math.atan2(p.z, p.x);
        target = { x: Math.cos(a) * (R + 2.2), z: Math.sin(a) * (R + 2.2) };
      }
      if (rng.chance(0.01)) p.mood = rng.range(0.3, 1);
      const inp = steer(p, target.x + rng.range(-0.3, 0.3), target.z + rng.range(-0.3, 0.3), 0.5);
      if (r < R * 0.5 && !best) { inp.mx *= 0.3; inp.my *= 0.3; }
      inp.aPress = !!(best && bd < 2.4 && p.dashCd <= 0 && rng.chance(0.08));
      return inp;
    },
    dropPlayer(pid) { if (P[pid]) P[pid].connected = false; },
    hud(pid) {
      const p = P[pid];
      const kname = king === pid ? '👑 ¡Eres el rey!' : king >= 0 ? '👑 Hay rey' : '👑 Sin rey';
      return p ? `${kname} · ${Math.floor(p.pts)} puntos` : kname;
    },
  };
  function knock(from, to) {
    let nx = to.x - from.x, nz = to.z - from.z;
    const d = Math.hypot(nx, nz) || 1;
    nx /= d; nz /= d;
    to.vx += nx * KNOCK; to.vz += nz * KNOCK;
    to.stun = 0.35;
    from.vx *= 0.4; from.vz *= 0.4;
    from.dashT = 0;
    sim.fx.push({ k: 'smash', pid: to.pid, by: from.pid, x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 });
  }
  return sim;
}

export default {
  id: 'reycolina',
  name: 'Rey de la colina',
  icon: '👑',
  kind: 'Caos físico',
  desc: 'Sube a la cima y quédate allí: si estás solo arriba sumas 1 punto por segundo; si compartís la cima, casi nada. La ladera resbala y la cima se encoge. Embiste con [A] para echar a los demás.',
  controls: { move: true, a: 'Embestir', tap: 'Joystick para moverte, A para embestir', keys: 'WASD/flechas para moverte, [A] para embestir' },
  duration: RC_DURATION,
  resultLabel: (e) => (e.score < 0 ? 'Se fue' : `${e.score} ${e.score === 1 ? 'punto' : 'puntos'}`),
  createSim,
  loadView: () => import('./reycolina.view.js'),
};

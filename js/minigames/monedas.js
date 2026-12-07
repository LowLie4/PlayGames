// MONEDAS — recoge más monedas que nadie. Las gemas valen 3.
// Embiste (A) a otro jugador para que suelte monedas.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, moveXZ, collideDiscs, steer, reconcile, syncTime, r3 } from './common.js';

export const MO_DURATION = 40;
export const MO_HALF = 9;
const MAX_COINS = 24, PICK = 0.85;

export function createSim(seed, pids) {
  const rng = makeRng(mixSeed(seed, 'monedas'));
  const P = {};
  const n = pids.length;
  pids.forEach((pid, i) => {
    const a = (i / n) * Math.PI * 2;
    P[pid] = { pid, x: Math.cos(a) * 3, z: Math.sin(a) * 3, vx: 0, vz: 0, face: a + Math.PI, coins: 0, dashT: 0, dashCd: 0, stunT: 0, connected: true };
  });
  const list = pids.map((p) => P[p]);
  let coins = [], nextId = 0, spawnT = 0;
  const spawn = (x, z, v) => coins.push({ id: nextId++, x: r3(clamp(x, -MO_HALF + 0.6, MO_HALF - 0.6)), z: r3(clamp(z, -MO_HALF + 0.6, MO_HALF - 0.6)), v });
  for (let i = 0; i < 10; i++) spawn(rng.range(-8, 8), rng.range(-8, 8), 1);
  const sim = {
    t: 0, done: false, pids, P, fx: [], remote: false,
    get coins() { return coins; },
    step(dt, inputs) {
      if (sim.done) return;
      sim.t += dt;
      if (!sim.remote) {
        spawnT -= dt;
        if (spawnT <= 0) {
          spawnT = 0.32;
          if (coins.length < MAX_COINS) spawn(rng.range(-8.4, 8.4), rng.range(-8.4, 8.4), rng.chance(0.1) ? 3 : 1);
        }
      }
      for (const p of list) {
        const inp = (p.connected && p.stunT <= 0 && inputs[p.pid]) || {};
        p.dashCd = Math.max(0, p.dashCd - dt);
        p.dashT = Math.max(0, p.dashT - dt);
        p.stunT = Math.max(0, p.stunT - dt);
        if (inp.aPress && p.dashCd <= 0) {
          p.vx += Math.sin(p.face) * 10; p.vz += Math.cos(p.face) * 10;
          p.dashT = 0.3; p.dashCd = 1.4;
          sim.fx.push({ k: 'dash', pid: p.pid });
        }
        moveXZ(p, inp, dt, { accel: 34, max: 6.2, friction: 4 });
        if (Math.abs(p.x) > MO_HALF - 0.5) { p.x = Math.sign(p.x) * (MO_HALF - 0.5); p.vx *= -0.5; }
        if (Math.abs(p.z) > MO_HALF - 0.5) { p.z = Math.sign(p.z) * (MO_HALF - 0.5); p.vz *= -0.5; }
      }
      for (const [a, b] of collideDiscs(list.filter((p) => p.connected), 0.55, { restitution: 0.9 })) {
        if (a.dashT > 0 && b.dashT <= 0 && b.stunT <= 0) rob(a, b);
        else if (b.dashT > 0 && a.dashT <= 0 && a.stunT <= 0) rob(b, a);
      }
      if (!sim.remote) {
        for (const p of list) {
          if (!p.connected || p.stunT > 0) continue;
          coins = coins.filter((c) => {
            if (Math.hypot(c.x - p.x, c.z - p.z) > PICK) return true;
            p.coins += c.v;
            sim.fx.push({ k: 'coin', pid: p.pid, v: c.v, x: c.x, z: c.z });
            return false;
          });
        }
      }
      if (sim.t >= MO_DURATION) sim.done = true;
    },
    action() {},
    results() {
      return rankEntries(list.map((p) => ({ pid: p.pid, score: p.connected ? p.coins : 0 })));
    },
    snapshot() {
      const flat = [];
      for (const c of coins) flat.push(c.id, c.x, c.z, c.v);
      return [
        [r3(sim.t), sim.done ? 1 : 0, nextId],
        list.map((p) => [r3(p.x), r3(p.z), r3(p.vx), r3(p.vz), r3(p.face), p.coins, r3(p.dashT), r3(p.dashCd), r3(p.stunT), p.connected ? 1 : 0]),
        flat,
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows, flat] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      nextId = h[2];
      const old = new Set(coins.map((c) => c.id));
      coins = [];
      for (let i = 0; i < flat.length; i += 4) coins.push({ id: flat[i], x: flat[i + 1], z: flat[i + 2], v: flat[i + 3] });
      const now = new Set(coins.map((c) => c.id));
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        if (row[5] > p.coins) sim.fx.push({ k: 'coin', pid: p.pid, v: row[5] - p.coins, x: row[0], z: row[1] });
        p.coins = row[5]; p.connected = !!row[9];
        const remote = { x: row[0], z: row[1] };
        if (p.pid === selfPid) {
          reconcile(p, remote, ['x', null, 'z'], { snap: 1.6, blend: 0.15 });
          if (row[8] > p.stunT) { p.stunT = row[8]; p.vx = row[2]; p.vz = row[3]; }
          return;
        }
        Object.assign(p, remote);
        p.vx = row[2]; p.vz = row[3]; p.face = row[4]; p.dashT = row[6]; p.dashCd = row[7]; p.stunT = row[8];
      });
      sim.fx.push({ k: 'sync', gone: [...old].filter((id) => !now.has(id)).length });
    },
    botInput(pid, rng2) {
      const p = P[pid];
      let best = null, bs = -1e9;
      for (const c of coins) {
        const d = Math.hypot(c.x - p.x, c.z - p.z);
        const sc = c.v * 2.2 - d + (p.botBias ??= rng2.range(-1, 1)) * (c.x > 0 ? 1 : -1);
        if (sc > bs) { bs = sc; best = c; }
      }
      const inp = best ? steer(p, best.x, best.z, 0.2) : { mx: 0, my: 0 };
      for (const o of list) {
        if (o === p || o.coins < 2 || o.stunT > 0) continue;
        const d = Math.hypot(o.x - p.x, o.z - p.z);
        if (d < 2 && rng2.chance(0.06)) { Object.assign(inp, steer(p, o.x, o.z, 0.1)); inp.aPress = true; p.face = Math.atan2(o.x - p.x, o.z - p.z); }
      }
      return inp;
    },
    dropPlayer(pid) { if (P[pid]) P[pid].connected = false; },
    hud(pid) {
      const p = P[pid];
      const leader = Math.max(...list.map((o) => o.coins));
      return p ? `🪙 ${p.coins}` + (leader > p.coins ? ` · líder ${leader}` : ' · ¡vas primero!') : `Líder: ${leader}`;
    },
  };
  function rob(from, to) {
    const lost = Math.min(2, to.coins);
    to.stunT = 0.7;
    let nx = to.x - from.x, nz = to.z - from.z;
    const d = Math.hypot(nx, nz) || 1;
    to.vx += (nx / d) * 6; to.vz += (nz / d) * 6;
    from.dashT = 0;
    if (!sim.remote && lost > 0) {
      to.coins -= lost;
      for (let i = 0; i < lost; i++) {
        const a = rng.range(0, Math.PI * 2);
        spawn(to.x + Math.cos(a) * 1.8, to.z + Math.sin(a) * 1.8, 1);
      }
    }
    sim.fx.push({ k: 'rob', pid: to.pid, by: from.pid, lost, x: to.x, z: to.z });
  }
  return sim;
}

export default {
  id: 'monedas',
  name: 'Monedas',
  icon: '🪙',
  kind: 'Habilidad',
  desc: 'Recoge todas las monedas que puedas (las gemas valen 3). Embiste a los demás para que suelten las suyas.',
  controls: { move: true, a: 'Embestir', keys: 'WASD/flechas para moverte, ESPACIO para embestir' },
  duration: MO_DURATION,
  resultLabel: (e) => `${e.score} ${e.score === 1 ? 'moneda' : 'monedas'}`,
  createSim,
  loadView: () => import('./monedas.view.js'),
};

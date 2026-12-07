// BALDOSAS — si te quedas quieto sobre una baldosa, se agrieta y cae. ¡No te pares!
// Salta para cruzar huecos. Además se desmoronan solas, cada vez más deprisa. Último en pie gana.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { moveXZ, collideDiscs, steer, reconcile, syncTime, r3 } from './common.js';

export const BD_N = 11;
export const BD_SIZE = 1.6;
export const BD_HALF = (BD_N * BD_SIZE) / 2;
export const BD_CRACK = 1.0; // s desde que se agrieta hasta que cae
export const BD_WEAR = 0.45; // s encima de una baldosa hasta que se agrieta
export const BD_DURATION = 45;
export const BD_GRACE = 3; // s iniciales sin desgaste
const HOP = 0.6, HOP_CD = 0.8;

export const tileIndex = (x, z) => {
  const i = Math.floor((x + BD_HALF) / BD_SIZE), j = Math.floor((z + BD_HALF) / BD_SIZE);
  return i < 0 || j < 0 || i >= BD_N || j >= BD_N ? -1 : j * BD_N + i;
};
export const tileCenter = (k) => ({ x: (k % BD_N) * BD_SIZE - BD_HALF + BD_SIZE / 2, z: Math.floor(k / BD_N) * BD_SIZE - BD_HALF + BD_SIZE / 2 });

/** Orden y momentos en que las baldosas se desmoronan solas. */
export function crumblePlan(seed) {
  const rng = makeRng(mixSeed(seed, 'baldosas'));
  const order = rng.shuffle([...Array(BD_N * BD_N).keys()]);
  const times = [];
  let t = 7;
  for (let k = 0; k < order.length; k++) { times.push(r3(t)); t += Math.max(0.22, 1.3 - k * 0.025); }
  return { order, times };
}

export function createSim(seed, pids) {
  const plan = crumblePlan(seed);
  const tiles = new Array(BD_N * BD_N).fill(0); // 0 firme, >0 agrietándose (s), -1 caída
  const wear = new Array(BD_N * BD_N).fill(0); // tiempo pisada (solo para agrietar)
  const P = {};
  const n = pids.length;
  pids.forEach((pid, i) => {
    const a = (i / n) * Math.PI * 2 + 0.4;
    const rr = n > 1 ? 4.5 : 0;
    P[pid] = { pid, x: Math.cos(a) * rr, z: Math.sin(a) * rr, vx: 0, vz: 0, y: 0, vy: 0, alive: true, elimT: -1, face: 0, hopT: 0, hopCd: 0, connected: true };
  });
  const list = pids.map((p) => P[p]);
  let crumbleK = 0;
  const sim = {
    t: 0, done: false, pids, P, tiles, fx: [], remote: false,
    step(dt, inputs) {
      if (sim.done) return;
      sim.t += dt;
      for (let k = 0; k < tiles.length; k++) {
        if (wear[k] > 0) wear[k] = Math.max(0, wear[k] - dt * 0.25);
        if (tiles[k] > 0) {
          tiles[k] += dt;
          if (tiles[k] >= BD_CRACK) { tiles[k] = -1; sim.fx.push({ k: 'tile', tile: k }); }
        }
      }
      if (!sim.remote) {
        while (crumbleK < plan.order.length && plan.times[crumbleK] <= sim.t) {
          const k = plan.order[crumbleK++];
          if (tiles[k] === 0) tiles[k] = 0.001;
        }
      }
      for (const p of list) {
        if (!p.alive) {
          p.vy -= 25 * dt; p.y += p.vy * dt; p.x += p.vx * dt * 0.3; p.z += p.vz * dt * 0.3;
          continue;
        }
        const inp = (p.connected && inputs[p.pid]) || {};
        p.hopCd = Math.max(0, p.hopCd - dt);
        if (inp.aPress && p.hopT <= 0 && p.hopCd <= 0) { p.hopT = HOP; p.hopCd = HOP_CD; sim.fx.push({ k: 'hop', pid: p.pid }); }
        moveXZ(p, inp, dt, { accel: p.hopT > 0 ? 14 : 30, max: p.hopT > 0 ? 7 : 5.4, friction: p.hopT > 0 ? 0.5 : 5 });
        if (p.hopT > 0) {
          p.hopT = Math.max(0, p.hopT - dt);
          const u = 1 - p.hopT / HOP;
          p.y = 4 * 1.1 * u * (1 - u);
        } else p.y = 0;
      }
      collideDiscs(list.filter((p) => p.alive && p.hopT <= 0), 0.5, { restitution: 0.9 });
      for (const p of list) {
        if (!p.alive || p.hopT > 0) continue;
        const k = tileIndex(p.x, p.z);
        if (k < 0 || tiles[k] < 0) {
          p.alive = false; p.elimT = r3(sim.t); p.vy = 0;
          sim.fx.push({ k: 'fall', pid: p.pid });
        } else if (tiles[k] === 0 && sim.t > BD_GRACE) {
          wear[k] += dt;
          if (wear[k] >= BD_WEAR) { tiles[k] = 0.001; sim.fx.push({ k: 'crack', tile: k }); }
        }
      }
      const left = list.filter((p) => p.alive && p.connected);
      if ((n > 1 && left.length <= 1) || left.length === 0 || sim.t >= BD_DURATION) sim.done = true;
    },
    action() {},
    results() {
      return rankEntries(list.map((p) => ({ pid: p.pid, score: p.alive && p.connected ? 999 : Math.max(0, p.elimT) })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, crumbleK],
        list.map((p) => [r3(p.x), r3(p.z), r3(p.vx), r3(p.vz), p.alive ? 1 : 0, p.elimT, r3(p.y), r3(p.face), r3(p.hopT), p.connected ? 1 : 0]),
        tiles.map((v) => (v < 0 ? -1 : Math.round(v * 100) / 100)),
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows, tl] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      crumbleK = h[2];
      tl.forEach((v, k) => {
        if (v < 0 && tiles[k] >= 0) sim.fx.push({ k: 'tile', tile: k });
        if (v < 0 || tiles[k] <= 0 || v > tiles[k]) tiles[k] = v;
      });
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        const was = p.alive;
        p.alive = !!row[4]; p.elimT = row[5]; p.connected = !!row[9];
        if (was && !p.alive) sim.fx.push({ k: 'fall', pid: p.pid });
        const remote = { x: row[0], z: row[1] };
        if (p.pid === selfPid && p.alive) { reconcile(p, remote, ['x', null, 'z'], { snap: 1.5, blend: 0.15 }); return; }
        p.x = remote.x; p.z = remote.z; p.vx = row[2]; p.vz = row[3]; p.y = row[6]; p.face = row[7]; p.hopT = row[8];
      });
    },
    botInput(pid, rng) {
      const p = P[pid];
      if (!p.alive) return {};
      const here = tileIndex(p.x, p.z);
      const firm = (k) => k >= 0 && tiles[k] === 0;
      const tc = p.botTarget != null && p.botTarget >= 0 ? tileCenter(p.botTarget) : null;
      const arrived = tc && Math.hypot(tc.x - p.x, tc.z - p.z) < 0.45;
      if (p.botTarget == null || p.botTarget < 0 || !firm(p.botTarget) || arrived || p.botTarget === here) {
        // Elegir una baldosa firme cercana con muchas vecinas firmes; si el camino cruza
        // huecos, solo si está a distancia de salto.
        let best = -1, bs = -1e9, bestHop = false;
        for (let k = 0; k < tiles.length; k++) {
          if (!firm(k) || k === here) continue;
          const c = tileCenter(k);
          const d = Math.hypot(c.x - p.x, c.z - p.z);
          if (d > 4.5) continue;
          let bad = 0;
          for (let u = 0.12; u < 1; u += 0.12) {
            const kk = tileIndex(p.x + (c.x - p.x) * u, p.z + (c.z - p.z) * u);
            if (kk !== here && kk !== k && !firm(kk)) bad++;
          }
          if (bad && d > 3.2) continue;
          let nb = 0;
          for (const [a2, b2] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (firm(tileIndex(c.x + a2 * BD_SIZE, c.z + b2 * BD_SIZE))) nb++;
          const sc = nb * 1.4 - d * 0.6 - bad * 1.5 - Math.hypot(c.x, c.z) * 0.1 + rng.next() * (p.botNoise ??= rng.range(0.6, 2.4));
          if (sc > bs) { bs = sc; best = k; bestHop = bad > 0; }
        }
        p.botTarget = best;
        p.botHop = bestHop;
      }
      if (p.botTarget < 0) return { mx: 0, my: 0, aPress: p.hopCd <= 0 };
      const c = tileCenter(p.botTarget);
      const inp = steer(p, c.x, c.z, 0.25);
      const ahead = tileIndex(p.x + inp.mx * 0.75, p.z + inp.my * 0.75);
      let danger = false;
      for (const dd of [0.35, 0.7, 1]) {
        const kk = tileIndex(p.x + inp.mx * dd, p.z + inp.my * dd);
        if (kk !== here && (kk < 0 || tiles[kk] < 0 || tiles[kk] > 0.6)) danger = true;
      }
      if (danger && p.hopT <= 0) {
        if (p.hopCd <= 0) inp.aPress = true;
        else { inp.mx = 0; inp.my = 0; }
      }
      return inp;
    },
    dropPlayer(pid) {
      const p = P[pid];
      if (!p) return;
      p.connected = false;
      if (p.alive) { p.alive = false; p.elimT = r3(sim.t); }
    },
    hud(pid) {
      const vivos = list.filter((p) => p.alive).length;
      return `En pie: ${vivos}/${n}` + (P[pid] && !P[pid].alive ? ' · ¡FUERA!' : ' · ¡No te pares!');
    },
  };
  return sim;
}

export default {
  id: 'baldosas',
  name: 'Baldosas',
  icon: '🟨',
  kind: 'Habilidad',
  desc: 'Si te quedas quieto sobre una baldosa, se agrieta y se cae. ¡No te pares! Salta los huecos. Último en pie gana.',
  controls: { move: true, a: 'Saltar', keys: 'WASD/flechas para moverte, ESPACIO para saltar' },
  duration: BD_DURATION,
  resultLabel: (e) => (e.score >= 999 ? '¡Aguantó en pie!' : `Cayó a los ${Math.round(e.score)} s`),
  createSim,
  loadView: () => import('./baldosas.view.js'),
};

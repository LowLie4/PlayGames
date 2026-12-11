// LINTERNA — laberinto a oscuras. Cada uno lleva su linterna y busca las llaves que brillan
// de vez en cuando; quien llega primero se la queda. Las doradas valen 3. Con A haces un
// destello: ves más durante un momento y deslumbras a quien tengas delante.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, moveXZ, collideDiscs, reconcile, syncTime, steer, r3 } from './common.js';

export const LI_DURATION = 45;
export const LI_W = 17, LI_H = 13, LI_CELL = 2;
export const LI_KEYS = 40, LI_ACTIVE = 3;
export const LI_R = 0.42;
export const LI_FLASH = 0.6, LI_FLASH_CD = 5, LI_DAZZLE = 1.3;
const MAX = 5, MAX_DAZZLED = 1.8;

const idx = (x, y) => y * LI_W + x;
/** Centro en el mundo de la casilla (x, y). */
export const cellPos = (x, y) => [(x - (LI_W - 1) / 2) * LI_CELL, (y - (LI_H - 1) / 2) * LI_CELL];
/** Casilla en la que cae el punto del mundo (wx, wz). */
export const cellOf = (wx, wz) => [Math.round(wx / LI_CELL + (LI_W - 1) / 2), Math.round(wz / LI_CELL + (LI_H - 1) / 2)];
export const STARTS = [[1, 1], [15, 11], [15, 1], [1, 11], [7, 1], [9, 11], [1, 7], [15, 5]];

/** Laberinto con algunos bucles: grid[idx] = 1 muro, 0 pasillo. */
export function linternaMaze(seed) {
  const rng = makeRng(mixSeed(seed, 'linterna'));
  const g = new Uint8Array(LI_W * LI_H).fill(1);
  const stack = [[1, 1]];
  g[idx(1, 1)] = 0;
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const dirs = [[2, 0], [-2, 0], [0, 2], [0, -2]].filter(([dx, dy]) => {
      const nx = x + dx, ny = y + dy;
      return nx > 0 && ny > 0 && nx < LI_W - 1 && ny < LI_H - 1 && g[idx(nx, ny)];
    });
    if (!dirs.length) { stack.pop(); continue; }
    const [dx, dy] = rng.pick(dirs);
    g[idx(x + dx / 2, y + dy / 2)] = 0;
    g[idx(x + dx, y + dy)] = 0;
    stack.push([x + dx, y + dy]);
  }
  // Abrir huecos para que haya varios caminos (si no, es demasiado lineal)
  for (let y = 1; y < LI_H - 1; y++) for (let x = 1; x < LI_W - 1; x++) {
    if (!g[idx(x, y)]) continue;
    const h = !g[idx(x - 1, y)] && !g[idx(x + 1, y)] && g[idx(x, y - 1)] && g[idx(x, y + 1)];
    const v = !g[idx(x, y - 1)] && !g[idx(x, y + 1)] && g[idx(x - 1, y)] && g[idx(x + 1, y)];
    if ((h || v) && rng.chance(0.2)) g[idx(x, y)] = 0;
  }
  return g;
}

/** Orden de aparición de las llaves: [{x, y, gold}] */
export function linternaKeys(seed, grid) {
  const rng = makeRng(mixSeed(seed, 'linterna-llaves'));
  const free = [];
  for (let y = 1; y < LI_H - 1; y++) for (let x = 1; x < LI_W - 1; x++) {
    if (!grid[idx(x, y)] && !STARTS.some(([sx, sy]) => sx === x && sy === y)) free.push([x, y]);
  }
  const keys = [];
  while (keys.length < LI_KEYS) {
    const [x, y] = rng.pick(free);
    // Separadas de las que pueden estar a la vez a la vista
    if (keys.slice(-LI_ACTIVE - 1).some((k) => Math.abs(k.x - x) + Math.abs(k.y - y) < 4)) continue;
    keys.push({ x, y, gold: rng.chance(0.15) });
  }
  return keys;
}

export const isWall = (grid, x, y) => x < 0 || y < 0 || x >= LI_W || y >= LI_H || grid[idx(x, y)] === 1;

/** Empuja un disco fuera de los muros cercanos. */
export function collideWalls(grid, p, r = LI_R) {
  const [cx, cy] = cellOf(p.x, p.z);
  const h = LI_CELL / 2;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const x = cx + dx, y = cy + dy;
    if (!isWall(grid, x, y)) continue;
    const [wx, wz] = cellPos(x, y);
    const qx = clamp(p.x, wx - h, wx + h), qz = clamp(p.z, wz - h, wz + h);
    let nx = p.x - qx, nz = p.z - qz;
    const d = Math.hypot(nx, nz);
    if (d >= r) continue;
    if (d < 1e-6) {
      // Dentro del bloque: salir por el lado más cercano
      const ox = p.x - wx, oz = p.z - wz;
      if (Math.abs(ox) > Math.abs(oz)) { p.x = wx + Math.sign(ox || 1) * (h + r); p.vx = 0; } else { p.z = wz + Math.sign(oz || 1) * (h + r); p.vz = 0; }
      continue;
    }
    nx /= d; nz /= d;
    p.x += nx * (r - d); p.z += nz * (r - d);
    const vn = p.vx * nx + p.vz * nz;
    if (vn < 0) { p.vx -= vn * nx; p.vz -= vn * nz; }
  }
}

/** Distancias (en casillas) desde (tx, ty) a todo el laberinto. */
export function bfs(grid, tx, ty) {
  const dist = new Int16Array(LI_W * LI_H).fill(-1);
  const q = [tx, ty];
  dist[idx(tx, ty)] = 0;
  for (let i = 0; i < q.length; i += 2) {
    const x = q[i], y = q[i + 1], d = dist[idx(x, y)];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (isWall(grid, nx, ny) || dist[idx(nx, ny)] >= 0) continue;
      dist[idx(nx, ny)] = d + 1;
      q.push(nx, ny);
    }
  }
  return dist;
}

export function createSim(seed, pids) {
  const grid = linternaMaze(seed);
  const keys = linternaKeys(seed, grid);
  const taken = new Array(LI_KEYS).fill(-1); // índice del jugador que la cogió
  const shownAt = new Array(LI_KEYS).fill(0); // momento en que apareció
  const P = {};
  pids.forEach((pid, i) => {
    const [sx, sy] = STARTS[i % STARTS.length];
    const [x, z] = cellPos(sx, sy);
    P[pid] = { pid, i, x, z, vx: 0, vz: 0, face: 0, score: 0, keys: 0, flash: 0, cd: 0, dazzle: 0, connected: true };
  });
  const list = pids.map((p) => P[p]);
  const distCache = new Map();
  const sim = {
    t: 0, done: false, pids, P, grid, keys, taken, fx: [], remote: false,
    /** Índices de las llaves a la vista (las primeras LI_ACTIVE sin coger). */
    active() {
      const out = [];
      for (let k = 0; k < LI_KEYS && out.length < LI_ACTIVE; k++) if (taken[k] < 0) out.push(k);
      return out;
    },
    shownAt,
    step(dt, inputs) {
      if (sim.done) return;
      sim.t += dt;
      for (const p of list) {
        if (!p.connected) continue;
        p.flash = Math.max(0, p.flash - dt);
        p.cd = Math.max(0, p.cd - dt);
        p.dazzle = Math.max(0, p.dazzle - dt);
        const inp = inputs[p.pid] || {};
        moveXZ(p, inp, dt, { accel: 38, max: p.dazzle > 0 ? MAX_DAZZLED : MAX, friction: 8 });
        if (inp.aPress && p.cd <= 0) {
          p.flash = LI_FLASH; p.cd = LI_FLASH_CD;
          sim.fx.push({ k: 'flash', pid: p.pid });
          if (!sim.remote) dazzleFrom(p);
        }
      }
      const on = list.filter((p) => p.connected);
      collideDiscs(on, LI_R, { restitution: 0.3 });
      for (const p of on) collideWalls(grid, p);
      if (!sim.remote) {
        for (const k of sim.active()) {
          const [kx, kz] = cellPos(keys[k].x, keys[k].y);
          let best = null, bd = 0.85;
          for (const p of on) { const d = Math.hypot(p.x - kx, p.z - kz); if (d < bd) { bd = d; best = p; } }
          if (!best) continue;
          take(k, best);
        }
      }
      if (sim.t >= LI_DURATION) sim.done = true;
    },
    action() {},
    results() {
      return rankEntries(list.map((p) => ({ pid: p.pid, score: p.score, tie: p.keys })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0],
        list.map((p) => [r3(p.x), r3(p.z), r3(p.vx), r3(p.vz), r3(p.face), p.score, p.keys, r3(p.flash), r3(p.cd), r3(p.dazzle), p.connected ? 1 : 0]),
        taken.slice(),
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows, tk] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      if (Array.isArray(tk)) tk.forEach((who, k) => {
        if (who >= 0 && taken[k] < 0) {
          taken[k] = who;
          const p = list[who];
          if (p) sim.fx.push({ k: 'key', key: k, pid: p.pid, gold: keys[k].gold });
          markShown();
        }
      });
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        p.score = row[5]; p.keys = row[6]; p.connected = !!row[10];
        if (row[9] > p.dazzle + 0.3) { p.dazzle = row[9]; if (p.pid === selfPid) sim.fx.push({ k: 'dazzled', pid: p.pid }); }
        if (p.pid === selfPid) { reconcile(p, { x: row[0], z: row[1] }, ['x', null, 'z'], { snap: 1.4, blend: 0.15 }); return; }
        if (row[7] > p.flash + 0.2) sim.fx.push({ k: 'flash', pid: p.pid });
        p.x = row[0]; p.z = row[1]; p.vx = row[2]; p.vz = row[3]; p.face = row[4];
        p.flash = row[7]; p.cd = row[8]; p.dazzle = row[9];
      });
    },
    botInput(pid, rng) {
      const p = P[pid];
      p.skill ??= rng.range(0.7, 0.95);
      p.react ??= rng.range(0.5, 1.4);
      const [cx, cy] = cellOf(p.x, p.z);
      // Elegir la llave más cercana por el laberinto (las recién aparecidas tardan en "verse")
      let best = -1, bd = 1e9;
      for (const k of sim.active()) {
        if (sim.t - shownAt[k] < p.react) continue;
        const raw = distTo(k)[idx(cx, cy)];
        if (raw < 0) continue;
        const d = raw - (p.fav === k ? 2 : 0);
        if (d < bd) { bd = d; best = k; }
      }
      if (best < 0) return steer(p, p.x, p.z);
      p.fav = best;
      const dist = distTo(best);
      const key = keys[best];
      let tx, tz;
      if (cx === key.x && cy === key.y) [tx, tz] = cellPos(key.x, key.y);
      else {
        let nb = null, nd = dist[idx(cx, cy)];
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const d = isWall(grid, cx + dx, cy + dy) ? -1 : dist[idx(cx + dx, cy + dy)];
          if (d >= 0 && d < nd) { nd = d; nb = [cx + dx, cy + dy]; }
        }
        if (!nb) [tx, tz] = cellPos(cx, cy);
        else [tx, tz] = cellPos(nb[0], nb[1]);
      }
      const inp = steer(p, tx, tz, 0.4);
      // Si viene alguien de frente por el pasillo, apartarse hacia la derecha (los dos se cruzan)
      for (const o of list) {
        if (o === p || !o.connected) continue;
        const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz);
        if (d < 1.4 && dx * inp.mx + dz * inp.my > 0.3 * d) { const mx = inp.mx; inp.mx -= inp.my * 0.7; inp.my += mx * 0.7; break; }
      }
      inp.mx *= p.skill; inp.my *= p.skill;
      // Deslumbrar si hay alguien justo delante
      if (p.cd <= 0 && list.some((o) => o !== p && o.connected && inFront(p, o)) && rng.chance(0.012)) inp.aPress = true;
      return inp;
    },
    dropPlayer(pid) { if (P[pid]) P[pid].connected = false; },
    hud(pid) {
      const p = P[pid];
      const leader = Math.max(...list.map((o) => o.score));
      return p ? `🔑 ${p.score} puntos` + (leader > p.score ? ` · líder ${leader}` : ' · ¡vas primero!') : `Líder: ${leader}`;
    },
  };
  function distTo(k) {
    let d = distCache.get(k);
    if (!d) { d = bfs(grid, keys[k].x, keys[k].y); distCache.set(k, d); }
    return d;
  }
  function markShown() {
    for (const k of sim.active()) if (!shownAt[k]) shownAt[k] = sim.t || 0.001;
  }
  function inFront(p, o) {
    const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz);
    if (d > 4 || d < 0.01) return false;
    let da = Math.atan2(dx, dz) - p.face;
    da = Math.atan2(Math.sin(da), Math.cos(da));
    return Math.abs(da) < 0.6;
  }
  function dazzleFrom(p) {
    for (const o of list) {
      if (o === p || !o.connected || !inFront(p, o)) continue;
      o.dazzle = LI_DAZZLE;
      sim.fx.push({ k: 'dazzled', pid: o.pid, by: p.pid });
    }
  }
  function take(k, p) {
    taken[k] = p.i;
    p.keys++;
    p.score += keys[k].gold ? 3 : 1;
    sim.fx.push({ k: 'key', key: k, pid: p.pid, gold: keys[k].gold });
    markShown();
  }
  markShown();
  return sim;
}

export default {
  id: 'linterna',
  name: 'Linterna',
  icon: '🔦',
  kind: 'Exploración',
  desc: 'Laberinto a oscuras: busca con tu linterna las llaves que brillan y cógelas antes que nadie. Las doradas valen 3. Con [A] haces un destello que deslumbra a quien tengas delante.',
  controls: { move: true, a: 'Destello', keys: 'WASD/flechas para moverte, ESPACIO para hacer un destello' },
  duration: LI_DURATION,
  music: false,
  resultLabel: (e) => `${e.score} ${e.score === 1 ? 'punto' : 'puntos'}`,
  createSim,
  loadView: () => import('./linterna.view.js'),
};

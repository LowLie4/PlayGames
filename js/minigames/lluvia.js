// LLUVIA — del cielo caen sandías, yunques y rocas. Su sombra avisa de dónde caerán.
// Tienes dos vidas; esquiva (y usa el acelerón) para aguantar más que nadie.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, moveXZ, collideDiscs, reconcile, syncTime, steer, r3 } from './common.js';

export const LL_DURATION = 45;
export const LL_R = 8;
export const LL_WARN = 1.2; // segundos de aviso (sombra) al principio; luego baja hasta 0.75
export const LL_LIVES = 2;
export const LL_INVULN = 1.6;
// tipo: radio del impacto
export const KINDS = [
  { name: 'sandía', r: 0.95 },
  { name: 'yunque', r: 1.35 },
  { name: 'roca', r: 1.9 },
];

/** Plan de caídas: [{t, x, z, kind}] ordenado por instante de impacto. */
export function lluviaPlan(seed) {
  const rng = makeRng(mixSeed(seed, 'lluvia'));
  const drops = [];
  let t = 2.2;
  const add = (tt, x, z, kind) => {
    const d = Math.hypot(x, z), lim = LL_R - 0.3;
    if (d > lim) { x *= lim / d; z *= lim / d; }
    drops.push({ t: r3(tt), x: r3(x), z: r3(z), kind, w: r3(LL_WARN - 0.45 * Math.min(1, tt / LL_DURATION)) });
  };
  while (t < LL_DURATION - 1) {
    const k = t / LL_DURATION;
    const roll = rng.next();
    if (k > 0.18 && roll < 0.14) {
      // Anillo: caídas en círculo alrededor de un punto (hay que salir por el hueco)
      const cx = rng.range(-4, 4), cz = rng.range(-4, 4), n = 6, gap = rng.int(0, n - 1), rr = 2.6;
      for (let i = 0; i < n; i++) if (i !== gap) add(t + i * 0.05, cx + Math.cos((i / n) * 6.283) * rr, cz + Math.sin((i / n) * 6.283) * rr, 0);
      t += 0.9;
    } else if (k > 0.4 && roll < 0.26) {
      // Línea que barre el escenario
      const a = rng.range(0, Math.PI), n = 7, off = rng.range(-3, 3);
      for (let i = 0; i < n; i++) {
        const s = (i - (n - 1) / 2) * 2.2;
        add(t + i * 0.12, Math.cos(a) * s - Math.sin(a) * off, Math.sin(a) * s + Math.cos(a) * off, 1);
      }
      t += 1.0;
    } else {
      const kind = k > 0.25 && rng.chance(0.25) ? 2 : rng.chance(0.45) ? 1 : 0;
      const a = rng.range(0, Math.PI * 2), d = Math.sqrt(rng.next()) * LL_R;
      add(t, Math.cos(a) * d, Math.sin(a) * d, kind);
      t += Math.max(0.13, 0.8 - k * 0.8) * rng.range(0.7, 1.2);
    }
  }
  drops.sort((a, b) => a.t - b.t);
  drops.forEach((d, i) => (d.id = i));
  return drops;
}

export function createSim(seed, pids) {
  const drops = lluviaPlan(seed);
  const P = {};
  const n = pids.length;
  pids.forEach((pid, i) => {
    const a = (i / n) * Math.PI * 2;
    P[pid] = { pid, x: Math.cos(a) * 3, z: Math.sin(a) * 3, vx: 0, vz: 0, face: a + Math.PI, lives: LL_LIVES, out: false, outT: 0, inv: 0, dashT: 0, dashCd: 0, connected: true, active: true };
  });
  const list = pids.map((p) => P[p]);
  let next = 0; // siguiente caída por resolver
  let endT = -1;
  const sim = {
    t: 0, done: false, pids, P, drops, fx: [], remote: false,
    step(dt, inputs) {
      if (sim.done) return;
      sim.t += dt;
      for (const p of list) {
        if (p.out || !p.connected) continue;
        const inp = inputs[p.pid] || {};
        p.inv = Math.max(0, p.inv - dt);
        p.dashT = Math.max(0, p.dashT - dt);
        p.dashCd = Math.max(0, p.dashCd - dt);
        if (inp.aPress && p.dashCd <= 0) {
          const m = Math.hypot(inp.mx || 0, inp.my || 0);
          const fx = m > 0.2 ? inp.mx / m : Math.sin(p.face), fz = m > 0.2 ? inp.my / m : Math.cos(p.face);
          p.vx += fx * 11; p.vz += fz * 11;
          p.dashT = 0.25; p.dashCd = 1.6;
          sim.fx.push({ k: 'dash', pid: p.pid });
        }
        moveXZ(p, inp, dt, { accel: 36, max: 6.4, friction: 5 });
        const d = Math.hypot(p.x, p.z), lim = LL_R - 0.45;
        if (d > lim) { p.x *= lim / d; p.z *= lim / d; p.vx *= 0.3; p.vz *= 0.3; }
      }
      collideDiscs(list.filter((p) => !p.out && p.connected), 0.5, { restitution: 0.6 });
      // Impactos
      while (next < drops.length && drops[next].t <= sim.t) {
        const dr = drops[next++];
        const R = KINDS[dr.kind].r;
        sim.fx.push({ k: 'impact', id: dr.id });
        if (sim.remote) continue;
        for (const p of list) {
          if (p.out || !p.connected || p.inv > 0) continue;
          const dx = p.x - dr.x, dz = p.z - dr.z, dd = Math.hypot(dx, dz);
          if (dd > R + 0.35) continue;
          p.lives--;
          p.inv = LL_INVULN;
          const k = 7 / (dd || 1);
          p.vx += dx * k; p.vz += dz * k;
          sim.fx.push({ k: 'hit', pid: p.pid, lives: p.lives });
          if (p.lives <= 0) { p.out = true; p.outT = r3(sim.t); sim.fx.push({ k: 'out', pid: p.pid }); }
        }
      }
      if (!sim.remote) {
        const alive = list.filter((p) => !p.out && p.connected).length;
        if (n > 1 && alive <= 1 && endT < 0) endT = sim.t + 1.2;
        if (n <= 1 && alive === 0 && endT < 0) endT = sim.t + 1.2;
        if ((endT >= 0 && sim.t >= endT) || sim.t >= LL_DURATION) sim.done = true;
      }
    },
    action() {},
    results() {
      return rankEntries(list.map((p) => ({
        pid: p.pid,
        score: !p.connected ? -1 : p.out ? p.outT : LL_DURATION + p.lives,
        tie: p.lives,
      })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0],
        list.map((p) => [r3(p.x), r3(p.z), r3(p.vx), r3(p.vz), r3(p.face), p.lives, p.out ? 1 : 0, r3(p.outT), r3(p.inv), r3(p.dashCd), p.connected ? 1 : 0]),
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      // Si el reloj saltó, saltamos las caídas ya pasadas sin efectos
      while (next < drops.length && drops[next].t < sim.t - 0.5) next++;
      sim.done = !!h[1];
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        if (row[5] < p.lives) sim.fx.push({ k: 'hit', pid: p.pid, lives: row[5] });
        if (row[6] && !p.out) sim.fx.push({ k: 'out', pid: p.pid });
        p.lives = row[5]; p.out = !!row[6]; p.outT = row[7]; p.inv = row[8]; p.connected = !!row[10];
        const remote = { x: row[0], z: row[1] };
        if (p.pid === selfPid && !p.out) {
          const err = reconcile(p, remote, ['x', null, 'z'], { snap: 1.8, blend: 0.12 });
          if (err > 1.8) { p.vx = row[2]; p.vz = row[3]; }
          return;
        }
        Object.assign(p, remote);
        p.vx = row[2]; p.vz = row[3]; p.face = row[4]; p.dashCd = row[9];
      });
    },
    botInput(pid, rng) {
      const p = P[pid];
      if (p.out) return {};
      p.react ??= rng.range(0.35, 0.7);
      p.wx ??= 0; p.wz ??= 0;
      // Peligros visibles (la sombra lleva un rato a la vista)
      let ax = 0, az = 0, urgent = false;
      for (let i = next; i < drops.length && drops[i].t < sim.t + LL_WARN; i++) {
        const dr = drops[i];
        if (dr.t - dr.w + p.react > sim.t) continue;
        const R = KINDS[dr.kind].r + 0.9;
        const dx = p.x - dr.x, dz = p.z - dr.z, d = Math.hypot(dx, dz);
        if (d < R) {
          const w = (R - d) / R + 0.3;
          ax += (dx / (d || 1)) * w; az += (dz / (d || 1)) * w;
          if (dr.t - sim.t < 0.45) urgent = true;
        }
      }
      // Tendencia a volver hacia dentro
      const dc = Math.hypot(p.x, p.z);
      if (dc > LL_R - 2) { ax -= (p.x / dc) * 0.6; az -= (p.z / dc) * 0.6; }
      if (Math.hypot(ax, az) < 0.05) {
        if (rng.chance(0.02)) { p.wx = rng.range(-5, 5); p.wz = rng.range(-5, 5); }
        return steer(p, p.wx, p.wz, 1.2);
      }
      const m = Math.hypot(ax, az);
      return { mx: ax / m, my: az / m, aPress: urgent && rng.chance(0.25) };
    },
    dropPlayer(pid) { if (P[pid]) { P[pid].connected = false; } },
    hud(pid) {
      const p = P[pid];
      const alive = list.filter((o) => !o.out && o.connected).length;
      if (!p) return `Quedan ${alive}`;
      return (p.out ? '💥 Eliminado' : '❤️'.repeat(p.lives)) + ` · quedan ${alive}`;
    },
  };
  return sim;
}

export default {
  id: 'lluvia',
  name: 'Lluvia de cosas',
  icon: '🍉',
  kind: 'Esquivar',
  desc: 'Del cielo caen sandías, yunques y rocas. Mira las sombras y apártate. Dos golpes y fuera: aguanta más que nadie.',
  controls: { move: true, a: 'Acelerón', keys: 'WASD/flechas para moverte, ESPACIO para el acelerón' },
  duration: LL_DURATION,
  resultLabel: (e) => (e.score > LL_DURATION ? `¡Aguantó! ${'❤️'.repeat(e.tie)}` : e.score < 0 ? 'Se fue' : `${Math.round(e.score)} s`),
  createSim,
  loadView: () => import('./lluvia.view.js'),
};

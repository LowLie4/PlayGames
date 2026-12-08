// ESQUIVA EL PÉNDULO — un pasillo con hachas de goma gigantes que barren de lado a lado.
// Cruza hasta la meta sin que te den: si te pillan, sales despedido hacia atrás. Pasar justo
// después (o justo antes) de que barra el hacha es un «¡por los pelos!» y desempata.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, reconcile, syncTime, r3 } from './common.js';

export const PE_DURATION = 60;
export const PE_START = 16;
export const PE_GOAL = -36;
export const PE_LAST = 10; // segundos que quedan cuando llega el primero
export const PE_HALF = 3.2; // medio ancho del pasillo
export const PIV_Y = 7.5, ARM = 6.8; // altura del eje y largo del brazo
export const HIT_Z = 0.6, HIT_X = 1.1, HIT_Y = 1.9; // caja de golpe
export const NEAR_X = 2.4, NEAR_Y = 2.8; // «por los pelos»
export const SPEED = 4.2, ACCEL = 18;
export const KNOCK = 2.6, STUN = 0.9, SAFE = 1.3;

/** Péndulos: {z, A (amplitud), w (vel. angular), ph}. Cada vez más rápidos. */
export function pendulosPlan(seed) {
  const rng = makeRng(mixSeed(seed, 'pendulos'));
  const out = [];
  const N = 9;
  for (let k = 0; k < N; k++) {
    const period = 3.3 - (k / (N - 1)) * 1.2 + rng.range(-0.2, 0.2);
    out.push({ z: r3(PE_START - 5 - k * 5.4), A: r3(rng.range(0.9, 1.05)), w: r3((Math.PI * 2) / period), ph: r3(rng.range(0, Math.PI * 2)) });
  }
  return out;
}

/** Hacha del péndulo en t: ángulo, x y altura de su centro. */
export function bladeAt(pd, t) {
  const th = pd.A * Math.sin(pd.w * t + pd.ph);
  return { th, bx: ARM * Math.sin(th), by: PIV_Y - ARM * Math.cos(th), dir: Math.cos(pd.w * t + pd.ph) >= 0 ? 1 : -1 };
}

/** ¿El hacha k golpea a alguien en (x, z) en el instante t? */
export function hits(pd, x, z, t) {
  if (Math.abs(z - pd.z) > HIT_Z) return false;
  const b = bladeAt(pd, t);
  return b.by < HIT_Y && Math.abs(b.bx - x) < HIT_X;
}

export function createSim(seed, pids) {
  const plan = pendulosPlan(seed);
  const P = {};
  const n = pids.length;
  pids.forEach((pid, i) => {
    const x = (i - (n - 1) / 2) * Math.min(0.9, (PE_HALF * 2 - 0.8) / Math.max(1, n - 1));
    P[pid] = { pid, x, z: PE_START, vx: 0, vz: 0, done: false, place: -1, doneT: 0, stun: 0, safe: 0, hits: 0, near: 0, connected: true, crossed: 0 };
  });
  const list = pids.map((p) => P[p]);
  let order = 0;
  const sim = {
    t: 0, done: false, pids, P, plan, fx: [], remote: false, endAt: 0,
    step(dt, inputs) {
      if (sim.done) return;
      sim.t += dt;
      for (const p of list) {
        if (!p.connected) continue;
        p.stun = Math.max(0, p.stun - dt);
        p.safe = Math.max(0, p.safe - dt);
        if (p.done) { p.vz *= 0.9; p.vx *= 0.9; continue; }
        const inp = p.stun > 0 || (sim.remote && inputs[p.pid] === undefined) ? {} : inputs[p.pid] || {};
        let mx = inp.mx || 0, mz = inp.my || 0;
        if (inp.a) mz = -1; // A también avanza
        const m = Math.hypot(mx, mz);
        if (m > 1) { mx /= m; mz /= m; }
        const k = Math.min(1, ACCEL * dt / SPEED);
        if (p.stun <= 0) { p.vx += (mx * SPEED - p.vx) * k; p.vz += (mz * SPEED - p.vz) * k; }
        else { p.vx *= 0.9; p.vz *= 0.9; }
        const z0 = p.z;
        p.x = clamp(p.x + p.vx * dt, -PE_HALF + 0.4, PE_HALF - 0.4);
        p.z = Math.min(PE_START + 1, p.z + p.vz * dt);
        if (sim.remote) continue;
        for (let i = 0; i < plan.length; i++) {
          const pd = plan[i];
          if (p.safe <= 0 && hits(pd, p.x, p.z, sim.t)) {
            const b = bladeAt(pd, sim.t);
            p.hits++;
            p.stun = STUN; p.safe = SAFE;
            p.z = Math.min(PE_START, pd.z + KNOCK);
            p.vz = 0; p.vx = b.dir * 3;
            sim.fx.push({ k: 'hit', pid: p.pid, i });
            break;
          }
          // Cruzar el hacha muy cerca de donde barre: «¡por los pelos!»
          if (z0 > pd.z && p.z <= pd.z && !(p.crossed & (1 << i))) {
            p.crossed |= 1 << i;
            const b = bladeAt(pd, sim.t);
            if (b.by < NEAR_Y && Math.abs(b.bx - p.x) < NEAR_X) { p.near++; sim.fx.push({ k: 'near', pid: p.pid, i }); }
          }
        }
        if (p.z <= PE_GOAL) {
          p.done = true; p.place = order++; p.doneT = r3(sim.t);
          if (!sim.endAt) sim.endAt = r3(sim.t + PE_LAST);
          sim.fx.push({ k: 'goal', pid: p.pid });
        }
      }
      if (!sim.remote) {
        const left = list.filter((p) => p.connected && !p.done).length;
        if (left === 0 || sim.t >= PE_DURATION || (sim.endAt && sim.t >= sim.endAt)) sim.done = true;
      }
    },
    action() {},
    results() {
      return rankEntries(list.map((p) => ({
        pid: p.pid,
        score: !p.connected ? -999 : p.done ? 1000 - p.place : -r3(p.z),
        tie: p.near * 2 - p.hits,
      })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.endAt],
        list.map((p) => [r3(p.x), r3(p.z), r3(p.vx), r3(p.vz), p.done ? 1 : 0, p.place, r3(p.stun), p.hits, p.near, p.connected ? 1 : 0, p.doneT]),
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      sim.endAt = h[2] || 0;
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        if (row[7] > p.hits) { sim.fx.push({ k: 'hit', pid: p.pid }); if (p.pid === selfPid) { p.x = row[0]; p.z = row[1]; p.vx = row[2]; p.vz = 0; } }
        if (row[8] > p.near) sim.fx.push({ k: 'near', pid: p.pid });
        if (row[4] && !p.done) sim.fx.push({ k: 'goal', pid: p.pid });
        p.hits = row[7]; p.near = row[8]; p.done = !!row[4]; p.place = row[5]; p.connected = !!row[9]; p.doneT = row[10];
        if (p.pid === selfPid && !p.done) {
          p.stun = Math.max(p.stun, row[6]);
          reconcile(p, { x: row[0], z: row[1] }, ['x', null, 'z'], { snap: 2, blend: 0.15 });
          return;
        }
        p.x = row[0]; p.z = row[1]; p.vx = row[2]; p.vz = row[3]; p.stun = row[6];
      });
    },
    botInput(pid, rng) {
      const p = P[pid];
      if (p.done || p.stun > 0) return {};
      p.lane ??= rng.range(-2.2, 2.2);
      p.margin ??= rng.range(-0.2, 0.25);
      p.greed ??= rng.range(0, 0.35);
      const mx = clamp((p.lane - p.x) * 1.5, -1, 1);
      const next = plan.find((pd) => pd.z < p.z + HIT_Z);
      if (!next) return { mx, my: -1 };
      const dist = p.z - next.z;
      if (dist > 2.2) return { mx, my: -1 };
      // ¿Puedo cruzar ya? Comprueba el hacha mientras esté dentro de su zona (con un margen)
      if (p.decideAt !== next.z || sim.t >= p.recheck) {
        p.decideAt = next.z;
        p.recheck = sim.t + 0.12;
        const tIn = Math.max(0, (dist - HIT_Z) / SPEED), tOut = (dist + HIT_Z) / SPEED + 0.15;
        let ok = true;
        for (let u = tIn - p.margin; u <= tOut + p.margin; u += 0.04) {
          const b = bladeAt(next, sim.t + Math.max(0, u));
          if (b.by < HIT_Y + 0.2 && Math.abs(b.bx - p.x) < HIT_X + 0.3) { ok = false; break; }
        }
        p.go = ok || rng.chance(p.greed * 0.12);
      }
      if (dist <= HIT_Z + 0.05 && dist > -HIT_Z) return { mx, my: -1 }; // ya dentro: ¡corre!
      return p.go ? { mx, my: -1 } : { mx, my: dist < 1.6 ? 0.4 : 0 };
    },
    dropPlayer(pid) { if (P[pid]) P[pid].connected = false; },
    hud(pid) {
      const p = P[pid];
      const rest = sim.endAt ? ` · ⏱️ ${Math.max(0, Math.ceil(sim.endAt - sim.t))} s` : '';
      if (!p) return `En meta: ${list.filter((o) => o.done).length}` + rest;
      if (p.done) return `🏁 ¡En meta! (${p.place + 1}.º)` + rest;
      return `Faltan ${Math.max(0, Math.round(p.z - PE_GOAL))} m` + (p.near ? ` · por los pelos ×${p.near}` : '') + rest;
    },
  };
  return sim;
}

export default {
  id: 'pendulos',
  name: 'Esquiva el péndulo',
  icon: '🪓',
  kind: 'Habilidad',
  desc: 'Cruza el pasillo hasta la meta sin que te den las hachas de goma que barren de lado a lado. Si te pillan, sales despedido hacia atrás. Pasar justo al lado del hacha suma «¡por los pelos!».',
  controls: { move: true, a: 'Avanzar', keys: 'WASD/flechas para moverte (o mantén ESPACIO para avanzar)' },
  duration: PE_DURATION,
  resultLabel: (e) => (e.score >= 900 ? `🏁 ${1000 - e.score + 1}.º en llegar` : e.score <= -999 ? 'Se fue' : `a ${Math.max(0, Math.round(-e.score - PE_GOAL))} m`),
  createSim,
  loadView: () => import('./pendulos.view.js'),
};

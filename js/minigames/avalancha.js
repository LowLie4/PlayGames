// AVALANCHA — sube la cuesta mientras ruedan bolas gigantes hacia ti. Las pequeñas se saltan; las
// grandes hay que esquivarlas o esconderse tras los pilares (que las revientan). Con B empujas a
// quien tengas al lado. Si te arrolla una bola, rodarás cuesta abajo.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, r3, syncTime, reconcile, collideDiscs } from './common.js';

export const AV_DURATION = 70;
export const AV_HALF = 5;
export const AV_START = 6;
export const AV_GOAL = -58;
export const AV_TOP = AV_GOAL - 6; // de aquí salen las bolas
export const AV_LAST = 12;
export const PR = 0.4;
export const SPEED = 4.6, ACCEL = 18, GRAV = 26, JUMP = 8.5;
export const SHOVE_T = 0.25, SHOVE_SPEED = 9, SHOVE_CD = 1.4, SHOVE_PUSH = 7;
export const KNOCK = 6, STUN = 1, SAFE = 1.3;
export const PILLAR = 0.6; // medio lado de un pilar

/** Pilares {x, z} y bolas {t0, x, r, v, zEnd} (zEnd: donde revienta contra un pilar). */
export function avalanchaPlan(seed) {
  const rng = makeRng(mixSeed(seed, 'avalancha'));
  const pillars = [];
  for (let z = -8; z > AV_GOAL + 4; z -= 14) {
    const n = rng.int(1, 2);
    const xs = rng.shuffle([-3.6, -1.8, 0, 1.8, 3.6]).slice(0, n);
    for (const x of xs) pillars.push({ x: r3(x + rng.range(-0.3, 0.3)), z: r3(z + rng.range(-1, 1)) });
  }
  const balls = [];
  let t = 0.8;
  while (t < AV_DURATION) {
    const big = rng.next();
    const r = big < 0.35 ? 0.6 : big < 0.8 ? 1.1 : 1.6;
    const x = rng.range(-AV_HALF + r * 0.6, AV_HALF - r * 0.6);
    const v = rng.range(6.5, 10);
    // Primer pilar que se cruza en su camino (bajando, z creciente)
    let zEnd = AV_START + 8;
    for (const p of pillars) if (Math.abs(p.x - x) < PILLAR + 0.25) zEnd = Math.min(zEnd, p.z - PILLAR - r * 0.6);
    balls.push({ t0: r3(t), x: r3(x), r, v: r3(v), zEnd: r3(zEnd) });
    t += Math.max(0.4, 0.95 - t * 0.01) * rng.range(0.7, 1.3);
  }
  return { pillars, balls };
}

/** Posición de una bola en t (null si aún no ha salido o ya ha reventado). */
export function ballAt(b, t) {
  if (t < b.t0) return null;
  const z = AV_TOP + b.v * (t - b.t0);
  return z > b.zEnd ? null : z;
}

export function createSim(seed, pids) {
  const plan = avalanchaPlan(seed);
  const P = {};
  const n = pids.length;
  pids.forEach((pid, i) => {
    const x = (i - (n - 1) / 2) * Math.min(1, (AV_HALF * 2 - 1) / Math.max(1, n - 1));
    P[pid] = { pid, x, z: AV_START, y: 0, vy: 0, vx: 0, vz: 0, face: Math.PI, stun: 0, safe: 0, dashT: 0, cd: 0, hits: 0, shoves: 0, done: false, place: -1, doneT: 0, connected: true };
  });
  const list = pids.map((p) => P[p]);
  let order = 0;

  function blockPillars(p) {
    for (const q of plan.pillars) {
      const dx = p.x - q.x, dz = p.z - q.z;
      const ox = PILLAR + PR - Math.abs(dx), oz = PILLAR + PR - Math.abs(dz);
      if (ox > 0 && oz > 0) {
        if (ox < oz) { p.x += Math.sign(dx || 1) * ox; p.vx = 0; } else { p.z += Math.sign(dz || 1) * oz; p.vz = 0; }
      }
    }
  }

  const sim = {
    t: 0, done: false, pids, P, plan, fx: [], remote: false, endAt: 0,
    step(dt, inputs) {
      if (sim.done) return;
      sim.t += dt;
      for (const p of list) {
        if (!p.connected) continue;
        p.stun = Math.max(0, p.stun - dt);
        p.safe = Math.max(0, p.safe - dt);
        p.cd = Math.max(0, p.cd - dt);
        p.dashT = Math.max(0, p.dashT - dt);
        if (p.done) { p.vx *= 0.9; p.vz *= 0.9; continue; }
        const inp = sim.remote && inputs[p.pid] === undefined ? {} : inputs[p.pid] || {};
        const ground = p.y <= 0.001;
        if (p.stun > 0) { p.vx *= 0.9; p.vz *= 0.92; }
        else if (p.dashT <= 0) {
          let mx = inp.mx || 0, mz = inp.my || 0;
          const m = Math.hypot(mx, mz);
          if (m > 1) { mx /= m; mz /= m; }
          const k = Math.min(1, (ACCEL * dt) / SPEED);
          p.vx += (mx * SPEED - p.vx) * k;
          p.vz += (mz * SPEED - p.vz) * k;
          if (m > 0.2) p.face = Math.atan2(mx, mz);
          if (ground && inp.aPress) { p.vy = JUMP; if (!sim.remote) sim.fx.push({ k: 'jump', pid: p.pid }); }
          if (inp.bPress && p.cd <= 0) {
            p.dashT = SHOVE_T; p.cd = SHOVE_CD;
            p.vx = Math.sin(p.face) * SHOVE_SPEED; p.vz = Math.cos(p.face) * SHOVE_SPEED;
            if (!sim.remote) sim.fx.push({ k: 'shove', pid: p.pid });
          }
        }
        p.vy -= GRAV * dt;
        p.y = Math.max(0, p.y + p.vy * dt);
        if (p.y <= 0) p.vy = Math.max(0, p.vy);
        p.x = clamp(p.x + p.vx * dt, -AV_HALF + PR, AV_HALF - PR);
        p.z = Math.min(AV_START + 1, p.z + p.vz * dt);
        blockPillars(p);
        if (sim.remote) continue;
        // Bolas
        if (p.safe <= 0) {
          for (const b of plan.balls) {
            const bz = ballAt(b, sim.t);
            if (bz == null || Math.abs(bz - p.z) > b.r + PR) continue;
            if (Math.abs(b.x - p.x) > b.r * 0.9 + PR) continue;
            if (p.y > b.r * 2 - 0.35) continue; // saltada por encima
            p.hits++;
            p.stun = STUN; p.safe = SAFE; p.dashT = 0;
            p.z = Math.min(AV_START, p.z + KNOCK * 0.6); p.vz = 4; p.vx = Math.sign(p.x - b.x || 1) * 2;
            sim.fx.push({ k: 'hit', pid: p.pid, big: b.r > 1 });
            break;
          }
        }
        if (p.z <= AV_GOAL) {
          p.done = true; p.place = order++; p.doneT = r3(sim.t);
          if (!sim.endAt) sim.endAt = r3(sim.t + AV_LAST);
          sim.fx.push({ k: 'goal', pid: p.pid });
        }
      }
      if (sim.remote) return;
      // Choques y empujones entre corredores
      const racing = list.filter((p) => p.connected && !p.done);
      for (const [a, b] of collideDiscs(racing, PR, { restitution: 0.5 })) {
        for (const [s, o] of [[a, b], [b, a]]) {
          if (s.dashT > 0 && o.stun <= 0) {
            const dx = o.x - s.x, dz = o.z - s.z, d = Math.hypot(dx, dz) || 1;
            o.vx = (dx / d) * SHOVE_PUSH; o.vz = (dz / d) * SHOVE_PUSH;
            o.stun = 0.45; s.dashT = 0; s.shoves++;
            sim.fx.push({ k: 'shoved', pid: o.pid, by: s.pid });
          }
        }
      }
      for (const p of racing) { p.x = clamp(p.x, -AV_HALF + PR, AV_HALF - PR); blockPillars(p); }
      const left = racing.length;
      if (left === 0 || sim.t >= AV_DURATION || (sim.endAt && sim.t >= sim.endAt)) sim.done = true;
    },
    action() {},
    results() {
      return rankEntries(list.map((p) => ({ pid: p.pid, score: !p.connected ? -999 : p.done ? 1000 - p.place : -r3(p.z), tie: p.shoves - p.hits })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.endAt],
        list.map((p) => [r3(p.x), r3(p.z), r3(p.y), r3(p.vx), r3(p.vz), r3(p.vy), r3(p.stun), r3(p.dashT), p.hits, p.shoves, p.done ? 1 : 0, p.place, p.connected ? 1 : 0, p.doneT, r3(p.face)]),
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
        if (row[8] > p.hits) sim.fx.push({ k: 'hit', pid: p.pid });
        if (row[9] > p.shoves) sim.fx.push({ k: 'shoved', pid: -1, by: p.pid });
        if (row[10] && !p.done) sim.fx.push({ k: 'goal', pid: p.pid });
        p.hits = row[8]; p.shoves = row[9]; p.done = !!row[10]; p.place = row[11]; p.connected = !!row[12]; p.doneT = row[13];
        // Un golpe (bola o empujón) manda: se copia el estado del anfitrión
        if (p.pid === selfPid && !p.done && row[6] <= p.stun + 0.05) {
          reconcile(p, { x: row[0], z: row[1] }, ['x', null, 'z'], { snap: 2, blend: 0.15 });
          return;
        }
        p.x = row[0]; p.z = row[1]; p.y = row[2]; p.vx = row[3]; p.vz = row[4]; p.vy = row[5]; p.stun = row[6]; p.dashT = row[7]; p.face = row[14] ?? p.face;
      });
    },
    botInput(pid, rng) {
      const p = P[pid];
      if (p.done || p.stun > 0) return {};
      p.skill ??= rng.range(0.5, 0.95);
      p.lane ??= p.x;
      // Bolas que me llegarán pronto en mi carril
      let danger = null;
      for (const b of plan.balls) {
        const bz = ballAt(b, sim.t);
        if (bz == null || bz > p.z + 0.5) continue;
        const tt = (p.z - bz) / (b.v + SPEED);
        if (tt > 1.4 * p.skill + 0.2) continue;
        if (Math.abs(b.x - p.x) < b.r + PR + 0.4) { danger = b; break; }
      }
      // Rodea los pilares que tenga justo delante
      for (const q of plan.pillars) {
        if (p.z - q.z > 0 && p.z - q.z < 2.2 && Math.abs(q.x - p.x) < PILLAR + PR + 0.15 && Math.abs(q.x - p.lane) < PILLAR + PR + 0.15) {
          const s = q.x > 0 ? -1 : 1;
          p.lane = clamp(q.x + s * (PILLAR + PR + 0.5), -AV_HALF + 0.6, AV_HALF - 0.6);
        }
      }
      let mx = clamp((p.lane - p.x) * 1.5, -1, 1), my = -1, aPress = false;
      if (danger) {
        if (danger.r < 0.8 && rng.chance(p.skill * 0.5)) aPress = true;
        else {
          const goR = danger.x < p.x ? 1 : -1;
          const side = Math.abs(p.x + goR * 2) > AV_HALF - 0.6 ? -goR : goR;
          p.lane = clamp(danger.x + side * (danger.r + 1.3), -AV_HALF + 0.6, AV_HALF - 0.6);
          mx = side; my = -0.2;
        }
      }
      // A veces empuja a quien tenga muy cerca
      const near = list.find((o) => o !== p && o.connected && !o.done && Math.hypot(o.x - p.x, o.z - p.z) < 1.1);
      return { mx, my, aPress, bPress: !!near && rng.chance(0.03) };
    },
    dropPlayer(pid) { if (P[pid]) P[pid].connected = false; },
    hud(pid) {
      const p = P[pid];
      const rest = sim.endAt ? ` · ⏱️ ${Math.max(0, Math.ceil(sim.endAt - sim.t))} s` : '';
      if (!p) return `En meta: ${list.filter((o) => o.done).length}` + rest;
      if (p.done) return `🏁 ¡En la cima! (${p.place + 1}.º)` + rest;
      return `⛰️ Faltan ${Math.max(0, Math.round(p.z - AV_GOAL))} m` + (p.cd > 0 ? '' : ' · 🤚 empujón listo') + rest;
    },
  };
  return sim;
}

export default {
  id: 'avalancha',
  name: 'Avalancha',
  icon: '🪨',
  kind: 'Carrera',
  desc: 'Sube la cuesta mientras ruedan bolas gigantes hacia ti. Salta las pequeñas, esquiva las grandes o escóndete tras los pilares, que las revientan. Con [B] empujas a quien tengas al lado. Si te arrolla una bola, ¡cuesta abajo!',
  controls: { move: true, a: 'Saltar', b: 'Empujón', keys: 'WASD/flechas para correr, [A] para saltar, [B] para empujar' },
  duration: AV_DURATION,
  resultLabel: (e) => (e.score >= 900 ? `🏁 ${1000 - e.score + 1}.º en la cima` : e.score <= -999 ? 'Se fue' : `a ${Math.max(0, Math.round(-e.score - AV_GOAL))} m`),
  createSim,
  loadView: () => import('./avalancha.view.js'),
};

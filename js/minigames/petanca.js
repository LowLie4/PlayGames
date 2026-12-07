// PETANCA LOCA — todos lanzan a la vez hacia el boliche: apunta (izquierda/derecha) y pulsa A
// cuando la barra de fuerza esté donde quieres. Las bolas chocan entre sí y con el boliche.
// Tres rondas (con rocas en medio a partir de la segunda); la más cercana se lleva más puntos.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, r3, syncTime } from './common.js';

export const PT_ROUNDS = 3;
export const PT_AIM = 7;
export const PT_ROLL_MAX = 7;
export const PT_SCORE = 2.8;
export const PT_LINE = 7; // z de la línea de lanzamiento
export const PT_HALF_X = 6.5, PT_BACK = -11;
export const BALL_R = 0.38, JACK_R = 0.22, ROCK_R = 0.85;
export const DECEL = 7;
export const ROUND_POINTS = [5, 3, 2, 1];
export const PH = { AIM: 0, ROLL: 1, SCORE: 2 };
export const MAX_ANG = 0.55;
export const powerSpeed = (ri) => 2.4 + ri * 0.6;
/** Barra de fuerza (0..1) a los t segundos de empezar a apuntar. */
export const powerAt = (ri, t) => (1 - Math.cos(t * powerSpeed(ri))) / 2;
export const throwSpeed = (pow) => 4 + clamp(pow, 0, 1) * 12;

export function petancaPlan(seed) {
  const rng = makeRng(mixSeed(seed, 'petanca'));
  return Array.from({ length: PT_ROUNDS }, (_, ri) => {
    const jack = [r3(rng.range(-3.2, 3.2)), r3(rng.range(-6.5, -1.5))];
    const rocks = [];
    for (let i = 0; i < ri; i++) {
      // Rocas entre la línea y el boliche, sin taparlo del todo
      rocks.push([r3(rng.range(-4, 4)), r3(rng.range(jack[1] + 2.5, PT_LINE - 3))]);
    }
    return { jack, rocks };
  });
}

export const throwX = (i, n) => (i - (n - 1) / 2) * Math.min(1.6, 11 / Math.max(1, n));

export function createSim(seed, pids) {
  const plan = petancaPlan(seed);
  const n = pids.length;
  const P = {};
  pids.forEach((pid, i) => {
    P[pid] = { idx: i, active: true, thrown: false, ang: 0, pow: 0, score: 0, last: 0, dist: 0, tieSum: 0, ball: null, botT: 0 };
  });
  let jack = null;
  const sim = {
    t: 0, done: false, pids, P, plan, fx: [], ri: 0, ph: PH.AIM, phT: 0, remote: false,
    get round() { return plan[sim.ri]; },
    get jack() { return jack; },
    step(dt) {
      if (sim.done) return;
      sim.t += dt;
      sim.phT += dt;
      if (sim.ph === PH.AIM) {
        const pend = pids.some((pid) => P[pid].active && !P[pid].thrown);
        if (!sim.remote && ((!pend && sim.phT > 0.8) || sim.phT >= PT_AIM)) launch();
      } else if (sim.ph === PH.ROLL) {
        physics(dt);
        const moving = balls().some((b) => Math.hypot(b.vx, b.vz) > 0.05) || Math.hypot(jack.vx, jack.vz) > 0.05;
        if (!sim.remote && ((!moving && sim.phT > 1) || sim.phT >= PT_ROLL_MAX)) scoreRound();
      } else if (sim.ph === PH.SCORE && !sim.remote && sim.phT >= PT_SCORE) {
        if (sim.ri + 1 >= plan.length) { sim.done = true; return; }
        sim.ri++;
        for (const pid of pids) Object.assign(P[pid], { thrown: false, ang: 0, pow: 0, last: 0, ball: null, botT: 0 });
        resetJack();
        go(PH.AIM);
      }
    },
    /** data = {k:'throw', ri, ang, pow} */
    action(pid, data) {
      const p = P[pid];
      if (!p || !p.active || data?.k !== 'throw' || sim.ph !== PH.AIM || data.ri !== sim.ri || p.thrown) return;
      p.thrown = true;
      p.ang = r3(clamp(+data.ang || 0, -MAX_ANG, MAX_ANG));
      p.pow = r3(clamp(+data.pow || 0, 0, 1));
      sim.fx.push({ k: 'thrown', pid });
    },
    results() {
      return rankEntries(pids.map((pid) => ({ pid, score: P[pid].score, tie: -r3(P[pid].tieSum) })));
    },
    snapshot() {
      const flat = [];
      for (const pid of pids) { const b = P[pid].ball; flat.push(b ? r3(b.x) : null, b ? r3(b.z) : null, b ? r3(b.vx) : 0, b ? r3(b.vz) : 0); }
      flat.push(r3(jack.x), r3(jack.z), r3(jack.vx), r3(jack.vz));
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.ri, sim.ph, r3(sim.phT)],
        pids.map((pid) => { const p = P[pid]; return [p.thrown ? 1 : 0, p.ang, p.pow, p.score, p.last, p.active ? 1 : 0, r3(p.dist), r3(p.tieSum)]; }),
        flat,
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows, flat] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      const newRound = h[2] !== sim.ri;
      if (newRound) {
        sim.ri = h[2];
        for (const pid of pids) Object.assign(P[pid], { thrown: false, ang: 0, pow: 0, last: 0, ball: null });
        resetJack();
      }
      rows.forEach((row, i) => {
        const pid = pids[i], p = P[pid];
        if (!p) return;
        p.active = !!row[5]; p.score = row[3]; p.last = row[4]; p.dist = row[6]; p.tieSum = row[7];
        if (row[0]) { if (!p.thrown && pid !== selfPid) sim.fx.push({ k: 'thrown', pid }); p.thrown = true; p.ang = row[1]; p.pow = row[2]; }
        else if (pid !== selfPid) p.thrown = false;
      });
      if (h[3] !== sim.ph || newRound) {
        const prev = sim.ph;
        sim.ph = h[3];
        if (sim.ph === PH.ROLL && prev === PH.AIM) startBalls();
        sim.fx.push({ k: 'phase', ph: sim.ph });
      }
      sim.phT = h[4];
      sim.done = !!h[1];
      if (sim.ph !== PH.AIM && Array.isArray(flat)) {
        pids.forEach((pid, i) => {
          const x = flat[i * 4];
          if (x === null || x === undefined) { P[pid].ball = null; return; }
          const b = P[pid].ball || (P[pid].ball = { x: 0, z: 0, vx: 0, vz: 0 });
          b.x = x; b.z = flat[i * 4 + 1]; b.vx = flat[i * 4 + 2]; b.vz = flat[i * 4 + 3];
        });
        const j = pids.length * 4;
        Object.assign(jack, { x: flat[j], z: flat[j + 1], vx: flat[j + 2], vz: flat[j + 3] });
      }
    },
    botAction(pid, rng) {
      const p = P[pid];
      if (sim.ph !== PH.AIM || p.thrown) return null;
      p.skill ??= rng.range(0.4, 0.95);
      if (!p.botT) p.botT = rng.range(1.5, 5);
      if (sim.phT < p.botT) return null;
      const x0 = throwX(p.idx, n), z0 = PT_LINE;
      const dx = jack.x - x0, dz = z0 - jack.z;
      const ang = Math.atan2(dx, dz) + rng.range(-1, 1) * 0.08 * (1.2 - p.skill);
      const d = Math.hypot(dx, dz) + rng.range(-1, 1) * 1.6 * (1.2 - p.skill);
      const pow = (Math.sqrt(2 * DECEL * Math.max(0.5, d)) - 4) / 12;
      return { k: 'throw', ri: sim.ri, ang, pow };
    },
    botInput() { return null; },
    dropPlayer(pid) { if (P[pid]) P[pid].active = false; },
    hud(pid) {
      const p = P[pid];
      return `Ronda ${sim.ri + 1}/${PT_ROUNDS}` + (p ? ` · ${p.score} puntos` : '');
    },
  };
  function balls() { return pids.map((pid) => P[pid].ball).filter(Boolean); }
  function resetJack() { const [x, z] = plan[sim.ri].jack; jack = { x, z, vx: 0, vz: 0 }; }
  function go(ph) { sim.ph = ph; sim.phT = 0; sim.fx.push({ k: 'phase', ph }); }
  function startBalls() {
    for (const pid of pids) {
      const p = P[pid];
      if (!p.thrown) { p.ball = null; continue; }
      const v = throwSpeed(p.pow);
      p.ball = { x: throwX(p.idx, n), z: PT_LINE, vx: Math.sin(p.ang) * v, vz: -Math.cos(p.ang) * v };
    }
  }
  function launch() { startBalls(); go(PH.ROLL); }
  function physics(dt) {
    const bodies = balls().map((b) => ({ b, r: BALL_R, m: 1 }));
    bodies.push({ b: jack, r: JACK_R, m: 0.35 });
    for (const { b } of bodies) {
      const sp = Math.hypot(b.vx, b.vz);
      if (sp > 0) { const ns = Math.max(0, sp - DECEL * dt); b.vx *= ns / sp; b.vz *= ns / sp; }
      b.x += b.vx * dt; b.z += b.vz * dt;
    }
    for (const o of bodies) {
      const b = o.b;
      // Tablas del campo
      if (Math.abs(b.x) > PT_HALF_X - o.r) { b.x = Math.sign(b.x) * (PT_HALF_X - o.r); b.vx *= -0.5; }
      if (b.z < PT_BACK + o.r) { b.z = PT_BACK + o.r; b.vz *= -0.5; }
      if (b.z > PT_LINE + 1.5) { b.z = PT_LINE + 1.5; b.vz *= -0.5; }
      // Rocas fijas
      for (const [rx, rz] of plan[sim.ri].rocks) {
        const dx = b.x - rx, dz = b.z - rz, d = Math.hypot(dx, dz), min = ROCK_R + o.r;
        if (d < min && d > 1e-6) {
          const nx = dx / d, nz = dz / d;
          b.x = rx + nx * min; b.z = rz + nz * min;
          const vn = b.vx * nx + b.vz * nz;
          if (vn < 0) { b.vx -= 1.6 * vn * nx; b.vz -= 1.6 * vn * nz; }
          if (!sim.remote && vn < -1) sim.fx.push({ k: 'rock', x: b.x, z: b.z });
        }
      }
    }
    // Choques entre bolas (y con el boliche)
    for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
      const A = bodies[i], B = bodies[j];
      const dx = B.b.x - A.b.x, dz = B.b.z - A.b.z, d = Math.hypot(dx, dz), min = A.r + B.r;
      if (d >= min || d < 1e-6) continue;
      const nx = dx / d, nz = dz / d, push = (min - d) / 2;
      A.b.x -= nx * push; A.b.z -= nz * push; B.b.x += nx * push; B.b.z += nz * push;
      const rv = (B.b.vx - A.b.vx) * nx + (B.b.vz - A.b.vz) * nz;
      if (rv >= 0) continue;
      const jimp = (-(1 + 0.85) * rv) / (1 / A.m + 1 / B.m);
      A.b.vx -= (jimp / A.m) * nx; A.b.vz -= (jimp / A.m) * nz;
      B.b.vx += (jimp / B.m) * nx; B.b.vz += (jimp / B.m) * nz;
      if (rv < -1.2) sim.fx.push({ k: 'clack', x: (A.b.x + B.b.x) / 2, z: (A.b.z + B.b.z) / 2 });
    }
  }
  function scoreRound() {
    const entries = pids.filter((pid) => P[pid].ball && P[pid].active).map((pid) => {
      const b = P[pid].ball;
      return { pid, score: -Math.hypot(b.x - jack.x, b.z - jack.z) };
    });
    const ranked = rankEntries(entries);
    for (const pid of pids) { P[pid].last = 0; P[pid].dist = 99; }
    for (const e of ranked) {
      const p = P[e.pid];
      p.last = ROUND_POINTS[e.rank - 1] ?? 0;
      p.dist = -e.score;
      p.score += p.last;
      p.tieSum += p.dist;
    }
    for (const pid of pids) if (!P[pid].ball) P[pid].tieSum += 20;
    go(PH.SCORE);
  }
  resetJack();
  return sim;
}

export default {
  id: 'petanca',
  name: 'Petanca loca',
  icon: '🎯',
  kind: 'Precisión',
  desc: 'Apunta y pulsa cuando la barra de fuerza esté en su punto: deja tu bola lo más cerca posible del boliche. Todos lanzan a la vez y las bolas chocan. Tres rondas.',
  controls: { move: true, a: 'Lanzar', tap: 'Mueve el stick para apuntar y pulsa A', keys: '←/→ para apuntar, ESPACIO para lanzar con la fuerza de la barra' },
  duration: 55,
  showTimer: false,
  resultLabel: (e) => `${e.score} ${e.score === 1 ? 'punto' : 'puntos'}`,
  createSim,
  loadView: () => import('./petanca.view.js'),
};

// ATERRIZAJE — cada uno baja su cohete en su carril: A enciende el motor (gasta combustible) y
// izquierda/derecha lo mueven de lado. Hay que posarse en la plataforma despacio: cuanto más
// suave, centrado y rápido, más puntos. Cinco rondas; desde la 2 sopla el viento, cada vez más fuerte.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, syncTime, r3 } from './common.js';

export const AT_ROUNDS = 5;
const HALF = [1.05, 0.9, 0.8, 0.7, 0.6]; // medio ancho de la plataforma en cada ronda
const WIND = [0, 1, 1.3, 1.5, 1.8]; // fuerza del viento en cada ronda
export const AT_FLY_MAX = 16;
export const AT_SHOW = 2.6;
export const AT_LANE = 5.5;
export const AT_HALF = 2.5; // medio ancho útil del carril
export const AT_Y0 = 22;
export const G = 3.4, THRUST = 7.6, SIDE = 3.2, FUEL = 6.5;
export const SAFE_VY = 2.6, SAFE_VX = 1.6;
export const ST = { FLY: 0, LANDED: 1, CRASH: 2, OFF: 3, LOST: 4 };
export const PH = { FLY: 0, SHOW: 1 };

export function aterrizajePlan(seed) {
  const rng = makeRng(mixSeed(seed, 'aterrizaje'));
  return Array.from({ length: AT_ROUNDS }, (_, ri) => ({
    pad: r3(rng.range(-1.6, 1.6)),
    half: HALF[ri],
    x0: r3(rng.range(-1.8, 1.8)),
    wind: ri === 0 ? 0 : r3(rng.range(0.7, 1.3) * WIND[ri] * (rng.chance(0.5) ? 1 : -1)),
    wph: r3(rng.range(0, 6.28)),
  }));
}
/** Viento (aceleración lateral) de la ronda a los t segundos de vuelo. */
export const windAt = (round, t) => round.wind * (0.6 + 0.4 * Math.sin(t * 0.9 + round.wph));
export const laneX = (i, n) => (i - (n - 1) / 2) * AT_LANE;

/** Puntos de un aterrizaje (0 si no vale). */
export function landPoints(st, vy, dx, half, t) {
  if (st === ST.OFF) return 1;
  if (st !== ST.LANDED) return 0;
  const soft = 1 - clamp(Math.abs(vy) / SAFE_VY, 0, 1);
  const center = 1 - clamp(Math.abs(dx) / half, 0, 1);
  const fast = clamp(1 - (t - 4) / 8, 0, 1);
  return Math.round(2 + soft * 5 + center * 2 + fast * 3);
}

export function createSim(seed, pids) {
  const plan = aterrizajePlan(seed);
  const n = pids.length;
  const P = {};
  pids.forEach((pid, i) => { P[pid] = { pid, i, x: 0, y: AT_Y0, vx: 0, vy: 0, fuel: FUEL, st: ST.FLY, thr: 0, score: 0, last: 0, landT: 0, softSum: 0, active: true, rep: false }; });
  const list = pids.map((p) => P[p]);
  const sim = {
    t: 0, done: false, pids, P, plan, fx: [], remote: false, ri: 0, ph: PH.FLY, phT: 0,
    get round() { return plan[sim.ri]; },
    step(dt, inputs) {
      if (sim.done) return;
      sim.t += dt;
      sim.phT += dt;
      const R = plan[sim.ri];
      if (sim.ph === PH.FLY) {
        const w = windAt(R, sim.phT);
        for (const p of list) {
          if (!p.active || p.st !== ST.FLY) continue;
          const inp = inputs[p.pid];
          if (!inp && sim.remote) { p.x += p.vx * dt; p.y += p.vy * dt; continue; } // los demás: interpolación
          const on = !!(inp?.a) && p.fuel > 0;
          p.thr = on ? 1 : 0;
          if (on) p.fuel = Math.max(0, p.fuel - dt);
          const side = clamp(inp?.mx || 0, -1, 1);
          if (side && p.fuel > 0) p.fuel = Math.max(0, p.fuel - Math.abs(side) * dt * 0.25);
          p.vy += (-G + (on ? THRUST : 0)) * dt;
          p.vx += ((p.fuel > 0 ? side * SIDE : 0) + w - p.vx * 0.35) * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (Math.abs(p.x) > AT_HALF) { p.x = Math.sign(p.x) * AT_HALF; p.vx = 0; }
          if (p.y > AT_Y0 + 4) { p.y = AT_Y0 + 4; p.vy = Math.min(0, p.vy); }
          if (p.y <= 0) touchDown(p, R);
        }
        if (!sim.remote) {
          const flying = list.filter((p) => p.active && p.st === ST.FLY);
          if (!flying.length && sim.phT > 0.5) go(PH.SHOW);
          else if (sim.phT >= AT_FLY_MAX) {
            for (const p of flying) { p.st = ST.LOST; p.last = 0; p.thr = 0; sim.fx.push({ k: 'lost', pid: p.pid }); }
            go(PH.SHOW);
          }
        }
      } else if (!sim.remote && sim.phT >= AT_SHOW) {
        if (sim.ri + 1 >= AT_ROUNDS) { sim.done = true; return; }
        sim.ri++;
        reset();
        go(PH.FLY);
      }
    },
    /** data = {k:'land', ri, st, pts, vy, t}: el invitado avisa de cómo aterrizó en su pantalla (manda la suya). */
    action(pid, data) {
      const p = P[pid];
      if (!p || data?.k !== 'land' || data.ri !== sim.ri || p.rep) return;
      if (![ST.LANDED, ST.CRASH, ST.OFF].includes(data.st)) return;
      const pts = clamp(Math.round(+data.pts || 0), 0, 12);
      p.rep = true;
      if (p.st === ST.FLY) { p.st = data.st; p.y = 0; p.vx = p.vy = 0; p.thr = 0; p.landT = r3(+data.t || sim.phT); }
      else if (p.st !== data.st) p.st = data.st;
      p.score += pts - p.last;
      p.softSum += (p.st === ST.LANDED ? clamp(+data.vy || 0, 0, 10) : 10) - (p.lastSoft ?? 0);
      p.lastSoft = p.st === ST.LANDED ? clamp(+data.vy || 0, 0, 10) : 10;
      p.last = pts;
    },
    results() {
      return rankEntries(list.map((p) => ({ pid: p.pid, score: p.score, tie: -r3(p.softSum) })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.ri, sim.ph, r3(sim.phT)],
        list.map((p) => [r3(p.x), r3(p.y), r3(p.vx), r3(p.vy), r3(p.fuel), p.st, p.score, p.last, p.active ? 1 : 0, p.thr, p.landT]),
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      if (h[2] !== sim.ri) { sim.ri = h[2]; reset(); }
      if (h[3] !== sim.ph) { sim.ph = h[3]; sim.fx.push({ k: 'phase', ph: sim.ph }); }
      sim.phT = h[4];
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        p.active = !!row[8];
        if (p.pid === selfPid) {
          p.score = Math.max(p.score, row[6]);
          if (p.st !== ST.FLY) return; // nuestro aterrizaje lo decide nuestra pantalla
          if (row[5] === ST.LOST) { p.st = ST.LOST; p.thr = 0; sim.fx.push({ k: 'lost', pid: p.pid }); return; }
          const err = Math.hypot(row[0] - p.x, row[1] - p.y);
          if (err > 3) { p.x = row[0]; p.y = row[1]; p.vx = row[2]; p.vy = row[3]; }
          else if (row[1] > 0.4) { p.x += (row[0] - p.x) * 0.1; p.y += (row[1] - p.y) * 0.1; }
          p.fuel = Math.min(p.fuel, row[4] + 0.3);
          return;
        }
        if (row[5] !== ST.FLY && p.st === ST.FLY) sim.fx.push({ k: row[5] === ST.CRASH ? 'crash' : row[5] === ST.LOST ? 'lost' : 'land', pid: p.pid, st: row[5] });
        p.x = row[0]; p.y = row[1]; p.vx = row[2]; p.vy = row[3]; p.fuel = row[4];
        p.st = row[5]; p.score = row[6]; p.last = row[7]; p.thr = row[9]; p.landT = row[10];
      });
    },
    botInput(pid, rng) {
      const p = P[pid];
      if (p.st !== ST.FLY || sim.ph !== PH.FLY) return {};
      p.skill ??= rng.range(0.4, 0.95);
      p.vland ??= rng.range(0.4, 1.4) + (1 - p.skill) * 1.6; // velocidad a la que quiere llegar al suelo
      p.k ??= rng.range(0.18, 0.34);
      if (p.lagT === undefined || p.lagT <= 0) {
        // Decide cada pocos fotogramas (como una persona), no a la perfección
        p.lagT = rng.range(0.05, 0.16);
        if (rng.chance(0.08)) p.aim = rng.range(-1, 1) * (1.05 - p.skill) * 1.8;
        p.aim ??= 0;
        const R = plan[sim.ri];
        const wantVx = clamp((R.pad + p.aim - p.x) * 0.7, -1.8, 1.8);
        const mx = clamp((wantVx - p.vx) * 1.6 - (windAt(R, sim.phT) / SIDE) * p.skill, -1, 1);
        const wantVy = -(p.vland + Math.max(0, p.y) * p.k);
        p.bot = { mx: Math.abs(mx) < 0.15 ? 0 : mx, a: p.vy < wantVy };
      }
      p.lagT -= 1 / 60;
      return p.bot;
    },
    dropPlayer(pid) { if (P[pid]) P[pid].active = false; },
    hud(pid) {
      const p = P[pid];
      return `Ronda ${sim.ri + 1}/${AT_ROUNDS}` + (p ? ` · ${p.score} puntos` : '');
    },
  };
  function go(ph) { sim.ph = ph; sim.phT = 0; sim.fx.push({ k: 'phase', ph }); }
  function reset() {
    const R = plan[sim.ri];
    for (const p of list) Object.assign(p, { x: R.x0, y: AT_Y0, vx: 0, vy: -1.5, fuel: FUEL, st: ST.FLY, thr: 0, last: 0, landT: 0, rep: false, lastSoft: 0 });
  }
  function touchDown(p, R) {
    const dx = p.x - R.pad;
    const soft = Math.abs(p.vy) <= SAFE_VY && Math.abs(p.vx) <= SAFE_VX;
    p.st = !soft ? ST.CRASH : Math.abs(dx) <= R.half ? ST.LANDED : ST.OFF;
    const vy = Math.abs(p.vy);
    p.y = 0; p.thr = 0;
    p.landT = r3(sim.phT);
    p.last = landPoints(p.st, vy, dx, R.half, sim.phT);
    p.score += p.last;
    p.lastSoft = p.st === ST.LANDED ? vy : 10;
    p.softSum += p.lastSoft;
    p.vx = p.vy = 0;
    sim.fx.push({ k: p.st === ST.CRASH ? 'crash' : 'land', pid: p.pid, st: p.st, pts: p.last, vy: r3(vy) });
  }
  reset();
  return sim;
}

export default {
  id: 'aterrizaje',
  name: 'Aterrizaje',
  icon: '🚀',
  kind: 'Habilidad',
  desc: 'Baja tu cohete y pósate en la plataforma: mantén [A] para frenar con el motor (gasta combustible) y muévete de lado. Más suave, más centrado y más rápido = más puntos. ¡Cuidado con el viento!',
  controls: { move: true, a: 'Motor', keys: 'Mantén ESPACIO para el motor, ←/→ para moverte de lado' },
  duration: 95,
  showTimer: false,
  resultLabel: (e) => `${e.score} ${e.score === 1 ? 'punto' : 'puntos'}`,
  createSim,
  loadView: () => import('./aterrizaje.view.js'),
};

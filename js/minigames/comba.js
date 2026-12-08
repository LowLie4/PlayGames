// COMBA GIGANTE — dos animales giran una cuerda enorme cada vez más rápido. Salta (A) justo
// cuando pasa por el suelo. A veces la cuerda se para arriba un instante (amago) o cambia de
// sentido. Cada toque te quita una vida; con tres, fuera. Gana quien más saltos limpios hace.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, syncTime, r3 } from './common.js';

export const CO_DURATION = 60;
export const CO_LIVES = 3;
export const JUMP_V = 6.6;
export const GRAV = 22;
export const AIR = (2 * JUMP_V) / GRAV; // segundos en el aire
export const SAFE_H = 0.28; // altura mínima de los pies cuando pasa la cuerda
export const GRACE = 0.22; // el anfitrión espera esto tras cada paso (para los saltos que llegan por red)
export const LAG_MAX = 0.3; // un salto puede llegar con este retraso como mucho
export const LATE = 0.07; // saltar un pelín tarde aún vale (los pies ya se levantan)
export const SEG = { NORMAL: 0, PAUSA: 1 };

/** Altura de los pies u segundos después de saltar. */
export const jumpH = (u) => (u < 0 || u > AIR ? 0 : JUMP_V * u - (GRAV / 2) * u * u);

/** Plan de la cuerda: tramos {t0, t1, dir, kind} entre dos pasos por el suelo (t0 y t1). */
export function combaPlan(seed) {
  const rng = makeRng(mixSeed(seed, 'comba'));
  const seg = [];
  let t = 1.6, dir = 1, k = 0;
  while (t < CO_DURATION + 3) {
    const prog = Math.min(1, t / 45);
    let d = 1.3 - 0.62 * prog + rng.range(-0.05, 0.05);
    let kind = SEG.NORMAL;
    if (k > 3 && rng.chance(0.1 + prog * 0.06)) { kind = SEG.PAUSA; d *= 1.75; }
    if (k > 4 && rng.chance(0.12)) dir = -dir;
    d = Math.max(0.66, d);
    seg.push({ t0: r3(t), t1: r3(t + d), dir, kind });
    t += d;
    k++;
  }
  return seg;
}

/** Ángulo de la cuerda en t (0 = abajo, π = arriba), con signo según el sentido de giro. */
export function ropeAngle(plan, t) {
  if (t <= plan[0].t0) return Math.PI * (1 + clamp(t / plan[0].t0, 0, 1)); // arranque: baja desde arriba
  let lo = 0, hi = plan.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (plan[m].t0 <= t) lo = m; else hi = m - 1; }
  const g = plan[lo];
  let u = clamp((t - g.t0) / (g.t1 - g.t0), 0, 1);
  if (g.kind === SEG.PAUSA) u = u < 0.3 ? (u / 0.3) * 0.5 : u < 0.7 ? 0.5 : 0.5 + ((u - 0.7) / 0.3) * 0.5;
  return g.dir * u * Math.PI * 2;
}

export function createSim(seed, pids) {
  const plan = combaPlan(seed);
  const P = {};
  pids.forEach((pid, i) => { P[pid] = { pid, i, lives: CO_LIVES, cleared: 0, jumpT: -9, out: false, outT: 0, active: true, hitT: -9 }; });
  const list = pids.map((p) => P[p]);
  let judged = 0; // índice del próximo paso por juzgar
  const sim = {
    t: 0, done: false, pids, P, plan, fx: [], remote: false,
    /** Próximo paso por el suelo después de t. */
    nextPass(t = sim.t) { for (let k = judged; k < plan.length; k++) if (plan[k].t0 > t) return plan[k].t0; return Infinity; },
    alive() { return list.filter((p) => p.active && !p.out); },
    step(dt) {
      if (sim.done) return;
      sim.t += dt;
      if (sim.remote) return;
      // Juzgar cada paso por el suelo un poco después, con los saltos ya recibidos
      while (judged < plan.length && sim.t >= plan[judged].t0 + GRACE) {
        const T = plan[judged].t0;
        for (const p of list) {
          if (!p.active || p.out) continue;
          if (jumpH(T - p.jumpT) >= SAFE_H || (p.jumpT >= T && p.jumpT - T <= LATE)) { p.cleared++; continue; }
          p.lives--;
          p.hitT = r3(T);
          sim.fx.push({ k: 'hit', pid: p.pid });
          if (p.lives <= 0) { p.out = true; p.outT = r3(T); sim.fx.push({ k: 'out', pid: p.pid }); }
        }
        sim.fx.push({ k: 'pass', i: judged });
        judged++;
      }
      const alive = sim.alive().length;
      if (alive === 0 || (list.length > 1 && alive <= 1 && list.filter((p) => p.active).length > 1) || sim.t >= CO_DURATION) sim.done = true;
    },
    /** data = {k:'jump', t: instante del salto según quien salta} */
    action(pid, data) {
      const p = P[pid];
      if (!p || !p.active || p.out || data?.k !== 'jump') return;
      const t = clamp(+data.t || sim.t, sim.t - LAG_MAX, sim.t);
      if (t < p.jumpT + AIR - 0.02) return; // aún en el aire
      p.jumpT = r3(t);
      sim.fx.push({ k: 'jump', pid });
    },
    results() {
      return rankEntries(list.map((p) => ({ pid: p.pid, score: p.active || p.cleared ? p.cleared : -1, tie: p.lives })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, judged],
        list.map((p) => [p.lives, p.cleared, p.jumpT, p.out ? 1 : 0, p.active ? 1 : 0, p.hitT]),
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      if (h[2] > judged) for (let k = judged; k < h[2]; k++) sim.fx.push({ k: 'pass', i: k });
      judged = h[2];
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        if (row[0] < p.lives) sim.fx.push({ k: 'hit', pid: p.pid });
        if (row[3] && !p.out) sim.fx.push({ k: 'out', pid: p.pid });
        if (p.pid !== selfPid && row[2] > p.jumpT + 0.05) sim.fx.push({ k: 'jump', pid: p.pid });
        p.lives = row[0]; p.cleared = row[1]; p.out = !!row[3]; p.active = !!row[4]; p.hitT = row[5];
        // El salto propio se predice en local: nos quedamos con el más reciente
        p.jumpT = p.pid === selfPid ? Math.max(p.jumpT, row[2]) : row[2];
      });
    },
    botAction(pid, rng) {
      const p = P[pid];
      if (!p.active || p.out) return null;
      p.sk ??= rng.range(0.05, 0.11);
      const T = sim.nextPass();
      if (!isFinite(T) || p.aim === T) return null;
      if (p.aimFor !== T) { p.aimFor = T; p.lead = AIR / 2 + (rng.next() + rng.next() + rng.next() - 1.5) * p.sk * 2 * (1 + Math.min(1, sim.t / 50)); }
      if (T - sim.t > p.lead) return null;
      p.aim = T;
      return { k: 'jump', t: sim.t };
    },
    botInput() { return null; },
    dropPlayer(pid) { if (P[pid]) P[pid].active = false; },
    hud(pid) {
      const p = P[pid];
      const vivos = sim.alive().length;
      if (!p) return `Quedan ${vivos}`;
      if (p.out) return `Eliminado · ${p.cleared} saltos · quedan ${vivos}`;
      return `${'❤️'.repeat(p.lives)} · ${p.cleared} saltos`;
    },
  };
  return sim;
}

export default {
  id: 'comba',
  name: 'Comba gigante',
  icon: '🪢',
  kind: 'Reflejos',
  desc: 'Dos animales giran una cuerda gigante cada vez más rápido. Salta justo cuando pase por el suelo. Ojo: a veces se queda arriba un momento o cambia de sentido. Tres toques y fuera.',
  controls: { move: false, a: 'Saltar', tap: 'Toca para saltar', keys: 'ESPACIO para saltar' },
  duration: CO_DURATION,
  resultLabel: (e) => (e.score < 0 ? 'Se fue' : `${e.score} ${e.score === 1 ? 'salto' : 'saltos'}`),
  createSim,
  loadView: () => import('./comba.view.js'),
};

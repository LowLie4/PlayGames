// CARRERA DE CARRETILLAS — por parejas: uno va dentro de la carretilla y la dirige (stick) y el
// otro la empuja alternando A y B. Hay conos (si chocas, paráis en seco) y charcos de barro que
// frenan. Si sois impares, alguien va solo y hace las dos cosas. La pareja comparte puesto.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, syncTime, r3 } from './common.js';
import { pressesFrom } from './caracoles.js';

export const CR_DURATION = 60;
export const CR_LEN = 80;
export const CR_LAST = 10; // segundos que quedan cuando llega la primera pareja
export const CR_IMP = 0.45; // empuje por pulsación buena
export const CR_DRAG = 0.9;
export const CR_VMAX = 5;
export const CR_STUMBLE = 0.35; // tropiezo al repetir botón
export const CR_CRASH = 1.1; // parados tras chocar con un cono
export const CR_MAX_RATE = 12;
export const LANE_W = 3.2;
export const X_MAX = 1.25; // desvío máximo dentro del carril
export const STEER = 3.4;
export const CART_W = 0.45;
export const OBS = { CONO: 0, BARRO: 1 };

/** Parejas (pids) según la semilla: [[conductor, empujador], ...]; quien va solo, [pid]. */
export function makeTeams(seed, pids) {
  const order = makeRng(mixSeed(seed, 'carretillas-parejas')).shuffle(pids);
  const out = [];
  for (let i = 0; i < order.length; i += 2) out.push(order.slice(i, i + 2));
  return out;
}

/** Obstáculos del carril (iguales en todos los carriles): {z, x, k}. */
export function carretillasTrack(seed) {
  const rng = makeRng(mixSeed(seed, 'carretillas'));
  const obs = [];
  let z = 7;
  while (z < CR_LEN - 4) {
    const k = rng.chance(0.3) ? OBS.BARRO : OBS.CONO;
    obs.push({ z: r3(z), x: r3(rng.range(-1, 1)), k });
    // A veces dos conos casi juntos, uno a cada lado (hay que hacer eslalon)
    if (k === OBS.CONO && rng.chance(0.3)) obs.push({ z: r3(z + 2.2), x: r3(-Math.sign(obs[obs.length - 1].x || 1) * rng.range(0.5, 1)), k: OBS.CONO });
    z += rng.range(3.8, 6);
  }
  return obs.sort((a, b) => a.z - b.z);
}

export function createSim(seed, pids) {
  const obs = carretillasTrack(seed);
  const groups = makeTeams(seed, pids);
  const P = {};
  for (const pid of pids) P[pid] = { pid, active: true, team: 0, role: 0, tok: 2 };
  const teams = groups.map((g, ti) => {
    g.forEach((pid, r) => { P[pid].team = ti; P[pid].role = r; });
    return { ti, members: g, x: 0, z: 0, v: 0, crash: 0, stumble: 0, done: false, place: -1, doneT: 0, crashes: 0, lastK: -1 };
  });
  let order = 0;
  const sim = {
    t: 0, done: false, pids, P, teams, obs, fx: [], remote: false, endAt: 0,
    /** Conductor y empujador actuales (si uno se va, el otro hace las dos cosas). */
    roles(tm) {
      const act = tm.members.filter((pid) => P[pid].active);
      return { drv: act[0], push: act[act.length - 1] };
    },
    step(dt, inputs) {
      if (sim.done) return;
      sim.t += dt;
      if (sim.remote) return; // el invitado solo dibuja lo que manda el anfitrión
      for (const tm of teams) {
        const { drv, push } = sim.roles(tm);
        if (drv === undefined) continue;
        const pp = P[push];
        const seq = pressesFrom(pp, inputs[push] || {});
        pp.tok = Math.min(2, pp.tok + CR_MAX_RATE * dt);
        tm.crash = Math.max(0, tm.crash - dt);
        tm.stumble = Math.max(0, tm.stumble - dt);
        if (tm.done) { tm.v *= Math.max(0, 1 - 3 * dt); tm.z += tm.v * dt; continue; }
        for (const k of seq) {
          if (tm.crash > 0 || tm.stumble > 0) { tm.lastK = k; continue; }
          if (k === tm.lastK) { tm.stumble = CR_STUMBLE; tm.v *= 0.45; sim.fx.push({ k: 'stumble', ti: tm.ti }); }
          else if (pp.tok >= 1) { pp.tok -= 1; tm.v = Math.min(CR_VMAX, tm.v + CR_IMP); }
          tm.lastK = k;
        }
        const mx = tm.crash > 0 ? 0 : clamp((inputs[drv] || {}).mx || 0, -1, 1);
        tm.x = clamp(tm.x + mx * STEER * dt, -X_MAX, X_MAX);
        let drag = CR_DRAG;
        const z0 = tm.z;
        for (const o of obs) {
          if (o.k === OBS.BARRO && Math.abs(tm.z - o.z) < 0.9 && Math.abs(tm.x - o.x) < 0.7 + CART_W) drag = 3.2;
        }
        tm.v *= Math.max(0, 1 - drag * dt);
        tm.z += tm.v * dt;
        for (const o of obs) {
          if (o.k !== OBS.CONO || !(z0 < o.z - 0.35 && tm.z >= o.z - 0.35)) continue;
          if (Math.abs(tm.x - o.x) < 0.3 + CART_W) {
            tm.z = o.z - 0.9; tm.v = 0; tm.crash = CR_CRASH; tm.crashes++;
            sim.fx.push({ k: 'crash', ti: tm.ti });
            break;
          }
        }
        if (tm.z >= CR_LEN) {
          tm.done = true; tm.place = order++; tm.doneT = r3(sim.t);
          if (!sim.endAt) sim.endAt = r3(sim.t + CR_LAST);
          sim.fx.push({ k: 'goal', ti: tm.ti });
        }
      }
      const left = teams.filter((tm) => !tm.done && tm.members.some((pid) => P[pid].active)).length;
      if (left === 0 || sim.t >= CR_DURATION || (sim.endAt && sim.t >= sim.endAt)) sim.done = true;
    },
    action() {},
    results() {
      return rankEntries(pids.map((pid) => {
        const tm = teams[P[pid].team];
        return { pid, score: tm.done ? 1000 - tm.place : r3(tm.z), tie: -tm.crashes };
      }));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.endAt],
        pids.map((pid) => [P[pid].active ? 1 : 0]),
        teams.map((tm) => [r3(tm.x), r3(tm.z), r3(tm.v), r3(tm.crash), r3(tm.stumble), tm.done ? 1 : 0, tm.place, tm.crashes, tm.doneT]),
      ];
    },
    applySnapshot(s) {
      const [h, rows, ex] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      sim.endAt = h[2] || 0;
      rows.forEach((row, i) => { if (P[pids[i]]) P[pids[i]].active = !!row[0]; });
      (ex || []).forEach((row, i) => {
        const tm = teams[i];
        if (!tm) return;
        if (row[7] > tm.crashes) sim.fx.push({ k: 'crash', ti: i });
        if (row[4] > tm.stumble + 0.1) sim.fx.push({ k: 'stumble', ti: i });
        if (row[5] && !tm.done) sim.fx.push({ k: 'goal', ti: i });
        [tm.x, tm.z, tm.v, tm.crash, tm.stumble] = row;
        tm.done = !!row[5]; tm.place = row[6]; tm.crashes = row[7]; tm.doneT = row[8];
      });
    },
    botInput(pid, rng) {
      const p = P[pid];
      const tm = teams[p.team];
      const { drv, push } = sim.roles(tm);
      const out = {};
      if (pid === drv) {
        // Mira el próximo obstáculo y se aparta hacia el lado con más hueco
        p.look ??= rng.range(4, 7);
        p.wob ??= rng.range(0, 0.35);
        let tx = 0;
        const o = obs.find((q) => q.z > tm.z - 0.2 && q.z - tm.z < p.look);
        if (o) tx = o.x > 0 ? o.x - 1.15 : o.x + 1.15;
        tx += Math.sin(sim.t * 1.7 + pid) * p.wob;
        out.mx = clamp((tx - tm.x) * 2.2, -1, 1);
      }
      if (pid === push) {
        p.rate ??= rng.range(5.5, 8.5);
        p.err ??= rng.range(0.03, 0.09);
        p.acc ??= 0; p.ba ??= 0; p.bb ??= 0; p.bk ??= 1;
        p.acc += p.rate * (1 / 60) * rng.range(0.6, 1.4);
        while (p.acc >= 1) {
          p.acc -= 1;
          const k = rng.chance(p.err) ? p.bk : 1 - p.bk;
          if (k === 0) p.ba++; else p.bb++;
          p.bk = k;
        }
        out.aCount = p.ba; out.bCount = p.bb;
      }
      return out;
    },
    dropPlayer(pid) { if (P[pid]) P[pid].active = false; },
    hud(pid) {
      const p = P[pid];
      const rest = sim.endAt ? ` · ⏱️ ${Math.max(0, Math.ceil(sim.endAt - sim.t))} s` : '';
      if (!p) return `En meta: ${teams.filter((t) => t.done).length}` + rest;
      const tm = teams[p.team];
      if (tm.done) return `🏁 ¡En meta! (${tm.place + 1}.ª pareja)` + rest;
      const { drv, push } = sim.roles(tm);
      const role = drv === push ? 'Diriges y empujas' : pid === drv ? '🕹️ Diriges' : '💪 Empujas (A-B)';
      return `${role} · faltan ${Math.max(0, Math.ceil(CR_LEN - tm.z))} m` + rest;
    },
  };
  return sim;
}

export default {
  id: 'carretillas',
  name: 'Carrera de carretillas',
  icon: '🛒',
  kind: 'Parejas',
  desc: 'Por parejas: uno va en la carretilla y la dirige esquivando conos y barro; el otro la empuja alternando [A] y [B] (repetir botón hace tropezar). Si sois impares, alguien hace las dos cosas. La pareja comparte puesto.',
  controls: { move: true, a: 'Empujar (alterna con B)', b: 'Empujar (alterna con A)', keys: 'Quien dirige: ←/→ o A/D · Quien empuja: ESPACIO y SHIFT alternando' },
  duration: CR_DURATION,
  resultLabel: (e) => (e.score >= 900 ? `🏁 ${1000 - e.score + 1}.ª pareja` : `${Math.round(e.score)} m`),
  createSim,
  loadView: () => import('./carretillas.view.js'),
};

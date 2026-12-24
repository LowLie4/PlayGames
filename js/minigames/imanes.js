// IMANES — cada jugador es un imán sobre una plataforma flotante. Con ESPACIO cambias de polo:
// polos iguales se repelen y distintos se atraen. Echa a los demás al vacío sin caerte tú.
// La plataforma se va encogiendo. Puntos por aguantar y por cada caída que provoques.
import { rankEntries } from '../points.js';
import { clamp, lerp, moveXZ, collideDiscs, steer, reconcile, syncTime, r3 } from './common.js';

export const IM_DURATION = 50;
export const IM_RADIUS = 0.5;
export const MAG_K = 40; // fuerza del imán (aceleración a 1 m)
export const MAG_MAX = 26; // tope de la aceleración magnética
export const MAG_RANGE = 5.5; // más lejos no se nota
export const FLIP_CD = 0.6; // espera entre cambios de polo
export const PULSE = 10; // empujón instantáneo al cambiar de polo junto a otro imán
export const PULSE_RANGE = 2.6;
export const KILL_PTS = 2; // puntos por cada caída que provocas
const CREDIT_T = 3;
export const MAG_START = 2.5; // los primeros segundos los imanes aún no funcionan // segundos que dura la «autoría» de un empujón

/** Radio de la plataforma en el instante t (se encoge desde el segundo 8). */
export const platRadius = (t) => lerp(7, 2.2, clamp((t - 8) / 32, 0, 1));

/**
 * Aceleración que nota un imán de polo `pa` por otro de polo `pb` a distancia d.
 * Positiva = repulsión (se alejan), negativa = atracción.
 */
export function magForce(pa, pb, d) {
  if (d >= MAG_RANGE) return 0;
  const dd = Math.max(d, 0.9);
  const fade = 1 - smoothEdge(d / MAG_RANGE);
  return clamp((MAG_K * pa * pb) / (dd * dd), -MAG_MAX, MAG_MAX) * fade;
}
// Desvanece la fuerza cerca del alcance máximo para que no haya saltos
const smoothEdge = (u) => (u < 0.7 ? 0 : ((u - 0.7) / 0.3) ** 2);

/** Velocidad que recibe un imán de polo `pb` cuando otro de polo `pa` cambia a su lado (>0 = sale despedido). */
export function pulseKick(pa, pb, d) {
  if (d >= PULSE_RANGE) return 0;
  const k = PULSE * (1 - d / PULSE_RANGE) + 2;
  return pa === pb ? k : -k * 0.4;
}

export function createSim(seed, pids) {
  const n = pids.length;
  const P = {};
  pids.forEach((pid, i) => {
    const a = (i / n) * Math.PI * 2 + 0.3;
    P[pid] = {
      pid, x: Math.sin(a) * 3.6, z: Math.cos(a) * 3.6, vx: 0, vz: 0, face: a + Math.PI,
      pol: i % 2 ? -1 : 1, flipCd: 0, alive: true, outT: -1, fallIdx: -1, y: 0, vy: 0,
      lastBy: -1, lastByT: -9, kills: 0, connected: true,
    };
  });
  const list = pids.map((p) => P[p]);
  let falls = 0;
  const sim = {
    t: 0, done: false, pids, P, fx: [], remote: false, seed,
    get R() { return platRadius(sim.t); },
    step(dt, inputs) {
      if (sim.done) return;
      sim.t += dt;
      const R = platRadius(sim.t);
      const alive = list.filter((p) => p.alive);
      const on = sim.t >= MAG_START;
      if (on && sim.t - dt < MAG_START) sim.fx.push({ k: 'on' });
      // Fuerzas magnéticas por parejas (acción y reacción)
      for (let i = 0; on && i < alive.length; i++) {
        for (let j = i + 1; j < alive.length; j++) {
          const a = alive[i], b = alive[j];
          let nx = b.x - a.x, nz = b.z - a.z;
          const d = Math.hypot(nx, nz) || 0.001;
          const f = magForce(a.pol, b.pol, d);
          if (!f) continue;
          nx /= d; nz /= d;
          a.vx -= nx * f * dt; a.vz -= nz * f * dt;
          b.vx += nx * f * dt; b.vz += nz * f * dt;
          // Quien te empuja (o te arrastra) con fuerza se lleva el mérito si caes
          if (Math.abs(f) > 3) { a.lastBy = b.pid; a.lastByT = sim.t; b.lastBy = a.pid; b.lastByT = sim.t; }
        }
      }
      for (const p of list) {
        if (!p.alive) {
          if (p.y > -8) { p.vy -= 18 * dt; p.y += p.vy * dt; p.x += p.vx * dt; p.z += p.vz * dt; }
          continue;
        }
        p.flipCd = Math.max(0, p.flipCd - dt);
        const inp = sim.remote && inputs[p.pid] === undefined ? null : (p.connected && inputs[p.pid]) || {};
        if (!inp) { p.x += p.vx * dt; p.z += p.vz * dt; continue; }
        if (inp.aPress && p.flipCd <= 0) {
          p.pol = -p.pol; p.flipCd = FLIP_CD;
          sim.fx.push({ k: 'flip', pid: p.pid, pol: p.pol });
          if (!sim.remote && sim.t >= MAG_START) pulse(p);
        }
        // Mucha inercia: cuesta frenar y los imanes te arrastran
        moveXZ(p, inp, dt, { accel: 12, max: 4.4, friction: 1.4 });
        const sp = Math.hypot(p.vx, p.vz);
        if (sp > 11) { p.vx *= 11 / sp; p.vz *= 11 / sp; }
      }
      if (sim.remote) return;
      for (const [a, b] of collideDiscs(alive, IM_RADIUS, { restitution: 0.7 })) {
        a.lastBy = b.pid; a.lastByT = sim.t; b.lastBy = a.pid; b.lastByT = sim.t;
      }
      for (const p of alive) if (Math.hypot(p.x, p.z) > R + IM_RADIUS * 0.3) fall(p);
      const left = list.filter((p) => p.alive && p.connected);
      if ((n > 1 && left.length <= 1) || left.length === 0 || sim.t >= IM_DURATION) sim.done = true;
    },
    action() {},
    results() {
      const standing = list.filter((p) => p.alive && p.connected).length;
      return rankEntries(list.map((p) => {
        // Aguantar: un punto por cada jugador que cayó antes que tú (+2 si sigues en pie al final)
        const surv = p.alive && p.connected ? n - standing + 2 : Math.max(0, p.fallIdx);
        return { pid: p.pid, score: p.connected || p.kills ? surv + p.kills * KILL_PTS : -1, tie: p.alive ? 999 : p.outT, kills: p.kills, alive: p.alive && p.connected };
      }));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, falls],
        list.map((p) => [r3(p.x), r3(p.z), r3(p.vx), r3(p.vz), r3(p.face), p.pol, p.alive ? 1 : 0, p.outT, r3(p.y), p.flipCd > 0 ? 1 : 0, p.connected ? 1 : 0, p.kills, p.fallIdx]),
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      falls = h[2];
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        const was = p.alive;
        if (p.pol !== row[5] && p.pid !== selfPid) sim.fx.push({ k: 'flip', pid: p.pid, pol: row[5] });
        p.pol = row[5];
        p.alive = !!row[6]; p.outT = row[7]; p.connected = !!row[10]; p.kills = row[11]; p.fallIdx = row[12];
        if (row[9] && p.flipCd <= 0) p.flipCd = FLIP_CD * 0.5;
        if (was && !p.alive) { sim.fx.push({ k: 'fall', pid: p.pid }); p.vy = 2; }
        const remote = { x: row[0], z: row[1], vx: row[2], vz: row[3] };
        if (p.pid === selfPid && p.alive) {
          reconcile(p, remote, ['x', null, 'z'], { snap: 1.3, blend: 0.2 });
          if (Math.hypot(p.vx - remote.vx, p.vz - remote.vz) > 4) { p.vx = remote.vx; p.vz = remote.vz; }
          return;
        }
        if (p.alive) { Object.assign(p, remote); p.face = row[4]; } else p.y = row[8];
      });
    },
    botInput(pid, rng) {
      const p = P[pid];
      if (!p.alive) return {};
      p.mood ??= rng.range(0.2, 1);
      const R = platRadius(sim.t);
      const r = Math.hypot(p.x, p.z);
      // Fuerza radial (hacia fuera > 0) que noto con mi polo actual y con el contrario
      let outNow = 0, outFlip = 0;
      for (const o of list) {
        if (o === p || !o.alive) continue;
        let nx = p.x - o.x, nz = p.z - o.z;
        const d = Math.hypot(nx, nz) || 0.001;
        nx /= d; nz /= d;
        const rx = r > 0.01 ? p.x / r : 0, rz = r > 0.01 ? p.z / r : 0;
        const dot = nx * rx + nz * rz;
        outNow += magForce(p.pol, o.pol, d) * dot;
        outFlip += magForce(-p.pol, o.pol, d) * dot;
      }
      p.think = (p.think ?? 0) - 1 / 60;
      const inp = { mx: 0, my: 0 };
      let wantFlip = false;
      if (p.think <= 0) {
        p.think = rng.range(0.25, 0.7) / (0.6 + p.mood * 0.6);
        // Elige víctima: la más cercana, mejor si está cerca del borde
        let best = null, bs = -1e9;
        for (const o of list) {
          if (o === p || !o.alive) continue;
          const d = Math.hypot(o.x - p.x, o.z - p.z);
          const s = Math.hypot(o.x, o.z) * 0.6 - d + rng.range(-1.5, 1.5);
          if (s > bs) { bs = s; best = o; }
        }
        p.target = best ? best.pid : -1;
        // Volver al centro si estoy cerca del borde (no siempre se dan cuenta a tiempo)
        p.retreat = r > R - 0.9 - p.mood * 0.6 && rng.chance(0.55 + p.mood * 0.35);
        // ¿Salvarme? Si me empujan hacia fuera estando cerca del borde, cambio de polo
        if (r > R - 2 && outNow > 2 && outFlip < outNow - 2) wantFlip = true;
        else if (best) {
          const d = Math.hypot(best.x - p.x, best.z - p.z);
          const br = Math.hypot(best.x, best.z);
          // Si la víctima está más cerca del borde que yo: mismo polo para echarla
          const wantRepel = br > r && d < 3.5;
          if (wantRepel && p.pol !== best.pol && rng.chance(0.4 + p.mood * 0.5)) wantFlip = true;
          // Si yo estoy más fuera, polo contrario no: me arrastraría; repeler me echa a mí
          if (!wantRepel && r > br && p.pol === best.pol && d < 3 && rng.chance(0.5)) wantFlip = true;
        }
        if (rng.chance(0.04)) wantFlip = true; // a veces se lía
      }
      const t = P[p.target];
      let tx = 0, tz = 0;
      if (t && t.alive) {
        // Colocarse entre el centro y la víctima, para empujarla hacia fuera
        const br = Math.hypot(t.x, t.z) || 1;
        const k = Math.max(0, br - 2) / br;
        tx = t.x * k; tz = t.z * k;
      }
      // Si estoy muy fuera, primero volver hacia el centro
      if (p.retreat) { tx = p.x * 0.3; tz = p.z * 0.3; }
      tx += Math.sin(sim.t * 0.9 + pid) * 0.5;
      tz += Math.cos(sim.t * 0.8 + pid * 2) * 0.5;
      Object.assign(inp, steer(p, tx, tz, 0.4));
      if (wantFlip && p.flipCd <= 0) inp.aPress = true;
      if (rng.chance(0.004)) p.mood = rng.range(0.2, 1);
      return inp;
    },
    dropPlayer(pid) {
      const p = P[pid];
      if (!p) return;
      p.connected = false;
      if (p.alive) { p.alive = false; p.outT = r3(sim.t); p.fallIdx = falls++; }
    },
    hud(pid) {
      const a = list.filter((p) => p.alive).length;
      const me = P[pid];
      if (!me) return `🧲 En pie: ${a}/${n}`;
      const pol = me.pol > 0 ? '🔴 Polo +' : '🔵 Polo −';
      return `🧲 ${pol} · En pie: ${a}/${n}` + (me.kills ? ` · 💥 ${me.kills}` : '') + (!me.alive ? ' · ¡AL VACÍO!' : '');
    },
  };
  /** Al cambiar de polo, el campo da un latigazo: los cercanos salen despedidos (o atraídos). */
  function pulse(p) {
    for (const o of list) {
      if (o === p || !o.alive) continue;
      let nx = o.x - p.x, nz = o.z - p.z;
      const d = Math.hypot(nx, nz) || 0.001;
      const k = pulseKick(p.pol, o.pol, d);
      if (!k) continue;
      nx /= d; nz /= d;
      o.vx += nx * k; o.vz += nz * k;
      p.vx -= nx * k * 0.35; p.vz -= nz * k * 0.35;
      o.lastBy = p.pid; o.lastByT = sim.t;
      if (k > 0) sim.fx.push({ k: 'zap', pid: o.pid, from: p.pid, x: (p.x + o.x) / 2, z: (p.z + o.z) / 2 });
    }
  }
  function fall(p) {
    p.alive = false; p.outT = r3(sim.t); p.vy = 2; p.fallIdx = falls++;
    const by = P[p.lastBy];
    const credited = by && by !== p && sim.t - p.lastByT <= CREDIT_T;
    if (credited) by.kills++;
    sim.fx.push({ k: 'fall', pid: p.pid, by: credited ? by.pid : -1 });
  }
  return sim;
}

export default {
  id: 'imanes',
  name: 'Imanes',
  icon: '🧲',
  kind: 'Caos físico',
  desc: 'Eres un imán: con [A] cambias de polo. Polos iguales se repelen y distintos se atraen. ¡Echa a los demás de la plataforma sin caerte tú! La plataforma se encoge. Puntos por aguantar y por cada caída que provoques.',
  controls: { move: true, a: 'Cambiar polo', tap: 'Joystick para moverte, A para cambiar de polo', keys: 'WASD/flechas para moverte, [A] para cambiar de polo' },
  duration: IM_DURATION,
  resultLabel: (e) => (e.score < 0 ? 'Desconectado' : `${e.alive ? '¡En pie!' : 'Al vacío'}${e.kills ? ` · 💥 ${e.kills}` : ''} · ${e.score} pts`),
  createSim,
  loadView: () => import('./imanes.view.js'),
};

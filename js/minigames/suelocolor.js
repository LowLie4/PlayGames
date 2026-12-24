// SUELO DE COLORES — una rejilla de baldosas de colores. Se anuncia un color y hay que plantarse
// encima de una baldosa de ese color antes de que se acabe el tiempo: las demás se hunden y quien
// esté fuera cae al vacío. Cada ronda hay menos baldosas buenas y menos tiempo. Se puede empujar.
import { rankEntries } from '../points.js';
import { makeRng, mixSeed } from '../rng.js';
import { clamp, lerp, moveXZ, collideDiscs, steer, reconcile, syncTime, r3 } from './common.js';

export const SC_DURATION = 60;
export const SC_N = 8; // baldosas por lado
export const SC_TILE = 1.6; // tamaño de una baldosa
export const SC_HALF = (SC_N * SC_TILE) / 2; // semiancho del suelo
export const SC_RADIUS = 0.45;
export const SC_ROUNDS = 24; // rondas planificadas (sobran: el tiempo corta antes)
export const READY_T = 1.5; // pausa al empezar
export const DROP_T = 1.1; // tiempo con las baldosas malas hundidas
export const RESET_T = 0.6; // vuelven a subir
export const PH = { READY: 0, CALL: 1, DROP: 2, RESET: 3 };
export const COLORS = [
  { name: 'ROJO', hex: '#ff4b4b', emoji: '🟥' },
  { name: 'NARANJA', hex: '#ff9f1c', emoji: '🟧' },
  { name: 'AMARILLO', hex: '#ffe14d', emoji: '🟨' },
  { name: 'VERDE', hex: '#3ccf6e', emoji: '🟩' },
  { name: 'AZUL', hex: '#3b8bff', emoji: '🟦' },
  { name: 'MORADO', hex: '#a45cff', emoji: '🟪' },
];
const DASH_V = 9, DASH_T = 0.25, DASH_CD = 1.3, KNOCK = 7;

/** Tiempo para encontrar el color en la ronda ri (se acorta). */
export const callTime = (ri) => r3(lerp(3.2, 1.3, clamp(ri / 10, 0, 1)));

/**
 * Plan de rondas: [{target, tiles: [color por baldosa, fila a fila]}].
 * Cada ronda hay menos baldosas del color pedido (como mínimo 3).
 */
export function sueloPlan(seed) {
  const rng = makeRng(mixSeed(seed, 'suelocolor'));
  const total = SC_N * SC_N;
  const plan = [];
  let last = -1;
  for (let ri = 0; ri < SC_ROUNDS; ri++) {
    let target = rng.int(0, COLORS.length - 1);
    if (target === last) target = (target + 1 + rng.int(0, COLORS.length - 2)) % COLORS.length;
    last = target;
    const good = Math.max(3, Math.round(total * lerp(0.22, 0.06, clamp(ri / 14, 0, 1))));
    // Baldosas buenas repartidas al azar; el resto, de los otros colores
    const idx = rng.shuffle([...Array(total).keys()]);
    const tiles = new Array(total);
    idx.forEach((k, j) => {
      if (j < good) tiles[k] = target;
      else tiles[k] = (target + 1 + rng.int(0, COLORS.length - 2)) % COLORS.length;
    });
    plan.push({ target, tiles });
  }
  return plan;
}

/** Índice de la baldosa bajo (x, z), o -1 si está fuera del suelo. */
export function tileAt(x, z) {
  const c = Math.floor((x + SC_HALF) / SC_TILE), r = Math.floor((z + SC_HALF) / SC_TILE);
  if (c < 0 || r < 0 || c >= SC_N || r >= SC_N) return -1;
  return r * SC_N + c;
}
/** Centro de la baldosa k. */
export const tileCenter = (k) => ({ x: -SC_HALF + ((k % SC_N) + 0.5) * SC_TILE, z: -SC_HALF + (Math.floor(k / SC_N) + 0.5) * SC_TILE });

export function createSim(seed, pids) {
  const plan = sueloPlan(seed);
  const n = pids.length;
  const P = {};
  pids.forEach((pid, i) => {
    const a = (i / n) * Math.PI * 2 + 0.3;
    P[pid] = { pid, x: Math.cos(a) * 3.5, z: Math.sin(a) * 3.5, vx: 0, vz: 0, face: a + Math.PI, y: 0, fallV: 0, alive: true, outT: -1, rounds: 0, dashT: 0, dashCd: 0, stun: 0, connected: true };
  });
  const list = pids.map((p) => P[p]);

  const sim = {
    t: 0, done: false, pids, P, fx: [], remote: false, plan,
    round: 0, ph: PH.READY, phT: 0,
    get cur() { return plan[Math.min(sim.round, plan.length - 1)]; },
    /** Segundos que quedan de la fase actual. */
    get left() {
      const len = sim.ph === PH.READY ? READY_T : sim.ph === PH.CALL ? callTime(sim.round) : sim.ph === PH.DROP ? DROP_T : RESET_T;
      return Math.max(0, len - sim.phT);
    },
    /** ¿Hay suelo en la baldosa k ahora mismo? */
    solid(k) {
      if (k < 0) return false;
      return sim.ph !== PH.DROP || sim.cur.tiles[k] === sim.cur.target;
    },
    step(dt, inputs) {
      if (sim.done) return;
      sim.t += dt;
      sim.phT += dt;
      for (const p of list) {
        p.dashT = Math.max(0, p.dashT - dt);
        p.dashCd = Math.max(0, p.dashCd - dt);
        p.stun = Math.max(0, p.stun - dt);
        if (!p.alive) { // cayendo al vacío
          p.fallV += 22 * dt; p.y = Math.max(-30, p.y - p.fallV * dt);
          p.x += p.vx * dt * 0.5; p.z += p.vz * dt * 0.5;
          continue;
        }
        if (!p.connected) continue;
        const inp = sim.remote && inputs[p.pid] === undefined ? null : inputs[p.pid] || {};
        if (!inp) { p.x += p.vx * dt; p.z += p.vz * dt; continue; }
        if (inp.aPress && p.dashCd <= 0 && p.stun <= 0) {
          p.vx += Math.sin(p.face) * DASH_V; p.vz += Math.cos(p.face) * DASH_V;
          p.dashT = DASH_T; p.dashCd = DASH_CD;
          sim.fx.push({ k: 'dash', pid: p.pid });
        }
        moveXZ(p, p.stun > 0 ? {} : inp, dt, { accel: 34, max: 6.2, friction: 6 });
      }
      if (sim.remote) return;
      const live = list.filter((p) => p.alive && p.connected);
      for (const [a, b, rv] of collideDiscs(live, SC_RADIUS, { restitution: 1 })) {
        if (a.dashT > 0 && b.dashT <= 0) knock(a, b);
        else if (b.dashT > 0 && a.dashT <= 0) knock(b, a);
        else if (rv < -3) sim.fx.push({ k: 'bump', x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
      }
      // Fases
      if (sim.ph === PH.READY && sim.phT >= READY_T) setPhase(PH.CALL);
      else if (sim.ph === PH.CALL && sim.phT >= callTime(sim.round)) setPhase(PH.DROP);
      else if (sim.ph === PH.DROP && sim.phT >= DROP_T) {
        for (const p of live) if (p.alive) p.rounds = sim.round + 1;
        setPhase(PH.RESET);
      } else if (sim.ph === PH.RESET && sim.phT >= RESET_T) {
        sim.round = Math.min(sim.round + 1, plan.length - 1);
        setPhase(PH.CALL);
      }
      // Caídas: fuera del suelo o encima de una baldosa hundida
      for (const p of live) {
        if (!sim.solid(tileAt(p.x, p.z))) {
          p.alive = false; p.outT = r3(sim.t); p.fallV = 0;
          sim.fx.push({ k: 'fall', pid: p.pid, x: p.x, z: p.z });
        }
      }
      const alive = list.filter((p) => p.alive && p.connected);
      if ((n > 1 && alive.length <= 1) || (n === 1 && alive.length === 0) || sim.t >= SC_DURATION) {
        sim.done = true;
        if (n > 1 && alive.length === 1) sim.fx.push({ k: 'win', pid: alive[0].pid });
      }
    },
    action() {},
    results() {
      // Puntos = rondas superadas; el último en pie, una más. Desempata quién cayó más tarde.
      const alive = list.filter((p) => p.alive && p.connected);
      return rankEntries(list.map((p) => {
        const on = p.alive && p.connected;
        const bonus = on && alive.length === 1 && n > 1 ? 1 : 0;
        return { pid: p.pid, score: p.connected || !p.alive ? p.rounds + bonus : -1, tie: on ? 999 : Math.max(0, p.outT), alive: on };
      }));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.round, sim.ph, r3(sim.phT)],
        list.map((p) => [r3(p.x), r3(p.z), r3(p.vx), r3(p.vz), r3(p.face), p.alive ? 1 : 0, p.outT, r3(p.y), p.dashT > 0 ? 1 : 0, p.connected ? 1 : 0, p.rounds]),
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      if (h[2] !== sim.round || h[3] !== sim.ph) { sim.round = h[2]; sim.ph = h[3]; pushPhaseFx(); }
      sim.phT = h[4];
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        const wasAlive = p.alive;
        p.alive = !!row[5]; p.outT = row[6]; p.connected = !!row[9]; p.rounds = row[10];
        if (wasAlive && !p.alive) sim.fx.push({ k: 'fall', pid: p.pid, x: row[0], z: row[1] });
        if (!p.alive) { p.y = Math.min(p.y, row[7]); return; }
        p.y = 0;
        const remote = { x: row[0], z: row[1], vx: row[2], vz: row[3] };
        if (p.pid === selfPid) {
          reconcile(p, remote, ['x', null, 'z'], { snap: 1.2, blend: 0.2 });
          if (Math.hypot(p.vx - remote.vx, p.vz - remote.vz) > 4) { p.vx = remote.vx; p.vz = remote.vz; }
          return;
        }
        Object.assign(p, remote);
        p.face = row[4];
        p.dashT = row[8] ? DASH_T : 0;
      });
    },
    botInput(pid, rng) {
      const p = P[pid];
      if (!p.alive) return {};
      p.skill ??= rng.range(0.35, 1);
      // Al cambiar de ronda, cada bot decide cuándo reacciona y si se equivoca
      if (p.botRound !== sim.round || p.botPh !== sim.ph) {
        p.botRound = sim.round; p.botPh = sim.ph;
        if (sim.ph === PH.CALL) {
          p.react = rng.range(0.15, 0.85) * (1.4 - p.skill);
          const wrongP = lerp(0.04, 0.22, clamp(sim.round / 10, 0, 1)) * (1.3 - p.skill);
          p.wrong = rng.chance(wrongP) ? rng.int(0, SC_N * SC_N - 1) : -1;
          p.goal = -1;
        }
      }
      const cur = sim.cur;
      if (sim.ph === PH.READY || sim.ph === PH.RESET) return steer(p, p.x * 0.6, p.z * 0.6, 0.5);
      if (sim.ph === PH.CALL && sim.phT < p.react) return { mx: 0, my: 0 };
      // Elegir baldosa: la buena más cercana (o una mala si se ha liado)
      if (p.goal < 0 || cur.tiles[p.goal] === undefined) {
        if (p.wrong >= 0) p.goal = p.wrong;
        else {
          let best = -1, bd = 1e9;
          cur.tiles.forEach((c, k) => {
            if (c !== cur.target) return;
            const tc = tileCenter(k);
            let d = Math.hypot(tc.x - p.x, tc.z - p.z);
            // Evitar las abarrotadas
            for (const o of list) {
              if (o === p || !o.alive) continue;
              if (tileAt(o.x, o.z) === k) d += 2;
              if (o.goal === k && o.botRound === sim.round) d += 2.5;
            }
            if (d < bd) { bd = d; best = k; }
          });
          p.goal = best;
        }
      }
      // Si su baldosa ya está ocupada y aún no ha llegado, busca otra
      if (p.goal >= 0 && p.wrong < 0 && tileAt(p.x, p.z) !== p.goal && rng.chance(0.05)) {
        for (const o of list) if (o !== p && o.alive && tileAt(o.x, o.z) === p.goal) { p.goal = -1; break; }
      }
      // Quien iba mal se da cuenta a veces a mitad de camino
      if (p.wrong >= 0 && sim.ph === PH.CALL && sim.phT > p.react + 0.6 && rng.chance(0.04 * p.skill)) { p.wrong = -1; p.goal = -1; }
      if (p.goal < 0) return { mx: 0, my: 0 };
      const g = tileCenter(p.goal);
      const inp = steer(p, g.x + rng.range(-0.15, 0.15), g.z + rng.range(-0.15, 0.15), 0.7);
      if (Math.hypot(g.x - p.x, g.z - p.z) < 0.35) { inp.mx = 0; inp.my = 0; }
      // Empujón a quien está cerca justo antes de que caigan las baldosas
      let near = null;
      for (const o of list) if (o !== p && o.alive && o.connected && Math.hypot(o.x - p.x, o.z - p.z) < 1.6) near = o;
      if (near && sim.ph === PH.CALL && sim.left < 0.8 && p.dashCd <= 0 && rng.chance(0.025 * (1.2 - p.skill))) {
        p.face = Math.atan2(near.x - p.x, near.z - p.z);
        inp.aPress = true;
      }
      return inp;
    },
    dropPlayer(pid) { if (P[pid]) P[pid].connected = false; },
    hud(pid) {
      const p = P[pid];
      const alive = list.filter((o) => o.alive && o.connected).length;
      const c = COLORS[sim.cur.target];
      const head = sim.ph === PH.READY ? '🎨 ¡Atentos!' : sim.ph === PH.CALL ? `${c.emoji} ¡${c.name}!` : sim.ph === PH.DROP ? '💥 ¡Abajo!' : '🎨 Nuevo suelo…';
      const me = p && !p.alive ? ' · 💀 Caíste' : '';
      return `${head} · Ronda ${sim.round + 1} · En pie ${alive}/${n}${me}`;
    },
  };
  function setPhase(ph) {
    sim.ph = ph; sim.phT = 0;
    pushPhaseFx();
  }
  function pushPhaseFx() {
    if (sim.ph === PH.CALL) sim.fx.push({ k: 'call', round: sim.round, target: sim.cur.target });
    if (sim.ph === PH.DROP) sim.fx.push({ k: 'drop' });
    if (sim.ph === PH.RESET) sim.fx.push({ k: 'reset' });
  }
  function knock(from, to) {
    let nx = to.x - from.x, nz = to.z - from.z;
    const d = Math.hypot(nx, nz) || 1;
    nx /= d; nz /= d;
    to.vx += nx * KNOCK; to.vz += nz * KNOCK;
    to.stun = 0.3;
    from.vx *= 0.4; from.vz *= 0.4;
    from.dashT = 0;
    sim.fx.push({ k: 'smash', pid: to.pid, by: from.pid, x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 });
  }
  return sim;
}

export default {
  id: 'suelocolor',
  name: 'Suelo de colores',
  icon: '🟦',
  kind: 'Caos físico',
  desc: 'Se anuncia un color: súbete a una baldosa de ese color antes de que acabe el tiempo, porque las demás se hunden. Cada ronda hay menos baldosas buenas y menos tiempo. Empuja con [A]. El último en pie gana.',
  controls: { move: true, a: 'Empujar', tap: 'Joystick para moverte, A para empujar', keys: 'WASD/flechas para moverte, [A] para empujar' },
  duration: SC_DURATION,
  resultLabel: (e) => (e.score < 0 ? 'Se fue' : e.alive ? `¡En pie! · ${e.score} rondas` : `${e.score} ${e.score === 1 ? 'ronda' : 'rondas'}`),
  createSim,
  loadView: () => import('./suelocolor.view.js'),
};

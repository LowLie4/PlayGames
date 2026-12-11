// HOCKEY DE MESA — torneo por eliminatorias: partidos a la vez en varias mesas, el que gana pasa de
// ronda y quien pierde mira el resto. Cada partido es a 3 goles (o el que vaya ganando al acabar el
// tiempo; si hay empate, gol de oro). El mazo se mueve con el ratón (o con WASD) por tu media mesa.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, r3, syncTime } from './common.js';
import { bracketOrder, bracketRound, tableX } from './mesas.js';

export const HK_DURATION = 140;
export const HW = 1.6, HL = 2.6; // medio ancho y medio largo de la mesa
export const GOAL_W = 0.72; // medio ancho de la portería
export const MR = 0.28, PKR = 0.17; // radios del mazo y del disco
export const MALLET_SPEED = 9, PMAX = 11, FRICTION = 0.45, REST = 0.85;
export const GOALS = 3, MATCH_T = 30, GOLDEN = 10;
export const PAUSE = 3.5, START_WAIT = 1.2, GOAL_WAIT = 1;
export const STAGE = { PLAY: 0, PAUSE: 1, OVER: 2 };

export function createSim(seed, pids) {
  const nTables = Math.ceil(pids.length / 2);
  const P = {};
  for (const pid of pids) P[pid] = { pid, x: 0, z: 0, vx: 0, vz: 0, table: -1, side: 0, goals: 0, out: -1, connected: true, wins: 0 };
  const list = pids.map((p) => P[p]);
  const tables = [...Array(nTables)].map((_, i) => ({ i, x: tableX(i, nTables), a: null, b: null, px: 0, pz: 0, vx: 0, vz: 0, sa: 0, sb: 0, wait: 0, tt: 0, fin: 0, win: null }));
  let alive = bracketOrder(seed, pids);
  let round = -1, stage = STAGE.PAUSE, stageT = 1.5, champion = null, bye = null;

  const homeZ = (side) => (side ? -1 : 1) * (HL - 0.6);

  function startRound() {
    round++;
    const br = bracketRound(alive);
    bye = br.bye;
    for (const p of list) p.table = -1;
    tables.forEach((tb, i) => {
      const pr = br.pairs[i];
      Object.assign(tb, { a: pr ? pr[0] : null, b: pr ? pr[1] : null, px: 0, pz: ((round + i) % 2 ? -1 : 1) * HL * 0.35, vx: 0, vz: 0, sa: 0, sb: 0, wait: START_WAIT, tt: 0, fin: pr ? 0 : 1, win: null });
      if (!pr) return;
      for (const [pid, side] of [[pr[0], 0], [pr[1], 1]]) Object.assign(P[pid], { table: i, side, x: 0, z: homeZ(side), vx: 0, vz: 0 });
      // Si alguien ya no está, gana el otro sin jugar
      const da = !P[pr[0]].connected, db = !P[pr[1]].connected;
      if (da || db) finish(tb, da ? 1 : 0, 'nopresentado');
    });
    stage = STAGE.PLAY;
    sim.fx.push({ k: 'round', r: round });
  }

  function finish(tb, side, why) {
    if (tb.fin) return;
    tb.fin = 1;
    tb.win = side ? tb.b : tb.a;
    const loser = side ? tb.a : tb.b;
    P[tb.win].wins++;
    P[loser].out = round;
    sim.fx.push({ k: 'win', table: tb.i, pid: tb.win, loser, why });
  }

  function endRound() {
    const winners = tables.filter((tb) => tb.a != null).map((tb) => tb.win);
    alive = bye != null ? [bye, ...winners] : winners; // quien pasó solo, el primero (así no repite)
    if (alive.length <= 1) {
      champion = alive[0] ?? null;
      stage = STAGE.OVER; stageT = 2.5;
      sim.fx.push({ k: 'champion', pid: champion });
    } else { stage = STAGE.PAUSE; stageT = PAUSE; }
  }

  function goal(tb, side) {
    if (side) tb.sb++; else tb.sa++;
    const scorer = side ? tb.b : tb.a;
    P[scorer].goals++;
    sim.fx.push({ k: 'goal', table: tb.i, side, pid: scorer });
    // El disco sale del lado de quien lo ha encajado
    tb.px = 0; tb.pz = (side ? 1 : -1) * HL * 0.35; tb.vx = tb.vz = 0;
    tb.wait = GOAL_WAIT;
    if ((side ? tb.sb : tb.sa) >= GOALS) finish(tb, side, 'goles');
    else if (tb.tt >= MATCH_T) finish(tb, side, 'oro');
  }

  function stepPuck(tb, dt) {
    const f = Math.max(0, 1 - FRICTION * dt);
    tb.vx *= f; tb.vz *= f;
    tb.px += tb.vx * dt; tb.pz += tb.vz * dt;
    if (Math.abs(tb.px) > HW - PKR) { tb.px = Math.sign(tb.px) * (HW - PKR); tb.vx = -tb.vx * REST; if (!sim.remote) sim.fx.push({ k: 'wall', table: tb.i }); }
    if (Math.abs(tb.pz) > HL - PKR) {
      if (Math.abs(tb.px) < GOAL_W && !sim.remote) { goal(tb, tb.pz > 0 ? 1 : 0); return; }
      tb.pz = Math.sign(tb.pz) * (HL - PKR); tb.vz = -tb.vz * REST;
      if (!sim.remote) sim.fx.push({ k: 'wall', table: tb.i });
    }
    if (sim.remote) return;
    for (const pid of [tb.a, tb.b]) {
      const m = P[pid];
      let nx = tb.px - m.x, nz = tb.pz - m.z;
      const d = Math.hypot(nx, nz);
      if (d >= MR + PKR || d < 1e-5) continue;
      nx /= d; nz /= d;
      tb.px = m.x + nx * (MR + PKR); tb.pz = m.z + nz * (MR + PKR);
      const rv = (tb.vx - m.vx) * nx + (tb.vz - m.vz) * nz;
      if (rv < 0) {
        tb.vx -= (1 + REST) * rv * nx; tb.vz -= (1 + REST) * rv * nz;
        const sp = Math.hypot(tb.vx, tb.vz);
        if (sp > PMAX) { tb.vx *= PMAX / sp; tb.vz *= PMAX / sp; }
        sim.fx.push({ k: 'hit', table: tb.i, pid, power: r3(-rv) });
      }
    }
  }

  const sim = {
    t: 0, done: false, pids, P, tables, fx: [], remote: false,
    get round() { return round; }, get stage() { return stage; }, get stageT() { return stageT; }, get champion() { return champion; }, get alive() { return alive; }, get bye() { return bye; },
    step(dt, inputs) {
      if (sim.done) return;
      sim.t += dt;
      if (!sim.remote) {
        if (stage !== STAGE.PLAY) {
          stageT -= dt;
          if (stageT <= 0) { if (stage === STAGE.OVER) { sim.done = true; return; } startRound(); }
        }
      }
      // Mazos (cada uno en su media mesa)
      for (const p of list) {
        if (p.table < 0 || !p.connected) continue;
        const inp = sim.remote && inputs[p.pid] === undefined ? null : inputs[p.pid] || {};
        if (!inp) continue;
        const tb = tables[p.table];
        const s = p.side ? -1 : 1;
        let tx, tz;
        if (inp.aim) { tx = (inp.tx ?? 0) - tb.x; tz = inp.tz ?? 0; }
        else { tx = p.x + s * (inp.mx || 0) * 2; tz = p.z + s * (inp.my || 0) * 2; }
        tx = clamp(tx, -HW + MR, HW - MR);
        tz = p.side ? clamp(tz, -HL + MR, -MR - 0.05) : clamp(tz, MR + 0.05, HL - MR);
        const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
        const k = d > MALLET_SPEED * dt ? (MALLET_SPEED * dt) / d : 1;
        p.vx = (dx * k) / dt; p.vz = (dz * k) / dt;
        p.x += dx * k; p.z += dz * k;
      }
      if (stage !== STAGE.PLAY) return;
      for (const tb of tables) {
        if (tb.a == null || tb.fin) continue;
        tb.tt += dt;
        if (tb.wait > 0) { tb.wait -= dt; continue; }
        // Pasos pequeños para que el disco rápido no atraviese el mazo
        for (let i = 0; i < 2 && !tb.fin && tb.wait <= 0; i++) stepPuck(tb, dt / 2);
        if (sim.remote || tb.fin) continue;
        if (tb.tt >= MATCH_T && tb.sa !== tb.sb) finish(tb, tb.sb > tb.sa ? 1 : 0, 'tiempo');
        else if (tb.tt >= MATCH_T + GOLDEN) {
          const coin = makeRng(mixSeed(seed, 'moneda', round, tb.i)).next() < 0.5 ? 0 : 1;
          finish(tb, coin, 'moneda');
        }
      }
      if (!sim.remote && tables.every((tb) => tb.a == null || tb.fin)) endRound();
      if (!sim.remote && sim.t >= HK_DURATION - 0.5) sim.done = true;
    },
    action() {},
    results() {
      // Campeón arriba; luego según la ronda en que cayó cada uno; desempata quien marcó más
      const R = round + 1;
      return rankEntries(list.map((p) => ({
        pid: p.pid,
        score: !p.connected && p.pid !== champion ? -1 : p.pid === champion ? 1000 : p.out >= 0 ? (p.out + 1) * 10 : R * 10 + 5,
        tie: p.goals,
      })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, round, stage, r3(stageT), champion ?? -1, bye ?? -1],
        list.map((p) => [r3(p.x), r3(p.z), p.goals, p.connected ? 1 : 0, p.out, p.table, p.side, p.wins]),
        tables.map((tb) => [tb.a ?? -1, tb.b ?? -1, r3(tb.px), r3(tb.pz), r3(tb.vx), r3(tb.vz), tb.sa, tb.sb, r3(tb.wait), r3(tb.tt), tb.fin, tb.win ?? -1]),
        alive.slice(),
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows, tbs, al] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      if (h[2] !== round && h[2] >= 0) sim.fx.push({ k: 'round', r: h[2] });
      round = h[2]; stage = h[3]; stageT = h[4];
      const ch = h[5] >= 0 ? h[5] : null;
      if (ch != null && champion == null) sim.fx.push({ k: 'champion', pid: ch });
      champion = ch; bye = h[6] >= 0 ? h[6] : null;
      if (Array.isArray(al)) alive = al;
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        const moved = p.table !== row[5] || p.side !== row[6];
        p.goals = row[2]; p.connected = !!row[3]; p.out = row[4]; p.table = row[5]; p.side = row[6]; p.wins = row[7];
        if (p.pid !== selfPid || moved) { p.vx = (row[0] - p.x) * 20; p.vz = (row[1] - p.z) * 20; p.x = row[0]; p.z = row[1]; }
      });
      (tbs || []).forEach((row, i) => {
        const tb = tables[i];
        if (!tb) return;
        if (row[6] > tb.sa) sim.fx.push({ k: 'goal', table: i, side: 0, pid: row[0] });
        if (row[7] > tb.sb) sim.fx.push({ k: 'goal', table: i, side: 1, pid: row[1] });
        if (row[10] && !tb.fin && row[0] >= 0) sim.fx.push({ k: 'win', table: i, pid: row[11], loser: row[11] === row[0] ? row[1] : row[0] });
        tb.a = row[0] >= 0 ? row[0] : null; tb.b = row[1] >= 0 ? row[1] : null;
        [tb.px, tb.pz, tb.vx, tb.vz, tb.sa, tb.sb, tb.wait, tb.tt, tb.fin] = row.slice(2, 11);
        tb.win = row[11] >= 0 ? row[11] : null;
      });
    },
    botInput(pid, rng) {
      const p = P[pid];
      if (p.table < 0) return {};
      const tb = tables[p.table];
      if (tb.fin) return {};
      p.skill ??= rng.range(0.5, 0.95);
      // Reacción con algo de retraso: el objetivo se recalcula a ratos
      if (p.aimAt && sim.t < p.think) return p.aimAt;
      p.think = sim.t + rng.range(0.08, 0.3) * (1.4 - p.skill);
      const s = p.side ? -1 : 1;
      const mine = tb.pz * s > -0.12; // también si está justo en la raya
      let tx, tz;
      if (mine && tb.wait <= 0 && (tb.vz * s > -3 || Math.abs(tb.pz) > HL * 0.4)) {
        // Atacar: ponerse detrás del disco y empujarlo hacia la portería rival
        const gx = 0, gz = -s * HL;
        let dx = gx - tb.px, dz = gz - tb.pz;
        const d = Math.hypot(dx, dz) || 1;
        dx /= d; dz /= d;
        const behind = (tb.pz - p.z) * s < 0.05; // ¿estoy entre el disco y mi portería?
        if (behind) { tx = tb.px - dx * 0.1; tz = tb.pz - dz * 0.1; }
        else { tx = tb.px + (p.x > tb.px ? 0.5 : -0.5); tz = tb.pz + s * (MR + PKR + 0.25); }
      } else {
        // Defender: delante de mi portería, siguiendo el disco
        tx = clamp(tb.px * 0.5, -GOAL_W * 0.6, GOAL_W * 0.6);
        tz = s * (HL - 0.55);
      }
      p.wob ??= 0;
      if (rng.chance(0.05)) p.wob = rng.range(-1, 1) * (1 - p.skill) * 0.6;
      p.aimAt = { aim: true, tx: tb.x + tx + p.wob, tz: tz + p.wob * 0.5 };
      return p.aimAt;
    },
    dropPlayer(pid) {
      const p = P[pid];
      if (!p) return;
      p.connected = false;
      const tb = p.table >= 0 ? tables[p.table] : null;
      if (tb && !tb.fin && stage === STAGE.PLAY && !sim.remote) finish(tb, tb.a === pid ? 1 : 0, 'abandono');
    },
    hud(pid) {
      const p = P[pid];
      const rn = `Ronda ${round + 1}`;
      if (stage === STAGE.OVER) return champion != null ? `🏆 Campeón: ${champion === pid ? '¡TÚ!' : 'decidido'}` : '🏆 Fin del torneo';
      if (stage === STAGE.PAUSE) return round < 0 ? '🏒 Sorteando el cuadro…' : `🏒 Siguiente ronda en ${Math.ceil(stageT)}…`;
      if (!p) return `🏒 ${rn} · mirando`;
      if (p.out >= 0) return `🏒 Eliminado · mirando la ronda ${round + 1}`;
      if (p.table < 0) return `🏒 ${rn} · ¡pasas directo a la siguiente!`;
      const tb = tables[p.table];
      const mine = p.side ? tb.sb : tb.sa, theirs = p.side ? tb.sa : tb.sb;
      if (tb.fin) return tb.win === pid ? `🏒 ¡Ganaste ${mine}-${theirs}! Esperando a los demás…` : `🏒 Has perdido ${mine}-${theirs}`;
      const left = MATCH_T - tb.tt;
      return `🏒 ${rn} · ${mine} - ${theirs} · ` + (left > 0 ? `⏱️ ${Math.ceil(left)} s` : '⚡ ¡GOL DE ORO!');
    },
  };
  return sim;
}

export default {
  id: 'hockey',
  name: 'Hockey de mesa',
  icon: '🏒',
  kind: 'Torneo',
  desc: `Torneo por eliminatorias: partidos a la vez en varias mesas; gana quien llegue a ${GOALS} goles (o vaya ganando al acabar el tiempo; si hay empate, gol de oro). Quien gana pasa de ronda y quien pierde mira el resto. Mueve el mazo con el ratón y golpea el disco hacia la portería rival.`,
  controls: { move: true, mouse: true, tap: 'Arrastra el dedo para mover el mazo', keys: 'Ratón para mover el mazo (o WASD/flechas)' },
  duration: HK_DURATION,
  showTimer: false,
  resultLabel: (e) => (e.score >= 1000 ? '🏆 Campeón' : e.score < 0 ? 'Se fue' : `cayó en la ronda ${Math.floor(e.score / 10)}`),
  createSim,
  loadView: () => import('./hockey.view.js'),
};

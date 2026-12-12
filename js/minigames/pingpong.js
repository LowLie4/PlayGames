// PING PONG — liga relámpago: todos juegan a la vez en varias mesas, por parejas, y cada ronda
// cambias de rival (si sois impares, a alguien le toca la máquina). Cada ronda es un partido a 3 tantos;
// si se alarga, gana quien vaya delante y, si van empatados, el siguiente tanto (punto de oro).
// Clasifica primero el número de partidos ganados y después los tantos.
// La pala se mueve con el ratón (o con ←/→) y con clic (o ESPACIO) justo al golpear haces un smash.
import { rankEntries } from '../points.js';
import { clamp, r3, syncTime } from './common.js';
import { CPU, leaguePairs, tableX } from './mesas.js';

export const PP_ROUNDS = 3;
export const PP_TO = 3; // tantos para ganar un partido
export const PP_CAP = 40; // a los 40 s el partido se decide (gana quien vaya delante)
export const PP_GOLD = 12; // tiempo máximo del punto de oro si van empatados
export const PP_PAUSE = 3; // descanso antes de cada ronda (cambio de rival)
export const PP_END = 2.5; // tras el último partido
export const PP_DURATION = PP_ROUNDS * (PP_PAUSE + PP_CAP + PP_GOLD) + PP_END + 1;
export const STAGE = { PAUSE: 0, PLAY: 1, END: 2 };
export const OVER = { NO: 0, A: 1, B: 2, DRAW: 3 };
/** Puntuación del resultado: partidos ganados × 10 + tantos (como mucho 9). */
export const ppScore = (wins, pts) => wins * 10 + pts;
export const TW = 1.3; // medio ancho de la mesa
export const TL = 2.2; // medio largo de la mesa
export const PADDLE_Z = TL + 0.3; // línea de cada pala
export const PW = 0.36; // medio ancho de la pala
export const PX_MAX = 2;
export const PADDLE_SPEED = 9;
export const BR = 0.06; // radio de la bola
export const V0 = 3.6, VMAX = 8, SMASH = 1.35, SMASH_WIN = 0.3;
export const SERVE_T = 0.9;

export function createSim(seed, pids) {
  const nTables = Math.ceil(pids.length / 2);
  const P = {};
  for (const pid of pids) P[pid] = { pid, px: 0, pvx: 0, score: 0, wins: 0, against: 0, smashT: 0, table: 0, side: 0, connected: true, smashes: 0 };
  const list = pids.map((p) => P[p]);
  const tables = [...Array(nTables)].map((_, i) => ({ i, x: tableX(i, nTables), a: null, b: null, cpu: 0, bx: 0, bz: 0, vx: 0, vz: 0, wait: SERVE_T, server: 0, sa: 0, sb: 0, rally: 0, over: OVER.NO, gold: 0 }));
  let round = -1;

  function setupRound(r) {
    round = r;
    sim.stage = STAGE.PAUSE;
    sim.stT = 0;
    const pairs = leaguePairs(seed, pids, r);
    pairs.forEach(([a, b], i) => {
      const tb = tables[i];
      Object.assign(tb, { a, b, cpu: 0, sa: 0, sb: 0, rally: 0, over: OVER.NO, gold: 0, server: r % 2, wait: SERVE_T, bx: 0, bz: 0, vx: 0, vz: 0 });
      for (const [pid, side] of [[a, 0], [b, 1]]) if (P[pid]) Object.assign(P[pid], { table: i, side, px: 0, pvx: 0, smashT: 0 });
    });
    for (let i = pairs.length; i < tables.length; i++) Object.assign(tables[i], { a: null, b: null });
  }

  /** Pala del lado s de una mesa: {x, vx, smash} (la máquina juega sola). */
  const paddle = (tb, s) => {
    const pid = s ? tb.b : tb.a;
    if (pid === CPU) return { x: tb.cpu, vx: 0, smash: false };
    const p = P[pid];
    return p ? { x: p.px, vx: p.pvx, smash: p.smashT > 0, p } : { x: 0, vx: 0, smash: false };
  };

  function serve(tb) {
    const dir = tb.server ? 1 : -1; // el saque va hacia el otro lado
    tb.bx = 0; tb.bz = dir * -PADDLE_Z * 0.9;
    tb.vz = dir * V0; tb.vx = (tb.rally++ % 2 ? 1 : -1) * 0.6;
  }

  function point(tb, side, why) {
    // Punto para `side` (0 = a, 1 = b)
    const win = side ? tb.b : tb.a, lose = side ? tb.a : tb.b;
    if (side) tb.sb++; else tb.sa++;
    if (P[win]) P[win].score++;
    if (P[lose]) P[lose].against++;
    tb.server = side ? 0 : 1; // saca quien ha perdido el tanto
    tb.wait = SERVE_T;
    tb.vx = tb.vz = 0;
    sim.fx.push({ k: 'point', table: tb.i, side, why, pid: win });
    if (tb.gold || (side ? tb.sb : tb.sa) >= PP_TO) finish(tb, side ? OVER.B : OVER.A);
  }

  /** Fin del partido de una mesa. */
  function finish(tb, over) {
    tb.over = over;
    tb.wait = 0;
    tb.vx = tb.vz = 0;
    tb.bx = 0; tb.bz = 0;
    const win = over === OVER.A ? tb.a : over === OVER.B ? tb.b : null;
    if (P[win]) P[win].wins++;
    sim.fx.push({ k: 'match', table: tb.i, over, pid: win });
  }

  function stepTable(tb, dt) {
    if (tb.a == null || tb.over) return;
    if (tb.wait > 0) { tb.wait -= dt; if (tb.wait <= 0) serve(tb); return; }
    const z0 = tb.bz;
    tb.bx += tb.vx * dt;
    tb.bz += tb.vz * dt;
    if (sim.remote) { tb.bz = clamp(tb.bz, -PADDLE_Z, PADDLE_Z); return; }
    // Bote en la mesa: si cae fuera, el tanto es de quien iba a recibir
    const land = TL * 0.55;
    if ((z0 < land && tb.bz >= land) || (z0 > -land && tb.bz <= -land)) {
      if (Math.abs(tb.bx) > TW + BR) { point(tb, tb.bz > 0 ? 0 : 1, 'fuera'); return; }
      sim.fx.push({ k: 'bounce', table: tb.i });
    }
    for (const s of [0, 1]) {
      const line = s ? -PADDLE_Z : PADDLE_Z;
      const crossing = s ? z0 > line && tb.bz <= line : z0 < line && tb.bz >= line;
      if (!crossing) continue;
      const pd = paddle(tb, s);
      const off = tb.bx - pd.x;
      if (Math.abs(off) <= PW + BR) {
        let sp = Math.min(VMAX, Math.hypot(tb.vx, tb.vz) * 1.05 + 0.08);
        const smash = pd.smash;
        if (smash) { sp = Math.min(VMAX * 1.2, sp * SMASH); if (pd.p) { pd.p.smashT = 0; pd.p.smashes++; } }
        const ang = clamp((off / PW) * 0.55 + pd.vx * 0.03, -0.75, 0.75);
        tb.vz = (s ? 1 : -1) * sp * Math.cos(ang);
        tb.vx = sp * Math.sin(ang);
        tb.bz = line;
        sim.fx.push({ k: smash ? 'smash' : 'hit', table: tb.i, side: s, pid: s ? tb.b : tb.a });
      } else point(tb, s ? 0 : 1, 'fallo');
      return;
    }
  }

  const sim = {
    t: 0, done: false, pids, P, tables, fx: [], remote: false, stage: STAGE.PAUSE, stT: 0,
    get round() { return round; },
    get playing() { return sim.stage === STAGE.PLAY; },
    step(dt, inputs) {
      if (sim.done) return;
      sim.t += dt;
      sim.stT += dt;
      if (!sim.remote) advance();
      const ph = { play: sim.stage === STAGE.PLAY };
      for (const p of list) {
        if (!p.connected) continue;
        p.smashT = Math.max(0, p.smashT - dt);
        const inp = sim.remote && inputs[p.pid] === undefined ? null : inputs[p.pid] || {};
        if (!inp) continue;
        const tb = tables[p.table];
        let target;
        if (inp.aim) target = (inp.tx ?? 0) - tb.x;
        else target = p.px + (p.side ? -1 : 1) * (inp.mx || 0) * PADDLE_SPEED * dt * 1.5;
        target = clamp(target, -PX_MAX, PX_MAX);
        const d = clamp(target - p.px, -PADDLE_SPEED * dt, PADDLE_SPEED * dt);
        p.pvx = d / dt;
        p.px += d;
        if (inp.aPress && ph.play) p.smashT = SMASH_WIN;
      }
      // La máquina: sigue la bola con algo de retraso
      for (const tb of tables) {
        if (tb.b !== CPU) continue;
        const want = tb.vz < 0 ? tb.bx : tb.bx * 0.4;
        tb.cpu += clamp(want - tb.cpu, -4.5 * dt, 4.5 * dt);
      }
      if (ph.play) for (const tb of tables) stepTable(tb, dt);
    },
    action() {},
    results() {
      return rankEntries(list.map((p) => ({ pid: p.pid, score: p.connected ? ppScore(p.wins, p.score) : -1, tie: -p.against })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, round, sim.stage, r3(sim.stT)],
        list.map((p) => [r3(p.px), p.score, p.against, p.connected ? 1 : 0, p.smashes, p.wins]),
        tables.map((tb) => [r3(tb.bx), r3(tb.bz), r3(tb.vx), r3(tb.vz), r3(tb.wait), r3(tb.cpu), tb.sa, tb.sb, tb.over, tb.gold]),
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows, tbs] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      if (h[2] >= 0 && h[2] !== round) setupRound(h[2]);
      sim.stage = h[3]; sim.stT = h[4];
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        if (row[1] > p.score) sim.fx.push({ k: 'point', table: p.table, side: p.side, pid: p.pid });
        p.score = row[1]; p.against = row[2]; p.connected = !!row[3]; p.smashes = row[4]; p.wins = row[5];
        if (p.pid !== selfPid) { p.pvx = (row[0] - p.px) * 20; p.px = row[0]; }
      });
      (tbs || []).forEach((row, i) => {
        const tb = tables[i];
        if (!tb) return;
        // Golpe en otra pala: el cambio de sentido llega por la instantánea
        if (Math.sign(row[3]) !== Math.sign(tb.vz) && row[3] !== 0 && tb.vz !== 0) sim.fx.push({ k: 'hit', table: i, side: row[3] > 0 ? 1 : 0 });
        if (row[8] && !tb.over) sim.fx.push({ k: 'match', table: i, over: row[8], pid: row[8] === OVER.A ? tb.a : row[8] === OVER.B ? tb.b : null });
        [tb.bx, tb.bz, tb.vx, tb.vz, tb.wait, tb.cpu, tb.sa, tb.sb, tb.over, tb.gold] = row;
      });
    },
    botInput(pid, rng) {
      const p = P[pid];
      const tb = tables[p.table];
      if (!tb || tb.a == null || tb.over) return {};
      p.skill ??= rng.range(0.6, 0.95);
      const coming = p.side ? tb.vz < 0 : tb.vz > 0;
      let want = 0;
      if (coming && tb.wait <= 0) {
        // Dónde cruzará la bola mi línea (sin contar efectos)
        const line = p.side ? -PADDLE_Z : PADDLE_Z;
        const tt = (line - tb.bz) / (tb.vz || 1e-3);
        want = tb.bx + tb.vx * tt;
        p.err ??= 0;
        if (rng.chance(0.03)) p.err = rng.range(-1, 1) * (1 - p.skill) * 0.8;
        want += p.err;
        // Apunta con un lado de la pala de vez en cuando
        want += (p.side ? 1 : -1) * Math.sin(sim.t * 1.3 + pid) * PW * 0.5;
        const near = Math.abs(tt) < 0.25;
        return { aim: true, tx: tb.x + want, tz: 0, aPress: near && rng.chance(0.06 * p.skill) };
      }
      return { aim: true, tx: tb.x + want, tz: 0 };
    },
    dropPlayer(pid) { if (P[pid]) P[pid].connected = false; },
    hud(pid) {
      const r = `Ronda ${round + 1}/${PP_ROUNDS}`;
      const p = P[pid];
      if (!p) return `🏓 ${r}`;
      const tb = tables[p.table];
      const mine = p.side ? tb.sb : tb.sa, theirs = p.side ? tb.sa : tb.sb;
      let head;
      if (sim.stage === STAGE.PAUSE) head = `🔄 Cambio de rival… ${r}`;
      else if (sim.stage === STAGE.END) head = '🏁 Fin de la liga';
      else if (tb.over) head = `🏓 ${r} · ${mine} - ${theirs} · esperando a las otras mesas`;
      else head = `🏓 ${r} · ${mine} - ${theirs}` + (tb.gold ? ' · ⚡ punto de oro' : ` · a ${PP_TO}`);
      return `${head} · 🏆 ${p.wins} ${p.wins === 1 ? 'victoria' : 'victorias'}`;
    },
  };
  /** Anfitrión: avanza las fases de la liga. */
  function advance() {
    if (sim.stage === STAGE.PAUSE) {
      if (sim.stT >= PP_PAUSE) { sim.stage = STAGE.PLAY; sim.stT = 0; sim.fx.push({ k: 'start' }); }
      return;
    }
    if (sim.stage === STAGE.END) { if (sim.stT >= PP_END) sim.done = true; return; }
    const live = tables.filter((tb) => tb.a != null && !tb.over);
    for (const tb of live) {
      // Si alguien se va, el partido es para el otro
      const ga = tb.a !== CPU && !P[tb.a]?.connected, gb = tb.b !== CPU && !P[tb.b]?.connected;
      if (ga || gb) { finish(tb, ga && gb ? OVER.DRAW : ga ? OVER.B : OVER.A); continue; }
      if (sim.stT >= PP_CAP + PP_GOLD) finish(tb, tb.sa > tb.sb ? OVER.A : tb.sb > tb.sa ? OVER.B : OVER.DRAW);
      else if (sim.stT >= PP_CAP && !tb.gold) {
        if (tb.sa !== tb.sb) finish(tb, tb.sa > tb.sb ? OVER.A : OVER.B);
        else { tb.gold = 1; sim.fx.push({ k: 'gold', table: tb.i }); }
      }
    }
    if (tables.every((tb) => tb.a == null || tb.over)) {
      if (round + 1 >= PP_ROUNDS) { sim.stage = STAGE.END; sim.stT = 0; }
      else setupRound(round + 1);
    }
  }

  setupRound(0);
  return sim;
}

export default {
  id: 'pingpong',
  name: 'Ping pong',
  icon: '🏓',
  kind: 'Duelo',
  desc: `Liga relámpago: todos jugáis a la vez por parejas en varias mesas y cada ronda cambias de rival (${PP_ROUNDS} rondas). Mueve la pala con el ratón y devuelve la bola: si le das con la punta sale con ángulo. Haz [CLIC] justo al golpear para un smash. Cada ronda es un partido a ${PP_TO} tantos: gana la liga quien más partidos gane.`,
  controls: { move: true, mouse: true, a: 'Smash', tap: 'Arrastra el dedo para mover la pala; A para el smash', keys: 'Ratón para mover la pala y [CLIC] para el smash (o ←/→ y [A])' },
  duration: PP_DURATION,
  showTimer: false,
  resultLabel: (e) => {
    if (e.score < 0) return 'Se fue';
    const w = Math.floor(e.score / 10), t = e.score % 10;
    return `${w} ${w === 1 ? 'victoria' : 'victorias'} · ${t} ${t === 1 ? 'tanto' : 'tantos'}`;
  },
  createSim,
  loadView: () => import('./pingpong.view.js'),
};

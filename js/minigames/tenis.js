// TENIS POR EQUIPOS — dos equipos, uno a cada lado de la red. La raqueta golpea sola cuando la bola
// te llega a mano: lo importante es MOVERSE a donde va a botar (se ve una marca en el suelo).
// Con el ratón eliges a dónde la mandas; [A] (o clic) = remate fuerte; [B] (o clic derecho) = globo.
// Reglas sencillas: un bote como mucho en tu campo; si bota fuera o se queda en la red, punto para el otro.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, r3, syncTime, reconcile } from './common.js';

export const TN_DURATION = 75;
export const HW = 4, HL = 8; // medio ancho y medio largo de la pista
export const NET_H = 0.9;
export const G = 14, BR = 0.12, BOUNCE = 0.72;
export const SPEED = 6.2, ACCEL = 30;
export const REACH = 1.25, REACH_H = 2.6, SWING_WIN = 0.35;
export const T_NORMAL = 1.15, T_SMASH = 0.62, T_LOB = 1.9;
export const SERVE_WAIT = 1.4, POINT_WAIT = 1.3;

/** Equipos: 0 = lado cercano (z > 0), 1 = lado lejano. Reparto sorteado y equilibrado. */
export function makeTeams(seed, pids) {
  const order = makeRng(mixSeed(seed, 'equipos')).shuffle(pids.slice());
  const t = {};
  order.forEach((pid, i) => { t[pid] = i % 2; });
  return t;
}

/** Velocidad para que la bola salga de (x, y, z) y bote en (tx, tz) tras T s, pasando la red. */
export function aimShot(x, y, z, tx, tz, T) {
  for (let k = 0; k < 14; k++, T += 0.1) {
    const vx = (tx - x) / T, vz = (tz - z) / T, vy = (-y + 0.5 * G * T * T) / T;
    const tn = -z / vz;
    if (!(tn > 0 && tn < T)) return { vx, vy, vz };
    const yn = y + vy * tn - 0.5 * G * tn * tn;
    if (yn > NET_H + 0.2) return { vx, vy, vz };
  }
  const vx = (tx - x) / T, vz = (tz - z) / T;
  return { vx, vy: (-y + 0.5 * G * T * T) / T, vz };
}

/** Avanza la bola dt (gravedad y botes). Devuelve 'bounce' si ha botado. */
export function moveBall(b, dt) {
  b.vy -= G * dt;
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
  if (b.y <= BR && b.vy < 0) {
    b.y = BR; b.vy = -b.vy * BOUNCE; b.vx *= 0.92; b.vz *= 0.92;
    return 'bounce';
  }
  return null;
}

/** Primer bote previsto de la bola (para la marca del suelo y los bots). */
export function predictBounce(ball, maxT = 4) {
  const b = { ...ball };
  for (let t = 0; t < maxT; t += 1 / 60) if (moveBall(b, 1 / 60)) return { x: b.x, z: b.z, t };
  return null;
}

export function createSim(seed, pids) {
  const team = makeTeams(seed, pids);
  const size = [0, 1].map((t) => pids.filter((p) => team[p] === t).length);
  const P = {};
  const idx = [0, 0];
  for (const pid of pids) {
    const t = team[pid], s = t ? -1 : 1;
    const i = idx[t]++, n = size[t];
    const hx = (i - (n - 1) / 2) * ((HW * 1.6) / Math.max(1, n));
    P[pid] = { pid, team: t, x: hx, z: s * HL * 0.7, hx, vx: 0, vz: 0, swingA: 0, swingB: 0, swing: 0, pts: 0, hits: 0, connected: true };
  }
  const list = pids.map((p) => P[p]);
  // Orden de saque: alterna equipos
  const serveOrder = [];
  const byTeam = [0, 1].map((t) => list.filter((p) => p.team === t));
  for (let i = 0; i < Math.max(size[0], size[1]); i++) for (const t of [0, 1]) if (byTeam[t].length) serveOrder.push(byTeam[t][i % byTeam[t].length].pid);
  const ball = { x: 0, y: 1.5, z: 0, vx: 0, vy: 0, vz: 0 };
  const shotRng = makeRng(mixSeed(seed, 'golpes'));
  const st = { score: [0, 0], wait: SERVE_WAIT, last: -1, bounces: 0, server: 0, seq: 0, lastHitter: -1, rally: 0 };
  // El equipo pequeño llega más lejos para compensar
  const reach = (p) => REACH * (size[p.team] < size[1 - p.team] ? 1.35 : 1);

  function placeServe() {
    const pid = serveOrder[st.server % serveOrder.length];
    const p = P[pid];
    const s = p.team ? -1 : 1;
    Object.assign(ball, { x: clamp(p.x, -HW + 0.5, HW - 0.5), y: 1.6, z: s * Math.max(Math.abs(p.z), HL * 0.6), vx: 0, vy: 0, vz: 0 });
    st.last = -1; st.bounces = 0; st.lastHitter = -1; st.rally = 0;
  }

  function serve() {
    const pid = serveOrder[st.server % serveOrder.length];
    const p = P[pid];
    const s = p.team ? -1 : 1;
    // Al cuadro contrario en diagonal
    const tx = clamp(-Math.sign(ball.x || 1) * HW * 0.45, -HW + 0.6, HW - 0.6), tz = -s * HL * 0.45;
    Object.assign(ball, aimShot(ball.x, ball.y, ball.z, tx, tz, 1.35));
    st.last = p.team; st.bounces = 0; st.lastHitter = pid; st.seq++;
    sim.fx.push({ k: 'serve', pid });
  }

  function point(winTeam, why) {
    st.score[winTeam]++;
    if (st.lastHitter >= 0 && P[st.lastHitter]?.team === winTeam) P[st.lastHitter].pts++;
    sim.fx.push({ k: 'point', team: winTeam, why, pid: st.lastHitter });
    st.server++;
    st.wait = POINT_WAIT;
    st.last = -2; // bola muerta
    st.seq++;
  }

  function tryHit(p, inp) {
    if (st.last === p.team || st.last === -2 || st.wait > 0 || st.bounces < 1) return false; // hay que dejarla botar
    const s = p.team ? -1 : 1;
    if (ball.z * s < -0.2) return false; // la bola tiene que estar en tu campo
    if (ball.y > REACH_H || Math.hypot(ball.x - p.x, ball.z - p.z) > reach(p)) return false;
    const smash = p.swingA > 0, lob = !smash && p.swingB > 0;
    let tx, tz;
    if (inp?.aim) { tx = inp.tx; tz = inp.tz; }
    else {
      tx = -p.x * 0.35 + (inp?.mx || 0) * s * 2.8;
      tz = -s * (HL * 0.55 + (inp?.my || 0) * -s * HL * 0.25);
    }
    tx = clamp(tx, -HW + 0.4, HW - 0.4);
    const depth = tz * s < 0 ? Math.abs(tz) : HL * 0.55; // siempre al campo contrario
    tz = -s * clamp(depth, 1.5, HL - 0.4);
    // Imprecisión: golpear con la bola lejos del cuerpo (o rematar) desvía el tiro; puede irse fuera
    const far = Math.hypot(ball.x - p.x, ball.z - p.z) / reach(p);
    const err = 0.35 + far * far * 1.5 + (smash ? 0.7 : 0);
    tx += shotRng.range(-1, 1) * err;
    tz += shotRng.range(-1, 1) * err * 1.2;
    // Cuanto más largo el peloteo, más rápida va la bola
    const quick = Math.max(0.72, 1 - st.rally * 0.035);
    Object.assign(ball, aimShot(ball.x, Math.max(ball.y, 0.5), ball.z, tx, tz, smash ? T_SMASH : lob ? T_LOB : T_NORMAL * quick));
    st.rally++;
    ball.y = Math.max(ball.y, 0.5);
    st.last = p.team; st.bounces = 0; st.lastHitter = p.pid; st.seq++;
    p.hits++; p.swing = 0.3; p.swingA = p.swingB = 0;
    sim.fx.push({ k: smash ? 'smash' : lob ? 'lob' : 'hit', pid: p.pid });
    return true;
  }

  const sim = {
    t: 0, done: false, pids, P, team, ball, st, fx: [], remote: false, size,
    step(dt, inputs) {
      if (sim.done) return;
      sim.t += dt;
      for (const p of list) {
        if (!p.connected) continue;
        p.swingA = Math.max(0, p.swingA - dt); p.swingB = Math.max(0, p.swingB - dt); p.swing = Math.max(0, p.swing - dt);
        const inp = sim.remote && inputs[p.pid] === undefined ? {} : inputs[p.pid] || {};
        const s = p.team ? -1 : 1;
        // Lado lejano: la cámara mira al revés, así que se invierten las teclas
        let mx = (inp.mx || 0) * s, mz = (inp.my || 0) * s;
        const m = Math.hypot(mx, mz);
        if (m > 1) { mx /= m; mz /= m; }
        const sp = SPEED * (size[p.team] < size[1 - p.team] ? 1.1 : 1);
        const k = Math.min(1, (ACCEL * dt) / sp);
        p.vx += (mx * sp - p.vx) * k; p.vz += (mz * sp - p.vz) * k;
        p.x = clamp(p.x + p.vx * dt, -HW - 1.6, HW + 1.6);
        p.z = s > 0 ? clamp(p.z + p.vz * dt, 0.6, HL + 3) : clamp(p.z + p.vz * dt, -HL - 3, -0.6);
        if (inp.aPress) p.swingA = SWING_WIN;
        if (inp.bPress) p.swingB = SWING_WIN;
        p.inp = inp;
      }
      if (sim.remote) {
        if (st.wait <= 0 && st.last !== -2) moveBall(ball, dt);
        return;
      }
      if (st.wait > 0) {
        st.wait -= dt;
        if (st.last === -2 && st.wait <= 0) { placeServe(); st.wait = SERVE_WAIT; }
        else if (st.wait <= 0) serve();
        // El que saca puede sacar antes con A
        const srv = P[serveOrder[st.server % serveOrder.length]];
        if (st.last === -1 && st.wait > 0 && srv) {
          ball.x = clamp(srv.x, -HW + 0.5, HW - 0.5);
          if (srv.inp?.aPress && st.wait < SERVE_WAIT - 0.4) { st.wait = 0; serve(); }
        }
      } else {
        const z0 = ball.z;
        const ev = moveBall(ball, dt);
        // Red
        if (Math.sign(z0) !== Math.sign(ball.z) && ball.y < NET_H + BR) {
          ball.z = Math.sign(z0) * 0.15; ball.vz = -ball.vz * 0.2; ball.vx *= 0.3;
          sim.fx.push({ k: 'net' });
          point(1 - st.last, 'red');
        } else if (ev === 'bounce') {
          const sideTeam = ball.z > 0 ? 0 : 1;
          sim.fx.push({ k: 'bounce', x: r3(ball.x), z: r3(ball.z) });
          if (sideTeam === st.last) point(1 - st.last, 'propio');
          else if (st.bounces === 0 && (Math.abs(ball.x) > HW + BR || Math.abs(ball.z) > HL + BR)) point(sideTeam, 'fuera');
          else if (++st.bounces >= 2) point(st.last, 'dos');
        } else if (Math.abs(ball.z) > HL + 6 || Math.abs(ball.x) > HW + 6) {
          // Se ha ido lejísimos sin botar
          point(st.bounces ? st.last : (ball.z > 0 ? 0 : 1), 'fuera');
        }
        if (st.wait <= 0) {
          // Golpea el más cercano del equipo que tiene que devolver
          const cand = list.filter((p) => p.connected && p.team !== st.last).sort((a, b) => Math.hypot(ball.x - a.x, ball.z - a.z) - Math.hypot(ball.x - b.x, ball.z - b.z));
          for (const p of cand) if (tryHit(p, p.inp)) break;
        }
      }
      if (sim.t >= TN_DURATION) sim.done = true;
    },
    action() {},
    results() {
      return rankEntries(list.map((p) => ({ pid: p.pid, score: p.connected ? st.score[p.team] * 100 + p.pts : -1, tie: p.hits })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, st.score[0], st.score[1], r3(st.wait), st.last, st.bounces, st.server, st.seq, st.lastHitter],
        list.map((p) => [r3(p.x), r3(p.z), r3(p.vx), r3(p.vz), p.pts, p.connected ? 1 : 0, r3(p.swing), p.hits]),
        [r3(ball.x), r3(ball.y), r3(ball.z), r3(ball.vx), r3(ball.vy), r3(ball.vz)],
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows, b] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      if (h[2] > st.score[0]) sim.fx.push({ k: 'point', team: 0, pid: h[9] });
      if (h[3] > st.score[1]) sim.fx.push({ k: 'point', team: 1, pid: h[9] });
      const seq = st.seq;
      st.score = [h[2], h[3]]; st.wait = h[4]; st.last = h[5]; st.bounces = h[6]; st.server = h[7]; st.seq = h[8]; st.lastHitter = h[9];
      if (st.seq !== seq && st.last >= 0 && st.lastHitter >= 0) sim.fx.push({ k: 'hit', pid: st.lastHitter });
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        p.pts = row[4]; p.connected = !!row[5]; p.swing = row[6]; p.hits = row[7];
        if (p.pid === selfPid) { reconcile(p, { x: row[0], z: row[1] }, ['x', null, 'z'], { snap: 2, blend: 0.15 }); return; }
        p.x = row[0]; p.z = row[1]; p.vx = row[2]; p.vz = row[3];
      });
      if (b) [ball.x, ball.y, ball.z, ball.vx, ball.vy, ball.vz] = b;
    },
    botInput(pid, rng) {
      const p = P[pid];
      p.skill ??= rng.range(0.55, 0.95);
      const s = p.team ? -1 : 1;
      let gx = p.hx, gz = s * HL * 0.72;
      if (st.last !== p.team && st.last !== -2 && st.wait <= 0) {
        // ¿Dónde podré darle? Simula la bola hasta que esté a mi alcance en mi campo
        if (p.seq !== st.seq) {
          p.seq = st.seq;
          const b = { ...ball };
          let spot = null, bounced = 0;
          for (let t = 0; t < 4; t += 1 / 30) {
            if (moveBall(b, 1 / 30)) bounced++;
            if (bounced && b.z * s > 0.5 && b.y < 1.6 && b.vy < 1) { spot = { x: b.x, z: b.z + s * 0.35 }; break; }
            if (bounced >= 2) break;
          }
          p.spot = spot && { x: spot.x + rng.range(-1, 1) * (1 - p.skill) * 2.6, z: spot.z + rng.range(-1, 1) * (1 - p.skill) * 1.5 };
          p.react = sim.t + rng.range(0.1, 0.45) * (1.3 - p.skill);
          // Hacia dónde la mandará: a un lado y a una profundidad al azar
          p.aimX = rng.range(0.35, 0.9) * HW * (rng.chance(0.5) ? 1 : -1);
          p.aimZ = -s * rng.range(2, HL - 0.8);
        }
        // Solo va el compañero más cercano a ese punto
        const mates = list.filter((o) => o.team === p.team && o.connected);
        const sp = p.spot;
        if (sp && sim.t >= p.react && mates.every((o) => o === p || Math.hypot(o.x - sp.x, o.z - sp.z) >= Math.hypot(p.x - sp.x, p.z - sp.z))) { gx = sp.x; gz = sp.z; }
      }
      const dx = gx - p.x, dz = gz - p.z, d = Math.hypot(dx, dz);
      const k = d < 0.3 ? 0 : Math.min(1, d / 0.8);
      const mv = { mx: d ? (dx / d) * k * s : 0, my: d ? (dz / d) * k * s : 0 };
      // Remata si la bola viene alta y cerca de la red; a veces, globo
      const close = Math.hypot(ball.x - p.x, ball.z - p.z) < REACH * 1.5;
      return { ...mv, aim: p.aimX != null, tx: p.aimX ?? 0, tz: p.aimZ ?? 0, aPress: close && ball.y > 1.4 && Math.abs(p.z) < HL * 0.5 && rng.chance(0.15 * p.skill), bPress: close && rng.chance(0.01) };
    },
    dropPlayer(pid) { if (P[pid]) P[pid].connected = false; },
    hud(pid) {
      const p = P[pid];
      const sc = `🎾 ${st.score[0]} - ${st.score[1]}`;
      if (!p) return sc;
      const mine = st.score[p.team], theirs = st.score[1 - p.team];
      const srv = serveOrder[st.server % serveOrder.length] === pid && st.last === -1 ? ' · ¡Sacas tú! ([A])' : '';
      return `🎾 Tu equipo ${mine} - ${theirs}` + (p.pts ? ` · ⭐ ${p.pts}` : '') + srv;
    },
  };
  placeServe();
  return sim;
}

export default {
  id: 'tenis',
  name: 'Tenis por equipos',
  icon: '🎾',
  kind: 'Equipos',
  desc: 'Dos equipos, uno a cada lado de la red. Deja que la bola bote una vez en tu campo: la raqueta golpea sola cuando te llega a mano, así que ¡muévete a donde va a botar (la marca del suelo)! Con el ratón eliges hacia dónde la mandas. [A] o [CLIC] = remate; [B] o clic derecho = globo. Si bota fuera o se queda en la red, punto para el otro equipo.',
  controls: { move: true, mouse: true, a: 'Remate', b: 'Globo', tap: 'Joystick para moverte; A remate, B globo', keys: 'WASD/flechas para moverte, ratón para apuntar, [CLIC]/[A] remate, clic derecho/[B] globo' },
  duration: TN_DURATION,
  resultLabel: (e) => (e.score < 0 ? 'Se fue' : `equipo ${Math.floor(e.score / 100)} · ⭐ ${e.score % 100}`),
  createSim,
  loadView: () => import('./tenis.view.js'),
};

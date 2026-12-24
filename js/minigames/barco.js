// BARCO QUE SE HUNDE — todos en la cubierta de un barco que se escora hacia el lado donde hay más peso.
// Si se inclina demasiado, los que están en ese lado caen al agua y el barco se endereza. Las olas
// también lo mueven. Con ESPACIO empujas a los demás. El último a bordo gana.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, moveXZ, collideDiscs, steer, reconcile, syncTime, r3 } from './common.js';

export const BC_DURATION = 55;
export const BC_HW = 4.2; // medio ancho de la cubierta (eje x, babor-estribor)
export const BC_HL = 2.3; // medio largo útil (eje z)
export const BC_RADIUS = 0.5;
export const ROLL_TIP = 0.42; // inclinación a la que vuelca un lado
const WEIGHT = 0.26; // cuánto inclina cada jugador según su x
const SLIDE = 16; // resbalón por la pendiente
const DASH_V = 9, DASH_T = 0.26, DASH_CD = 1.3, KNOCK = 9;

/** Olas: empuje de balanceo en el instante t (sale de la semilla y crece con el tiempo). */
export function waveAt(seed, t) {
  const rng = makeRng(mixSeed(seed, 'barco'));
  const a = rng.range(0, 6.28), b = rng.range(0, 6.28), w1 = rng.range(0.5, 0.7), w2 = rng.range(1.1, 1.5);
  const k = 0.25 + Math.min(1, t / BC_DURATION) * 0.9;
  return k * (Math.sin(t * w1 + a) * 0.6 + Math.sin(t * w2 + b) * 0.4);
}

/** Inclinación de equilibrio para unos jugadores (solo cuentan los que siguen a bordo). */
export function weightTorque(list) {
  let s = 0;
  for (const p of list) if (p.alive) s += p.x / BC_HW;
  return s * WEIGHT;
}

export function createSim(seed, pids) {
  const n = pids.length;
  const P = {};
  pids.forEach((pid, i) => {
    // Repartidos a babor y estribor para que el barco empiece equilibrado
    const side = i % 2 ? 1 : -1, k = Math.floor(i / 2), rows = Math.ceil(n / 2);
    P[pid] = { pid, x: side * 1.6, z: (k - (rows - 1) / 2) * 1.2, vx: 0, vz: 0, face: side > 0 ? -Math.PI / 2 : Math.PI / 2, alive: true, outT: -1, y: 0, vy: 0, dashT: 0, dashCd: 0, connected: true };
  });
  const list = pids.map((p) => P[p]);
  const sim = {
    t: 0, done: false, pids, P, fx: [], remote: false, seed, roll: 0, rollV: 0, tipT: 0,
    step(dt, inputs) {
      if (sim.done) return;
      sim.t += dt;
      // Balanceo: muelle hacia la inclinación que marcan el peso y las olas
      // Los primeros segundos el barco aún está amarrado y se mueve menos
      const calm = Math.min(1, 0.4 + sim.t / 10);
      const target = clamp((weightTorque(list) + waveAt(seed, sim.t) * 0.3) * calm, -0.8, 0.8);
      sim.rollV += ((target - sim.roll) * 3.2 - sim.rollV * 1.6) * dt;
      sim.roll += sim.rollV * dt;
      sim.tipT = Math.max(0, sim.tipT - dt);
      for (const p of list) {
        if (!p.alive) {
          if (p.y > -6) { p.vy -= 18 * dt; p.y += p.vy * dt; p.x += p.vx * dt; }
          continue;
        }
        const inp = sim.remote && inputs[p.pid] === undefined ? null : (p.connected && inputs[p.pid]) || {};
        p.dashT = Math.max(0, p.dashT - dt);
        p.dashCd = Math.max(0, p.dashCd - dt);
        if (!inp) { p.x += p.vx * dt; p.z += p.vz * dt; continue; }
        if (inp.aPress && p.dashCd <= 0) {
          p.vx += Math.sin(p.face) * DASH_V; p.vz += Math.cos(p.face) * DASH_V;
          p.dashT = DASH_T; p.dashCd = DASH_CD;
          sim.fx.push({ k: 'dash', pid: p.pid });
        }
        p.vx += Math.sin(sim.roll) * SLIDE * dt; // la cubierta inclinada te hace resbalar
        moveXZ(p, inp, dt, { accel: 26, max: 5, friction: 3.6 });
        // Barandilla a proa y popa; por los costados no hay (se cae al agua)
        if (Math.abs(p.z) > BC_HL) { p.z = Math.sign(p.z) * BC_HL; p.vz = 0; }
      }
      if (sim.remote) return;
      const aboard = list.filter((p) => p.alive);
      for (const [a, b] of collideDiscs(aboard, BC_RADIUS, { restitution: 0.9 })) {
        if (a.dashT > 0 && b.dashT <= 0) knock(a, b);
        else if (b.dashT > 0 && a.dashT <= 0) knock(b, a);
      }
      for (const p of aboard) if (Math.abs(p.x) > BC_HW + BC_RADIUS * 0.4) fall(p, 'borda');
      // ¡Vuelco! Los del lado que baja caen y el barco se endereza de golpe
      if (Math.abs(sim.roll) > ROLL_TIP && sim.tipT <= 0) {
        const s = Math.sign(sim.roll);
        sim.fx.push({ k: 'tip', side: s });
        for (const p of aboard) if (p.x * s > BC_HW * 0.3) fall(p, 'vuelco');
        sim.rollV = -sim.rollV * 0.3 - s * 0.6;
        sim.roll = s * ROLL_TIP * 0.8;
        sim.tipT = 1.2;
      }
      const left = list.filter((p) => p.alive && p.connected);
      if ((n > 1 && left.length <= 1) || left.length === 0 || sim.t >= BC_DURATION) sim.done = true;
    },
    action() {},
    results() {
      return rankEntries(list.map((p) => ({ pid: p.pid, score: p.alive && p.connected ? 999 : Math.max(0, p.outT) })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, r3(sim.roll), r3(sim.rollV)],
        list.map((p) => [r3(p.x), r3(p.z), r3(p.vx), r3(p.vz), r3(p.face), p.alive ? 1 : 0, p.outT, r3(p.y), p.dashT > 0 ? 1 : 0, p.connected ? 1 : 0]),
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      sim.roll = h[2]; sim.rollV = h[3];
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        const was = p.alive;
        p.alive = !!row[5]; p.outT = row[6]; p.connected = !!row[9];
        if (was && !p.alive) { sim.fx.push({ k: 'fall', pid: p.pid }); p.vy = 3; }
        const remote = { x: row[0], z: row[1], vx: row[2], vz: row[3] };
        if (p.pid === selfPid && p.alive) {
          reconcile(p, remote, ['x', null, 'z'], { snap: 1.3, blend: 0.2 });
          if (Math.hypot(p.vx - remote.vx, p.vz - remote.vz) > 4) { p.vx = remote.vx; p.vz = remote.vz; }
          return;
        }
        if (p.alive) { Object.assign(p, remote); p.face = row[4]; p.dashT = row[8] ? DASH_T : 0; } else p.y = row[7];
      });
    },
    botInput(pid, rng) {
      const p = P[pid];
      if (!p.alive) return {};
      p.mood ??= rng.range(0, 1);
      // Contrapeso: ir al lado contrario de donde se escora (con algo de retraso y error)
      // Reaccionan con retraso (cada cierto tiempo revisan hacia dónde ir)
      p.think = (p.think ?? 0) - 1 / 60;
      if (p.think <= 0) {
        p.think = rng.range(0.4, 1.1);
        const others = weightTorque(list.filter((o) => o !== p)) / WEIGHT;
        p.goalX = clamp(-others * BC_HW * 0.5 - sim.roll * 4 + rng.range(-1.2, 1.2), -BC_HW * 0.8, BC_HW * 0.8);
      }
      let tx = p.goalX ?? 0;
      tx += Math.sin(sim.t * 0.7 + pid) * 0.6;
      let tz = p.z;
      let best = null, bd = 1e9;
      for (const o of list) {
        if (o === p || !o.alive) continue;
        const d = Math.hypot(o.x - p.x, o.z - p.z);
        if (d < bd) { bd = d; best = o; }
      }
      // Los traicioneros van a por alguien que esté cerca de la borda
      if (best && p.mood > 0.55 && Math.abs(best.x) > BC_HW * 0.45 && bd < 3) { tx = best.x - Math.sign(best.x) * 0.9; tz = best.z; }
      const inp = steer(p, tx, tz, 0.5);
      if (best && bd < 1.6 && p.dashCd <= 0) {
        // Embiste solo si el otro está más cerca de la borda que tú
        if (Math.abs(best.x) > Math.abs(p.x) && rng.chance(0.06 + p.mood * 0.06)) {
          p.face = Math.atan2(best.x - p.x, best.z - p.z);
          inp.mx = Math.sin(p.face); inp.my = Math.cos(p.face);
          inp.aPress = true;
        }
      }
      if (rng.chance(0.005)) p.mood = rng.range(0, 1);
      return inp;
    },
    dropPlayer(pid) {
      const p = P[pid];
      if (!p) return;
      p.connected = false;
      if (p.alive) { p.alive = false; p.outT = r3(sim.t); }
    },
    hud(pid) {
      const a = list.filter((p) => p.alive).length;
      const lean = Math.round((sim.roll / ROLL_TIP) * 100);
      const dir = lean > 8 ? ` · escora a estribor ${lean}%` : lean < -8 ? ` · escora a babor ${-lean}%` : '';
      return `⛵ A bordo: ${a}/${n}${dir}` + (P[pid] && !P[pid].alive ? ' · ¡AL AGUA!' : '');
    },
  };
  function fall(p, why) {
    p.alive = false; p.outT = r3(sim.t); p.vy = 3;
    if (!p.vx) p.vx = Math.sign(p.x || 1) * 2;
    sim.fx.push({ k: 'fall', pid: p.pid, why });
  }
  function knock(from, to) {
    let nx = to.x - from.x, nz = to.z - from.z;
    const d = Math.hypot(nx, nz) || 1;
    nx /= d; nz /= d;
    to.vx += nx * KNOCK; to.vz += nz * KNOCK;
    from.vx *= 0.4; from.vz *= 0.4;
    from.dashT = 0;
    sim.fx.push({ k: 'smash', pid: to.pid, x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 });
  }
  return sim;
}

export default {
  id: 'barco',
  name: 'Barco que se hunde',
  icon: '⛵',
  kind: 'Caos físico',
  desc: 'El barco se escora hacia donde hay más peso. Si se inclina demasiado, los de ese lado caen al agua. Colaborad para equilibrarlo… o traicionad. Empuja con [A]. ¡El último a bordo gana!',
  controls: { move: true, a: 'Empujar', tap: 'Joystick para moverte, A para empujar', keys: 'WASD/flechas para moverte, [A] para empujar' },
  duration: BC_DURATION,
  resultLabel: (e) => (e.score >= 999 ? '¡Aguantó a bordo!' : `Al agua a los ${Math.round(e.score)} s`),
  createSim,
  loadView: () => import('./barco.view.js'),
};

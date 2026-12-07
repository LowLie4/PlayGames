// PATATA BOMBA — quien lleva la patata se la pasa a otro tocándolo. Cuando explota,
// quien la tenga queda fuera y empieza otra tanda. El último que quede gana.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { moveXZ, collideDiscs, reconcile, syncTime, steer, r3 } from './common.js';

export const PA_DURATION = 60;
export const PA_R = 7.5;
export const PA_PAUSE = 1.8; // entre tandas
export const PA_PASS_CD = 0.55;
const TOUCH = 1.05;

export function createSim(seed, pids) {
  const rng = makeRng(mixSeed(seed, 'patata'));
  const P = {};
  const n = pids.length;
  pids.forEach((pid, i) => {
    const a = (i / n) * Math.PI * 2;
    P[pid] = { pid, x: Math.cos(a) * 4, z: Math.sin(a) * 4, vx: 0, vz: 0, face: a + Math.PI, out: false, place: 0, dashT: 0, dashCd: 0, held: 0, connected: true };
  });
  const list = pids.map((p) => P[p]);
  let eliminated = 0;
  const sim = {
    t: 0, done: false, pids, P, fx: [], remote: false,
    holder: -1, fuse: 0, fuseMax: 1, passCd: 0, lastGiver: -1, noReturn: 0, pause: 1.2, tanda: 0,
    step(dt, inputs) {
      if (sim.done) return;
      sim.t += dt;
      for (const p of list) {
        if (p.out || !p.connected) continue;
        const inp = inputs[p.pid] || {};
        p.dashT = Math.max(0, p.dashT - dt);
        p.dashCd = Math.max(0, p.dashCd - dt);
        if (inp.aPress && p.dashCd <= 0 && sim.pause <= 0) {
          const m = Math.hypot(inp.mx || 0, inp.my || 0);
          const fx = m > 0.2 ? inp.mx / m : Math.sin(p.face), fz = m > 0.2 ? inp.my / m : Math.cos(p.face);
          p.vx += fx * 10; p.vz += fz * 10;
          p.dashT = 0.25; p.dashCd = 2.2;
          sim.fx.push({ k: 'dash', pid: p.pid });
        }
        const hot = p.pid === sim.holder;
        moveXZ(p, inp, dt, { accel: 36, max: hot ? 6.9 : 6.2, friction: 5 });
        if (hot) p.held += dt;
        const d = Math.hypot(p.x, p.z), lim = PA_R - 0.45;
        if (d > lim) { p.x *= lim / d; p.z *= lim / d; p.vx *= 0.2; p.vz *= 0.2; }
      }
      collideDiscs(list.filter((p) => !p.out && p.connected), 0.5, { restitution: 0.8 });
      if (sim.remote) { sim.fuse = Math.max(0, sim.fuse - dt); sim.pause = Math.max(0, sim.pause - dt); return; }
      const alive = list.filter((p) => !p.out && p.connected);
      if (sim.pause > 0) {
        sim.pause -= dt;
        if (sim.pause <= 0) {
          if (alive.length <= 1) { finish(); return; }
          // Nueva tanda: la mecha se ajusta al tiempo que queda
          const left = PA_DURATION - sim.t - 1;
          const rounds = alive.length - 1;
          sim.fuseMax = sim.fuse = r3(Math.max(3.5, Math.min(rng.range(6, 10), left / rounds - PA_PAUSE)));
          sim.holder = rng.pick(alive).pid;
          sim.lastGiver = -1;
          sim.passCd = 0.8;
          sim.tanda++;
          sim.fx.push({ k: 'start', pid: sim.holder });
        }
        return;
      }
      if (sim.holder < 0) return;
      let h = P[sim.holder];
      if (!h || h.out || !h.connected) {
        // Se fue quien la llevaba: pasa al más cercano
        const near = alive.slice().sort((a, b) => Math.hypot(a.x - (h?.x ?? 0), a.z - (h?.z ?? 0)) - Math.hypot(b.x - (h?.x ?? 0), b.z - (h?.z ?? 0)))[0];
        if (!near) { finish(); return; }
        sim.holder = near.pid; h = near;
      }
      sim.passCd = Math.max(0, sim.passCd - dt);
      sim.noReturn = Math.max(0, sim.noReturn - dt);
      if (sim.passCd <= 0) {
        for (const o of alive) {
          // No se puede devolver al instante a quien te la acaba de pasar
          if (o === h || (o.pid === sim.lastGiver && sim.noReturn > 0)) continue;
          if (Math.hypot(o.x - h.x, o.z - h.z) < TOUCH) {
            sim.lastGiver = h.pid;
            sim.holder = o.pid;
            sim.passCd = PA_PASS_CD;
            sim.noReturn = 1.1;
            sim.fx.push({ k: 'pass', from: h.pid, pid: o.pid });
            break;
          }
        }
      }
      sim.fuse -= dt;
      if (sim.fuse <= 0) {
        const v = P[sim.holder];
        v.out = true;
        v.place = eliminated++;
        sim.fx.push({ k: 'boom', pid: v.pid, x: v.x, z: v.z });
        // Onda expansiva
        for (const o of alive) {
          if (o === v) continue;
          const dx = o.x - v.x, dz = o.z - v.z, d = Math.hypot(dx, dz) || 1;
          if (d < 4) { o.vx += (dx / d) * (4 - d) * 4; o.vz += (dz / d) * (4 - d) * 4; }
        }
        sim.holder = -1;
        sim.pause = PA_PAUSE;
        if (alive.length - 1 <= 1) sim.pause = 1.2;
      }
      if (sim.t >= PA_DURATION) finish();
    },
    action() {},
    results() {
      // Superviviente(s) por delante; entre eliminados, quien aguantó más. Desempate: menos tiempo con la patata.
      return rankEntries(list.map((p) => ({ pid: p.pid, score: !p.connected && p.out === false ? -1 : p.out ? p.place : 100, tie: -r3(p.held) })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.holder, r3(sim.fuse), r3(sim.fuseMax), r3(sim.pause), sim.tanda],
        list.map((p) => [r3(p.x), r3(p.z), r3(p.vx), r3(p.vz), r3(p.face), p.out ? 1 : 0, p.place, r3(p.dashCd), p.connected ? 1 : 0, r3(p.held)]),
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      if (h[2] !== sim.holder) {
        if (h[2] >= 0 && sim.holder >= 0) sim.fx.push({ k: 'pass', from: sim.holder, pid: h[2] });
        else if (h[2] >= 0) sim.fx.push({ k: 'start', pid: h[2] });
        sim.holder = h[2];
      }
      sim.fuse = h[3]; sim.fuseMax = h[4]; sim.pause = h[5]; sim.tanda = h[6];
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        if (row[5] && !p.out) sim.fx.push({ k: 'boom', pid: p.pid, x: row[0], z: row[1] });
        p.out = !!row[5]; p.place = row[6]; p.connected = !!row[8]; p.held = row[9];
        const remote = { x: row[0], z: row[1] };
        if (p.pid === selfPid && !p.out) {
          const err = reconcile(p, remote, ['x', null, 'z'], { snap: 1.5, blend: 0.15 });
          if (err > 1.5) { p.vx = row[2]; p.vz = row[3]; }
          return;
        }
        Object.assign(p, remote);
        p.vx = row[2]; p.vz = row[3]; p.face = row[4]; p.dashCd = row[7];
      });
    },
    botInput(pid, rng2) {
      const p = P[pid];
      if (p.out) return {};
      const alive = list.filter((o) => !o.out && o.connected && o !== p);
      if (!alive.length) return {};
      p.wob ??= rng2.range(-0.6, 0.6);
      if (sim.holder === pid) {
        // Perseguir al más cercano (que no sea quien acaba de pasarla)
        let best = null, bd = 1e9;
        for (const o of alive) {
          const d = Math.hypot(o.x - p.x, o.z - p.z) + (o.pid === sim.lastGiver && sim.noReturn > 0 ? 4 : 0);
          if (d < bd) { bd = d; best = o; }
        }
        const inp = steer(p, best.x + best.vx * 0.25, best.z + best.vz * 0.25, 0.1);
        if (bd < 2.6 && rng2.chance(0.08)) inp.aPress = true;
        return inp;
      }
      const h = P[sim.holder];
      if (!h || sim.pause > 0) return steer(p, Math.cos(p.wob * 5) * 3, Math.sin(p.wob * 5) * 3, 1);
      // Huir: alejarse del portador, sin pegarse al borde
      let ax = p.x - h.x, az = p.z - h.z;
      const d = Math.hypot(ax, az) || 1;
      ax /= d; az /= d;
      // rodear en vez de huir en línea recta
      const side = p.wob > 0 ? 1 : -1;
      let mx = ax + -az * side * 0.6, mz = az + ax * side * 0.6;
      const dc = Math.hypot(p.x, p.z);
      if (dc > PA_R - 2.2) { mx -= (p.x / dc) * 1.4; mz -= (p.z / dc) * 1.4; }
      const m = Math.hypot(mx, mz) || 1;
      const calm = d > 5 ? 0.5 : 1;
      return { mx: (mx / m) * calm, my: (mz / m) * calm, aPress: d < 1.8 && rng2.chance(0.05) };
    },
    dropPlayer(pid) { if (P[pid]) P[pid].connected = false; },
    hud(pid) {
      const p = P[pid];
      const alive = list.filter((o) => !o.out && o.connected).length;
      if (!p) return `Quedan ${alive}`;
      if (p.out) return `💥 Eliminado · quedan ${alive}`;
      return (sim.holder === pid ? '🥔 ¡LA TIENES! ¡Pásala!' : '🏃 ¡Que no te la pasen!') + ` · quedan ${alive}`;
    },
  };
  function finish() { sim.done = true; }
  return sim;
}

export default {
  id: 'patata',
  name: 'Patata bomba',
  icon: '🥔',
  kind: 'Caos',
  desc: 'Si llevas la patata, pásasela a otro tocándolo antes de que explote. Quien la tenga al estallar queda fuera.',
  controls: { move: true, a: 'Acelerón', keys: 'WASD/flechas para moverte, ESPACIO para el acelerón' },
  duration: PA_DURATION,
  resultLabel: (e) => (e.score >= 100 ? '¡Superviviente!' : e.score < 0 ? 'Se fue' : `Explotó ${e.score + 1}.º`),
  createSim,
  loadView: () => import('./patata.view.js'),
};

// PESCA RÁPIDA — lanza con A; cuando el corcho se hunda, pulsa para enganchar (¡no antes!).
// Luego, en la barra de tensión, pulsa cuando la marca esté en la zona verde. Más puntos, gana.
// Cada uno pesca a su ritmo: el estado de tu caña lo decide tu propia pantalla (sin retraso de red)
// y el anfitrión se fía de lo que le cuentas, igual que en Ritmo.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, r3, syncTime } from './common.js';

export const PE_DURATION = 40;
export const ST = { IDLE: 0, WAIT: 1, BITE: 2, REEL: 3, CATCH: 4, FAIL: 5 };
export const BITE_WIN = 0.85; // segundos para enganchar tras hundirse el corcho
export const REEL_MAX = 5; // segundos para recoger antes de que se escape
export const CATCH_SHOW = 1.1;
export const FAIL_SHOW = 1.0;
// Peces: puntos, golpes buenos necesarios, anchura de la zona verde y velocidad de la marca
export const FISH = [
  { name: 'pez', icon: '🐟', pts: 1, hits: 1, zone: 0.26, speed: 3.0 },
  { name: 'pez gordo', icon: '🐠', pts: 2, hits: 2, zone: 0.2, speed: 3.6 },
  { name: 'pez dorado', icon: '✨', pts: 5, hits: 2, zone: 0.13, speed: 4.6 },
  { name: 'bota vieja', icon: '👢', pts: 0, hits: 1, zone: 0.3, speed: 2.6 },
];

/** Lo que pasa en el intento número n de un jugador (determinista). */
export function attempt(seed, idx, n) {
  const rng = makeRng(mixSeed(seed, 'pesca', idx, n));
  const bite = r3(rng.range(1.2, 3.8));
  const nibbles = [];
  let t = 0.5;
  while (t < bite - 0.5) { if (rng.chance(0.55)) nibbles.push(r3(t)); t += rng.range(0.5, 1.0); }
  const roll = rng.next();
  const fish = roll < 0.1 ? 2 : roll < 0.34 ? 1 : roll < 0.46 ? 3 : 0;
  const zones = Array.from({ length: 3 }, () => r3(rng.range(0.22, 0.78)));
  return { bite, nibbles, fish, zones, phase: r3(rng.range(0, 6.28)) };
}

/** Posición (0..1) de la marca de la barra de tensión a los t segundos. */
export const markerAt = (fish, phase, t) => 0.5 + 0.5 * Math.sin(t * FISH[fish].speed + phase);

export function createSim(seed, pids) {
  const P = {};
  pids.forEach((pid, idx) => {
    P[pid] = { idx, active: true, st: ST.IDLE, stT: 0, n: 0, hits: 0, score: 0, catches: 0, last: -1, cur: attempt(seed, idx, 0), botT: -1 };
  });
  const set = (p, st) => { p.st = st; p.stT = 0; };
  const next = (p) => { p.n++; p.hits = 0; p.cur = attempt(seed, p.idx, p.n); set(p, ST.IDLE); };
  const sim = {
    t: 0, done: false, pids, P, fx: [],
    step(dt) {
      if (sim.done) return;
      sim.t += dt;
      for (const pid of pids) {
        const p = P[pid];
        p.stT += dt;
        if (p.st === ST.WAIT && p.stT >= p.cur.bite) { set(p, ST.BITE); sim.fx.push({ k: 'bite', pid }); }
        else if (p.st === ST.BITE && p.stT > BITE_WIN + 0.25) { p.last = -1; set(p, ST.FAIL); sim.fx.push({ k: 'escape', pid }); }
        else if (p.st === ST.REEL && p.stT > REEL_MAX) { p.last = -1; set(p, ST.FAIL); sim.fx.push({ k: 'escape', pid }); }
        else if ((p.st === ST.CATCH && p.stT > CATCH_SHOW) || (p.st === ST.FAIL && p.stT > FAIL_SHOW)) next(p);
      }
      if (sim.t >= PE_DURATION) sim.done = true;
    },
    /** data = {k:'a', n, st, at}: pulsación de A en el intento n, estado st y a los `at` segundos de ese estado */
    action(pid, data) {
      const p = P[pid];
      if (!p || !p.active || data?.k !== 'a' || data.n !== p.n || sim.t >= PE_DURATION) return;
      const at = clamp(+data.at || 0, 0, 30);
      // La pulsación puede llegar tarde por la red: si el anfitrión ya dio el pez por escapado, la revisamos
      const st = data.st === ST.BITE && p.st === ST.FAIL && p.last === -1 ? ST.BITE : p.st;
      if (st !== data.st) return;
      if (st === ST.IDLE) { set(p, ST.WAIT); sim.fx.push({ k: 'cast', pid }); }
      else if (st === ST.WAIT) {
        if (at >= p.cur.bite) { set(p, ST.BITE); p.stT = at - p.cur.bite; return sim.action(pid, { ...data, st: ST.BITE, at: p.stT }); }
        p.last = -1; set(p, ST.FAIL); sim.fx.push({ k: 'scare', pid });
      } else if (st === ST.BITE) {
        if (at <= BITE_WIN) { set(p, ST.REEL); sim.fx.push({ k: 'hook', pid }); }
        else { p.last = -1; set(p, ST.FAIL); sim.fx.push({ k: 'escape', pid }); }
      } else if (st === ST.REEL) {
        const f = FISH[p.cur.fish];
        const m = markerAt(p.cur.fish, p.cur.phase, at);
        const z = p.cur.zones[p.hits];
        if (Math.abs(m - z) <= f.zone / 2) {
          p.hits++;
          sim.fx.push({ k: 'pull', pid });
          if (p.hits >= f.hits) {
            p.score += f.pts; p.catches++; p.last = p.cur.fish;
            set(p, ST.CATCH);
            sim.fx.push({ k: 'catch', pid, fish: p.cur.fish });
          } else p.stT = 0;
        } else { p.last = -1; set(p, ST.FAIL); sim.fx.push({ k: 'snap', pid }); }
      }
    },
    results() {
      return rankEntries(pids.map((pid) => ({ pid, score: P[pid].score, tie: P[pid].catches })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0],
        pids.map((pid) => { const p = P[pid]; return [p.st, r3(p.stT), p.n, p.hits, p.score, p.catches, p.last, p.active ? 1 : 0]; }),
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows] = s;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      rows.forEach((row, i) => {
        const pid = pids[i], p = P[pid];
        if (!p) return;
        p.active = !!row[7];
        // Nuestra caña la lleva nuestra pantalla; solo nos ponemos al día si el anfitrión va por delante
        if (pid === selfPid && row[2] <= p.n) { p.score = Math.max(p.score, row[4]); return; }
        if (row[2] !== p.n) { p.n = row[2]; p.cur = attempt(seed, p.idx, p.n); }
        if (row[0] !== p.st) {
          if (row[0] === ST.BITE) sim.fx.push({ k: 'bite', pid });
          if (row[0] === ST.CATCH) sim.fx.push({ k: 'catch', pid, fish: row[6] });
          if (row[0] === ST.WAIT) sim.fx.push({ k: 'cast', pid });
        }
        p.st = row[0]; p.stT = row[1]; p.hits = row[3]; p.score = row[4]; p.catches = row[5]; p.last = row[6];
      });
    },
    botAction(pid, rng) {
      const p = P[pid];
      p.skill ??= rng.range(0.55, 0.9);
      const press = () => { p.botT = -1; return { k: 'a', n: p.n, st: p.st, at: p.stT }; };
      if (p.st === ST.IDLE) {
        if (p.botT < 0) p.botT = rng.range(0.25, 0.7);
        return p.stT >= p.botT ? press() : null;
      }
      if (p.st === ST.WAIT || p.st === ST.BITE) {
        // botT = segundos desde el lanzamiento a los que pulsará (a veces se precipita)
        if (p.botT < 0) p.botT = rng.chance(0.07) ? rng.range(0.4, p.cur.bite) : p.cur.bite + rng.range(0.2, 0.6) + (1 - p.skill) * 0.35;
        const since = p.st === ST.WAIT ? p.stT : p.cur.bite + p.stT;
        return since >= p.botT ? press() : null;
      }
      if (p.st === ST.REEL) {
        // Pulsa cuando ve la marca dentro de la zona (con algo de torpeza)
        const f = FISH[p.cur.fish];
        const m = markerAt(p.cur.fish, p.cur.phase, p.stT + rng.range(-0.1, 0.1) * (1.2 - p.skill));
        return Math.abs(m - p.cur.zones[p.hits]) <= f.zone / 2 && rng.chance(0.2) ? press() : null;
      }
      p.botT = -1;
      return null;
    },
    botInput() { return null; },
    dropPlayer(pid) { if (P[pid]) P[pid].active = false; },
    hud(pid) {
      const p = P[pid];
      return p ? `🎣 ${p.score} puntos · ${p.catches} capturas` : `Líder: ${Math.max(...pids.map((x) => P[x].score))}`;
    },
  };
  return sim;
}

export default {
  id: 'pesca',
  name: 'Pesca rápida',
  icon: '🎣',
  kind: 'Reflejos',
  desc: 'Lanza la caña y espera: cuando el corcho se HUNDA, pulsa. Luego pulsa cuando la marca esté en lo verde. Peces dorados = 5; las botas no valen nada.',
  controls: { move: false, a: 'Pulsar', tap: 'Toca la pantalla', keys: 'ESPACIO (o clic) para lanzar, enganchar y recoger' },
  duration: PE_DURATION,
  resultLabel: (e) => `${e.score} ${e.score === 1 ? 'punto' : 'puntos'}`,
  createSim,
  loadView: () => import('./pesca.view.js'),
};

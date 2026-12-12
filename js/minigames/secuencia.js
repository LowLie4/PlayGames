// SECUENCIA — memoriza la serie de luces y sonidos y repítela. Cada ronda es un paso más larga.
// Un fallo te deja sin el resto de esa ronda, pero en la siguiente vuelves a jugar.
// Cada paso acertado da 1 punto y completar la serie, SQ_BONUS más. A igualdad, gana quien fue más rápido.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { r3, syncTime } from './common.js';

export const SQ_ROUNDS = 7;
export const SQ_START = 3; // largo de la primera serie
export const SQ_RESULT = 1.3;
export const SQ_BONUS = 2; // extra por completar la serie de una ronda
export const PH = { SHOW: 0, INPUT: 1, RESULT: 2 };

/** Duración de cada luz y tiempo para responder en una ronda. */
export const stepDur = (ri) => 0.56 - ri * 0.03;
export const inputTime = (len) => 1.4 + len * 0.6;
export const showTime = (ri) => (SQ_START + ri) * stepDur(ri) + 0.7;

export function secuenciaPlan(seed) {
  const rng = makeRng(mixSeed(seed, 'secuencia'));
  const seq = [];
  for (let i = 0; i < SQ_START + SQ_ROUNDS; i++) {
    let v = rng.int(0, 3);
    // como mucho dos iguales seguidas (tres seguidas resultan confusas)
    if (i >= 2 && v === seq[i - 1] && v === seq[i - 2]) v = (v + 1 + rng.int(0, 2)) % 4;
    seq.push(v);
  }
  return seq;
}

/** Luz encendida en el instante `t` de la fase de muestra (-1 = ninguna). */
export function litAt(ri, t) {
  const d = stepDur(ri);
  const k = Math.floor((t - 0.35) / d);
  if (t < 0.35 || k >= SQ_START + ri) return -1;
  const u = (t - 0.35 - k * d) / d;
  return u < 0.72 ? k : -1;
}

export function createSim(seed, pids) {
  const seq = secuenciaPlan(seed);
  const P = {};
  for (const pid of pids) P[pid] = { active: true, out: false, prog: 0, score: 0, time: 0, done: false, botNext: 0 };
  const sim = {
    t: 0, done: false, pids, P, seq, ri: 0, ph: PH.SHOW, phT: 0, fx: [],
    get len() { return SQ_START + sim.ri; },
    step(dt) {
      if (sim.done) return;
      sim.t += dt;
      sim.phT += dt;
      if (sim.ph === PH.SHOW && sim.phT >= showTime(sim.ri)) go(PH.INPUT);
      else if (sim.ph === PH.INPUT) {
        const playing = pids.filter((p) => P[p].active && !P[p].out);
        const pending = playing.filter((p) => !P[p].done);
        if (pending.length === 0 || sim.phT >= inputTime(sim.len)) {
          for (const pid of pending) { P[pid].out = true; P[pid].time += inputTime(sim.len); sim.fx.push({ k: 'late', pid }); }
          go(PH.RESULT);
        }
      } else if (sim.ph === PH.RESULT && sim.phT >= SQ_RESULT) {
        const alive = pids.filter((p) => P[p].active);
        if (alive.length === 0 || sim.ri + 1 >= SQ_ROUNDS) { sim.done = true; return; }
        sim.ri++;
        // Ronda nueva: quien falló vuelve a jugar
        for (const pid of pids) Object.assign(P[pid], { prog: 0, done: false, out: false, botNext: 0 });
        go(PH.SHOW);
      }
    },
    /** data = {k:'in', ri, pad} */
    action(pid, data) {
      const p = P[pid];
      if (!p || data?.k !== 'in' || sim.ph !== PH.INPUT || data.ri !== sim.ri || p.out || p.done || !p.active) return;
      const pad = data.pad | 0;
      if (pad === seq[p.prog]) {
        p.prog++; p.score++;
        sim.fx.push({ k: 'ok', pid, pad });
        if (p.prog >= sim.len) { p.done = true; p.score += SQ_BONUS; p.time += sim.phT; sim.fx.push({ k: 'round', pid }); }
      } else {
        p.out = true; p.time += sim.phT;
        sim.fx.push({ k: 'fail', pid, pad });
      }
    },
    results() {
      return rankEntries(pids.map((pid) => ({ pid, score: P[pid].score, tie: -r3(P[pid].time) })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.ri, sim.ph, r3(sim.phT)],
        pids.map((pid) => { const p = P[pid]; return [p.prog, p.score, p.out ? 1 : 0, p.done ? 1 : 0, p.active ? 1 : 0, r3(p.time)]; }),
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows] = s;
      syncTime(sim, h[0]);
      if (h[2] !== sim.ri || h[3] !== sim.ph) {
        if (h[2] !== sim.ri) for (const pid of pids) Object.assign(P[pid], { prog: 0, done: false, out: false });
        sim.ri = h[2]; sim.ph = h[3];
        sim.fx.push({ k: 'phase', ph: sim.ph });
      }
      sim.phT = h[4];
      sim.done = !!h[1];
      rows.forEach((row, i) => {
        const pid = pids[i], p = P[pid];
        if (!p) return;
        p.active = !!row[4];
        // Nuestras pulsaciones viajan con retraso: no retrocedemos lo ya predicho
        if (pid === selfPid && (row[0] < p.prog || (p.out && !row[2]))) return;
        if (pid !== selfPid && row[2] && !p.out) sim.fx.push({ k: 'fail', pid, pad: -1 });
        if (pid !== selfPid && row[3] && !p.done) sim.fx.push({ k: 'round', pid });
        p.prog = row[0]; p.score = row[1]; p.out = !!row[2]; p.done = !!row[3]; p.time = row[5];
      });
    },
    botAction(pid, rng) {
      const p = P[pid];
      if (sim.ph !== PH.INPUT || p.out || p.done) return null;
      if (!p.botNext) p.botNext = sim.phT + rng.range(0.5, 1.0);
      if (sim.phT < p.botNext) return null;
      p.botNext = sim.phT + rng.range(0.28, 0.55);
      const err = 0.012 + 0.016 * (sim.len - SQ_START);
      let pad = seq[p.prog];
      if (rng.chance(err)) pad = (pad + rng.int(1, 3)) % 4;
      return { k: 'in', ri: sim.ri, pad };
    },
    botInput() { return null; },
    dropPlayer(pid) { if (P[pid]) P[pid].active = false; },
    hud(pid) {
      const p = P[pid];
      const base = `Ronda ${sim.ri + 1}/${SQ_ROUNDS} · serie de ${sim.len}`;
      if (!p) return base;
      return base + (p.out ? ` · ❌ fallaste esta ronda · ${p.score} puntos` : ` · ${p.score} puntos`);
    },
  };
  function go(ph) {
    sim.ph = ph;
    sim.phT = 0;
    sim.fx.push({ k: 'phase', ph });
  }
  return sim;
}

export default {
  id: 'secuencia',
  name: 'Secuencia',
  icon: '🎹',
  kind: 'Memoria',
  desc: 'Mira el orden en que se encienden los cuatro pulsadores y repítelo. Cada ronda la serie crece. Cada acierto suma y completar la serie da +2. Si fallas, pierdes esa ronda pero vuelves en la siguiente.',
  controls: { move: false, a: '', tap: 'Toca los pulsadores', keys: 'Flechas ↑ → ↓ ← (o WASD, o clic) para pulsar' },
  duration: 70,
  showTimer: false,
  resultLabel: (e) => `${e.score} ${e.score === 1 ? 'punto' : 'puntos'}`,
  createSim,
  loadView: () => import('./secuencia.view.js'),
};

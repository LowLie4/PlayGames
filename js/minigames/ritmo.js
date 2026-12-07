// RITMO — pulsa A justo cuando cada nota llegue a la diana, al compás.
// Perfecto (±70 ms) = 3, bien (±140 ms) = 1, pulsar sin nota = −1. Cada uno juzga en su pantalla.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, r3 } from './common.js';

export const RI_START = 2.4; // primer tiempo de la canción
export const RI_TRAVEL = 1.6; // segundos que tarda una nota en llegar a la diana
export const RI_PERFECT = 0.07;
export const RI_GOOD = 0.14;
export const RI_BARS = 14;

/** Canción: {bpm, beat (s), notes: [t...], end}. */
export function ritmoPlan(seed) {
  const rng = makeRng(mixSeed(seed, 'ritmo'));
  const bpm = rng.int(100, 124);
  const beat = 60 / bpm;
  const notes = [];
  for (let bar = 0; bar < RI_BARS; bar++) {
    const lvl = bar < 3 ? 0 : bar < 6 ? 1 : bar < 10 ? 2 : 3;
    // patrón de 8 corcheas por compás (4 tiempos)
    const pat = new Array(8).fill(0);
    if (lvl === 0) { pat[0] = 1; pat[4] = 1; if (rng.chance(0.5)) pat[2] = 1; }
    else if (lvl === 1) { pat[0] = pat[2] = pat[4] = pat[6] = 1; if (rng.chance(0.3)) pat[rng.pick([2, 6])] = 0; }
    else if (lvl === 2) { pat[0] = pat[2] = pat[4] = pat[6] = 1; pat[rng.pick([1, 3, 5, 7])] = 1; if (rng.chance(0.5)) pat[rng.pick([1, 3, 5, 7])] = 1; }
    else { for (let i = 0; i < 8; i++) pat[i] = i % 2 === 0 ? (rng.chance(0.85) ? 1 : 0) : rng.chance(0.45) ? 1 : 0; pat[0] = 1; }
    if (bar === RI_BARS - 1) { pat.fill(0); pat[0] = 1; }
    pat.forEach((on, i) => { if (on) notes.push(r3(RI_START + (bar * 8 + i) * (beat / 2))); });
  }
  const end = RI_START + RI_BARS * 4 * beat + 0.8;
  return { bpm, beat, notes, end };
}

/** Juzga un error en segundos: 3, 1 o 0 (fallo). */
export const judge = (err) => (Math.abs(err) <= RI_PERFECT ? 3 : Math.abs(err) <= RI_GOOD ? 1 : 0);

export function createSim(seed, pids) {
  const song = ritmoPlan(seed);
  const P = {};
  for (const pid of pids) P[pid] = { active: true, score: 0, combo: 0, best: 0, perfect: 0, good: 0, miss: 0, hit: new Set(), botErr: null, missI: 0 };
  const sim = {
    t: 0, done: false, pids, P, song, fx: [],
    step(dt) {
      if (sim.done) return;
      sim.t += dt;
      // Notas que ya pasaron sin pulsar rompen el combo (solo contabilidad local)
      for (const pid of pids) {
        const p = P[pid];
        while (p.missI < song.notes.length && song.notes[p.missI] < sim.t - RI_GOOD - 0.1) {
          if (!p.hit.has(p.missI)) { p.miss++; p.combo = 0; sim.fx.push({ k: 'miss', pid, i: p.missI }); }
          p.missI++;
        }
      }
      if (sim.t >= song.end) sim.done = true;
    },
    /** data = {k:'hit', i, err (ms)} o {k:'air'} (pulsó sin nota) */
    action(pid, data) {
      const p = P[pid];
      if (!p || !p.active) return;
      if (data?.k === 'air') {
        p.score = Math.max(0, p.score - 1); p.combo = 0;
        sim.fx.push({ k: 'air', pid });
        return;
      }
      if (data?.k !== 'hit') return;
      const i = data.i | 0;
      if (i < 0 || i >= song.notes.length || p.hit.has(i)) return;
      const err = clamp(+data.err || 0, -1000, 1000) / 1000;
      const pts = judge(err);
      if (!pts) return;
      p.hit.add(i);
      p.combo++;
      p.best = Math.max(p.best, p.combo);
      const bonus = p.combo >= 10 && pts === 3 ? 1 : 0;
      p.score += pts + bonus;
      if (pts === 3) p.perfect++; else p.good++;
      sim.fx.push({ k: 'hit', pid, i, pts, combo: p.combo });
    },
    results() {
      return rankEntries(pids.map((pid) => ({ pid, score: P[pid].score, tie: P[pid].best })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0],
        pids.map((pid) => { const p = P[pid]; return [p.score, p.combo, p.perfect, p.good, p.miss, p.active ? 1 : 0, p.best]; }),
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows] = s;
      // El ritmo necesita un reloj estable: solo corregimos saltos grandes
      if (Math.abs(h[0] - sim.t) > 0.25) sim.t = h[0];
      sim.done = !!h[1];
      rows.forEach((row, i) => {
        const pid = pids[i], p = P[pid];
        if (!p) return;
        p.active = !!row[5];
        if (pid === selfPid) return; // nuestras notas las juzgamos nosotros
        if (row[0] > p.score) sim.fx.push({ k: 'hit', pid, pts: row[0] - p.score, combo: row[1] });
        p.score = row[0]; p.combo = row[1]; p.perfect = row[2]; p.good = row[3]; p.miss = row[4]; p.best = row[6];
      });
    },
    botAction(pid, rng) {
      const p = P[pid];
      p.skill ??= rng.range(0.03, 0.07);
      p.bi ??= 0;
      while (p.bi < song.notes.length && song.notes[p.bi] < sim.t - 0.3) p.bi++;
      if (p.bi >= song.notes.length) return null;
      const nt = song.notes[p.bi];
      if (p.botErr === null) p.botErr = rng.chance(0.08) ? 9 : (rng.next() + rng.next() - 1) * p.skill * 2;
      if (p.botErr === 9) { if (sim.t > nt + RI_GOOD) { p.bi++; p.botErr = null; } return null; }
      if (sim.t < nt + p.botErr) return null;
      const err = Math.round((sim.t - nt) * 1000);
      const i = p.bi;
      p.bi++; p.botErr = null;
      return { k: 'hit', i, err };
    },
    botInput() { return null; },
    dropPlayer(pid) { if (P[pid]) P[pid].active = false; },
    hud(pid) {
      const p = P[pid];
      if (!p) return `${song.bpm} BPM`;
      return `🎵 ${p.score} puntos` + (p.combo >= 3 ? ` · combo ×${p.combo}` : '');
    },
  };
  return sim;
}

export default {
  id: 'ritmo',
  name: 'Ritmo',
  icon: '🥁',
  kind: 'Ritmo',
  desc: 'Pulsa justo cuando cada nota llegue al tambor. Perfecto: 3 puntos; casi: 1. ¡Pulsar sin nota resta! Encadena 10 seguidas para bonus.',
  controls: { move: false, a: '¡Toca!', tap: 'Toca la pantalla', keys: 'ESPACIO (o clic) al compás' },
  duration: 40,
  showTimer: false,
  music: false,
  resultLabel: (e) => `${e.score} ${e.score === 1 ? 'punto' : 'puntos'}`,
  createSim,
  loadView: () => import('./ritmo.view.js'),
};

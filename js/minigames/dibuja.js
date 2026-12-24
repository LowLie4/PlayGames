// DIBUJA LA FORMA — sale una figura en la pizarra y todos la repasan a la vez con el ratón (o con el
// teclado). Cuanto más parecido el trazo, más nota (0–100). En las dos últimas rondas la guía desaparece
// al empezar a dibujar: hay que hacerla de memoria. Gana quien más puntos sume en las 5 rondas.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, syncTime, r3 } from './common.js';

export const DB_ROUNDS = 5;
export const SHOW_T = 1.6; // se ve la figura antes de dibujar
export const DRAW_T = 6.5; // tiempo para dibujar
export const REVEAL_T = 2.4; // se enseñan las notas
export const GRACE = 1; // margen para que llegue el trazo de un invitado tras acabar el tiempo
export const MAX_NUMS = 400; // números como mucho en un trazo enviado
export const PH = { SHOW: 0, DRAW: 1, REVEAL: 2 };
export const MEMORY_FROM = 3; // desde esta ronda (0-index) la guía se oculta al dibujar
export const BREAK = -1; // par (-1, -1) = levantar el lápiz

// ---------- Figuras (polilíneas en [0,1]², y hacia arriba) ----------
const ring = (cx, cy, r, n, a0 = 0, a1 = Math.PI * 2) => Array.from({ length: n + 1 }, (_, i) => {
  const a = a0 + ((a1 - a0) * i) / n;
  return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
});

export const SHAPES = {
  estrella: (() => {
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.17 : 0.4;
      pts.push([0.5 + Math.cos(a) * r, 0.48 + Math.sin(a) * r]);
    }
    return pts;
  })(),
  espiral: Array.from({ length: 61 }, (_, i) => {
    const a = (i / 60) * Math.PI * 4;
    const r = 0.03 + (0.38 * i) / 60;
    return [0.5 + Math.cos(a) * r, 0.5 + Math.sin(a) * r];
  }),
  casa: [[0.2, 0.1], [0.42, 0.1], [0.42, 0.34], [0.58, 0.34], [0.58, 0.1], [0.8, 0.1], [0.8, 0.55], [0.5, 0.85], [0.2, 0.55], [0.2, 0.1]],
  corazon: Array.from({ length: 49 }, (_, i) => {
    const t = (i / 48) * Math.PI * 2;
    const x = 16 * Math.sin(t) ** 3, y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    return [0.5 + x / 40, 0.53 + y / 40];
  }),
  rayo: [[0.56, 0.92], [0.28, 0.46], [0.48, 0.46], [0.36, 0.08], [0.74, 0.58], [0.53, 0.58], [0.7, 0.92], [0.56, 0.92]],
  ola: Array.from({ length: 41 }, (_, i) => {
    const x = 0.06 + (0.88 * i) / 40;
    return [x, 0.5 + Math.sin(((x - 0.06) / 0.88) * Math.PI * 3) * 0.22];
  }),
  llave: [...ring(0.27, 0.55, 0.14, 24), [0.41, 0.55], [0.9, 0.55], [0.9, 0.4], [0.82, 0.4], [0.82, 0.55], [0.72, 0.55], [0.72, 0.44], [0.65, 0.44], [0.65, 0.55]],
  pez: [...ring(0.45, 0.5, 0.22, 28, 0.6, Math.PI * 2 - 0.6).map(([x, y]) => [x, 0.5 + (y - 0.5) * 0.7]), [0.85, 0.3], [0.85, 0.7], [0.45 + Math.cos(0.6) * 0.22, 0.5 + Math.sin(0.6) * 0.22 * 0.7]],
};
export const SHAPE_NAMES = { estrella: 'estrella', espiral: 'espiral', casa: 'casa', corazon: 'corazón', rayo: 'rayo', ola: 'ola', llave: 'llave', pez: 'pez' };

/** Plan: 5 figuras distintas sacadas de la semilla. */
export function dibujaPlan(seed) {
  const rng = makeRng(mixSeed(seed, 'dibuja'));
  const ids = rng.shuffle(Object.keys(SHAPES)).slice(0, DB_ROUNDS);
  return ids.map((shape, ri) => ({ shape, memory: ri >= MEMORY_FROM }));
}

// ---------- Geometría y nota ----------
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const L = dx * dx + dy * dy;
  const t = L > 0 ? clamp(((px - ax) * dx + (py - ay) * dy) / L, 0, 1) : 0;
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}
/** Distancia de un punto a un conjunto de trazos (cada trazo = lista de [x,y]). */
function distToStrokes(x, y, strokes) {
  let best = Infinity;
  for (const s of strokes) {
    if (s.length === 1) best = Math.min(best, Math.hypot(x - s[0][0], y - s[0][1]));
    for (let i = 1; i < s.length; i++) best = Math.min(best, segDist(x, y, s[i - 1][0], s[i - 1][1], s[i][0], s[i][1]));
  }
  return best;
}
/** Remuestrea una polilínea en n puntos a la misma distancia. */
export function resample(pts, n) {
  const L = [0];
  for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = L[L.length - 1];
  const out = [];
  let j = 1;
  for (let k = 0; k < n; k++) {
    const d = (total * k) / (n - 1);
    while (j < pts.length - 1 && L[j] < d) j++;
    const seg = L[j] - L[j - 1] || 1;
    const t = clamp((d - L[j - 1]) / seg, 0, 1);
    out.push([pts[j - 1][0] + (pts[j][0] - pts[j - 1][0]) * t, pts[j - 1][1] + (pts[j][1] - pts[j - 1][1]) * t]);
  }
  return out;
}
/** Convierte el trazo plano [x0,y0,x1,y1,…] (con pares -1,-1 para levantar el lápiz) en trazos. */
export function parseDrawn(flat) {
  const strokes = [];
  let cur = [];
  if (!Array.isArray(flat)) return strokes;
  for (let i = 0; i + 1 < flat.length; i += 2) {
    const x = flat[i], y = flat[i + 1];
    if (x === BREAK && y === BREAK) { if (cur.length) strokes.push(cur); cur = []; continue; }
    cur.push([x, y]);
  }
  if (cur.length) strokes.push(cur);
  return strokes;
}
/** ¿Trazo válido para el anfitrión? */
export function validDrawn(flat) {
  if (!Array.isArray(flat) || flat.length % 2 || flat.length > MAX_NUMS) return false;
  for (let i = 0; i < flat.length; i += 2) {
    const x = flat[i], y = flat[i + 1];
    if (x === BREAK && y === BREAK) continue;
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) return false;
  }
  return true;
}

const COVER_TOL = 0.045; // un punto de la figura cuenta como repasado si hay trazo a esta distancia
const PREC_OK = 0.004, PREC_BAD = 0.045; // distancia media del trazo a la figura: perfecta / nula

/**
 * Nota 0–100 de un trazo frente a una figura: cobertura (cuánto de la figura has repasado) ×
 * precisión (lo cerca que va tu trazo de la figura). Garabatear por todas partes da muy poco.
 */
export function traceScore(shapePts, flat) {
  const strokes = parseDrawn(flat);
  if (!strokes.length) return 0;
  const S = resample(shapePts, 80);
  const shape = [shapePts];
  let covered = 0;
  for (const [x, y] of S) if (distToStrokes(x, y, strokes) < COVER_TOL) covered++;
  const coverage = covered / S.length;
  // Precisión: se recorre el trazo cada ~0,02 y se mide la distancia a la figura
  let sum = 0, cnt = 0;
  for (const s of strokes) {
    if (s.length === 1) { sum += distToStrokes(s[0][0], s[0][1], shape); cnt++; continue; }
    for (let i = 1; i < s.length; i++) {
      const [ax, ay] = s[i - 1], [bx, by] = s[i];
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.02));
      for (let k = i === 1 ? 0 : 1; k <= steps; k++) {
        const t = k / steps;
        sum += distToStrokes(ax + (bx - ax) * t, ay + (by - ay) * t, shape);
        cnt++;
      }
    }
  }
  const mean = cnt ? sum / cnt : 1;
  const precision = clamp(1 - (mean - PREC_OK) / (PREC_BAD - PREC_OK), 0, 1);
  return Math.round(100 * coverage * precision);
}

export function createSim(seed, pids) {
  const plan = dibujaPlan(seed);
  const P = {};
  for (const pid of pids) P[pid] = { pid, score: 0, roundScore: 0, submitted: false, connected: true, botT: 0, botPts: null };
  const list = pids.map((p) => P[p]);
  const sim = {
    t: 0, done: false, pids, P, plan, ri: 0, ph: PH.SHOW, phT: 0, fx: [],
    get round() { return plan[sim.ri]; },
    step(dt) {
      if (sim.done) return;
      sim.t += dt;
      sim.phT += dt;
      if (sim.ph === PH.SHOW && sim.phT >= SHOW_T) go(PH.DRAW);
      else if (sim.ph === PH.DRAW) {
        const pend = list.some((p) => p.connected && !p.submitted);
        if (!pend || sim.phT >= DRAW_T) go(PH.REVEAL);
      } else if (sim.ph === PH.REVEAL && sim.phT >= REVEAL_T) {
        if (sim.ri + 1 >= plan.length) { sim.done = true; return; }
        sim.ri++;
        for (const p of list) Object.assign(p, { roundScore: 0, submitted: false, botT: 0, botPts: null });
        go(PH.SHOW);
      }
    },
    /** data = {k:'draw', ri, pts:[…]} — el trazo de la ronda (una vez por ronda). */
    action(pid, data) {
      const p = P[pid];
      if (!p || !p.connected || data?.k !== 'draw' || data.ri !== sim.ri || p.submitted) return;
      const inTime = sim.ph === PH.DRAW || (sim.ph === PH.REVEAL && sim.phT < GRACE);
      if (!inTime || !validDrawn(data.pts)) return;
      p.submitted = true;
      p.roundScore = traceScore(SHAPES[sim.round.shape], data.pts);
      p.score += p.roundScore;
      sim.fx.push({ k: 'scored', pid, v: p.roundScore });
    },
    results() {
      return rankEntries(list.map((p) => ({ pid: p.pid, score: p.connected ? p.score : -1 })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.ri, sim.ph, r3(sim.phT)],
        list.map((p) => [p.score, p.roundScore, p.submitted ? 1 : 0, p.connected ? 1 : 0]),
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows] = s;
      syncTime(sim, h[0]);
      if (h[2] !== sim.ri || h[3] !== sim.ph) {
        if (h[2] !== sim.ri) for (const p of list) Object.assign(p, { roundScore: 0, submitted: false });
        sim.ri = h[2]; sim.ph = h[3];
        sim.fx.push({ k: 'phase', ph: sim.ph });
      }
      sim.phT = h[4];
      sim.done = !!h[1];
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        if (row[2] && !p.submitted) sim.fx.push({ k: 'scored', pid: p.pid, v: row[1] });
        p.score = row[0]; p.roundScore = row[1]; p.submitted = !!row[2]; p.connected = !!row[3];
      });
    },
    botAction(pid, rng) {
      const p = P[pid];
      if (sim.ph !== PH.DRAW || p.submitted || !p.connected) return null;
      if (!p.botT) {
        p.skill ??= rng.chance(0.2) ? -1 : rng.range(0.015, 0.045); // -1 = torpe
        p.botT = rng.range(2.2, DRAW_T - 0.6);
      }
      if (sim.phT < p.botT) return null;
      const torpe = p.skill < 0;
      const sigma = (torpe ? 0.05 : p.skill) * (sim.round.memory ? 1.5 : 1);
      const shape = SHAPES[sim.round.shape];
      let pts = resample(shape, 70);
      if (torpe) pts = pts.slice(0, Math.floor(pts.length * rng.range(0.5, 0.8)));
      const flat = [];
      for (const [x, y] of pts) flat.push(r3(clamp(x + rng.range(-1, 1) * sigma, 0, 1)), r3(clamp(y + rng.range(-1, 1) * sigma, 0, 1)));
      return { k: 'draw', ri: sim.ri, pts: flat };
    },
    botInput() { return null; },
    dropPlayer(pid) { if (P[pid]) P[pid].connected = false; },
    hud(pid) {
      const p = P[pid];
      return `Ronda ${sim.ri + 1}/${plan.length}` + (sim.round.memory ? ' · 🧠 de memoria' : '') + (p ? ` · ${p.score} puntos` : '');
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
  id: 'dibuja',
  name: 'Dibuja la forma',
  icon: '✏️',
  kind: 'Precisión',
  desc: 'Sale una figura en la pizarra: repásala lo mejor que puedas antes de que se acabe el tiempo. Nota de 0 a 100 por ronda. En las dos últimas la guía desaparece al empezar: ¡de memoria!',
  controls: { move: true, mouse: true, a: 'Pintar', tap: 'Joystick para mover el lápiz, A para pintar', keys: 'Mantén [CLIC] y repasa la figura con el ratón (o WASD/flechas y [A]); [B] = he terminado' },
  duration: Math.ceil(DB_ROUNDS * (SHOW_T + DRAW_T + REVEAL_T)) + 2,
  showTimer: false,
  resultLabel: (e) => (e.score < 0 ? 'Se fue' : `${e.score} ${e.score === 1 ? 'punto' : 'puntos'}`),
  createSim,
  loadView: () => import('./dibuja.view.js'),
};

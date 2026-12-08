// SOMBRAS — en la pantalla iluminada aparece la sombra de una figura. Abajo giran cuatro figuras
// muy parecidas: ¿cuál de ellas proyecta esa sombra? Cada ronda se parecen más y la sombra se ve
// desde otro ángulo. Acertar antes que nadie da más puntos; si fallas, te quedas sin ronda.
import { makeRng, mixSeed } from '../rng.js';
import { createQuizSim } from './quiz.js';

export const SO_ROUNDS = 5;
export const PH = { PREP: 0, ASK: 1, REVEAL: 2 };
export const PREP = 1, ASK = 12, REVEAL = 2.6;
// Rasgos de una figura y cuántas variantes tiene cada uno
export const FEAT = { base: 3, top: 4, L: 4, R: 4, h: 2 };
const KEYS = Object.keys(FEAT);
const key = (f) => KEYS.map((k) => f[k]).join('');

/** Rondas: figura buena, 4 opciones, respuesta y ángulo de la sombra. */
export function sombrasPlan(seed) {
  const rng = makeRng(mixSeed(seed, 'sombras'));
  const rounds = [];
  for (let ri = 0; ri < SO_ROUNDS; ri++) {
    const t = {};
    for (const k of KEYS) t[k] = rng.int(0, FEAT[k] - 1);
    if (t.L === 0 && t.R === 0) t.L = rng.int(1, 3); // siempre al menos un brazo
    const diffs = ri < 2 ? 2 : 1;
    const opts = [t];
    const seen = new Set([key(t)]);
    let guard = 0;
    while (opts.length < 4 && guard++ < 500) {
      const v = { ...t };
      for (const k of rng.shuffle(KEYS).slice(0, diffs)) v[k] = (v[k] + rng.int(1, FEAT[k] - 1)) % FEAT[k];
      if (v.L === 0 && v.R === 0) continue;
      if (seen.has(key(v))) continue;
      seen.add(key(v));
      opts.push(v);
    }
    const shuffled = rng.shuffle(opts);
    rounds.push({
      fig: t, opts: shuffled, ans: shuffled.indexOf(t), n: shuffled.length,
      rot: ri === 0 ? 0 : r2(rng.range(0.25, 0.25 + ri * 0.12) * (rng.chance(0.5) ? 1 : -1)),
      phases: [PREP, ASK, REVEAL],
    });
  }
  return rounds;
}
const r2 = (v) => Math.round(v * 100) / 100;

export function createSim(seed, pids) {
  return createQuizSim(pids, sombrasPlan(seed), {
    askPh: PH.ASK,
    bot: (ri) => ({ acc: 0.82 - ri * 0.08, t0: 2 + ri * 0.4, t1: 7 + ri * 0.5 }),
  });
}

export default {
  id: 'sombras',
  name: 'Sombras',
  icon: '👤',
  kind: 'Observación',
  desc: 'En la pantalla aparece la sombra de una figura. ¿Cuál de las cuatro que giran abajo la proyecta? Fíjate en la cabeza, los brazos y la base. Acertar el primero da más puntos; si fallas, te quedas sin ronda.',
  controls: { move: false, a: 'Elegir', tap: 'Toca la figura', keys: '←/→ para elegir, ESPACIO para confirmar (o haz clic)' },
  duration: Math.ceil(SO_ROUNDS * (PREP + ASK + REVEAL)) + 1,
  showTimer: false,
  resultLabel: (e) => `${e.score} ${e.score === 1 ? 'punto' : 'puntos'}`,
  createSim,
  loadView: () => import('./sombras.view.js'),
};

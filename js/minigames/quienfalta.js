// ¿QUIÉN FALTA? — en el escenario hay una fila de animalitos con sombreros. Memorízalos: se apagan
// las luces y, al volver, o falta uno (elige cuál entre cuatro parecidos) o uno ha cambiado
// de sombrero o de color (señálalo en la fila). Cada ronda hay más animales.
import { makeRng, mixSeed } from '../rng.js';
import { createQuizSim } from './quiz.js';

export const QF_COUNTS = [5, 6, 7, 8, 9];
export const QF_ANIMALS = ['gato', 'perro', 'conejo', 'oso', 'rana', 'cerdo', 'zorro', 'pinguino'];
export const QF_COLORS = ['#ff5a5f', '#ffb400', '#3ec300', '#00a6ed', '#9b5de5', '#f15bb5', '#ff8c42', '#2ec4b6', '#8d6e63', '#e0e0e0'];
export const HATS = 5; // 0 sin sombrero, 1 gorro de fiesta, 2 chistera, 3 lazo, 4 corona
export const TYPE = { FALTA: 0, CAMBIO: 1 };
export const PH = { SHOW: 0, DARK: 1, ASK: 2, REVEAL: 3 };
export const DARK = 1.4, ASK = 10, REVEAL = 2.6;
export const showTime = (k) => 3 + k * 0.4;

const key = (f) => `${f.an}|${f.col}|${f.hat}`;

/** Plan de rondas: figuras, tipo, objetivo, figuras tras el apagón y opciones. */
export function quienfaltaPlan(seed) {
  const rng = makeRng(mixSeed(seed, 'quienfalta'));
  let type = rng.chance(0.5) ? TYPE.FALTA : TYPE.CAMBIO;
  return QF_COUNTS.map((k, ri) => {
    // Figuras distintas entre sí (a partir de la 3.ª ronda, se repiten animales para liar)
    const used = new Set();
    const figs = [];
    const pool = rng.shuffle([...QF_ANIMALS.keys()]);
    while (figs.length < k) {
      const an = ri < 2 ? pool[figs.length % pool.length] : rng.int(0, QF_ANIMALS.length - 1);
      const f = { an, col: rng.int(0, QF_COLORS.length - 1), hat: rng.int(0, HATS - 1) };
      if (used.has(key(f))) continue;
      used.add(key(f));
      figs.push(f);
    }
    const target = rng.int(0, k - 1);
    const t = figs[target];
    const r = { k, type, figs, target, phases: [showTime(k), DARK, ASK, REVEAL] };
    if (type === TYPE.FALTA) {
      // El resto se recoloca y hay que elegir el que falta entre 4 parecidos que no estaban
      r.after = rng.shuffle(figs.filter((_, i) => i !== target));
      const opts = [t];
      let guard = 0;
      while (opts.length < 4 && guard++ < 500) {
        const v = { ...t };
        const what = rng.int(0, 2);
        if (what === 0) v.col = rng.int(0, QF_COLORS.length - 1);
        else if (what === 1) v.hat = rng.int(0, HATS - 1);
        else v.an = rng.int(0, QF_ANIMALS.length - 1);
        if (used.has(key(v)) || opts.some((o) => key(o) === key(v))) continue;
        opts.push(v);
      }
      r.opts = rng.shuffle(opts);
      r.ans = r.opts.findIndex((o) => key(o) === key(t));
      r.n = r.opts.length;
    } else {
      // Uno cambia de sombrero o de color; la fila no se mueve
      const v = { ...t };
      do {
        if (rng.chance(0.5)) v.hat = (t.hat + rng.int(1, HATS - 1)) % HATS;
        else v.col = (t.col + rng.int(1, QF_COLORS.length - 1)) % QF_COLORS.length;
      } while (used.has(key(v)));
      r.after = figs.map((f, i) => (i === target ? v : f));
      r.changed = v;
      r.ans = target;
      r.n = k;
    }
    type = type === TYPE.FALTA ? TYPE.CAMBIO : TYPE.FALTA;
    return r;
  });
}

const MAX_PLAN = QF_COUNTS.reduce((a, k) => a + showTime(k) + DARK + ASK + REVEAL, 0);

export function createSim(seed, pids) {
  const plan = quienfaltaPlan(seed);
  return createQuizSim(pids, plan, {
    askPh: PH.ASK,
    bot: (ri) => ({ acc: 0.85 - ri * 0.08, t0: 1.4 + ri * 0.3, t1: 5 + ri * 0.5 }),
  });
}

export default {
  id: 'quienfalta',
  name: '¿Quién falta?',
  icon: '🎩',
  kind: 'Memoria',
  desc: 'Memoriza la fila de animales del escenario. Se apagan las luces y… o falta uno (elige cuál entre cuatro parecidos), o uno ha cambiado de sombrero o de color (señálalo). Acertar el primero da más puntos; si fallas, te quedas sin ronda.',
  controls: { move: false, a: 'Elegir', tap: 'Toca tu respuesta', keys: '←/→ para elegir, ESPACIO para confirmar (o haz clic)' },
  duration: Math.ceil(MAX_PLAN) + 1,
  showTimer: false,
  resultLabel: (e) => `${e.score} ${e.score === 1 ? 'punto' : 'puntos'}`,
  createSim,
  loadView: () => import('./quienfalta.view.js'),
};

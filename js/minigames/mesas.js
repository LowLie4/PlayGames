// Utilidades para los minijuegos de mesa por parejas (ping pong y hockey): emparejamientos de liga,
// cuadro de eliminatoria y posición de cada mesa en el mundo. Lógica pura.
import { makeRng, mixSeed } from '../rng.js';

export const CPU = -1; // rival de la máquina cuando sois impares
export const TABLE_GAP = 7; // separación entre mesas

/** Centro x de la mesa i de `count`. */
export const tableX = (i, count) => (i - (count - 1) / 2) * TABLE_GAP;

/**
 * Liga: emparejamientos de la ronda r con el método del círculo (todos contra todos rotando).
 * Si sois impares, a uno le toca la máquina (CPU). Devuelve [[a, b], ...] con a en el lado cercano.
 */
export function leaguePairs(seed, pids, r) {
  const rng = makeRng(mixSeed(seed, 'liga'));
  const list = rng.shuffle(pids.slice());
  if (list.length % 2) list.push(CPU);
  const m = list.length;
  const rest = list.slice(1);
  const k = r % (m - 1 || 1);
  const rot = [list[0], ...rest.slice(rest.length - k), ...rest.slice(0, rest.length - k)];
  const out = [];
  for (let i = 0; i < m / 2; i++) {
    let a = rot[i], b = rot[m - 1 - i];
    if (a === CPU || (b !== CPU && (r + i) % 2)) [a, b] = [b, a]; // alterna lados; la CPU siempre lejos
    out.push([a, b]);
  }
  return out;
}

/** Orden inicial del cuadro de eliminatoria (sorteado con la semilla). */
export function bracketOrder(seed, pids) {
  return makeRng(mixSeed(seed, 'cuadro')).shuffle(pids.slice());
}

/**
 * Partidos de una ronda del cuadro: parejas consecutivas; si son impares, el último pasa solo.
 * Devuelve {pairs: [[a, b]], bye: pid|null}.
 */
export function bracketRound(alive) {
  const pairs = [];
  for (let i = 0; i + 1 < alive.length; i += 2) pairs.push([alive[i], alive[i + 1]]);
  return { pairs, bye: alive.length % 2 ? alive[alive.length - 1] : null };
}

/** Número de rondas de un cuadro con n jugadores. */
export const bracketRounds = (n) => Math.max(1, Math.ceil(Math.log2(Math.max(2, n))));

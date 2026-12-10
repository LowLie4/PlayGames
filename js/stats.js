// Estadísticas locales (localStorage). Diseñadas para poder sincronizarse con una cuenta más adelante.
import { KEYS, load, save } from './storage.js';

const EMPTY = { partidas: 0, victorias: 0, podios: 0, minijuegos: {}, premios: {} };

export function getStats() {
  const s = load(KEYS.STATS, EMPTY);
  s.minijuegos ||= {};
  s.premios ||= {};
  return s;
}

/** Resultado propio en un minijuego. */
export function recordGame(id, rank, players) {
  if (players < 2) return; // la práctica en solitario no cuenta
  const s = getStats();
  const m = (s.minijuegos[id] ||= { jugados: 0, ganados: 0, sumaPos: 0 });
  m.jugados++;
  if (rank === 1) m.ganados++;
  m.sumaPos += rank;
  save(KEYS.STATS, s);
}

/** Resultado propio en una partida completa. */
export function recordMatch(rank, players) {
  if (players < 2) return;
  const s = getStats();
  s.partidas++;
  if (rank === 1) s.victorias++;
  if (rank <= 3) s.podios++;
  save(KEYS.STATS, s);
}

/** Premios graciosos que te han dado en el podio final. */
export function recordAwards(ids, players) {
  if (players < 2 || !ids.length) return;
  const s = getStats();
  for (const id of ids) s.premios[id] = (s.premios[id] || 0) + 1;
  save(KEYS.STATS, s);
}

// Registro de minijuegos. ¡SOLO CRECE AL FINAL! (el índice puede usarse en red y estadísticas)
import trileros from './trileros.js';
import equilibrio from './equilibrio.js';

export const MINIGAMES = [
  trileros, // 0
  equilibrio, // 1
];

/** Minijuego usado para desempatar al final de la partida. */
export const TIEBREAK_GAME = 'trileros';

export const byId = (id) => MINIGAMES.find((m) => m.id === id);
export const poolIds = () => MINIGAMES.filter((m) => !m.hidden).map((m) => m.id);

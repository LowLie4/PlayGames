// Registro de minijuegos. ¡SOLO CRECE AL FINAL! (el índice puede usarse en red y estadísticas)
import trileros from './trileros.js';
import equilibrio from './equilibrio.js';
import parkour from './parkour.js';
import reflejos from './reflejos.js';
import baldosas from './baldosas.js';
import monedas from './monedas.js';

export const MINIGAMES = [
  trileros, // 0
  equilibrio, // 1
  parkour, // 2
  reflejos, // 3
  baldosas, // 4
  monedas, // 5
];

/** Minijuego usado para desempatar al final de la partida. */
export const TIEBREAK_GAME = 'reflejos';

export const byId = (id) => MINIGAMES.find((m) => m.id === id);
export const poolIds = () => MINIGAMES.filter((m) => !m.hidden).map((m) => m.id);

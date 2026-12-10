// Qué minijuegos entran en una partida y cómo se elige cada uno (lógica pura).
// El anfitrión lo decide en la sala; viaja en el estado del vestíbulo (lobby.pool, lobby.preset, lobby.elegir).
import { MINIGAMES } from './minigames/index.js';

/** Cómo se decide el siguiente minijuego. */
export const CHOOSE = { RULETA: 'ruleta', VOTO: 'voto' };

/** Listas rápidas. ¡No renombrar los id! Se guardan en las preferencias del anfitrión. */
export const PRESETS = [
  { id: 'todos', name: 'Todos', icon: '🎲', test: () => true },
  { id: 'botones', name: 'Solo botones', icon: '🔘', hint: 'Sin joystick: ideal en el móvil', test: (m) => !m.controls?.move },
  { id: 'joystick', name: 'Con joystick', icon: '🕹️', hint: 'Juegos de moverse por el escenario', test: (m) => !!m.controls?.move },
  { id: 'cabeza', name: 'De cabeza', icon: '🧠', hint: 'Memoria, observación y estrategia', test: (m) => ['Memoria', 'Observación', 'Estrategia'].includes(m.kind) },
  { id: 'punteria', name: 'Puntería y reflejos', icon: '🎯', hint: 'Reflejos, precisión, ritmo y nervios', test: (m) => ['Reflejos', 'Precisión', 'Ritmo', 'Puntería', 'Nervios'].includes(m.kind) },
  { id: 'cortos', name: 'Cortos', icon: '⚡', hint: 'Los que duran un minuto o menos', test: (m) => m.duration <= 60 },
];

const playable = (list = MINIGAMES) => list.filter((m) => !m.hidden);
export const allIds = (list = MINIGAMES) => playable(list).map((m) => m.id);

/** Ids de una lista rápida. */
export function presetPool(id, list = MINIGAMES) {
  const p = PRESETS.find((x) => x.id === id) || PRESETS[0];
  return playable(list).filter(p.test).map((m) => m.id);
}

/** Ids válidos (existen, no ocultos, sin repetir) en el orden del registro; si no queda ninguno, todos. */
export function cleanPool(ids, list = MINIGAMES) {
  const want = new Set(Array.isArray(ids) ? ids : []);
  const out = allIds(list).filter((id) => want.has(id));
  return out.length ? out : allIds(list);
}

/** La lista rápida que coincide exactamente con esta selección, o null si es personalizada. */
export function matchPreset(ids, list = MINIGAMES) {
  const key = cleanPool(ids, list).join(',');
  return PRESETS.find((p) => presetPool(p.id, list).join(',') === key)?.id ?? null;
}

/** Activa o quita un minijuego (siempre queda al menos uno). */
export function togglePool(ids, id, list = MINIGAMES) {
  const cur = cleanPool(ids, list);
  if (cur.includes(id)) return cur.length > 1 ? cur.filter((x) => x !== id) : cur;
  return cleanPool([...cur, id], list);
}

/**
 * Preferencias guardadas → selección. Si se eligió una lista rápida, se recalcula (así entran los
 * minijuegos nuevos); si era personalizada, se respeta tal cual.
 */
export function fromSaved(saved, list = MINIGAMES) {
  const elegir = saved?.elegir === CHOOSE.VOTO ? CHOOSE.VOTO : CHOOSE.RULETA;
  if (saved?.preset && PRESETS.some((p) => p.id === saved.preset)) return { pool: presetPool(saved.preset, list), preset: saved.preset, elegir };
  const pool = cleanPool(saved?.pool, list);
  return { pool, preset: matchPreset(pool, list), elegir };
}

/** Texto corto para la sala: «31 minijuegos (Todos) · 🎰 Ruleta». */
export function summary({ pool, preset, elegir }, list = MINIGAMES) {
  const n = cleanPool(pool, list).length;
  const p = PRESETS.find((x) => x.id === preset);
  return `🎮 ${n} ${n === 1 ? 'minijuego' : 'minijuegos'}${p ? ` (${p.name})` : ' (a medida)'} · ${elegir === CHOOSE.VOTO ? '🗳️ Votación' : '🎰 Ruleta'}`;
}

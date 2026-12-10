// Accesorios y pieles de los personajes (lógica pura, sin Three.js).
// Cada pieza va en una ranura y se desbloquea jugando: las condiciones salen de las estadísticas locales.
// ¡NUNCA RENOMBRAR los id! Se guardan en el perfil (pg.perfil.look) y viajan por red.
import { byId } from './minigames/index.js';

export const SLOTS = [
  { id: 'sombrero', name: 'Sombrero', icon: '🎩' },
  { id: 'gafas', name: 'Gafas', icon: '👓' },
  { id: 'cuello', name: 'Cuello', icon: '🎀' },
  { id: 'piel', name: 'Piel', icon: '✨' },
];

/**
 * Piezas. `need`: condición de desbloqueo ({k, n} o {k:'gana', g, n}); sin `need` es gratis.
 * k: partidas | victorias | podios | jugados | ganados | distintos | premios | gana (un minijuego concreto)
 */
export const ITEMS = [
  // Sombreros
  { id: 'ninguno', slot: 'sombrero', name: 'Nada', icon: '➖' },
  { id: 'fiesta', slot: 'sombrero', name: 'Gorro de fiesta', icon: '🎉' },
  { id: 'gorra', slot: 'sombrero', name: 'Gorra', icon: '🧢', need: { k: 'partidas', n: 1 } },
  { id: 'lana', slot: 'sombrero', name: 'Gorro de lana', icon: '🧶', need: { k: 'partidas', n: 5 } },
  { id: 'chistera', slot: 'sombrero', name: 'Chistera', icon: '🎩', need: { k: 'victorias', n: 1 } },
  { id: 'helice', slot: 'sombrero', name: 'Gorro con hélice', icon: '🚁', need: { k: 'distintos', n: 15 } },
  { id: 'vaquero', slot: 'sombrero', name: 'Sombrero vaquero', icon: '🤠', need: { k: 'gana', g: 'carretillas', n: 2 } },
  { id: 'casco', slot: 'sombrero', name: 'Casco de obra', icon: '👷', need: { k: 'gana', g: 'torre', n: 2 } },
  { id: 'corona', slot: 'sombrero', name: 'Corona', icon: '👑', need: { k: 'victorias', n: 10 } },
  // Gafas
  { id: 'ninguna', slot: 'gafas', name: 'Nada', icon: '➖' },
  { id: 'redondas', slot: 'gafas', name: 'Gafas redondas', icon: '👓' },
  { id: 'sol', slot: 'gafas', name: 'Gafas de sol', icon: '😎', need: { k: 'ganados', n: 5 } },
  { id: 'corazon', slot: 'gafas', name: 'Gafas de corazón', icon: '😍', need: { k: 'gana', g: 'parejas', n: 2 } },
  { id: 'buceo', slot: 'gafas', name: 'Gafas de buceo', icon: '🤿', need: { k: 'gana', g: 'pesca', n: 2 } },
  { id: 'monoculo', slot: 'gafas', name: 'Monóculo', icon: '🧐', need: { k: 'gana', g: 'subasta', n: 2 } },
  { id: 'antifaz', slot: 'gafas', name: 'Antifaz', icon: '🦹', need: { k: 'gana', g: 'linterna', n: 2 } },
  { id: 'estrella', slot: 'gafas', name: 'Gafas de estrella', icon: '🤩', need: { k: 'premios', n: 5 } },
  // Cuello
  { id: 'ninguno', slot: 'cuello', name: 'Nada', icon: '➖' },
  { id: 'pajarita', slot: 'cuello', name: 'Pajarita', icon: '🎀' },
  { id: 'bufanda', slot: 'cuello', name: 'Bufanda', icon: '🧣', need: { k: 'partidas', n: 3 } },
  { id: 'collar', slot: 'cuello', name: 'Collar de flores', icon: '🌺', need: { k: 'premios', n: 1 } },
  { id: 'medalla', slot: 'cuello', name: 'Medalla', icon: '🏅', need: { k: 'podios', n: 3 } },
  { id: 'capa', slot: 'cuello', name: 'Capa de héroe', icon: '🦸', need: { k: 'victorias', n: 3 } },
  // Pieles
  { id: 'lisa', slot: 'piel', name: 'Lisa', icon: '⚪' },
  { id: 'manchas', slot: 'piel', name: 'Manchas', icon: '🐄', need: { k: 'jugados', n: 20 } },
  { id: 'rayas', slot: 'piel', name: 'Rayas', icon: '🐯', need: { k: 'ganados', n: 10 } },
  { id: 'lunares', slot: 'piel', name: 'Lunares', icon: '🍄', need: { k: 'podios', n: 5 } },
  { id: 'brillo', slot: 'piel', name: 'Brillante', icon: '💎', need: { k: 'ganados', n: 25 } },
  { id: 'dorado', slot: 'piel', name: 'Detalles de oro', icon: '🌟', need: { k: 'premios', n: 15 } },
];

export const DEFAULT_LOOK = { sombrero: 'ninguno', gafas: 'ninguna', cuello: 'ninguno', piel: 'lisa' };

export const itemsOf = (slot) => ITEMS.filter((i) => i.slot === slot);
export const findItem = (slot, id) => ITEMS.find((i) => i.slot === slot && i.id === id);
/** Clave única de una pieza (los id solo son únicos dentro de su ranura). */
export const itemKey = (it) => `${it.slot}:${it.id}`;

/** Look válido: cada ranura con una pieza que existe (no comprueba desbloqueos). */
export function sanitizeLook(look) {
  const out = { ...DEFAULT_LOOK };
  if (look && typeof look === 'object') for (const s of SLOTS) if (findItem(s.id, look[s.id])) out[s.id] = look[s.id];
  return out;
}

/** Valor actual de un contador de desbloqueo a partir de las estadísticas. */
export function statValue(stats, need) {
  const mj = stats?.minijuegos || {};
  const all = Object.values(mj);
  switch (need.k) {
    case 'partidas': return stats?.partidas || 0;
    case 'victorias': return stats?.victorias || 0;
    case 'podios': return stats?.podios || 0;
    case 'jugados': return all.reduce((a, m) => a + (m.jugados || 0), 0);
    case 'ganados': return all.reduce((a, m) => a + (m.ganados || 0), 0);
    case 'distintos': return all.filter((m) => m.jugados > 0).length;
    case 'premios': return Object.values(stats?.premios || {}).reduce((a, n) => a + n, 0);
    case 'gana': return mj[need.g]?.ganados || 0;
    default: return 0;
  }
}

/** {cur, need, ok} de una pieza. */
export function progress(item, stats) {
  if (!item.need) return { cur: 1, need: 1, ok: true };
  const cur = statValue(stats, item.need);
  return { cur: Math.min(cur, item.need.n), need: item.need.n, ok: cur >= item.need.n };
}

export const isUnlocked = (item, stats) => progress(item, stats).ok;

/** Claves (slot:id) de todas las piezas desbloqueadas. */
export function unlockedKeys(stats) {
  return ITEMS.filter((i) => isUnlocked(i, stats)).map(itemKey);
}

/** Texto de la condición, p. ej. «Gana 2 veces Torre de cajas». */
export function needText(item) {
  const nd = item.need;
  if (!nd) return 'Disponible desde el principio';
  const n = nd.n, pl = (s, p) => (n === 1 ? s : p);
  switch (nd.k) {
    case 'partidas': return `Juega ${n} ${pl('partida', 'partidas')}`;
    case 'victorias': return `Gana ${n} ${pl('partida', 'partidas')}`;
    case 'podios': return `Sube al podio ${n} ${pl('vez', 'veces')}`;
    case 'jugados': return `Juega ${n} minijuegos`;
    case 'ganados': return `Gana ${n} ${pl('minijuego', 'minijuegos')}`;
    case 'distintos': return `Juega ${n} minijuegos distintos`;
    case 'premios': return `Consigue ${n} ${pl('premio', 'premios')} en el podio final`;
    case 'gana': return `Gana ${n} ${pl('vez', 'veces')} ${byId(nd.g)?.name ?? nd.g}`;
    default: return '';
  }
}

/** Quita del look lo que no esté desbloqueado (p. ej. si se borraron las estadísticas). */
export function allowedLook(look, stats) {
  const out = sanitizeLook(look);
  for (const s of SLOTS) if (!isUnlocked(findItem(s.id, out[s.id]), stats)) out[s.id] = DEFAULT_LOOK[s.id];
  return out;
}

/** Look al azar entre lo que hay (para los bots), con la semilla que se dé. */
export function randomLook(rng) {
  const out = {};
  for (const s of SLOTS) {
    const list = itemsOf(s.id);
    out[s.id] = rng.next() < 0.35 ? DEFAULT_LOOK[s.id] : list[Math.floor(rng.next() * list.length)].id;
  }
  return out;
}

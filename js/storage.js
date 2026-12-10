// Acceso a localStorage. ¡NUNCA RENOMBRAR CLAVES una vez publicadas!
// El prefijo es neutro (no depende del nombre del juego) para poder renombrarlo sin perder datos.
export const KEYS = {
  PERFIL: 'pg.perfil', // {name, color, animal, look}
  AJUSTES: 'pg.ajustes', // {calidad, musica, efectos, vibracion, analitica}
  CLAVE: 'pg.clave', // identificador persistente del jugador (para reconectar)
  ANON: 'pg.anon', // id anónimo de analítica
  STATS: 'pg.stats', // estadísticas locales
  ULTIMA_SALA: 'pg.ultimaSala', // {code, t} para volver tras una caída
  DESBLOQUEOS: 'pg.desbloqueos', // piezas de vestuario ya anunciadas ['slot:id'] (para avisar solo una vez)
  SELECCION: 'pg.seleccion', // preferencias del anfitrión: {pool: [ids], elegir: 'ruleta'|'voto'}
};

export function load(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw == null) return fallback;
    const v = JSON.parse(raw);
    return fallback && typeof fallback === 'object' && !Array.isArray(fallback) ? { ...fallback, ...v } : v;
  } catch {
    return fallback;
  }
}

export function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* modo privado o cuota llena: seguimos sin guardar */
  }
}

export function randomId(n = 16) {
  const abc = 'abcdefghijkmnopqrstuvwxyz23456789';
  let s = '';
  const buf = crypto.getRandomValues(new Uint8Array(n));
  for (const b of buf) s += abc[b % abc.length];
  return s;
}

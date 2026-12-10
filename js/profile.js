// Perfil del jugador (nombre, color, animal, look = accesorios) e identidad persistente.
// Hoy vive en localStorage. Para añadir cuentas (p. ej. Supabase) más adelante basta con
// implementar otro proveedor con la misma interfaz y elegirlo en `getProvider()`:
//   { load(): Promise<perfil>, save(perfil): Promise<void>, playerKey(): string }
import { KEYS, load, save, randomId } from './storage.js';
import { sanitizeLook } from './cosmetics.js';

export const ANIMALS = [
  { id: 'gato', name: 'Gato' },
  { id: 'perro', name: 'Perro' },
  { id: 'conejo', name: 'Conejo' },
  { id: 'oso', name: 'Oso' },
  { id: 'rana', name: 'Rana' },
  { id: 'cerdo', name: 'Cerdito' },
  { id: 'zorro', name: 'Zorro' },
  { id: 'pinguino', name: 'Pingüino' },
];

export const COLORS = ['#ff5a5f', '#ffb400', '#3ec300', '#00a6ed', '#9b5de5', '#f15bb5', '#ff8c42', '#2ec4b6'];

const NOMBRES = ['Bolita', 'Chispa', 'Pompón', 'Ñaco', 'Gominola', 'Trufa', 'Pistacho', 'Canela', 'Rulo', 'Mostaza', 'Galleta', 'Pimiento'];

function defaultProfile() {
  const i = Math.floor(Math.random() * NOMBRES.length);
  return {
    name: NOMBRES[i],
    color: COLORS[Math.floor(Math.random() * COLORS.length)],
    animal: ANIMALS[Math.floor(Math.random() * ANIMALS.length)].id,
    look: sanitizeLook(null),
  };
}

const localProvider = {
  async load() {
    const p = load(KEYS.PERFIL, null);
    if (p && p.name) return sanitize(p);
    const d = defaultProfile();
    save(KEYS.PERFIL, d);
    return d;
  },
  async save(p) { save(KEYS.PERFIL, sanitize(p)); },
  playerKey() {
    let k = load(KEYS.CLAVE, null);
    if (!k) { k = randomId(16); save(KEYS.CLAVE, k); }
    return k;
  },
};

export function sanitize(p) {
  const name = String(p.name || '').replace(/[<>]/g, '').trim().slice(0, 14) || 'Jugador';
  const color = COLORS.includes(p.color) ? p.color : COLORS[0];
  const animal = ANIMALS.some((a) => a.id === p.animal) ? p.animal : ANIMALS[0].id;
  return { name, color, animal, look: sanitizeLook(p.look) };
}

export function getProvider() {
  return localProvider;
}

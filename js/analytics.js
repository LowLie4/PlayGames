// Analítica opcional con PostHog (API HTTP directa: sin librería, sin autocapture ni grabación).
// Desactivable en Ajustes. Sin clave configurada no se envía nada.
import { KEYS, load, save, randomId } from './storage.js';
import { VERSION } from './version.js';

export const POSTHOG_KEY = ''; // ← pega aquí la clave pública del proyecto (phc_...)
export const POSTHOG_HOST = 'https://eu.i.posthog.com';

let enabled = true;

export function setAnalyticsEnabled(v) { enabled = !!v; }

function anonId() {
  let id = load(KEYS.ANON, null);
  if (!id) { id = 'anon_' + randomId(20); save(KEYS.ANON, id); }
  return id;
}

/** Eventos: partida_inicio, minijuego_fin, partida_fin, sala_creada, sala_unida... */
export function track(event, props = {}) {
  if (!enabled || !POSTHOG_KEY || typeof fetch !== 'function') return;
  try {
    fetch(POSTHOG_HOST + '/capture/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        api_key: POSTHOG_KEY,
        event,
        distinct_id: anonId(),
        properties: { ...props, version: VERSION, $process_person_profile: false },
      }),
    }).catch(() => {});
  } catch { /* nunca romper el juego por la analítica */ }
}

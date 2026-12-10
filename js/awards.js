// Premios graciosos del podio final. Se calculan igual en todos los equipos a partir del historial
// de la partida (no hace falta enviarlos por la red). Los ids se guardan en las estadísticas: no renombrar.
import { byId } from './minigames/index.js';
import { standings } from './points.js';

const HEAD = ['Memoria', 'Observación', 'Estrategia'];
const QUICK = ['Reflejos', 'Precisión', 'Ritmo', 'Puntería', 'Nervios'];
const BODY = ['Habilidad', 'Esquivar', 'Caos', 'Caos físico', 'Machacar botones', 'Territorio', 'Exploración'];

/** Catálogo (orden = prioridad cuando hay demasiados). */
export const AWARDS = [
  { id: 'imparable', icon: '🚂', name: 'Imparable' },
  { id: 'remontada', icon: '🚀', name: 'La gran remontada' },
  { id: 'cerebrito', icon: '🧠', name: 'Cerebrito' },
  { id: 'rayo', icon: '⚡', name: 'Rayo veloz' },
  { id: 'atleta', icon: '🤸', name: 'Atleta olímpico' },
  { id: 'montana', icon: '🎢', name: 'Montaña rusa' },
  { id: 'casi', icon: '😩', name: 'Casi, casi' },
  { id: 'fijo', icon: '📌', name: 'Fijo en el podio' },
  { id: 'peliculero', icon: '🎬', name: 'Final de película' },
  { id: 'pinchazo', icon: '🎈', name: 'Salida en falso' },
  { id: 'regular', icon: '📏', name: 'Regularidad suiza' },
  { id: 'farolillo', icon: '🏮', name: 'Farolillo rojo' },
  { id: 'duelo', icon: '⚔️', name: 'Duelo a muerte' },
];
export const awardById = (id) => AWARDS.find((a) => a.id === id);

const MAX_AWARDS = 5;
const MAX_PER_PLAYER = 2;
const pl = (n, a, b) => `${n} ${n === 1 ? a : b}`;

/** El que más tiene de algo (solo si es único y llega al mínimo). */
function topOf(pids, value, min) {
  let best = null, bestV = -Infinity, tie = false;
  for (const pid of pids) {
    const v = value(pid);
    if (v > bestV) { best = pid; bestV = v; tie = false; } else if (v === bestV) tie = true;
  }
  return best != null && !tie && bestV >= min ? { pid: best, v: bestV } : null;
}

/**
 * Premios de una partida terminada: [{id, icon, name, pid, why}].
 * `kindOf(gameId)` permite probarlo sin el registro de minijuegos.
 */
export function computeAwards(match, kindOf = (id) => byId(id)?.kind) {
  if (!match) return [];
  const games = match.history.filter((h) => !h.tiebreak);
  const pids = Object.keys(match.totals || {}).map(Number);
  if (pids.length < 2 || games.length < 2) return [];
  const rankIn = (h, pid) => h.results.find((e) => e.pid === pid)?.rank;
  const sizeOf = (h) => h.results.length;
  const ranks = (pid) => games.map((h) => rankIn(h, pid)).filter((r) => r != null);
  const count = (pid, pred) => games.filter((h) => { const r = rankIn(h, pid); return r != null && pred(r, h); }).length;
  const winsIn = (pid, kinds) => count(pid, (r, h) => r === 1 && kinds.includes(kindOf(h.game)));
  const final = standings(match.totals);
  const champ = match.winner ?? final[0]?.pid;
  const out = [];
  const add = (id, pid, why) => { if (pid != null) out.push({ ...awardById(id), pid, why }); };

  const wins = topOf(pids, (p) => count(p, (r) => r === 1), 2);
  if (wins) add('imparable', wins.pid, `${pl(wins.v, 'minijuego ganado', 'minijuegos ganados')}`);

  // Remontada: puesto a mitad de partida contra puesto final
  if (games.length >= 3) {
    const half = {};
    for (const h of games.slice(0, Math.floor(games.length / 2))) for (const e of h.results) half[e.pid] = (half[e.pid] ?? 0) + (e.points ?? 0);
    const midPos = Object.fromEntries(standings(Object.fromEntries(pids.map((p) => [p, half[p] ?? 0]))).map((e) => [e.pid, e.rank]));
    const endPos = Object.fromEntries(final.map((e) => [e.pid, e.rank]));
    const up = topOf(pids, (p) => (midPos[p] ?? 0) - (endPos[p] ?? 0), 2);
    if (up) add('remontada', up.pid, `subió ${up.v} puestos en la segunda mitad`);
  }

  const head = topOf(pids, (p) => winsIn(p, HEAD), 1);
  if (head) add('cerebrito', head.pid, `${pl(head.v, 'victoria', 'victorias')} de memoria y coco`);
  const quick = topOf(pids, (p) => winsIn(p, QUICK), 1);
  if (quick) add('rayo', quick.pid, `${pl(quick.v, 'victoria', 'victorias')} de reflejos y puntería`);
  const body = topOf(pids, (p) => winsIn(p, BODY), 2);
  if (body) add('atleta', body.pid, `${pl(body.v, 'victoria', 'victorias')} de habilidad`);

  // Montaña rusa: ha quedado primero y último (en partidas de 3 o más)
  const coaster = topOf(pids, (p) => (count(p, (r) => r === 1) && count(p, (r, h) => sizeOf(h) >= 3 && r === sizeOf(h)) ? count(p, (r) => r === 1) + count(p, (r, h) => r === sizeOf(h)) : 0), 2);
  if (coaster) add('montana', coaster.pid, 'de primero a último (y vuelta)');

  const seconds = topOf(pids, (p) => count(p, (r) => r === 2), 2);
  if (seconds) add('casi', seconds.pid, `${pl(seconds.v, 'segundo puesto', 'segundos puestos')}`);

  if (pids.length >= 4 && games.length >= 3) {
    const pod = topOf(pids.filter((p) => p !== champ), (p) => (ranks(p).every((r) => r <= 3) ? ranks(p).length : 0), 3);
    if (pod) add('fijo', pod.pid, 'siempre entre los tres primeros');
  }

  const lastG = games.at(-1), firstG = games[0];
  const lastWin = lastG.results.filter((e) => e.rank === 1);
  if (lastWin.length === 1) add('peliculero', lastWin[0].pid, `ganó el último: ${byIdName(lastG.game)}`);
  const firstWin = firstG.results.filter((e) => e.rank === 1);
  if (firstWin.length === 1 && firstWin[0].pid !== champ && pids.length >= 3) add('pinchazo', firstWin[0].pid, 'ganó el primero… y luego se desinfló');

  if (games.length >= 3) {
    // Regularidad: menor variación de puesto (sin contar al campeón)
    const spread = (p) => { const r = ranks(p); if (r.length < 3) return -Infinity; const m = r.reduce((a, b) => a + b, 0) / r.length; return -r.reduce((a, b) => a + (b - m) ** 2, 0); };
    const reg = topOf(pids.filter((p) => p !== champ), spread, -0.7 * games.length);
    if (reg) add('regular', reg.pid, 'siempre por la misma zona');
  }

  if (pids.length >= 3) {
    const lasts = topOf(pids, (p) => count(p, (r, h) => sizeOf(h) >= 3 && r === sizeOf(h)), 2);
    if (lasts) add('farolillo', lasts.pid, `${pl(lasts.v, 'último puesto', 'últimos puestos')} (¡con estilo!)`);
  }

  const tb = match.history.filter((h) => h.tiebreak).flatMap((h) => h.results.map((e) => e.pid));
  for (const pid of [...new Set(tb)]) add('duelo', pid, 'llegó al desempate');

  // Como mucho 2 por persona y 5 en total, en orden de prioridad
  const per = {};
  const pick = [];
  for (const a of out) {
    if (pick.length >= MAX_AWARDS) break;
    if ((per[a.pid] ?? 0) >= MAX_PER_PLAYER || pick.some((b) => b.id === a.id)) continue;
    per[a.pid] = (per[a.pid] ?? 0) + 1;
    pick.push(a);
  }
  return pick;
}

function byIdName(id) {
  const d = byId(id);
  return d ? `${d.icon} ${d.name}` : id;
}

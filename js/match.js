// Estado de una partida: serie de minijuegos, puntos acumulados y desempate.
// Lógica pura y serializable: el anfitrión la hace avanzar y la reparte por red.
import { makeRng, mixSeed } from './rng.js';
import { rankEntries, withPoints, leadersTied, standings } from './points.js';

export const PHASE = {
  LOBBY: 'lobby',
  INTRO: 'intro', // ruleta + cartel del minijuego
  VOTE: 'vote', // votación del siguiente minijuego (si la sala lo eligió)
  COUNTDOWN: 'countdown', // 3-2-1
  PLAY: 'play',
  RESULTS: 'results', // clasificación del minijuego
  SCORES: 'scores', // marcador general con subida de puntos
  FINAL: 'final', // podio
};

/** Duración (s) de cada fase que no es de juego. */
export const PHASE_TIME = { intro: 30, countdown: 3, results: 4, scores: 5.5, final: 16, vote: 12 };
/** Lo que se ve el minijuego ganador antes de pasar a su presentación. */
export const VOTE_SHOW = 1.6;
export const VOTE_OPTIONS = 3;

export const ROUND_OPTIONS = [3, 5, 8, 10];
export const DEFAULT_ROUNDS = 5;
export const MAX_TIEBREAKS = 3;

/**
 * Orden de minijuegos a partir de la semilla: baraja el repertorio, y al agotarlo
 * vuelve a barajar evitando repetir el mismo dos veces seguidas.
 */
export function pickOrder(seed, rounds, pool) {
  const rng = makeRng(mixSeed(seed, 'orden'));
  const order = [];
  while (order.length < rounds) {
    let bag = rng.shuffle(pool);
    if (order.length && bag.length > 1 && bag[0] === order[order.length - 1]) {
      bag.push(bag.shift());
    }
    order.push(...bag);
  }
  return order.slice(0, rounds);
}

export function createMatch({ seed, rounds = DEFAULT_ROUNDS, players, pool, tiebreakGame, vote = false }) {
  const totals = {};
  for (const p of players) totals[p] = 0;
  return {
    seed,
    rounds,
    order: pickOrder(seed, rounds, pool),
    pool: pool.slice(),
    vote: !!vote && pool.length > 1, // si true, cada minijuego se vota entre unos candidatos
    tiebreakGame,
    round: 0,
    totals,
    history: [],
    tiebreak: null, // { players:[pid], count }
    winner: null,
    finished: false,
  };
}

/**
 * Candidatos a votar en la ronda actual: hasta 3 distintos de la selección, mejor si aún no se han
 * jugado en esta partida y sin repetir el último. Siempre incluye el que tocaba por sorteo.
 */
export function voteCandidates(match) {
  const rng = makeRng(mixSeed(match.seed, 'voto', match.round));
  const played = new Set(match.history.map((h) => h.game));
  const last = match.history.at(-1)?.game;
  const def = match.order[match.round];
  const rest = rng.shuffle(match.pool.filter((id) => id !== def));
  // Primero los no jugados, luego el resto (sin el último jugado, salvo que no haya más)
  const fresh = rest.filter((id) => !played.has(id)), old = rest.filter((id) => played.has(id) && id !== last);
  const out = [def, ...fresh, ...old, ...rest.filter((id) => id === last)].filter((id, i, a) => a.indexOf(id) === i);
  return rng.shuffle(out.slice(0, Math.min(VOTE_OPTIONS, match.pool.length)));
}

/** Ganador de una votación {slot: índice}. Empate: sorteo con la semilla; sin votos, entre todos. */
export function resolveVote(match, cands, votes) {
  const count = cands.map(() => 0);
  for (const c of Object.values(votes || {})) if (Number.isInteger(c) && c >= 0 && c < cands.length) count[c]++;
  const max = Math.max(...count);
  const tied = cands.filter((_, i) => count[i] === max);
  return makeRng(mixSeed(match.seed, 'voto-empate', match.round)).pick(tied);
}

/** El minijuego votado pasa a ser el de esta ronda. */
export function applyVote(match, id) {
  if (match.pool.includes(id)) match.order[match.round] = id;
}

/** Añade un jugador que entra a mitad de partida (empieza con 0). */
export function addPlayer(match, pid) {
  if (!(pid in match.totals)) match.totals[pid] = 0;
}

export function currentGameId(match) {
  return match.tiebreak ? match.tiebreakGame : match.order[match.round];
}

/** Semilla del minijuego actual: distinta en cada ronda y en cada desempate. */
export function roundSeed(match) {
  return mixSeed(match.seed, 'ronda', match.round, match.tiebreak ? 'tb' + match.tiebreak.count : '');
}

/**
 * Registra el resultado del minijuego actual.
 * @param results entradas {pid, score, tie?} ya calculadas por el minijuego,
 *        o directamente clasificadas con `rank`.
 * @returns clasificación con puntos
 */
export function recordResults(match, ranked) {
  const scored = withPoints(ranked);
  if (match.tiebreak) {
    const firsts = scored.filter((e) => e.rank === 1);
    match.history.push({ game: match.tiebreakGame, tiebreak: true, results: scored });
    if (firsts.length === 1) match.winner = firsts[0].pid;
    else if (match.tiebreak.count + 1 >= MAX_TIEBREAKS) {
      // Último recurso: sorteo con la semilla compartida
      const rng = makeRng(mixSeed(match.seed, 'sorteo'));
      match.winner = rng.pick(firsts.map((e) => e.pid));
    } else {
      match.tiebreak = { players: firsts.map((e) => e.pid), count: match.tiebreak.count + 1 };
    }
    return scored;
  }
  for (const e of scored) match.totals[e.pid] = (match.totals[e.pid] ?? 0) + e.points;
  match.history.push({ game: currentGameId(match), results: scored });
  return scored;
}

/**
 * Avanza tras el marcador. Devuelve 'intro' si hay otro minijuego (normal o de desempate)
 * o 'final' si la partida terminó.
 */
export function advance(match) {
  if (match.tiebreak) {
    if (match.winner != null) {
      match.finished = true;
      return PHASE.FINAL;
    }
    return PHASE.INTRO; // otro desempate
  }
  if (match.round + 1 < match.rounds) {
    match.round++;
    return PHASE.INTRO;
  }
  const tied = leadersTied(match.totals);
  if (tied.length > 1) {
    match.tiebreak = { players: tied, count: 0 };
    return PHASE.INTRO;
  }
  const st = standings(match.totals);
  match.winner = st[0]?.pid ?? null;
  match.finished = true;
  return PHASE.FINAL;
}

/** Clasificación final: por puntos, con el ganador del desempate primero. */
export function finalRanking(match) {
  const st = standings(match.totals);
  if (match.winner == null) return st;
  return st
    .map((e) => ({ ...e, rank: e.pid === match.winner ? 1 : e.rank === 1 ? 2 : e.rank }))
    .sort((a, b) => a.rank - b.rank || b.score - a.score);
}

export { rankEntries };

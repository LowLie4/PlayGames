// Reparto de puntos y clasificaciones. Lógica pura, sin DOM.

/** Puntos por posición: 1.º 10, 2.º 7, 3.º 5, 4.º 3, resto 1. */
export const POINTS_TABLE = [10, 7, 5, 3];
export const POINTS_REST = 1;

export function pointsForRank(rank) {
  return rank >= 1 && rank <= POINTS_TABLE.length ? POINTS_TABLE[rank - 1] : POINTS_REST;
}

/**
 * Ordena entradas {pid, score, ...} y asigna posición con empates
 * (clasificación de competición: 1, 1, 3...).
 * @param {Array<{pid:number, score:number, tie?:number}>} entries
 * @param {{higherBetter?:boolean, tieHigherBetter?:boolean}} opts
 *   `tie` es un criterio secundario opcional para deshacer empates.
 */
export function rankEntries(entries, { higherBetter = true, tieHigherBetter = true } = {}) {
  const sgn = higherBetter ? -1 : 1;
  const tsg = tieHigherBetter ? -1 : 1;
  const sorted = entries.slice().sort((a, b) => {
    if (a.score !== b.score) return sgn * (a.score - b.score);
    const ta = a.tie ?? 0, tb = b.tie ?? 0;
    if (ta !== tb) return tsg * (ta - tb);
    return a.pid - b.pid;
  });
  let rank = 0;
  return sorted.map((e, i) => {
    const prev = sorted[i - 1];
    const same = prev && prev.score === e.score && (prev.tie ?? 0) === (e.tie ?? 0);
    if (!same) rank = i + 1;
    return { ...e, rank };
  });
}

/** Añade los puntos de cada entrada clasificada. */
export function withPoints(ranked) {
  return ranked.map((e) => ({ ...e, points: pointsForRank(e.rank) }));
}

/** Clasificación general a partir de totales {pid: puntos}. */
export function standings(totals) {
  const entries = Object.entries(totals).map(([pid, score]) => ({ pid: Number(pid), score }));
  return rankEntries(entries);
}

/** Jugadores empatados en cabeza (vacío o 1 elemento = no hay empate). */
export function leadersTied(totals) {
  const st = standings(totals);
  const lead = st.filter((e) => e.rank === 1).map((e) => e.pid);
  return lead.length > 1 ? lead : [];
}

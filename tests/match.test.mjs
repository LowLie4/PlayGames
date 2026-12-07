import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, pickOrder, recordResults, advance, finalRanking, PHASE, currentGameId, roundSeed } from '../js/match.js';
import { rankEntries } from '../js/points.js';

const POOL = ['a', 'b', 'c', 'd', 'e', 'f'];

test('orden determinista y sin repeticiones seguidas', () => {
  for (let s = 1; s < 200; s++) {
    const o1 = pickOrder(s, 10, POOL);
    assert.deepEqual(o1, pickOrder(s, 10, POOL));
    assert.equal(o1.length, 10);
    assert.equal(new Set(o1.slice(0, 6)).size, 6);
    for (let i = 1; i < o1.length; i++) assert.notEqual(o1[i], o1[i - 1]);
  }
});

test('partida completa sin empate', () => {
  const m = createMatch({ seed: 7, rounds: 3, players: [0, 1, 2], pool: POOL, tiebreakGame: 'r' });
  const seeds = new Set();
  for (let i = 0; i < 3; i++) {
    seeds.add(roundSeed(m));
    recordResults(m, rankEntries([{ pid: 0, score: 3 }, { pid: 1, score: 2 }, { pid: 2, score: 1 }]));
    const next = advance(m);
    assert.equal(next, i < 2 ? PHASE.INTRO : PHASE.FINAL);
  }
  assert.equal(seeds.size, 3);
  assert.deepEqual(m.totals, { 0: 30, 1: 21, 2: 15 });
  assert.equal(m.winner, 0);
});

test('empate final lleva a desempate solo entre empatados', () => {
  const m = createMatch({ seed: 3, rounds: 2, players: [0, 1, 2], pool: POOL, tiebreakGame: 'r' });
  recordResults(m, rankEntries([{ pid: 0, score: 2 }, { pid: 1, score: 1 }, { pid: 2, score: 0 }]));
  advance(m);
  recordResults(m, rankEntries([{ pid: 1, score: 2 }, { pid: 0, score: 1 }, { pid: 2, score: 0 }]));
  assert.equal(advance(m), PHASE.INTRO);
  assert.deepEqual(m.tiebreak.players, [0, 1]);
  assert.equal(currentGameId(m), 'r');
  // El desempate no suma puntos
  recordResults(m, rankEntries([{ pid: 1, score: 5 }, { pid: 0, score: 1 }]));
  assert.deepEqual(m.totals, { 0: 17, 1: 17, 2: 10 });
  assert.equal(advance(m), PHASE.FINAL);
  assert.equal(m.winner, 1);
  assert.deepEqual(finalRanking(m).map((e) => e.pid), [1, 0, 2]);
});

test('desempate repetido termina en sorteo determinista', () => {
  const run = () => {
    const m = createMatch({ seed: 11, rounds: 1, players: [0, 1], pool: POOL, tiebreakGame: 'r' });
    recordResults(m, rankEntries([{ pid: 0, score: 1 }, { pid: 1, score: 1 }]));
    advance(m);
    let guard = 0;
    while (!m.finished && guard++ < 10) {
      recordResults(m, rankEntries([{ pid: 0, score: 1 }, { pid: 1, score: 1 }]));
      advance(m);
    }
    return m.winner;
  };
  const w = run();
  assert.ok(w === 0 || w === 1);
  assert.equal(run(), w);
});

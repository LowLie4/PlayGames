import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pointsForRank, rankEntries, withPoints, leadersTied } from '../js/points.js';

test('tabla de puntos 10/7/5/3/1', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 8].map(pointsForRank), [10, 7, 5, 3, 1, 1, 1]);
});

test('empates comparten posición y puntos (1,1,3)', () => {
  const r = withPoints(rankEntries([
    { pid: 0, score: 5 }, { pid: 1, score: 9 }, { pid: 2, score: 9 }, { pid: 3, score: 1 },
  ]));
  assert.deepEqual(r.map((e) => [e.pid, e.rank, e.points]), [[1, 1, 10], [2, 1, 10], [0, 3, 5], [3, 4, 3]]);
});

test('menor es mejor y criterio secundario', () => {
  const r = rankEntries([
    { pid: 0, score: 300, tie: 2 }, { pid: 1, score: 200 }, { pid: 2, score: 300, tie: 5 },
  ], { higherBetter: false, tieHigherBetter: true });
  assert.deepEqual(r.map((e) => [e.pid, e.rank]), [[1, 1], [2, 2], [0, 3]]);
});

test('detecta empate en cabeza', () => {
  assert.deepEqual(leadersTied({ 0: 20, 1: 20, 2: 5 }), [0, 1]);
  assert.deepEqual(leadersTied({ 0: 21, 1: 20 }), []);
});

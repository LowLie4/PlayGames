import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRng, hashString } from '../js/rng.js';

test('misma semilla, misma secuencia', () => {
  const a = makeRng(1234), b = makeRng(1234), c = makeRng(1235);
  const sa = Array.from({ length: 20 }, a.next);
  assert.deepEqual(sa, Array.from({ length: 20 }, b.next));
  assert.notDeepEqual(sa, Array.from({ length: 20 }, c.next));
  for (const v of sa) assert.ok(v >= 0 && v < 1);
});

test('semilla de texto estable', () => {
  assert.equal(hashString('PartyGames'), hashString('PartyGames'));
  assert.equal(makeRng('ABCD').int(1, 6), makeRng('ABCD').int(1, 6));
});

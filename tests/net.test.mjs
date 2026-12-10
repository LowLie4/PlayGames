import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NET_EVENTS, makeRoomCode, normalizeCode, isValidCode } from '../js/net.js';
import { makeRng } from '../js/rng.js';

test('NET_EVENTS solo crece al final (prefijo congelado)', () => {
  const FROZEN = ['hola', 'sala', 'input', 'accion', 'snap', 'partida', 'resultado', 'expulsar', 'ping', 'pong', 'reaccion', 'listo', 'chat', 'voto'];
  assert.deepEqual(NET_EVENTS.slice(0, FROZEN.length), FROZEN);
  assert.equal(new Set(NET_EVENTS).size, NET_EVENTS.length);
});

test('códigos de sala válidos y normalizados', () => {
  const rng = makeRng(3);
  for (let i = 0; i < 100; i++) assert.ok(isValidCode(makeRoomCode(rng.next)));
  assert.equal(normalizeCode(' ab-cde '), 'ABCDE');
  assert.ok(!isValidCode('ABCD'));
  assert.ok(!isValidCode('ABCDI')); // la I no se usa (se confunde con la L/1)
});

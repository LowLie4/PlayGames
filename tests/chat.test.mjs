// Chat de texto: limpieza de mensajes y antispam (sin DOM).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanText, makeLimiter, CHAT_MAX } from '../js/chat.js';

test('cleanText deja una sola línea, recorta espacios y largo', () => {
  assert.equal(cleanText('  hola\n\tqué   tal  '), 'hola qué tal');
  assert.equal(cleanText('a\u0000b\u007fc'), 'a b c');
  assert.equal(cleanText('x'.repeat(500)).length, CHAT_MAX);
  assert.equal(cleanText(null), '');
  assert.equal(cleanText(42), '42');
  // El HTML se queda como texto (se pinta con textContent).
  assert.equal(cleanText('<b>hola</b>'), '<b>hola</b>');
});

test('makeLimiter: como mucho N mensajes por ventana y por remitente', () => {
  const ok = makeLimiter(3, 1000);
  assert.equal(ok('a', 0), true);
  assert.equal(ok('a', 100), true);
  assert.equal(ok('a', 200), true);
  assert.equal(ok('a', 300), false);
  assert.equal(ok('b', 300), true, 'otro remitente no se ve afectado');
  assert.equal(ok('a', 1050), true, 'pasada la ventana vuelve a poder');
});

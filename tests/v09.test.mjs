// Tests de la v0.9: accesorios desbloqueables, selección de minijuegos, votación y premios del podio.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SLOTS, ITEMS, DEFAULT_LOOK, itemsOf, findItem, sanitizeLook, statValue, progress, unlockedKeys, needText, allowedLook, randomLook } from '../js/cosmetics.js';
import { CHOOSE, PRESETS, allIds, presetPool, cleanPool, matchPreset, togglePool, fromSaved, summary } from '../js/selection.js';
import { createMatch, recordResults, advance, voteCandidates, resolveVote, applyVote, currentGameId, PHASE, PHASE_TIME } from '../js/match.js';
import { computeAwards, AWARDS } from '../js/awards.js';
import { MINIGAMES, byId } from '../js/minigames/index.js';
import { makeRng } from '../js/rng.js';
import { rankEntries } from '../js/points.js';

// ---------- Accesorios ----------

test('accesorios: ids únicos por ranura, cada ranura con su pieza por defecto gratis', () => {
  for (const s of SLOTS) {
    const list = itemsOf(s.id);
    assert.ok(list.length >= 4, s.id);
    assert.equal(new Set(list.map((i) => i.id)).size, list.length, s.id);
    const def = findItem(s.id, DEFAULT_LOOK[s.id]);
    assert.ok(def && !def.need, `${s.id} sin pieza por defecto libre`);
    assert.ok(list.some((i) => i.need), `${s.id} sin nada que desbloquear`);
  }
  for (const it of ITEMS) {
    assert.ok(it.name && it.icon, it.id);
    if (it.need?.k === 'gana') assert.ok(byId(it.need.g), `minijuego inexistente en ${it.id}`);
    assert.ok(needText(it).length > 5, it.id);
  }
});

test('accesorios: sanitizeLook limpia lo raro y allowedLook quita lo bloqueado', () => {
  assert.deepEqual(sanitizeLook(null), DEFAULT_LOOK);
  assert.deepEqual(sanitizeLook({ sombrero: 'nada-de-nada', gafas: 'redondas', extra: 1 }), { ...DEFAULT_LOOK, gafas: 'redondas' });
  const look = { sombrero: 'corona', gafas: 'redondas', cuello: 'pajarita', piel: 'dorado' };
  assert.deepEqual(allowedLook(look, {}), { ...DEFAULT_LOOK, gafas: 'redondas', cuello: 'pajarita' });
  const rich = { partidas: 50, victorias: 50, podios: 50, premios: { imparable: 20 }, minijuegos: {} };
  assert.equal(allowedLook(look, rich).sombrero, 'corona');
  assert.equal(allowedLook(look, rich).piel, 'dorado');
});

test('accesorios: contadores y progreso a partir de las estadísticas', () => {
  const stats = { partidas: 4, victorias: 1, podios: 2, premios: { casi: 2, rayo: 1 }, minijuegos: { torre: { jugados: 3, ganados: 2 }, pesca: { jugados: 1, ganados: 0 } } };
  assert.equal(statValue(stats, { k: 'jugados' }), 4);
  assert.equal(statValue(stats, { k: 'ganados' }), 2);
  assert.equal(statValue(stats, { k: 'distintos' }), 2);
  assert.equal(statValue(stats, { k: 'premios' }), 3);
  assert.equal(statValue(stats, { k: 'gana', g: 'torre' }), 2);
  assert.deepEqual(progress(findItem('sombrero', 'lana'), stats), { cur: 4, need: 5, ok: false });
  assert.ok(progress(findItem('sombrero', 'casco'), stats).ok);
  const keys = unlockedKeys(stats);
  assert.ok(keys.includes('sombrero:gorra') && keys.includes('sombrero:casco') && keys.includes('cuello:collar'));
  assert.ok(!keys.includes('sombrero:corona'));
  assert.ok(unlockedKeys({}).length >= SLOTS.length);
});

test('accesorios: los bots se visten siempre con piezas que existen', () => {
  const rng = makeRng(7);
  for (let i = 0; i < 50; i++) { const l = randomLook(rng); assert.deepEqual(sanitizeLook(l), l); }
  const l = randomLook(makeRng(3));
  for (const s of SLOTS) assert.ok(findItem(s.id, l[s.id]), s.id);
});

// ---------- Selección de minijuegos ----------

test('selección: listas rápidas con varios minijuegos y «todos» = todos', () => {
  assert.equal(presetPool('todos').length, allIds().length);
  for (const p of PRESETS) assert.ok(presetPool(p.id).length >= 3, `${p.id} tiene muy pocos`);
  assert.equal(new Set(PRESETS.map((p) => p.id)).size, PRESETS.length);
  assert.ok(presetPool('botones').every((id) => !byId(id).controls?.move));
  assert.ok(presetPool('cortos').every((id) => byId(id).duration <= 60));
});

test('selección: limpiar, alternar y reconocer la lista rápida', () => {
  assert.deepEqual(cleanPool(['torre', 'no-existe', 'torre', 'comba']), allIds().filter((id) => id === 'torre' || id === 'comba'));
  assert.deepEqual(cleanPool([]), allIds());
  assert.equal(matchPreset(allIds()), 'todos');
  assert.equal(matchPreset(presetPool('cabeza')), 'cabeza');
  const one = togglePool(allIds(), 'torre');
  assert.ok(!one.includes('torre'));
  assert.equal(matchPreset(one), null);
  assert.ok(togglePool(one, 'torre').includes('torre'));
  assert.deepEqual(togglePool(['comba'], 'comba'), ['comba']); // siempre queda uno
});

test('selección: lo guardado se recupera (y las listas rápidas incluyen los minijuegos nuevos)', () => {
  assert.deepEqual(fromSaved(null), { pool: allIds(), preset: 'todos', elegir: CHOOSE.RULETA });
  const old = fromSaved({ pool: ['comba'], preset: 'todos', elegir: 'voto' });
  assert.equal(old.pool.length, allIds().length);
  assert.equal(old.elegir, CHOOSE.VOTO);
  const custom = fromSaved({ pool: ['comba', 'torre'], preset: null, elegir: 'raro' });
  assert.deepEqual(custom.pool, allIds().filter((id) => ['comba', 'torre'].includes(id)));
  assert.equal(custom.preset, null);
  assert.equal(custom.elegir, CHOOSE.RULETA);
  assert.match(summary(custom), /2 minijuegos \(a medida\) · 🎰 Ruleta/);
  assert.match(summary(old), /Votación/);
});

test('selección: la partida solo usa los minijuegos elegidos', () => {
  const pool = ['comba', 'torre', 'reloj'];
  const m = createMatch({ seed: 9, rounds: 5, players: [0, 1], pool, tiebreakGame: 'reflejos' });
  assert.equal(m.order.length, 5);
  assert.ok(m.order.every((id) => pool.includes(id)));
});

// ---------- Votación ----------

const fake = (pool, extra = {}) => createMatch({ seed: 42, rounds: 4, players: [0, 1, 2], pool, tiebreakGame: pool[0], vote: true, ...extra });
const play = (m, order) => recordResults(m, rankEntries(order.map((pid, i) => ({ pid, score: 10 - i }))));

test('votación: fase y tiempos', () => {
  assert.equal(PHASE.VOTE, 'vote');
  assert.ok(PHASE_TIME.vote >= 8);
  assert.equal(createMatch({ seed: 1, rounds: 3, players: [0, 1], pool: ['comba'], tiebreakGame: 'comba', vote: true }).vote, false);
});

test('votación: 3 candidatos distintos de la selección, con el del sorteo y sin repetir lo jugado', () => {
  const pool = allIds().slice(0, 8);
  const m = fake(pool);
  for (let r = 0; r < 4; r++) {
    const c = voteCandidates(m);
    assert.equal(c.length, 3);
    assert.equal(new Set(c).size, 3);
    assert.ok(c.every((id) => pool.includes(id)));
    assert.ok(c.includes(m.order[m.round]));
    assert.deepEqual(voteCandidates(m), c, 'determinista');
    const played = m.history.map((h) => h.game);
    assert.ok(c.filter((id) => id !== m.order[m.round]).every((id) => !played.includes(id)), 'prefiere no jugados');
    applyVote(m, c[1]);
    assert.equal(currentGameId(m), c[1]);
    play(m, [0, 1, 2]);
    advance(m);
  }
  assert.equal(voteCandidates(fake(['comba', 'torre'])).length, 2);
});

test('votación: gana el más votado; empate y sin votos se sortean entre los empatados', () => {
  const m = fake(allIds().slice(0, 5));
  const c = ['a', 'b', 'c'];
  assert.equal(resolveVote(m, c, { 0: 1, 1: 1, 2: 0 }), 'b');
  assert.equal(resolveVote(m, c, { 0: 2 }), 'c');
  const tie = resolveVote(m, c, { 0: 0, 1: 2 });
  assert.ok(['a', 'c'].includes(tie));
  assert.equal(resolveVote(m, c, { 0: 0, 1: 2 }), tie, 'determinista');
  assert.ok(c.includes(resolveVote(m, c, {})));
  assert.ok(c.includes(resolveVote(m, c, { 0: 9, 1: -1, 2: 'x' })), 'votos raros se ignoran');
  applyVote(m, 'no-esta-en-la-lista');
  assert.ok(m.pool.includes(currentGameId(m)));
});

// ---------- Premios ----------

function playedMatch(rounds, kinds) {
  const pool = Object.keys(kinds);
  const m = createMatch({ seed: 5, rounds: rounds.length, players: [0, 1, 2, 3], pool, tiebreakGame: pool[0] });
  rounds.forEach(([game, order]) => { m.order[m.round] = game; play(m, order); advance(m); });
  return m;
}

test('premios: catálogo con ids únicos', () => {
  assert.equal(new Set(AWARDS.map((a) => a.id)).size, AWARDS.length);
  for (const a of AWARDS) assert.ok(a.icon && a.name);
});

test('premios: imparable, casi casi, farolillo y final de película', () => {
  const kinds = { g1: 'Memoria', g2: 'Reflejos', g3: 'Habilidad', g4: 'Caos' };
  const m = playedMatch([['g1', [0, 1, 2, 3]], ['g2', [0, 1, 3, 2]], ['g3', [2, 1, 0, 3]], ['g4', [0, 3, 1, 2]]], kinds);
  const aw = computeAwards(m, (id) => kinds[id]);
  const by = Object.fromEntries(aw.map((a) => [a.id, a.pid]));
  assert.equal(by.imparable, 0);
  assert.equal(by.casi, 1);
  assert.ok(aw.length <= 5);
  for (const pid of [0, 1, 2, 3]) assert.ok(aw.filter((a) => a.pid === pid).length <= 2);
  assert.ok(aw.every((a) => a.why && a.icon && a.name));
  // Todo lo que da debe existir en el catálogo
  assert.ok(aw.every((a) => AWARDS.some((x) => x.id === a.id)));
  assert.deepEqual(computeAwards(m, (id) => kinds[id]), aw, 'determinista');
});

test('premios: remontada y nada en partidas de un solo minijuego', () => {
  const kinds = { g1: 'Memoria', g2: 'Reflejos', g3: 'Habilidad', g4: 'Caos' };
  const m = playedMatch([['g1', [0, 1, 2, 3]], ['g2', [0, 1, 2, 3]], ['g3', [3, 2, 1, 0]], ['g4', [3, 2, 1, 0]]], kinds);
  const aw = computeAwards(m, (id) => kinds[id]);
  assert.ok(aw.some((a) => a.id === 'remontada' && a.pid === 3), JSON.stringify(aw));
  const one = playedMatch([['g1', [0, 1, 2, 3]]], kinds);
  assert.deepEqual(computeAwards(one, (id) => kinds[id]), []);
  assert.deepEqual(computeAwards(null), []);
});

test('premios: con minijuegos reales no falla', () => {
  const ids = MINIGAMES.filter((g) => !g.hidden).slice(0, 4).map((g) => g.id);
  const m = playedMatch(ids.map((id, i) => [id, i % 2 ? [1, 0, 2, 3] : [0, 2, 1, 3]]), Object.fromEntries(ids.map((id) => [id, byId(id).kind])));
  const aw = computeAwards(m);
  assert.ok(Array.isArray(aw) && aw.length > 0);
});

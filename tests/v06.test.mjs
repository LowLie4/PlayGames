// Reglas concretas de los minijuegos de la versión 0.6.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TICK } from '../js/minigames/common.js';
import caracoles, { CA_LEN, CA_SLIP, pressesFrom, trackY, HILL, HILL_H } from '../js/minigames/caracoles.js';
import parejas, { parejasBoard, BOARDS, GOLD, CARD, SHOW_MATCH, SHOW_MISS, HOLD_MAX } from '../js/minigames/parejas.js';
import aterrizaje, { ST, PH, AT_Y0, aterrizajePlan, landPoints, SAFE_VY } from '../js/minigames/aterrizaje.js';
import { MINIGAMES } from '../js/minigames/index.js';

const run = (sim, secs, inputs = {}) => { for (let i = 0; i < secs / TICK && !sim.done; i++) { sim.step(TICK, inputs); sim.fx.length = 0; } };

test('el registro añade caracoles, parejas y aterrizaje al final', () => {
  assert.deepEqual(MINIGAMES.slice(19).map((m) => m.id), ['caracoles', 'parejas', 'aterrizaje']);
});

// ---------- Caracoles ----------
test('caracoles: con contadores no se pierden pulsaciones y se ordenan alternando', () => {
  const p = { lastK: -1 };
  assert.deepEqual(pressesFrom(p, { aCount: 5, bCount: 7 }), []); // primera vez: solo toma referencia
  assert.deepEqual(pressesFrom(p, { aCount: 6, bCount: 8 }), [0, 1]);
  p.lastK = 0;
  assert.deepEqual(pressesFrom(p, { aCount: 8, bCount: 9 }), [1, 0, 0]);
  assert.deepEqual(pressesFrom({ lastK: 1 }, { aPress: true }), [0]);
});

test('caracoles: alternar avanza y repetir botón resbala', () => {
  const sim = caracoles.createSim(1, [0, 1]);
  let a = 0, b = 0;
  sim.step(TICK, { 0: { aCount: 0, bCount: 0 }, 1: { aCount: 0, bCount: 0 } });
  for (let i = 0; i < 120; i++) {
    if (i % 8 === 0) { if ((i / 8) % 2) b++; else a++; }
    sim.step(TICK, { 0: { aCount: a, bCount: b }, 1: { aCount: Math.floor(i / 8) + 1, bCount: 0 } });
  }
  assert.ok(sim.P[0].x > 2 * sim.P[1].x + 1, `${sim.P[0].x} vs ${sim.P[1].x}`);
  assert.ok(sim.P[1].slips >= 3); // mientras resbala las pulsaciones no cuentan
  assert.equal(sim.P[0].slips, 0);
  assert.ok(sim.P[0].streak >= 14);
});

test('caracoles: la cuesta sube y baja, y se llega a la meta por orden', () => {
  assert.equal(trackY(0), 0);
  assert.ok(Math.abs(trackY(HILL[1]) - HILL_H) < 1e-9);
  assert.equal(trackY(CA_LEN), 0);
  const sim = caracoles.createSim(2, [0, 1]);
  sim.P[1].x = CA_LEN - 0.01; sim.P[1].v = 2;
  sim.step(TICK, {});
  assert.ok(sim.P[1].done && sim.endAt > 0);
  run(sim, 20);
  assert.ok(sim.done);
  assert.equal(sim.results()[0].pid, 1);
});

// ---------- Parejas ----------
test('parejas: cada tablero tiene parejas completas y una dorada', () => {
  BOARDS.forEach((_, bi) => {
    const b = parejasBoard(5, bi);
    assert.equal(b.syms.length, b.cols * b.rows);
    const count = new Map();
    for (const s of b.syms) count.set(s, (count.get(s) || 0) + 1);
    for (const c of count.values()) assert.equal(c, 2);
    assert.equal(count.get(GOLD), 2);
  });
});

const pairOf = (sim, sym, not = -1) => sim.cards.findIndex((c, i) => c.sym === sym && i !== not);

test('parejas: acertar te la llevas; fallar se tapan y esperas', () => {
  const sim = parejas.createSim(3, [0, 1]);
  const a = 0, b = pairOf(sim, sim.cards[0].sym, 0);
  const other = sim.cards.findIndex((c, i) => i !== a && c.sym !== sim.cards[a].sym);
  sim.action(0, { k: 'flip', b: 0, c: a });
  sim.action(1, { k: 'flip', b: 0, c: a }); // ya está levantada
  assert.equal(sim.P[1].sel.length, 0);
  sim.action(0, { k: 'flip', b: 0, c: b });
  run(sim, SHOW_MATCH + 0.05);
  assert.equal(sim.cards[a].st, CARD.TAKEN);
  assert.equal(sim.P[0].score, sim.cards[a].sym === GOLD ? 3 : 1);
  const c1 = sim.cards.findIndex((c) => c.st === CARD.DOWN);
  const c2 = sim.cards.findIndex((c, i) => c.st === CARD.DOWN && c.sym !== sim.cards[c1].sym);
  sim.action(1, { k: 'flip', b: 0, c: c1 });
  sim.action(1, { k: 'flip', b: 0, c: c2 });
  sim.action(1, { k: 'flip', b: 0, c: other }); // ya tiene dos
  assert.equal(sim.P[1].sel.length, 2);
  run(sim, SHOW_MISS + 0.05);
  assert.equal(sim.cards[c1].st, CARD.DOWN);
  assert.equal(sim.P[1].misses, 1);
});

test('parejas: no se puede acaparar una carta y al acabar el tablero sale el siguiente', () => {
  const sim = parejas.createSim(4, [0, 1]);
  sim.action(0, { k: 'flip', b: 0, c: 0 });
  run(sim, HOLD_MAX + 0.1);
  assert.equal(sim.cards[0].st, CARD.DOWN);
  assert.equal(sim.P[0].sel.length, 0);
  // Resolver todo el primer tablero
  for (let i = 0; i < sim.cards.length; i++) {
    if (sim.cards[i].st !== CARD.DOWN) continue;
    const j = pairOf(sim, sim.cards[i].sym, i);
    sim.action(0, { k: 'flip', b: 0, c: i });
    sim.action(0, { k: 'flip', b: 0, c: j });
    run(sim, SHOW_MATCH + 0.05);
  }
  run(sim, 2);
  assert.equal(sim.bi, 1);
  assert.equal(sim.cards.length, BOARDS[1][0] * BOARDS[1][1]);
});

// ---------- Aterrizaje ----------
test('aterrizaje: plan con viento solo desde la segunda ronda y plataformas cada vez más estrechas', () => {
  const plan = aterrizajePlan(9);
  assert.equal(plan[0].wind, 0);
  assert.ok(plan[1].wind !== 0 && plan[2].wind !== 0);
  assert.ok(plan[0].half > plan[1].half && plan[1].half > plan[2].half);
  assert.equal(landPoints(ST.CRASH, 1, 0, 1, 3), 0);
  assert.equal(landPoints(ST.OFF, 1, 3, 1, 3), 1);
  assert.ok(landPoints(ST.LANDED, 0.2, 0, 1, 3) > landPoints(ST.LANDED, 2.4, 0.9, 1, 12));
});

test('aterrizaje: caer sin frenar es estrellarse; frenar bien es aterrizar', () => {
  const sim = aterrizaje.createSim(9, [0, 1]);
  const R = sim.round;
  sim.P[0].x = sim.P[1].x = R.pad;
  for (let i = 0; i < 60 * 15 && sim.ph === PH.FLY; i++) {
    const p = sim.P[1];
    const want = -(0.6 + Math.max(0, p.y) * 0.25);
    sim.step(TICK, { 0: {}, 1: { a: p.vy < want } });
  }
  assert.equal(sim.P[0].st, ST.CRASH);
  assert.equal(sim.P[1].st, ST.LANDED);
  assert.ok(sim.P[1].score > 5);
  assert.equal(sim.ph, PH.SHOW);
});

test('aterrizaje: el invitado avisa de su aterrizaje y el anfitrión lo respeta', () => {
  const sim = aterrizaje.createSim(9, [0, 1]);
  sim.action(1, { k: 'land', ri: 0, st: ST.LANDED, pts: 11, vy: 0.5, t: 6 });
  assert.equal(sim.P[1].st, ST.LANDED);
  assert.equal(sim.P[1].score, 11);
  sim.action(1, { k: 'land', ri: 0, st: ST.LANDED, pts: 12, vy: 0.5, t: 6 }); // solo una vez
  assert.equal(sim.P[1].score, 11);
  assert.ok(sim.P[0].y > AT_Y0 - 1);
  assert.ok(SAFE_VY > 1);
});

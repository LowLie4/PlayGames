// Reglas concretas de los minijuegos de la versión 0.6.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TICK } from '../js/minigames/common.js';
import caracoles, { CA_LEN, CA_SLIP, pressesFrom, trackY, HILL, HILL_H } from '../js/minigames/caracoles.js';
import parejas, { parejasBoard, BOARDS, GOLD, CARD, SHOW_MATCH, SHOW_MISS, TURN_TIME, boardFor, turnOrder } from '../js/minigames/parejas.js';
import aterrizaje, { ST, PH, AT_Y0, aterrizajePlan, landPoints, SAFE_VY } from '../js/minigames/aterrizaje.js';
import { MINIGAMES } from '../js/minigames/index.js';

const run = (sim, secs, inputs = {}) => { for (let i = 0; i < secs / TICK && !sim.done; i++) { sim.step(TICK, inputs); sim.fx.length = 0; } };

test('el registro añade caracoles, parejas y aterrizaje al final', () => {
  assert.deepEqual(MINIGAMES.slice(19, 22).map((m) => m.id), ['caracoles', 'parejas', 'aterrizaje']);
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

const flip = (sim, pid, c) => sim.action(pid, { k: 'flip', b: sim.bi, c });
const downPair = (sim, miss = false) => {
  const a = sim.cards.findIndex((c) => c.st === CARD.DOWN);
  const b = sim.cards.findIndex((c, i) => i !== a && c.st === CARD.DOWN && (miss ? c.sym !== sim.cards[a].sym : c.sym === sim.cards[a].sym));
  return [a, b];
};

test('parejas: un solo tablero según los jugadores y orden de turnos con semilla', () => {
  assert.equal(parejas.createSim(1, [0, 1]).cards.length, BOARDS[boardFor(2)][0] * BOARDS[boardFor(2)][1]);
  assert.equal(parejas.createSim(1, [0, 1, 2, 3, 4]).cards.length, 24);
  assert.deepEqual(turnOrder(7, 4), turnOrder(7, 4));
  assert.deepEqual([...turnOrder(7, 4)].sort(), [0, 1, 2, 3]);
});

test('parejas: por turnos; acertar repite turno y fallar lo pasa', () => {
  const sim = parejas.createSim(3, [0, 1]);
  const first = sim.turnPid, other = first === 0 ? 1 : 0;
  const [a, b] = downPair(sim);
  flip(sim, other, a); // no es su turno
  assert.equal(sim.cards[a].st, CARD.DOWN);
  flip(sim, first, a);
  flip(sim, first, a); // ya está levantada
  assert.equal(sim.P[first].sel.length, 1);
  flip(sim, first, b);
  run(sim, SHOW_MATCH + 0.05);
  assert.equal(sim.cards[a].st, CARD.TAKEN);
  assert.equal(sim.P[first].score, sim.cards[a].sym === GOLD ? 3 : 1);
  assert.equal(sim.turnPid, first, 'acierto: vuelve a jugar');
  const [c1, c2] = downPair(sim, true);
  const c3 = sim.cards.findIndex((c, i) => c.st === CARD.DOWN && i !== c1 && i !== c2);
  flip(sim, first, c1);
  flip(sim, first, c2);
  flip(sim, first, c3); // ya tiene dos
  assert.equal(sim.P[first].sel.length, 2);
  run(sim, SHOW_MISS + 0.05);
  assert.equal(sim.cards[c1].st, CARD.DOWN);
  assert.equal(sim.P[first].misses, 1);
  assert.equal(sim.turnPid, other, 'fallo: pasa el turno');
});

test('parejas: si se acaba el tiempo de la jugada pasa el turno, y se salta a quien se va', () => {
  const sim = parejas.createSim(4, [0, 1, 2]);
  const t0 = sim.turnPid;
  flip(sim, t0, 0);
  run(sim, TURN_TIME + 0.1);
  assert.equal(sim.cards[0].st, CARD.DOWN, 'la carta levantada se tapa');
  assert.notEqual(sim.turnPid, t0);
  assert.equal(sim.P[t0].misses, 1);
  const t1 = sim.turnPid;
  sim.dropPlayer(t1);
  run(sim, 0.05);
  assert.ok(sim.turnPid !== t1 && sim.P[sim.turnPid].active);
});

test('parejas: al llevarse la última pareja termina', () => {
  const sim = parejas.createSim(5, [0, 1]);
  while (sim.cards.some((c) => c.st === CARD.DOWN)) {
    const [a, b] = downPair(sim);
    flip(sim, sim.turnPid, a);
    flip(sim, sim.turnPid, b);
    run(sim, SHOW_MATCH + 0.05);
  }
  run(sim, 2);
  assert.ok(sim.done);
  assert.ok(sim.t < 60);
});

test('parejas: el invitado reproduce turno y cartas desde la instantánea', () => {
  const host = parejas.createSim(6, [0, 1, 2]);
  const guest = parejas.createSim(6, [0, 1, 2]);
  const [a] = downPair(host);
  flip(host, host.turnPid, a);
  run(host, 0.2);
  guest.applySnapshot(host.snapshot(), 2);
  assert.equal(guest.turnPid, host.turnPid);
  assert.equal(guest.cards[a].st, CARD.UP);
  assert.ok(Math.abs(guest.turnEnd - host.turnEnd) < 0.01);
});

// ---------- Aterrizaje ----------
test('aterrizaje: plan con viento solo desde la segunda ronda y plataformas cada vez más estrechas', () => {
  const plan = aterrizajePlan(9);
  assert.equal(plan[0].wind, 0);
  assert.equal(plan.length, 5);
  for (let i = 1; i < plan.length; i++) {
    assert.ok(plan[i].wind !== 0);
    assert.ok(plan[i - 1].half > plan[i].half);
  }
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

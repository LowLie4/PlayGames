// Reglas concretas de los minijuegos de la versión 0.11.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TICK } from '../js/minigames/common.js';
import { MINIGAMES } from '../js/minigames/index.js';
import reycolina, { topRadius, SOLO_RATE, RC_EDGE } from '../js/minigames/reycolina.js';
import barco, { BC_HW, ROLL_TIP, weightTorque } from '../js/minigames/barco.js';

const run = (sim, secs, inputs = {}) => { for (let i = 0; i < secs / TICK && !sim.done; i++) { sim.step(TICK, inputs); sim.fx.length = 0; } };

test('el registro añade los seis juegos nuevos al final', () => {
  assert.deepEqual(MINIGAMES.slice(37, 43).map((m) => m.id), ['reycolina', 'barco', 'tiroplato', 'dibuja', 'tiraafloja', 'mapaciegas']);
});

// ---------- Rey de la colina ----------
test('rey de la colina: solo en la cima sumas 1 por segundo; compartida, mucho menos', () => {
  const sim = reycolina.createSim(3, [0, 1, 2]);
  Object.assign(sim.P[0], { x: 0, z: 0 });
  run(sim, 2);
  assert.equal(sim.king, 0);
  assert.ok(Math.abs(sim.P[0].pts - 2 * SOLO_RATE) < 0.1, `${sim.P[0].pts}`);
  assert.equal(sim.P[1].pts, 0);
  // Llega otro: ya no hay rey y los dos suman poco
  Object.assign(sim.P[1], { x: 1.2, z: 0, vx: 0, vz: 0 });
  Object.assign(sim.P[0], { x: -0.2, z: 0, vx: 0, vz: 0 });
  const before = sim.P[0].pts;
  run(sim, 1);
  assert.equal(sim.king, -1);
  assert.ok(sim.P[0].pts - before < 0.5 && sim.P[1].pts > 0);
});

test('rey de la colina: la cima se encoge, la ladera hace resbalar y la valla no deja salir', () => {
  assert.ok(topRadius(40) < topRadius(0));
  const sim = reycolina.createSim(3, [0, 1]);
  Object.assign(sim.P[0], { x: 5, z: 0, vx: 0, vz: 0 });
  run(sim, 1);
  assert.ok(sim.P[0].x > 5, 'resbala ladera abajo sin tocar nada');
  run(sim, 5, { 0: { mx: 1, my: 0 } });
  assert.ok(Math.hypot(sim.P[0].x, sim.P[0].z) < RC_EDGE);
});

// ---------- Barco ----------
test('barco: el peso de un lado lo escora y, si se pasa, los de ese lado caen al agua', () => {
  const sim = barco.createSim(5, [0, 1, 2, 3]);
  // Todos a estribor (x positiva) quietos
  for (const pid of [0, 1, 2]) Object.assign(sim.P[pid], { x: BC_HW * 0.8, vx: 0 });
  Object.assign(sim.P[3], { x: -BC_HW * 0.1, vx: 0 });
  assert.ok(weightTorque(Object.values(sim.P)) > 0);
  const hold = {};
  for (const pid of [0, 1, 2, 3]) hold[pid] = { mx: 0, my: 0 };
  let tipped = false;
  for (let i = 0; i < 6 / TICK && !sim.done; i++) {
    sim.step(TICK, hold);
    if (sim.fx.some((f) => f.k === 'tip' || f.k === 'fall')) tipped = true;
    sim.fx.length = 0;
  }
  assert.ok(tipped, 'vuelca o resbalan al agua');
  assert.ok([0, 1, 2].some((pid) => !sim.P[pid].alive));
  assert.ok(ROLL_TIP > 0.2);
});

test('barco: el último a bordo gana', () => {
  const sim = barco.createSim(5, [0, 1]);
  Object.assign(sim.P[1], { x: BC_HW + 1 });
  run(sim, 0.2);
  assert.ok(sim.done);
  assert.equal(sim.results()[0].pid, 0);
});

// ---------- Tiro al plato ----------
import tiroplato, { tiroplatoPlan, clayPos, KINDS as TP_KINDS } from '../js/minigames/tiroplato.js';
test('tiro al plato: el primer acierto se lleva el plato y los rojos restan', () => {
  const sim = tiroplato.createSim(4, [0, 1]);
  const plan = tiroplatoPlan(4);
  const c = plan.find((x) => x.kind === 0);
  run(sim, c.t + 0.4);
  const pos = clayPos(c, sim.t);
  sim.action(0, { k: 'shot', x: pos.x, y: pos.y });
  sim.P[1].cd = 0;
  sim.action(1, { k: 'shot', x: pos.x, y: pos.y });
  assert.equal(sim.P[0].score, TP_KINDS[0].v);
  assert.equal(sim.P[1].score, 0, 'ya estaba roto');
  assert.ok(plan.some((x) => x.kind === 2) && TP_KINDS[2].v < 0);
});

// ---------- Dibuja la forma ----------
import { SHAPES, traceScore, dibujaPlan, DB_ROUNDS } from '../js/minigames/dibuja.js';
test('dibuja: repasar bien da nota alta, garabatear no puntúa y las últimas rondas son de memoria', () => {
  const plan = dibujaPlan(9);
  assert.equal(plan.length, DB_ROUNDS);
  assert.ok(plan.at(-1).memory && !plan[0].memory);
  const shape = SHAPES[plan[0].shape];
  const flat = shape.flat();
  assert.ok(traceScore(shape, flat) > 90);
  let seed = 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const scribble = [];
  for (let i = 0; i < 150; i++) scribble.push(rnd(), rnd());
  assert.ok(traceScore(shape, scribble) < 30);
  assert.equal(traceScore(shape, []), 0);
});

// ---------- Tira y afloja ----------
import tiraafloja, { beatAt, TA_READY, BEAT0, period, STUMBLE } from '../js/minigames/tiraafloja.js';
test('tira y afloja: al ritmo mueve la cuerda; fuera de ritmo tropiezas; lo antiguo no vale', () => {
  const sim = tiraafloja.createSim(2, [0, 1]);
  run(sim, TA_READY + BEAT0 + 0.01);
  const team = sim.P[0].team;
  const r0 = sim.rope;
  sim.action(0, { k: 'pull', t: sim.t });
  assert.notEqual(sim.rope, r0);
  assert.equal(Math.sign(sim.rope - r0), team ? 1 : -1);
  // Medio pulso después: fuera de ritmo
  run(sim, period(0) / 2);
  const r1 = sim.rope;
  sim.action(0, { k: 'pull', t: sim.t });
  assert.equal(sim.rope, r1);
  assert.ok(sim.P[0].stunUntil > sim.t && STUMBLE > 0);
  sim.action(1, { k: 'pull', t: sim.t - 2 });
  assert.equal(sim.rope, r1, 'una pulsación de hace 2 s no cuenta');
  assert.equal(beatAt(0, BEAT0).k, 0);
});

// ---------- Mapa a ciegas ----------
import mapaciegas, { mapaPlan, isSafe, START_ROW } from '../js/minigames/mapaciegas.js';
test('mapa a ciegas: el camino es conexo de la salida a la meta y hay trampas', () => {
  for (let s = 1; s < 30; s++) {
    for (const round of mapaPlan(s)) {
      const { c, l, path } = round;
      assert.equal(path[0][1], 0);
      assert.equal(path.at(-1)[1], l - 1);
      for (let i = 1; i < path.length; i++) assert.equal(Math.abs(path[i][0] - path[i - 1][0]) + Math.abs(path[i][1] - path[i - 1][1]), 1);
      assert.ok(round.safe.size < c * l);
      assert.ok(isSafe(round, 0, START_ROW) && isSafe(round, 0, l));
    }
  }
  assert.ok(mapaciegas.createSim(3, [0, 1]));
});

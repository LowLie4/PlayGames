// Reglas concretas de los minijuegos y controles de la versión 0.10.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TICK } from '../js/minigames/common.js';
import { MINIGAMES } from '../js/minigames/index.js';
import { packInput, unpackInput } from '../js/input.js';
import { CPU, leaguePairs, bracketOrder, bracketRound, bracketRounds } from '../js/minigames/mesas.js';
import { puertasPlan, doorAt, DOOR } from '../js/minigames/puertas.js';
import tenis, { aimShot, moveBall, makeTeams, NET_H, HL, HW } from '../js/minigames/tenis.js';
import pingpong, { PP_TO, PP_PAUSE, PP_CAP, STAGE, OVER } from '../js/minigames/pingpong.js';
import hockey from '../js/minigames/hockey.js';
import intruso, { intrusoPlan, IN_ROUNDS, FINAL_MULT, POINTS } from '../js/minigames/intruso.js';

const run = (sim, secs, inputs = {}) => { for (let i = 0; i < secs / TICK && !sim.done; i++) { sim.step(TICK, inputs); sim.fx.length = 0; } };

test('el registro añade los seis juegos nuevos al final', () => {
  assert.deepEqual(MINIGAMES.slice(31, 37).map((m) => m.id), ['puertas', 'tobogan', 'avalancha', 'pingpong', 'hockey', 'tenis']);
});

test('los juegos de mesa y el tenis se pueden jugar con el ratón', () => {
  for (const g of [pingpong, hockey, tenis]) assert.ok(g.controls.mouse, g.id);
});

test('input: el apuntado con ratón viaja por red al final del paquete', () => {
  const sin = packInput({ mx: 1, my: 0, a: true, b: false, aCount: 3, bCount: 0 });
  assert.equal(sin.length, 5);
  const con = packInput({ mx: 0, my: 0, a: false, b: false, aCount: 0, bCount: 0, aim: true, tx: 1.234, tz: -2.5 });
  assert.deepEqual(con.slice(5), [1, 1.23, -2.5]);
  const u = unpackInput(con, null);
  assert.equal(u.aim, true);
  assert.equal(u.tx, 1.23);
  assert.equal(unpackInput(sin, null).aim, false);
});

// ---------- Mesas (liga y cuadro) ----------
test('liga: en cada ronda todos juegan una vez y la máquina sale si sois impares', () => {
  for (const n of [2, 3, 5, 8]) {
    const pids = [...Array(n).keys()];
    const rivales = new Map(pids.map((p) => [p, new Set()]));
    for (let r = 0; r < 3; r++) {
      const pairs = leaguePairs(7, pids, r);
      const flat = pairs.flat().filter((p) => p !== CPU);
      assert.equal(new Set(flat).size, n);
      assert.equal(flat.length, n);
      for (const [a, b] of pairs) {
        assert.notEqual(a, CPU, 'la máquina siempre en el lado lejano');
        rivales.get(a).add(b);
        if (b !== CPU) rivales.get(b).add(a);
      }
    }
    if (n >= 5) for (const p of pids) assert.equal(rivales.get(p).size, 3, 'rivales distintos cada ronda');
  }
});

test('cuadro: parejas consecutivas, el impar pasa solo y las rondas bastan', () => {
  const order = bracketOrder(3, [0, 1, 2, 3, 4]);
  assert.deepEqual([...order].sort(), [0, 1, 2, 3, 4]);
  const { pairs, bye } = bracketRound(order);
  assert.equal(pairs.length, 2);
  assert.equal(bye, order[4]);
  assert.equal(bracketRounds(5), 3);
  assert.equal(bracketRounds(8), 3);
  assert.equal(bracketRounds(2), 1);
});

// ---------- Puertas ----------
test('puertas: cada muro tiene al menos una puerta buena y alguna de pega', () => {
  for (let s = 1; s < 40; s++) {
    for (const w of puertasPlan(s)) {
      const reales = w.doors.filter((d) => d.real).length;
      assert.ok(reales >= 1 && reales < w.doors.length);
      for (const [i, d] of w.doors.entries()) assert.equal(doorAt(w, d.x), i);
    }
  }
  assert.equal(DOOR.UNKNOWN, 0);
});

// ---------- Tenis ----------
test('tenis: los golpes apuntados pasan por encima de la red', () => {
  for (const [x, z, tx, tz] of [[0, 7, 0, -6], [-3, 2, 3, -1.5], [3, 7.5, -3.5, -7], [0, 1, 0, -1]]) {
    const v = aimShot(x, 1, z, tx, tz, 1.15);
    const b = { x, y: 1, z, ...v };
    let cruzo = false;
    for (let i = 0; i < 600; i++) {
      const z0 = b.z;
      const bote = moveBall(b, 1 / 120);
      if (z0 > 0 && b.z <= 0) { assert.ok(b.y > NET_H, `pasa la red (${b.y})`); cruzo = true; }
      if (bote) break;
    }
    assert.ok(cruzo);
    assert.ok(Math.abs(b.z - tz) < 0.3 && Math.abs(b.x - tx) < 0.3, 'bota donde apunta');
  }
  assert.ok(HL > 0 && HW > 0);
});

test('tenis: los equipos quedan equilibrados', () => {
  for (const n of [2, 3, 5, 8]) {
    const t = makeTeams(4, [...Array(n).keys()]);
    const a = Object.values(t).filter((x) => x === 0).length;
    assert.ok(Math.abs(a - (n - a)) <= 1);
  }
});

// ---------- El intruso ----------
test('intruso: la ronda final es difícil y da puntos dobles', () => {
  const plan = intrusoPlan(11);
  assert.equal(plan.length, IN_ROUNDS);
  const fin = plan[plan.length - 1];
  assert.ok(fin.final && !plan.slice(0, -1).some((r) => r.final));
  assert.ok(['color', 'pieza'].includes(fin.diff));
  assert.ok(fin.mag < 0.5);
  const sim = intruso.createSim(11, [0, 1]);
  while (!sim.round.final) { sim.ri++; }
  sim.ph = 0; sim.phT = 0;
  sim.action(1, { k: 'pick', ri: sim.ri, cell: sim.round.odd });
  assert.equal(sim.P[1].score, POINTS[0] * FINAL_MULT);
  run(sim, 30);
  assert.ok(sim.done);
});

// ---------- Ping pong ----------
test('ping pong: cada ronda es un partido a 3 tantos y la ronda espera a todas las mesas', () => {
  const sim = pingpong.createSim(5, [0, 1, 2, 3]);
  run(sim, PP_PAUSE + 0.1);
  assert.equal(sim.stage, STAGE.PLAY);
  const [t0, t1] = sim.tables;
  t1.wait = 1e9; // la mesa 1 no saca: así solo la decide el tiempo
  // Forzamos tantos en la mesa 0: quien llega a 3 gana el partido
  t0.sa = PP_TO - 1;
  Object.assign(t0, { wait: 0, bx: 5, bz: 1.1, vx: 0, vz: 1 }); // sale fuera por un lado: tanto para a
  run(sim, 0.3);
  assert.equal(t0.over, OVER.A);
  assert.equal(sim.P[t0.a].wins, 1);
  assert.equal(sim.round, 0, 'la otra mesa sigue jugando');
  // Al tiempo límite se decide la otra mesa (o punto de oro si van empatados)
  t1.sa = 1; t1.sb = 0;
  const a1 = t1.a;
  run(sim, PP_CAP - 0.2);
  assert.equal(sim.P[a1].wins, 1, 'gana quien iba delante');
  assert.equal(sim.round, 1);
  assert.equal(sim.stage, STAGE.PAUSE);
});

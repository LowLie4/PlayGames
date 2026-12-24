// Reglas concretas de los minijuegos de la versión 0.12.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRng } from '../js/rng.js';
import { MINIGAMES } from '../js/minigames/index.js';
import { sueloPlan, callTime } from '../js/minigames/suelocolor.js';
import { magForce, pulseKick, platRadius } from '../js/minigames/imanes.js';
import { roundPoints, farolPlan, roundsFor, LOOT } from '../js/minigames/farol.js';
import { puzlePlan, correctCount, isSolved, nextGoodSwap } from '../js/minigames/puzle.js';
import { makeQuestion, calculoPlan, questionPoints } from '../js/minigames/calculo.js';
import { makeTeams, legPlan } from '../js/minigames/relevos.js';

test('el registro añade los seis juegos nuevos al final', () => {
  assert.deepEqual(MINIGAMES.slice(43, 49).map((m) => m.id), ['suelocolor', 'imanes', 'farol', 'puzle', 'calculo', 'relevos']);
});

test('suelo de colores: cada ronda hay baldosas del color pedido, cada vez menos y con menos tiempo', () => {
  const plan = sueloPlan(7);
  const good = plan.map((r) => r.tiles.filter((c) => c === r.target).length);
  assert.ok(good.every((n) => n >= 3));
  assert.ok(good.at(-1) < good[0]);
  assert.ok(callTime(9) < callTime(0));
  for (let i = 1; i < plan.length; i++) assert.notEqual(plan[i].target, plan[i - 1].target);
});

test('imanes: iguales se repelen, distintos se atraen, y la plataforma encoge', () => {
  assert.ok(magForce(1, 1, 2) > 0 && magForce(1, -1, 2) < 0);
  assert.ok(Math.abs(magForce(1, 1, 1)) > Math.abs(magForce(1, 1, 3)));
  assert.equal(magForce(1, 1, 100), 0);
  assert.ok(pulseKick(1, 1, 1) > 0 && pulseKick(1, -1, 1) < 0);
  assert.ok(platRadius(45) < platRadius(0));
});

test('el farol: cada votante se lleva su cofre y el cajero gana con las bombas y monedas abiertas', () => {
  const chests = [0, 1, 2]; // cofre 0 tesoro, 1 moneda, 2 bomba
  const pts = roundPoints(chests, 9, { 1: 0, 2: 2, 3: -1 });
  assert.equal(pts[1], LOOT[0].v);
  assert.equal(pts[2], LOOT[2].v);
  assert.ok(pts[2] < 0);
  assert.equal(pts[3], 0);
  assert.ok(pts[9] > 0, 'el cajero cobra por la bomba abierta');
  const truth = roundPoints(chests, 9, { 1: 0, 2: 0, 3: 0 });
  assert.equal(truth[9], 0, 'si todos se llevan el tesoro, el cajero no gana nada');
  // Todos son cajero al menos una vez con 3-5 jugadores
  const plan = farolPlan(3, [0, 1, 2, 3]);
  assert.equal(plan.length, roundsFor(4));
  assert.equal(new Set(plan.map((r) => r.cashier)).size, 4);
});

test('puzle: el desorden casi no deja piezas en su sitio y los intercambios buenos lo resuelven', () => {
  for (const r of puzlePlan(5)) {
    const b = r.order.slice();
    assert.ok(correctCount(b) <= 1 && !isSolved(b));
    for (let i = 0; i < b.length && !isSolved(b); i++) {
      const [x, y] = nextGoodSwap(b);
      [b[x], b[y]] = [b[y], b[x]];
    }
    assert.ok(isSolved(b));
  }
});

test('cálculo: cuatro respuestas distintas con la buena entre ellas; el rápido gana más y fallar resta', () => {
  const rng = makeRng(11);
  for (let i = 0; i < 300; i++) {
    const q = makeQuestion(rng, i % 5);
    assert.equal(new Set(q.opts).size, 4);
    assert.equal(q.opts[q.c], q.ans);
  }
  assert.equal(calculoPlan(2).at(-1).mult, 2);
  const p = questionPoints([{ pid: 1, ok: true, u: 2 }, { pid: 2, ok: true, u: 1 }, { pid: 3, ok: false, u: 0.5 }]);
  assert.ok(p[2] > p[1] && p[1] > 0 && p[3] < 0);
});

test('relevos: equipos equilibrados y los dos corren el mismo número de tramos', () => {
  for (const n of [2, 3, 5, 8]) {
    const pids = [...Array(n).keys()];
    const team = makeTeams(4, pids);
    const sizes = [0, 1].map((t) => pids.filter((p) => team[p] === t).length);
    assert.ok(Math.abs(sizes[0] - sizes[1]) <= 1);
    const { legs, order } = legPlan(team, pids);
    assert.equal(order[0].length, legs);
    assert.equal(order[1].length, legs);
  }
});

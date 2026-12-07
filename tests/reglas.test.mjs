// Reglas concretas de cada minijuego de la Fase 2.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import reflejos, { PH as RPH, REF_PENALTY, reflejosPlan, REF_SHORT } from '../js/minigames/reflejos.js';
import parkour, { buildCourse, boxAt } from '../js/minigames/parkour.js';
import baldosas, { tileIndex, BD_WEAR, BD_CRACK, BD_GRACE } from '../js/minigames/baldosas.js';
import monedas from '../js/minigames/monedas.js';
import equilibrio, { platformRadius } from '../js/minigames/equilibrio.js';
import { TICK } from '../js/minigames/common.js';

test('reflejos: adelantarse penaliza y el más rápido gana', () => {
  const sim = reflejos.createSim(3, [0, 1, 2]);
  let guard = 0;
  while (!sim.done && guard++ < 100000) {
    if (sim.ph === RPH.WAIT && sim.phT > 0.3) sim.action(2, { k: 'press', ri: sim.ri, early: true });
    if (sim.ph === RPH.SIGNAL) {
      sim.action(0, { k: 'press', ri: sim.ri, rt: 200 });
      sim.action(1, { k: 'press', ri: sim.ri, rt: 300 });
    }
    sim.step(TICK, {});
  }
  const n = sim.plan.length;
  assert.deepEqual(sim.results().map((e) => [e.pid, e.score]), [[0, 200 * n], [1, 300 * n], [2, REF_PENALTY * n]]);
});

test('reflejos: versión corta para desempate y plan determinista', () => {
  assert.equal(reflejos.createSim(1, [0, 1], { short: true }).plan.length, REF_SHORT);
  assert.deepEqual(reflejosPlan(8), reflejosPlan(8));
  for (const r of reflejosPlan(8)) if (r.decoy >= 0) assert.ok(r.decoy < r.wait);
});

test('reflejos: no pulsar cuenta como penalización', () => {
  const sim = reflejos.createSim(4, [0]);
  while (!sim.done) sim.step(TICK, {});
  assert.equal(sim.results()[0].score, REF_PENALTY * sim.plan.length);
});

test('parkour: mismo circuito con la misma semilla y meta alcanzable', () => {
  assert.deepEqual(buildCourse(10), buildCourse(10));
  const c = buildCourse(10);
  assert.ok(c.length > 80 && c.length < 160);
  // Ningún salto entre plataformas fijas consecutivas supera lo que da de sí el salto
  // (salvo que haya un ascensor o un trampolín entre medias)
  const fixed = c.boxes.filter((b) => !b.w && b.kind !== 'piston' && b.kind !== 'bounce').sort((a, b) => a.x0 - b.x0);
  const helpers = c.boxes.filter((b) => b.ay || b.kind === 'bounce');
  for (let i = 1; i < fixed.length; i++) {
    const a = fixed[i - 1], b = fixed[i];
    const helped = helpers.some((h) => h.x0 >= a.x0 - 0.5 && h.x1 <= b.x0 + 0.5);
    if (b.x0 - a.x1 > 0 && !helped) assert.ok(b.top - a.top < 2.2, `escalón imposible en x=${b.x0}`);
  }
});

test('parkour: llegar a la meta ordena por tiempo', () => {
  const sim = parkour.createSim(2, [0, 1]);
  sim.P[0].x = sim.course.finishX - 0.01; sim.P[0].y = sim.course.finishY;
  sim.step(TICK, { 0: { mx: 1 }, 1: {} });
  sim.step(TICK, { 0: { mx: 1 }, 1: {} });
  assert.ok(sim.P[0].finished);
  const res = sim.results();
  assert.equal(res[0].pid, 0);
  assert.ok(res[0].score > 900 && res[1].score < 100);
  assert.ok(boxAt(sim.course.boxes[0], 1).top === 0);
});

test('baldosas: quedarse quieto agrieta la baldosa y luego cae', () => {
  const sim = baldosas.createSim(5, [0]);
  const k = tileIndex(sim.P[0].x, sim.P[0].z);
  const steps = Math.ceil((BD_GRACE + BD_WEAR / 0.75 + BD_CRACK + 0.2) / TICK); // el desgaste se recupera un 25 %
  for (let i = 0; i < steps; i++) sim.step(TICK, { 0: {} });
  assert.equal(sim.tiles[k], -1);
  assert.equal(sim.P[0].alive, false);
});

test('baldosas: correr no rompe las baldosas', () => {
  const sim = baldosas.createSim(5, [0]);
  for (let i = 0; i < BD_GRACE / TICK; i++) sim.step(TICK, { 0: {} });
  for (let i = 0; i < 54; i++) sim.step(TICK, { 0: { mx: 1, my: 0 } });
  assert.ok(sim.P[0].alive);
  assert.ok(sim.tiles.every((v) => v === 0));
});

test('monedas: recoger suma su valor', () => {
  const sim = monedas.createSim(6, [0]);
  const c = sim.coins[0];
  sim.P[0].x = c.x; sim.P[0].z = c.z;
  sim.step(TICK, { 0: {} });
  assert.equal(sim.P[0].coins, c.v);
  assert.ok(!sim.coins.some((x) => x.id === c.id));
});

test('equilibrio: la plataforma encoge y salirse elimina', () => {
  assert.ok(platformRadius(40) < platformRadius(0));
  const sim = equilibrio.createSim(1, [0, 1]);
  sim.P[0].x = 20;
  sim.step(TICK, {});
  assert.equal(sim.P[0].alive, false);
  assert.ok(sim.done);
  assert.equal(sim.results()[0].pid, 1);
});

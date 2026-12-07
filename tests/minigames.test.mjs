// Pruebas genéricas para TODOS los minijuegos del registro: terminan, clasifican bien,
// son deterministas con la misma semilla y sus instantáneas viajan por JSON.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MINIGAMES, byId, TIEBREAK_GAME } from '../js/minigames/index.js';
import { TICK } from '../js/minigames/common.js';
import { makeRng } from '../js/rng.js';

function runWithBots(def, seed, pids, maxT) {
  const sim = def.createSim(seed, pids, {});
  const rng = makeRng(seed ^ 0xabc);
  let steps = 0;
  while (!sim.done && steps * TICK < maxT) {
    const inputs = {};
    for (const pid of pids) {
      inputs[pid] = sim.botInput(pid, rng) || {};
      const act = sim.botAction?.(pid, rng);
      if (act) sim.action(pid, act);
    }
    sim.step(TICK, inputs);
    sim.fx.length = 0;
    steps++;
  }
  return sim;
}

test('el desempate existe en el registro', () => assert.ok(byId(TIEBREAK_GAME)));
test('ids únicos y metadatos completos', () => {
  assert.equal(new Set(MINIGAMES.map((m) => m.id)).size, MINIGAMES.length);
  for (const m of MINIGAMES) {
    for (const k of ['id', 'name', 'icon', 'desc', 'controls', 'duration', 'createSim', 'loadView']) assert.ok(m[k], `${m.id}.${k}`);
  }
});

for (const def of MINIGAMES) {
  test(`${def.id}: termina con bots y clasifica a todos`, () => {
    const pids = [0, 1, 2, 3];
    const sim = runWithBots(def, 42, pids, def.duration + 10);
    assert.ok(sim.done, 'debe terminar antes del tiempo máximo');
    assert.ok(sim.t <= def.duration + 1, `duración ${sim.t}`);
    const res = sim.results();
    assert.deepEqual(res.map((r) => r.pid).sort(), pids);
    assert.equal(res[0].rank, 1);
    for (let i = 1; i < res.length; i++) assert.ok(res[i].rank >= res[i - 1].rank);
  });

  test(`${def.id}: misma semilla = mismo resultado`, () => {
    const a = runWithBots(def, 777, [0, 1, 2], def.duration + 10).results();
    const b = runWithBots(def, 777, [0, 1, 2], def.duration + 10).results();
    assert.deepEqual(a, b);
  });

  test(`${def.id}: instantánea JSON aplicable en un invitado`, () => {
    const host = runWithBots(def, 5, [0, 1], 3);
    const guest = def.createSim(5, [0, 1], {});
    const snap = JSON.parse(JSON.stringify(host.snapshot()));
    assert.ok(Array.isArray(snap) && Array.isArray(snap[0]) && Array.isArray(snap[1]));
    guest.applySnapshot(snap, 1);
    assert.ok(Math.abs(guest.t - host.t) < 0.5);
    assert.equal(typeof guest.hud(1), 'string');
  });

  test(`${def.id}: jugador desconectado no rompe el minijuego`, () => {
    const sim = def.createSim(9, [0, 1, 2], {});
    sim.dropPlayer(2);
    const rng = makeRng(1);
    for (let i = 0; i < (def.duration + 5) / TICK && !sim.done; i++) {
      const inputs = { 0: sim.botInput(0, rng) || {}, 1: sim.botInput(1, rng) || {} };
      for (const pid of [0, 1]) { const a = sim.botAction?.(pid, rng); if (a) sim.action(pid, a); }
      sim.step(TICK, inputs);
    }
    assert.ok(sim.done);
    assert.equal(sim.results().length, 3);
  });
}

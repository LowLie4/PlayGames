import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trilerosPlan, cupLayoutAt, createSim, PH, TRI_ROUNDS } from '../js/minigames/trileros.js';
import { TICK } from '../js/minigames/common.js';

test('misma semilla = misma mezcla de vasos', () => {
  assert.deepEqual(trilerosPlan(123), trilerosPlan(123));
  assert.notDeepEqual(trilerosPlan(123), trilerosPlan(124));
});

test('la dificultad sube: más vasos, más cruces y más rápido', () => {
  const plan = trilerosPlan(1);
  for (let i = 1; i < plan.length; i++) {
    assert.ok(plan[i].cups >= plan[i - 1].cups);
    assert.ok(plan[i].swaps.length > plan[i - 1].swaps.length);
    assert.ok(plan[i].dur < plan[i - 1].dur);
    assert.ok(plan[i].total / plan[i].swaps.length < plan[i - 1].total / plan[i - 1].swaps.length);
  }
  assert.equal(plan.length, TRI_ROUNDS.length);
});

test('la animación termina donde dice el plan', () => {
  for (let s = 0; s < 50; s++) {
    for (const r of trilerosPlan(s)) {
      const end = cupLayoutAt(r, r.total + 1);
      assert.equal(end[r.ball].x, r.ballSlot);
      const xs = end.map((p) => p.x).sort();
      assert.deepEqual(xs, [...Array(r.cups).keys()]);
    }
  }
});

test('acertar suma punto y el más rápido desempata', () => {
  const sim = createSim(99, [0, 1, 2]);
  let guard = 0;
  while (!sim.done && guard++ < 10000) {
    if (sim.ph === PH.CHOOSE) {
      const r = sim.round;
      if (sim.phT > 0.1) sim.action(0, { k: 'pick', slot: r.ballSlot });
      if (sim.phT > 1) sim.action(1, { k: 'pick', slot: r.ballSlot });
      if (sim.phT > 0.5) sim.action(2, { k: 'pick', slot: (r.ballSlot + 1) % r.cups });
    }
    sim.step(TICK, {});
  }
  const res = sim.results();
  const N = TRI_ROUNDS.length;
  assert.deepEqual(res.map((e) => [e.pid, e.score, e.rank]), [[0, N, 1], [1, N, 2], [2, 0, 3]]);
});

test('elegir solo vale una vez y solo en la fase de elegir', () => {
  const sim = createSim(5, [0]);
  sim.action(0, { k: 'pick', slot: 0 });
  assert.equal(sim.P[0].choice, -1);
  while (sim.ph !== PH.CHOOSE) sim.step(TICK, {});
  sim.action(0, { k: 'pick', slot: 1 });
  sim.action(0, { k: 'pick', slot: 2 });
  assert.equal(sim.P[0].choice, 1);
});

test('la elección de los demás es secreta en la instantánea hasta revelar', () => {
  const sim = createSim(5, [0, 1]);
  while (sim.ph !== PH.CHOOSE) sim.step(TICK, {});
  sim.action(0, { k: 'pick', slot: 1 });
  const snap = sim.snapshot();
  assert.equal(snap[1][0][0], 1);
  assert.equal(snap[1][0][1], -1);
});

test('las últimas rondas tienen cruces dobles y fintas, y las fintas no cambian nada', () => {
  let dobles = 0, fintas = 0;
  for (let s = 0; s < 30; s++) {
    for (const r of trilerosPlan(s).slice(2)) {
      for (const st of r.swaps) { if (st.pairs.length > 1) dobles++; if (st.fake) fintas++; }
      // a mitad de una finta los vasos no han llegado a cruzarse
      const f = r.swaps.find((st) => st.fake);
      if (f) {
        const before = cupLayoutAt(r, f.t0 - 1e-6), after = cupLayoutAt(r, f.t0 + f.d + 1e-6);
        assert.deepEqual(after.map((p) => Math.round(p.x * 1000) / 1000), before.map((p) => Math.round(p.x)));
      }
    }
  }
  assert.ok(dobles > 50 && fintas > 20, `dobles ${dobles}, fintas ${fintas}`);
});

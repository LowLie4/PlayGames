// Reglas concretas de los minijuegos de la versión 0.4.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TICK } from '../js/minigames/common.js';
import secuencia, { PH as SQ, SQ_START, SQ_BONUS, litAt, showTime } from '../js/minigames/secuencia.js';
import lluvia, { LL_LIVES } from '../js/minigames/lluvia.js';
import pintura, { cellOf, PI_SPLASH_CD } from '../js/minigames/pintura.js';
import patata from '../js/minigames/patata.js';
import ovejas, { ovejasPlan, animalX, isGrazing, pointsFor, PH as OV } from '../js/minigames/ovejas.js';
import intruso, { PH as IN } from '../js/minigames/intruso.js';
import globos, { balloonPos } from '../js/minigames/globos.js';
import ritmo, { judge } from '../js/minigames/ritmo.js';

const run = (sim, secs, inputs = {}) => { for (let i = 0; i < secs / TICK && !sim.done; i++) { sim.step(TICK, inputs); sim.fx.length = 0; } };

test('secuencia: la muestra enciende cada paso una vez y un fallo te quita solo esa ronda', () => {
  const sim = secuencia.createSim(3, [0, 1]);
  const seen = new Set();
  for (let t = 0; t < showTime(0); t += 0.01) { const k = litAt(0, t); if (k >= 0) seen.add(k); }
  assert.equal(seen.size, SQ_START);
  run(sim, showTime(0) + 0.05);
  assert.equal(sim.ph, SQ.INPUT);
  for (let i = 0; i < SQ_START; i++) sim.action(0, { k: 'in', ri: 0, pad: sim.seq[i] });
  assert.ok(sim.P[0].done && sim.P[0].score === SQ_START + SQ_BONUS);
  sim.action(1, { k: 'in', ri: 0, pad: (sim.seq[0] + 1) % 4 });
  assert.ok(sim.P[1].out);
  sim.action(1, { k: 'in', ri: 0, pad: sim.seq[0] }); // ya no cuenta
  assert.equal(sim.P[1].score, 0);
  run(sim, 6);
  assert.equal(sim.ri, 1);
  assert.ok(!sim.P[1].out, 'en la ronda siguiente vuelve a jugar');
});

test('lluvia: quien está bajo un impacto pierde una vida y queda invulnerable un rato', () => {
  const sim = lluvia.createSim(8, [0, 1]);
  const d = sim.drops[0];
  Object.assign(sim.P[0], { x: d.x, z: d.z });
  Object.assign(sim.P[1], { x: -d.x * 0.1 + (d.x > 0 ? -7 : 7), z: 0 });
  run(sim, d.t + 0.01);
  assert.equal(sim.P[0].lives, LL_LIVES - 1);
  assert.ok(sim.P[0].inv > 0);
});

test('pintura: pisar pinta tu casilla y el chapuzón pinta alrededor con recarga', () => {
  const sim = pintura.createSim(2, [0, 1]);
  sim.P[0].cd = 0;
  run(sim, 0.05);
  const c = cellOf(sim.P[0].x, sim.P[0].z);
  assert.equal(sim.grid[c], 1);
  const before = sim.P[0].cells;
  sim.P[0].cd = 0;
  sim.step(TICK, { 0: { aPress: true } });
  assert.ok(sim.P[0].cells > before + 10, `${before} → ${sim.P[0].cells}`);
  assert.ok(sim.P[0].cd > PI_SPLASH_CD - 0.1);
});

test('patata: se pasa al tocar, no se devuelve al instante y al estallar elimina a quien la lleva', () => {
  const sim = patata.createSim(4, [0, 1, 2]);
  run(sim, 1.3);
  assert.ok(sim.holder >= 0);
  const h = sim.holder, other = [0, 1, 2].find((p) => p !== h);
  const third = [0, 1, 2].find((p) => p !== h && p !== other);
  sim.P[third].x = 6; sim.P[third].z = 0;
  sim.passCd = 0;
  Object.assign(sim.P[h], { x: 0, z: 0, vx: 0, vz: 0 });
  Object.assign(sim.P[other], { x: 0.8, z: 0, vx: 0, vz: 0 });
  sim.step(TICK, {});
  assert.equal(sim.holder, other);
  sim.passCd = 0;
  sim.step(TICK, {});
  assert.equal(sim.holder, other, 'no se devuelve enseguida');
  sim.fuse = 0.001;
  sim.step(TICK, {});
  assert.ok(sim.P[other].out);
  assert.equal(sim.holder, -1);
});

test('ovejas: la respuesta es el número de animales pedidos y todos salen antes de responder', () => {
  for (const seed of [1, 2, 3, 4]) {
    for (const r of ovejasPlan(seed)) {
      assert.equal(r.animals.filter((a) => a.sp === r.target).length, r.answer);
      for (const a of r.animals) assert.equal(animalX(a, r.watch), null);
    }
  }
  assert.deepEqual([pointsFor(7, 7), pointsFor(8, 7), pointsFor(5, 7), pointsFor(4, 7), pointsFor(1, 7)], [5, 3, 2, 1, 0]);
  const sim = ovejas.createSim(1, [0, 1]);
  run(sim, sim.round.watch + 0.05);
  assert.equal(sim.ph, OV.ANSWER);
  sim.action(0, { k: 'ans', ri: 0, n: sim.round.answer });
  sim.action(1, { k: 'ans', ri: 0, n: sim.round.answer + 1 });
  run(sim, 0.6);
  assert.deepEqual([sim.P[0].score, sim.P[1].score], [5, 3]);
});

test('ovejas: oleadas, animales que pastan, despistes que se parecen y alguna pregunta sorpresa', () => {
  let sorpresas = 0, pastan = 0, dosLados = 0, objetivos = new Set();
  for (let seed = 0; seed < 40; seed++) {
    const plan = ovejasPlan(seed);
    plan.forEach((r, ri) => {
      assert.ok(r.waves.length >= 3);
      objetivos.add(r.target);
      if (r.surprise) { sorpresas++; assert.equal(ri, 2); }
      if (new Set(r.animals.map((a) => a.dir)).size > 1) dosLados++;
      for (const a of r.animals) {
        if (a.pd < 0) continue;
        pastan++;
        // mientras pasta no se mueve
        const t0 = a.t + a.pd / a.v + 0.01;
        assert.ok(isGrazing(a, t0));
        assert.equal(animalX(a, t0), animalX(a, t0 + a.pt * 0.8));
      }
    });
  }
  assert.ok(sorpresas > 5 && pastan > 50 && dosLados > 40 && objetivos.size >= 4, `${sorpresas} ${pastan} ${dosLados} ${objetivos.size}`);
});

test('intruso: el primero en encontrarlo gana más y fallar te deja sin ronda', () => {
  const sim = intruso.createSim(6, [0, 1, 2]);
  const odd = sim.round.odd;
  sim.action(1, { k: 'pick', ri: 0, cell: odd });
  sim.action(0, { k: 'pick', ri: 0, cell: odd });
  sim.action(2, { k: 'pick', ri: 0, cell: (odd + 1) % 9 });
  sim.action(2, { k: 'pick', ri: 0, cell: odd });
  assert.deepEqual([sim.P[1].score, sim.P[0].score, sim.P[2].score], [5, 4, 0]);
  sim.step(TICK, {});
  assert.equal(sim.ph, IN.REVEAL);
});

test('globos: disparar a un globo lo revienta una sola vez; los enfadados restan', () => {
  const sim = globos.createSim(9, [0, 1]);
  run(sim, 6);
  const b = sim.plan.find((x) => x.kind === 0 && balloonPos(x, sim.t));
  const pos = balloonPos(b, sim.t);
  sim.action(0, { k: 'shot', x: pos.x, y: pos.y });
  sim.P[1].cd = 0;
  sim.action(1, { k: 'shot', x: pos.x, y: pos.y });
  assert.equal(sim.popped.get(b.id), 0);
  assert.equal(sim.P[0].score, 1);
  assert.equal(sim.P[1].score, 0);
  sim.P[0].score = 5;
  run(sim, 8);
  const bomb = sim.plan.find((x) => x.kind === 2 && balloonPos(x, sim.t) && !sim.popped.has(x.id));
  if (bomb) {
    const bp = balloonPos(bomb, sim.t);
    sim.P[0].cd = 0;
    sim.action(0, { k: 'shot', x: bp.x, y: bp.y });
    assert.equal(sim.P[0].score, 2);
  }
});

test('ritmo: perfecto/bien/fallo y una nota no puntúa dos veces', () => {
  assert.deepEqual([judge(0.05), judge(-0.1), judge(0.2)], [3, 1, 0]);
  const sim = ritmo.createSim(5, [0]);
  sim.action(0, { k: 'hit', i: 0, err: 30 });
  sim.action(0, { k: 'hit', i: 0, err: 30 });
  sim.action(0, { k: 'hit', i: 1, err: 120 });
  assert.equal(sim.P[0].score, 4);
  sim.action(0, { k: 'air' });
  assert.equal(sim.P[0].score, 3);
  assert.equal(sim.P[0].combo, 0);
});

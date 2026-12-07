// Reglas concretas de los minijuegos de la versión 0.5.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TICK } from '../js/minigames/common.js';
import pesca, { ST, FISH, BITE_WIN, attempt, markerAt } from '../js/minigames/pesca.js';
import estatuas, { OWL, ES_START, ES_GOAL, ES_PENALTY, ES_LAST, owlPlan, owlAt } from '../js/minigames/estatuas.js';
import topos, { MOLES, toposPlan, holePos } from '../js/minigames/topos.js';
import petanca, { PH as PT, PT_AIM, petancaPlan, throwX, PT_LINE } from '../js/minigames/petanca.js';
import linterna, { linternaMaze, linternaKeys, bfs, cellPos, cellOf, isWall, collideWalls, LI_W, LI_H, STARTS, LI_DAZZLE } from '../js/minigames/linterna.js';
import { MINIGAMES } from '../js/minigames/index.js';

const run = (sim, secs, inputs = {}) => { for (let i = 0; i < secs / TICK && !sim.done; i++) { sim.step(TICK, inputs); sim.fx.length = 0; } };

test('el registro conserva los índices y añade los nuevos al final', () => {
  assert.deepEqual(MINIGAMES.slice(14, 19).map((m) => m.id), ['pesca', 'estatuas', 'topos', 'petanca', 'linterna']);
  assert.equal(MINIGAMES[13].id, 'ritmo');
});

// ---------- Pesca ----------
/** Busca a qué segundos de REEL la marca cae dentro de la zona del golpe h. */
function goodAt(cur, h) {
  const f = FISH[cur.fish];
  for (let t = 0; t < 5; t += 0.005) if (Math.abs(markerAt(cur.fish, cur.phase, t) - cur.zones[h]) <= f.zone / 2 * 0.9) return t;
  return -1;
}
function badAt(cur, h) {
  const f = FISH[cur.fish];
  for (let t = 0; t < 5; t += 0.005) if (Math.abs(markerAt(cur.fish, cur.phase, t) - cur.zones[h]) > f.zone) return t;
  return -1;
}

test('pesca: el intento es determinista y lanzar, enganchar y recoger da los puntos del pez', () => {
  assert.deepEqual(attempt(7, 0, 3), attempt(7, 0, 3));
  const sim = pesca.createSim(7, [0]);
  const p = sim.P[0];
  sim.action(0, { k: 'a', n: 0, st: ST.IDLE, at: 0 });
  assert.equal(p.st, ST.WAIT);
  sim.action(0, { k: 'a', n: 0, st: ST.WAIT, at: p.cur.bite + 0.3 }); // pulsa 0,3 s después de hundirse
  assert.equal(p.st, ST.REEL);
  const f = FISH[p.cur.fish];
  for (let h = 0; h < f.hits; h++) sim.action(0, { k: 'a', n: 0, st: ST.REEL, at: goodAt(p.cur, h) });
  assert.equal(p.st, ST.CATCH);
  assert.equal(p.score, f.pts);
});

test('pesca: tirar antes de que pique asusta al pez y fallar la barra rompe el sedal', () => {
  const sim = pesca.createSim(9, [0]);
  const p = sim.P[0];
  sim.action(0, { k: 'a', n: 0, st: ST.IDLE, at: 0 });
  sim.action(0, { k: 'a', n: 0, st: ST.WAIT, at: p.cur.bite - 0.4 });
  assert.equal(p.st, ST.FAIL);
  run(sim, 1.2);
  assert.equal(p.n, 1);
  sim.action(0, { k: 'a', n: 1, st: ST.IDLE, at: 0 });
  sim.action(0, { k: 'a', n: 1, st: ST.WAIT, at: p.cur.bite + BITE_WIN + 0.1 }); // tarde
  assert.equal(p.st, ST.FAIL);
  run(sim, 1.2);
  sim.action(0, { k: 'a', n: 2, st: ST.IDLE, at: 0 });
  sim.action(0, { k: 'a', n: 2, st: ST.WAIT, at: p.cur.bite + 0.2 });
  sim.action(0, { k: 'a', n: 2, st: ST.REEL, at: badAt(p.cur, 0) });
  assert.equal(p.st, ST.FAIL);
  assert.equal(p.score, 0);
});

test('pesca: una pulsación que llega tarde por la red aún engancha', () => {
  const sim = pesca.createSim(4, [0]);
  const p = sim.P[0];
  sim.action(0, { k: 'a', n: 0, st: ST.IDLE, at: 0 });
  run(sim, p.cur.bite + BITE_WIN + 0.4); // el anfitrión ya lo dio por escapado
  assert.equal(p.st, ST.FAIL);
  sim.action(0, { k: 'a', n: 0, st: ST.BITE, at: 0.4 });
  assert.equal(p.st, ST.REEL);
});

// ---------- Estatuas ----------
test('estatuas: el búho empieza dormido y tiene giros, vigilancia y amagos', () => {
  const plan = owlPlan(3);
  assert.equal(owlAt(plan, 0).s, OWL.SLEEP);
  const kinds = new Set(plan.map((g) => g.s));
  for (const k of [OWL.SLEEP, OWL.TURN, OWL.WATCH, OWL.FAKE]) assert.ok(kinds.has(k), `falta el estado ${k}`);
  for (let i = 0; i < plan.length; i++) if (plan[i].s === OWL.WATCH) assert.equal(plan[i - 1].s, OWL.TURN);
});

test('estatuas: moverse mientras mira te manda atrás; quieto no pasa nada', () => {
  const plan = owlPlan(5);
  const w = plan.find((g) => g.s === OWL.WATCH);
  const sim = estatuas.createSim(5, [0, 1]);
  // Hasta justo antes de que mire: el 0 corre, el 1 corre y frena a tiempo
  while (sim.t < w.t0 - 0.9) sim.step(TICK, { 0: { my: -1 }, 1: { my: -1 } });
  while (sim.t < w.t0 + 0.5) sim.step(TICK, { 0: { my: -1 }, 1: {} });
  assert.equal(sim.P[0].caught, 1);
  assert.equal(sim.P[1].caught, 0);
  assert.ok(sim.P[0].z > sim.P[1].z + ES_PENALTY - 3);
});

test('estatuas: cuando llega el primero quedan unos segundos y se clasifica por orden', () => {
  const sim = estatuas.createSim(8, [0, 1]);
  sim.P[0].z = ES_GOAL + 0.01; sim.P[0].vz = -2;
  sim.step(TICK, { 0: { my: -1 }, 1: {} });
  assert.ok(sim.P[0].done);
  assert.ok(Math.abs(sim.endAt - (sim.t + ES_LAST)) < 0.01);
  run(sim, ES_LAST + 1);
  assert.ok(sim.done);
  const r = sim.results();
  assert.equal(r[0].pid, 0);
  assert.ok(sim.P[1].z <= ES_START);
});

// ---------- Topos ----------
test('topos: el plan nunca pone dos topos a la vez en el mismo agujero', () => {
  const plan = toposPlan(11);
  assert.ok(plan.length > 40);
  for (const a of plan) for (const b of plan) {
    if (a.id < b.id && a.hole === b.hole) assert.ok(b.t >= a.t + a.up, `solapan ${a.id} y ${b.id}`);
  }
  assert.ok(plan.some((m) => m.kind === 1) && plan.some((m) => m.kind === 3));
});

function moleSim(kind) {
  const sim = topos.createSim(2, [0, 1]);
  const m = sim.plan.find((x) => x.kind === kind);
  run(sim, m.t + 0.05);
  const [x, z] = holePos(m.hole);
  for (const pid of [0, 1]) Object.assign(sim.P[pid], { x, z: z + 0.9, vx: 0, vz: 0, face: Math.PI });
  sim.P[1].x = 30; // el 1 lejos
  return { sim, m };
}

test('topos: con casco hacen falta dos golpes y el primero que acierta se lo lleva', () => {
  const { sim, m } = moleSim(1);
  sim.step(TICK, { 0: { aPress: true } });
  assert.equal(sim.P[0].score, 0);
  run(sim, 0.45);
  sim.step(TICK, { 0: { aPress: true } });
  assert.equal(sim.P[0].score, MOLES[1].pts);
  assert.equal(sim.state.get(m.id).by, 0);
});

test('topos: la bomba resta y aturde', () => {
  const { sim } = moleSim(3);
  sim.P[0].score = 5;
  sim.step(TICK, { 0: { aPress: true } });
  assert.equal(sim.P[0].score, 2);
  assert.ok(sim.P[0].stun > 1);
});

// ---------- Petanca ----------
test('petanca: tres rondas con rocas a partir de la segunda', () => {
  const plan = petancaPlan(6);
  assert.equal(plan.length, 3);
  assert.deepEqual(plan.map((r) => r.rocks.length), [0, 1, 2]);
});

test('petanca: la bola más cercana al boliche se lleva 5 y el resto menos', () => {
  const sim = petanca.createSim(6, [0, 1]);
  const j = sim.jack;
  // El 0 lanza justo hacia el boliche con la fuerza adecuada; el 1, flojo
  const x0 = throwX(0, 2);
  const ang = Math.atan2(j.x - x0, PT_LINE - j.z);
  const d = Math.hypot(j.x - x0, PT_LINE - j.z) - 0.65;
  const pow = (Math.sqrt(2 * 7 * d) - 4) / 12;
  sim.action(0, { k: 'throw', ri: 0, ang, pow });
  sim.action(1, { k: 'throw', ri: 0, ang: 0, pow: 0 });
  sim.action(1, { k: 'throw', ri: 0, ang: 0.5, pow: 1 }); // solo vale el primero
  assert.equal(sim.P[1].pow, 0);
  run(sim, 1);
  assert.equal(sim.ph, PT.ROLL);
  while (sim.ph === PT.ROLL) sim.step(TICK, {});
  assert.equal(sim.ph, PT.SCORE);
  assert.equal(sim.P[0].last, 5);
  assert.equal(sim.P[1].last, 3);
});

test('petanca: quien no lanza a tiempo se queda sin bola esa ronda', () => {
  const sim = petanca.createSim(1, [0, 1]);
  sim.action(0, { k: 'throw', ri: 0, ang: 0, pow: 0.5 });
  run(sim, PT_AIM + 0.1);
  assert.equal(sim.ph, PT.ROLL);
  assert.equal(sim.P[1].ball, null);
  sim.action(1, { k: 'throw', ri: 0, ang: 0, pow: 0.5 }); // ya no vale
  assert.equal(sim.P[1].thrown, false);
});

// ---------- Linterna ----------
test('linterna: el laberinto conecta todas las salidas y todas las llaves', () => {
  for (const seed of [1, 2, 3, 99]) {
    const g = linternaMaze(seed);
    const d = bfs(g, STARTS[0][0], STARTS[0][1]);
    for (const [x, y] of STARTS) assert.ok(d[y * LI_W + x] >= 0, `salida ${x},${y} aislada`);
    for (const k of linternaKeys(seed, g)) { assert.ok(!isWall(g, k.x, k.y)); assert.ok(d[k.y * LI_W + k.x] >= 0); }
    // borde cerrado
    for (let x = 0; x < LI_W; x++) assert.ok(isWall(g, x, 0) && isWall(g, x, LI_H - 1));
  }
});

test('linterna: los muros no se atraviesan', () => {
  const g = linternaMaze(1);
  const p = { x: 0, z: 0, vx: 0, vz: 0 };
  // Buscar un pasillo con muro a la derecha y empujar contra él
  let found = false;
  for (let y = 1; y < LI_H - 1 && !found; y++) for (let x = 1; x < LI_W - 1 && !found; x++) {
    if (isWall(g, x, y) || !isWall(g, x + 1, y)) continue;
    [p.x, p.z] = cellPos(x, y);
    for (let i = 0; i < 120; i++) { p.x += 0.1; p.vx = 6; collideWalls(g, p); }
    assert.deepEqual(cellOf(p.x, p.z), [x, y]);
    found = true;
  }
  assert.ok(found);
});

test('linterna: coger una llave suma (la dorada 3) y aparece la siguiente', () => {
  const sim = linterna.createSim(5, [0, 1]);
  const first = sim.active();
  assert.equal(first.length, 3);
  const k = first[1];
  [sim.P[0].x, sim.P[0].z] = cellPos(sim.keys[k].x, sim.keys[k].y);
  sim.step(TICK, {});
  assert.equal(sim.taken[k], 0);
  assert.equal(sim.P[0].score, sim.keys[k].gold ? 3 : 1);
  assert.deepEqual(sim.active(), [first[0], first[2], 3]);
});

test('linterna: el destello deslumbra a quien tienes delante y tiene recarga', () => {
  const sim = linterna.createSim(5, [0, 1]);
  const [x, z] = cellPos(STARTS[0][0], STARTS[0][1]);
  Object.assign(sim.P[0], { x, z, face: Math.PI / 2 });
  Object.assign(sim.P[1], { x: x + 1.5, z });
  sim.step(TICK, { 0: { aPress: true } });
  assert.ok(sim.P[1].dazzle > LI_DAZZLE - 0.1);
  assert.ok(sim.P[0].cd > 0);
  sim.P[1].dazzle = 0;
  sim.step(TICK, { 0: { aPress: true } });
  assert.equal(sim.P[1].dazzle, 0);
});

// Reglas concretas de los minijuegos de la versión 0.8.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TICK } from '../js/minigames/common.js';
import { MINIGAMES } from '../js/minigames/index.js';
import comba, { combaPlan, ropeAngle, AIR, LATE, CO_LIVES } from '../js/minigames/comba.js';
import { makeTeams, carretillasTrack, CR_LEN } from '../js/minigames/carretillas.js';
import { pendulosPlan, bladeAt, hits, PIV_Y, ARM } from '../js/minigames/pendulos.js';
import { createQuizSim } from '../js/minigames/quiz.js';
import { quienfaltaPlan, TYPE } from '../js/minigames/quienfalta.js';
import { sombrasPlan, FEAT } from '../js/minigames/sombras.js';
import reloj, { roundPoints, PH as RPH, READY as R_READY } from '../js/minigames/reloj.js';
import tarta, { knifeAt, pieces, accuracy, PH as TPH, READY as T_READY, LAG as T_LAG } from '../js/minigames/tarta.js';
import subasta, { subastaPlan, KINDS, PH as SPH, SHOW, COINS, BID_OPEN, BID_RESET } from '../js/minigames/subasta.js';
import torre, { collapseFrom, torrePlan, turnsPer, craneAt, PH as TOPH, BASE_W, PTS } from '../js/minigames/torre.js';

const run = (sim, secs, inputs = {}) => { for (let i = 0; i < secs / TICK && !sim.done; i++) { sim.step(TICK, inputs); sim.fx.length = 0; } };
const runUntil = (sim, cond, max = 60) => { for (let i = 0; i < max / TICK && !cond() && !sim.done; i++) { sim.step(TICK, {}); sim.fx.length = 0; } };

test('el registro añade los nueve juegos nuevos al final', () => {
  assert.deepEqual(MINIGAMES.slice(22, 31).map((m) => m.id), ['comba', 'carretillas', 'pendulos', 'quienfalta', 'sombras', 'reloj', 'tarta', 'subasta', 'torre']);
});

// ---------- Comba ----------
test('comba: la cuerda pasa por el suelo en cada tramo y los tramos encadenan', () => {
  const plan = combaPlan(3);
  for (let k = 1; k < plan.length; k++) assert.equal(plan[k].t0, plan[k - 1].t1);
  const g = plan[2];
  assert.ok(Math.abs(Math.cos(ropeAngle(plan, g.t0)) - 1) < 1e-6);
});

test('comba: saltar a tiempo salva, quedarse quieto quita vida y un pelín tarde aún vale', () => {
  const sim = comba.createSim(4, [0, 1, 2]);
  const T = sim.plan[0].t0;
  runUntil(sim, () => sim.t >= T - AIR / 2);
  sim.action(0, { k: 'jump', t: sim.t });
  runUntil(sim, () => sim.t >= T + LATE * 0.5);
  sim.action(2, { k: 'jump', t: sim.t });
  run(sim, 0.4);
  assert.equal(sim.P[0].cleared, 1);
  assert.equal(sim.P[0].lives, CO_LIVES);
  assert.equal(sim.P[1].lives, CO_LIVES - 1);
  assert.equal(sim.P[2].cleared, 1);
});

// ---------- Carretillas ----------
test('carretillas: parejas de dos y, si sobra uno, va solo', () => {
  const t = makeTeams(1, [0, 1, 2, 3, 4]);
  assert.deepEqual(t.map((x) => x.length), [2, 2, 1]);
  assert.deepEqual(t.flat().sort(), [0, 1, 2, 3, 4]);
  const obs = carretillasTrack(1);
  assert.ok(obs.length > 8 && obs.every((o) => o.z > 0 && o.z < CR_LEN));
});

// ---------- Péndulos ----------
test('péndulos: el hacha abajo golpea en el centro y arriba no', () => {
  const pd = pendulosPlan(2)[0];
  // Busca un instante con el hacha en el centro (th ≈ 0)
  let tc = 0;
  for (let t = 0; t < 5; t += 0.001) if (Math.abs(bladeAt(pd, t).th) < 0.01) { tc = t; break; }
  assert.ok(Math.abs(bladeAt(pd, tc).by - (PIV_Y - ARM)) < 0.01);
  assert.ok(hits(pd, 0, pd.z, tc));
  assert.ok(!hits(pd, 0, pd.z + 3, tc));
  assert.ok(!hits(pd, 2.8, pd.z, tc));
});

// ---------- Preguntas (¿Quién falta? y Sombras) ----------
test('quiz: el primero que acierta gana más, y fallar te deja fuera de la ronda', () => {
  const plan = [{ ans: 2, n: 4, phases: [1, 10, 1] }, { ans: 0, n: 4, phases: [1, 10, 1] }];
  const sim = createQuizSim([0, 1, 2], plan, { askPh: 1, bot: () => ({ acc: 1, t0: 1, t1: 2 }) });
  run(sim, 1.05);
  sim.action(1, { k: 'pick', ri: 0, c: 2 });
  sim.action(0, { k: 'pick', ri: 0, c: 1 });
  sim.action(0, { k: 'pick', ri: 0, c: 2 }); // ya está bloqueado
  sim.action(2, { k: 'pick', ri: 0, c: 2 });
  assert.equal(sim.P[1].score, 5);
  assert.equal(sim.P[2].score, 4);
  assert.equal(sim.P[0].score, 0);
  assert.ok(sim.P[0].lock);
});

test('¿quién falta?: la respuesta está entre las opciones y alterna falta / cambio', () => {
  for (const seed of [1, 2, 3]) {
    const plan = quienfaltaPlan(seed);
    plan.forEach((r, i) => {
      assert.ok(r.ans >= 0 && r.ans < r.n);
      if (i) assert.notEqual(r.type, plan[i - 1].type);
      if (r.type === TYPE.FALTA) {
        assert.equal(r.after.length, r.k - 1);
        const k = (f) => `${f.an}|${f.col}|${f.hat}`;
        assert.equal(k(r.opts[r.ans]), k(r.figs[r.target]));
        assert.ok(!r.after.some((f) => k(f) === k(r.figs[r.target])));
      } else assert.notDeepEqual(r.after[r.target], r.figs[r.target]);
    });
  }
});

test('sombras: cuatro figuras distintas y la buena es la de la sombra', () => {
  for (const seed of [1, 2, 3]) {
    for (const r of sombrasPlan(seed)) {
      assert.equal(r.opts.length, 4);
      assert.equal(r.opts[r.ans], r.fig);
      assert.equal(new Set(r.opts.map((o) => JSON.stringify(o))).size, 4);
      for (const o of r.opts) for (const k of Object.keys(FEAT)) assert.ok(o[k] >= 0 && o[k] < FEAT[k]);
    }
  }
});

// ---------- Para el reloj ----------
test('reloj: puntos por cercanía, empates iguales y extra por clavarlo', () => {
  assert.deepEqual(roundPoints({ 0: 0.3, 1: 0.01, 2: 0.3, 3: -1 }), { 1: 7, 0: 4, 2: 4 });
});

test('reloj: el anfitrión no acepta paradas del futuro', () => {
  const sim = reloj.createSim(1, [0]);
  run(sim, R_READY + 1);
  assert.equal(sim.ph, RPH.RUN);
  const now = sim.value();
  sim.action(0, { k: 'stop', ri: 0, v: now + 5 });
  assert.ok(sim.P[0].v <= now + 1e-9);
});

// ---------- Cortar la tarta ----------
test('tarta: el cuchillo va y viene, y la precisión premia trozos iguales', () => {
  const r = { speed: 1, off: 0 };
  assert.equal(knifeAt(r, 0.25), 0.25);
  assert.equal(knifeAt(r, 1.25), 0.75);
  assert.deepEqual(pieces([0.5]), [0.5, 0.5]);
  assert.equal(accuracy([0.5], 2), 100);
  assert.equal(accuracy([1 / 3, 2 / 3], 3), 100);
  assert.equal(accuracy([], 3), 0);
  assert.ok(accuracy([0.6], 2) < accuracy([0.52], 2));
});

test('tarta: los cortes se limitan a k-1 y el tiempo del corte se acota', () => {
  const sim = tarta.createSim(2, [0]);
  run(sim, T_READY + 1);
  assert.equal(sim.ph, TPH.CUT);
  sim.action(0, { k: 'cut', ri: 0, u: sim.phT - 5 }); // demasiado en el pasado: se acota a LAG
  assert.equal(sim.P[0].cuts.length, 1);
  assert.equal(sim.P[0].cuts[0], Math.round(knifeAt(sim.round, sim.phT - T_LAG) * 1000) / 1000);
  sim.action(0, { k: 'cut', ri: 0, u: sim.phT });
  assert.equal(sim.P[0].cuts.length, 1); // la primera ronda solo tiene un corte
  sim.step(TICK, {});
  assert.equal(sim.ph, TPH.REVEAL);
});

// ---------- Subasta ----------
test('subasta: cada lote sale de su tipo y hay de todos', () => {
  const plan = subastaPlan(7);
  assert.equal(plan.length, 6);
  for (const l of plan) assert.ok(KINDS[l.kind].vals.includes(l.value));
  for (let k = 0; k < KINDS.length; k++) assert.ok(plan.some((l) => l.kind === k));
});

test('subasta: pujas relativas, sin pujar contra uno mismo ni sin monedas; el ganador paga', () => {
  const sim = subasta.createSim(3, [0, 1]);
  run(sim, SHOW + 0.1);
  assert.equal(sim.ph, SPH.BID);
  sim.action(0, { k: 'bid', li: 0, d: 1 });
  sim.action(0, { k: 'bid', li: 0, d: 3 }); // ya va ganando
  assert.equal(sim.price, 1);
  sim.action(1, { k: 'bid', li: 0, d: 3 });
  assert.equal(sim.price, 4);
  assert.equal(sim.leader, 1);
  sim.P[0].coins = 4;
  sim.action(0, { k: 'bid', li: 0, d: 1 }); // 5 > 4 monedas
  assert.equal(sim.leader, 1);
  assert.ok(sim.end >= sim.phT + BID_RESET - 1e-9 && sim.end >= BID_OPEN);
  runUntil(sim, () => sim.ph === SPH.OPEN, 20);
  assert.equal(sim.P[1].coins, COINS - 4);
  assert.equal(sim.P[1].pts, sim.plan[0].value);
  assert.equal(sim.results().find((e) => e.pid === 1).score, COINS - 4 + sim.plan[0].value);
});

// ---------- Torre ----------
test('torre: el centro de masas decide desde dónde se derrumba', () => {
  assert.equal(collapseFrom([{ x: 0, w: 2 }, { x: 0.5, w: 2 }]), -1);
  assert.equal(collapseFrom([{ x: 0, w: 2 }, { x: 1.2, w: 2 }]), 1); // la de arriba se sale
  // Cada una sobre la anterior, pero el conjunto vuelca desde la primera
  assert.equal(collapseFrom([{ x: 0, w: 2 }, { x: 0.9, w: 2 }, { x: 1.8, w: 2 }, { x: 2.7, w: 2 }]), 1);
  assert.equal(collapseFrom([{ x: BASE_W / 2 + 0.1, w: 2 }]), 0);
});

test('torre: turnos por jugador y la grúa se queda en su recorrido', () => {
  assert.equal(torrePlan(1, 3).length, 3 * turnsPer(3));
  assert.equal(turnsPer(2), 6);
  const turn = torrePlan(1, 1)[0];
  for (let u = 0; u < 10; u += 0.1) assert.ok(Math.abs(craneAt(turn, 3, u)) <= 2.8 + 1e-9);
});

test('torre: clavada suma 3, tirar tu caja resta 1 y solo juega quien tiene el turno', () => {
  const sim = torre.createSim(5, [0, 1]);
  const first = sim.turnPid, other = 1 - first;
  sim.action(other, { k: 'drop', ti: 0, u: 0 });
  assert.equal(sim.ph, TOPH.AIM);
  // Espera a que la grúa pase por el centro y suelta
  let prev = sim.crane();
  runUntil(sim, () => { const x = sim.crane(); const c = prev * x <= 0; prev = x; return c; }, 6);
  sim.action(first, { k: 'drop', ti: 0, u: sim.phT });
  assert.equal(sim.tower.length, 1);
  assert.equal(sim.P[first].score, PTS.BOX + PTS.PERFECT);
  runUntil(sim, () => sim.ph === TOPH.AIM, 5);
  assert.equal(sim.turnPid, other);
  // Lejos del todo: se cae solo su caja
  runUntil(sim, () => Math.abs(sim.crane()) > 2.6, 6);
  sim.action(other, { k: 'drop', ti: 1, u: sim.phT });
  assert.equal(sim.tower.length, 1);
  assert.equal(sim.P[other].score, PTS.MISS);
});

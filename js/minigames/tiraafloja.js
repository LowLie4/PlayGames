// TIRA Y AFLOJA — dos equipos tiran de una cuerda sobre un charco de barro. Solo cuenta tirar al
// ritmo del tambor: [A] dentro de la ventana del pulso mueve la cuerda hacia tu equipo; fuera de ritmo
// no cuenta y tropiezas un momento. Al mejor de 3 rondas; el equipo pequeño no sale perjudicado
// (cada tirón vale 1/tamaño del equipo).
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, syncTime, r3 } from './common.js';

export const TA_WIN = 3; // la cuerda gana al llegar a ±3
export const TA_STEP = 0.7; // lo que mueve un tirón bueno de un equipo completo (se divide entre su tamaño)
export const TA_ROUNDS = 3; // al mejor de 3
export const TA_READY = 3; // pausa antes de cada ronda
export const TA_ROUND_T = 20; // tiempo máximo de una ronda
export const TA_END = 2.5; // marcador al acabar la ronda
export const TA_DURATION = TA_ROUNDS * (TA_READY + TA_ROUND_T + TA_END) + 1;
export const BEAT0 = 0.8; // primer pulso tras empezar la ronda
export const BEAT_WIN = 0.12; // ventana del pulso (±)
export const STUMBLE = 0.4; // tropiezo por pulsar fuera de ritmo
export const LAG = 0.35; // margen hacia atrás que se acepta por la latencia
export const PH = { READY: 0, PLAY: 1, END: 2, OVER: 3 };

/** Periodo del tambor en la ronda r (acelera). */
export const period = (r) => [0.62, 0.55, 0.48][Math.min(r, 2)];

/** Equipos: reparto alternando sobre un orden sorteado con la semilla. */
export function makeTeams(seed, pids) {
  const order = makeRng(mixSeed(seed, 'tiraafloja')).shuffle(pids.slice());
  const t = {};
  order.forEach((pid, i) => { t[pid] = i % 2; });
  return t;
}

/** Pulso más cercano a un instante de ronda u: {k, off}. */
export function beatAt(r, u) {
  const per = period(r);
  const k = Math.round((u - BEAT0) / per);
  return { k, off: u - (BEAT0 + k * per) };
}

export function createSim(seed, pids) {
  const team = makeTeams(seed, pids);
  const size = [0, 1].map((t) => Math.max(1, pids.filter((p) => team[p] === t).length));
  const P = {};
  for (const pid of pids) P[pid] = { pid, team: team[pid], pulls: 0, stunUntil: -1, lastBeat: -1, connected: true };
  const list = pids.map((p) => P[p]);
  const solo = pids.length < 2; // práctica en solitario: se juega igual, sin rival
  const bothTeams = () => [0, 1].every((t) => list.some((p) => p.team === t && p.connected));
  const sim = {
    t: 0, done: false, pids, P, team, size, fx: [], remote: false,
    round: 0, ph: PH.READY, phT: 0, rope: 0, wins: [0, 0], roundT0: TA_READY, lastWinner: -1,
    /** Tiempo de ronda (desde que empezó a sonar el tambor). */
    get u() { return sim.ph === PH.PLAY ? sim.t - sim.roundT0 : 0; },
    step(dt) {
      if (sim.done) return;
      sim.t += dt;
      sim.phT += dt;
      if (sim.remote) return;
      if (sim.ph === PH.READY && sim.phT >= TA_READY) {
        go(PH.PLAY);
        sim.roundT0 = r3(sim.t);
      } else if (sim.ph === PH.PLAY) {
        if (Math.abs(sim.rope) >= TA_WIN) endRound(sim.rope < 0 ? 0 : 1);
        else if (sim.phT >= TA_ROUND_T) endRound(sim.rope < 0 ? 0 : sim.rope > 0 ? 1 : -1);
        else if (!solo && !bothTeams()) {
          // Un equipo se ha quedado sin nadie: gana el otro
          const alive = list.find((p) => p.connected);
          endRound(alive ? alive.team : -1);
        }
      } else if (sim.ph === PH.END && sim.phT >= TA_END) {
        if (sim.wins[0] >= 2 || sim.wins[1] >= 2 || sim.round + 1 >= TA_ROUNDS || (!solo && !bothTeams())) {
          sim.ph = PH.OVER;
          sim.done = true;
          return;
        }
        sim.round++;
        sim.rope = 0;
        for (const p of list) { p.lastBeat = -1; p.stunUntil = -1; }
        go(PH.READY);
      }
    },
    /** data = {k:'pull', t: instante que veía el jugador al pulsar} */
    action(pid, data) {
      const p = P[pid];
      if (!p || !p.connected || data?.k !== 'pull' || sim.ph !== PH.PLAY) return;
      const now = sim.t;
      const t = Number.isFinite(+data.t) ? +data.t : now;
      if (t < now - LAG || t > now + 0.05) return; // demasiado antiguo (o del futuro): no vale
      const tt = Math.min(t, now);
      const u = tt - sim.roundT0;
      if (u < 0) return;
      if (tt < p.stunUntil) return; // aún tropezando
      const { k, off } = beatAt(sim.round, u);
      if (k >= 0 && Math.abs(off) <= BEAT_WIN) {
        if (p.lastBeat === k) return; // un tirón por pulso
        p.lastBeat = k;
        p.pulls++;
        sim.rope = r3(clamp(sim.rope + (p.team ? 1 : -1) * TA_STEP / size[p.team], -TA_WIN, TA_WIN));
        sim.fx.push({ k: 'good', pid, team: p.team, perfect: Math.abs(off) < 0.05 });
      } else {
        p.stunUntil = r3(tt + STUMBLE);
        sim.fx.push({ k: 'miss', pid });
      }
    },
    results() {
      return rankEntries(list.map((p) => ({ pid: p.pid, score: p.connected ? sim.wins[p.team] * 1000 + p.pulls : -1, tie: p.pulls })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.round, sim.ph, r3(sim.phT), sim.rope, sim.wins[0], sim.wins[1], sim.roundT0, sim.lastWinner],
        list.map((p) => [p.team, p.pulls, r3(Math.max(0, p.stunUntil - sim.t)), p.connected ? 1 : 0, p.lastBeat]),
      ];
    },
    applySnapshot(s, selfPid) {
      const [h, rows] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      const phChange = h[2] !== sim.round || h[3] !== sim.ph;
      if (phChange && h[3] === PH.END) sim.fx.push({ k: 'round', winner: h[9] });
      if (phChange && h[3] === PH.PLAY) sim.fx.push({ k: 'start' });
      sim.round = h[2]; sim.ph = h[3]; sim.phT = h[4]; sim.rope = h[5];
      sim.wins = [h[6], h[7]]; sim.roundT0 = h[8]; sim.lastWinner = h[9];
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        if (p.pid !== selfPid) {
          if (row[1] > p.pulls) sim.fx.push({ k: 'good', pid: p.pid, team: p.team });
          else if (row[2] > 0.2 && p.stunUntil < sim.t) sim.fx.push({ k: 'miss', pid: p.pid });
        }
        p.pulls = Math.max(p.pid === selfPid ? p.pulls : 0, row[1]);
        if (p.pid !== selfPid || row[2] > 0) p.stunUntil = r3(sim.t + row[2]);
        p.connected = !!row[3];
        p.lastBeat = Math.max(p.pid === selfPid ? p.lastBeat : -1, row[4]);
      });
    },
    botAction(pid, rng) {
      const p = P[pid];
      if (sim.ph !== PH.PLAY || !p.connected) { p.plan = null; return null; }
      p.skill ??= rng.range(0.4, 0.95);
      const per = period(sim.round);
      if (p.plan == null || p.plan.round !== sim.round) {
        const k = Math.max(0, beatAt(sim.round, sim.u).k + 1);
        p.plan = { round: sim.round, k, at: 0 };
        p.plan.at = sim.roundT0 + BEAT0 + k * per + rng.range(-1, 1) * ((1 - p.skill) * 0.22 + 0.03);
      }
      if (sim.t < p.plan.at) return null;
      const k = p.plan.k + (rng.chance(0.12) ? 2 : 1); // a veces se salta un pulso
      p.plan = { round: sim.round, k, at: sim.roundT0 + BEAT0 + k * per + rng.range(-1, 1) * ((1 - p.skill) * 0.22 + 0.03) };
      return { k: 'pull', t: sim.t };
    },
    botInput() { return {}; },
    dropPlayer(pid) { if (P[pid]) P[pid].connected = false; },
    hud(pid) {
      const p = P[pid];
      const r = `Ronda ${sim.round + 1}`;
      if (!p) return `🪢 ${r} · ${sim.wins[0]} - ${sim.wins[1]}`;
      const mine = sim.wins[p.team], theirs = sim.wins[1 - p.team];
      const tail = sim.ph === PH.PLAY ? (p.stunUntil > sim.t ? ' · ¡tropiezo!' : ' · ¡al ritmo!') : sim.ph === PH.READY ? ' · ¡preparados!' : '';
      return `🪢 ${r} · Tu equipo ${mine} - ${theirs}${tail}`;
    },
  };
  function go(ph) {
    sim.ph = ph;
    sim.phT = 0;
    sim.fx.push({ k: ph === PH.PLAY ? 'start' : 'phase', ph });
  }
  function endRound(winner) {
    if (winner >= 0) sim.wins[winner]++;
    sim.lastWinner = winner;
    go(PH.END);
    sim.fx.push({ k: 'round', winner });
  }
  return sim;
}

export default {
  id: 'tiraafloja',
  name: 'Tira y afloja',
  icon: '🪢',
  kind: 'Equipos',
  desc: 'Dos equipos tiran de una cuerda sobre un charco de barro. Pulsa [A] justo al ritmo del tambor para tirar; si pulsas fuera de ritmo no cuenta y tropiezas. Al mejor de 3 rondas, ¡y el tambor acelera!',
  controls: { move: false, mouse: true, a: 'Tirar', tap: 'Toca A al ritmo', keys: 'Pulsa [A] al ritmo del tambor (o haz [CLIC])' },
  duration: TA_DURATION,
  showTimer: false,
  resultLabel: (e) => {
    if (e.score < 0) return 'Se fue';
    const w = Math.floor(e.score / 1000), t = e.score % 1000;
    return `${w >= 2 ? '🏆 ' : ''}${w} ${w === 1 ? 'ronda' : 'rondas'} · ${t} ${t === 1 ? 'tirón' : 'tirones'}`;
  },
  createSim,
  loadView: () => import('./tiraafloja.view.js'),
};

// RELEVOS — dos equipos corren una carrera de relevos con vallas. El corredor con el testigo acelera
// alternando ← → (cada zancada empuja) y salta las vallas con [A]. En la zona de relevo, el siguiente
// de su equipo pulsa [A] para coger el testigo: dentro de la zona sale lanzado; si se adelanta,
// tropieza y pierde tiempo; si se duerme, el corredor se queda esperando en la línea.
// Los dos equipos corren los mismos tramos: en el equipo pequeño alguien repite tramo.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, syncTime, r3 } from './common.js';

export const RL_LEN = 200; // metros de carrera
export const RL_READY = 3; // cuenta atrás
export const RL_RACE = 46; // tope de carrera
export const RL_GRACE = 6; // segundos que le quedan al otro equipo cuando llega el primero
export const RL_END = 2.5; // celebración antes de acabar
export const RL_DURATION = RL_READY + RL_RACE + RL_END + 1;
export const ZONE = 7; // metros de zona de relevo antes de la línea
export const PERFECT = 2.5; // a menos de esto de la línea, relevo perfecto
export const STRIDE = 1.25; // empujón por zancada (alternar ← →)
export const DRAG = 0.75; // frenado por segundo (proporcional)
export const VMAX = 10.5;
export const JOG = 3; // trote mínimo si mantienes una dirección
export const JUMP_T = 0.5; // tiempo en el aire
export const CRASH_T = 0.7; // tropiezo al tirar una valla
export const FALSE_T = 1; // castigo por salir antes de tiempo
export const WAIT_MAX = 1.5; // si el siguiente no coge el testigo, se lo dan igual
export const AUTO_V = 5.5; // velocidad del testigo si su corredor se ha ido
export const PH = { READY: 0, RACE: 1, END: 2 };
export const Q = { NONE: 0, PERFECT: 1, GOOD: 2, LATE: 3 };

/** Equipos: alternando sobre un orden sorteado con la semilla. */
export function makeTeams(seed, pids) {
  const order = makeRng(mixSeed(seed, 'relevos')).shuffle(pids.slice());
  const t = {};
  order.forEach((pid, i) => { t[pid] = i % 2; });
  return t;
}

/**
 * Reparto de tramos: los dos equipos corren el mismo número de tramos (el del equipo grande);
 * en el pequeño, los primeros repiten. Devuelve {legs, order:[[pid...],[pid...]]}.
 */
export function legPlan(team, pids) {
  const members = [0, 1].map((t) => pids.filter((p) => team[p] === t));
  const legs = Math.max(1, ...members.map((m) => m.length));
  const order = members.map((m) => (m.length ? Array.from({ length: legs }, (_, i) => m[i % m.length]) : []));
  return { legs, order };
}

/** Vallas (las mismas en las dos calles): lejos de la salida, la meta y las zonas de relevo. */
export function hurdlePlan(seed, legs) {
  const rng = makeRng(mixSeed(seed, 'relevos-vallas'));
  const leg = RL_LEN / legs;
  const out = [];
  let x = 14 + rng.range(0, 6);
  while (x < RL_LEN - 10) {
    const k = Math.floor(x / leg);
    const h = (k + 1) * leg; // línea de relevo de este tramo
    const free = k === legs - 1 || x < h - ZONE - 3 || x > h + 4;
    const nearStart = x - k * leg < 4 && k > 0;
    if (free && !nearStart) out.push(r3(x));
    x += rng.range(13, 21);
  }
  return out;
}

export function createSim(seed, pids) {
  const team = makeTeams(seed, pids);
  const { legs, order } = legPlan(team, pids);
  const leg = RL_LEN / legs;
  const hurdles = hurdlePlan(seed, legs);
  const P = {};
  for (const pid of pids) P[pid] = { pid, team: team[pid], pts: 0, falseT: 0, connected: true, lastSign: 0, hurdles: 0 };
  const list = pids.map((p) => P[p]);
  const T = [0, 1].map((t) => ({
    t, li: 0, x: 0, v: 0, jumpT: 0, stunT: 0, waitT: 0, doneT: -1, knocked: 0, q: Q.NONE, active: order[t].length > 0,
  }));
  const sim = {
    t: 0, done: false, pids, P, team, legs, leg, order, hurdles, T, fx: [], remote: false,
    ph: PH.READY, phT: 0, winner: -1, firstT: -1,
    runner(t) { return order[t][T[t].li]; },
    receiver(t) { return T[t].li + 1 < legs ? order[t][T[t].li + 1] : -1; },
    step(dt, inputs = {}) {
      if (sim.done) return;
      sim.t += dt;
      sim.phT += dt;
      if (sim.remote) {
        // Estimación entre instantáneas: el testigo sigue a su velocidad
        if (sim.ph === PH.RACE) for (const tm of T) if (tm.doneT < 0 && tm.active) tm.x = Math.min(RL_LEN, tm.x + tm.v * dt);
        return;
      }
      if (sim.ph === PH.READY) {
        if (sim.phT >= RL_READY) go(PH.RACE);
        return;
      }
      if (sim.ph === PH.END) {
        if (sim.phT >= RL_END) sim.done = true;
        return;
      }
      for (const p of list) p.falseT = Math.max(0, p.falseT - dt);
      for (const tm of T) if (tm.active && tm.doneT < 0) runTeam(tm, dt, inputs);
      const live = T.filter((tm) => tm.active);
      const allDone = live.every((tm) => tm.doneT >= 0);
      if (allDone || sim.phT >= RL_RACE || (sim.firstT >= 0 && sim.t - sim.firstT >= RL_GRACE)) finish();
    },
    action() {},
    results() {
      return rankEntries(list.map((p) => ({
        pid: p.pid,
        score: p.connected ? (sim.winner === p.team ? 20 : 0) + p.pts : -1,
        tie: p.pts,
        won: sim.winner === p.team,
      })));
    },
    snapshot() {
      return [
        [r3(sim.t), sim.done ? 1 : 0, sim.ph, r3(sim.phT), sim.winner, r3(sim.firstT)],
        T.map((tm) => [tm.li, r3(tm.x), r3(tm.v), r3(tm.jumpT), r3(tm.stunT), r3(tm.waitT), r3(tm.doneT), tm.knocked, tm.q]),
        list.map((p) => [p.pts, r3(p.falseT), p.connected ? 1 : 0, p.hurdles]),
      ];
    },
    applySnapshot(s) {
      const [h, teams, rows] = s;
      sim.remote = true;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      if (h[2] !== sim.ph) {
        if (h[2] === PH.RACE) sim.fx.push({ k: 'go' });
        if (h[2] === PH.END) sim.fx.push({ k: 'end', winner: h[4] });
      }
      sim.ph = h[2]; sim.phT = h[3]; sim.winner = h[4]; sim.firstT = h[5];
      teams.forEach((row, i) => {
        const tm = T[i];
        if (!tm) return;
        if (row[0] !== tm.li) sim.fx.push({ k: 'pass', team: i, q: row[8], from: order[i][tm.li], to: order[i][row[0]] });
        if ((row[7] & ~tm.knocked) !== 0) sim.fx.push({ k: 'crash', team: i, pid: order[i][row[0]] });
        if (row[6] >= 0 && tm.doneT < 0) sim.fx.push({ k: 'finish', team: i });
        [tm.li, tm.x, tm.v, tm.jumpT, tm.stunT, tm.waitT, tm.doneT, tm.knocked, tm.q] = row;
      });
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        if (row[1] > 0.5 && p.falseT <= 0) sim.fx.push({ k: 'false', pid: p.pid });
        [p.pts, p.falseT] = row;
        p.connected = !!row[2];
        p.hurdles = row[3];
      });
    },
    botInput(pid, rng) {
      const p = P[pid];
      if (sim.ph !== PH.RACE || !p.connected) return {};
      p.bot ??= { rate: rng.range(4.5, 7.5), next: 0, sign: 1, react: rng.range(0.15, 0.6) };
      const b = p.bot;
      const tm = T[p.team];
      if (tm.doneT >= 0) return {};
      if (sim.runner(p.team) === pid) {
        // Zancadas a su ritmo (con algo de irregularidad)
        if (sim.t >= b.next) { b.sign = -b.sign; b.next = sim.t + 1 / (b.rate * rng.range(0.75, 1.2)); }
        const nh = hurdles.find((h) => h > tm.x);
        const d = nh == null ? 99 : nh - tm.x;
        // Para cada valla decide de antemano si la calcula bien (a veces salta antes de tiempo o tarde)
        if (nh != null && b.h !== nh) { b.h = nh; b.err = rng.chance(0.18) ? rng.pick([6.5, -99]) : rng.range(-0.4, 0.4); }
        const want = Math.max(0.6, tm.v * JUMP_T * 0.45) + (b.err || 0);
        const jump = tm.jumpT <= 0 && d < want && d > 0.05;
        return { mx: b.sign, my: 0, aPress: jump };
      }
      if (sim.receiver(p.team) === pid && sim.runner(p.team) !== pid) {
        const hline = (tm.li + 1) * leg;
        const d = hline - tm.x;
        // A veces se adelanta, a veces se duerme
        b.plan ??= rng.chance(0.12) ? ZONE + rng.range(1, 4) : rng.chance(0.15) ? -rng.range(0.2, 1.2) : rng.range(0.5, ZONE - 1);
        const go = b.plan >= 0 ? d <= b.plan : tm.waitT >= -b.plan;
        if (go && p.falseT <= 0) { b.plan = null; return { aPress: true }; }
        return {};
      }
      return {};
    },
    dropPlayer(pid) { if (P[pid]) P[pid].connected = false; },
    hud(pid) {
      const p = P[pid];
      if (sim.ph === PH.READY) return '🏃 ¡Preparados!';
      const fmt = (tm) => `${Math.round((tm.x / RL_LEN) * 100)}%`;
      if (!p || !T[p.team].active) return `🏃 Naranja ${fmt(T[0])} · Morado ${fmt(T[1])}`;
      const tm = T[p.team], rival = T[1 - p.team];
      const head = `🏃 Tramo ${Math.min(tm.li + 1, legs)}/${legs} · ${fmt(tm)}${rival.active ? ` (rival ${fmt(rival)})` : ''}`;
      if (sim.ph === PH.END) return `${head} · ${sim.winner === p.team ? '¡Ganáis!' : sim.winner < 0 ? 'Empate' : 'Gana el rival'}`;
      if (tm.doneT >= 0) return `${head} · ¡en meta!`;
      if (sim.runner(p.team) === pid) return `${head} · ¡llevas el testigo!`;
      if (sim.receiver(p.team) === pid) return `${head} · ${p.falseT > 0 ? '¡te adelantaste!' : 'prepárate: [A] en la zona'}`;
      return head;
    },
  };

  function go(ph) {
    sim.ph = ph;
    sim.phT = 0;
    if (ph === PH.RACE) sim.fx.push({ k: 'go' });
  }
  function finish() {
    const live = T.filter((tm) => tm.active);
    const done = live.filter((tm) => tm.doneT >= 0).sort((a, b) => a.doneT - b.doneT);
    if (done.length) sim.winner = done.length > 1 && done[0].doneT === done[1].doneT ? -1 : done[0].t;
    else {
      const s = live.slice().sort((a, b) => b.li * 1000 + b.x - (a.li * 1000 + a.x));
      sim.winner = s.length > 1 && s[0].x === s[1].x ? -1 : s[0]?.t ?? -1;
    }
    sim.ph = PH.END;
    sim.phT = 0;
    sim.fx.push({ k: 'end', winner: sim.winner });
  }
  function pass(tm, q) {
    const from = sim.runner(tm.t);
    tm.li++;
    tm.q = q;
    tm.waitT = 0;
    tm.jumpT = 0;
    const to = sim.runner(tm.t);
    const bonus = q === Q.PERFECT ? 3 : q === Q.GOOD ? 1 : 0;
    if (bonus && P[from]) P[from].pts += bonus;
    if (bonus && P[to] && to !== from) P[to].pts += bonus;
    tm.v = q === Q.PERFECT ? Math.max(tm.v, 7) : q === Q.GOOD ? Math.max(tm.v * 0.85, 5) : 1.5;
    sim.fx.push({ k: 'pass', team: tm.t, q, from, to });
  }
  function runTeam(tm, dt, inputs) {
    const pid = sim.runner(tm.t);
    const p = P[pid];
    const inp = (p && inputs[pid]) || {};
    const hline = (tm.li + 1) * leg;
    const last = tm.li >= legs - 1;
    tm.jumpT = Math.max(0, tm.jumpT - dt);
    // Relevo: el siguiente pulsa [A]
    if (!last) {
      const li0 = tm.li;
      const rid = sim.receiver(tm.t);
      const r = P[rid];
      if (rid === pid) {
        // Repite el mismo corredor: sigue sin parar
        if (tm.x >= hline) { pass(tm, Q.NONE); tm.v = Math.max(tm.v, 4); }
      } else if (!r || !r.connected) {
        if (tm.x >= hline) pass(tm, Q.GOOD);
      } else if ((inputs[rid] || {}).aPress && r.falseT <= 0) {
        const d = hline - tm.x;
        if (d > ZONE) {
          r.falseT = FALSE_T;
          sim.fx.push({ k: 'false', pid: rid });
        } else pass(tm, tm.waitT > 0 ? Q.LATE : d <= PERFECT ? Q.PERFECT : Q.GOOD);
      } else if (tm.waitT >= WAIT_MAX) pass(tm, Q.LATE);
      if (tm.li !== li0) return; // ya ha cambiado de corredor este tick
    }
    if (tm.stunT > 0) {
      tm.stunT = Math.max(0, tm.stunT - dt);
      tm.v = 0;
      return;
    }
    if (!p || !p.connected) tm.v = AUTO_V;
    else {
      const mx = inp.mx || 0;
      const sign = mx > 0.5 ? 1 : mx < -0.5 ? -1 : 0;
      if (sign && sign !== p.lastSign) {
        if (p.lastSign !== 0) tm.v = Math.min(VMAX, tm.v + STRIDE);
        p.lastSign = sign;
      }
      tm.v *= Math.exp(-DRAG * dt);
      if ((mx || inp.my) && tm.v < JOG) tm.v = JOG;
      if (inp.aPress && tm.jumpT <= 0) { tm.jumpT = JUMP_T; sim.fx.push({ k: 'jump', team: tm.t, pid }); }
    }
    const x0 = tm.x;
    let x1 = x0 + tm.v * dt;
    // ¿Cruza una valla?
    for (let i = 0; i < hurdles.length; i++) {
      const h = hurdles[i];
      if (x0 < h && x1 >= h) {
        if (tm.jumpT > 0 || !p?.connected) {
          if (p) { p.hurdles++; p.pts += 1; }
        } else {
          tm.knocked |= 1 << i;
          tm.stunT = CRASH_T;
          tm.v = 0;
          x1 = h;
          sim.fx.push({ k: 'crash', team: tm.t, pid });
        }
        break;
      }
    }
    // En la línea de relevo, espera al siguiente
    if (!last && x1 >= hline) {
      x1 = hline;
      tm.v = 0;
      tm.waitT += dt;
    }
    tm.x = r3(x1);
    if (last && tm.x >= RL_LEN) {
      tm.x = RL_LEN;
      tm.doneT = r3(sim.t);
      if (sim.firstT < 0) sim.firstT = sim.t;
      if (p) p.pts += 2;
      sim.fx.push({ k: 'finish', team: tm.t });
    }
  }
  return sim;
}

export default {
  id: 'relevos',
  name: 'Relevos',
  icon: '🏃',
  kind: 'Equipos',
  desc: 'Carrera de relevos por equipos con vallas. Con el testigo, alterna ← → rápido para correr y salta las vallas con [A]. Si eres el siguiente, pulsa [A] cuando tu compañero entre en la zona amarilla: si te adelantas, tropiezas. ¡Gana el primer equipo en llegar!',
  controls: { move: true, a: 'Saltar / coger', tap: 'Mueve a izquierda y derecha', keys: 'Alterna ← → para correr · [A] salta y coge el testigo' },
  duration: RL_DURATION,
  showTimer: false,
  resultLabel: (e) => (e.score < 0 ? 'Se fue' : `${e.won ? '🏆 ' : ''}${e.score} puntos`),
  createSim,
  loadView: () => import('./relevos.view.js'),
};

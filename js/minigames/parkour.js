// PARKOUR — carrera lateral de obstáculos generada con la semilla compartida:
// huecos, escaleras, plataformas móviles, ascensores, martillos, pistones y trampolines.
// Los jugadores son "fantasmas" entre sí (no chocan) para que sea justo. Gana quien llegue antes.
import { makeRng, mixSeed } from '../rng.js';
import { rankEntries } from '../points.js';
import { clamp, r3, syncTime, reconcile } from './common.js';

export const PK_DURATION = 60;
const HW = 0.35, HH = 1.1; // medio ancho y alto del jugador
const GRAV = 32, JUMP = 12.5, RUN = 7.5, BOUNCE = 18;
const SEGMENTS = ['huecos', 'escalera', 'movil', 'ascensor', 'martillos', 'pistones', 'trampolin'];

/**
 * Genera el circuito. Cajas: {id, x0, x1, top, h, ax, ay, w, ph, kind}
 * (ax/ay = amplitud del movimiento en x/y, w = velocidad angular, ph = fase).
 */
export function buildCourse(seed) {
  const rng = makeRng(mixSeed(seed, 'parkour'));
  const boxes = [], hammers = [], checkpoints = [];
  let x = 6, y = 0;
  const box = (x0, x1, top, extra = {}) => { const b = { id: boxes.length, x0, x1, top, h: extra.h ?? 1.2, ax: 0, ay: 0, w: 0, ph: 0, kind: 'plat', ...extra }; boxes.push(b); return b; };
  box(-6, 6, 0, { h: 3 });
  checkpoints.push({ x: -3, y: 0 });
  const order = rng.shuffle(SEGMENTS);
  order.push(rng.pick(['huecos', 'martillos', 'pistones']));
  for (const seg of order) {
    checkpoints.push({ x: x - 1.5, y });
    switch (seg) {
      case 'huecos':
        for (let i = 0; i < 3; i++) {
          const gap = rng.range(2.2, 3.4), w = rng.range(2.4, 3.6);
          const ny = clamp(y + rng.range(-1, 1.4), -1, 4);
          box(x + gap, x + gap + w, ny);
          x += gap + w; y = ny;
        }
        break;
      case 'escalera':
        for (let i = 0; i < 4; i++) { box(x, x + 2, y + 1); x += 2; y += 1; }
        box(x + 2, x + 6, y - 1.5); x += 6; y -= 1.5;
        break;
      case 'movil': {
        const span = rng.range(7, 9);
        box(x + span / 2 - 1.5, x + span / 2 + 1.5, y, { ax: span / 2 - 1.8, w: rng.range(1.1, 1.6), ph: rng.range(0, 6.28), kind: 'move', h: 0.6 });
        box(x + span, x + span + 4, y);
        x += span + 4;
        break;
      }
      case 'ascensor':
        box(x + 1, x + 3.5, y, { ay: 2.2, w: rng.range(1.2, 1.7), ph: rng.range(0, 6.28), kind: 'move', h: 0.6, base: y + 2.2 });
        boxes[boxes.length - 1].top = y + 2.2;
        box(x + 4.6, x + 9, y + 4, { h: 0.7 });
        x += 9; y += 4;
        box(x + 1.5, x + 5.5, y - 2.5); x += 5.5; y -= 2.5;
        break;
      case 'martillos': {
        const len = 12;
        box(x, x + len, y);
        for (let i = 0; i < 2; i++) {
          hammers.push({ px: x + 3.5 + i * 5, py: y + 5.2, len: 3.6, amp: 1.05, w: rng.range(1.8, 2.5), ph: rng.range(0, 6.28), r: 0.75 });
        }
        x += len;
        break;
      }
      case 'pistones': {
        const len = 13;
        box(x, x + len, y);
        for (let i = 0; i < 3; i++) {
          // Bloque que sube y baja desde el suelo
          box(x + 3 + i * 3.5, x + 4 + i * 3.5, y + 1.1, { ay: 1.1, w: rng.range(1.6, 2.4), ph: rng.range(0, 6.28), kind: 'piston', h: 2.2 });
        }
        x += len;
        break;
      }
      case 'trampolin': {
        box(x, x + 3, y);
        box(x + 3, x + 4.2, y + 0.1, { kind: 'bounce', h: 0.5 });
        box(x + 8.5, x + 12, y + 3.6);
        x += 12; y += 3.6;
        box(x + 2, x + 6, y - 3); x += 6; y -= 3;
        break;
      }
    }
  }
  const finishX = x + 3;
  box(x, x + 9, y, { kind: 'meta', h: 3 });
  return { boxes, hammers, checkpoints, finishX, finishY: y, length: finishX };
}

/** Posición de una caja (desplazamiento por su movimiento) en el instante t. */
export function boxAt(b, t) {
  const s = b.w ? Math.sin(b.w * t + b.ph) : 0;
  return { x0: b.x0 + b.ax * s, x1: b.x1 + b.ax * s, top: b.top + b.ay * s };
}

export function hammerAt(h, t) {
  const a = h.amp * Math.sin(h.w * t + h.ph);
  return { x: h.px + Math.sin(a) * h.len, y: h.py - Math.cos(a) * h.len, angle: a, vx: Math.cos(a) * h.len * h.amp * h.w * Math.cos(h.w * t + h.ph) };
}

export function createSim(seed, pids) {
  const course = buildCourse(seed);
  const P = {};
  pids.forEach((pid) => {
    P[pid] = { pid, x: -3, y: 0, vx: 0, vy: 0, ground: -1, coyote: 0, jumpBuf: 0, finished: false, finishT: -1, maxX: -3, cp: 0, deadT: 0, face: 1, connected: true, stunT: 0, botWait: 0 };
  });
  const list = pids.map((p) => P[p]);
  const sim = {
    t: 0, done: false, pids, P, fx: [], course,
    step(dt, inputs) {
      if (sim.done) return;
      const t0 = sim.t;
      sim.t += dt;
      for (const p of list) stepPlayer(p, (p.connected && inputs[p.pid]) || {}, dt, t0, sim.t);
      const racing = list.filter((p) => p.connected && !p.finished);
      if (racing.length === 0 || sim.t >= PK_DURATION) sim.done = true;
    },
    action() {},
    results() {
      return rankEntries(list.map((p) => ({ pid: p.pid, score: p.finished ? r3(1000 - p.finishT) : r3((Math.max(0, p.maxX) / course.length) * 100) })));
    },
    snapshot() {
      return [[r3(sim.t), sim.done ? 1 : 0], list.map((p) => [r3(p.x), r3(p.y), r3(p.vx), r3(p.vy), p.finished ? 1 : 0, p.finishT, r3(p.maxX), p.cp, r3(p.deadT), p.ground, p.face, p.connected ? 1 : 0, r3(p.stunT)])];
    },
    applySnapshot(s, selfPid) {
      const [h, rows] = s;
      syncTime(sim, h[0]);
      sim.done = !!h[1];
      rows.forEach((row, i) => {
        const p = list[i];
        if (!p) return;
        const wasFinished = p.finished;
        p.finished = !!row[4]; p.finishT = row[5]; p.maxX = Math.max(p.maxX, row[6]); p.cp = row[7]; p.connected = !!row[11];
        if (!wasFinished && p.finished) sim.fx.push({ k: 'finish', pid: p.pid });
        const remote = { x: row[0], y: row[1] };
        if (p.pid === selfPid) {
          if (row[8] > 0 && p.deadT <= 0) { p.deadT = row[8]; }
          if (p.deadT <= 0) reconcile(p, remote, ['x', 'y', null], { snap: 2.5, blend: 0.12 });
          return;
        }
        p.x = remote.x; p.y = remote.y; p.vx = row[2]; p.vy = row[3]; p.deadT = row[8]; p.ground = row[9]; p.face = row[10]; p.stunT = row[12];
      });
    },
    botInput(pid, rng) { return botInput(P[pid], rng); },
    dropPlayer(pid) { if (P[pid]) P[pid].connected = false; },
    hud(pid) {
      const p = P[pid];
      if (!p) return '';
      if (p.finished) return `¡Meta en ${p.finishT.toFixed(1)} s!`;
      const ahead = list.filter((o) => o !== p && (o.finished || o.x > p.x)).length;
      return `Posición ${ahead + 1}/${list.length} · ${Math.round((clamp(p.x, 0, course.length) / course.length) * 100)}%`;
    },
  };

  function solids(t) {
    return course.boxes.map((b) => ({ b, ...boxAt(b, t) }));
  }

  function stepPlayer(p, inp, dt, t0, t1) {
    if (p.finished) { p.vx *= 0.9; p.x += p.vx * dt; return; }
    if (p.deadT > 0) {
      p.deadT -= dt;
      if (p.deadT <= 0) {
        const cp = course.checkpoints[p.cp];
        Object.assign(p, { x: cp.x, y: cp.y + 0.5, vx: 0, vy: 0, ground: -1, stunT: 0 });
        sim.fx.push({ k: 'respawn', pid: p.pid });
      }
      return;
    }
    const now = solids(t1);
    // Arrastre de la plataforma sobre la que estamos
    if (p.ground >= 0) {
      const b = course.boxes[p.ground];
      const a = boxAt(b, t0), c = boxAt(b, t1);
      p.x += c.x0 - a.x0;
      p.y += c.top - a.top;
    }
    p.stunT = Math.max(0, p.stunT - dt);
    const mx = p.stunT > 0 ? 0 : clamp(inp.mx || 0, -1, 1);
    const onGround = p.ground >= 0;
    const acc = onGround ? 60 : 30;
    const target = mx * RUN;
    if (Math.abs(target - p.vx) < acc * dt) p.vx = target;
    else p.vx += Math.sign(target - p.vx) * acc * dt;
    if (Math.abs(mx) > 0.2) p.face = Math.sign(mx);
    p.coyote = onGround ? 0.1 : Math.max(0, p.coyote - dt);
    p.jumpBuf = inp.aPress ? 0.12 : Math.max(0, p.jumpBuf - dt);
    if (p.jumpBuf > 0 && p.coyote > 0 && p.stunT <= 0) {
      p.vy = JUMP; p.coyote = 0; p.jumpBuf = 0; p.ground = -1;
      sim.fx.push({ k: 'jump', pid: p.pid });
    }
    if (!inp.a && p.vy > 0 && inp.a !== undefined) p.vy -= GRAV * 0.9 * dt; // salto corto si sueltas
    p.vy = Math.max(-26, p.vy - GRAV * dt);
    // Eje X
    const px = p.x;
    p.x += p.vx * dt;
    for (const s of now) {
      if (p.y + HH <= s.top - s.b.h + 0.02 || p.y >= s.top - 0.02) continue;
      if (p.x + HW <= s.x0 || p.x - HW >= s.x1) continue;
      if (s.top - p.y <= 0.35 && p.vy <= 0.1) continue; // escalón bajo: se sube solo
      if (px + HW <= s.x0 + 0.05) { p.x = s.x0 - HW; p.vx = Math.min(0, p.vx); }
      else if (px - HW >= s.x1 - 0.05) { p.x = s.x1 + HW; p.vx = Math.max(0, p.vx); }
      else if (s.b.kind === 'piston' || s.b.kind === 'move') { p.x = p.vx >= 0 ? s.x0 - HW : s.x1 + HW; }
    }
    // Eje Y
    const py = p.y;
    p.y += p.vy * dt;
    p.ground = -1;
    for (const s of now) {
      if (p.x + HW <= s.x0 || p.x - HW >= s.x1) continue;
      const bottom = s.top - s.b.h;
      if (p.vy <= 0 && py >= s.top - 0.35 && p.y <= s.top) {
        p.y = s.top;
        if (s.b.kind === 'bounce') { p.vy = BOUNCE; sim.fx.push({ k: 'bounce', pid: p.pid }); }
        else { p.vy = 0; p.ground = s.b.id; }
      } else if (p.vy > 0 && py + HH <= bottom + 0.05 && p.y + HH > bottom) {
        p.y = bottom - HH; p.vy = 0;
      }
    }
    // Martillos
    for (const h of course.hammers) {
      const hp = hammerAt(h, t1);
      if (Math.hypot(hp.x - p.x, hp.y - (p.y + HH / 2)) < h.r + 0.5 && p.stunT <= 0) {
        const dir = Math.abs(hp.vx) > 0.5 ? Math.sign(hp.vx) : Math.sign(p.x - hp.x) || -1;
        p.vx = dir * 11; p.vy = 8; p.stunT = 0.45; p.ground = -1;
        sim.fx.push({ k: 'hit', pid: p.pid, x: p.x, y: p.y + 0.6 });
      }
    }
    // Puntos de control, caídas y meta
    while (p.cp + 1 < course.checkpoints.length && p.x > course.checkpoints[p.cp + 1].x + 1 && p.ground >= 0) p.cp++;
    p.maxX = Math.max(p.maxX, p.x);
    if (p.y < -9) { p.deadT = 0.9; sim.fx.push({ k: 'fall', pid: p.pid }); }
    if (p.x >= course.finishX && !p.finished) {
      p.finished = true; p.finishT = r3(sim.t);
      sim.fx.push({ k: 'finish', pid: p.pid });
    }
  }

  function groundAt(x, y, t) {
    for (const b of course.boxes) {
      const s = boxAt(b, t);
      if (x > s.x0 && x < s.x1 && s.top <= y + 0.3 && s.top > y - 3) return s;
    }
    return null;
  }

  function botInput(p, rng) {
    if (p.finished || p.deadT > 0) return { mx: 0, my: 0, a: false };
    if (p.botWait > 0) { p.botWait -= 1 / 60; return { mx: 0, my: 0, a: false }; }
    const t = sim.t;
    p.botSpeed ??= rng.range(0.8, 1);
    const inp = { mx: p.botSpeed, my: 0, a: true, aPress: false };
    if (p.ground < 0) return inp;
    // ¿Hay suelo justo delante?
    const ahead = groundAt(p.x + 0.9, p.y, t);
    // ¿Hay un muro (pistón o escalón) delante?
    let wall = false;
    for (const b of course.boxes) {
      const s = boxAt(b, t);
      if (p.x + 1.3 > s.x0 && p.x + 0.3 < s.x0 && s.top > p.y + 0.3 && s.top - b.h < p.y + HH) wall = true;
    }
    // Martillo cerca: esperar a veces
    for (const h of course.hammers) {
      const hp = hammerAt(h, t + 0.25);
      if (hp.x > p.x && hp.x - p.x < 2.4 && Math.abs(hp.y - p.y) < 2.5 && rng.chance(0.85)) return { mx: 0, my: 0, a: false };
    }
    if (wall) { inp.aPress = true; return inp; }
    if (!ahead) {
      // Al borde: saltar solo si hay algo alcanzable delante
      let reach = false;
      for (const b of course.boxes) {
        const s = boxAt(b, t + 0.45);
        if (s.x0 < p.x + 5 && s.x1 > p.x + 1.4 && s.top < p.y + 1.8 && s.top > p.y - 4) reach = true;
      }
      if (reach || rng.chance(0.01)) inp.aPress = true;
      else inp.mx = 0;
    }
    if (rng.chance(0.004)) p.botWait = rng.range(0.2, 0.7);
    return inp;
  }

  return sim;
}

export default {
  id: 'parkour',
  name: 'Parkour',
  icon: '🏃',
  kind: 'Habilidad',
  desc: 'Carrera de obstáculos: plataformas que se mueven, martillos y pistones. ¡Llega a la meta antes que nadie!',
  controls: { move: true, a: 'Saltar', keys: 'A/D o ←/→ para correr, ESPACIO para saltar (mantén para saltar más)' },
  duration: PK_DURATION,
  resultLabel: (e) => (e.score >= 900 ? `Meta en ${(1000 - e.score).toFixed(1)} s` : `Llegó al ${Math.round(e.score)} %`),
  createSim,
  loadView: () => import('./parkour.view.js'),
};

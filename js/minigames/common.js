// Utilidades compartidas por las simulaciones de minijuegos (lógica pura, sin Three.js).
//
// Interfaz de una simulación (la crea `def.createSim(seed, pids, opts)`):
//   sim.t, sim.done
//   sim.step(dt, inputs)          inputs[pid] = {mx, my, a, b, aPress, bPress}
//   sim.action(pid, data)         acciones discretas (elegir vaso, pulsar...)
//   sim.results()                 [{pid, score, tie?, rank}] ya clasificado
//   sim.snapshot()                [cabecera[], jugadores[][], extra] con índices fijos
//   sim.applySnapshot(s, selfPid) aplica la instantánea del anfitrión (con predicción propia)
//   sim.botInput(pid, rng)        input de un bot; opcional sim.botAction(pid, rng)
//   sim.dropPlayer(pid)           jugador desconectado
//   sim.hud(pid)                  texto corto para el HUD
//   sim.fx                        cola de efectos {k, pid, ...} que consume la vista
//
// Formato de instantáneas: arrays con índices fijos que SOLO CRECEN AL FINAL.

export const TICK = 1 / 60;
export const MAX_DT = 1 / 30;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const r3 = (v) => Math.round(v * 1000) / 1000;
export const smooth = (t) => t * t * (3 - 2 * t);

export function emptyInput() {
  return { mx: 0, my: 0, a: false, b: false, aPress: false, bPress: false };
}

/** Movimiento en plano XZ con aceleración, velocidad máxima y rozamiento. */
export function moveXZ(p, inp, dt, { accel = 30, max = 6, friction = 4 } = {}) {
  let mx = inp.mx || 0, mz = inp.my || 0;
  const m = Math.hypot(mx, mz);
  if (m > 1) { mx /= m; mz /= m; }
  p.vx += mx * accel * dt;
  p.vz += mz * accel * dt;
  const f = Math.max(0, 1 - friction * dt);
  p.vx *= f; p.vz *= f;
  const sp = Math.hypot(p.vx, p.vz);
  if (sp > max && m > 0.01) {
    // Solo limitamos la parte "voluntaria": los empujones pueden superar el máximo
    const k = Math.max(max / sp, 1 - 6 * dt);
    p.vx *= k; p.vz *= k;
  }
  if (m > 0.1) p.face = Math.atan2(mx, mz);
  p.x += p.vx * dt;
  p.z += p.vz * dt;
}

/**
 * Choques entre discos (jugadores vistos desde arriba). Devuelve pares que chocaron.
 * Cada p necesita {x, z, vx, vz} y opcionalmente `active` y `dashT`.
 */
export function collideDiscs(list, radius, { restitution = 0.8, dashBoost = 0 } = {}) {
  const hits = [];
  const d2 = radius * 2;
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (a.active === false) continue;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      if (b.active === false) continue;
      let nx = b.x - a.x, nz = b.z - a.z;
      let dist = Math.hypot(nx, nz);
      if (dist >= d2) continue;
      if (dist < 1e-4) { nx = 1; nz = 0; dist = 1e-4; } else { nx /= dist; nz /= dist; }
      const push = (d2 - dist) / 2;
      a.x -= nx * push; a.z -= nz * push;
      b.x += nx * push; b.z += nz * push;
      const rv = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
      if (rv < 0) {
        const j2 = (-(1 + restitution) * rv) / 2;
        a.vx -= j2 * nx; a.vz -= j2 * nz;
        b.vx += j2 * nx; b.vz += j2 * nz;
      }
      if (dashBoost) {
        if (a.dashT > 0) { b.vx += nx * dashBoost; b.vz += nz * dashBoost; }
        if (b.dashT > 0) { a.vx -= nx * dashBoost; a.vz -= nz * dashBoost; }
      }
      hits.push([a, b, rv]);
    }
  }
  return hits;
}

/** Input de bot para ir hacia (tx, tz). */
export function steer(p, tx, tz, slow = 0.6) {
  const dx = tx - p.x, dz = tz - p.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.05) return { mx: 0, my: 0 };
  const k = d < slow ? d / slow : 1;
  return { mx: (dx / d) * k, my: (dz / d) * k };
}

/**
 * Reconciliación del propio jugador en el invitado: si el error es pequeño se corrige
 * suavemente (predicción local); si es grande se salta a la posición del anfitrión.
 */
export function reconcile(local, remote, keys, { snap = 1.5, blend = 0.2 } = {}) {
  const [kx, ky, kz] = keys;
  const err = Math.hypot(local[kx] - remote[kx], (local[ky] ?? 0) - (remote[ky] ?? 0), local[kz] - remote[kz]);
  const t = err > snap ? 1 : blend;
  local[kx] += (remote[kx] - local[kx]) * t;
  if (ky) local[ky] += (remote[ky] - local[ky]) * t;
  local[kz] += (remote[kz] - local[kz]) * t;
  return err;
}

/** Sincroniza el reloj local de la simulación con el del anfitrión. */
export function syncTime(sim, hostT) {
  const d = hostT - sim.t;
  if (Math.abs(d) > 0.3) sim.t = hostT;
  else sim.t += d * 0.1;
}

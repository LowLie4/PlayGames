// Vista de Baldosas: tablero sobre un abismo de lava. Cámara cenital inclinada.
import { THREE, mat, makeAvatars, animateAnimal } from '../render.js';
import { BD_N, BD_SIZE, BD_CRACK, tileCenter } from './baldosas.js';

const COLS = ['#ffd6a5', '#fdffb6', '#caffbf', '#9bf6ff', '#bdb2ff', '#ffc6ff'];

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const lava = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), mat('#ff6b1a', { emissive: '#ff3d00', emissiveIntensity: 0.6 }));
  lava.rotation.x = -Math.PI / 2;
  lava.position.y = -7;
  W.add(lava);
  const geo = new THREE.BoxGeometry(BD_SIZE - 0.08, 0.5, BD_SIZE - 0.08);
  const tiles = [];
  const crackMat = mat('#ff5a5f');
  for (let k = 0; k < BD_N * BD_N; k++) {
    const c = tileCenter(k);
    const i = k % BD_N, j = Math.floor(k / BD_N);
    const base = mat(COLS[(i + j * 2) % COLS.length]);
    const m = new THREE.Mesh(geo, base);
    m.position.set(c.x, -0.25, c.z);
    m.receiveShadow = true;
    m.userData = { base, vy: 0, y: -0.25 };
    W.add(m);
    tiles.push(m);
  }
  const avatars = makeAvatars(players, sim.pids);
  for (const pid of sim.pids) W.add(avatars[pid]);
  let time = 0;
  gfx.camPos.set(0, 15, 11.5);
  gfx.camLook.set(0, -0.5, 0.8);

  function update(dt) {
    time += dt;
    for (let k = 0; k < tiles.length; k++) {
      const m = tiles[k], v = sim.tiles[k];
      const ud = m.userData;
      if (v < 0) {
        if (m.visible) { ud.vy -= 22 * dt; ud.y += ud.vy * dt; m.rotation.x += dt * 2; if (ud.y < -12) m.visible = false; }
      } else {
        ud.y = -0.25; ud.vy = 0; m.visible = true; m.rotation.x = 0;
        const crack = v > 0 ? v / BD_CRACK : 0;
        m.material = crack > 0 ? crackMat : ud.base;
        m.position.x = tileCenter(k).x + (crack > 0 ? Math.sin(time * 60 + k) * 0.05 * crack : 0);
      }
      m.position.y = ud.y;
    }
    for (const pid of sim.pids) {
      const p = sim.P[pid];
      const a = avatars[pid];
      a.position.set(p.x, p.alive ? p.y : p.y, p.z);
      a.rotation.y = p.face;
      a.visible = p.y > -20;
      animateAnimal(a, time, { speed: Math.hypot(p.vx, p.vz), air: p.hopT > 0 || !p.alive });
    }
    for (const f of sim.fx) {
      if (f.k === 'hop' && f.pid === selfPid) ctx.sfx('jump');
      if (f.k === 'crack') { const c = tileCenter(f.tile); gfx.burst(new THREE.Vector3(c.x, 0.1, c.z), '#c9a227', 4, 2, 0.3); }
      if (f.k === 'tile') ctx.sfx('swap');
      if (f.k === 'fall') {
        ctx.sfx('fall');
        if (f.pid === selfPid) { ctx.ui.big('¡FUERA!', '#ff5a5f'); ctx.rumble(200, 1); gfx.shake(0.5); }
        else ctx.ui.toast(`${players[f.pid]?.name ?? '?'} se cayó`);
      }
    }
    sim.fx.length = 0;
    const me = sim.P[selfPid];
    const fx = me && me.alive ? me.x * 0.35 : 0, fz = me && me.alive ? me.z * 0.3 : 0;
    gfx.setCamera(new THREE.Vector3(fx, 15, 11.5 + fz), new THREE.Vector3(fx, -0.5, 0.8 + fz), Math.min(1, dt * 2));
  }
  return { update, dispose() {} };
}

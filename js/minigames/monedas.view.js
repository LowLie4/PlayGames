// Vista de Monedas: prado vallado con monedas y gemas que giran.
import { THREE, mat, makeAvatars, animateAnimal, makeLabel } from '../render.js';
import { MO_HALF } from './monedas.js';

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const grass = new THREE.Mesh(new THREE.BoxGeometry(MO_HALF * 2, 0.4, MO_HALF * 2), mat('#7ccf6a'));
  grass.position.y = -0.2;
  grass.receiveShadow = true;
  W.add(grass);
  const outer = new THREE.Mesh(new THREE.CircleGeometry(60, 32), mat('#5cb85c'));
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = -0.45;
  W.add(outer);
  // Valla
  for (let i = 0; i < 4; i++) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(MO_HALF * 2 + 0.4, 0.25, 0.25), mat('#ffffff'));
    const a = (i * Math.PI) / 2;
    rail.position.set(Math.sin(a) * (MO_HALF + 0.1), 0.6, Math.cos(a) * (MO_HALF + 0.1));
    rail.rotation.y = a;
    W.add(rail);
    for (let k = -4; k <= 4; k++) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1, 0.3), mat('#f4e4c1'));
      const along = (k / 4) * MO_HALF;
      post.position.set(Math.sin(a) * (MO_HALF + 0.1) + Math.cos(a) * along, 0.4, Math.cos(a) * (MO_HALF + 0.1) - Math.sin(a) * along);
      W.add(post);
    }
  }
  const coinGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.1, 14);
  const gemGeo = new THREE.OctahedronGeometry(0.42, 0);
  const coinMat = mat('#ffd23f', { metalness: 0.3, emissive: '#7a5a00', emissiveIntensity: 0.3 });
  const gemMat = mat('#c77dff', { emissive: '#5a189a', emissiveIntensity: 0.4 });
  const pool = new Map();
  const avatars = makeAvatars(players, sim.pids);
  const counters = {};
  for (const pid of sim.pids) { W.add(avatars[pid]); counters[pid] = { v: -1, s: null }; }
  let time = 0;
  gfx.camPos.set(0, 15, 12.5);
  gfx.camLook.set(0, 0, 0.8);

  function setCounter(pid, v) {
    const c = counters[pid];
    if (c.v === v) return;
    c.v = v;
    if (c.s) { avatars[pid].remove(c.s); c.s.material.map.dispose(); c.s.material.dispose(); }
    c.s = makeLabel('🪙 ' + v, '#ffd23f');
    c.s.position.y = 2.9;
    c.s.scale.set(1.8, 0.45, 1);
    avatars[pid].add(c.s);
  }

  function update(dt) {
    time += dt;
    const seen = new Set();
    for (const c of sim.coins) {
      seen.add(c.id);
      let m = pool.get(c.id);
      if (!m) {
        m = new THREE.Mesh(c.v > 1 ? gemGeo : coinGeo, c.v > 1 ? gemMat : coinMat);
        m.castShadow = true;
        m.rotation.order = 'YXZ';
        m.rotation.x = c.v > 1 ? 0 : Math.PI / 2;
        m.scale.setScalar(0.01);
        W.add(m);
        pool.set(c.id, m);
      }
      m.position.set(c.x, 0.55 + Math.sin(time * 3 + c.id) * 0.1, c.z);
      m.rotation.y = time * (c.v > 1 ? 2 : 3) + c.id;
      m.scale.setScalar(Math.min(1, m.scale.x + dt * 4));
    }
    for (const [id, m] of pool) if (!seen.has(id)) { W.remove(m); pool.delete(id); }
    for (const pid of sim.pids) {
      const p = sim.P[pid];
      const a = avatars[pid];
      a.position.set(p.x, 0, p.z);
      a.rotation.y = p.face;
      a.rotation.z = p.stunT > 0 ? Math.sin(time * 25) * 0.3 : 0;
      a.visible = p.connected;
      animateAnimal(a, time, { speed: Math.hypot(p.vx, p.vz) });
      setCounter(pid, p.coins);
    }
    for (const f of sim.fx) {
      if (f.k === 'coin') {
        if (f.pid === selfPid) ctx.sfx('coin');
        gfx.burst(new THREE.Vector3(f.x, 0.6, f.z), f.v > 1 ? '#c77dff' : '#ffd23f', f.v > 1 ? 12 : 5, 3, 0.4);
      }
      if (f.k === 'dash' && f.pid === selfPid) ctx.sfx('dash');
      if (f.k === 'rob') {
        ctx.sfx('smash');
        gfx.burst(new THREE.Vector3(f.x, 0.8, f.z), '#ffd23f', 10, 5);
        if (f.pid === selfPid) { gfx.shake(0.35); ctx.rumble(100, 0.7); if (f.lost) ctx.ui.big(`-${f.lost}`, '#ff5a5f'); }
      }
    }
    sim.fx.length = 0;
  }
  return { update, dispose() {} };
}

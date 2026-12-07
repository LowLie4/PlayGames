// Vista de Topos: huerto con agujeros; los jugadores llevan un martillo de juguete.
import { THREE, mat, makeAvatars, animateAnimal, makeLabel } from '../render.js';
import { TO_COLS, TO_ROWS, TO_GAP, holePos, MOLES } from './topos.js';

function makeMole(kind) {
  const g = new THREE.Group();
  const fur = kind === 2 ? mat('#ffd23f', { metalness: 0.5, emissive: '#7a5a00', emissiveIntensity: 0.4 }) : kind === 3 ? mat('#2b2d42') : mat('#8d6e63');
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.5, 0.6, 4, 12), fur);
  body.position.y = 0.6;
  body.castShadow = true;
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), mat(kind === 3 ? '#ff3b30' : '#ff8fab'));
  nose.position.set(0, 0.85, 0.48);
  g.add(body, nose);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 6), mat(kind === 3 ? '#ff3b30' : '#24203f'));
    eye.position.set(s * 0.18, 1.05, 0.42);
    g.add(eye);
  }
  if (kind === 1) {
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat('#ffb400', { metalness: 0.3 }));
    helmet.position.y = 1.08;
    g.add(helmet);
    g.userData.helmet = helmet;
  }
  if (kind === 3) {
    const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.4, 5), mat('#8d6e63'));
    fuse.position.y = 1.5;
    const spark = new THREE.Mesh(new THREE.IcosahedronGeometry(0.12, 0), new THREE.MeshBasicMaterial({ color: '#ffd23f' }));
    spark.position.y = 1.75;
    g.add(fuse, spark);
    g.userData.spark = spark;
  }
  return g;
}

function makeHammer() {
  const g = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 6), mat('#8d5524'));
  handle.position.y = 0.5;
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.6, 10), mat('#ff5a5f'));
  head.rotation.z = Math.PI / 2;
  head.position.y = 1;
  g.add(handle, head);
  return g;
}

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const grass = new THREE.Mesh(new THREE.CircleGeometry(60, 32), mat('#90d26d'));
  grass.rotation.x = -Math.PI / 2;
  grass.receiveShadow = true;
  W.add(grass);
  const field = new THREE.Mesh(new THREE.BoxGeometry(TO_COLS * TO_GAP + 3, 0.2, TO_ROWS * TO_GAP + 3), mat('#b5e48c'));
  field.position.y = 0.0;
  field.receiveShadow = true;
  W.add(field);
  for (let h = 0; h < TO_COLS * TO_ROWS; h++) {
    const [x, z] = holePos(h);
    const mound = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.25, 0.3, 16), mat('#a1704f'));
    mound.position.set(x, 0.15, z);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.62, 16), mat('#2b1d14'));
    hole.rotation.x = -Math.PI / 2;
    hole.position.set(x, 0.31, z);
    W.add(mound, hole);
  }
  const pool = new Map();
  const avatars = makeAvatars(players, sim.pids);
  const hammers = {}, swingT = {}, tags = {};
  for (const pid of sim.pids) {
    const h = makeHammer();
    h.position.set(0.45, 0.7, 0.1);
    avatars[pid].add(h);
    hammers[pid] = h;
    swingT[pid] = 0;
    tags[pid] = { key: '', s: null };
    W.add(avatars[pid]);
  }
  const floats = [];
  gfx.camPos.set(0, 14, 10.5);
  gfx.camLook.set(0, 0, 0.8);
  let time = 0;

  function floatText(text, color, x, z) {
    const s = makeLabel(text, color);
    s.position.set(x, 2, z);
    s.scale.set(2, 0.5, 1);
    W.add(s);
    floats.push({ s, life: 0.9 });
  }

  function update(dt) {
    time += dt;
    const seen = new Set();
    for (const { m, st } of sim.upNow()) {
      seen.add(m.id);
      let g = pool.get(m.id);
      if (!g) { g = makeMole(m.kind); W.add(g); pool.set(m.id, g); }
      const [x, z] = holePos(m.hole);
      const age = sim.t - m.t, left = m.t + m.up - sim.t;
      let y = Math.min(1, age / 0.15, Math.max(0, left / 0.15)) - 1;
      let sy = 1;
      if (st && st.by >= 0) { const k = Math.min(1, (sim.t - st.at) / 0.4); sy = 1 - k * 0.7; y = -k * 0.9; }
      g.position.set(x, 0.3 + y * 1.1, z);
      g.scale.set(1 + (1 - sy) * 0.5, sy, 1 + (1 - sy) * 0.5);
      g.rotation.y = Math.sin(time * 3 + m.id) * 0.3;
      if (g.userData.helmet) g.userData.helmet.visible = !st || st.hp >= 2;
      if (g.userData.spark) g.userData.spark.scale.setScalar(0.6 + Math.random() * 0.8);
    }
    for (const [id, g] of pool) if (!seen.has(id)) { W.remove(g); g.traverse((o) => o.isMesh && o.geometry.dispose()); pool.delete(id); }
    for (const pid of sim.pids) {
      const p = sim.P[pid], a = avatars[pid];
      a.visible = p.connected;
      a.position.set(p.x, 0.1, p.z);
      a.rotation.y = p.face;
      a.rotation.z = p.stun > 0 ? Math.sin(time * 25) * 0.25 : 0;
      animateAnimal(a, time, { speed: Math.hypot(p.vx, p.vz) });
      swingT[pid] = Math.max(0, swingT[pid] - dt);
      const u = swingT[pid] / 0.25;
      hammers[pid].rotation.x = u > 0 ? Math.sin((1 - u) * Math.PI) * 1.7 : -0.3;
      const t = tags[pid];
      const key = String(p.score);
      if (t.key !== key) {
        t.key = key;
        if (t.s) { a.remove(t.s); t.s.material.map.dispose(); t.s.material.dispose(); }
        t.s = makeLabel(key, '#ffd23f');
        t.s.position.y = 2.9;
        t.s.scale.set(1.4, 0.35, 1);
        a.add(t.s);
      }
    }
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.life -= dt;
      f.s.position.y += dt * 1.5;
      f.s.material.opacity = Math.min(1, f.life * 2.5);
      if (f.life <= 0) { W.remove(f.s); f.s.material.map.dispose(); f.s.material.dispose(); floats.splice(i, 1); }
    }
    for (const f of sim.fx) {
      if (f.k === 'swing') { swingT[f.pid] = 0.25; if (f.pid === selfPid) ctx.sfx('whoosh'); }
      if (f.k === 'dent') { const [x, z] = holePos(sim.plan[f.id].hole); gfx.burst(new THREE.Vector3(x, 1.4, z), '#ffb400', 6, 4, 0.4); ctx.sfx('clack'); }
      if (f.k === 'whack') {
        const m = sim.plan[f.id], [x, z] = holePos(m.hole);
        const pts = MOLES[f.kind].pts;
        if (f.kind === 3) {
          gfx.burst(new THREE.Vector3(x, 1, z), '#ff8c00', 24, 8);
          ctx.sfx('boom');
          gfx.shake(0.5);
          if (f.pid === selfPid) { ctx.ui.big('¡BUM! −3', '#ff5a5f'); ctx.rumble(300, 1); }
        } else {
          gfx.burst(new THREE.Vector3(x, 1.2, z), f.kind === 2 ? '#ffd23f' : '#ffffff', f.kind === 2 ? 16 : 8, 4, 0.5);
          ctx.sfx('bonk');
          if (f.pid === selfPid) { ctx.sfx(f.kind === 2 ? 'coin' : 'pop'); if (f.kind === 2) ctx.ui.big('¡+3!', '#ffd23f'); }
        }
        floatText(pts > 0 ? `+${pts}` : `${pts}`, pts < 0 ? '#ff5a5f' : pts > 1 ? '#ffd23f' : '#ffffff', x, z);
      }
    }
    sim.fx.length = 0;
  }
  return { update, dispose() {} };
}

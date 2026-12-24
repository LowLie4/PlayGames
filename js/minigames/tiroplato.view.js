// Vista de Tiro al plato: campo abierto con colinas, dos lanzadoras y platos que giran en el aire.
import { THREE, mat, makeLabel } from '../render.js';
import { TP_W, TP_TOP, KINDS, clayPos } from './tiroplato.js';

function makeClay(kind) {
  const g = new THREE.Group();
  const r = KINDS[kind].r;
  const color = kind === 1 ? '#ffd23f' : kind === 2 ? '#8b1e1e' : '#ff8c42';
  const extra = kind === 1 ? { metalness: 0.6, roughness: 0.25, emissive: '#7a5a00', emissiveIntensity: 0.4 } : { roughness: 0.6 };
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.8, r * 0.35, 18), mat(color, extra));
  disc.rotation.x = Math.PI / 2;
  g.add(disc);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.45, r * 0.45, r * 0.37, 14), mat(kind === 2 ? '#2b0a0a' : '#ffffff', { roughness: 0.5 }));
  top.rotation.x = Math.PI / 2;
  top.position.z = 0.01;
  g.add(top);
  if (kind === 2) {
    // Plato de pega: mecha encendida
    const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.35, 5), mat('#3b3355'));
    fuse.position.set(0, r * 0.8, 0.1);
    fuse.rotation.z = 0.4;
    const spark = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), mat('#ffb400', { emissive: '#ff6a00', emissiveIntensity: 1.2 }));
    spark.position.set(-0.08, r * 0.8 + 0.18, 0.1);
    g.add(fuse, spark);
    g.userData.spark = spark;
  }
  return g;
}

function makeCrosshair(color, big) {
  const g = new THREE.Group();
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: big ? 1 : 0.55, depthTest: false });
  g.add(new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 28), m));
  for (let i = 0; i < 4; i++) {
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.3), m);
    const a = (i / 4) * Math.PI * 2;
    bar.position.set(Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0);
    bar.rotation.z = a + Math.PI / 2;
    g.add(bar);
  }
  g.add(new THREE.Mesh(new THREE.CircleGeometry(0.06, 10), m));
  g.scale.setScalar(big ? 1.1 : 0.8);
  g.renderOrder = big ? 20 : 15;
  g.traverse((o) => (o.renderOrder = g.renderOrder));
  return g;
}

function makeLauncher(side) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.8, 1.4), mat('#5b6770'));
  base.position.y = 0.4;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.25, 0.5), mat('#3e4a52'));
  arm.position.set(-side * 0.5, 1.05, 0);
  arm.rotation.z = side * 0.5;
  const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.7, 14), mat('#ff8c42'));
  stack.position.set(side * 0.35, 1.0, 0);
  g.add(base, arm, stack);
  return g;
}

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 80), mat('#7ccf6a'));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -1.6, -10);
  ground.receiveShadow = true;
  W.add(ground);
  // Colinas al fondo
  const hillCols = ['#5fb84f', '#6cc35a', '#4fa845'];
  for (let i = 0; i < 9; i++) {
    const h = new THREE.Mesh(new THREE.SphereGeometry(6 + (i % 3) * 3, 16, 10), mat(hillCols[i % 3]));
    h.scale.y = 0.45;
    h.position.set(-34 + i * 8.5, -2, -26 - (i % 2) * 6);
    W.add(h);
  }
  // Árboles
  for (let i = 0; i < 10; i++) {
    const x = -24 + i * 5.3 + (i % 2) * 1.5, z = -12 - (i % 3) * 3;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 1.4, 6), mat('#8d5524'));
    trunk.position.set(x, -0.9, z);
    const crown = new THREE.Mesh(new THREE.ConeGeometry(1.1, 2.6, 7), mat('#3f8f3a'));
    crown.position.set(x, 1.1, z);
    W.add(trunk, crown);
  }
  for (const s of [-1, 1]) {
    const l = makeLauncher(s);
    l.position.set(s * (TP_W + 1.6), -1.6, 0.5);
    W.add(l);
  }
  // Valla del puesto de tiro, delante
  const fence = new THREE.Mesh(new THREE.BoxGeometry(TP_W * 2 + 4, 0.25, 0.25), mat('#c8956a'));
  fence.position.set(0, -0.9, 3);
  W.add(fence);

  const pool = new Map();
  const hairs = {};
  for (const pid of sim.pids) {
    const h = makeCrosshair(players[pid]?.color ?? '#ffffff', pid === selfPid);
    W.add(h);
    hairs[pid] = h;
  }
  const floats = [];
  gfx.camPos.set(0, 4.2, 15);
  gfx.camLook.set(0, 4.6, 0);
  let time = 0;
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const hit = new THREE.Vector3();

  function floatText(text, color, x, y) {
    const s = makeLabel(text, color);
    s.position.set(x, y, 0.8);
    s.scale.set(2, 0.5, 1);
    W.add(s);
    floats.push({ s, life: 1 });
  }

  function shoot(x, y) { ctx.sendAction({ k: 'shot', x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 }); }

  function update(dt, inp = {}, playing) {
    time += dt;
    const me = sim.P[selfPid];
    if (playing && me && inp.aPress) shoot(me.ax, me.ay);
    const seen = new Set();
    for (const c of sim.plan) {
      if (c.t > sim.t) break;
      if (sim.broken.has(c.id)) continue;
      const pos = clayPos(c, sim.t);
      if (!pos) continue;
      seen.add(c.id);
      let m = pool.get(c.id);
      if (!m) { m = makeClay(c.kind); W.add(m); pool.set(c.id, m); ctx.sfx('whoosh'); }
      m.position.set(pos.x, pos.y, 0);
      // De cara a la cámara, algo inclinado y girando sobre sí mismo
      m.rotation.set(-0.35, 0.25, time * 6 + c.id);
      if (m.userData.spark) m.userData.spark.scale.setScalar(0.8 + Math.abs(Math.sin(time * 20)) * 0.6);
    }
    for (const [id, m] of pool) if (!seen.has(id)) { W.remove(m); m.traverse((o) => o.isMesh && o.geometry.dispose()); pool.delete(id); }
    for (const pid of sim.pids) {
      const p = sim.P[pid], h = hairs[pid];
      h.visible = p.connected;
      h.position.set(p.ax, p.ay, 0.7);
      h.rotation.z = pid === selfPid ? time * 0.8 : 0;
    }
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.life -= dt;
      f.s.position.y += dt * 1.6;
      f.s.material.opacity = Math.min(1, f.life * 2);
      if (f.life <= 0) { W.remove(f.s); f.s.material.map.dispose(); f.s.material.dispose(); floats.splice(i, 1); }
    }
    for (const f of sim.fx) {
      if (f.k === 'shot' && f.pid === selfPid) { ctx.sfx('click'); hairs[selfPid].scale.setScalar(1.5); }
      if (f.k === 'break') {
        const v = KINDS[f.kind].v;
        const color = f.kind === 1 ? '#ffd23f' : f.kind === 2 ? '#8b1e1e' : '#ff8c42';
        gfx.burst(new THREE.Vector3(f.x, f.y, 0), color, f.kind === 1 ? 18 : 12, 5, 0.6);
        ctx.sfx(v < 0 ? 'boom' : 'smash');
        floatText(v > 0 ? `+${v}` : `${v}`, v < 0 ? '#ff5a5f' : v > 1 ? '#ffd23f' : '#ffffff', f.x, f.y);
        if (f.pid === selfPid) {
          if (v < 0) { gfx.shake(0.4); ctx.rumble(200, 0.8); ctx.ui.big('¡−2!', '#ff5a5f'); }
          else if (v > 1) ctx.ui.big('¡+3!', '#ffd23f');
        }
      }
    }
    sim.fx.length = 0;
    if (hairs[selfPid]) { const s = hairs[selfPid].scale.x; hairs[selfPid].scale.setScalar(Math.max(1.1, s - dt * 3)); }
  }

  /** Ratón: punto del plano de tiro bajo el puntero (x = horizontal, z = altura). */
  function aimAt(sx, sy) {
    ray.setFromCamera(new THREE.Vector2(sx, sy), gfx.camera);
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    return { x: Math.max(-TP_W, Math.min(TP_W, hit.x)), z: Math.max(0, Math.min(TP_TOP, hit.y)) };
  }

  // En táctil se dispara tocando; con ratón el clic ya llega como [A]
  function onTap(nx, ny) {
    if (!ctx.ui.touchLabels || !sim.P[selfPid]) return;
    const p = aimAt(nx, ny);
    if (p) shoot(p.x, p.z);
  }

  return { update, aimAt, onTap, dispose() {} };
}

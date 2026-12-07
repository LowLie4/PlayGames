// Vista de Globos: caseta de feria; los globos suben y cada jugador tiene su mirilla.
import { THREE, mat, makeLabel } from '../render.js';
import { GL_W, GL_TOP, KINDS, balloonPos } from './globos.js';

const COLORS = ['#ff5a5f', '#00a6ed', '#3ec300', '#f15bb5', '#9b5de5', '#ff9a1f'];

function makeBalloon(kind, id) {
  const g = new THREE.Group();
  const r = KINDS[kind].r;
  const color = kind === 1 ? '#ffd23f' : kind === 2 ? '#3b3355' : COLORS[id % COLORS.length];
  const body = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat(color, kind === 1 ? { metalness: 0.6, roughness: 0.25, emissive: '#7a5a00', emissiveIntensity: 0.35 } : { roughness: 0.35 }));
  body.scale.set(1, 1.18, 1);
  const knot = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.16, 6), mat(color));
  knot.position.y = -r * 1.18 - 0.04;
  knot.rotation.x = Math.PI;
  const string = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.2, 4), mat('#ffffff'));
  string.position.y = -r * 1.18 - 0.7;
  g.add(body, knot, string);
  if (kind === 2) {
    // Globo enfadado: pinchos y ceño
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.28, 5), mat('#ff3b30'));
      sp.position.set(Math.cos(a) * r, Math.sin(a) * r * 1.18, 0);
      sp.rotation.z = a - Math.PI / 2;
      g.add(sp);
    }
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), mat('#ffffff'));
      eye.position.set(s * 0.2, 0.12, r * 0.9);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 0.05), mat('#ff3b30'));
      brow.position.set(s * 0.2, 0.3, r * 0.95);
      brow.rotation.z = s * -0.5;
      g.add(eye, brow);
    }
  }
  return g;
}

function makeCrosshair(color, big) {
  const g = new THREE.Group();
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: big ? 1 : 0.55, depthTest: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 28), m);
  g.add(ring);
  for (let i = 0; i < 4; i++) {
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.3), m);
    const a = (i / 4) * Math.PI * 2;
    bar.position.set(Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0);
    bar.rotation.z = a + Math.PI / 2;
    g.add(bar);
  }
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.06, 10), m);
  g.add(dot);
  g.scale.setScalar(big ? 1.1 : 0.8);
  g.renderOrder = big ? 20 : 15;
  g.traverse((o) => (o.renderOrder = g.renderOrder));
  return g;
}

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  // Caseta: pared a rayas, mostrador y toldo
  const wallCanvas = document.createElement('canvas');
  wallCanvas.width = 512; wallCanvas.height = 64;
  const wc = wallCanvas.getContext('2d');
  for (let i = 0; i < 16; i++) { wc.fillStyle = i % 2 ? '#ffffff' : '#ff8fab'; wc.fillRect(i * 32, 0, 32, 64); }
  const wallTex = new THREE.CanvasTexture(wallCanvas);
  wallTex.colorSpace = THREE.SRGBColorSpace;
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(GL_W * 2 + 6, GL_TOP + 5), new THREE.MeshStandardMaterial({ map: wallTex }));
  wall.position.set(0, GL_TOP / 2, -2);
  W.add(wall);
  const counter = new THREE.Mesh(new THREE.BoxGeometry(GL_W * 2 + 6, 1.6, 1.2), mat('#8d5524'));
  counter.position.set(0, -1.3, 1.6);
  W.add(counter);
  const awningCanvas = document.createElement('canvas');
  awningCanvas.width = 512; awningCanvas.height = 32;
  const ac = awningCanvas.getContext('2d');
  for (let i = 0; i < 12; i++) { ac.fillStyle = i % 2 ? '#ffd23f' : '#ff5a5f'; ac.fillRect(i * 43, 0, 43, 32); }
  const awTex = new THREE.CanvasTexture(awningCanvas);
  awTex.colorSpace = THREE.SRGBColorSpace;
  const awning = new THREE.Mesh(new THREE.BoxGeometry(GL_W * 2 + 7, 0.5, 2.6), new THREE.MeshStandardMaterial({ map: awTex }));
  awning.position.set(0, GL_TOP + 1.6, 0.2);
  awning.rotation.x = 0.25;
  W.add(awning);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 24), mat('#7ccf6a'));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -2.1;
  W.add(floor);

  const pool = new Map();
  const hairs = {};
  for (const pid of sim.pids) {
    const h = makeCrosshair(players[pid]?.color ?? '#ffffff', pid === selfPid);
    W.add(h);
    hairs[pid] = h;
  }
  const floats = [];
  gfx.camPos.set(0, 4.4, 14.5);
  gfx.camLook.set(0, 4.3, 0);
  let time = 0;
  const ray = new THREE.Raycaster();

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
    for (const b of sim.plan) {
      if (b.t > sim.t) break;
      if (sim.popped.has(b.id)) continue;
      const pos = balloonPos(b, sim.t);
      if (!pos) continue;
      seen.add(b.id);
      let m = pool.get(b.id);
      if (!m) { m = makeBalloon(b.kind, b.id); W.add(m); pool.set(b.id, m); }
      m.position.set(pos.x, pos.y, 0);
      m.rotation.z = Math.sin(time * 2 + b.id) * 0.12;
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
      if (f.k === 'pop') {
        const v = KINDS[f.kind].v;
        const color = f.kind === 1 ? '#ffd23f' : f.kind === 2 ? '#3b3355' : COLORS[f.id % COLORS.length];
        gfx.burst(new THREE.Vector3(f.x, f.y, 0), color, f.kind === 1 ? 16 : 10, 4, 0.6);
        ctx.sfx(v < 0 ? 'bad' : 'pop');
        floatText(v > 0 ? `+${v}` : `${v}`, v < 0 ? '#ff5a5f' : v > 1 ? '#ffd23f' : '#ffffff', f.x, f.y);
        if (f.pid === selfPid) {
          if (v < 0) { gfx.shake(0.4); ctx.rumble(200, 0.8); ctx.ui.big('¡−3!', '#ff5a5f'); }
          else if (v > 1) ctx.ui.big('¡+3!', '#ffd23f');
        }
      }
    }
    sim.fx.length = 0;
    if (hairs[selfPid]) { const s = hairs[selfPid].scale.x; hairs[selfPid].scale.setScalar(Math.max(1.1, s - dt * 3)); }
  }

  function onTap(nx, ny) {
    if (!sim.P[selfPid]) return;
    ray.setFromCamera(new THREE.Vector2(nx, ny), gfx.camera);
    const p = new THREE.Vector3();
    if (ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), p)) shoot(p.x, p.y);
  }

  return { update, onTap, dispose() { wallTex.dispose(); awTex.dispose(); } };
}

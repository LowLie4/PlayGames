// Vista de Linterna: laberinto a oscuras; cada jugador lleva un foco y las llaves destellan de vez en cuando.
import { THREE, mat, makeAvatars, animateAnimal, makeLabel } from '../render.js';
import { LI_W, LI_H, LI_CELL, LI_KEYS, LI_FLASH, cellPos, isWall } from './linterna.js';

function makeKey(gold) {
  const g = new THREE.Group();
  const m = gold
    ? mat('#ffd23f', { metalness: 0.7, roughness: 0.3, emissive: '#7a5a00', emissiveIntensity: 0.6 })
    : mat('#d8e2ef', { metalness: 0.7, roughness: 0.3, emissive: '#334455', emissiveIntensity: 0.5 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.07, 6, 14), m);
  ring.position.y = 0.32;
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.08), m);
  shaft.position.y = -0.1;
  const t1 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.07, 0.08), m);
  t1.position.set(0.1, -0.28, 0);
  const t2 = t1.clone();
  t2.position.y = -0.16;
  const inner = new THREE.Group();
  inner.add(ring, shaft, t1, t2);
  inner.position.y = 0.9;
  g.add(inner);
  // Destello que se ve aunque esté a oscuras
  const glint = new THREE.Mesh(new THREE.OctahedronGeometry(gold ? 0.32 : 0.24, 0), new THREE.MeshBasicMaterial({ color: gold ? '#ffe066' : '#e0f0ff', transparent: true, fog: false }));
  glint.position.y = 1.25;
  g.add(glint);
  g.userData = { inner, glint };
  return g;
}

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  gfx.night(true);
  const SX = LI_W * LI_CELL, SZ = LI_H * LI_CELL;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(SX + 40, SZ + 40), mat('#3d405b'));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  W.add(floor);
  const path = new THREE.Mesh(new THREE.PlaneGeometry(SX - LI_CELL * 2, SZ - LI_CELL * 2), mat('#6c757d'));
  path.rotation.x = -Math.PI / 2;
  path.position.y = 0.01;
  W.add(path);
  // Muros con un solo InstancedMesh
  let nWalls = 0;
  for (let y = 0; y < LI_H; y++) for (let x = 0; x < LI_W; x++) if (isWall(sim.grid, x, y)) nWalls++;
  const walls = new THREE.InstancedMesh(new THREE.BoxGeometry(LI_CELL, 1.3, LI_CELL), mat('#5c6185', { emissive: '#14162b', emissiveIntensity: 1 }), nWalls);
  const tmp = new THREE.Object3D();
  let wi = 0;
  for (let y = 0; y < LI_H; y++) for (let x = 0; x < LI_W; x++) {
    if (!isWall(sim.grid, x, y)) continue;
    const [wx, wz] = cellPos(x, y);
    tmp.position.set(wx, 0.65, wz);
    tmp.updateMatrix();
    walls.setMatrixAt(wi++, tmp.matrix);
  }
  walls.castShadow = false;
  walls.receiveShadow = true;
  W.add(walls);
  // Telarañas y calaveritas de adorno no: mejor unas setas que brillan un poco en las esquinas
  for (let i = 0; i < 14; i++) {
    const x = 1 + ((i * 7) % (LI_W - 2)), y = 1 + ((i * 5) % (LI_H - 2));
    if (isWall(sim.grid, x, y)) continue;
    const [wx, wz] = cellPos(x, y);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#5ee6c8' }));
    cap.position.set(wx + 0.7, 0.15, wz - 0.7);
    W.add(cap);
  }

  const avatars = makeAvatars(players, sim.pids);
  const lights = {}, tags = {};
  for (const pid of sim.pids) {
    const a = avatars[pid];
    W.add(a);
    const spot = new THREE.SpotLight('#fff2cc', 60, 13, 0.5, 0.55, 1.3);
    spot.position.set(0, 1.4, 0.2);
    spot.target.position.set(0, 0, 5);
    a.add(spot, spot.target);
    // Linterna en la mano
    const torch = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.4, 8), mat('#2b2d42'));
    torch.rotation.x = Math.PI / 2;
    torch.position.set(0.32, 0.8, 0.35);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.1, 10), new THREE.MeshBasicMaterial({ color: '#fff6d5' }));
    lens.position.set(0.32, 0.8, 0.56);
    a.add(torch, lens);
    lights[pid] = spot;
    tags[pid] = { key: '', s: null };
  }
  // Un poco de luz alrededor de uno mismo para no perderse
  const aura = new THREE.PointLight('#ffe8b0', 14, 5, 1.5);
  aura.position.y = 1.6;
  W.add(aura);
  const keyM = new Map();
  const floats = [];
  // Pantallazo blanco al quedar deslumbrado
  const blind = document.createElement('div');
  blind.style.cssText = 'position:absolute;inset:0;background:#fffbe6;opacity:0;pointer-events:none;transition:opacity .15s';
  ctx.ui.layer.appendChild(blind);
  let blindT = 0;

  const me = sim.P[selfPid];
  if (me) { gfx.camPos.set(me.x, 16, me.z + 6); gfx.camLook.set(me.x, 0, me.z); }
  else { gfx.camPos.set(0, 30, 16); gfx.camLook.set(0, 0, 0); }
  let time = 0;
  ctx.ui.prompt('🔦 Busca los destellos de las llaves');
  let promptT = 4;

  function floatText(text, color, x, z) {
    const s = makeLabel(text, color);
    s.position.set(x, 2, z);
    s.scale.set(2, 0.5, 1);
    W.add(s);
    floats.push({ s, life: 1 });
  }

  function update(dt) {
    time += dt;
    if (promptT > 0 && (promptT -= dt) <= 0) ctx.ui.prompt('');
    // Llaves a la vista
    const act = new Set(sim.active());
    for (const k of act) {
      let g = keyM.get(k);
      if (!g) {
        g = makeKey(sim.keys[k].gold);
        const [x, z] = cellPos(sim.keys[k].x, sim.keys[k].y);
        g.position.set(x, 0, z);
        g.userData.born = time;
        W.add(g);
        keyM.set(k, g);
      }
      const { inner, glint } = g.userData;
      const age = time - g.userData.born;
      inner.rotation.y = time * 2;
      inner.position.y = 0.9 + Math.sin(time * 3 + k) * 0.1;
      g.scale.setScalar(Math.min(1, age * 3));
      // Destello: al aparecer y luego cada ~2.4 s (las doradas más a menudo)
      const period = sim.keys[k].gold ? 1.6 : 2.4;
      const ph = (time + k * 0.73) % period;
      const s = age < 1.2 ? 1 - age / 1.2 : ph < 0.35 ? Math.sin((ph / 0.35) * Math.PI) : 0;
      glint.visible = s > 0.02;
      glint.scale.setScalar(0.4 + s * 1.2);
      glint.rotation.y = time * 4;
      glint.material.opacity = s;
    }
    for (const [k, g] of keyM) if (!act.has(k)) { W.remove(g); g.traverse((o) => o.isMesh && o.geometry.dispose()); keyM.delete(k); }
    for (const pid of sim.pids) {
      const p = sim.P[pid], a = avatars[pid];
      a.visible = p.connected;
      a.position.set(p.x, 0, p.z);
      a.rotation.y = p.face;
      a.rotation.z = p.dazzle > 0 ? Math.sin(time * 18) * 0.15 : 0;
      animateAnimal(a, time, { speed: Math.hypot(p.vx, p.vz) });
      const L = lights[pid];
      const f = p.flash / LI_FLASH;
      L.intensity = p.connected ? (p.dazzle > 0 ? 25 : 60) + f * 260 : 0;
      L.angle = 0.5 + f * 0.5;
      L.distance = 13 + f * 8;
      const t = tags[pid];
      const key = String(p.score);
      if (t.key !== key) {
        t.key = key;
        if (t.s) { a.remove(t.s); t.s.material.map.dispose(); t.s.material.dispose(); }
        t.s = makeLabel(`🔑 ${key}`, players[pid]?.color ?? '#ffd23f');
        t.s.position.y = 2.7;
        t.s.scale.set(1.6, 0.4, 1);
        a.add(t.s);
      }
    }
    if (me) {
      aura.position.set(me.x, 1.6, me.z);
      aura.intensity = 14 + (me.flash / LI_FLASH) * 40;
      gfx.setCamera(new THREE.Vector3(me.x, 16, me.z + 6), new THREE.Vector3(me.x, 0, me.z), Math.min(1, dt * 5));
    } else aura.intensity = 0;
    blindT = Math.max(0, blindT - dt);
    blind.style.opacity = blindT > 0 ? Math.min(0.85, blindT) : 0;
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.life -= dt;
      f.s.position.y += dt * 1.5;
      f.s.material.opacity = Math.min(1, f.life * 2.5);
      if (f.life <= 0) { W.remove(f.s); f.s.material.map.dispose(); f.s.material.dispose(); floats.splice(i, 1); }
    }
    for (const f of sim.fx) {
      const p = sim.P[f.pid];
      if (f.k === 'key') {
        const k = sim.keys[f.key], [x, z] = cellPos(k.x, k.y);
        gfx.burst(new THREE.Vector3(x, 1, z), k.gold ? '#ffd23f' : '#e0f0ff', k.gold ? 18 : 10, 4, 0.6);
        floatText(k.gold ? '+3' : '+1', k.gold ? '#ffd23f' : '#ffffff', x, z);
        if (f.pid === selfPid) { ctx.sfx(k.gold ? 'points' : 'coin'); if (k.gold) ctx.ui.big('¡LLAVE DORADA!', '#ffd23f'); }
        else if (me && Math.hypot(me.x - x, me.z - z) < 8) ctx.sfx('pick');
      }
      if (f.k === 'flash' && p) {
        if (f.pid === selfPid) ctx.sfx('whoosh');
        gfx.burst(new THREE.Vector3(p.x + Math.sin(p.face) * 0.6, 0.9, p.z + Math.cos(p.face) * 0.6), '#fff6d5', 6, 3, 0.3);
      }
      if (f.k === 'dazzled' && f.pid === selfPid) { blindT = 1.1; ctx.sfx('bad'); ctx.ui.big('¡DESLUMBRADO!', '#ffd23f'); ctx.rumble(200, 0.6); }
    }
    sim.fx.length = 0;
  }
  return {
    update,
    dispose() { gfx.night(false); blind.remove(); ctx.ui.prompt(''); },
  };
}

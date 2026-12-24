// Vista del Barco que se hunde: velero de madera que se balancea sobre el mar; quien cae, chapotea.
import { THREE, mat, makeAvatars, animateAnimal } from '../render.js';
import { BC_HW, BC_HL, ROLL_TIP } from './barco.js';

const DECK_Y = 0.6;

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  // Mar con olas (vértices que se mueven)
  const seaGeo = new THREE.PlaneGeometry(140, 140, 48, 48);
  seaGeo.rotateX(-Math.PI / 2);
  const sea = new THREE.Mesh(seaGeo, mat('#1f8fd6', { roughness: 0.25, metalness: 0.1, flatShading: true }));
  sea.position.y = -0.6;
  W.add(sea);
  const base = seaGeo.attributes.position.array.slice();
  // Islas a lo lejos
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    const isl = new THREE.Mesh(new THREE.ConeGeometry(4 + (i % 3) * 2, 3 + (i % 2) * 2, 7), mat(i % 2 ? '#7d9a5a' : '#9a8c7a', { flatShading: true }));
    isl.position.set(Math.cos(a) * 45, 0, Math.sin(a) * 45 - 10);
    W.add(isl);
  }

  // Barco: todo lo que se inclina va dentro de `ship`
  const ship = new THREE.Group();
  W.add(ship);
  const wood = mat('#8d5524'), woodL = mat('#c8956a'), woodD = mat('#5c3a1e');
  const hull = new THREE.Mesh(new THREE.BoxGeometry(BC_HW * 2 + 0.4, 1.4, BC_HL * 2 + 3.4), wood);
  hull.position.y = DECK_Y - 0.75;
  ship.add(hull);
  const keel = new THREE.Mesh(new THREE.CylinderGeometry(BC_HW + 0.2, 1.2, 1.4, 6, 1, false, 0, Math.PI * 2), woodD);
  keel.scale.set(1, 1, (BC_HL + 1.7) / (BC_HW + 0.2));
  keel.position.y = DECK_Y - 2.1;
  ship.add(keel);
  // Tablas de la cubierta
  for (let i = 0; i < 9; i++) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry((BC_HW * 2) / 9 - 0.04, 0.06, BC_HL * 2 + 3), i % 2 ? woodL : mat('#b5835a'));
    plank.position.set(-BC_HW + ((i + 0.5) * BC_HW * 2) / 9, DECK_Y - 0.03, 0);
    plank.receiveShadow = true;
    ship.add(plank);
  }
  // Proa y popa con barandilla (por los costados no hay: por ahí se cae)
  for (const s of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(BC_HW * 2 + 0.4, 0.5, 0.15), woodD);
    rail.position.set(0, DECK_Y + 0.25, s * (BC_HL + 0.6));
    ship.add(rail);
    // Bordes de peligro: franja amarilla y negra en los costados
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.08, BC_HL * 2 + 3), mat('#ffd23f'));
    edge.position.set(s * (BC_HW + 0.08), DECK_Y + 0.02, 0);
    ship.add(edge);
  }
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 7, 8), woodD);
  mast.position.set(0, DECK_Y + 3.5, -BC_HL - 0.9);
  ship.add(mast);
  const sail = new THREE.Mesh(new THREE.PlaneGeometry(4, 4.5, 6, 6), mat('#fff6e0', { side: THREE.DoubleSide }));
  sail.position.set(0, DECK_Y + 4, -BC_HL - 0.7);
  ship.add(sail);
  const sailBase = sail.geometry.attributes.position.array.slice();
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.5), mat('#ff5a5f', { side: THREE.DoubleSide }));
  flag.position.set(0.45, DECK_Y + 7.1, -BC_HL - 0.9);
  ship.add(flag);
  // Indicador de escora: arco con aguja sobre la vela
  const gauge = new THREE.Group();
  const arc = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.9, 24, 1, Math.PI * 0.2, Math.PI * 0.6), new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide }));
  const danger = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.9, 8, 1, Math.PI * 0.2, Math.PI * 0.12), new THREE.MeshBasicMaterial({ color: '#ff3b30', side: THREE.DoubleSide }));
  const danger2 = danger.clone();
  danger2.rotation.z = Math.PI * 0.48;
  const needle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.8, 0.02), new THREE.MeshBasicMaterial({ color: '#24203f' }));
  needle.geometry.translate(0, 0.4, 0);
  gauge.add(arc, danger, danger2, needle);
  gauge.position.set(0, 9.2, -3);
  W.add(gauge);

  const avatars = makeAvatars(players, sim.pids);
  for (const pid of sim.pids) ship.add(avatars[pid]);
  const splashes = [];
  let time = 0;
  ctx.ui.prompt('¡Mantened el barco equilibrado… o no!');
  let hint = 4;

  function update(dt) {
    time += dt;
    if (hint > 0 && (hint -= dt) <= 0) ctx.ui.prompt('');
    // Olas del mar
    const pos = seaGeo.attributes.position.array;
    for (let i = 0; i < pos.length; i += 3) {
      const x = base[i], z = base[i + 2];
      pos[i + 1] = Math.sin(x * 0.18 + time * 1.4) * 0.25 + Math.cos(z * 0.21 + time * 1.1) * 0.25;
    }
    seaGeo.attributes.position.needsUpdate = true;
    // Vela que se hincha
    const sp = sail.geometry.attributes.position.array;
    for (let i = 0; i < sp.length; i += 3) {
      const u = sailBase[i] / 2, v = sailBase[i + 1] / 2.25;
      sp[i + 2] = sailBase[i + 2] + (1 - u * u) * (1 - v * v) * (0.6 + Math.sin(time * 2) * 0.15);
    }
    sail.geometry.attributes.position.needsUpdate = true;
    flag.rotation.y = Math.sin(time * 4) * 0.4;
    ship.rotation.z = -sim.roll;
    ship.rotation.x = Math.sin(time * 0.8) * 0.03;
    ship.position.y = Math.sin(time * 1.2) * 0.12;
    needle.rotation.z = -sim.roll * (Math.PI * 0.3 / ROLL_TIP) * 0.98;
    const lean = Math.abs(sim.roll) / ROLL_TIP;
    danger.material.color.set(lean > 0.75 && Math.sin(time * 14) > 0 ? '#ffd23f' : '#ff3b30');
    for (const pid of sim.pids) {
      const p = sim.P[pid], a = avatars[pid];
      a.visible = p.connected || p.alive;
      if (p.alive) {
        if (a.parent !== ship) ship.add(a);
        a.position.set(p.x, DECK_Y, p.z);
        a.rotation.set(0, p.face, 0);
        animateAnimal(a, time, { speed: Math.hypot(p.vx, p.vz) });
        a.userData.parts.body.scale.setScalar(p.dashT > 0 ? 1.15 : 1);
      } else {
        // Ya en el agua: flota y chapotea junto al barco
        if (a.parent !== W) { W.add(a); a.userData.swim = { x: Math.sign(p.x || 1) * (BC_HW + 1.5 + (pid % 3) * 0.8), z: p.z }; }
        const s = a.userData.swim;
        const y = Math.max(-0.9, -0.9 + p.y);
        a.position.set(s.x + Math.sin(time + pid) * 0.3, p.y > 0 ? DECK_Y + p.y : y + Math.sin(time * 3 + pid) * 0.1, s.z);
        a.rotation.set(0, time * 0.5 + pid, 0);
        animateAnimal(a, time, { sad: true, air: true });
      }
    }
    for (let i = splashes.length - 1; i >= 0; i--) if ((splashes[i] -= dt) <= 0) splashes.splice(i, 1);
    for (const f of sim.fx) {
      if (f.k === 'dash') ctx.sfx('dash');
      if (f.k === 'smash') { ctx.sfx('smash'); gfx.burst(new THREE.Vector3(f.x, DECK_Y + 0.8, f.z), '#ffffff', 10, 4); if (f.pid === selfPid) ctx.rumble(80, 0.6); }
      if (f.k === 'tip') { ctx.sfx('boom'); gfx.shake(0.6); ctx.ui.big('¡VUELCO!', '#ff5a5f'); }
      if (f.k === 'fall') {
        ctx.sfx('splash');
        const p = sim.P[f.pid];
        gfx.burst(new THREE.Vector3(Math.sign(p.x || 1) * (BC_HW + 1.5), -0.4, p.z), '#bde0fe', 18, 6);
        if (f.pid === selfPid) { ctx.ui.big('¡AL AGUA!', '#00a6ed'); ctx.rumble(200, 1); }
        else ctx.ui.toast(`${players[f.pid]?.name ?? '?'} cayó al agua`);
      }
    }
    sim.fx.length = 0;
    gfx.setCamera(new THREE.Vector3(0, 9.5, 12.5), new THREE.Vector3(0, 0.6, 0), Math.min(1, dt * 3));
  }
  gfx.camPos.set(0, 9.5, 12.5);
  gfx.camLook.set(0, 0.6, 0);
  return { update, dispose() { ctx.ui.prompt(''); } };
}

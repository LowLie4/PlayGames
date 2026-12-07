// Vista de Equilibrio: plataforma flotante sobre el mar que se inclina y encoge.
import { THREE, mat, makeAvatars, animateAnimal } from '../render.js';
import { platformRadius, platformTilt } from './equilibrio.js';

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const sea = new THREE.Mesh(new THREE.CircleGeometry(120, 40), mat('#2a9df4', { roughness: 0.3 }));
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -6;
  W.add(sea);
  // Islotes decorativos
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.5 + (i % 3), 0), mat(i % 2 ? '#9a8c7a' : '#7d9a5a'));
    rock.position.set(Math.cos(a) * (26 + (i % 4) * 4), -5.5, Math.sin(a) * (26 + (i % 3) * 5));
    W.add(rock);
  }
  // Plataforma: disco con borde a rayas
  const plat = new THREE.Group();
  W.add(plat);
  const disk = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.6, 48), mat('#ffe08a'));
  disk.position.y = -0.3;
  disk.receiveShadow = true;
  plat.add(disk);
  const ring = new THREE.Group();
  for (let i = 0; i < 24; i++) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(1.005, 1.005, 0.62, 3, 1, true, (i / 24) * Math.PI * 2, Math.PI * 2 / 24), mat(i % 2 ? '#ff5a5f' : '#ffffff', { side: THREE.DoubleSide }));
    seg.position.y = -0.3;
    ring.add(seg);
  }
  plat.add(ring);
  const star = new THREE.Mesh(new THREE.CircleGeometry(0.25, 5), mat('#ffb400'));
  star.rotation.x = -Math.PI / 2;
  star.position.y = 0.01;
  plat.add(star);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.4, 6, 8), mat('#a0714f'));
  stem.position.y = -3.3;
  W.add(stem);

  const avatars = makeAvatars(players, sim.pids);
  for (const pid of sim.pids) W.add(avatars[pid]);
  let time = 0;

  function update(dt) {
    time += dt;
    const R = platformRadius(sim.t);
    const tilt = platformTilt(sim.seed, sim.t);
    disk.scale.set(R, 1, R);
    ring.scale.set(R, 1, R);
    plat.rotation.set(tilt.z, 0, -tilt.x);
    for (const pid of sim.pids) {
      const p = sim.P[pid];
      const a = avatars[pid];
      const h = -(tilt.x * p.x + tilt.z * p.z);
      a.position.set(p.x, (p.alive ? h : h + p.y), p.z);
      a.rotation.y = p.face;
      if (!p.alive) a.rotation.x += dt * 6;
      a.visible = p.y > -25;
      animateAnimal(a, time, { speed: Math.hypot(p.vx, p.vz), air: !p.alive });
      a.userData.parts.body.scale.setScalar(p.dashT > 0 ? 1.15 : 1);
    }
    for (const f of sim.fx) {
      if (f.k === 'bump') { ctx.sfx('bump'); gfx.burst(new THREE.Vector3(f.x, 0.8, f.z), '#ffffff', 6, 3, 0.4); if (f.power > 4) gfx.shake(0.15); }
      if (f.k === 'smash') { ctx.sfx('smash'); gfx.burst(new THREE.Vector3(f.x, 0.8, f.z), '#ffd23f', 14, 6); gfx.shake(0.35); if (f.pid === selfPid) ctx.rumble(80, 0.7); }
      if (f.k === 'dash') { ctx.sfx('dash'); const p = sim.P[f.pid]; gfx.burst(new THREE.Vector3(p.x, 0.3, p.z), '#dddddd', 5, 2, 0.35); }
      if (f.k === 'fall') {
        ctx.sfx('fall');
        if (f.pid === selfPid) { ctx.ui.big('¡FUERA!', '#ff5a5f'); ctx.rumble(200, 1); gfx.shake(0.5); }
        else ctx.ui.toast(`${players[f.pid]?.name ?? '?'} se cayó`);
      }
    }
    sim.fx.length = 0;
    const z = 4.5 + R * 1.05;
    gfx.setCamera(new THREE.Vector3(0, 4.5 + R * 1.15, z), new THREE.Vector3(0, -0.5, 0.5), Math.min(1, dt * 3));
  }
  gfx.camPos.set(0, 14.3, 13.4);
  gfx.camLook.set(0, -0.5, 0.5);
  return { update, dispose() {} };
}

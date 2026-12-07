// Vista de Patata bomba: huerto redondo; la patata con mecha va sobre la cabeza de quien la lleva.
import { THREE, mat, makeAvatars, animateAnimal } from '../render.js';
import { PA_R } from './patata.js';

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const grass = new THREE.Mesh(new THREE.CircleGeometry(60, 32), mat('#8fd16a'));
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = -0.3;
  W.add(grass);
  const field = new THREE.Mesh(new THREE.CylinderGeometry(PA_R, PA_R + 0.2, 0.5, 40), mat('#c08552'));
  field.position.y = -0.25;
  field.receiveShadow = true;
  W.add(field);
  // Surcos del huerto y valla de troncos
  for (let i = -3; i <= 3; i++) {
    const w = 2 * Math.sqrt(Math.max(0, PA_R * PA_R - (i * 2) ** 2)) - 1;
    if (w <= 0) continue;
    const s = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, 0.5), mat('#a9714b'));
    s.position.set(0, 0.02, i * 2);
    W.add(s);
  }
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 0.9, 7), mat('#8d5524'));
    post.position.set(Math.cos(a) * (PA_R + 0.3), 0.3, Math.sin(a) * (PA_R + 0.3));
    W.add(post);
  }
  // La patata
  const bomb = new THREE.Group();
  const potato = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 1), new THREE.MeshStandardMaterial({ color: '#c8a165', emissive: '#ff2200', emissiveIntensity: 0, roughness: 0.9, flatShading: true }));
  potato.scale.set(1.25, 0.9, 0.95);
  potato.castShadow = true;
  const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.45, 6), mat('#3d2b1f'));
  fuse.position.set(0.15, 0.55, 0);
  fuse.rotation.z = -0.4;
  const spark = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14, 0), new THREE.MeshBasicMaterial({ color: '#ffd23f' }));
  spark.position.set(0.25, 0.78, 0);
  bomb.add(potato, fuse, spark);
  bomb.visible = false;
  bomb.scale.setScalar(1.5);
  W.add(bomb);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.95, 28), new THREE.MeshBasicMaterial({ color: '#ff3b30', transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  ring.visible = false;
  W.add(ring);

  const avatars = makeAvatars(players, sim.pids);
  for (const pid of sim.pids) W.add(avatars[pid]);
  let time = 0, tickT = 0, fly = 0;
  const flyFrom = new THREE.Vector3();
  gfx.camPos.set(0, 15, 11.5);
  gfx.camLook.set(0, 0, 0.8);

  function update(dt) {
    time += dt;
    const h = sim.P[sim.holder];
    const live = h && !h.out && sim.pause <= 0;
    bomb.visible = !!live;
    ring.visible = !!live;
    if (live) {
      const k = 1 - Math.max(0, sim.fuse) / Math.max(0.1, sim.fuseMax); // 0 → 1 según se consume
      const target = new THREE.Vector3(h.x, 3.1, h.z);
      fly = Math.max(0, fly - dt * 5);
      if (fly > 0) bomb.position.lerpVectors(target, flyFrom, fly).y += Math.sin(fly * Math.PI) * 1.5;
      else bomb.position.copy(target);
      const beat = Math.sin(time * (6 + k * 26));
      bomb.scale.setScalar(1.5 * (1 + Math.max(0, beat) * (0.06 + k * 0.18)));
      bomb.rotation.y += dt * 2;
      potato.material.emissiveIntensity = k * k * (0.5 + 0.5 * beat);
      spark.scale.setScalar(0.7 + Math.random() * 0.8);
      ring.position.set(h.x, 0.04, h.z);
      ring.scale.setScalar(1 + Math.max(0, beat) * 0.15);
      // Tic-tac cada vez más rápido
      tickT -= dt;
      if (tickT <= 0) { tickT = 0.12 + (1 - k) * 0.6; ctx.sfx('tick'); }
    }
    for (const pid of sim.pids) {
      const p = sim.P[pid], a = avatars[pid];
      a.visible = p.connected && !p.out;
      a.position.set(p.x, 0, p.z);
      a.rotation.y = p.face;
      animateAnimal(a, time, { speed: Math.hypot(p.vx, p.vz), air: pid === sim.holder && sim.pause <= 0 });
    }
    for (const f of sim.fx) {
      if (f.k === 'pass' || f.k === 'start') {
        const from = sim.P[f.from];
        if (from) { flyFrom.set(from.x, 3.1, from.z); fly = 1; }
        ctx.sfx(f.k === 'start' ? 'whoosh' : 'swap');
        if (f.pid === selfPid) { ctx.ui.big('¡LA TIENES!', '#ff5a5f'); ctx.rumble(120, 0.6); }
        else if (f.from === selfPid) ctx.ui.big('¡PASADA!', '#3ec300');
      }
      if (f.k === 'boom') {
        const pos = new THREE.Vector3(f.x, 1.2, f.z);
        gfx.burst(pos, '#ff8c00', 26, 9, 1);
        gfx.burst(pos, '#c8a165', 14, 6, 1.2);
        gfx.burst(pos, players[f.pid]?.color ?? '#fff', 10, 5);
        gfx.shake(0.7);
        ctx.sfx('boom');
        if (f.pid === selfPid) { ctx.ui.big('¡BUM!', '#ff5a5f'); ctx.rumble(400, 1); }
      }
      if (f.k === 'dash' && f.pid === selfPid) ctx.sfx('dash');
    }
    sim.fx.length = 0;
  }
  return { update, dispose() {} };
}

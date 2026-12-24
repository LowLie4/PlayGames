// Vista de Rey de la colina: colina de hierba con la cima dorada, valla alrededor y corona para el rey.
import { THREE, mat, makeAvatars, animateAnimal } from '../render.js';
import { RC_EDGE, RC_HEIGHT, topRadius, hillY } from './reycolina.js';

function makeCrown() {
  const g = new THREE.Group();
  const gold = mat('#ffd23f', { metalness: 0.7, roughness: 0.25, emissive: '#7a5a00', emissiveIntensity: 0.4 });
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.18, 14, 1, true), gold);
  band.material.side = THREE.DoubleSide;
  g.add(band);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.22, 5), gold);
    spike.position.set(Math.cos(a) * 0.28, 0.18, Math.sin(a) * 0.28);
    g.add(spike);
    const gem = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 6), mat(i % 2 ? '#ff5a5f' : '#00a6ed'));
    gem.position.set(Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3);
    g.add(gem);
  }
  return g;
}

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const ground = new THREE.Mesh(new THREE.CircleGeometry(80, 40), mat('#7ccf6a'));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  ground.receiveShadow = true;
  W.add(ground);

  // Colina: torno con el perfil de hillY; se rehace cuando la cima encoge
  const hill = new THREE.Mesh(new THREE.BufferGeometry(), mat('#ffffff', { flatShading: true, side: THREE.DoubleSide, vertexColors: true }));
  hill.receiveShadow = true;
  W.add(hill);
  const top = new THREE.Mesh(new THREE.CircleGeometry(1, 40), mat('#ffd23f', { emissive: '#ffb400', emissiveIntensity: 0.25 }));
  top.rotation.x = -Math.PI / 2;
  top.position.y = RC_HEIGHT + 0.02;
  W.add(top);
  const flag = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6), mat('#ffffff'));
  pole.position.y = 1.2;
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.55), mat('#ff5a5f', { side: THREE.DoubleSide }));
  cloth.position.set(0.45, 2.1, 0);
  flag.add(pole, cloth);
  flag.position.y = RC_HEIGHT;
  W.add(flag);
  let builtR = -1;
  function buildHill(R) {
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const r = (i / 40) * (RC_EDGE + 0.5);
      pts.push(new THREE.Vector2(Math.max(0.001, r), hillY(r, sim.t)));
    }
    hill.geometry.dispose();
    const g = new THREE.LatheGeometry(pts.reverse(), 48);
    // Degradado por altura y anillos de hierba para que se note la pendiente
    const pos = g.attributes.position, col = [];
    const low = new THREE.Color('#4e9a3f'), high = new THREE.Color('#a8e07a'), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / RC_HEIGHT;
      const r = Math.hypot(pos.getX(i), pos.getZ(i));
      c.copy(low).lerp(high, y);
      if (Math.floor(r * 1.2) % 2) c.multiplyScalar(0.93);
      col.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    hill.geometry = g;
    builtR = R;
  }
  // Valla
  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 0.9, 0.18), mat('#a0714f'), 48);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    m4.makeTranslation(Math.cos(a) * RC_EDGE, 0.45, Math.sin(a) * RC_EDGE);
    posts.setMatrixAt(i, m4);
  }
  W.add(posts);
  const rail = new THREE.Mesh(new THREE.TorusGeometry(RC_EDGE, 0.06, 4, 64), mat('#c8956a'));
  rail.rotation.x = Math.PI / 2;
  rail.position.y = 0.7;
  W.add(rail);

  const avatars = makeAvatars(players, sim.pids);
  for (const pid of sim.pids) W.add(avatars[pid]);
  const crown = makeCrown();
  crown.visible = false;
  W.add(crown);
  let time = 0, lastPts = Math.floor(sim.P[selfPid]?.pts ?? 0);
  ctx.ui.prompt('¡Sube a la cima dorada y quédate solo arriba!');
  let hint = 4;

  function update(dt) {
    time += dt;
    if (hint > 0 && (hint -= dt) <= 0) ctx.ui.prompt('');
    const R = topRadius(sim.t);
    if (Math.abs(R - builtR) > 0.02) buildHill(R);
    top.scale.setScalar(R);
    cloth.rotation.y = Math.sin(time * 3) * 0.3;
    for (const pid of sim.pids) {
      const p = sim.P[pid], a = avatars[pid];
      a.visible = p.connected;
      a.position.set(p.x, hillY(Math.hypot(p.x, p.z), sim.t), p.z);
      a.rotation.y = p.face;
      animateAnimal(a, time, { speed: Math.hypot(p.vx, p.vz), happy: sim.king === pid, sad: p.stun > 0 });
      a.userData.parts.body.scale.setScalar(p.dashT > 0 ? 1.15 : 1);
    }
    const k = sim.P[sim.king];
    crown.visible = !!k;
    if (k) {
      const a = avatars[sim.king];
      crown.position.set(a.position.x, a.position.y + 2.05 + Math.sin(time * 4) * 0.05, a.position.z);
      crown.rotation.y = time * 1.5;
    }
    const me = sim.P[selfPid];
    if (me) {
      const pts = Math.floor(me.pts);
      if (pts > lastPts) { ctx.sfx('coin'); lastPts = pts; }
    }
    for (const f of sim.fx) {
      if (f.k === 'dash') ctx.sfx('dash');
      if (f.k === 'bump') ctx.sfx('bump');
      if (f.k === 'smash') {
        ctx.sfx('smash');
        gfx.burst(new THREE.Vector3(f.x, hillY(Math.hypot(f.x, f.z), sim.t) + 0.8, f.z), '#ffd23f', 12, 5);
        if (f.pid === selfPid) { gfx.shake(0.3); ctx.rumble(90, 0.7); }
      }
      if (f.k === 'king') {
        if (f.pid === selfPid) { ctx.ui.big('👑 ¡ERES EL REY!', '#ffd23f'); ctx.sfx('fanfare'); }
        else ctx.sfx('pop');
      }
    }
    sim.fx.length = 0;
    // Cámara: mira la colina, desplazada hacia donde estás
    const fx = me ? me.x * 0.35 : 0, fz = me ? me.z * 0.25 : 0;
    gfx.setCamera(new THREE.Vector3(fx, 10.5, 16 + fz), new THREE.Vector3(fx * 0.6, 1.2, fz * 0.6), Math.min(1, dt * 3));
  }
  gfx.camPos.set(0, 10.5, 16);
  gfx.camLook.set(0, 1.2, 0);
  return { update, dispose() { ctx.ui.prompt(''); hill.geometry.dispose(); } };
}

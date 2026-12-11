// Vista de Carrera de carretillas: una pista recta con un carril por pareja. Quien dirige va
// dentro de la carretilla y quien empuja, detrás. Conos naranjas y charcos de barro.
import { THREE, mat, makeAvatars, animateAnimal } from '../render.js';
import { CR_LEN, LANE_W, OBS } from './carretillas.js';

function makeCart(color) {
  const g = new THREE.Group();
  const tub = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.5, 0.6, 4, 1, true), mat(color, { side: THREE.DoubleSide }));
  tub.rotation.y = Math.PI / 4;
  tub.scale.set(1, 1, 1.4);
  tub.position.y = 0.75;
  tub.castShadow = true;
  const bottom = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.06, 1.0), mat(color));
  bottom.position.y = 0.46;
  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.16, 14), mat('#24203f'));
  wheel.rotation.z = Math.PI / 2;
  wheel.position.set(0, 0.3, -0.85);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.18, 8), mat('#cccccc'));
  hub.rotation.z = Math.PI / 2;
  hub.position.copy(wheel.position);
  g.add(tub, bottom, wheel, hub);
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 2.0), mat('#8d5524'));
    arm.position.set(s * 0.38, 0.55, 0.05);
    arm.rotation.x = -0.18;
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.4, 0.06), mat('#8d5524'));
    leg.position.set(s * 0.33, 0.25, 0.45);
    g.add(arm, leg);
  }
  g.userData.wheel = wheel;
  return g;
}

function makeCone() {
  const g = new THREE.Group();
  const c = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.8, 10), mat('#ff8c42'));
  c.position.y = 0.42;
  c.castShadow = true;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.21, 0.12, 10), mat('#ffffff'));
  band.position.y = 0.5;
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 0.62), mat('#ff8c42'));
  base.position.y = 0.03;
  g.add(c, band, base);
  return g;
}

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const T = sim.teams.length;
  const laneX = (ti) => (ti - (T - 1) / 2) * LANE_W;
  const width = T * LANE_W + 2;
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(80, CR_LEN + 60), mat('#7cc36a'));
  grass.rotation.x = -Math.PI / 2;
  grass.position.z = -CR_LEN / 2;
  W.add(grass);
  const track = new THREE.Mesh(new THREE.BoxGeometry(width, 0.06, CR_LEN + 8), mat('#e9c46a'));
  track.position.set(0, 0.03, -CR_LEN / 2 + 2);
  track.receiveShadow = true;
  W.add(track);
  for (let i = 0; i <= T; i++) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, CR_LEN + 8), mat('#ffffff'));
    l.position.set((i - T / 2) * LANE_W, 0.04, -CR_LEN / 2 + 2);
    W.add(l);
  }
  for (let i = 0; i < Math.ceil(width); i++) for (let j = 0; j < 2; j++) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(1, 0.08, 0.5), mat((i + j) % 2 ? '#24203f' : '#ffffff'));
    c.position.set(-width / 2 + 0.5 + i, 0.05, -CR_LEN - 0.25 + j * 0.5);
    W.add(c);
  }
  // Arco de meta
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 4, 8), mat('#ff5a5f'));
    post.position.set(s * (width / 2 + 0.3), 2, -CR_LEN);
    W.add(post);
  }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(width + 0.9, 0.5, 0.2), mat('#ffd23f'));
  bar.position.set(0, 4, -CR_LEN);
  W.add(bar);
  // Obstáculos (iguales en todos los carriles)
  const mudGeo = new THREE.CircleGeometry(0.75, 16);
  for (let ti = 0; ti < T; ti++) {
    for (const o of sim.obs) {
      if (o.k === OBS.CONO) {
        const c = makeCone();
        c.position.set(laneX(ti) + o.x, 0.06, -o.z);
        W.add(c);
      } else {
        const m = new THREE.Mesh(mudGeo, mat('#6b4226'));
        m.rotation.x = -Math.PI / 2;
        m.scale.set(1.25, 1, 1);
        m.position.set(laneX(ti) + o.x, 0.07, -o.z);
        W.add(m);
      }
    }
  }
  // Árboles a los lados
  for (let i = 0; i < 22; i++) {
    const s = i % 2 ? 1 : -1;
    const z = -(i >> 1) * 8.5 + 4;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 1.4, 7), mat('#8d5524'));
    trunk.position.set(s * (width / 2 + 3 + (i % 3)), 0.7, z);
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.3, 0), mat(i % 3 ? '#2d6a4f' : '#40916c'));
    crown.position.set(trunk.position.x, 2.2, z);
    W.add(trunk, crown);
  }

  const avatars = makeAvatars(players, sim.pids);
  const carts = sim.teams.map((tm) => {
    const col = players[tm.members[0]]?.color ?? '#ff5a5f';
    const cart = makeCart(col);
    W.add(cart);
    const sack = new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 6), mat('#d4a373'));
    sack.position.y = 0.85;
    cart.add(sack);
    for (const pid of tm.members) W.add(avatars[pid]);
    return { cart, sack, z: tm.z, x: tm.x, spin: 0 };
  });

  const mine = sim.P[selfPid] ? sim.teams[sim.P[selfPid].team] : null;
  if (mine) {
    const { drv, push } = sim.roles(mine);
    const mate = mine.members.find((p) => p !== selfPid);
    const who = mate !== undefined ? ` (con ${players[mate]?.name ?? '?'})` : '';
    ctx.ui.prompt(drv === push ? '🕹️💪 Vas solo: dirige con ←/→ y empuja alternando [A] y [B]' : selfPid === drv ? `🕹️ Diriges${who}: esquiva conos y barro con ←/→` : `💪 Empujas${who}: alterna [A] y [B]`);
  }
  let hint = 5, time = 0;
  const follow = () => mine || sim.teams.slice().sort((a, b) => b.z - a.z)[0];
  const f0 = follow();
  gfx.camPos.set(laneX(f0.ti) * 0.7 + 2.2, 11, 8);
  gfx.camLook.set(laneX(f0.ti) * 0.9, 0, -4);
  const camP = new THREE.Vector3(), camL = new THREE.Vector3();

  function update(dt) {
    time += dt;
    if (hint > 0) { hint -= dt; if (hint <= 0) ctx.ui.prompt(''); }
    sim.teams.forEach((tm, ti) => {
      const c = carts[ti];
      // Suavizado (en el invitado llegan a saltos)
      c.z += (tm.z + tm.v * 0.05 - c.z) * Math.min(1, dt * 12);
      c.x += (tm.x - c.x) * Math.min(1, dt * 12);
      const { drv, push } = sim.roles(tm);
      const X = laneX(ti) + c.x, Z = -c.z;
      c.cart.position.set(X, 0.06, Z);
      c.cart.rotation.y = (tm.crash > 0 ? Math.sin(time * 30) * 0.15 : (tm.x - c.x) * -0.6);
      c.cart.rotation.x = tm.stumble > 0 ? Math.sin(time * 25) * 0.06 : 0;
      c.spin += tm.v * dt / 0.3;
      c.cart.userData.wheel.rotation.x = c.spin;
      c.sack.visible = drv === push || drv === undefined;
      for (const pid of tm.members) {
        const a = avatars[pid], p = sim.P[pid];
        a.visible = p.active;
        if (!p.active) continue;
        const inCart = pid === drv && drv !== push;
        if (inCart) {
          a.position.set(X, 0.55, Z + 0.05);
          a.scale.setScalar(0.75);
          a.rotation.set(0, Math.PI, 0);
          animateAnimal(a, time, { happy: tm.done, sad: tm.crash > 0 });
        } else {
          a.position.set(X, 0.06, Z + 1.35);
          a.scale.setScalar(1);
          a.rotation.set(tm.v > 0.5 ? -0.4 : -0.15, Math.PI, 0);
          animateAnimal(a, time, { speed: tm.v * 1.4, happy: tm.done, sad: tm.crash > 0 || tm.stumble > 0 });
        }
      }
    });
    const f = follow();
    if (f) {
      const c = carts[f.ti];
      camP.set(laneX(f.ti) * 0.7 + c.x * 0.5 + 2.2, 11, -c.z + 8);
      camL.set(laneX(f.ti) * 0.9 + c.x * 0.5, 0, -c.z - 4);
      gfx.setCamera(camP, camL, Math.min(1, dt * 5));
    }
    const myTi = mine?.ti;
    for (const e of sim.fx) {
      const c = carts[e.ti];
      if (e.k === 'crash') {
        gfx.burst(c.cart.position.clone().setY(0.8), '#ff8c42', 12, 4);
        if (e.ti === myTi) { ctx.sfx('smash'); ctx.ui.big('¡CATAPLÁN!', '#ff5a5f'); gfx.shake(0.4); ctx.rumble(220, 1); } else ctx.sfx('bump');
      }
      if (e.k === 'stumble' && e.ti === myTi) { ctx.sfx('bad'); ctx.rumble(90, 0.5); }
      if (e.k === 'goal') {
        gfx.burst(c.cart.position.clone().setY(1.2), players[sim.teams[e.ti].members[0]]?.color ?? '#fff', 18, 5);
        if (e.ti === myTi) { ctx.sfx('fanfare'); ctx.ui.big('¡META!', '#3ec300'); gfx.confetti(70); } else ctx.sfx('good');
      }
    }
    sim.fx.length = 0;
  }

  return { update, dispose() { ctx.ui.prompt(''); } };
}

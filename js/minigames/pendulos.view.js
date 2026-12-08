// Vista de Esquiva el péndulo: un pasillo de baldosas entre muros bajos, con pórticos de los que
// cuelgan hachas de goma (rosas y blanditas, pero empujan) que barren de lado a lado.
import { THREE, mat, makeAvatars, animateAnimal } from '../render.js';
import { PE_START, PE_GOAL, PE_HALF, PIV_Y, ARM, bladeAt } from './pendulos.js';

function makeAxe() {
  const g = new THREE.Group();
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, ARM, 8), mat('#8d99ae'));
  arm.position.y = -ARM / 2;
  g.add(arm);
  // Hoja: media luna gruesa de goma
  const blade = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.36, 24, 1, false, -Math.PI / 2, Math.PI), mat('#f15bb5', { emissive: '#f15bb5', emissiveIntensity: 0.15 }));
  blade.rotation.x = Math.PI / 2;
  blade.position.y = -ARM + 0.6;
  blade.castShadow = true;
  const edge = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.1, 6, 24, Math.PI), mat('#ffffff'));
  edge.rotation.z = Math.PI;
  edge.position.y = -ARM + 0.6;
  const hub = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), mat('#ffd23f'));
  hub.position.y = -ARM + 0.6;
  g.add(blade, edge, hub);
  return g;
}

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const len = PE_START - PE_GOAL + 8;
  const midZ = (PE_START + PE_GOAL) / 2;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(70, len + 40), mat('#9ad1d4'));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.6, midZ);
  W.add(ground);
  // Baldosas a cuadros
  for (let r = 0, z = PE_GOAL - 2; z < PE_START + 3; z += 1.6, r++) {
    for (let i = 0; i < 4; i++) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.2, 1.6), mat(r % 2 === i % 2 ? '#f1faee' : '#a8dadc'));
      t.position.set(-PE_HALF + 0.8 + i * 1.6, -0.1, z);
      t.receiveShadow = true;
      W.add(t);
    }
  }
  for (const s of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, len), mat('#457b9d'));
    wall.position.set(s * (PE_HALF + 0.25), 0.25, midZ);
    W.add(wall);
  }
  for (let i = 0; i < 7; i++) for (let j = 0; j < 2; j++) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(PE_HALF * 2 / 7, 0.05, 0.5), mat((i + j) % 2 ? '#24203f' : '#ffffff'));
    c.position.set(-PE_HALF + (i + 0.5) * (PE_HALF * 2 / 7), 0.03, PE_GOAL - 0.25 + j * 0.5);
    W.add(c);
  }
  // Pórticos (anchos: el hacha sale por fuera del pasillo) y hachas
  const GATE = ARM * Math.sin(Math.max(...sim.plan.map((pd) => pd.A))) + 1.5;
  const axes = sim.plan.map((pd) => {
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, PIV_Y + 0.6, 0.5), mat('#e9c46a'));
      post.position.set(s * GATE, (PIV_Y + 0.6) / 2 - 0.2, pd.z);
      post.castShadow = true;
      W.add(post);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(GATE * 2 + 0.5, 0.5, 0.5), mat('#e9c46a'));
    beam.position.set(0, PIV_Y + 0.3, pd.z);
    W.add(beam);
    const axe = makeAxe();
    axe.position.set(0, PIV_Y, pd.z);
    W.add(axe);
    // Sombra de la hoja en el suelo
    const sh = new THREE.Mesh(new THREE.CircleGeometry(0.9, 16), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.2 }));
    sh.rotation.x = -Math.PI / 2;
    sh.scale.set(1.3, 0.35, 1);
    sh.position.set(0, 0.02, pd.z);
    W.add(sh);
    return { axe, sh, pd, whoosh: 0 };
  });

  const avatars = makeAvatars(players, sim.pids);
  for (const pid of sim.pids) { avatars[pid].rotation.y = Math.PI; W.add(avatars[pid]); }
  const me = sim.P[selfPid];
  const follow = () => me || sim.pids.map((p) => sim.P[p]).sort((a, b) => a.z - b.z)[0];
  const camP = new THREE.Vector3(), camL = new THREE.Vector3();
  const f0 = follow();
  gfx.camPos.set(0, 9, f0.z + 10);
  gfx.camLook.set(0, 1, f0.z - 5);
  let time = 0;
  ctx.ui.prompt('↑ para avanzar · ¡que no te pille el hacha!');
  let hint = 3.5;

  function update(dt) {
    time += dt;
    if (hint > 0) { hint -= dt; if (hint <= 0) ctx.ui.prompt(''); }
    for (const a of axes) {
      const b = bladeAt(a.pd, sim.t);
      a.axe.rotation.z = b.th;
      a.sh.position.x = b.bx;
      a.sh.material.opacity = Math.max(0, 0.35 - (b.by - 0.7) * 0.08);
      // Silbido al pasar por abajo (solo los cercanos a la cámara)
      const low = b.by < 1.2;
      if (low && !a.whoosh && Math.abs(a.pd.z - gfx.camLook.z) < 9) ctx.sfx('whoosh');
      a.whoosh = low;
    }
    for (const pid of sim.pids) {
      const p = sim.P[pid], av = avatars[pid];
      av.visible = p.connected;
      av.position.set(p.x, p.stun > 0 ? Math.sin((p.stun / 0.9) * Math.PI) * 0.8 : 0, p.z);
      av.rotation.z = p.stun > 0 ? Math.sin(time * 25) * 0.4 : 0;
      const sp = Math.hypot(p.vx, p.vz);
      if (sp > 0.3 && p.stun <= 0) av.rotation.y = Math.atan2(p.vx, p.vz);
      animateAnimal(av, time, { speed: sp, happy: p.done, sad: p.stun > 0 });
    }
    const f = follow();
    if (f) {
      camP.set(f.x * 0.3, 9, f.z + 10);
      camL.set(f.x * 0.3, 1, f.z - 5);
      gfx.setCamera(camP, camL, Math.min(1, dt * 4));
    }
    for (const e of sim.fx) {
      const p = sim.P[e.pid];
      if (!p) continue;
      if (e.k === 'hit') {
        gfx.burst(new THREE.Vector3(p.x, 1, p.z), '#f15bb5', 14, 5);
        if (e.pid === selfPid) { ctx.sfx('bonk'); ctx.ui.big('¡ZAS!', '#ff5a5f'); gfx.shake(0.5); ctx.rumble(250, 1); } else ctx.sfx('bump');
      }
      if (e.k === 'near' && e.pid === selfPid) { ctx.sfx('coin'); ctx.ui.big('¡Por los pelos!', '#ffd23f'); }
      if (e.k === 'goal') {
        gfx.burst(new THREE.Vector3(p.x, 1.2, p.z), players[e.pid]?.color ?? '#fff', 18, 5);
        if (e.pid === selfPid) { ctx.sfx('fanfare'); ctx.ui.big('¡META!', '#3ec300'); gfx.confetti(80); } else ctx.sfx('good');
      }
    }
    sim.fx.length = 0;
  }

  return { update, dispose() { ctx.ui.prompt(''); } };
}

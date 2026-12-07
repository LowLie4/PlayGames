// Vista de Estatuas: pista en el bosque con un búho gigante sobre un tocón al fondo.
import { THREE, mat, makeAvatars, animateAnimal, makeLabel } from '../render.js';
import { OWL, ES_START, ES_GOAL, owlAt } from './estatuas.js';

function makeOwl() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(1.5, 16, 12), mat('#8d6e63'));
  body.scale.set(1, 1.25, 0.95);
  body.position.y = 1.8;
  body.castShadow = true;
  const belly = new THREE.Mesh(new THREE.SphereGeometry(1.1, 14, 10), mat('#e9d8a6'));
  belly.scale.set(1, 1.15, 0.6);
  belly.position.set(0, 1.6, 0.85);
  g.add(body, belly);
  const eyes = [];
  for (const s of [-1, 1]) {
    const white = new THREE.Mesh(new THREE.SphereGeometry(0.48, 14, 10), new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffcc00', emissiveIntensity: 0 }));
    white.position.set(s * 0.55, 2.55, 1.05);
    white.scale.z = 0.5;
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), mat('#24203f'));
    pupil.position.set(s * 0.55, 2.55, 1.32);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat('#6d4c41'));
    lid.position.copy(white.position);
    lid.rotation.x = Math.PI / 2 + 0.2;
    lid.scale.z = 0.6;
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.7, 6), mat('#6d4c41'));
    tuft.position.set(s * 0.9, 3.55, 0.1);
    tuft.rotation.z = -s * 0.35;
    g.add(white, pupil, lid, tuft);
    eyes.push({ white, pupil, lid });
  }
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.45, 6), mat('#ffb400'));
  beak.position.set(0, 2.15, 1.35);
  beak.rotation.x = Math.PI / 2 + 0.5;
  g.add(beak);
  for (const s of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.SphereGeometry(0.7, 10, 8), mat('#6d4c41'));
    wing.scale.set(0.35, 1, 0.8);
    wing.position.set(s * 1.4, 1.7, -0.1);
    g.add(wing);
  }
  g.userData.eyes = eyes;
  return g;
}

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const grass = new THREE.Mesh(new THREE.CircleGeometry(70, 32), mat('#6bbf59'));
  grass.rotation.x = -Math.PI / 2;
  grass.receiveShadow = true;
  W.add(grass);
  const track = new THREE.Mesh(new THREE.BoxGeometry(16, 0.06, ES_START - ES_GOAL + 4), mat('#e9c46a'));
  track.position.set(0, 0.03, (ES_START + ES_GOAL) / 2);
  track.receiveShadow = true;
  W.add(track);
  for (let z = ES_GOAL; z <= ES_START; z += 2) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(16, 0.07, 0.08), mat('#d4a373'));
    m.position.set(0, 0.04, z);
    W.add(m);
  }
  const startLine = new THREE.Mesh(new THREE.BoxGeometry(16, 0.08, 0.3), mat('#ffffff'));
  startLine.position.set(0, 0.05, ES_START + 0.4);
  W.add(startLine);
  // Meta a cuadros
  for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(1, 0.09, 0.5), mat((i + j) % 2 ? '#24203f' : '#ffffff'));
    c.position.set(-7.5 + i, 0.05, ES_GOAL - 0.25 + j * 0.5);
    W.add(c);
  }
  // Árboles alrededor
  for (let i = 0; i < 18; i++) {
    const side = i % 2 ? 1 : -1;
    const z = ES_GOAL - 4 + (i >> 1) * 3.2;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, 1.6, 7), mat('#8d5524'));
    trunk.position.set(side * (10 + (i % 3)), 0.8, z);
    const crown = new THREE.Mesh(new THREE.ConeGeometry(1.6, 3.2, 7), mat(i % 3 ? '#2d6a4f' : '#40916c'));
    crown.position.set(side * (10 + (i % 3)), 3, z);
    crown.castShadow = true;
    W.add(trunk, crown);
  }
  const stump = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.1, 1.6, 14), mat('#8d5524'));
  stump.position.set(0, 0.8, ES_GOAL - 4);
  W.add(stump);
  const owl = makeOwl();
  owl.position.set(0, 1.5, ES_GOAL - 4);
  W.add(owl);

  const avatars = makeAvatars(players, sim.pids);
  for (const pid of sim.pids) { avatars[pid].rotation.y = Math.PI; W.add(avatars[pid]); }
  gfx.camPos.set(0, 10, 18);
  gfx.camLook.set(0, 0.5, -2.5);
  let time = 0, lastSeg = -1, lastPrompt = null;
  const tags = {};
  for (const pid of sim.pids) tags[pid] = null;

  function update(dt) {
    time += dt;
    const o = owlAt(sim.plan, sim.t);
    // Giro del búho: de espaldas (π) a mirando (0); el amago se queda a medias
    const ease = (u) => u * u * (3 - 2 * u);
    let rot = Math.PI;
    if (o.s === OWL.TURN) rot = Math.PI * (1 - ease(o.u));
    else if (o.s === OWL.WATCH) rot = 0;
    else if (o.s === OWL.FAKE) rot = Math.PI * (1 - 0.45 * Math.sin(Math.PI * o.u));
    owl.rotation.y = rot + (o.s === OWL.SLEEP ? Math.sin(time * 1.5) * 0.05 : 0);
    owl.position.y = 1.5 + (o.s === OWL.SLEEP ? Math.sin(time * 2) * 0.05 : 0);
    for (const e of owl.userData.eyes) {
      e.lid.visible = o.s === OWL.SLEEP;
      e.white.material.emissiveIntensity = o.s === OWL.WATCH ? 0.6 + Math.sin(time * 12) * 0.2 : 0;
    }
    if (o.i !== lastSeg) {
      lastSeg = o.i;
      if (o.s === OWL.TURN || o.s === OWL.FAKE) ctx.sfx('hoot');
      if (o.s === OWL.WATCH) gfx.shake(0.1);
    }
    const me = sim.P[selfPid];
    let pr = '';
    if (me && !me.done) pr = me.stun > 0 ? '😵' : o.s === OWL.SLEEP ? '¡CORRE! 🏃' : o.s === OWL.WATCH ? '🗿 ¡QUIETO!' : '⚠️ ¡FRENA!';
    if (pr !== lastPrompt) { lastPrompt = pr; ctx.ui.prompt(pr); }
    for (const pid of sim.pids) {
      const p = sim.P[pid], a = avatars[pid];
      a.visible = p.connected;
      a.position.set(p.x, 0, p.z);
      a.rotation.z = p.stun > 0 ? Math.sin(time * 20) * 0.25 : 0;
      animateAnimal(a, time, { speed: Math.abs(p.vz) + Math.abs(p.vx) * 0.5, happy: p.done });
    }
    for (const f of sim.fx) {
      const p = sim.P[f.pid];
      if (f.k === 'caught') {
        gfx.burst(new THREE.Vector3(p.x, 1, p.z), '#ffffff', 14, 4);
        ctx.sfx('bad');
        if (f.pid === selfPid) { ctx.ui.big('¡TE VI!', '#ff5a5f'); gfx.shake(0.4); ctx.rumble(250, 1); }
      }
      if (f.k === 'goal') {
        gfx.burst(new THREE.Vector3(p.x, 1.2, p.z), players[f.pid]?.color ?? '#fff', 18, 5);
        if (f.pid === selfPid) { ctx.sfx('fanfare'); ctx.ui.big('¡META!', '#3ec300'); gfx.confetti(80); }
        else ctx.sfx('good');
      }
    }
    sim.fx.length = 0;
  }
  return { update, dispose() { ctx.ui.prompt(''); } };
}

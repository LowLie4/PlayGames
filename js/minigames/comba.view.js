// Vista de Comba gigante: patio con dos animales que giran una cuerda enorme; los jugadores
// saltan en fila en el centro. Corazones sobre cada uno.
import { THREE, mat, makeAvatars, makeAnimal, animateAnimal, makeLabel } from '../render.js';
import { ropeAngle, jumpH, CO_LIVES } from './comba.js';

const AXIS_Y = 2.5, BULGE = 2.4;

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const n = sim.pids.length;
  const gap = Math.min(1.25, 9 / Math.max(1, n));
  const half = Math.max(4.2, ((n - 1) * gap) / 2 + 2.6); // media longitud de la cuerda
  const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 32), mat('#8ecae6'));
  ground.rotation.x = -Math.PI / 2;
  W.add(ground);
  const patio = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 6, 0.1, 7), mat('#f4a261'));
  patio.position.y = 0.05;
  patio.receiveShadow = true;
  W.add(patio);
  // Rayas del patio
  for (let i = -3; i <= 3; i++) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.11, 6.6), mat('#ffe8d6'));
    l.position.set(i * (half / 3), 0.06, 0);
    W.add(l);
  }
  // Giradores y postes
  const turners = [];
  for (const s of [-1, 1]) {
    const a = makeAnimal(s < 0 ? 'oso' : 'rana', s < 0 ? '#bc6c25' : '#2a9d8f');
    a.scale.setScalar(1.5);
    a.position.set(s * (half + 0.9), 0.1, 0);
    a.rotation.y = -s * Math.PI / 2;
    W.add(a);
    turners.push(a);
  }
  // Cuerda: un arco plano por el centro que gira alrededor del eje X
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const x = -half + (i / 40) * half * 2;
    const k = x / half;
    pts.push(new THREE.Vector3(x, -BULGE * (1 - k ** 6), 0));
  }
  const rope = new THREE.Group();
  rope.position.y = AXIS_Y;
  const ropeMesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.07, 6), mat('#e63946', { emissive: '#e63946', emissiveIntensity: 0.25 }));
  ropeMesh.castShadow = true;
  rope.add(ropeMesh);
  W.add(rope);
  // Sombra de la cuerda en el suelo (ayuda a ver cuándo pasa)
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, 0.25), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.25 }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.12;
  W.add(shadow);

  const avatars = makeAvatars(players, sim.pids);
  const hearts = {};
  sim.pids.forEach((pid, i) => {
    const a = avatars[pid];
    a.userData.x = (i - (n - 1) / 2) * gap;
    a.position.set(a.userData.x, 0.1, 0);
    a.rotation.y = 0;
    W.add(a);
    hearts[pid] = { key: '', s: null };
  });
  function setHearts(pid, text) {
    const h = hearts[pid];
    if (h.key === text) return;
    h.key = text;
    if (h.s) { avatars[pid].remove(h.s); h.s.material.map.dispose(); h.s.material.dispose(); }
    h.s = makeLabel(text, '#ffffff');
    h.s.position.y = 2.85;
    h.s.scale.set(1.8, 0.45, 1);
    avatars[pid].add(h.s);
  }

  gfx.camPos.set(0, 4.2, 10 + half * 0.35);
  gfx.camLook.set(0, 1.3, 0);
  let time = 0, hint = 3;
  ctx.ui.prompt('¡Salta con [A] cuando pase la cuerda!');

  function jump() {
    const me = sim.P[selfPid];
    if (!me || me.out || !me.active) return;
    ctx.sendAction({ k: 'jump', t: sim.t });
  }

  function update(dt, inp = {}, playing) {
    time += dt;
    if (hint > 0) { hint -= dt; if (hint <= 0) ctx.ui.prompt(''); }
    if (playing && inp.aPress) jump();
    const ang = ropeAngle(sim.plan, sim.t);
    rope.rotation.x = ang;
    // Sombra: más marcada cuanto más baja va la cuerda
    const low = (1 + Math.cos(ang)) / 2;
    shadow.position.z = -Math.sin(ang) * BULGE * 0.9;
    shadow.material.opacity = 0.08 + low * 0.3;
    turners.forEach((a, i) => {
      a.userData.parts.hands.forEach((h) => { h.position.y = 0.6 + Math.max(0, Math.cos(ang + i)) * 0.3; });
      animateAnimal(a, time, { speed: 0.5 });
    });
    for (const pid of sim.pids) {
      const p = sim.P[pid], a = avatars[pid];
      a.visible = p.active;
      const y = p.out ? 0 : jumpH(sim.t - p.jumpT);
      const hurt = sim.t - p.hitT < 0.6;
      a.position.set(a.userData.x, 0.1 + y, p.out ? -2.6 : 0);
      a.rotation.z = hurt ? Math.sin(time * 30) * 0.3 : 0;
      a.rotation.x = p.out ? 0.2 : 0;
      animateAnimal(a, time, { air: y > 0.05, sad: p.out || hurt, happy: false });
      setHearts(pid, p.out ? '💤' : '❤️'.repeat(Math.max(0, p.lives)) + '🖤'.repeat(Math.max(0, CO_LIVES - p.lives)));
    }
    for (const f of sim.fx) {
      if (f.k === 'pass') ctx.sfx('hihat');
      if (f.k === 'jump' && f.pid === selfPid) ctx.sfx('jump');
      if (f.k === 'hit') {
        const a = avatars[f.pid];
        if (a) gfx.burst(a.position.clone().setY(0.6), '#ffffff', 10, 3);
        if (f.pid === selfPid) { ctx.sfx('bonk'); ctx.ui.big('¡AY!', '#ff5a5f'); ctx.rumble(160, 0.8); gfx.shake(0.3); }
        else ctx.sfx('bump');
      }
      if (f.k === 'out' && f.pid === selfPid) { ctx.sfx('fall'); ctx.ui.big('¡Eliminado!', '#ff5a5f'); }
    }
    sim.fx.length = 0;
  }

  return { update, onTap: () => jump(), dispose() { ctx.ui.prompt(''); } };
}

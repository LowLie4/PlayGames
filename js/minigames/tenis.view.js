// Vista del Tenis por equipos: pista azul sobre césped, red en medio, raquetas en la mano y un aro
// de color bajo los pies de cada equipo. Una marca en el suelo dice dónde va a botar la bola y, si
// apuntas con el ratón, una diana muestra a dónde la mandarás.
import { THREE, mat, makeAvatars, animateAnimal } from '../render.js';
import { HW, HL, NET_H, BR, predictBounce } from './tenis.js';

const TEAM_COL = ['#ff8c42', '#9b5de5'];
const TEAM_NAME = ['naranja', 'morado'];

function makeRacket() {
  const g = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.35, 6), mat('#6d4c41'));
  handle.position.y = 0.17;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.03, 6, 16), mat('#ff5a5f'));
  ring.position.y = 0.55;
  const strings = new THREE.Mesh(new THREE.CircleGeometry(0.19, 12), new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.5, side: THREE.DoubleSide }));
  strings.position.y = 0.55;
  g.add(handle, ring, strings);
  return g;
}

function ringMesh(r, w, color, opacity = 0.9) {
  const m = new THREE.Mesh(new THREE.RingGeometry(r - w, r, 28), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  return m;
}

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), mat('#6ab04c'));
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = -0.02;
  W.add(grass);
  const court = new THREE.Mesh(new THREE.PlaneGeometry(HW * 2 + 3, HL * 2 + 5), mat('#2a9d8f'));
  court.rotation.x = -Math.PI / 2;
  W.add(court);
  const inside = new THREE.Mesh(new THREE.PlaneGeometry(HW * 2, HL * 2), mat('#1d6fa5'));
  inside.rotation.x = -Math.PI / 2;
  inside.position.y = 0.005;
  W.add(inside);
  const line = (w, d, x, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat('#ffffff')); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.01, z); W.add(m); };
  line(HW * 2 + 0.1, 0.1, 0, HL); line(HW * 2 + 0.1, 0.1, 0, -HL);
  line(0.1, HL * 2, HW, 0); line(0.1, HL * 2, -HW, 0);
  line(HW * 2, 0.08, 0, HL * 0.5); line(HW * 2, 0.08, 0, -HL * 0.5); line(0.08, HL, 0, 0);
  // Red
  const net = new THREE.Mesh(new THREE.BoxGeometry(HW * 2 + 1, NET_H - 0.1, 0.04), new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.55 }));
  net.position.y = (NET_H - 0.1) / 2;
  const band = new THREE.Mesh(new THREE.BoxGeometry(HW * 2 + 1, 0.1, 0.06), mat('#ffffff'));
  band.position.y = NET_H - 0.05;
  W.add(net, band);
  for (const s of [-1, 1]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, NET_H + 0.1, 8), mat('#333333')); post.position.set(s * (HW + 0.5), (NET_H + 0.1) / 2, 0); W.add(post); }
  // Bola, sombra, marca de bote y diana
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BR * 1.4, 12, 8), mat('#e9ff70', { emissive: '#c7f000', emissiveIntensity: 0.3 }));
  ball.castShadow = true;
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(BR * 1.3, 12), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.3, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  const mark = ringMesh(0.45, 0.12, '#ffffff');
  const markIn = ringMesh(0.18, 0.18, '#ffffff', 0.7);
  const aim = ringMesh(0.35, 0.07, '#ffd23f', 0.8);
  W.add(ball, shadow, mark, markIn, aim);

  const avatars = makeAvatars(players, sim.pids);
  const rackets = {}, feet = {};
  for (const pid of sim.pids) {
    const av = avatars[pid];
    W.add(av);
    const r = makeRacket();
    r.position.set(0.45, 0.6, 0.1);
    av.add(r);
    rackets[pid] = r;
    const f = ringMesh(0.55, 0.1, TEAM_COL[sim.team[pid]], 0.85);
    W.add(f);
    feet[pid] = f;
  }
  const me = sim.P[selfPid];
  const side = me ? me.team : 0;
  const s = side ? -1 : 1;
  const camP = new THREE.Vector3(0, 11.5, s * (HL + 7.5)), camL = new THREE.Vector3(0, 0, -s * 1.5);
  gfx.setCamera(camP, camL, 1);
  let time = 0, hint = 5;
  ctx.ui.prompt(me ? `Equipo ${TEAM_NAME[me.team]} · ¡ve a la marca donde bota la bola!` : '🎾 Tenis por equipos');

  function update(dt) {
    time += dt;
    if (hint > 0) { hint -= dt; if (hint <= 0) ctx.ui.prompt(''); }
    const b = sim.ball, st = sim.st;
    const live = st.last !== -2;
    ball.visible = shadow.visible = live;
    ball.position.set(b.x, b.y, b.z);
    shadow.position.set(b.x, 0.015, b.z);
    shadow.material.opacity = Math.max(0.08, 0.35 - b.y * 0.05);
    // Marca de bote: dónde caerá la bola que hay que devolver
    const pb = live && st.last >= 0 && st.bounces === 0 && st.wait <= 0 ? predictBounce(b) : null;
    mark.visible = markIn.visible = !!pb;
    if (pb) {
      const col = TEAM_COL[1 - st.last];
      mark.material.color.set(col); markIn.material.color.set(col);
      mark.position.set(pb.x, 0.02, pb.z); markIn.position.set(pb.x, 0.02, pb.z);
      const k = 1 + Math.min(1.5, pb.t) * 0.6;
      mark.scale.setScalar(k);
    }
    // Diana del ratón (a dónde mandarás la bola)
    const inp = me?.inp;
    aim.visible = !!(inp && inp.aim && inp.tz * s < 0);
    if (aim.visible) aim.position.set(Math.max(-HW, Math.min(HW, inp.tx)), 0.03, inp.tz);
    for (const pid of sim.pids) {
      const p = sim.P[pid], av = avatars[pid];
      av.visible = feet[pid].visible = p.connected;
      av.position.set(p.x, 0, p.z);
      const sp = Math.hypot(p.vx, p.vz);
      // Mira hacia la bola
      av.rotation.y = Math.atan2(b.x - p.x, b.z - p.z);
      animateAnimal(av, time, { speed: sp });
      feet[pid].position.set(p.x, 0.02, p.z);
      const r = rackets[pid];
      r.rotation.z = p.swing > 0 ? -1.6 * Math.sin((p.swing / 0.3) * Math.PI) : -0.3;
      r.rotation.x = p.swing > 0 ? -0.6 : 0;
    }
    for (const e of sim.fx) {
      const mine = e.pid === selfPid;
      if (e.k === 'hit' || e.k === 'lob' || e.k === 'serve') ctx.sfx('clack');
      if (e.k === 'smash') { ctx.sfx('smash'); gfx.burst(new THREE.Vector3(b.x, b.y, b.z), '#e9ff70', 10, 4); }
      if (mine && e.k !== 'point') ctx.rumble(40, 0.4);
      if (e.k === 'bounce') ctx.sfx('tick');
      if (e.k === 'net') ctx.sfx('bump');
      if (e.k === 'point') {
        const ours = me && e.team === me.team;
        const why = { red: '¡A la red!', fuera: '¡Fuera!', dos: '¡Doble bote!', propio: '¡En su campo!' }[e.why] || '';
        ctx.sfx(me ? (ours ? 'coin' : 'bad') : 'points');
        ctx.ui.big(`${why} Punto ${TEAM_NAME[e.team]}`.trim(), TEAM_COL[e.team]);
        if (ours && mine) gfx.confetti(30);
      }
    }
    sim.fx.length = 0;
  }

  return {
    update,
    aimAt: (sx, sy) => gfx.groundPoint(sx, sy, 0),
    dispose() { ctx.ui.prompt(''); },
  };
}

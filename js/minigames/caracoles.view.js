// Vista de la Carrera de caracoles: pista de lado con una cuesta; cada uno monta su caracol.
import { THREE, mat, makeAvatars, animateAnimal } from '../render.js';
import { CA_LEN, trackY, HILL, streakMult } from './caracoles.js';

function makeSnail(color) {
  const g = new THREE.Group();
  const bodyM = mat('#c9e4a6');
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 1.3, 4, 10), bodyM);
  body.rotation.z = Math.PI / 2;
  body.position.set(0.1, 0.32, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10), bodyM);
  head.position.set(0.95, 0.55, 0);
  g.add(body, head);
  for (const s of [-1, 1]) {
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.55, 6), bodyM);
    stalk.position.set(1.05, 0.98, s * 0.14);
    stalk.rotation.z = -0.35;
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), mat('#ffffff'));
    eye.position.set(1.16, 1.26, s * 0.14);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), mat('#24203f'));
    pupil.position.set(1.24, 1.27, s * 0.14);
    g.add(stalk, eye, pupil);
  }
  const shell = new THREE.Group();
  const shellM = mat(color);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.24, 8, 18), shellM);
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10), mat(color, { emissive: color, emissiveIntensity: 0.15 }));
  core.scale.z = 0.8;
  const swirl = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.06, 6, 14), mat('#ffffff'));
  swirl.position.z = 0.3;
  const swirl2 = swirl.clone();
  swirl2.position.z = -0.3;
  shell.add(ring, core, swirl, swirl2);
  shell.position.set(-0.1, 0.95, 0);
  g.add(shell);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.userData = { shell, head, body };
  return g;
}

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const n = sim.pids.length;
  const LANE = 1.7;
  const laneZ = (i) => (i - (n - 1) / 2) * LANE;
  const width = n * LANE + 1.2;
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(140, 60), mat('#8ed36b'));
  grass.rotation.x = -Math.PI / 2;
  grass.position.set(CA_LEN / 2, -0.02, 0);
  grass.receiveShadow = true;
  W.add(grass);
  // Pista con la cuesta (plano deformado)
  const seg = 120;
  const geo = new THREE.PlaneGeometry(CA_LEN + 8, width, seg, 1);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, trackY(pos.getX(i) + CA_LEN / 2) + 0.02);
  geo.computeVertexNormals();
  const track = new THREE.Mesh(geo, mat('#c8a27a'));
  track.position.x = CA_LEN / 2; // de -4 a CA_LEN + 4
  track.receiveShadow = true;
  W.add(track);
  // Separadores de calles
  for (let i = 0; i <= n; i++) {
    const z = laneZ(i) - LANE / 2;
    const pts = [];
    for (let x = -4; x <= CA_LEN + 4; x += 0.5) pts.push(new THREE.Vector3(x, trackY(x) + 0.05, z));
    W.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#ffffff' })));
  }
  // Salida y meta
  const start = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, width), mat('#ffffff'));
  start.position.set(0, 0.04, 0);
  W.add(start);
  for (let j = 0; j < Math.ceil(width / 0.5); j++) for (let i = 0; i < 2; i++) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.5), mat((i + j) % 2 ? '#24203f' : '#ffffff'));
    c.position.set(CA_LEN + i * 0.5, 0.05, -width / 2 + 0.25 + j * 0.5);
    W.add(c);
  }
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3, 6), mat('#ffffff'));
    post.position.set(CA_LEN + 0.5, 1.5, s * (width / 2 + 0.2));
    W.add(post);
  }
  const banner = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.6, width + 0.4), mat('#ff5a5f'));
  banner.position.set(CA_LEN + 0.5, 2.8, 0);
  W.add(banner);
  // Lechugas y setas de adorno a los lados
  for (let i = 0; i < 20; i++) {
    const x = -2 + i * 1.8, s = i % 2 ? 1 : -1;
    const z = s * (width / 2 + 1 + ((i * 7) % 5) * 0.4);
    if (i % 3) {
      const l = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 0), mat(i % 2 ? '#52b788' : '#74c69d'));
      l.position.set(x, 0.3, z);
      l.scale.y = 0.7;
      W.add(l);
    } else {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.4, 6), mat('#fff3e0'));
      st.position.set(x, 0.2, z);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat('#ff5a5f'));
      cap.position.set(x, 0.38, z);
      W.add(st, cap);
    }
  }
  // Cartel de la cuesta
  const signPost = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.6, 6), mat('#8d5524'));
  signPost.position.set(HILL[0] - 0.5, 0.8, -width / 2 - 0.6);
  const sign = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.5, 3), mat('#ffd23f'));
  sign.position.set(HILL[0] - 0.5, 1.7, -width / 2 - 0.6);
  sign.rotation.x = Math.PI / 2;
  sign.rotation.z = Math.PI / 2;
  W.add(signPost, sign);

  const avatars = makeAvatars(players, sim.pids);
  const snails = {}, trails = {};
  const slimeM = new THREE.MeshBasicMaterial({ color: '#d8f3dc', transparent: true, opacity: 0.55 });
  const slimeG = new THREE.CircleGeometry(0.28, 10);
  sim.pids.forEach((pid, i) => {
    const s = makeSnail(players[pid]?.color ?? '#ffffff');
    s.position.z = laneZ(i);
    W.add(s);
    const a = avatars[pid];
    a.scale.setScalar(0.55);
    a.position.set(-0.15, 1.35, 0);
    a.rotation.y = Math.PI / 2;
    s.add(a);
    snails[pid] = s;
    trails[pid] = { list: [], lastX: 0 };
  });

  // Indicador A/B
  const pad = document.createElement('div');
  pad.className = 'caracol-pad';
  pad.innerHTML = '<span class="cp-k" data-k="0">A</span><span class="cp-k" data-k="1">B</span><div class="cp-racha"></div>';
  ctx.ui.layer.appendChild(pad);
  const kEls = [...pad.querySelectorAll('.cp-k')];
  const rachaEl = pad.querySelector('.cp-racha');
  const me = sim.P[selfPid];
  pad.hidden = !me;

  const follow = () => me || sim.pids.map((p) => sim.P[p]).sort((a, b) => b.x - a.x)[0];
  const f0 = follow();
  gfx.camPos.set((f0?.x ?? 0) + 1, 6.5, 6 + n * 1.2);
  gfx.camLook.set((f0?.x ?? 0) + 3, 0.8, 0);
  let time = 0, lastNext = -2, lastRacha = '';

  function update(dt) {
    time += dt;
    sim.pids.forEach((pid) => {
      const p = sim.P[pid], s = snails[pid];
      s.visible = p.connected;
      const x = p.x;
      const y = trackY(x);
      const slope = (trackY(x + 0.3) - trackY(x - 0.3)) / 0.6;
      s.position.x = x;
      s.position.y = y;
      s.rotation.z = Math.atan(slope);
      const wob = Math.min(1, p.v / 3);
      const { body, head, shell } = s.userData;
      body.scale.x = 1 + Math.sin(time * 14) * 0.08 * wob;
      head.position.x = 0.95 + Math.sin(time * 14) * 0.06 * wob;
      shell.rotation.z = p.slip > 0 ? Math.sin(time * 30) * 0.3 : Math.sin(time * 7) * 0.05 * wob;
      s.rotation.y = p.slip > 0 ? Math.sin(time * 25) * 0.25 : 0;
      animateAnimal(avatars[pid], time, { happy: p.done, sad: p.slip > 0 });
      // Rastro de baba
      const tr = trails[pid];
      if (x - tr.lastX > 0.6) {
        tr.lastX = x;
        let m;
        if (tr.list.length < 40) { m = new THREE.Mesh(slimeG, slimeM); m.rotation.x = -Math.PI / 2; W.add(m); tr.list.push(m); }
        else { m = tr.list.shift(); tr.list.push(m); }
        m.position.set(x - 0.6, trackY(x - 0.6) + 0.04, s.position.z);
        m.scale.set(1.6, 1, 1);
      }
    });
    if (me) {
      const next = me.lastK === 0 ? 1 : me.lastK === 1 ? 0 : -1;
      const key = me.slip > 0 ? 's' : String(next);
      if (key !== lastNext) {
        lastNext = key;
        kEls.forEach((el, k) => {
          el.classList.toggle('cp-sig', me.slip <= 0 && (next === -1 || next === k));
          el.classList.toggle('cp-mal', me.slip > 0);
        });
      }
      const r = me.done ? '🏁' : me.streak >= 3 ? `racha ${me.streak} · ×${streakMult(me.streak).toFixed(2)}` : '';
      if (r !== lastRacha) { lastRacha = r; rachaEl.textContent = r; }
    }
    const f = follow();
    if (f) {
      // Encuadre: tu caracol y, en lo posible, los rivales (el más adelantado y el más rezagado)
      const xs = sim.pids.filter((pid) => sim.P[pid].connected).map((pid) => Math.min(sim.P[pid].x, CA_LEN + 1));
      const lo = Math.min(...xs), hi = Math.max(...xs);
      const own = Math.min(f.x, CA_LEN + 1);
      const cx = own * 0.5 + ((lo + hi) / 2) * 0.5;
      const spread = Math.min(18, Math.max(hi - own, own - lo));
      const d = 6 + n * 1.2 + spread * 0.55;
      gfx.setCamera(new THREE.Vector3(cx - 0.5, 4 + d * 0.3 + trackY(cx), d), new THREE.Vector3(cx + 2, 0.8 + trackY(cx), 0), Math.min(1, dt * 3));
    }
    for (const e of sim.fx) {
      const p = sim.P[e.pid], s = snails[e.pid];
      if (e.k === 'slip') {
        if (s) gfx.burst(new THREE.Vector3(p.x, trackY(p.x) + 0.3, s.position.z), '#d8f3dc', 8, 3, 0.4);
        if (e.pid === selfPid) { ctx.sfx('bad'); ctx.ui.big('¡RESBALÓN!', '#ff5a5f'); ctx.rumble(120, 0.6); }
      }
      if (e.k === 'streak' && e.pid === selfPid) { ctx.sfx('points'); ctx.ui.toast(`¡Racha de ${e.n}!`); }
      if (e.k === 'goal') {
        if (s) gfx.burst(new THREE.Vector3(p.x, trackY(p.x) + 1.5, s.position.z), players[e.pid]?.color ?? '#fff', 20, 5);
        if (e.pid === selfPid) { ctx.sfx('fanfare'); ctx.ui.big('¡META!', '#3ec300'); gfx.confetti(70); pad.hidden = true; }
        else ctx.sfx('good');
      }
    }
    sim.fx.length = 0;
  }
  return { update, dispose() { pad.remove(); } };
}

// Vista de Parkour: cámara lateral que sigue a tu personaje.
import { THREE, mat, makeAvatars, animateAnimal } from '../render.js';
import { boxAt, hammerAt } from './parkour.js';

const PALETTE = ['#ffd166', '#06d6a0', '#4cc9f0', '#f78c6b', '#b8f2e6', '#c77dff'];
const DEPTH = 4;

function checkerTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { x.fillStyle = (i + j) % 2 ? '#222' : '#fff'; x.fillRect(i * 8, j * 8, 8, 8); }
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const course = sim.course;
  // Fondo: colinas y agua
  const water = new THREE.Mesh(new THREE.PlaneGeometry(400, 80), mat('#3fa7f5', { roughness: 0.3 }));
  water.rotation.x = -Math.PI / 2;
  water.position.set(course.length / 2, -8, 0);
  W.add(water);
  for (let i = 0; i < 16; i++) {
    const hill = new THREE.Mesh(new THREE.IcosahedronGeometry(8 + (i % 4) * 3, 1), mat(i % 2 ? '#7ccf6a' : '#5cb85c'));
    hill.position.set(i * 11 - 15, -8, -28 - (i % 3) * 6);
    hill.scale.y = 0.8;
    W.add(hill);
  }
  // Cajas
  const meshes = course.boxes.map((b, i) => {
    let color = PALETTE[i % PALETTE.length];
    let material;
    if (b.kind === 'move') color = '#ff8c42';
    if (b.kind === 'piston') color = '#8d99ae';
    if (b.kind === 'bounce') color = '#f15bb5';
    if (b.kind === 'meta') { const t = checkerTexture(); t.repeat.set((b.x1 - b.x0) / 2, 2); material = new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 }); }
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.BoxGeometry(b.x1 - b.x0, b.h, DEPTH), material || mat(color));
    m.position.y = -b.h / 2;
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    if (b.kind === 'plat') {
      const top = new THREE.Mesh(new THREE.BoxGeometry(b.x1 - b.x0 + 0.1, 0.18, DEPTH + 0.1), mat('#7ccf6a'));
      top.position.y = -0.05;
      g.add(top);
    }
    if (b.kind === 'piston') {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(b.x1 - b.x0 + 0.05, 0.25, DEPTH + 0.05), mat('#ffb400'));
      stripe.position.y = -0.2;
      g.add(stripe);
    }
    if (b.kind === 'bounce') {
      const spring = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.08, 6, 12), mat('#ffffff'));
      spring.rotation.x = Math.PI / 2;
      spring.position.y = 0.05;
      g.add(spring);
    }
    W.add(g);
    return g;
  });
  // Martillos
  const hammers = course.hammers.map((h) => {
    const g = new THREE.Group();
    g.position.set(h.px, h.py, 0);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, h.len, 6), mat('#6c584c'));
    arm.position.y = -h.len / 2;
    const head = new THREE.Mesh(new THREE.CylinderGeometry(h.r, h.r, DEPTH - 0.4, 12), mat('#e63946'));
    head.rotation.x = Math.PI / 2;
    head.position.y = -h.len;
    head.castShadow = true;
    const pivot = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, DEPTH), mat('#24203f'));
    g.add(arm, head, pivot);
    W.add(g);
    return g;
  });
  // Arco de meta
  const arch = new THREE.Group();
  for (const z of [-DEPTH / 2, DEPTH / 2]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 5, 8), mat('#ffffff'));
    post.position.set(0, 2.5, z);
    arch.add(post);
  }
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const x2 = c.getContext('2d');
  x2.fillStyle = '#ff5a5f'; x2.fillRect(0, 0, 256, 64);
  x2.fillStyle = '#fff'; x2.font = '44px Bungee, sans-serif'; x2.textAlign = 'center'; x2.textBaseline = 'middle'; x2.fillText('META', 128, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const bannerFront = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.2), new THREE.MeshBasicMaterial({ map: tex }));
  bannerFront.position.set(0, 5, DEPTH / 2 + 0.05);
  arch.add(bannerFront);
  arch.position.set(course.finishX, course.finishY, 0);
  W.add(arch);

  const avatars = makeAvatars(players, sim.pids);
  const n = sim.pids.length;
  sim.pids.forEach((pid, i) => {
    avatars[pid].userData.lane = n > 1 ? ((i / (n - 1)) - 0.5) * Math.min(2.6, n * 0.45) : 0;
    W.add(avatars[pid]);
  });
  let time = 0;
  // Modo espectador: al llegar a la meta (o si solo miras) sigues a otro corredor; ←/→, A/B o un toque cambian
  let watch = -1;
  const racing = () => sim.pids.filter((pid) => sim.P[pid].connected && !sim.P[pid].finished && pid !== selfPid);
  const marker = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.45, 8), new THREE.MeshBasicMaterial({ color: '#ffd23f' }));
  marker.rotation.x = Math.PI;
  marker.visible = false;
  W.add(marker);
  const bar = document.createElement('div');
  bar.className = 'espectar';
  bar.hidden = true;
  ctx.ui.layer.appendChild(bar);
  let barKey = '';
  const spectating = () => { const me = sim.P[selfPid]; return !me || me.finished; };
  function cycle(dir) {
    const list = racing();
    if (!list.length) return;
    const i = list.indexOf(watch);
    watch = list[(i + dir + list.length) % list.length];
    ctx.sfx('click');
  }
  const follow = () => {
    const me = sim.P[selfPid];
    if (me && !me.finished) return me;
    const list = racing();
    if (!list.length) return me || sim.pids.map((p) => sim.P[p]).sort((a, b) => b.x - a.x)[0];
    // Por defecto, el que va más adelantado de los que siguen corriendo
    if (!list.includes(watch)) watch = list.slice().sort((a, b) => sim.P[b].x - sim.P[a].x)[0];
    return sim.P[watch];
  };

  function update(dt, inp = {}) {
    time += dt;
    if (spectating()) {
      if (inp.left || inp.bPress) cycle(-1);
      if (inp.right || inp.aPress) cycle(1);
    }
    const t = sim.t;
    course.boxes.forEach((b, i) => {
      if (!b.w) { meshes[i].position.set((b.x0 + b.x1) / 2, b.top, 0); return; }
      const s = boxAt(b, t);
      meshes[i].position.set((s.x0 + s.x1) / 2, s.top, 0);
    });
    course.hammers.forEach((h, i) => { hammers[i].rotation.z = hammerAt(h, t).angle; });
    for (const pid of sim.pids) {
      const p = sim.P[pid];
      const a = avatars[pid];
      a.visible = p.deadT <= 0 && p.connected;
      a.position.set(p.x, p.y, a.userData.lane);
      a.rotation.y = p.finished ? 0 : p.face > 0 ? Math.PI / 2 : -Math.PI / 2;
      a.rotation.z = p.stunT > 0 ? Math.sin(time * 30) * 0.4 : 0;
      animateAnimal(a, time, { speed: Math.abs(p.vx), air: p.ground < 0, happy: p.finished });
    }
    for (const f of sim.fx) {
      const mine = f.pid === selfPid;
      if (f.k === 'jump' && mine) ctx.sfx('jump');
      if (f.k === 'bounce') { if (mine) ctx.sfx('jump'); const p = sim.P[f.pid]; gfx.burst(new THREE.Vector3(p.x, p.y, 0), '#f15bb5', 8, 4, 0.5); }
      if (f.k === 'hit') { ctx.sfx('smash'); gfx.burst(new THREE.Vector3(f.x, f.y, 0), '#ffd23f', 12, 5); if (mine) { gfx.shake(0.4); ctx.rumble(120, 0.8); } }
      if (f.k === 'fall' && mine) { ctx.sfx('fall'); ctx.ui.big('¡AY!', '#ff5a5f'); }
      if (f.k === 'respawn') { const p = sim.P[f.pid]; gfx.burst(new THREE.Vector3(p.x, p.y + 0.6, 0), '#ffffff', 10, 3, 0.5); }
      if (f.k === 'finish') {
        const p = sim.P[f.pid];
        gfx.burst(new THREE.Vector3(p.x, p.y + 1, 0), players[f.pid]?.color ?? '#fff', 24, 7);
        if (mine) { ctx.sfx('fanfare'); ctx.ui.big('¡META!', '#ffd23f'); gfx.confetti(60); }
        else ctx.ui.toast(`${players[f.pid]?.name ?? '?'} llegó a la meta`);
      }
    }
    sim.fx.length = 0;
    const f = follow();
    const watching = spectating() && f && f.pid !== selfPid && !f.finished;
    marker.visible = !!watching;
    if (watching) marker.position.set(f.x, f.y + 3.1 + Math.sin(time * 5) * 0.12, avatars[f.pid].userData.lane);
    const key = watching ? `${f.pid}|${racing().length}` : '';
    if (key !== barKey) {
      barKey = key;
      bar.hidden = !watching;
      if (watching) bar.textContent = `👀 Mirando a ${players[f.pid]?.name ?? '?'}` + (racing().length > 1 ? '  ·  ◀ ▶ para cambiar' : '');
    }
    if (f) {
      const cp = course.checkpoints[f.cp];
      const fx = f.deadT > 0 ? cp.x : f.x, fy = f.deadT > 0 ? cp.y : Math.max(f.y, -2);
      gfx.setCamera(new THREE.Vector3(fx + 2, fy + 4, 13), new THREE.Vector3(fx + 3.5, fy + 1.4, 0), Math.min(1, dt * 4));
    }
  }
  gfx.camPos.set(-1, 3.8, 14);
  gfx.camLook.set(0.5, 1.4, 0);
  return { update, onTap: () => { if (spectating()) cycle(1); }, dispose() { bar.remove(); } };
}

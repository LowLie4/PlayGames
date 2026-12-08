// Vista de Parejas: mesa con cartas que se voltean, por turnos. Quien juega tiene un aro a sus pies
// y un aviso abajo con el tiempo que le queda; las cartas levantadas llevan su color.
import { THREE, mat, makeAvatars, animateAnimal, makeLabel } from '../render.js';
import { CARD, GOLD, TURN_TIME } from './parejas.js';

const SYM_COLORS = ['#ff5a5f', '#00a6ed', '#3ec300', '#ff8c42', '#f15bb5', '#9b5de5', '#24203f', '#00b4a6', '#e09f3e', '#7cb518', '#ffb400', '#4361ee'];

/** Dibuja el símbolo s en un lienzo 2D (centro cx, cy, radio r). */
function drawSym(x, s, cx, cy, r) {
  x.fillStyle = s === GOLD ? '#ffb400' : SYM_COLORS[s];
  x.strokeStyle = x.fillStyle;
  x.lineWidth = r * 0.28;
  x.beginPath();
  const poly = (n, rot = -Math.PI / 2, rr = r) => { for (let i = 0; i < n; i++) { const a = rot + (i / n) * Math.PI * 2; x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } x.closePath(); };
  const star = (n, r1, r2) => { for (let i = 0; i < n * 2; i++) { const a = -Math.PI / 2 + (i / (n * 2)) * Math.PI * 2, rr = i % 2 ? r2 : r1; x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } x.closePath(); };
  switch (s) {
    case 0: x.arc(cx, cy, r, 0, Math.PI * 2); x.fill(); break; // círculo
    case 1: x.rect(cx - r * 0.85, cy - r * 0.85, r * 1.7, r * 1.7); x.fill(); break; // cuadrado
    case 2: poly(3, -Math.PI / 2, r * 1.1); x.fill(); break; // triángulo
    case 3: star(5, r * 1.05, r * 0.45); x.fill(); break; // estrella
    case 4: // corazón
      x.moveTo(cx, cy + r * 0.9);
      x.bezierCurveTo(cx - r * 1.5, cy - r * 0.1, cx - r * 0.6, cy - r * 1.2, cx, cy - r * 0.45);
      x.bezierCurveTo(cx + r * 0.6, cy - r * 1.2, cx + r * 1.5, cy - r * 0.1, cx, cy + r * 0.9);
      x.fill(); break;
    case 5: poly(4, -Math.PI / 2, r * 1.1); x.fill(); break; // rombo
    case 6: // luna (círculo tapado por otro del color del fondo)
      x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
      x.beginPath(); x.fillStyle = '#ffffff'; x.arc(cx + r * 0.45, cy - r * 0.25, r * 0.85, 0, Math.PI * 2); x.fill(); break;
    case 7: x.rect(cx - r * 0.3, cy - r, r * 0.6, r * 2); x.rect(cx - r, cy - r * 0.3, r * 2, r * 0.6); x.fill(); break; // cruz
    case 8: x.arc(cx, cy, r * 0.8, 0, Math.PI * 2); x.stroke(); break; // aro
    case 9: poly(6, 0, r); x.fill(); break; // hexágono
    case 10: // rayo
      x.moveTo(cx + r * 0.2, cy - r); x.lineTo(cx - r * 0.6, cy + r * 0.15); x.lineTo(cx - r * 0.05, cy + r * 0.15);
      x.lineTo(cx - r * 0.25, cy + r); x.lineTo(cx + r * 0.6, cy - r * 0.2); x.lineTo(cx + r * 0.05, cy - r * 0.2); x.closePath(); x.fill(); break;
    case 11: // gota
      x.moveTo(cx, cy - r * 1.1);
      x.bezierCurveTo(cx + r * 0.9, cy - r * 0.1, cx + r * 0.9, cy + r * 0.9, cx, cy + r * 0.9);
      x.bezierCurveTo(cx - r * 0.9, cy + r * 0.9, cx - r * 0.9, cy - r * 0.1, cx, cy - r * 1.1);
      x.fill(); break;
    default: // estrella dorada con brillo
      x.fillStyle = '#fff3b0'; x.arc(cx, cy, r * 1.25, 0, Math.PI * 2); x.fill();
      x.beginPath(); x.fillStyle = '#ffb400'; star(5, r * 1.1, r * 0.5); x.fill();
      x.strokeStyle = '#ff8c00'; x.lineWidth = r * 0.08; x.stroke();
  }
}

const texCache = new Map();
function faceTex(s) {
  if (texCache.has(s)) return texCache.get(s);
  const c = document.createElement('canvas');
  c.width = 128; c.height = 160;
  const x = c.getContext('2d');
  x.fillStyle = s === GOLD ? '#fff8dc' : '#ffffff';
  x.fillRect(0, 0, 128, 160);
  x.strokeStyle = s === GOLD ? '#ffb400' : '#e4e0f2';
  x.lineWidth = 8;
  x.strokeRect(6, 6, 116, 148);
  drawSym(x, s, 64, 80, 36);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.set(s, t);
  return t;
}
function backTex() {
  if (texCache.has('back')) return texCache.get('back');
  const c = document.createElement('canvas');
  c.width = 128; c.height = 160;
  const x = c.getContext('2d');
  x.fillStyle = '#5a4fcf';
  x.fillRect(0, 0, 128, 160);
  x.fillStyle = '#7b6ff0';
  for (let i = -4; i < 12; i++) { x.save(); x.translate(i * 20, 0); x.rotate(0.5); x.fillRect(0, -20, 8, 220); x.restore(); }
  x.strokeStyle = '#ffffff';
  x.lineWidth = 8;
  x.strokeRect(6, 6, 116, 148);
  x.fillStyle = '#ffd23f';
  x.font = 'bold 54px sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText('?', 64, 82);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.set('back', t);
  return t;
}

const CW = 1.3, CH = 1.65;

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 32), mat('#e9c46a'));
  floor.rotation.x = -Math.PI / 2;
  W.add(floor);
  const table = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.5, 8.4), mat('#2d6a4f'));
  table.position.y = -0.25;
  table.receiveShadow = true;
  const rim = new THREE.Mesh(new THREE.BoxGeometry(12.1, 0.45, 9), mat('#8d5524'));
  rim.position.y = -0.3;
  W.add(rim, table);
  const backMat = new THREE.MeshStandardMaterial({ map: backTex(), roughness: 0.6 });
  const edgeMat = mat('#ffffff');
  const cardGeo = new THREE.BoxGeometry(CW, 0.06, CH);
  const faceGeo = new THREE.PlaneGeometry(CW * 0.98, CH * 0.98);
  const holdGeo = new THREE.PlaneGeometry(CW + 0.24, CH + 0.24);
  const avatars = makeAvatars(players, sim.pids);
  const n = sim.pids.length;
  const tags = {};
  sim.pids.forEach((pid, i) => {
    const a = avatars[pid];
    a.position.set((i - (n - 1) / 2) * Math.min(1.6, 11 / n), 0, 5.6);
    a.rotation.y = Math.PI;
    W.add(a);
    tags[pid] = { key: '', s: null };
  });
  const cursor = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.12, 4, 1), new THREE.MeshBasicMaterial({ color: players[selfPid]?.color ?? '#ffffff', side: THREE.DoubleSide }));
  cursor.rotation.x = -Math.PI / 2;
  cursor.rotation.z = Math.PI / 4;
  cursor.scale.set(CW * 0.72, CH * 0.72, 1);
  W.add(cursor);

  // Aro en el suelo bajo quien tiene el turno y aviso con su nombre y el tiempo de la jugada
  const marker = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.9, 32), new THREE.MeshBasicMaterial({ color: '#ffd23f', side: THREE.DoubleSide, transparent: true, opacity: 0.9 }));
  marker.rotation.x = -Math.PI / 2;
  W.add(marker);
  const bar = document.createElement('div');
  bar.className = 'parejas-turno';
  bar.innerHTML = '<span class="pt-nombre"></span><span class="pt-tiempo"><i></i></span>';
  ctx.ui.layer.appendChild(bar);
  const barName = bar.querySelector('.pt-nombre'), barFill = bar.querySelector('i');
  let barKey = '';

  let views = [], builtFor = -1, cur = 0, sp = { x: 1.55, z: 1.9 };
  const cellPos = (i) => {
    const { cols, rows } = sim.board;
    return new THREE.Vector3(((i % cols) - (cols - 1) / 2) * sp.x, 0.08, (Math.floor(i / cols) - (rows - 1) / 2) * sp.z - 0.3);
  };
  const ray = new THREE.Raycaster();
  gfx.camPos.set(0, 12.5, 7.4);
  gfx.camLook.set(0, 0, 0.6);
  let time = 0;

  function build() {
    for (const v of views) { W.remove(v.g); v.g.traverse((o) => { if (o.isMesh && o.material !== backMat && o.material !== edgeMat && !o.material.map) o.material.dispose(); }); }
    const { cols } = sim.board;
    sp = { x: cols > 5 ? 1.5 : 1.62, z: 1.9 };
    views = sim.cards.map((c, i) => {
      const g = new THREE.Group();
      const flip = new THREE.Group();
      const body = new THREE.Mesh(cardGeo, edgeMat);
      body.castShadow = true;
      const back = new THREE.Mesh(faceGeo, backMat);
      back.rotation.x = -Math.PI / 2;
      back.position.y = 0.031;
      const face = new THREE.Mesh(faceGeo, new THREE.MeshStandardMaterial({ map: faceTex(c.sym), roughness: 0.6, emissive: c.sym === GOLD ? '#ffb400' : '#000000', emissiveIntensity: c.sym === GOLD ? 0.15 : 0 }));
      face.rotation.x = Math.PI / 2;
      face.position.y = -0.031;
      flip.add(body, back, face);
      const hold = new THREE.Mesh(holdGeo, new THREE.MeshBasicMaterial({ color: '#ffffff' }));
      hold.rotation.x = -Math.PI / 2;
      hold.position.y = -0.02;
      hold.visible = false;
      g.add(flip, hold);
      g.position.copy(cellPos(i));
      W.add(g);
      return { g, flip, hold, rot: 0, st: c.st, fly: 0, to: null };
    });
    cur = Math.min(cur, sim.cards.length - 1);
    builtFor = sim.bi;
  }

  function setTag(pid, text) {
    const t = tags[pid];
    if (t.key === text) return;
    t.key = text;
    if (t.s) { avatars[pid].remove(t.s); t.s.material.map.dispose(); t.s.material.dispose(); }
    t.s = makeLabel(text, '#ffd23f');
    t.s.position.y = 3.45;
    t.s.scale.set(1.6, 0.4, 1);
    avatars[pid].add(t.s);
  }

  function flipCard(i) {
    const me = sim.P[selfPid];
    if (!me || !me.active || me.cd > 0 || me.sel.length >= 2 || sim.clearAt) return;
    if (sim.turnPid !== selfPid) { ctx.sfx('bump'); return; }
    if (sim.cards[i]?.st !== CARD.DOWN) { ctx.sfx('bump'); return; }
    ctx.sendAction({ k: 'flip', b: sim.bi, c: i });
  }

  function update(dt, inp = {}, playing) {
    time += dt;
    if (builtFor !== sim.bi) build();
    const { cols } = sim.board;
    const total = sim.cards.length;
    const me = sim.P[selfPid];
    if (playing && me) {
      const x = cur % cols;
      if (inp.left && x > 0) cur--;
      if (inp.right && x < cols - 1) cur++;
      if (inp.up && cur - cols >= 0) cur -= cols;
      if (inp.down && cur + cols < total) cur += cols;
      if (inp.left || inp.right || inp.up || inp.down) ctx.sfx('click');
      if (inp.aPress) flipCard(cur);
    }
    const myTurn = sim.turnPid === selfPid;
    cursor.visible = !!me && playing && !sim.clearAt && myTurn;
    if (cursor.visible) {
      cursor.position.copy(cellPos(cur)).setY(0.04);
      const k = 1 + Math.sin(time * 6) * 0.04;
      cursor.scale.set(CW * 0.72 * k, CH * 0.72 * k, 1);
      cursor.material.opacity = me.cd > 0 ? 0.35 : 1;
      cursor.material.transparent = me.cd > 0;
    }
    sim.cards.forEach((c, i) => {
      const v = views[i];
      if (!v) return;
      if (c.st === CARD.TAKEN && v.st !== CARD.TAKEN) {
        // Vuela hacia quien se la lleva
        const pid = sim.pids[c.by];
        v.fly = 0.001;
        v.to = avatars[pid] ? avatars[pid].position.clone().setY(1.8) : new THREE.Vector3(0, 3, 6);
        v.from = v.g.position.clone();
      }
      if (c.st === CARD.DOWN && v.st === CARD.TAKEN) { v.fly = 0; v.g.visible = true; v.g.position.copy(cellPos(i)); v.g.scale.setScalar(1); }
      v.st = c.st;
      const up = c.st !== CARD.DOWN;
      v.rot += ((up ? Math.PI : 0) - v.rot) * Math.min(1, dt * 14);
      v.flip.rotation.z = v.rot;
      v.flip.position.y = Math.sin(v.rot) * 0.5;
      v.hold.visible = c.st === CARD.UP && c.by >= 0;
      if (v.hold.visible) v.hold.material.color.set(players[sim.pids[c.by]]?.color ?? '#ffffff');
      if (v.fly > 0) {
        v.fly += dt * 1.8;
        const u = Math.min(1, v.fly);
        if (v.fly > 0.35) {
          const w = (v.fly - 0.35) / 0.65;
          v.g.position.lerpVectors(v.from, v.to, Math.min(1, w));
          v.g.position.y += Math.sin(Math.min(1, w) * Math.PI) * 2;
          v.g.scale.setScalar(1 - Math.min(1, w) * 0.7);
        }
        if (u >= 1 && v.fly > 1.35) { v.g.visible = false; v.fly = 0; }
      }
    });
    for (const pid of sim.pids) {
      const p = sim.P[pid];
      avatars[pid].visible = p.active;
      animateAnimal(avatars[pid], time, { happy: pid === sim.turnPid && !sim.clearAt, sad: p.cd > 0 });
      setTag(pid, `🃏 ${p.score}`);
    }
    // Turno: flecha sobre el avatar y aviso con el tiempo que queda
    const tp = sim.turnPid;
    marker.visible = tp !== undefined && !sim.clearAt && !!avatars[tp];
    if (marker.visible) {
      marker.position.copy(avatars[tp].position).setY(0.03);
      marker.scale.setScalar(1 + Math.sin(time * 6) * 0.08);
      marker.material.color.set(players[tp]?.color ?? '#ffd23f');
    }
    bar.hidden = !playing || !marker.visible;
    if (!bar.hidden) {
      const key = `${tp}`;
      if (key !== barKey) {
        barKey = key;
        barName.textContent = tp === selfPid ? '🎯 ¡Tu turno! Levanta dos cartas' : `Turno de ${players[tp]?.name ?? '?'}`;
        bar.classList.toggle('mio', tp === selfPid);
        bar.style.setProperty('--c', players[tp]?.color ?? '#ffd23f');
      }
      const left = Math.max(0, sim.turnEnd - sim.t);
      const resolving = (sim.P[tp]?.sel.length ?? 0) >= 2;
      barFill.style.width = `${resolving ? 100 : (left / TURN_TIME) * 100}%`;
      bar.classList.toggle('prisa', !resolving && left < 3);
    }
    for (const f of sim.fx) {
      if (f.k === 'flip') ctx.sfx(f.pid === selfPid ? 'swap' : 'tick');
      if (f.k === 'match') {
        if (f.pid === selfPid) { ctx.sfx(f.pts > 1 ? 'fanfare' : 'good'); ctx.ui.big(f.pts > 1 ? '¡+3!' : '¡PAREJA!', f.pts > 1 ? '#ffd23f' : '#3ec300'); if (f.pts > 1) gfx.confetti(40); }
        else ctx.sfx('pick');
        const a = avatars[f.pid];
        if (a) gfx.burst(a.position.clone().setY(1.6), players[f.pid]?.color ?? '#fff', 10, 3, 0.5);
      }
      if (f.k === 'miss' && f.pid === selfPid) { ctx.sfx('bad'); ctx.rumble(100, 0.5); }
      if (f.k === 'turn' && f.pid === selfPid && !sim.clearAt) { ctx.sfx('whoosh'); ctx.ui.big('¡Tu turno!', '#ffd23f'); }
      if (f.k === 'timeout' && f.pid === selfPid) { ctx.sfx('bad'); ctx.ui.big('¡Se acabó el tiempo!', '#ff5a5f'); }
      if (f.k === 'clear') ctx.sfx('points');
    }
    sim.fx.length = 0;
  }

  function onTap(nx, ny) {
    ray.setFromCamera(new THREE.Vector2(nx, ny), gfx.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.08);
    const p = new THREE.Vector3();
    if (!ray.ray.intersectPlane(plane, p)) return;
    for (let i = 0; i < sim.cards.length; i++) {
      const c = cellPos(i);
      if (Math.abs(c.x - p.x) < CW / 2 + 0.1 && Math.abs(c.z - p.z) < CH / 2 + 0.1) { cur = i; flipCard(i); return; }
    }
  }

  return { update, onTap, dispose() { bar.remove(); } };
}

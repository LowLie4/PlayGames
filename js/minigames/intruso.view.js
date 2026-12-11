// Vista de El intruso: mesa con una cuadrícula de objetos casi idénticos.
import { THREE, mat, makeAvatars, animateAnimal, makeLabel } from '../render.js';
import { PH } from './intruso.js';

const DIFF_TEXT = { color: 'color', giro: 'postura', tam: 'tamaño', detalle: 'detalle', pieza: 'una pieza diminuta' };

/** Construye un objeto. detail: 0 completo | 1 le falta una pieza | 2 le falta más | 3 le falta una pieza diminuta */
function makeItem(kind, color, detail) {
  const g = new THREE.Group();
  const add = (m, x, y, z) => { m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  if (kind === 0) { // seta
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.5, 10), mat('#fff3e0')), 0, 0.25, 0);
    add(new THREE.Mesh(new THREE.SphereGeometry(0.48, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(color)), 0, 0.45, 0);
    const spots = detail === 2 ? 0 : detail === 1 ? 2 : detail === 3 ? 4 : 5;
    for (let i = 0; i < spots; i++) {
      const a = (i / 5) * Math.PI * 2;
      add(new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), mat('#ffffff')), Math.cos(a) * 0.3, 0.75, Math.sin(a) * 0.3);
    }
  } else if (kind === 1) { // cactus
    add(new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.6, 4, 10), mat(color)), 0, 0.5, 0);
    add(new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.25, 4, 8), mat(color)), -0.3, 0.6, 0).rotation.z = 0.5;
    if (detail === 0 || detail === 3) add(new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.22, 4, 8), mat(color)), 0.3, 0.45, 0).rotation.z = -0.5;
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.24, 0.22, 10), mat('#e07a5f')), 0, 0.1, 0);
    if (detail !== 2 && detail !== 3) add(new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 6), mat('#f15bb5')), 0, 0.98, 0);
  } else if (kind === 2) { // pollito
    add(new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10), mat(color)), 0, 0.38, 0);
    add(new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.18, 6), mat('#ff9a1f')), 0, 0.42, 0.38).rotation.x = Math.PI / 2;
    add(new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 6), mat('#24203f')), 0.13, 0.53, 0.3);
    if (detail !== 2 && detail !== 3) add(new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 6), mat('#24203f')), -0.13, 0.53, 0.3);
    if (detail === 0) add(new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), mat('#ff5a5f')), 0, 0.78, 0).scale.set(1, 1.6, 1);
    add(new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), mat(color)), 0.36, 0.38, 0).scale.set(0.5, 1, 1.4);
    add(new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), mat(color)), -0.36, 0.38, 0).scale.set(0.5, 1, 1.4);
  } else { // flor
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.5, 6), mat('#3f9b47')), 0, 0.25, 0);
    const petals = detail === 1 || detail === 3 ? 5 : 6;
    for (let i = 0; i < petals; i++) {
      const a = (i / 6) * Math.PI * 2;
      add(new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), mat(color)), Math.cos(a) * 0.24, 0.55, Math.sin(a) * 0.24).scale.set(1, 0.4, 1);
    }
    if (detail !== 2) add(new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), mat('#ffd23f')), 0, 0.6, 0);
  }
  return g;
}

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(50, 32), mat('#ffd6a5'));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.2;
  W.add(floor);
  const table = new THREE.Mesh(new THREE.BoxGeometry(11, 0.5, 10), mat('#8d5524'));
  table.position.y = -0.25;
  table.receiveShadow = true;
  W.add(table);
  const cloth = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.05, 9.2), mat('#fff6e0'));
  cloth.position.y = 0.02;
  cloth.receiveShadow = true;
  W.add(cloth);
  const board = new THREE.Group();
  W.add(board);
  const cursor = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.08, 6, 28), mat(players[selfPid]?.color ?? '#ffffff', { emissive: players[selfPid]?.color ?? '#ffffff', emissiveIntensity: 0.4 }));
  cursor.rotation.x = Math.PI / 2;
  cursor.visible = false;
  W.add(cursor);
  const goldRing = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.12, 6, 28), mat('#ffd23f', { emissive: '#ffb400', emissiveIntensity: 0.8 }));
  goldRing.rotation.x = Math.PI / 2;
  goldRing.visible = false;
  W.add(goldRing);
  const cross = makeLabel('✖', '#ff5a5f');
  cross.scale.set(2.6, 0.65, 1);
  cross.visible = false;
  W.add(cross);

  const avatars = makeAvatars(players, sim.pids);
  const n = sim.pids.length;
  const tags = {};
  const perSide = Math.ceil(n / 2);
  sim.pids.forEach((pid, i) => {
    const a = avatars[pid];
    // A los lados de la mesa, mirando hacia ella
    const side = i % 2 ? 1 : -1, k = Math.floor(i / 2);
    a.position.set(side * 6.4, 0, (k - (perSide - 1) / 2) * 2.2 + 0.4);
    a.rotation.y = -side * Math.PI / 2;
    a.scale.setScalar(0.8);
    W.add(a);
    tags[pid] = { key: '', s: null };
  });
  function setTag(pid, text, color = '#ffffff') {
    const t = tags[pid];
    if (t.key === text + color) return;
    t.key = text + color;
    if (t.s) { avatars[pid].remove(t.s); t.s.material.map.dispose(); t.s.material.dispose(); t.s = null; }
    if (!text) return;
    t.s = makeLabel(text, color);
    t.s.position.y = 3.3;
    t.s.scale.set(2, 0.5, 1);
    avatars[pid].add(t.s);
  }

  gfx.camPos.set(0, 12.5, 7.6);
  gfx.camLook.set(0, 0, 0.4);
  let builtFor = -1, cells = [], sp = 1.9, cur = 0, time = 0, lastPh = -1;
  const ray = new THREE.Raycaster();
  const cellPos = (c, g) => new THREE.Vector3(((c % g) - (g - 1) / 2) * sp, 0.05, (Math.floor(c / g) - (g - 1) / 2) * sp + 0.3);

  function build() {
    board.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    board.clear();
    const r = sim.round;
    sp = Math.min(2.1, 8.6 / r.g);
    const k = sp / 2;
    const base = new THREE.Color().setHSL(r.hue, 0.7, 0.55);
    const odd = base.clone().offsetHSL(0.16 * r.mag * r.sign, 0, 0.04 * r.mag);
    cells = [];
    for (let c = 0; c < r.g * r.g; c++) {
      const isOdd = c === r.odd;
      const color = '#' + (isOdd && r.diff === 'color' ? odd : base).getHexString();
      const detail = !isOdd ? 0 : r.diff === 'detalle' ? (r.mag >= 1 ? 2 : 1) : r.diff === 'pieza' ? 3 : 0;
      const it = makeItem(r.item, color, detail);
      const s = k * (isOdd && r.diff === 'tam' ? 1 - 0.24 * r.mag : 1) * 1.25;
      it.scale.setScalar(s);
      if (isOdd && r.diff === 'giro') it.rotation.z = 0.5 * r.mag * r.sign;
      it.position.copy(cellPos(c, r.g));
      it.userData.cell = c;
      board.add(it);
      cells.push(it);
    }
    cur = Math.floor((r.g * r.g) / 2);
    builtFor = sim.ri;
    goldRing.visible = false;
    cross.visible = false;
  }

  function pick(cell) {
    const me = sim.P[selfPid];
    if (!me || me.found || me.lock || sim.ph !== PH.FIND) return;
    ctx.sendAction({ k: 'pick', ri: sim.ri, cell });
  }

  function update(dt, inp = {}, playing) {
    time += dt;
    if (builtFor !== sim.ri) build();
    const r = sim.round;
    const me = sim.P[selfPid];
    const canPick = me && !me.found && !me.lock && sim.ph === PH.FIND;
    if (canPick && playing) {
      const x = cur % r.g, y = Math.floor(cur / r.g);
      if (inp.left && x > 0) cur--;
      if (inp.right && x < r.g - 1) cur++;
      if (inp.up && y > 0) cur -= r.g;
      if (inp.down && y < r.g - 1) cur += r.g;
      if (inp.left || inp.right || inp.up || inp.down) ctx.sfx('click');
      if (inp.aPress) pick(cur);
    }
    cursor.visible = !!canPick;
    if (canPick) {
      cursor.position.copy(cellPos(cur, r.g)).setY(0.12);
      cursor.scale.setScalar((sp / 1.9) * (1 + Math.sin(time * 6) * 0.05));
    }
    if (sim.ph !== lastPh) {
      lastPh = sim.ph;
      if (sim.ph === PH.FIND) {
        if (r.final) { ctx.ui.big('🔥 ¡RONDA FINAL!', '#ff8c42'); ctx.sfx('fanfare'); }
        ctx.ui.prompt(me ? (r.final ? '🔍 ¡Puntos dobles! Mira con lupa' : '¿Cuál es distinto?') : '');
      }
      else {
        ctx.ui.prompt(`Era distinto en ${DIFF_TEXT[r.diff]}`);
        goldRing.visible = true;
        goldRing.position.copy(cellPos(r.odd, r.g)).setY(0.14);
        goldRing.scale.setScalar(sp / 1.9);
      }
    }
    cells.forEach((it, c) => {
      const isOdd = c === r.odd;
      it.position.y = 0.05 + (sim.ph === PH.REVEAL && isOdd ? Math.abs(Math.sin(time * 8)) * 0.5 : 0);
      if (!(isOdd && r.diff === 'giro')) it.rotation.y = Math.sin(time * 1.5 + c) * 0.15;
    });
    for (const pid of sim.pids) {
      const p = sim.P[pid];
      avatars[pid].visible = p.active;
      animateAnimal(avatars[pid], time, { happy: p.found, sad: p.lock });
      setTag(pid, p.found ? `+${p.gained}` : p.lock ? '✖' : '', p.found ? '#3ec300' : '#ff5a5f');
    }
    for (const f of sim.fx) {
      if (f.k === 'found') {
        if (f.pid === selfPid) {
          ctx.sfx('good'); ctx.ui.big(`¡+${f.pts}!`, '#3ec300'); ctx.ui.prompt('¡Bien visto!');
          gfx.burst(cellPos(r.odd, r.g).setY(0.8), '#ffd23f', 16, 5);
        } else ctx.sfx('pick');
      }
      if (f.k === 'wrong' && f.pid === selfPid) {
        ctx.sfx('bad'); gfx.shake(0.25); ctx.rumble(150, 0.7);
        ctx.ui.big('¡NO!', '#ff5a5f');
        ctx.ui.prompt('❌ Fallaste: espera a la siguiente');
        if (f.cell >= 0) { cross.visible = true; cross.position.copy(cellPos(f.cell, r.g)).setY(1.4); }
      }
    }
    sim.fx.length = 0;
  }

  function onTap(nx, ny) {
    ray.setFromCamera(new THREE.Vector2(nx, ny), gfx.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.4);
    const p = new THREE.Vector3();
    if (!ray.ray.intersectPlane(plane, p)) return;
    const r = sim.round;
    let best = -1, bd = 1e9;
    for (let c = 0; c < r.g * r.g; c++) {
      const d = cellPos(c, r.g).setY(0.4).distanceTo(p);
      if (d < bd) { bd = d; best = c; }
    }
    if (best >= 0 && bd < sp * 0.7) { cur = best; pick(best); }
  }

  return { update, onTap, dispose() { ctx.ui.prompt(''); } };
}

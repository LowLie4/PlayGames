// Vista de Cálculo relámpago: un aula con una pizarra verde gigante. La cuenta se escribe con
// tiza; debajo flotan cuatro tarjetas en rombo (↑ ← → ↓) con las respuestas. Los jugadores,
// a los lados, levantan la mano al contestar y al final enseñan sus puntos.
import { THREE, mat, makeAvatars, animateAnimal, makeLabel } from '../render.js';
import { PH, ASK_T } from './calculo.js';

const TILE_COL = ['#ffb400', '#00a6ed', '#ff5a5f', '#3ec300']; // ↑ ← → ↓
const TILE_ARROW = ['↑', '←', '→', '↓'];
const TILE_POS = [[0, 2.45], [-2.7, 1.45], [2.7, 1.45], [0, 0.45]]; // (x, y) del rombo
const KEY_TO_C = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3 };

function canvasTex(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { c, x: c.getContext('2d'), tex };
}

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;

  // ---------- Aula ----------
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 30), mat('#c98f5a'));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  W.add(floor);
  for (let i = 0; i < 20; i++) {
    const tab = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.02, 30), mat(i % 2 ? '#b97d4b' : '#d39a63'));
    tab.position.set(-19 + i * 2, 0.01, 0);
    W.add(tab);
  }
  const wall = new THREE.Mesh(new THREE.BoxGeometry(40, 12, 0.4), mat('#f2e8cf'));
  wall.position.set(0, 6, -5);
  W.add(wall);
  const skirting = new THREE.Mesh(new THREE.BoxGeometry(40, 0.5, 0.5), mat('#8d5a2b'));
  skirting.position.set(0, 0.25, -4.8);
  W.add(skirting);
  // Pizarra con marco de madera y bandeja de tizas
  const frame = new THREE.Mesh(new THREE.BoxGeometry(11.6, 5.4, 0.25), mat('#8d5a2b'));
  frame.position.set(0, 4.9, -4.7);
  W.add(frame);
  const board = canvasTex(1024, 448);
  const boardMesh = new THREE.Mesh(new THREE.PlaneGeometry(11, 4.8), new THREE.MeshStandardMaterial({ map: board.tex, roughness: 0.95 }));
  boardMesh.position.set(0, 4.9, -4.55);
  W.add(boardMesh);
  const tray = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.15, 0.5), mat('#8d5a2b'));
  tray.position.set(0, 2.15, -4.4);
  W.add(tray);
  ['#ffffff', '#ffd23f', '#f15bb5'].forEach((col, i) => {
    const chalk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.4, 6), mat(col));
    chalk.rotation.z = Math.PI / 2;
    chalk.position.set(3 + i * 0.6, 2.28, -4.35);
    W.add(chalk);
  });
  // Barra de tiempo (debajo de la pizarra)
  const barBack = new THREE.Mesh(new THREE.BoxGeometry(8, 0.22, 0.05), mat('#2f3e46'));
  barBack.position.set(0, 6.95, -4.5);
  W.add(barBack);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(8, 0.18, 0.06), mat('#ffd23f', { emissive: '#ffb400', emissiveIntensity: 0.5 }));
  bar.position.set(0, 6.95, -4.47);
  W.add(bar);
  // Reloj de pared y un par de pupitres de decoración
  const clock = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.12, 24), mat('#ffffff'));
  clock.rotation.x = Math.PI / 2;
  clock.position.set(-8, 7.2, -4.7);
  W.add(clock);
  const hand = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.45, 0.04), mat('#24203f'));
  hand.position.set(-8, 7.2, -4.6);
  W.add(hand);

  // ---------- Tarjetas de respuesta ----------
  const tiles = TILE_POS.map(([x, y], i) => {
    const ct = canvasTex(256, 160);
    const side = mat(TILE_COL[i]);
    const m = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.1, 0.2), [
      side, side, side, side, new THREE.MeshStandardMaterial({ map: ct.tex, roughness: 0.6 }), side,
    ]);
    m.position.set(x, y + 0.2, -2.4);
    m.castShadow = true;
    W.add(m);
    return { m, ct, face: m.material[4], base: m.position.clone(), i };
  });
  // Marcos detrás de la tarjeta: el de tu color (tu respuesta) y el dorado (la buena)
  const selCol = players[selfPid]?.color ?? '#ffffff';
  const sel = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.4, 0.1), new THREE.MeshStandardMaterial({ color: selCol, emissive: selCol, emissiveIntensity: 0.7 }));
  W.add(sel);
  const glow = new THREE.Mesh(new THREE.BoxGeometry(2.75, 1.55, 0.1), new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#ffd23f', emissiveIntensity: 1 }));
  W.add(glow);

  function drawTile(t, value, state) {
    // state: 0 normal, 1 correcta (solución), 2 apagada
    const { x } = t.ct;
    x.fillStyle = state === 2 ? '#7a7a85' : TILE_COL[t.i];
    x.fillRect(0, 0, 256, 160);
    x.fillStyle = 'rgba(255,255,255,0.22)';
    x.fillRect(0, 0, 256, 56);
    x.strokeStyle = 'rgba(0,0,0,0.18)'; x.lineWidth = 10;
    x.strokeRect(5, 5, 246, 150);
    x.fillStyle = '#ffffff';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = '900 82px Nunito, sans-serif';
    x.fillText(String(value), 128, 92);
    x.font = '800 26px Nunito, sans-serif';
    x.textAlign = 'left';
    x.fillText(`${TILE_ARROW[t.i]} ${t.i + 1}`, 16, 28);
    if (state === 1) { x.textAlign = 'right'; x.fillText('✔', 238, 28); }
    t.ct.tex.needsUpdate = true;
  }

  function drawBoard(text, sub, ans) {
    const { x } = board;
    x.fillStyle = '#2d5a3d';
    x.fillRect(0, 0, 1024, 448);
    // Restos de tiza borrada
    x.fillStyle = 'rgba(255,255,255,0.05)';
    for (let i = 0; i < 14; i++) { x.beginPath(); x.ellipse(80 + i * 70, 60 + ((i * 97) % 330), 90, 22, 0.2, 0, Math.PI * 2); x.fill(); }
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = '#fdfdf5';
    x.shadowColor = 'rgba(255,255,255,0.4)'; x.shadowBlur = 6;
    const line = text == null ? '¿Listos?' : ans != null ? `${text} = ${ans}` : `${text} = ?`;
    x.font = `900 ${line.length > 16 ? 92 : 116}px Nunito, sans-serif`;
    x.fillText(line, 512, 200);
    x.shadowBlur = 0;
    if (sub) { x.font = '800 44px Nunito, sans-serif'; x.fillStyle = '#ffd23f'; x.fillText(sub, 512, 360); }
    board.tex.needsUpdate = true;
  }

  // ---------- Jugadores ----------
  const avatars = makeAvatars(players, sim.pids);
  const n = sim.pids.length, half = Math.ceil(n / 2);
  const tags = {};
  sim.pids.forEach((pid, i) => {
    const a = avatars[pid];
    const side = i < half ? -1 : 1, j = i < half ? i : i - half;
    a.scale.setScalar(0.9);
    a.position.set(side * (6.4 + (j % 2) * 1.1), 0, -1.6 + j * 1.5);
    a.rotation.y = side < 0 ? Math.PI * 0.6 : -Math.PI * 0.6;
    W.add(a);
    tags[pid] = { key: '', s: null };
  });
  function setTag(pid, text, color) {
    const t = tags[pid];
    if (t.key === text + color) return;
    t.key = text + color;
    if (t.s) { avatars[pid].remove(t.s); t.s.material.map.dispose(); t.s.material.dispose(); t.s = null; }
    if (!text) return;
    t.s = makeLabel(text, color);
    t.s.position.y = 3.1;
    t.s.scale.set(2.6, 0.65, 1);
    avatars[pid].add(t.s);
  }

  gfx.camPos.set(0, 4.2, 10.5);
  gfx.camLook.set(0, 3.2, -2.5);

  // ---------- Teclas 1-4 ----------
  let keyPick = -1;
  const onKey = (e) => { if (e.code in KEY_TO_C) keyPick = KEY_TO_C[e.code]; };
  addEventListener('keydown', onKey);

  let built = '', time = 0, lastPrompt = null;
  function build() {
    const q = sim.q;
    const rev = sim.ph === PH.REVEAL;
    const key = `${sim.qi}|${sim.ph}`;
    if (key === built) return;
    built = key;
    if (sim.ph === PH.WAIT) drawBoard(null, '¡Prepárate!', null);
    else drawBoard(q.text, q.mult > 1 ? '⭐ ¡Esta vale doble!' : '', rev ? q.ans : null);
    tiles.forEach((t, i) => drawTile(t, sim.ph === PH.WAIT ? '?' : q.opts[i], rev ? (i === q.c ? 1 : 2) : 0));
  }

  function answer(c) {
    const me = sim.P[selfPid];
    if (!me || !sim.asking || me.state !== 0 || !me.active) return;
    ctx.sendAction({ k: 'ans', qi: sim.qi, c, t: sim.t });
    ctx.sfx('click');
  }

  function update(dt, inp = {}, playing) {
    time += dt;
    build();
    const q = sim.q;
    const me = sim.P[selfPid];
    const rev = sim.ph === PH.REVEAL;
    if (playing && me && sim.asking && me.state === 0) {
      let c = keyPick;
      if (inp.up) c = 0; else if (inp.left) c = 1; else if (inp.right) c = 2; else if (inp.down) c = 3;
      if (c >= 0) answer(c);
    }
    keyPick = -1;
    // Barra de tiempo
    const left = sim.asking ? Math.max(0, ASK_T - sim.phT) / ASK_T : rev ? 0 : 1;
    bar.scale.x = Math.max(0.001, left);
    bar.position.x = -4 * (1 - left);
    bar.material.color.set(left < 0.3 ? '#ff5a5f' : '#ffd23f');
    hand.rotation.z = -time * 2;
    // Tarjetas: flotan; la elegida se adelanta; en la solución salta la buena
    tiles.forEach((t, i) => {
      const picked = me && me.pick === i && me.state !== 0;
      t.m.position.set(t.base.x, t.base.y + Math.sin(time * 2 + i * 1.3) * 0.06 + (rev && i === q.c ? Math.abs(Math.sin(time * 6)) * 0.2 : 0), t.base.z + (picked ? 0.5 : 0));
      t.m.rotation.y = Math.sin(time * 1.4 + i) * 0.06;
    });
    sel.visible = !!me && me.pick >= 0 && me.state !== 0 && sim.ph !== PH.WAIT;
    if (sel.visible) sel.position.copy(tiles[me.pick].m.position).setZ(tiles[me.pick].m.position.z - 0.12);
    glow.visible = rev;
    if (rev) { glow.position.copy(tiles[q.c].m.position).setZ(tiles[q.c].m.position.z - 0.18); glow.material.emissiveIntensity = 0.6 + Math.sin(time * 10) * 0.4; }
    // Avisos
    let pr = '';
    if (sim.ph === PH.WAIT) pr = '➗ ¡Atento a la pizarra!';
    else if (sim.asking) pr = !me ? '' : me.state === 1 ? '✔ ¡Correcto! Esperando al resto…' : me.state === 2 ? '✖ Fallaste esta' : '❓ Elige: flechas, 1-4 o clic';
    else if (rev) pr = me && me.qpts ? (me.qpts > 0 ? `+${me.qpts} ${me.qpts === 1 ? 'punto' : 'puntos'}` : `${me.qpts} punto`) : `Era ${q.ans}`;
    if (pr !== lastPrompt) { lastPrompt = pr; ctx.ui.prompt(pr); }
    // Jugadores: levantan la mano (✋) al contestar; en la solución, sus puntos
    for (const pid of sim.pids) {
      const p = sim.P[pid];
      avatars[pid].visible = p.active;
      animateAnimal(avatars[pid], time + pid, { happy: rev && p.qpts > 0, sad: rev && p.qpts < 0 });
      if (rev) setTag(pid, p.qpts > 0 ? `+${p.qpts}` : p.qpts < 0 ? `${p.qpts}` : '…', p.qpts > 0 ? '#3ec300' : p.qpts < 0 ? '#ff5a5f' : '#cccccc');
      else if (sim.asking) setTag(pid, p.state ? '✋' : '✏️', '#ffffff');
      else setTag(pid, '', '#ffffff');
    }
    for (const f of sim.fx) {
      if (f.k === 'phase') {
        if (f.ph === PH.ASK) ctx.sfx(sim.q.mult > 1 ? 'fanfare' : 'go');
        if (f.ph === PH.REVEAL) ctx.sfx('whoosh');
      }
      if (f.k === 'ok') { if (f.pid === selfPid) { ctx.sfx('good'); ctx.ui.big('✔', '#3ec300'); } else ctx.sfx('pick'); }
      if (f.k === 'wrong' && f.pid === selfPid) { ctx.sfx('bad'); ctx.ui.big('✖', '#ff5a5f'); ctx.rumble?.(120, 0.6); }
    }
    sim.fx.length = 0;
  }

  // Clic o toque sobre una tarjeta
  const v = new THREE.Vector3();
  function onTap(nx, ny) {
    let best = -1, bd = 0.22;
    tiles.forEach((t, i) => {
      v.copy(t.m.position).project(gfx.camera);
      const d = Math.hypot(v.x - nx, (v.y - ny) * 1.3);
      if (d < bd) { bd = d; best = i; }
    });
    if (best >= 0) answer(best);
  }

  return {
    update,
    onTap,
    dispose() {
      removeEventListener('keydown', onKey);
      ctx.ui.prompt('');
      for (const t of tiles) { t.ct.tex.dispose(); t.face.dispose(); }
      board.tex.dispose();
      boardMesh.material.dispose();
      sel.material.dispose();
      glow.material.dispose();
    },
  };
}

// Vista de Mapa a ciegas: baldosas de piedra sobre un río de lava. Mientras brilla el camino, la
// cámara enseña todo el mapa; a oscuras, sigue a tu personaje y solo se ven los halos y la lava.
import { THREE, mat, makeAvatars, animateAnimal, makeLabel } from '../render.js';
import { PH, START_ROW, SHOW_T, isSafe } from './mapaciegas.js';

const S = 1.4; // separación entre baldosas
const TILE_Y = 0;
const HOP_T = 0.16;

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const lava = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), mat('#ff4d00', { emissive: '#ff3000', emissiveIntensity: 0.9, roughness: 0.6 }));
  lava.rotation.x = -Math.PI / 2;
  lava.position.y = -5;
  W.add(lava);
  const board = new THREE.Group();
  W.add(board);
  const tileGeo = new THREE.BoxGeometry(S * 0.9, 0.4, S * 0.9);
  const pillarGeo = new THREE.CylinderGeometry(0.18, 0.28, 4.6, 6);
  let tiles = [], builtFor = -1, startPad = null, goalPad = null, flag = null;
  const posX = (col, c) => (col - (c - 1) / 2) * S;
  const posZ = (row) => -row * S;

  function build() {
    board.traverse((o) => { if (o.isMesh && o.geometry !== tileGeo && o.geometry !== pillarGeo) o.geometry.dispose(); });
    for (const t of tiles) t.material.dispose();
    board.clear();
    const R = sim.round;
    tiles = [];
    for (let row = 0; row < R.l; row++) {
      for (let col = 0; col < R.c; col++) {
        const shade = 0.3 + (((col * 7 + row * 13) % 5) / 5) * 0.08;
        const base = new THREE.Color().setHSL(0.62, 0.08, shade);
        // Material propio por baldosa (mat() comparte materiales por color y aquí cambian una a una)
        const t = new THREE.Mesh(tileGeo, new THREE.MeshStandardMaterial({ color: base.clone(), roughness: 0.9 }));
        t.position.set(posX(col, R.c), TILE_Y - 0.2, posZ(row));
        t.receiveShadow = true;
        t.userData = { col, row, base, fall: 0 };
        board.add(t);
        const pil = new THREE.Mesh(pillarGeo, mat('#4a4550'));
        pil.position.set(t.position.x, -2.7, t.position.z);
        board.add(pil);
        tiles.push(t);
      }
    }
    const w = R.c * S + 0.8;
    startPad = new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, S * 1.6), mat('#c8a06a'));
    startPad.position.set(0, -0.25, posZ(START_ROW) + S * 0.3);
    goalPad = new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, S * 1.6), mat('#3ec300'));
    goalPad.position.set(0, -0.25, posZ(R.l) - S * 0.3);
    board.add(startPad, goalPad);
    flag = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6), mat('#ffffff'));
    pole.position.y = 1.3;
    const cv = document.createElement('canvas');
    cv.width = 64; cv.height = 40;
    const g2 = cv.getContext('2d');
    for (let y = 0; y < 5; y++) for (let x = 0; x < 8; x++) { g2.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g2.fillRect(x * 8, y * 8, 8, 8); }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.7), new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide }));
    cloth.position.set(0.55, 2.2, 0);
    flag.add(pole, cloth);
    flag.position.set(w / 2 - 0.4, 0, goalPad.position.z);
    board.add(flag);
    const lbl = makeLabel('META', '#ffd23f');
    lbl.position.set(0, 1.6, goalPad.position.z);
    lbl.scale.set(2.4, 0.6, 1);
    board.add(lbl);
    builtFor = sim.ri;
    for (const pid of sim.pids) vis[pid].snap = true;
  }

  const avatars = makeAvatars(players, sim.pids);
  const vis = {};
  const halos = {};
  sim.pids.forEach((pid, i) => {
    W.add(avatars[pid]);
    avatars[pid].scale.setScalar(0.62);
    vis[pid] = { x: 0, z: 0, fx: 0, fz: 0, tx: 0, tz: 0, hop: 1, col: null, row: null, y: 0, snap: true, i };
    const col = players[pid]?.color ?? '#ffffff';
    const halo = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.46, 24), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
    halo.rotation.x = -Math.PI / 2;
    W.add(halo);
    halos[pid] = halo;
  });
  const glow = new THREE.PointLight('#ffe8b0', 0, 7, 1.6);
  W.add(glow);

  let time = 0, lastPh = -1, lastCount = -1, dark = false;
  function setDark(on) {
    if (on === dark) return;
    dark = on;
    gfx.night(on);
    if (on) {
      gfx.hemi.intensity = 0.4;
      gfx.scene.fog = new THREE.Fog('#05040c', 14, 34);
    }
    glow.intensity = on ? 2.2 : 0;
  }

  function update(dt) {
    time += dt;
    if (builtFor !== sim.ri) build();
    const R = sim.round;
    const me = sim.P[selfPid];
    // Fases
    if (sim.ph !== lastPh) {
      lastPh = sim.ph;
      if (sim.ph === PH.SHOW) { setDark(false); ctx.sfx('go'); lastCount = -1; }
      if (sim.ph === PH.DARK) { setDark(true); ctx.sfx('whoosh'); ctx.ui.big('¡A OSCURAS!', '#9b5de5'); ctx.ui.prompt(me ? 'Cruza de memoria · WASD/flechas para saltar' : ''); }
      if (sim.ph === PH.PAUSE) { setDark(false); ctx.ui.prompt('Este era el camino'); }
    }
    if (sim.ph === PH.SHOW) {
      const left = Math.ceil(SHOW_T[sim.ri] - sim.phT);
      if (left !== lastCount && left > 0) { lastCount = left; ctx.ui.prompt(`👀 ¡Memoriza el camino! ${left}…`); ctx.sfx('tick'); }
    }
    // Baldosas
    const pulse = 0.75 + Math.sin(time * 6) * 0.25;
    for (const t of tiles) {
      const { col, row } = t.userData;
      const safe = isSafe(R, col, row);
      const trap = sim.revealed.has(row * R.c + col);
      const m = t.material;
      if (trap) { m.color.set('#a3261c'); m.emissive.set('#ff2a1a'); m.emissiveIntensity = 0.7; }
      else if (sim.ph === PH.SHOW && safe) { m.color.set('#6dff7a'); m.emissive.set('#2bff4a'); m.emissiveIntensity = pulse; }
      else if (sim.ph === PH.PAUSE && safe) { m.color.set('#ffd23f'); m.emissive.set('#ffb400'); m.emissiveIntensity = 0.6; }
      else { m.color.copy(t.userData.base); m.emissive.set('#000000'); m.emissiveIntensity = 0; }
      // La trampa recién pisada se hunde un poco y vuelve
      t.userData.fall = Math.max(0, t.userData.fall - dt * 1.5);
      t.position.y = TILE_Y - 0.2 - t.userData.fall * 0.5;
    }
    if (flag) flag.children[1].rotation.y = Math.sin(time * 3) * 0.3;
    // Jugadores (los que comparten baldosa se apartan un poco)
    const occ = {};
    for (const pid of sim.pids) {
      const p = sim.P[pid], v = vis[pid], a = avatars[pid];
      a.visible = halos[pid].visible = p.connected;
      const key = `${p.col},${p.row}`;
      const k = (occ[key] = (occ[key] ?? -1) + 1);
      const ox = ((k % 3) - 1) * 0.32, oz = (Math.floor(k / 3) % 2) * 0.32;
      const row = p.arrived ? R.l : p.row;
      const tx = (p.arrived ? ((v.i % 4) - 1.5) * 0.8 : posX(p.col, R.c)) + ox;
      const tz = posZ(row) + (row === START_ROW ? S * 0.3 : row >= R.l ? -S * 0.3 : 0) + oz;
      if (v.snap || (p.fallT <= 0 && Math.hypot(tx - v.tx, tz - v.tz) > S * 1.6)) {
        v.x = v.fx = v.tx = tx; v.z = v.fz = v.tz = tz; v.hop = 1; v.snap = false; v.y = 0;
      } else if (Math.abs(tx - v.tx) > 1e-3 || Math.abs(tz - v.tz) > 1e-3) {
        v.fx = v.x; v.fz = v.z; v.tx = tx; v.tz = tz; v.hop = 0;
      }
      v.hop = Math.min(1, v.hop + dt / HOP_T);
      v.x = v.fx + (v.tx - v.fx) * v.hop;
      v.z = v.fz + (v.tz - v.fz) * v.hop;
      let y = Math.sin(v.hop * Math.PI) * 0.45;
      if (p.fallT > 0) { v.y = Math.max(-6, v.y - dt * 7); y = v.y; a.rotation.z += dt * 8; }
      else { v.y = 0; a.rotation.z = 0; }
      a.position.set(v.x, y, v.z);
      a.rotation.y = Math.PI;
      animateAnimal(a, time, { speed: v.hop < 1 ? 4 : 0, air: v.hop < 1 || p.fallT > 0, happy: p.arrived });
      halos[pid].position.set(v.x, (p.fallT > 0 ? y : 0) + 0.03, v.z);
      halos[pid].material.opacity = dark ? 0.95 : 0.5;
    }
    for (const f of sim.fx) {
      if (f.k === 'hop' && f.pid === selfPid) ctx.sfx('jump');
      if (f.k === 'trap') {
        const R2 = sim.round, col = f.idx % R2.c, row = Math.floor(f.idx / R2.c);
        const t = tiles.find((x) => x.userData.col === col && x.userData.row === row);
        if (t) { t.userData.fall = 1; gfx.burst(new THREE.Vector3(t.position.x, 0.3, t.position.z), '#ff5a1f', 14, 5); }
      }
      if (f.k === 'fall') {
        ctx.sfx('fall');
        if (f.pid === selfPid) { ctx.ui.big('¡TRAMPA!', '#ff5a5f'); gfx.shake(0.35); ctx.rumble(180, 0.9); }
      }
      if (f.k === 'respawn' && f.pid === selfPid) ctx.sfx('pop');
      if (f.k === 'goal') {
        if (f.pid === selfPid) { ctx.sfx('fanfare'); ctx.ui.big(`🏁 ¡Meta! +${f.pts}`, '#3ec300'); ctx.ui.prompt('Esperando a los demás…'); }
        else ctx.sfx('good');
      }
    }
    sim.fx.length = 0;
    // Cámara: todo el mapa mientras brilla o en la pausa; a oscuras, detrás de ti
    const k = Math.min(1, dt * 3);
    const v = vis[selfPid];
    if (sim.ph === PH.DARK && me && v) {
      const lookZ = v.z - 2.2;
      gfx.setCamera(new THREE.Vector3(v.x * 0.6, 7.5, v.z + 6), new THREE.Vector3(v.x * 0.6, 0, lookZ), k);
      glow.position.set(v.x, 2.2, v.z);
    } else {
      const midZ = posZ((R.l - 2) / 2);
      gfx.setCamera(new THREE.Vector3(0, 6 + R.l * 1.05, midZ + 5 + R.l * 0.6), new THREE.Vector3(0, 0, midZ - 0.3), k);
    }
  }
  const R0 = sim.round;
  gfx.camPos.set(0, 6 + R0.l * 1.05, posZ((R0.l - 2) / 2) + 5 + R0.l * 0.6);
  gfx.camLook.set(0, 0, posZ((R0.l - 2) / 2) - 0.3);
  return {
    update,
    dispose() { gfx.night(false); ctx.ui.prompt(''); tileGeo.dispose(); pillarGeo.dispose(); },
  };
}

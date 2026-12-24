// Vista de Puzle exprés: el tablero cuelga de la pared como un cuadro. Las piezas son trozos de una
// misma textura dibujada por código; se intercambian con clic-clic, arrastrando o con teclado.
// Arriba a la derecha hay una miniatura de la imagen completa y a los lados, los rivales con su progreso.
import { THREE, mat, makeAvatars, animateAnimal, makeLabel } from '../render.js';
import { PH, correctCount } from './puzle.js';

const BS = 6.2, CY = 4.3, BZ = 0; // lado del tablero, centro y, z
const TEX = 512;

// ---------- Imágenes (todas originales, dibujadas con canvas) ----------
function grad(c, y0, y1, a, b) {
  const g = c.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, a); g.addColorStop(1, b);
  return g;
}
function circle(c, x, y, r, col) { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }
function poly(c, pts, col) { c.fillStyle = col; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); }
function hill(c, y, amp, freq, ph, col) {
  c.fillStyle = col; c.beginPath(); c.moveTo(0, TEX);
  for (let x = 0; x <= TEX; x += 8) c.lineTo(x, y + Math.sin(x * freq + ph) * amp);
  c.lineTo(TEX, TEX); c.closePath(); c.fill();
}

const DRAW = {
  granja(c) {
    c.fillStyle = grad(c, 0, 300, '#4cc9f0', '#caf0f8'); c.fillRect(0, 0, TEX, TEX);
    circle(c, 420, 80, 48, '#ffd23f');
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; c.strokeStyle = '#ffd23f'; c.lineWidth = 6; c.beginPath(); c.moveTo(420 + Math.cos(a) * 60, 80 + Math.sin(a) * 60); c.lineTo(420 + Math.cos(a) * 78, 80 + Math.sin(a) * 78); c.stroke(); }
    for (const [x, y] of [[90, 70], [230, 120]]) { circle(c, x, y, 26, '#fff'); circle(c, x + 28, y - 8, 30, '#fff'); circle(c, x + 58, y, 24, '#fff'); }
    hill(c, 290, 22, 0.012, 1, '#80b918');
    hill(c, 350, 16, 0.02, 3, '#55a630');
    // Granero rojo
    poly(c, [[60, 360], [60, 250], [130, 200], [200, 250], [200, 360]], '#d62828');
    poly(c, [[50, 255], [130, 190], [210, 255], [200, 262], [130, 205], [60, 262]], '#fff');
    c.fillStyle = '#fff'; c.fillRect(105, 290, 50, 70); c.fillStyle = '#9d0208'; c.fillRect(111, 296, 38, 64);
    // Valla
    c.fillStyle = '#f4e1c1';
    for (let x = 220; x < TEX; x += 34) c.fillRect(x, 380, 10, 50);
    c.fillRect(215, 392, 300, 8); c.fillRect(215, 414, 300, 8);
    // Oveja
    for (const [x, y] of [[300, 330], [330, 318], [362, 328], [325, 345], [355, 348]]) circle(c, x, y, 22, '#ffffff');
    circle(c, 392, 322, 16, '#3a3a46');
    c.fillStyle = '#3a3a46'; for (const x of [305, 325, 345, 365]) c.fillRect(x, 360, 7, 24);
    // Flores
    for (let i = 0; i < 18; i++) { const x = (i * 97) % TEX, y = 450 + ((i * 53) % 55); circle(c, x, y, 7, ['#ff5d8f', '#ffd23f', '#9b5de5'][i % 3]); circle(c, x, y, 3, '#fff'); }
  },
  mar(c) {
    c.fillStyle = grad(c, 0, 260, '#ff7b00', '#ffd6a5'); c.fillRect(0, 0, TEX, TEX);
    circle(c, 140, 230, 70, '#ffbe0b');
    c.fillStyle = grad(c, 240, TEX, '#0077b6', '#03045e'); c.fillRect(0, 240, TEX, TEX);
    c.strokeStyle = '#90e0ef'; c.lineWidth = 4;
    for (let y = 270; y < TEX; y += 36) for (let x = (y * 7) % 60; x < TEX; x += 90) { c.beginPath(); c.arc(x, y, 14, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); }
    // Isla con palmera
    poly(c, [[300, 300], [350, 262], [470, 262], [512, 300]], '#e9c46a');
    c.strokeStyle = '#7f5539'; c.lineWidth = 12; c.beginPath(); c.moveTo(410, 270); c.quadraticCurveTo(400, 200, 430, 140); c.stroke();
    for (let i = 0; i < 5; i++) { const a = Math.PI * (0.9 + i * 0.32); poly(c, [[430, 140], [430 + Math.cos(a) * 80, 140 + Math.sin(a) * 40 + 30], [430 + Math.cos(a) * 60, 140 + Math.sin(a) * 30 + 10]], '#2d6a4f'); }
    // Barco de vela
    poly(c, [[60, 390], [220, 390], [195, 430], [85, 430]], '#6f1d1b');
    poly(c, [[140, 385], [140, 280], [205, 380]], '#ffffff');
    poly(c, [[134, 385], [134, 300], [80, 380]], '#e63946');
    c.fillStyle = '#432818'; c.fillRect(135, 270, 6, 120);
    // Gaviotas
    c.strokeStyle = '#3a3a46'; c.lineWidth = 4;
    for (const [x, y] of [[280, 80], [320, 110], [250, 130]]) { c.beginPath(); c.moveTo(x - 16, y); c.quadraticCurveTo(x - 8, y - 12, x, y); c.quadraticCurveTo(x + 8, y - 12, x + 16, y); c.stroke(); }
    // Pez saltando
    poly(c, [[330, 470], [380, 455], [400, 470], [380, 485]], '#ffd23f'); poly(c, [[330, 470], [310, 455], [312, 485]], '#ffd23f');
  },
  noche(c) {
    c.fillStyle = grad(c, 0, TEX, '#03071e', '#3c096c'); c.fillRect(0, 0, TEX, TEX);
    for (let i = 0; i < 60; i++) circle(c, (i * 137) % TEX, (i * 71) % 300, i % 7 ? 2 : 4, '#fffbe0');
    circle(c, 100, 100, 55, '#fff3b0'); circle(c, 122, 88, 50, '#120a3a');
    poly(c, [[0, 400], [120, 250], [230, 400]], '#5a189a');
    poly(c, [[180, 420], [330, 230], [512, 420]], '#7b2cbf');
    // Castillo
    c.fillStyle = '#adb5bd'; c.fillRect(280, 260, 170, 200);
    for (const x of [262, 432]) { c.fillRect(x, 220, 44, 240); poly(c, [[x - 6, 222], [x + 22, 170], [x + 50, 222]], '#e63946'); }
    for (let x = 280; x < 450; x += 28) c.fillRect(x, 246, 16, 16);
    c.fillStyle = '#ffd23f'; for (const [x, y] of [[300, 300], [360, 300], [410, 300], [276, 260], [446, 260]]) c.fillRect(x, y, 18, 26);
    c.fillStyle = '#5c4033'; c.beginPath(); c.arc(365, 460, 30, Math.PI, 0); c.fill(); c.fillRect(335, 460, 60, 10);
    // Búho en una rama
    c.strokeStyle = '#5c4033'; c.lineWidth = 10; c.beginPath(); c.moveTo(0, 470); c.lineTo(160, 455); c.stroke();
    circle(c, 90, 420, 30, '#b08968'); circle(c, 80, 412, 10, '#fff'); circle(c, 102, 412, 10, '#fff');
    circle(c, 80, 412, 4, '#000'); circle(c, 102, 412, 4, '#000'); poly(c, [[86, 422], [96, 422], [91, 432]], '#ff9f1c');
  },
  volcan(c) {
    c.fillStyle = grad(c, 0, 300, '#ffafcc', '#ffc8dd'); c.fillRect(0, 0, TEX, TEX);
    poly(c, [[120, 360], [230, 120], [290, 120], [420, 360]], '#6c584c');
    poly(c, [[230, 122], [290, 122], [300, 170], [270, 150], [250, 190], [222, 150]], '#ff4d00');
    for (const [x, y, r] of [[255, 80, 30], [290, 50, 24], [230, 40, 20]]) circle(c, x, y, r, '#8d99ae');
    hill(c, 340, 18, 0.018, 0.5, '#2b9348');
    hill(c, 410, 12, 0.03, 2, '#007f5f');
    // Dinosaurio verde claro (redondito)
    circle(c, 380, 420, 46, '#9ef01a');
    poly(c, [[340, 430], [250, 470], [345, 455]], '#9ef01a');
    c.fillStyle = '#9ef01a'; c.fillRect(410, 330, 26, 80); circle(c, 440, 330, 28, '#9ef01a');
    circle(c, 448, 322, 6, '#000'); c.fillRect(360, 455, 16, 34); c.fillRect(395, 455, 16, 34);
    for (let i = 0; i < 4; i++) poly(c, [[350 + i * 20, 378 - (i === 1 || i === 2 ? 4 : 0)], [360 + i * 20, 360], [370 + i * 20, 378]], '#ff9f1c');
    // Helechos
    for (const x of [40, 120, 480]) for (let i = -2; i <= 2; i++) poly(c, [[x, 500], [x + i * 26, 430], [x + i * 26 + 8, 436]], '#38b000');
    // Huevo a rayas
    c.save(); c.translate(180, 470); c.scale(1, 1.3); circle(c, 0, 0, 22, '#fefae0'); c.restore();
    c.fillStyle = '#4cc9f0'; c.fillRect(160, 462, 40, 6); c.fillRect(160, 476, 40, 6);
  },
};

function sceneTexture(scene, n) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = TEX;
  const c = cv.getContext('2d');
  DRAW[scene](c);
  // Número discreto en la esquina de cada pieza: así las piezas lisas (cielo, mar) también se distinguen
  const cs = TEX / n;
  c.font = `bold ${Math.round(cs * 0.17)}px sans-serif`;
  c.textAlign = 'left'; c.textBaseline = 'top';
  c.lineWidth = 4; c.strokeStyle = 'rgba(0,0,0,0.45)'; c.fillStyle = 'rgba(255,255,255,0.8)';
  for (let k = 0; k < n * n; k++) {
    const x = (k % n) * cs + cs * 0.07, y = Math.floor(k / n) * cs + cs * 0.06;
    c.strokeText(String(k + 1), x, y);
    c.fillText(String(k + 1), x, y);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Marco rectangular hecho de 4 listones (para el cursor y la selección). */
function makeFrame(size, w, color) {
  const g = new THREE.Group();
  const m = new THREE.MeshBasicMaterial({ color, depthTest: false });
  for (const [x, y, sx, sy] of [[0, size / 2, size + w, w], [0, -size / 2, size + w, w], [size / 2, 0, w, size], [-size / 2, 0, w, size]]) {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(sx, sy), m);
    b.position.set(x, y, 0);
    b.renderOrder = 12;
    g.add(b);
  }
  return g;
}

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const myColor = players[selfPid]?.color ?? '#ffffff';

  // Salón: suelo, pared, marco del cuadro
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 40), mat('#d4a373'));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  W.add(floor);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(60, 20), mat('#e9edc9'));
  wall.position.set(0, 10, -1);
  W.add(wall);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(BS + 0.6, BS + 0.6, 0.3), mat('#7f5539'));
  frame.position.set(0, CY, BZ - 0.2);
  W.add(frame);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(BS + 0.1, BS + 0.1), new THREE.MeshBasicMaterial({ color: '#2b2d42' }));
  back.position.set(0, CY, BZ - 0.04);
  W.add(back);

  // Miniatura de la imagen entera (ayuda)
  const thumbMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const thumb = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), thumbMat);
  thumb.position.set(BS / 2 + 1.55, CY + BS / 2 - 0.85, BZ);
  W.add(thumb);
  const thumbFrame = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.9, 0.12), mat('#7f5539'));
  thumbFrame.position.set(thumb.position.x, thumb.position.y, BZ - 0.08);
  W.add(thumbFrame);

  const cursor = makeFrame(1, 0.07, myColor);
  const selFrame = makeFrame(1, 0.1, '#ffd23f');
  W.add(cursor, selFrame);

  // Jugadores a los lados con su progreso
  const avatars = makeAvatars(players, sim.pids);
  const tags = {};
  sim.pids.forEach((pid, i) => {
    const a = avatars[pid];
    const side = i % 2 ? 1 : -1, k = Math.floor(i / 2);
    a.position.set(side * (BS / 2 + 1.6 + (k % 2) * 1), 0, 1 + k * 1.05);
    a.rotation.y = -side * 0.45;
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
    t.s.scale.set(1.8, 0.45, 1);
    avatars[pid].add(t.s);
  }

  gfx.camPos.set(0, CY + 0.7, 11.6);
  gfx.camLook.set(0, CY + 0.35, 0);

  let time = 0, builtRi = -1, lastPh = -1, tex = null, pieces = [], slots = [], n = 3, s = 1;
  let cur = 0, sel = -1, pressCell = -1, prevA = false, hover = -1;
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -(BZ + 0.01));
  const hit = new THREE.Vector3();

  const slotPos = (p) => new THREE.Vector3(((p % n) + 0.5 - n / 2) * s, CY + (n / 2 - Math.floor(p / n) - 0.5) * s, BZ);

  function build() {
    for (const m of pieces) { W.remove(m); m.geometry.dispose(); }
    for (const m of slots) { W.remove(m); m.geometry.dispose(); m.material.dispose(); }
    if (tex) tex.dispose();
    const r = sim.round;
    n = r.n; s = BS / n;
    tex = sceneTexture(r.scene, n);
    thumbMat.map = tex; thumbMat.needsUpdate = true;
    const pm = new THREE.MeshBasicMaterial({ map: tex });
    pieces = []; slots = [];
    for (let k = 0; k < n * n; k++) {
      const g = new THREE.PlaneGeometry(s * 0.965, s * 0.965);
      const col = k % n, row = Math.floor(k / n), uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (col + uv.getX(i)) / n, (n - 1 - row + uv.getY(i)) / n);
      const m = new THREE.Mesh(g, pm);
      m.position.copy(slotPos(k));
      W.add(m);
      pieces.push(m);
      // Fondo de cada casilla: se pone verde cuando la pieza correcta está encima
      const b = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ color: '#2b2d42' }));
      b.position.copy(slotPos(k)).setZ(BZ - 0.02);
      W.add(b);
      slots.push(b);
    }
    cursor.scale.setScalar(s); selFrame.scale.setScalar(s * 1.02);
    cur = Math.min(cur, n * n - 1);
    sel = -1; pressCell = -1;
    builtRi = sim.ri;
  }

  function shownBoard() {
    const me = sim.P[selfPid];
    if (sim.ph !== PH.PLAY) return null; // imagen colocada
    if (me) return me.board;
    const first = sim.P[sim.pids[0]];
    return first?.board ?? null;
  }

  function trySwap(a, b) {
    const me = sim.P[selfPid];
    if (!me || me.fin || sim.ph !== PH.PLAY || a === b) return;
    ctx.sendAction({ k: 'swap', ri: sim.ri, a, b });
    ctx.sfx('click');
  }

  /** Pulsación sobre una casilla (clic, A o toque). */
  function pressOn(cell) {
    if (cell < 0) return;
    if (sel >= 0 && sel !== cell) { trySwap(sel, cell); sel = -1; pressCell = -1; return; }
    if (sel === cell) { sel = -1; pressCell = -1; return; }
    sel = cell; pressCell = cell;
    ctx.sfx('pick');
  }

  const cellAt = (u, v) => (u < 0 || u >= 1 || v < 0 || v >= 1 ? -1 : Math.floor((1 - v) * n) * n + Math.floor(u * n));

  function update(dt, inp = {}, playing) {
    time += dt;
    if (builtRi !== sim.ri) build();
    const me = sim.P[selfPid];
    const canPlay = !!me && playing && sim.ph === PH.PLAY && !me.fin;

    if (sim.ph !== lastPh) {
      lastPh = sim.ph;
      sel = -1; pressCell = -1;
      if (sim.ph === PH.SHOW) { ctx.ui.prompt(me ? `👀 Mira bien la imagen (${n}×${n})` : ''); }
      else if (sim.ph === PH.PLAY) { ctx.sfx('go'); ctx.ui.prompt(me ? '🧩 [CLIC] + [CLIC] = cambiar piezas' : '👀 Mirando…'); }
      else ctx.ui.prompt(me?.fin ? `✔ Terminaste ${me.fin}.º` : '⏱ ¡Se acabó la ronda!');
    }

    if (canPlay) {
      if (inp.aim && Number.isFinite(inp.tx)) {
        hover = cellAt(inp.tx, inp.tz);
        if (hover >= 0) cur = hover;
        if (inp.aPress) pressOn(hover);
        // Arrastrar: soltar sobre otra casilla
        if (!inp.a && prevA && pressCell >= 0 && sel === pressCell && hover >= 0 && hover !== pressCell) { trySwap(pressCell, hover); sel = -1; }
        if (!inp.a) pressCell = -1;
      } else {
        hover = -1;
        const x = cur % n;
        if (inp.left && x > 0) cur--;
        if (inp.right && x < n - 1) cur++;
        if (inp.up && cur - n >= 0) cur -= n;
        if (inp.down && cur + n < n * n) cur += n;
        if (inp.aPress) { pressOn(cur); pressCell = -1; }
      }
      prevA = !!inp.a;
    } else { sel = -1; prevA = false; }

    // Piezas hacia su casilla
    const board = shownBoard();
    const k = Math.min(1, dt * 14);
    for (let slot = 0; slot < n * n; slot++) {
      const piece = board ? board[slot] : slot;
      const m = pieces[piece];
      if (!m) continue;
      const target = slotPos(slot);
      const lifted = canPlay && slot === sel;
      target.z = BZ + (lifted ? 0.25 : 0.01);
      m.position.lerp(target, k);
      const sc = lifted ? 1.06 + Math.sin(time * 8) * 0.02 : 1;
      m.scale.setScalar(m.scale.x + (sc - m.scale.x) * k);
      m.renderOrder = lifted ? 5 : 0;
      slots[slot].material.color.set(board && piece === slot ? '#80ed99' : '#2b2d42');
    }

    cursor.visible = canPlay && (hover >= 0 || !inp.aim);
    if (cursor.visible) { cursor.position.copy(slotPos(cur)).setZ(BZ + 0.3); cursor.scale.setScalar(s * (1 + Math.sin(time * 5) * 0.015)); }
    selFrame.visible = canPlay && sel >= 0;
    if (selFrame.visible) selFrame.position.copy(slotPos(sel)).setZ(BZ + 0.32);
    thumb.visible = thumbFrame.visible = sim.ph === PH.PLAY;

    // Rivales
    const total = n * n;
    for (const pid of sim.pids) {
      const p = sim.P[pid];
      avatars[pid].visible = p.connected;
      animateAnimal(avatars[pid], time, { happy: !!p.fin, sad: sim.ph === PH.END && !p.fin });
      if (sim.ph === PH.SHOW) setTag(pid, '');
      else if (p.fin) setTag(pid, `${['🥇', '🥈', '🥉'][p.fin - 1] ?? '✔'} ${p.fin}.º`, '#3ec300');
      else if (sim.ph === PH.PLAY) setTag(pid, `${correctCount(p.board)}/${total}`);
      else setTag(pid, '✖', '#ff5a5f');
    }

    for (const f of sim.fx) {
      if (f.k === 'fin' && f.pid === selfPid) {
        ctx.ui.big(`¡${f.place}.º! +${f.v}`, '#3ec300');
        ctx.sfx('good');
        gfx.confetti?.(40);
        ctx.ui.prompt(`✔ ¡Hecho! Terminaste ${f.place}.º`);
      } else if (f.k === 'fin') ctx.sfx('tick');
    }
    sim.fx.length = 0;
  }

  function aimAt(sx, sy) {
    ray.setFromCamera(new THREE.Vector2(sx, sy), gfx.camera);
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    return { x: hit.x / BS + 0.5, z: (hit.y - CY) / BS + 0.5 };
  }

  return {
    update,
    aimAt,
    /** En táctil, tocar una pieza = pulsarla (con ratón ya llega como clic). */
    onTap(nx, ny) {
      if (!ctx.ui.touchLabels || sim.ph !== PH.PLAY || !sim.P[selfPid]) return;
      const p = aimAt(nx, ny);
      if (p) pressOn(cellAt(p.x, p.z));
    },
    dispose() { ctx.ui.prompt(''); if (tex) tex.dispose(); },
  };
}

// Vista de Dibuja la forma: una pizarra blanca en un aula; repasas la figura con el ratón o el teclado.
// El trazo es local (solo lo ves tú); al anfitrión le llega una vez por ronda y él pone la nota.
import { THREE, mat, makeAvatars, animateAnimal, makeLabel } from '../render.js';
import { PH, SHAPES, SHAPE_NAMES, DRAW_T, MAX_NUMS, BREAK } from './dibuja.js';

const BW = 8, BH = 6, CY = 4.2, BZ = 0; // pizarra: ancho, alto, centro y, z
const CW = 1024, CH = 768, SQ = 720; // lienzo y cuadrado de dibujo en píxeles
const S = (BH * SQ) / CH; // lado del cuadrado de dibujo en el mundo (coincide con el del lienzo)
const X0 = (CW - SQ) / 2, Y0 = (CH - SQ) / 2;
const PEN_SPEED = 0.55; // con teclado, fracción de la pizarra por segundo
const MIN_STEP = 0.008;

const toPx = (u, v) => [X0 + u * SQ, Y0 + (1 - v) * SQ];
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Reduce el trazo a como mucho MAX_NUMS números (conservando los extremos de cada trazo). */
function packStrokes(strokes) {
  const total = strokes.reduce((n, s) => n + s.length, 0) + strokes.length;
  const k = Math.max(1, Math.ceil((total * 2) / (MAX_NUMS - 8)));
  const out = [];
  strokes.forEach((s, si) => {
    if (!s.length) return;
    if (si && out.length) out.push(BREAK, BREAK);
    s.forEach(([u, v], i) => {
      if (i % k === 0 || i === s.length - 1) out.push(Math.round(u * 1000) / 1000, Math.round(v * 1000) / 1000);
    });
  });
  if (out.length > MAX_NUMS) out.length = MAX_NUMS; // MAX_NUMS es par: no rompe ningún par
  return out;
}

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const myColor = players[selfPid]?.color ?? '#ff5a5f';

  // Aula: suelo, pared y la pizarra en su caballete
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 40), mat('#c8a27a'));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  W.add(floor);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(60, 20), mat('#a8dadc'));
  wall.position.set(0, 10, -2.5);
  W.add(wall);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(BW + 0.4, BH + 0.4, 0.25), mat('#8d5524'));
  frame.position.set(0, CY, BZ - 0.14);
  frame.castShadow = true;
  W.add(frame);
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.22, CY + 1, 0.22), mat('#8d5524'));
    leg.position.set(s * (BW / 2 - 0.4), (CY + 1) / 2 - 0.5, BZ - 0.3);
    W.add(leg);
  }
  const tray = new THREE.Mesh(new THREE.BoxGeometry(BW, 0.12, 0.5), mat('#6b4423'));
  tray.position.set(0, CY - BH / 2 - 0.25, BZ + 0.15);
  W.add(tray);
  const canvas = document.createElement('canvas');
  canvas.width = CW; canvas.height = CH;
  const c2 = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const board = new THREE.Mesh(new THREE.PlaneGeometry(BW, BH), new THREE.MeshBasicMaterial({ map: tex }));
  board.position.set(0, CY, BZ);
  W.add(board);
  const pen = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.16, 20), new THREE.MeshBasicMaterial({ color: myColor, depthTest: false }));
  pen.renderOrder = 10;
  W.add(pen);
  const penDot = new THREE.Mesh(new THREE.CircleGeometry(0.05, 12), new THREE.MeshBasicMaterial({ color: myColor, depthTest: false }));
  penDot.renderOrder = 10;
  W.add(penDot);

  // Alumnos a los lados de la pizarra
  const avatars = makeAvatars(players, sim.pids);
  const tags = {};
  sim.pids.forEach((pid, i) => {
    const a = avatars[pid];
    const side = i % 2 ? 1 : -1, k = Math.floor(i / 2);
    a.position.set(side * (BW / 2 + 1.3 + (k % 2) * 0.9), 0, 0.6 + k * 1.1);
    a.rotation.y = -side * 0.5;
    a.scale.setScalar(0.85);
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
    t.s.position.y = 3.2;
    t.s.scale.set(2, 0.5, 1);
    avatars[pid].add(t.s);
  }

  gfx.camPos.set(0, CY + 0.2, 10.5);
  gfx.camLook.set(0, CY - 0.2, 0);

  let time = 0, lastPh = -1, lastRi = -1, dirty = true;
  let strokes = [], drawing = false, sentFor = -1, u = 0.5, v = 0.5, myScore = null;
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -(BZ + 0.01));
  const hit = new THREE.Vector3();

  function redraw() {
    dirty = false;
    const r = sim.round;
    c2.fillStyle = '#fbfbf5';
    c2.fillRect(0, 0, CW, CH);
    c2.strokeStyle = '#e4e4da';
    c2.lineWidth = 2;
    c2.strokeRect(X0, Y0, SQ, SQ);
    const showGuide = sim.ph !== PH.DRAW || !r.memory;
    if (showGuide) {
      const pts = SHAPES[r.shape];
      c2.strokeStyle = sim.ph === PH.DRAW ? '#d2d2cc' : sim.ph === PH.REVEAL ? '#5a5a66' : '#3a3a46';
      c2.lineWidth = sim.ph === PH.DRAW ? 16 : 10;
      c2.lineCap = 'round'; c2.lineJoin = 'round';
      c2.beginPath();
      pts.forEach(([x, y], i) => { const [px, py] = toPx(x, y); if (i) c2.lineTo(px, py); else c2.moveTo(px, py); });
      c2.stroke();
    } else {
      c2.fillStyle = '#b0b0b8';
      c2.font = 'bold 54px sans-serif';
      c2.textAlign = 'center';
      c2.fillText(`🧠 ${SHAPE_NAMES[r.shape]} de memoria`, CW / 2, CH - Y0 - 40);
    }
    // Tu trazo
    c2.strokeStyle = myColor;
    c2.lineWidth = 9;
    c2.lineCap = 'round'; c2.lineJoin = 'round';
    for (const s of strokes) {
      if (!s.length) continue;
      c2.beginPath();
      s.forEach(([x, y], i) => { const [px, py] = toPx(x, y); if (i) c2.lineTo(px, py); else c2.moveTo(px, py); });
      if (s.length === 1) { const [px, py] = toPx(s[0][0], s[0][1]); c2.lineTo(px + 0.1, py); }
      c2.stroke();
    }
    if (sim.ph === PH.REVEAL && myScore != null) {
      c2.fillStyle = myScore >= 70 ? '#2b9348' : myScore >= 40 ? '#e09f3e' : '#d62828';
      c2.font = 'bold 90px sans-serif';
      c2.textAlign = 'right';
      c2.fillText(String(myScore), CW - 30, CH - 30);
    }
    tex.needsUpdate = true;
  }

  function submit() {
    const me = sim.P[selfPid];
    if (!me || sentFor === sim.ri) return;
    sentFor = sim.ri;
    drawing = false;
    ctx.sendAction({ k: 'draw', ri: sim.ri, pts: packStrokes(strokes) });
    ctx.sfx('click');
    ctx.ui.prompt('✔ Entregado: esperando a los demás…');
  }

  function update(dt, inp = {}, playing) {
    time += dt;
    const r = sim.round;
    const me = sim.P[selfPid];
    if (sim.ri !== lastRi) {
      lastRi = sim.ri; strokes = []; drawing = false; myScore = null; dirty = true;
    }
    if (sim.ph !== lastPh) {
      // Si se acabó el tiempo mientras dibujabas, se entrega lo que haya (el anfitrión da un margen)
      if (lastPh === PH.DRAW && sim.ph === PH.REVEAL && me && sentFor !== sim.ri && playing) submit();
      lastPh = sim.ph;
      dirty = true;
      if (sim.ph === PH.SHOW) {
        ctx.ui.prompt(me ? `Mira bien: ${SHAPE_NAMES[r.shape]}` + (r.memory ? ' (¡luego desaparece!)' : '') : '');
        if (r.memory) ctx.ui.big('🧠 ¡De memoria!', '#9b5de5');
        u = 0.5; v = 0.5;
      } else if (sim.ph === PH.DRAW) {
        ctx.sfx('go');
        ctx.ui.prompt(me ? '✏️ Mantén [CLIC] y repasa' : '👀 Mirando…');
      } else ctx.ui.prompt(`Era: ${SHAPE_NAMES[r.shape]}`);
    }
    const canDraw = !!me && playing && sim.ph === PH.DRAW && sentFor !== sim.ri;
    if (canDraw) {
      if (inp.aim && Number.isFinite(inp.tx)) { u = clamp01(inp.tx); v = clamp01(inp.tz); }
      else { u = clamp01(u + (inp.mx || 0) * PEN_SPEED * dt); v = clamp01(v - (inp.my || 0) * PEN_SPEED * dt); }
      if (inp.a) {
        if (!drawing) { strokes.push([[u, v]]); drawing = true; dirty = true; }
        else {
          const s = strokes[strokes.length - 1], [lu, lv] = s[s.length - 1];
          if (Math.hypot(u - lu, v - lv) > MIN_STEP) { s.push([u, v]); dirty = true; }
        }
      } else drawing = false;
      if (inp.bPress && strokes.length) submit();
      if (sim.phT >= DRAW_T - 0.25) submit();
    }
    pen.visible = penDot.visible = canDraw;
    if (canDraw) {
      const x = (u - 0.5) * S, y = CY + (v - 0.5) * S;
      pen.position.set(x, y, BZ + 0.05);
      penDot.position.set(x, y, BZ + 0.05);
      pen.scale.setScalar(drawing ? 0.7 : 1 + Math.sin(time * 6) * 0.08);
    }
    if (dirty) redraw();

    for (const pid of sim.pids) {
      const p = sim.P[pid];
      avatars[pid].visible = p.connected;
      animateAnimal(avatars[pid], time, { happy: sim.ph === PH.REVEAL && p.roundScore >= 70, sad: sim.ph === PH.REVEAL && p.submitted && p.roundScore < 30 });
      if (sim.ph === PH.DRAW) setTag(pid, p.submitted ? '✔' : '✏️', p.submitted ? '#3ec300' : '#ffffff');
      else if (sim.ph === PH.REVEAL) setTag(pid, p.submitted ? String(p.roundScore) : '—', p.roundScore >= 70 ? '#3ec300' : p.roundScore >= 40 ? '#ffd23f' : '#ff5a5f');
      else setTag(pid, '');
    }
    for (const f of sim.fx) {
      if (f.k === 'scored' && f.pid === selfPid) {
        myScore = f.v; dirty = true;
        ctx.ui.big(`¡${f.v}!`, f.v >= 70 ? '#3ec300' : f.v >= 40 ? '#ffd23f' : '#ff5a5f');
        ctx.sfx(f.v >= 70 ? 'good' : f.v >= 40 ? 'pick' : 'bad');
        if (f.v >= 90) gfx.confetti?.(40);
      } else if (f.k === 'scored') ctx.sfx('tick');
    }
    sim.fx.length = 0;
    if (me && sim.ph === PH.REVEAL && myScore == null && me.submitted) { myScore = me.roundScore; dirty = true; }
  }

  return {
    update,
    /** Ratón → punto de la pizarra (u, v en 0..1), que llega como tx/tz. */
    aimAt(sx, sy) {
      ray.setFromCamera(new THREE.Vector2(sx, sy), gfx.camera);
      if (!ray.ray.intersectPlane(plane, hit)) return null;
      return { x: clamp01(hit.x / S + 0.5), z: clamp01((hit.y - CY) / S + 0.5) };
    },
    dispose() { ctx.ui.prompt(''); tex.dispose(); },
  };
}

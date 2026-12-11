// Entrada unificada: teclado, mando (Gamepad API) y controles táctiles en pantalla.
// Cada fotograma `poll()` devuelve {mx, my, a, b, aPress, bPress, left, right, up, down, aCount, bCount,
// aim, sx, sy}: aim = el ratón (o el dedo sobre la escena) apunta a (sx, sy) en coordenadas de pantalla -1..1.

const keys = new Set();
let aCount = 0, bCount = 0;
let prevDirX = 0, prevDirY = 0;
// Pulsaciones contadas por evento (teclado y botones táctiles): así no se pierde un toque
// más corto que un fotograma, que importa en los minijuegos de machacar botones.
let evA = 0, evB = 0, prevPadA = false, prevPadB = false;
const touch = { mx: 0, my: 0, a: false, b: false };
// Ratón en los minijuegos que lo usan (controls.mouse): apunta, clic izquierdo = A, derecho = B
const mouse = { mode: false, on: false, sx: 0, sy: 0, a: false, b: false };
const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
let vibrateOn = true;

const KEY_A = ['Space', 'KeyJ', 'Enter', 'NumpadEnter'];
const KEY_B = ['ShiftLeft', 'ShiftRight', 'KeyK', 'KeyE'];

function isTyping(e) {
  const t = e.target;
  return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
}

export function initInput() {
  addEventListener('keydown', (e) => {
    if (isTyping(e)) return;
    keys.add(e.code);
    if (!e.repeat) { if (KEY_A.includes(e.code)) evA++; else if (KEY_B.includes(e.code)) evB++; }
    if (MOVE_KEYS.includes(e.code)) mouse.on = false; // si mueves con el teclado, manda el teclado
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); mouse.a = mouse.b = false; });
  addEventListener('pointerup', (e) => { if (e.button === 0) mouse.a = false; if (e.button === 2) mouse.b = false; });
}

/** Ratón (o dedo) sobre la escena 3D: posición para apuntar y botones como A/B. */
export function bindPointerAim(el) {
  const at = (e) => { mouse.sx = (e.clientX / innerWidth) * 2 - 1; mouse.sy = -(e.clientY / innerHeight) * 2 + 1; mouse.on = true; };
  el.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) at(e); });
  el.addEventListener('pointerdown', (e) => {
    at(e);
    if (!mouse.mode || e.pointerType !== 'mouse') return;
    if (e.button === 0) { evA++; mouse.a = true; }
    if (e.button === 2) { evB++; mouse.b = true; }
  });
  el.addEventListener('contextmenu', (e) => { if (mouse.mode) e.preventDefault(); });
}

/** Activa el ratón para el minijuego en curso (si su definición lo pide). */
export function setMouseMode(on) {
  mouse.mode = !!on;
  if (!on) mouse.a = mouse.b = false;
  document.body.classList.toggle('modo-raton', mouse.mode);
}

const any = (list) => list.some((k) => keys.has(k));

function readGamepad() {
  const out = { mx: 0, my: 0, a: false, b: false, start: false };
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const gp of pads) {
    if (!gp) continue;
    const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
    if (Math.hypot(ax, ay) > 0.2) { out.mx = ax; out.my = ay; }
    const bt = (i) => !!gp.buttons[i]?.pressed;
    if (bt(14)) out.mx = -1;
    if (bt(15)) out.mx = 1;
    if (bt(12)) out.my = -1;
    if (bt(13)) out.my = 1;
    out.a ||= bt(0);
    out.b ||= bt(1) || bt(2);
    out.start ||= bt(9);
  }
  return out;
}

export function poll() {
  let mx = 0, my = 0;
  if (any(['KeyA', 'ArrowLeft'])) mx -= 1;
  if (any(['KeyD', 'ArrowRight'])) mx += 1;
  if (any(['KeyW', 'ArrowUp'])) my -= 1;
  if (any(['KeyS', 'ArrowDown'])) my += 1;
  const gp = readGamepad();
  if (gp.mx || gp.my) { mx = gp.mx; my = gp.my; }
  if (touch.mx || touch.my) { mx = touch.mx; my = touch.my; }
  const m = Math.hypot(mx, my);
  if (m > 1) { mx /= m; my /= m; }
  if (gp.mx || gp.my || touch.mx || touch.my) mouse.on = false;
  const a = any(KEY_A) || gp.a || touch.a || mouse.a || evA > 0;
  const b = any(KEY_B) || gp.b || touch.b || mouse.b || evB > 0;
  // El mando se lee por flanco; teclado y táctil, por eventos
  const padA = gp.a && !prevPadA, padB = gp.b && !prevPadB;
  prevPadA = gp.a; prevPadB = gp.b;
  const nA = evA + (padA ? 1 : 0), nB = evB + (padB ? 1 : 0);
  evA = evB = 0;
  const aPress = nA > 0, bPress = nB > 0;
  aCount += nA;
  bCount += nB;
  const dirX = mx > 0.5 ? 1 : mx < -0.5 ? -1 : 0;
  const left = dirX === -1 && prevDirX !== -1, right = dirX === 1 && prevDirX !== 1;
  prevDirX = dirX;
  const dirY = my > 0.5 ? 1 : my < -0.5 ? -1 : 0;
  const up = dirY === -1 && prevDirY !== -1, down = dirY === 1 && prevDirY !== 1;
  prevDirY = dirY;
  return { mx, my, a, b, aPress, bPress, left, right, up, down, aCount, bCount, aim: mouse.mode && mouse.on, sx: mouse.sx, sy: mouse.sy };
}

const r2 = (v) => Math.round((v || 0) * 100) / 100;

/** Empaqueta el input para la red: [mx, my, botones, contA, contB, apunta, tx, tz] (solo crece al final). */
export function packInput(inp) {
  const out = [r2(inp.mx), r2(inp.my), (inp.a ? 1 : 0) | (inp.b ? 2 : 0), inp.aCount, inp.bCount];
  if (inp.aim) out.push(1, r2(inp.tx), r2(inp.tz));
  return out;
}

/** Convierte input recibido por red en input de simulación, detectando pulsaciones por contador. */
export function unpackInput(arr, prev) {
  const [mx = 0, my = 0, bits = 0, ac = 0, bc = 0, aim = 0, tx = 0, tz = 0] = arr || [];
  const inp = { mx, my, a: !!(bits & 1), b: !!(bits & 2), aPress: prev ? ac > prev.aCount : false, bPress: prev ? bc > prev.bCount : false, aCount: ac, bCount: bc, aim: !!aim, tx, tz };
  return inp;
}

// ---- Controles táctiles ----

export function bindTouchControls(root) {
  const stick = root.querySelector('.stick');
  const knob = root.querySelector('.stick-knob');
  const btnA = root.querySelector('.btn-a');
  const btnB = root.querySelector('.btn-b');
  let stickId = null, cx = 0, cy = 0;
  const R = 50;
  const moveKnob = (dx, dy) => { knob.style.transform = `translate(${dx}px, ${dy}px)`; };
  stick.addEventListener('pointerdown', (e) => {
    stickId = e.pointerId;
    stick.setPointerCapture(e.pointerId);
    const r = stick.getBoundingClientRect();
    cx = r.left + r.width / 2; cy = r.top + r.height / 2;
    onMove(e);
  });
  const onMove = (e) => {
    if (e.pointerId !== stickId) return;
    let dx = e.clientX - cx, dy = e.clientY - cy;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx *= R / d; dy *= R / d; }
    moveKnob(dx, dy);
    touch.mx = dx / R; touch.my = dy / R;
    if (Math.hypot(touch.mx, touch.my) < 0.15) touch.mx = touch.my = 0;
  };
  stick.addEventListener('pointermove', onMove);
  const end = (e) => {
    if (e.pointerId !== stickId) return;
    stickId = null; touch.mx = touch.my = 0; moveKnob(0, 0);
  };
  stick.addEventListener('pointerup', end);
  stick.addEventListener('pointercancel', end);
  for (const [el, k] of [[btnA, 'a'], [btnB, 'b']]) {
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); touch[k] = true; if (k === 'a') evA++; else evB++; el.classList.add('on'); });
    const up = () => { touch[k] = false; el.classList.remove('on'); };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', up);
  }
}

export const isTouchDevice = () => matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

export function setVibration(v) { vibrateOn = !!v; }

/** Vibración suave (móvil y mando). */
export function rumble(ms = 60, strength = 0.5) {
  if (!vibrateOn || navigator.userActivation?.hasBeenActive === false) return;
  try { navigator.vibrate?.(ms); } catch { /* sin soporte */ }
  try {
    for (const gp of navigator.getGamepads?.() || []) {
      gp?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength });
    }
  } catch { /* sin soporte */ }
}

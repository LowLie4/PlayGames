// Entrada unificada: teclado, mando (Gamepad API) y controles táctiles en pantalla.
// Cada fotograma `poll()` devuelve {mx, my, a, b, aPress, bPress, left, right, up, down, aCount, bCount}.

const keys = new Set();
let aCount = 0, bCount = 0;
let prevDirX = 0, prevDirY = 0;
// Pulsaciones contadas por evento (teclado y botones táctiles): así no se pierde un toque
// más corto que un fotograma, que importa en los minijuegos de machacar botones.
let evA = 0, evB = 0, prevPadA = false, prevPadB = false;
const touch = { mx: 0, my: 0, a: false, b: false };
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
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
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
  const a = any(KEY_A) || gp.a || touch.a || evA > 0;
  const b = any(KEY_B) || gp.b || touch.b || evB > 0;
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
  return { mx, my, a, b, aPress, bPress, left, right, up, down, aCount, bCount };
}

/** Empaqueta el input para la red: [mx, my, botones, contA, contB] */
export function packInput(inp) {
  return [Math.round(inp.mx * 100) / 100, Math.round(inp.my * 100) / 100, (inp.a ? 1 : 0) | (inp.b ? 2 : 0), inp.aCount, inp.bCount];
}

/** Convierte input recibido por red en input de simulación, detectando pulsaciones por contador. */
export function unpackInput(arr, prev) {
  const [mx = 0, my = 0, bits = 0, ac = 0, bc = 0] = arr || [];
  const inp = { mx, my, a: !!(bits & 1), b: !!(bits & 2), aPress: prev ? ac > prev.aCount : false, bPress: prev ? bc > prev.bCount : false, aCount: ac, bCount: bc };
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

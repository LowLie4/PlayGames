// Vista de Para el reloj: un marcador digital gigante con el objetivo encima y, delante, cada
// jugador con su pulsador rojo. Lo que marcó cada uno se descubre al final de la ronda.
import { THREE, mat, makeAvatars, animateAnimal, makeLabel } from '../render.js';
import { PH, fmt } from './reloj.js';

function makeBoard() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 300;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const x = c.getContext('2d');
  let last = '';
  function draw(objetivo, valor, estado) {
    const key = objetivo + '|' + valor + '|' + estado;
    if (key === last) return;
    last = key;
    x.fillStyle = '#14112b';
    x.fillRect(0, 0, 512, 300);
    x.fillStyle = '#ffd23f';
    x.font = '800 44px Nunito, sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(objetivo, 256, 46);
    x.font = '800 150px "Courier New", monospace';
    x.fillStyle = estado === 'oculto' ? '#3a335f' : estado === 'fin' ? '#ff5a5f' : '#3ef0a0';
    x.shadowColor = x.fillStyle;
    x.shadowBlur = estado === 'oculto' ? 0 : 18;
    x.fillText(valor, 256, 180);
    x.shadowBlur = 0;
    tex.needsUpdate = true;
  }
  return { tex, draw };
}

function makeButton(color) {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 1, 12), mat('#edf2f4'));
  post.position.y = 0.5;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.18, 16), mat('#ff5a5f', { emissive: '#ff5a5f', emissiveIntensity: 0.25 }));
  cap.position.y = 1.08;
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.06, 16), mat(color));
  ring.position.y = 1.0;
  g.add(post, ring, cap);
  g.userData.cap = cap;
  return g;
}

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(50, 32), mat('#cdb4db'));
  floor.rotation.x = -Math.PI / 2;
  W.add(floor);
  const board = makeBoard();
  const frame = new THREE.Mesh(new THREE.BoxGeometry(9, 5.4, 0.4), mat('#24203f'));
  frame.position.set(0, 4.6, -3.2);
  W.add(frame);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 4.9), new THREE.MeshBasicMaterial({ map: board.tex }));
  screen.position.set(0, 4.6, -2.99);
  W.add(screen);
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 2.2, 0.4), mat('#24203f'));
    leg.position.set(s * 3.5, 1.1, -3.2);
    W.add(leg);
  }
  const avatars = makeAvatars(players, sim.pids);
  const n = sim.pids.length;
  const gap = Math.min(1.9, 13 / Math.max(1, n));
  const buttons = {}, tags = {};
  sim.pids.forEach((pid, i) => {
    const x = (i - (n - 1) / 2) * gap;
    const a = avatars[pid];
    a.position.set(x, 0, 0.6);
    W.add(a);
    const b = makeButton(players[pid]?.color ?? '#fff');
    b.position.set(x, 0, 1.55);
    b.scale.setScalar(0.8);
    W.add(b);
    buttons[pid] = b;
    tags[pid] = { key: '', s: null };
  });
  function setTag(pid, text, color) {
    const t = tags[pid];
    if (t.key === text + color) return;
    t.key = text + color;
    if (t.s) { avatars[pid].remove(t.s); t.s.material.map.dispose(); t.s.material.dispose(); t.s = null; }
    if (!text) return;
    t.s = makeLabel(text, color);
    t.s.position.y = 2.95;
    t.s.scale.set(2.4, 0.6, 1);
    avatars[pid].add(t.s);
  }
  gfx.camPos.set(0, 4.2, 12.5);
  gfx.camLook.set(0, 3.5, -1);
  let time = 0, lastPrompt = null, lastTick = -1;

  function stop() {
    const me = sim.P[selfPid];
    if (!me || !me.active || sim.ph !== PH.RUN || me.v >= 0) return;
    ctx.sendAction({ k: 'stop', ri: sim.ri, v: sim.value() });
  }

  function update(dt, inp = {}, playing) {
    time += dt;
    if (playing && inp.aPress) stop();
    const r = sim.round;
    const v = sim.value();
    const hidden = sim.ph === PH.RUN && r.hide && v >= r.hide;
    let txt, estado = '';
    if (sim.ph === PH.READY) txt = '0,00';
    else if (sim.ph === PH.RUN) { txt = hidden ? (Math.floor(time * 3) % 2 ? '?,??' : '–,––') : fmt(v); if (hidden) estado = 'oculto'; }
    else { txt = fmt(r.target); estado = 'fin'; }
    board.draw(`🎯 Para en ${fmt(r.target)}`, txt, estado);
    // Tic-tac en cada unidad mientras corre (también a oscuras: ayuda a contar)
    if (sim.ph === PH.RUN && Math.floor(v) !== lastTick) { lastTick = Math.floor(v); if (lastTick > 0) ctx.sfx('tick'); }
    if (sim.ph !== PH.RUN) lastTick = -1;
    const me = sim.P[selfPid];
    const reveal = sim.ph === PH.REVEAL;
    for (const pid of sim.pids) {
      const p = sim.P[pid];
      avatars[pid].visible = p.active;
      const pressed = p.v >= 0;
      buttons[pid].userData.cap.position.y = pressed ? 1.0 : 1.08;
      animateAnimal(avatars[pid], time, { happy: reveal && p.gained >= 4, sad: reveal && p.gained === 0 });
      if (reveal) setTag(pid, p.v >= 0 ? `${fmt(p.v)}  +${p.gained}` : 'sin parar', p.gained >= 4 ? '#3ec300' : '#ffffff');
      else setTag(pid, pressed ? (pid === selfPid ? fmt(p.v) : '✋') : '', '#ffd23f');
    }
    let pr = '';
    if (sim.ph === PH.READY) pr = `Prepárate: ¡para en ${fmt(r.target)}!` + (r.hide ? ' (el reloj se apagará)' : '');
    else if (sim.ph === PH.RUN) pr = me && me.v < 0 ? (hidden ? '🙈 ¡Cuenta de cabeza! [A] para parar' : '[A] para parar') : '';
    else if (me) pr = me.v < 0 ? '¡No paraste!' : `Te quedaste a ${fmt(Math.abs(me.v - r.target))}`;
    if (pr !== lastPrompt) { lastPrompt = pr; ctx.ui.prompt(pr); }
    for (const f of sim.fx) {
      if (f.k === 'phase' && sim.ph === PH.RUN) ctx.sfx('go');
      if (f.k === 'phase' && sim.ph === PH.REVEAL) {
        ctx.sfx('points');
        if (me && me.v >= 0 && Math.abs(me.v - r.target) <= 0.02) { ctx.ui.big('¡CLAVADO!', '#ffd23f'); gfx.confetti(60); ctx.sfx('fanfare'); }
      }
      if (f.k === 'stop') ctx.sfx(f.pid === selfPid ? 'clack' : 'click');
    }
    sim.fx.length = 0;
  }

  return { update, onTap: () => stop(), dispose() { ctx.ui.prompt(''); board.tex.dispose(); } };
}

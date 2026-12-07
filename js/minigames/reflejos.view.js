// Vista de Reflejos: un gran cartel redondo y los jugadores sobre pulsadores.
import { THREE, mat, makeAvatars, animateAnimal, makeLabel } from '../render.js';
import { PH } from './reflejos.js';

const DECOYS = [['#00a6ed', '¿YA?'], ['#ffb400', '¡CASI!'], ['#9b5de5', '¡¿EH?!']];

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 32), mat('#ffd6a5'));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  W.add(floor);
  // Cartel
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const c2 = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.CircleGeometry(3.2, 40), new THREE.MeshBasicMaterial({ map: tex }));
  sign.position.set(0, 6.2, -4);
  W.add(sign);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(3.3, 0.25, 8, 40), mat('#24203f'));
  rim.position.copy(sign.position);
  W.add(rim);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 3.2, 8), mat('#24203f'));
  post.position.set(0, 1.5, -4.2);
  W.add(post);
  let lastKey = '';
  function paint(color, text, sub = '') {
    const key = color + text + sub;
    if (key === lastKey) return;
    lastKey = key;
    c2.fillStyle = color;
    c2.fillRect(0, 0, 512, 512);
    c2.fillStyle = '#ffffff';
    c2.textAlign = 'center';
    c2.textBaseline = 'middle';
    c2.font = `${text.length > 6 ? 96 : 130}px Bungee, Lilita One, sans-serif`;
    c2.fillText(text, 256, 240);
    if (sub) { c2.font = '44px Lilita One, sans-serif'; c2.fillText(sub, 256, 360); }
    tex.needsUpdate = true;
  }

  // Pulsadores + jugadores
  const avatars = makeAvatars(players, sim.pids);
  const n = sim.pids.length;
  const spacing = Math.min(2.4, 14 / Math.max(1, n));
  const buttons = {}, labels = {};
  sim.pids.forEach((pid, i) => {
    const x = (i - (n - 1) / 2) * spacing;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1, 0.4, 16), mat('#24203f'));
    base.position.set(x, 0.2, 2);
    const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.3, 16), mat(players[pid]?.color ?? '#fff'));
    btn.position.set(x, 0.55, 2);
    W.add(base, btn);
    buttons[pid] = btn;
    const a = avatars[pid];
    a.position.set(x, 0.7, 2);
    W.add(a);
    labels[pid] = null;
  });
  function setLabel(pid, text, color) {
    const a = avatars[pid];
    if (labels[pid]) { a.remove(labels[pid]); labels[pid].material.map.dispose(); labels[pid].material.dispose(); }
    labels[pid] = text ? makeLabel(text, color) : null;
    if (labels[pid]) { labels[pid].position.y = 3; a.add(labels[pid]); }
  }

  gfx.camPos.set(0, 5.2, 13.5);
  gfx.camLook.set(0, 4.4, 0);
  let time = 0, shownAt = 0, shownRound = -1, lastPh = -1, lastRi = -1;

  function press() {
    const me = sim.P[selfPid];
    if (!me || me.pressed) return;
    if (sim.ph === PH.WAIT) ctx.sendAction({ k: 'press', ri: sim.ri, early: true });
    else if (sim.ph === PH.SIGNAL) ctx.sendAction({ k: 'press', ri: sim.ri, rt: Math.round(performance.now() - shownAt) });
  }

  function update(dt, inp) {
    time += dt;
    const r = sim.round;
    if (sim.ri !== lastRi) { lastRi = sim.ri; for (const pid of sim.pids) setLabel(pid, ''); }
    if (sim.ph !== lastPh) {
      lastPh = sim.ph;
      if (sim.ph === PH.SIGNAL && shownRound !== sim.ri) { shownRound = sim.ri; shownAt = performance.now(); ctx.sfx('go'); }
      if (sim.ph === PH.WAIT) ctx.ui.prompt('Espera a que se ponga verde…');
      if (sim.ph === PH.SIGNAL) ctx.ui.prompt('');
      if (sim.ph === PH.RESULT) {
        const me = sim.P[selfPid];
        if (me && !me.early) ctx.ui.big(me.rt >= 1000 ? '¡LENTO!' : `${me.rt} ms`, me.rt < 300 ? '#3ec300' : '#ffffff');
        for (const pid of sim.pids) { const p = sim.P[pid]; setLabel(pid, p.early ? '¡Antes!' : `${p.rt} ms`, p.early || p.rt >= 1000 ? '#ff8a8a' : '#b6ff8a'); }
      }
    }
    // Cartel
    if (sim.ph === PH.SIGNAL) paint('#3ec300', '¡YA!');
    else if (sim.ph === PH.RESULT) paint('#24203f', `${sim.ri + 1}/${sim.plan.length}`, 'ronda');
    else if (r.decoy >= 0 && sim.phT >= r.decoy && sim.phT < r.decoy + 0.45) paint(...DECOYS[r.decoyKind]);
    else paint('#ff5a5f', 'ESPERA');
    sign.scale.setScalar(sim.ph === PH.SIGNAL ? 1 + Math.max(0, 0.15 - sim.phT) : 1);

    if (inp.aPress) press();
    for (const f of sim.fx) {
      if (f.k === 'early') {
        ctx.sfx('bad');
        if (f.pid === selfPid) { ctx.ui.big('¡TE ADELANTASTE!', '#ff5a5f'); ctx.rumble(150, 0.8); gfx.shake(0.3); }
      }
      if (f.k === 'press') {
        ctx.sfx('pick');
        const b = buttons[f.pid];
        if (b) gfx.burst(b.position.clone().setY(1), players[f.pid]?.color ?? '#fff', 8, 3, 0.4);
      }
    }
    sim.fx.length = 0;
    for (const pid of sim.pids) {
      const p = sim.P[pid];
      const b = buttons[pid];
      b.position.y += ((p.pressed ? 0.42 : 0.55) - b.position.y) * Math.min(1, dt * 20);
      const a = avatars[pid];
      a.visible = p.active;
      const jump = p.pressed && !p.early && sim.ph !== PH.WAIT;
      animateAnimal(a, time, { happy: sim.ph === PH.RESULT && !p.early && p.rt < 1000, sad: p.early, air: jump && sim.ph === PH.SIGNAL });
    }
  }

  return { update, onTap: () => press(), dispose() { tex.dispose(); } };
}

// Vista de Secuencia: panel con cuatro pulsadores gigantes y los jugadores delante.
import { THREE, mat, makeAvatars, animateAnimal, makeLabel } from '../render.js';
import { PH, litAt, SQ_START } from './secuencia.js';

const PADS = [
  { color: '#3ec300', x: 0, y: 6.5, sym: '▲' },
  { color: '#ffb400', x: 2.5, y: 4.1, sym: '▶' },
  { color: '#ff5a5f', x: 0, y: 1.7, sym: '▼' },
  { color: '#00a6ed', x: -2.5, y: 4.1, sym: '◀' },
];
const PZ = -3;

function symbolTexture(sym) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#ffffff';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.font = '80px Bungee, Lilita One, sans-serif';
  x.fillText(sym, 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 32), mat('#c9b6ff'));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  W.add(floor);
  // Panel
  const panel = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.6, 0.5, 6), mat('#24203f'));
  panel.rotation.x = Math.PI / 2;
  panel.rotation.y = Math.PI / 6;
  panel.position.set(0, 4.1, PZ - 0.4);
  W.add(panel);
  const leg = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.2, 0.6), mat('#24203f'));
  leg.position.set(0, 0.3, PZ - 0.4);
  W.add(leg);
  const pads = PADS.map((d) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.4, 28), new THREE.MeshStandardMaterial({ color: d.color, emissive: d.color, emissiveIntensity: 0, roughness: 0.5 }));
    m.rotation.x = Math.PI / 2;
    m.position.set(d.x, d.y, PZ);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.7, 24), new THREE.MeshBasicMaterial({ map: symbolTexture(d.sym), transparent: true }));
    face.position.set(d.x, d.y, PZ + 0.22);
    W.add(m, face);
    return { m, face, glow: 0 };
  });
  // Jugadores
  const avatars = makeAvatars(players, sim.pids);
  const n = sim.pids.length;
  const spacing = Math.min(2.2, 13 / Math.max(1, n));
  const tags = {};
  sim.pids.forEach((pid, i) => {
    const a = avatars[pid];
    a.position.set((i - (n - 1) / 2) * spacing, 0, 3.2);
    a.rotation.y = Math.PI;
    W.add(a);
    tags[pid] = { key: '', s: null, hop: 0 };
  });
  gfx.camPos.set(0, 6.5, 13);
  gfx.camLook.set(0, 3.4, -1);
  let time = 0, lastLit = -1, lastPh = -1;
  const ray = new THREE.Raycaster();

  function flash(i, strong = 1) { pads[i].glow = strong; ctx.sfx('note' + i); }

  function setTag(pid, text, color) {
    const t = tags[pid];
    const key = text + color;
    if (t.key === key) return;
    t.key = key;
    if (t.s) { avatars[pid].remove(t.s); t.s.material.map.dispose(); t.s.material.dispose(); }
    t.s = makeLabel(text, color);
    t.s.position.y = 2.9;
    t.s.scale.set(1.8, 0.45, 1);
    avatars[pid].add(t.s);
  }

  function press(pad) {
    const me = sim.P[selfPid];
    if (!me || me.out || me.done || sim.ph !== PH.INPUT) return;
    ctx.sendAction({ k: 'in', ri: sim.ri, pad });
  }

  function update(dt, inp = {}, playing) {
    time += dt;
    if (playing && selfPid >= 0) {
      if (inp.up) press(0);
      else if (inp.right) press(1);
      else if (inp.down) press(2);
      else if (inp.left) press(3);
    }
    // Muestra de la serie
    if (sim.ph === PH.SHOW) {
      const k = litAt(sim.ri, sim.phT);
      if (k !== lastLit) { lastLit = k; if (k >= 0) flash(sim.seq[k]); }
    } else lastLit = -1;
    for (const p of pads) {
      p.glow = Math.max(0, p.glow - dt * 3.2);
      p.m.material.emissiveIntensity = p.glow * 0.9;
      const s = 1 + p.glow * 0.12;
      p.m.scale.set(s, 1 + p.glow * 0.8, s);
      p.face.position.z = PZ + 0.22 + p.glow * 0.15;
    }
    if (sim.ph !== lastPh) {
      lastPh = sim.ph;
      const me = sim.P[selfPid];
      if (sim.ph === PH.SHOW) ctx.ui.prompt(`👀 Memoriza la serie (${SQ_START + sim.ri})`);
      else if (sim.ph === PH.INPUT) { ctx.ui.prompt(me && !me.out ? '¡Tu turno! Repite la serie' : '👀 Mirando…'); if (me && !me.out) ctx.sfx('go'); }
      else ctx.ui.prompt('');
    }
    for (const pid of sim.pids) {
      const p = sim.P[pid], a = avatars[pid], t = tags[pid];
      t.hop = Math.max(0, t.hop - dt * 4);
      a.position.y = Math.sin(t.hop * Math.PI) * 0.5;
      a.visible = p.active;
      animateAnimal(a, time, { happy: p.done && sim.ph !== PH.SHOW, sad: p.out });
      if (p.out) setTag(pid, '❌', '#ff5a5f');
      else if (sim.ph === PH.INPUT) setTag(pid, p.done ? '✔' : `${p.prog}/${sim.len}`, p.done ? '#3ec300' : '#ffffff');
      else setTag(pid, `${p.score}`, '#ffd23f');
    }
    for (const f of sim.fx) {
      if (f.k === 'ok') { if (f.pid === selfPid) flash(f.pad); else tags[f.pid].hop = 1; }
      if (f.k === 'round' && f.pid === selfPid) { ctx.sfx('good'); ctx.ui.big('¡BIEN! +2', '#3ec300'); }
      if (f.k === 'fail' || f.k === 'late') {
        const a = avatars[f.pid];
        gfx.burst(a.position.clone().setY(1.2), '#ff5a5f', 10, 4);
        if (f.pid === selfPid) {
          if (f.pad >= 0) pads[f.pad].glow = 0.6;
          ctx.sfx('bad'); gfx.shake(0.3); ctx.rumble(160, 0.8);
          ctx.ui.big(f.k === 'late' ? '¡TIEMPO!' : '¡FALLO!', '#ff5a5f');
          ctx.ui.prompt('👀 Pierdes esta ronda — en la siguiente vuelves a jugar');
        }
      }
    }
    sim.fx.length = 0;
  }

  function onTap(nx, ny) {
    ray.setFromCamera(new THREE.Vector2(nx, ny), gfx.camera);
    const hit = ray.intersectObjects(pads.flatMap((p) => [p.m, p.face]))[0];
    if (!hit) return;
    const i = pads.findIndex((p) => p.m === hit.object || p.face === hit.object);
    if (i >= 0) press(i);
  }

  return { update, onTap, dispose() { ctx.ui.prompt(''); for (const p of pads) p.face.material.map.dispose(); } };
}

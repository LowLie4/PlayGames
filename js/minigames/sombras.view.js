// Vista de Sombras: una pantalla iluminada al fondo con la sombra (la figura aplastada en negro)
// y delante cuatro figuras de colores girando sobre peanas. El público mira desde los lados.
import { THREE, mat, makeAvatars, animateAnimal, makeLabel } from '../render.js';
import { PH } from './sombras.js';

const B_TOP = [1.6, 1.85, 1.7];
const OPT_COLORS = ['#ff5a5f', '#00a6ed', '#3ec300', '#9b5de5'];

/** Radio del cuerpo a una altura (para que los brazos salgan de su borde). */
function bodyR(base, y) {
  if (base === 0) return 0.45;
  if (base === 1) return y < 1.1 ? 0.55 : 0.4;
  return 0.8 - (0.55 * y) / 1.7;
}

/** Construye una figura con el material dado. Frente hacia +Z; brazos a los lados (±X). */
export function buildFig(f, m) {
  const g = new THREE.Group();
  const add = (geo, x, y, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  if (f.base === 0) add(new THREE.CylinderGeometry(0.45, 0.45, 1.6, 16), 0, 0.8);
  else if (f.base === 1) { add(new THREE.SphereGeometry(0.6, 16, 12), 0, 0.6); add(new THREE.SphereGeometry(0.42, 16, 12), 0, 1.43); }
  else add(new THREE.CylinderGeometry(0.25, 0.8, 1.7, 16), 0, 0.85);
  const top = B_TOP[f.base];
  if (f.top === 1) add(new THREE.ConeGeometry(0.36, 0.75, 14), 0, top + 0.37);
  else if (f.top === 2) add(new THREE.SphereGeometry(0.36, 14, 10), 0, top + 0.3);
  else if (f.top === 3) add(new THREE.BoxGeometry(0.6, 0.6, 0.6), 0, top + 0.3);
  const ay = f.h ? 1.3 : 0.75;
  const r0 = bodyR(f.base, ay);
  for (const [k, s] of [['L', -1], ['R', 1]]) {
    const a = f[k];
    if (!a) continue;
    const len = a === 2 ? 1.25 : 0.6;
    const arm = add(new THREE.BoxGeometry(len, 0.16, 0.16), s * (r0 + len / 2 - 0.05), ay);
    arm.rotation.z = s * 0.25;
    arm.position.y += 0.25 * (len / 2);
    if (a === 3) add(new THREE.SphereGeometry(0.24, 12, 8), s * (r0 + len - 0.05), ay + 0.25 * len);
  }
  return g;
}

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(50, 32), mat('#2b2d42'));
  floor.rotation.x = -Math.PI / 2;
  W.add(floor);
  const rug = new THREE.Mesh(new THREE.CircleGeometry(6, 32), mat('#8d99ae'));
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0, 0.01, 1.8);
  W.add(rug);
  // Pantalla iluminada
  const frame = new THREE.Mesh(new THREE.BoxGeometry(9.4, 6, 0.3), mat('#5e3023'));
  frame.position.set(0, 3.4, -3.2);
  W.add(frame);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(8.8, 5.4), new THREE.MeshBasicMaterial({ color: '#fff4d6' }));
  screen.position.set(0, 3.4, -3.03);
  W.add(screen);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffe066' }));
  lamp.position.set(0, 6.9, -2.6);
  W.add(lamp);
  const shadowMat = new THREE.MeshBasicMaterial({ color: '#1b1b2f' });
  const holder = new THREE.Group(); // aplasta la figura contra la pantalla: sombra exacta
  holder.position.set(0, 1.3, -2.95);
  holder.scale.set(1.45, 1.45, 0.01);
  W.add(holder);
  // Peanas giratorias
  const tables = [];
  for (let i = 0; i < 4; i++) {
    const t = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.3, 20), mat('#edf2f4'));
    base.position.y = 0.15;
    t.add(base);
    t.position.set((i - 1.5) * 2.7, 0, 2.2);
    W.add(t);
    tables.push(t);
  }
  const cursor = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.09, 6, 30), mat(players[selfPid]?.color ?? '#ffffff', { emissive: players[selfPid]?.color ?? '#ffffff', emissiveIntensity: 0.5 }));
  cursor.rotation.x = Math.PI / 2;
  W.add(cursor);
  const goldRing = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.13, 6, 30), mat('#ffd23f', { emissive: '#ffb400', emissiveIntensity: 0.9 }));
  goldRing.rotation.x = Math.PI / 2;
  W.add(goldRing);
  const cross = makeLabel('✖', '#ff5a5f');
  cross.scale.set(2.4, 0.6, 1);
  W.add(cross);

  const avatars = makeAvatars(players, sim.pids);
  const n = sim.pids.length, half = Math.ceil(n / 2);
  const tags = {};
  sim.pids.forEach((pid, i) => {
    const a = avatars[pid];
    const side = i < half ? -1 : 1, j = i < half ? i : i - half;
    a.scale.setScalar(0.85);
    a.position.set(side * (7.4 + (j % 2) * 0.9), 0, -0.6 + j * 1.45);
    a.rotation.y = side < 0 ? Math.PI * 0.6 : -Math.PI * 0.6;
    W.add(a);
    tags[pid] = { key: '', s: null };
  });
  function setTag(pid, text, color) {
    const t = tags[pid];
    if (t.key === text) return;
    t.key = text;
    if (t.s) { avatars[pid].remove(t.s); t.s.material.map.dispose(); t.s.material.dispose(); t.s = null; }
    if (!text) return;
    t.s = makeLabel(text, color);
    t.s.position.y = 3;
    t.s.scale.set(1.8, 0.45, 1);
    avatars[pid].add(t.s);
  }

  gfx.camPos.set(0, 4.6, 11.5);
  gfx.camLook.set(0, 2.1, -0.5);
  let built = -1, figs = [], sil = null, cur = 0, time = 0, lastPrompt = null;

  function build() {
    if (built === sim.ri) return;
    built = sim.ri;
    const r = sim.round;
    for (const f of figs) f.parent?.remove(f);
    if (sil) holder.remove(sil);
    sil = buildFig(r.fig, shadowMat);
    sil.rotation.y = r.rot;
    sil.traverse((o) => { o.castShadow = false; });
    holder.add(sil);
    figs = r.opts.map((f, i) => {
      const fig = buildFig(f, mat(OPT_COLORS[i]));
      fig.position.y = 0.3;
      fig.scale.setScalar(0.85);
      tables[i].add(fig);
      return fig;
    });
    cur = 0;
  }

  function pick(c) {
    const me = sim.P[selfPid];
    if (!me || !sim.asking || me.ok || me.lock || !me.active) return;
    ctx.sendAction({ k: 'pick', ri: sim.ri, c });
  }

  function update(dt, inp = {}, playing) {
    time += dt;
    build();
    const r = sim.round;
    const me = sim.P[selfPid];
    const showing = sim.ph !== PH.PREP;
    holder.visible = showing;
    tables.forEach((t, i) => { t.visible = showing && i < figs.length; t.rotation.y = time * 0.6 + i * 1.3; });
    if (playing && me && sim.asking && !me.ok && !me.lock) {
      if (inp.left && cur > 0) { cur--; ctx.sfx('click'); }
      if (inp.right && cur < figs.length - 1) { cur++; ctx.sfx('click'); }
      if (inp.aPress) pick(cur);
    }
    cursor.visible = !!me && sim.asking && !me.ok && !me.lock;
    if (cursor.visible) cursor.position.copy(tables[cur].position).setY(0.32);
    const reveal = sim.ph === PH.REVEAL;
    goldRing.visible = reveal;
    if (reveal) {
      goldRing.position.copy(tables[r.ans].position).setY(0.35);
      goldRing.scale.setScalar(1 + Math.sin(time * 8) * 0.06);
      // En la solución, la figura buena se planta con el mismo giro que la sombra
      tables[r.ans].rotation.y = 0;
      figs[r.ans].rotation.y = r.rot;
    } else figs.forEach((f) => { f.rotation.y = 0; });
    cross.visible = !!me && me.lock && me.pick >= 0 && !!tables[me.pick];
    if (cross.visible) cross.position.copy(tables[me.pick].position).setY(3.2);
    let pr = '';
    if (sim.ph === PH.PREP) pr = '👀 ¡Atención a la sombra!';
    else if (sim.asking) pr = me?.ok ? '✔ ¡Bien!' : me?.lock ? '✖ Fallaste esta ronda' : '❓ ¿Cuál proyecta esta sombra?';
    if (pr !== lastPrompt) { lastPrompt = pr; ctx.ui.prompt(pr); }
    for (const pid of sim.pids) {
      const p = sim.P[pid];
      avatars[pid].visible = p.active;
      animateAnimal(avatars[pid], time, { happy: p.ok, sad: p.lock });
      setTag(pid, p.ok ? `+${p.gained}` : p.lock ? '✖' : '', p.ok ? '#3ec300' : '#ff5a5f');
    }
    for (const f of sim.fx) {
      if (f.k === 'phase' && sim.ph === PH.ASK) ctx.sfx('go');
      if (f.k === 'phase' && sim.ph === PH.PREP) ctx.sfx('whoosh');
      if (f.k === 'ok') { if (f.pid === selfPid) { ctx.sfx('good'); ctx.ui.big(`+${f.pts}`, '#3ec300'); } else ctx.sfx('pick'); }
      if (f.k === 'wrong' && f.pid === selfPid) { ctx.sfx('bad'); ctx.rumble(120, 0.6); }
    }
    sim.fx.length = 0;
  }

  const v = new THREE.Vector3();
  function onTap(nx, ny) {
    let best = -1, bd = 0.2;
    tables.forEach((t, i) => {
      if (i >= figs.length) return;
      v.copy(t.position).setY(1.1).project(gfx.camera);
      const d = Math.hypot(v.x - nx, v.y - ny);
      if (d < bd) { bd = d; best = i; }
    });
    if (best >= 0) { cur = best; pick(best); }
  }

  return { update, onTap, dispose() { ctx.ui.prompt(''); } };
}

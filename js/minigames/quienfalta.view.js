// Vista de ¿Quién falta?: un escenario con telón y focos. Los animalitos posan en fila; en el
// apagón se hace de noche y, al volver la luz, se pregunta. Los jugadores miran desde el patio.
import { THREE, mat, makeAvatars, makeAnimal, animateAnimal, makeLabel } from '../render.js';
import { PH, TYPE, QF_ANIMALS, QF_COLORS } from './quienfalta.js';

/** Pone un sombrero (1 fiesta, 2 chistera, 3 lazo, 4 corona) en la cabeza de un animal. */
export function addHat(animal, hat) {
  const head = animal.userData.parts.head;
  const g = new THREE.Group();
  if (hat === 1) {
    const c = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.55, 12), mat('#f15bb5'));
    c.position.y = 0.27;
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), mat('#ffd23f'));
    pom.position.y = 0.56;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.08, 12), mat('#ffffff'));
    band.position.y = 0.12;
    g.add(c, pom, band);
    g.rotation.z = 0.2;
  } else if (hat === 2) {
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.45, 14), mat('#24203f'));
    top.position.y = 0.24;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.04, 16), mat('#24203f'));
    const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.245, 0.08, 14), mat('#ff5a5f'));
    ribbon.position.y = 0.08;
    g.add(top, brim, ribbon);
  } else if (hat === 3) {
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.26, 8), mat('#ff5a5f'));
      w.rotation.z = s * Math.PI / 2;
      w.position.x = s * 0.15;
      g.add(w);
    }
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), mat('#c9184a')));
    g.position.x = 0.18;
    g.rotation.z = -0.3;
  } else if (hat === 4) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.24, 0.2, 10, 1, true), mat('#ffd23f', { side: THREE.DoubleSide, emissive: '#ffb400', emissiveIntensity: 0.2 }));
    ring.position.y = 0.1;
    g.add(ring);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const pt = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 6), mat('#ffd23f'));
      pt.position.set(Math.cos(a) * 0.24, 0.27, Math.sin(a) * 0.24);
      g.add(pt);
    }
  }
  g.position.y += 0.4;
  head.add(g);
  return animal;
}

export const makeFig = (f) => addHat(makeAnimal(QF_ANIMALS[f.an], QF_COLORS[f.col]), f.hat);

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(50, 32), mat('#3d405b'));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.8;
  W.add(floor);
  const stage = new THREE.Mesh(new THREE.BoxGeometry(15, 0.8, 5), mat('#bc6c25'));
  stage.position.set(0, -0.4, 0);
  stage.receiveShadow = true;
  W.add(stage);
  for (let i = 0; i < 15; i++) {
    const pl = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.02, 4.9), mat(i % 2 ? '#dda15e' : '#d4a373'));
    pl.position.set(-7 + i, 0.01, 0);
    W.add(pl);
  }
  const curtain = new THREE.Group();
  const back = new THREE.Mesh(new THREE.BoxGeometry(18, 7, 0.3), mat('#6a040f'));
  back.position.set(0, 3.1, -2.9);
  curtain.add(back);
  for (let i = 0; i < 26; i++) {
    const f = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 7, 8, 1, false, 0, Math.PI), mat(i % 2 ? '#9d0208' : '#b5131d'));
    f.position.set(-8.75 + i * 0.7, 3.1, -2.7);
    f.rotation.y = -Math.PI / 2;
    curtain.add(f);
  }
  W.add(curtain);
  const valance = new THREE.Mesh(new THREE.BoxGeometry(18, 1, 0.4), mat('#ffb703'));
  valance.position.set(0, 6.4, -2.3);
  W.add(valance);
  // Pedestales de las opciones (para «falta»)
  const pedestals = [];
  for (let i = 0; i < 4; i++) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.8, 0.5, 16), mat('#e9edc9'));
    p.position.set((i - 1.5) * 2.3, -0.55, 3.9);
    W.add(p);
    pedestals.push(p);
  }
  const cursor = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.08, 6, 28), mat(players[selfPid]?.color ?? '#ffffff', { emissive: players[selfPid]?.color ?? '#ffffff', emissiveIntensity: 0.5 }));
  cursor.rotation.x = Math.PI / 2;
  W.add(cursor);
  const goldRing = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.12, 6, 28), mat('#ffd23f', { emissive: '#ffb400', emissiveIntensity: 0.9 }));
  goldRing.rotation.x = Math.PI / 2;
  W.add(goldRing);
  const cross = makeLabel('✖', '#ff5a5f');
  cross.scale.set(2.4, 0.6, 1);
  W.add(cross);

  // Público
  const avatars = makeAvatars(players, sim.pids);
  const n = sim.pids.length;
  const tags = {};
  // A los lados del escenario, mirando hacia el centro
  const half = Math.ceil(n / 2);
  sim.pids.forEach((pid, i) => {
    const a = avatars[pid];
    const side = i < half ? -1 : 1, j = i < half ? i : i - half;
    a.scale.setScalar(0.85);
    a.position.set(side * (8.6 + (j % 2) * 0.9), -0.8, 0.6 + j * 1.45);
    a.rotation.y = side < 0 ? Math.PI * 0.62 : -Math.PI * 0.62;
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

  gfx.camPos.set(0, 5.4, 14);
  gfx.camLook.set(0, 0.9, 1.5);
  let figs = [], opts = [], built = '', cur = 0, time = 0, lastPrompt = null;
  const clear = (arr) => { for (const f of arr) W.remove(f); return []; };
  const spread = (m) => Math.min(1.55, 13 / Math.max(1, m));
  const slotX = (i, m) => (i - (m - 1) / 2) * spread(m);

  function build() {
    const r = sim.round;
    const showAfter = sim.ph >= PH.ASK;
    const key = `${sim.ri}|${showAfter ? 1 : 0}`;
    if (key === built) return;
    built = key;
    figs = clear(figs);
    opts = clear(opts);
    const list = showAfter ? r.after : r.figs;
    figs = list.map((f, i) => {
      const a = makeFig(f);
      a.position.set(slotX(i, list.length), 0, 0.2);
      W.add(a);
      return a;
    });
    if (showAfter && r.type === TYPE.FALTA) {
      opts = r.opts.map((f, i) => {
        const a = makeFig(f);
        a.position.set(pedestals[i].position.x, -0.3, 3.9);
        a.scale.setScalar(0.9);
        W.add(a);
        return a;
      });
    }
    cur = r.type === TYPE.FALTA ? 0 : Math.floor(r.k / 2);
  }
  const choices = () => (sim.round.type === TYPE.FALTA ? opts : figs);

  function pick(c) {
    const me = sim.P[selfPid];
    if (!me || !sim.asking || me.ok || me.lock || !me.active) return;
    ctx.sendAction({ k: 'pick', ri: sim.ri, c });
  }

  function update(dt, inp = {}, playing) {
    time += dt;
    build();
    const r = sim.round;
    const dark = sim.ph === PH.DARK;
    gfx.night(dark);
    for (const f of figs) f.visible = !dark;
    pedestals.forEach((p, i) => { p.visible = r.type === TYPE.FALTA && sim.ph >= PH.ASK && i < r.opts.length; });
    // Animación de pose
    figs.forEach((f, i) => animateAnimal(f, time + i * 0.7, { happy: sim.ph === PH.SHOW && Math.sin(time * 2 + i) > 0.6 }));
    opts.forEach((f, i) => { f.rotation.y = Math.sin(time * 1.5 + i) * 0.5; animateAnimal(f, time + i, {}); });
    const me = sim.P[selfPid];
    const ch = choices();
    if (playing && me && sim.asking && !me.ok && !me.lock) {
      if (inp.left && cur > 0) { cur--; ctx.sfx('click'); }
      if (inp.right && cur < ch.length - 1) { cur++; ctx.sfx('click'); }
      if (inp.aPress) pick(cur);
    }
    cursor.visible = !!me && sim.asking && !me.ok && !me.lock && !!ch[cur];
    if (cursor.visible) cursor.position.copy(ch[cur].position).setY(ch[cur].position.y + 0.08);
    const reveal = sim.ph === PH.REVEAL;
    goldRing.visible = reveal && !!ch[r.ans];
    if (goldRing.visible) { goldRing.position.copy(ch[r.ans].position).setY(ch[r.ans].position.y + 0.1); goldRing.scale.setScalar(1 + Math.sin(time * 8) * 0.08); }
    cross.visible = !!me && me.lock && me.pick >= 0 && !!ch[me.pick];
    if (cross.visible) cross.position.copy(ch[me.pick].position).setY(ch[me.pick].position.y + 2.6);
    if (reveal && r.ans >= 0 && ch[r.ans]) animateAnimal(ch[r.ans], time, { happy: true });
    let pr = '';
    if (sim.ph === PH.SHOW) pr = `👀 ¡Memoriza los ${r.k}!`;
    else if (sim.asking) pr = me?.ok ? '✔ ¡Bien!' : me?.lock ? '✖ Fallaste esta ronda' : r.type === TYPE.FALTA ? '❓ ¿Quién falta? Elige abajo' : '❓ ¿Quién ha cambiado?';
    else if (reveal) pr = r.type === TYPE.FALTA ? 'Faltaba este' : 'Cambió este';
    if (pr !== lastPrompt) { lastPrompt = pr; ctx.ui.prompt(pr); }
    for (const pid of sim.pids) {
      const p = sim.P[pid];
      avatars[pid].visible = p.active;
      animateAnimal(avatars[pid], time, { happy: p.ok && (reveal || sim.asking), sad: p.lock });
      setTag(pid, p.ok ? `+${p.gained}` : p.lock ? '✖' : '', p.ok ? '#3ec300' : '#ff5a5f');
    }
    for (const f of sim.fx) {
      if (f.k === 'phase') {
        if (sim.ph === PH.DARK) ctx.sfx('whoosh');
        if (sim.ph === PH.ASK) ctx.sfx('go');
        if (sim.ph === PH.SHOW && f.round) ctx.sfx('join');
      }
      if (f.k === 'ok') { if (f.pid === selfPid) { ctx.sfx('good'); ctx.ui.big(`+${f.pts}`, '#3ec300'); } else ctx.sfx('pick'); }
      if (f.k === 'wrong' && f.pid === selfPid) { ctx.sfx('bad'); ctx.rumble(120, 0.6); }
    }
    sim.fx.length = 0;
  }

  const v = new THREE.Vector3();
  function onTap(nx, ny) {
    const ch = choices();
    let best = -1, bd = 0.15;
    ch.forEach((f, i) => {
      v.copy(f.position).setY(f.position.y + 0.8).project(gfx.camera);
      const d = Math.hypot(v.x - nx, v.y - ny);
      if (d < bd) { bd = d; best = i; }
    });
    if (best >= 0) { cur = best; pick(best); }
  }

  return { update, onTap, dispose() { gfx.night(false); ctx.ui.prompt(''); } };
}

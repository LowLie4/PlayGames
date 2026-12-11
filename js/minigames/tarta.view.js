// Vista de Cortar la tarta: tu tarta grande delante con el cuchillo yendo y viniendo; al fondo, en
// pequeño, las de los demás. Al terminar la ronda los trozos se separan y se ve el tamaño de cada uno.
import { THREE, mat, makeLabel } from '../render.js';
import { PH, pieces } from './tarta.js';

const L = 6, D = 1.6, H = 0.8;

function makeKnife() {
  const g = new THREE.Group();
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.3, 1.9), mat('#dfe7ef', { metalness: 0.5, roughness: 0.3 }));
  blade.position.y = 0.65;
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.0, 0.3), mat('#8d5524'));
  handle.position.set(0, 1.75, -0.6);
  g.add(blade, handle);
  return g;
}

/** Una tarta (largo L) con sus cortes. */
function makeCake(owner, scale = 1, labels = true) {
  const root = new THREE.Group();
  root.scale.setScalar(scale);
  const whole = new THREE.Group();
  root.add(whole);
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(L * 0.62, L * 0.62, 0.1, 32), mat('#ffffff'));
  plate.scale.z = 0.38;
  plate.position.y = 0.05;
  root.add(plate);
  const block = (len, x, grp) => {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(len, H, D), mat('#e9a55a'));
    sp.position.set(x, 0.1 + H / 2, 0);
    sp.castShadow = true;
    const fill = new THREE.Mesh(new THREE.BoxGeometry(len + 0.01, 0.12, D + 0.01), mat('#f15bb5'));
    fill.position.set(x, 0.1 + H * 0.5, 0);
    const cream = new THREE.Mesh(new THREE.BoxGeometry(len + 0.04, 0.16, D + 0.04), mat('#fff8f0'));
    cream.position.set(x, 0.1 + H + 0.05, 0);
    grp.add(sp, fill, cream);
    for (let s = x - len / 2 + 0.35; s < x + len / 2 - 0.2; s += 0.75) {
      const st = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), mat('#e63946'));
      st.position.set(s, 0.1 + H + 0.2, 0);
      grp.add(st);
    }
  };
  block(L, 0, whole);
  const cutLines = new THREE.Group();
  root.add(cutLines);
  const sliceGroup = new THREE.Group();
  root.add(sliceGroup);
  const ideal = new THREE.Group();
  root.add(ideal);
  let cutKey = '', revealKey = '';
  return {
    root,
    setCuts(cuts) {
      const key = cuts.join(',');
      if (key === cutKey) return;
      cutKey = key;
      cutLines.clear();
      for (const c of cuts) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.05, H + 0.3, D + 0.1), mat('#3b1f0e'));
        m.position.set(-L / 2 + c * L, 0.1 + H / 2 + 0.05, 0);
        cutLines.add(m);
      }
    },
    reveal(cuts, k, on) {
      const key = on ? cuts.join(',') + '|' + k : '';
      if (key === revealKey) return;
      revealKey = key;
      sliceGroup.clear();
      ideal.clear();
      whole.visible = !on;
      cutLines.visible = !on;
      if (!on) return;
      // Trozos separados con su tamaño
      const ps = pieces(cuts);
      let x0 = -L / 2;
      const gap = 0.28;
      const total = L + gap * (ps.length - 1);
      ps.forEach((p, i) => {
        const len = Math.max(0.02, p * L);
        const cx = -total / 2 + (x0 + L / 2) + i * gap + len / 2;
        block(len, cx, sliceGroup);
        const good = Math.abs(p - 1 / k) < 0.03;
        if (labels) {
          const lab = makeLabel(`${Math.round(p * 100)}%`, good ? '#3ec300' : '#ffffff');
          lab.position.set(cx, 1.75, 0);
          lab.scale.set(1.6, 0.4, 1);
          sliceGroup.add(lab);
        }
        x0 += len;
      });
      // Dónde había que cortar
      for (let j = 1; j < k; j++) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, D + 0.8), mat('#ffd23f', { emissive: '#ffb400', emissiveIntensity: 0.6 }));
        m.position.set(-total / 2 + (j / k) * L + gap * (j - 0.5), 0.12, 0);
        ideal.add(m);
      }
    },
  };
}

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(50, 32), mat('#ffe5ec'));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1;
  W.add(floor);
  const table = new THREE.Mesh(new THREE.BoxGeometry(18, 0.4, 8), mat('#8d5524'));
  table.position.set(0, -0.2, -0.6);
  table.receiveShadow = true;
  W.add(table);
  const cloth = new THREE.Mesh(new THREE.BoxGeometry(17.4, 0.04, 7.4), mat('#a2d2ff'));
  cloth.position.set(0, 0.02, -0.6);
  W.add(cloth);

  const mainPid = sim.P[selfPid] ? selfPid : sim.pids[0];
  const cakes = {}, knives = {}, accTags = {};
  const others = sim.pids.filter((p) => p !== mainPid);
  const big = makeCake(mainPid, 1);
  big.root.position.set(0, 0, 1.3);
  W.add(big.root);
  cakes[mainPid] = big;
  const bigKnife = makeKnife();
  bigKnife.position.set(0, 1.2, 1.3);
  W.add(bigKnife);
  knives[mainPid] = { k: bigKnife, scale: 1, base: big.root.position };
  const sc = Math.min(0.36, 15 / Math.max(1, others.length) / (L * 1.25));
  others.forEach((pid, i) => {
    const c = makeCake(pid, sc, false);
    const x = (i - (others.length - 1) / 2) * (L * sc * 1.25 + 0.2);
    c.root.position.set(x, 0, -3);
    W.add(c.root);
    cakes[pid] = c;
    const name = makeLabel(players[pid]?.name ?? '?', players[pid]?.color ?? '#fff');
    name.position.set(x, 0.95, -3.4);
    name.scale.set(1.8, 0.45, 1);
    W.add(name);
    const kn = makeKnife();
    kn.scale.setScalar(sc);
    kn.position.set(x, 1.2 * sc, -3);
    W.add(kn);
    knives[pid] = { k: kn, scale: sc, base: c.root.position };
    accTags[pid] = { key: '', s: null, x };
  });
  function setAcc(pid, text) {
    const t = accTags[pid];
    if (!t || t.key === text) return;
    t.key = text;
    if (t.s) { W.remove(t.s); t.s.material.map.dispose(); t.s.material.dispose(); t.s = null; }
    if (!text) return;
    t.s = makeLabel(text, '#ffd23f');
    t.s.position.set(t.x, 1.4, -3.4);
    t.s.scale.set(1.8, 0.45, 1);
    W.add(t.s);
  }

  gfx.camPos.set(0, 6.2, 8.4);
  gfx.camLook.set(0, 0.2, -0.6);
  let time = 0, lastPrompt = null;

  function cut() {
    const me = sim.P[selfPid];
    if (!me || !me.active || sim.ph !== PH.CUT || me.cuts.length >= sim.round.k - 1) return;
    ctx.sendAction({ k: 'cut', ri: sim.ri, u: sim.phT });
  }

  function update(dt, inp = {}, playing) {
    time += dt;
    if (playing && inp.aPress) cut();
    const r = sim.round;
    const x = sim.knife();
    const reveal = sim.ph === PH.REVEAL;
    for (const pid of sim.pids) {
      const p = sim.P[pid];
      const c = cakes[pid];
      c.root.visible = p.active || pid === mainPid;
      c.setCuts(p.cuts);
      c.reveal(p.cuts, r.k, reveal);
      const kn = knives[pid];
      const done = p.cuts.length >= r.k - 1;
      kn.k.visible = !reveal && !(done && sim.ph === PH.CUT) && c.root.visible;
      kn.k.position.x = kn.base.x + (-L / 2 + x * L) * kn.scale;
      // El cuchillo baja un momento al cortar
      const since = time - (kn.cutAt ?? -9);
      kn.k.position.y = (since < 0.18 ? 0.25 : 1.2) * kn.scale;
      if (pid !== mainPid) setAcc(pid, reveal ? `${p.acc}%` : '');
    }
    const me = sim.P[selfPid];
    let pr = '';
    if (sim.ph === PH.READY) pr = `🍰 Córtala en ${r.k} trozos iguales (${r.k - 1} ${r.k - 1 === 1 ? 'corte' : 'cortes'})`;
    else if (sim.ph === PH.CUT && me) pr = me.cuts.length >= r.k - 1 ? '¡Listo! Esperando a los demás…' : `[A] para cortar · faltan ${r.k - 1 - me.cuts.length}`;
    else if (reveal && me) pr = `Precisión: ${me.acc}%`;
    if (pr !== lastPrompt) { lastPrompt = pr; ctx.ui.prompt(pr); }
    for (const f of sim.fx) {
      if (f.k === 'cut') {
        const kn = knives[f.pid];
        if (kn) kn.cutAt = time;
        if (f.pid === selfPid) { ctx.sfx('clack'); ctx.rumble(60, 0.4); }
      }
      if (f.k === 'phase' && sim.ph === PH.CUT) ctx.sfx('go');
      if (f.k === 'phase' && sim.ph === PH.REVEAL && me) {
        if (me.acc >= 97) { ctx.ui.big('¡PERFECTO!', '#ffd23f'); ctx.sfx('fanfare'); gfx.confetti(50); }
        else ctx.sfx(me.acc >= 85 ? 'good' : 'points');
      }
    }
    sim.fx.length = 0;
  }

  return { update, onTap: () => cut(), dispose() { ctx.ui.prompt(''); } };
}

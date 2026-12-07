// Vista de Cuenta ovejas: prado con un camino; los animales cruzan y los jugadores miran desde la valla.
import { THREE, mat, makeAvatars, animateAnimal, makeAnimal, makeLabel } from '../render.js';
import { PH, SPECIES, animalX, OV_X } from './ovejas.js';

function makeSheep(black) {
  const g = new THREE.Group();
  const wool = mat(black ? '#3b3b4a' : '#ffffff');
  for (const [x, y, z, r] of [[0, 0.75, 0, 0.5], [0.35, 0.8, 0.1, 0.38], [-0.35, 0.8, -0.05, 0.38], [0.05, 1.05, 0, 0.36], [-0.1, 0.75, 0.3, 0.32], [0.1, 0.75, -0.3, 0.32]]) {
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), wool);
    b.position.set(x, y, z);
    b.castShadow = true;
    g.add(b);
  }
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), mat('#24203f'));
  head.position.set(0.68, 0.95, 0);
  head.scale.set(1.2, 1, 0.9);
  g.add(head);
  for (const [x, z] of [[0.3, 0.2], [0.3, -0.2], [-0.3, 0.2], [-0.3, -0.2]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.45, 6), mat('#24203f'));
    leg.position.set(x, 0.22, z);
    g.add(leg);
  }
  return g;
}

function makeChick() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 10), mat('#ffd23f'));
  body.position.y = 0.42;
  body.castShadow = true;
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.2, 6), mat('#ff9a1f'));
  beak.rotation.z = -Math.PI / 2;
  beak.position.set(0.4, 0.5, 0);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 6), mat('#24203f'));
  eye.position.set(0.3, 0.6, 0.14);
  const eye2 = eye.clone();
  eye2.position.z = -0.14;
  g.add(body, beak, eye, eye2);
  return g;
}

function makeCritter(sp) {
  if (sp === 0) return makeSheep(false);
  if (sp === 3) return makeSheep(true);
  if (sp === 2) return makeChick();
  const g = new THREE.Group();
  const pig = makeAnimal('cerdo', '#ffb3c6');
  pig.rotation.y = Math.PI / 2;
  pig.scale.setScalar(0.75);
  g.add(pig);
  return g;
}

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const grass = new THREE.Mesh(new THREE.CircleGeometry(70, 32), mat('#7ccf6a'));
  grass.rotation.x = -Math.PI / 2;
  grass.receiveShadow = true;
  W.add(grass);
  const path = new THREE.Mesh(new THREE.BoxGeometry(OV_X * 2 + 8, 0.06, 8), mat('#a8d672'));
  path.position.set(0, 0.03, 0);
  path.receiveShadow = true;
  W.add(path);
  // Arbustos a los lados (por donde entran y salen) y valla delante
  for (const sx of [-1, 1]) {
    for (let k = 0; k < 5; k++) {
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(1.4 + (k % 2) * 0.4, 0), mat('#3f9b47'));
      b.position.set(sx * (OV_X - 1.2 + (k % 2)), 1, -4 + k * 2);
      b.castShadow = true;
      W.add(b);
    }
  }
  for (let x = -OV_X + 2; x <= OV_X - 2; x += 2) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.25, 1, 0.25), mat('#f4e4c1'));
    post.position.set(x, 0.5, 5);
    W.add(post);
  }
  const rail = new THREE.Mesh(new THREE.BoxGeometry(OV_X * 2 - 4, 0.2, 0.2), mat('#ffffff'));
  rail.position.set(0, 0.8, 5);
  W.add(rail);
  // Cartel con lo que hay que contar
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 512; signCanvas.height = 128;
  const sc = signCanvas.getContext('2d');
  const signTex = new THREE.CanvasTexture(signCanvas);
  signTex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.5), new THREE.MeshBasicMaterial({ map: signTex }));
  sign.position.set(-6.5, 3, -6.5);
  sign.rotation.y = 0.25;
  const signPost = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.4, 0.3), mat('#8d5524'));
  signPost.position.set(-6.5, 1.1, -6.6);
  W.add(signPost);
  W.add(sign);
  let signKey = '';
  function paintSign(text, color = '#24203f') {
    if (signKey === text) return;
    signKey = text;
    sc.fillStyle = '#fff6e0'; sc.fillRect(0, 0, 512, 128);
    sc.fillStyle = color; sc.textAlign = 'center'; sc.textBaseline = 'middle';
    sc.font = `${text.length > 22 ? 40 : 52}px Lilita One, sans-serif`;
    sc.fillText(text, 256, 68);
    signTex.needsUpdate = true;
  }

  // Jugadores detrás de la valla, de espaldas a la cámara
  const avatars = makeAvatars(players, sim.pids);
  const n = sim.pids.length;
  const spacing = Math.min(2, 14 / Math.max(1, n));
  const tags = {};
  sim.pids.forEach((pid, i) => {
    const a = avatars[pid];
    a.position.set((i - (n - 1) / 2) * spacing, 0, 6.3);
    a.rotation.y = Math.PI;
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
    t.s.scale.set(2.2, 0.55, 1);
    avatars[pid].add(t.s);
  }

  gfx.camPos.set(0, 7.2, 13.5);
  gfx.camLook.set(0, 0.6, -0.5);
  let critters = [], builtFor = -1, time = 0, lastPh = -1, guess = 0, lastBaa = 0;

  function build() {
    for (const c of critters) { W.remove(c.g); c.g.traverse((o) => o.isMesh && o.geometry.dispose()); }
    critters = sim.round.animals.map((a) => {
      const g = makeCritter(a.sp);
      g.visible = false;
      if (a.dir < 0) g.rotation.y = Math.PI;
      W.add(g);
      return { a, g, in: false };
    });
    builtFor = sim.ri;
  }

  // ---- Selector de número (DOM) ----
  const box = document.createElement('div');
  box.className = 'selector-num';
  box.innerHTML = '<button class="btn sn-menos" aria-label="Menos">−</button><div class="sn-valor">0</div><button class="btn sn-mas" aria-label="Más">+</button><button class="btn verde sn-ok">¡Listo!</button>';
  box.hidden = true;
  ctx.ui.layer.appendChild(box);
  const valEl = box.querySelector('.sn-valor');
  const setGuess = (v) => { guess = Math.max(0, Math.min(40, v)); valEl.textContent = guess; ctx.sfx('click'); };
  const stop = (e) => e.stopPropagation();
  box.addEventListener('pointerdown', stop);
  box.querySelector('.sn-menos').addEventListener('click', (e) => { stop(e); setGuess(guess - 1); });
  box.querySelector('.sn-mas').addEventListener('click', (e) => { stop(e); setGuess(guess + 1); });
  box.querySelector('.sn-ok').addEventListener('click', (e) => { stop(e); answer(); });

  function canAnswer() {
    const me = sim.P[selfPid];
    return me && me.active && sim.ph === PH.ANSWER && me.ans < 0;
  }
  function answer() {
    if (!canAnswer()) return;
    ctx.sendAction({ k: 'ans', ri: sim.ri, n: guess });
    ctx.sfx('pick');
  }

  function update(dt, inp = {}, playing) {
    time += dt;
    if (builtFor !== sim.ri) build();
    const sp = SPECIES[sim.round.target];
    if (sim.ph !== lastPh) {
      lastPh = sim.ph;
      if (sim.ph === PH.WATCH) { ctx.ui.prompt(`¡Cuenta ${sp.f ? 'las' : 'los'} ${sp.name.toUpperCase()}!`); guess = 0; valEl.textContent = '0'; }
      else if (sim.ph === PH.ANSWER) { ctx.ui.prompt(canAnswer() ? `¿${sp.f ? 'Cuántas' : 'Cuántos'} ${sp.name} han pasado?` : ''); ctx.sfx('go'); }
      else {
        const r = sim.round;
        ctx.ui.prompt(`Eran ${r.answer} ${sp.name}`);
        ctx.ui.big(`¡${r.answer}!`, '#ffd23f');
        const me = sim.P[selfPid];
        if (me) ctx.sfx(me.last >= 2 ? 'good' : me.last === 1 ? 'pick' : 'bad');
        if (me && me.last === 3) gfx.confetti(60);
      }
    }
    paintSign(sim.ph === PH.REVEAL ? `Eran ${sim.round.answer} ${sp.name}` : `Cuenta: ${sp.name.toUpperCase()}`, sim.round.target === 3 ? '#3b3b4a' : '#9b5de5');
    // Animales
    const t = sim.ph === PH.WATCH ? sim.phT : 999;
    for (const c of critters) {
      const x = animalX(c.a, t);
      c.g.visible = x !== null;
      if (x === null) continue;
      if (!c.in) { c.in = true; if ((c.a.sp === 0 || c.a.sp === 3) && time - lastBaa > 0.5) { lastBaa = time; ctx.sfx('baa'); } }
      c.g.position.set(x, Math.abs(Math.sin(time * c.a.v * 1.8 + c.a.z)) * 0.25, c.a.z);
    }
    // Selector
    const showBox = canAnswer();
    box.hidden = !showBox;
    if (showBox && playing) {
      if (inp.right || inp.up) setGuess(guess + 1);
      else if (inp.left || inp.down) setGuess(guess - 1);
      if (inp.aPress) answer();
    }
    for (const pid of sim.pids) {
      const p = sim.P[pid];
      avatars[pid].visible = p.active;
      animateAnimal(avatars[pid], time, { happy: sim.ph === PH.REVEAL && p.last >= 2, sad: sim.ph === PH.REVEAL && p.last === 0 });
      if (sim.ph === PH.REVEAL) setTag(pid, p.ans >= 0 && p.ans < 99 ? `${p.ans} → +${p.last}` : '—', p.last === 3 ? '#3ec300' : p.last ? '#ffd23f' : '#ff5a5f');
      else if (sim.ph === PH.ANSWER) setTag(pid, p.ans >= 0 ? (pid === selfPid ? `✔ ${p.ans}` : '✔') : '…', p.ans >= 0 ? '#3ec300' : '#ffffff');
      else setTag(pid, '');
    }
    for (const f of sim.fx) if (f.k === 'ans' && f.pid === selfPid) ctx.ui.prompt(`Respuesta: ${guess}. ¡Espera a los demás!`);
    sim.fx.length = 0;
  }

  return {
    update,
    dispose() {
      box.remove();
      signTex.dispose();
      ctx.ui.prompt('');
    },
  };
}

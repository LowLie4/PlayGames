// Vista de Petanca loca: pista de arena con tablas; flecha de puntería y barra de fuerza propias.
import { THREE, mat, makeAvatars, animateAnimal, makeLabel } from '../render.js';
import { PH, PT_LINE, PT_HALF_X, PT_BACK, BALL_R, JACK_R, ROCK_R, MAX_ANG, powerAt, throwX } from './petanca.js';

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const n = sim.pids.length;
  const grass = new THREE.Mesh(new THREE.CircleGeometry(60, 32), mat('#7ccf6a'));
  grass.rotation.x = -Math.PI / 2;
  W.add(grass);
  const len = PT_LINE + 1.5 - PT_BACK;
  const sand = new THREE.Mesh(new THREE.BoxGeometry(PT_HALF_X * 2, 0.1, len), mat('#f2d0a4'));
  sand.position.set(0, 0.05, PT_BACK + len / 2);
  sand.receiveShadow = true;
  W.add(sand);
  const boardMat = mat('#8d5524');
  for (const s of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.5, len + 0.6), boardMat);
    b.position.set(s * (PT_HALF_X + 0.15), 0.25, PT_BACK + len / 2);
    W.add(b);
  }
  const back = new THREE.Mesh(new THREE.BoxGeometry(PT_HALF_X * 2 + 0.6, 0.5, 0.3), boardMat);
  back.position.set(0, 0.25, PT_BACK - 0.15);
  W.add(back);
  const line = new THREE.Mesh(new THREE.BoxGeometry(PT_HALF_X * 2, 0.12, 0.12), mat('#ffffff'));
  line.position.set(0, 0.11, PT_LINE - 0.5);
  W.add(line);
  const jackM = new THREE.Mesh(new THREE.SphereGeometry(JACK_R, 14, 10), mat('#ffd23f', { emissive: '#ffb400', emissiveIntensity: 0.5 }));
  jackM.castShadow = true;
  W.add(jackM);
  const jackRing = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.55, 24), mat('#ff5a5f', { side: THREE.DoubleSide }));
  jackRing.rotation.x = -Math.PI / 2;
  W.add(jackRing);
  let rocks = [], builtFor = -1;
  const ballM = {};
  const avatars = makeAvatars(players, sim.pids);
  const tags = {};
  sim.pids.forEach((pid, i) => {
    const a = avatars[pid];
    a.position.set(throwX(i, n), 0.1, PT_LINE + 1);
    a.rotation.y = Math.PI;
    W.add(a);
    const color = players[pid]?.color ?? '#ffffff';
    const b = new THREE.Group();
    const s = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 16, 12), mat('#c9d1db', { metalness: 0.25, roughness: 0.35 }));
    const band = new THREE.Mesh(new THREE.TorusGeometry(BALL_R * 0.98, 0.06, 6, 20), mat(color));
    band.rotation.x = Math.PI / 2;
    b.add(s, band);
    b.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    b.visible = false;
    W.add(b);
    ballM[pid] = b;
    tags[pid] = { key: '', s: null };
  });
  // Flecha de puntería
  const arrow = new THREE.Group();
  const myColor = players[selfPid]?.color ?? '#ffffff';
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 1), mat(myColor, { emissive: myColor, emissiveIntensity: 0.4 }));
  shaft.position.z = -0.5;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.7, 8), mat(myColor, { emissive: myColor, emissiveIntensity: 0.4 }));
  tip.rotation.x = -Math.PI / 2;
  tip.position.z = -1;
  arrow.add(shaft, tip);
  arrow.visible = false;
  W.add(arrow);
  // Barra de fuerza (DOM)
  const bar = document.createElement('div');
  bar.className = 'barra-tension barra-fuerza';
  bar.innerHTML = '<div class="bt-marca"></div>';
  bar.hidden = true;
  ctx.ui.layer.appendChild(bar);
  const markEl = bar.querySelector('.bt-marca');

  gfx.camPos.set(0, 16, 19);
  gfx.camLook.set(0, 0, 2.2);
  let time = 0, ang = 0, lastPh = -1, lastRi = -1;

  function setTag(pid, text, color = '#ffffff') {
    const t = tags[pid];
    if (t.key === text + color) return;
    t.key = text + color;
    if (t.s) { avatars[pid].remove(t.s); t.s.material.map.dispose(); t.s.material.dispose(); t.s = null; }
    if (!text) return;
    t.s = makeLabel(text, color);
    t.s.position.y = 2.9;
    t.s.scale.set(1.8, 0.45, 1);
    avatars[pid].add(t.s);
  }

  function build() {
    for (const r of rocks) { W.remove(r); r.geometry.dispose(); }
    rocks = sim.round.rocks.map(([x, z]) => {
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(ROCK_R, 0), mat('#8d99ae'));
      m.position.set(x, ROCK_R * 0.6, z);
      m.castShadow = true;
      W.add(m);
      return m;
    });
    builtFor = sim.ri;
    ang = 0;
  }

  function throwNow() {
    const me = sim.P[selfPid];
    if (!me || me.thrown || sim.ph !== PH.AIM) return;
    ctx.sendAction({ k: 'throw', ri: sim.ri, ang: Math.round(ang * 1000) / 1000, pow: Math.round(powerAt(sim.ri, sim.phT) * 1000) / 1000 });
  }

  function update(dt, inp = {}, playing) {
    time += dt;
    if (builtFor !== sim.ri) build();
    const me = sim.P[selfPid];
    const aiming = playing && me && me.active && !me.thrown && sim.ph === PH.AIM;
    if (aiming) {
      ang = Math.max(-MAX_ANG, Math.min(MAX_ANG, ang + (inp.mx || 0) * 0.8 * dt));
      if (inp.aPress) throwNow();
    }
    arrow.visible = !!aiming;
    bar.hidden = !aiming;
    if (aiming) {
      const pw = powerAt(sim.ri, sim.phT);
      const x0 = throwX(me.idx, n);
      arrow.position.set(x0, 0.25, PT_LINE - 0.6);
      arrow.rotation.y = -ang;
      arrow.scale.set(1, 1, 2 + pw * 6);
      tip.scale.set(1, 1 / (2 + pw * 6), 1);
      markEl.style.left = pw * 100 + '%';
    }
    // Boliche y bolas
    const j = sim.jack;
    jackM.position.set(j.x, JACK_R + 0.1, j.z);
    jackRing.position.set(j.x, 0.12, j.z);
    jackRing.scale.setScalar(1 + Math.sin(time * 4) * 0.1);
    for (const pid of sim.pids) {
      const p = sim.P[pid], b = ballM[pid];
      b.visible = !!p.ball && sim.ph !== PH.AIM;
      if (b.visible) {
        b.position.set(p.ball.x, BALL_R + 0.1, p.ball.z);
        b.rotation.x -= p.ball.vz * dt / BALL_R;
        b.rotation.z += p.ball.vx * dt / BALL_R;
      }
      avatars[pid].visible = p.active;
      animateAnimal(avatars[pid], time, { happy: sim.ph === PH.SCORE && p.last >= 3, sad: sim.ph === PH.SCORE && p.last === 0 });
      if (sim.ph === PH.SCORE) setTag(pid, p.last ? `+${p.last}` : '—', p.last >= 5 ? '#3ec300' : p.last ? '#ffd23f' : '#ff5a5f');
      else if (sim.ph === PH.AIM) setTag(pid, p.thrown ? '✔' : '…', p.thrown ? '#3ec300' : '#ffffff');
      else setTag(pid, '');
    }
    if (sim.ph !== lastPh || sim.ri !== lastRi) {
      lastPh = sim.ph; lastRi = sim.ri;
      if (sim.ph === PH.AIM) ctx.ui.prompt(me ? '¡Apunta y pulsa con la fuerza justa!' : '');
      else if (sim.ph === PH.ROLL) { ctx.ui.prompt(''); ctx.sfx('whoosh'); }
      else {
        const best = sim.pids.filter((pid) => sim.P[pid].last === 5)[0];
        ctx.ui.prompt(best !== undefined ? `¡La más cerca: ${players[best]?.name ?? '?'}!` : '');
        if (me && me.last === 5) { ctx.sfx('fanfare'); gfx.confetti(50); } else if (me) ctx.sfx(me.last ? 'good' : 'bad');
      }
    }
    for (const f of sim.fx) {
      if (f.k === 'thrown' && f.pid === selfPid) { ctx.sfx('pick'); ctx.ui.prompt('¡Lanzada! Espera a los demás…'); }
      if (f.k === 'clack') { ctx.sfx('clack'); gfx.burst(new THREE.Vector3(f.x, 0.5, f.z), '#ffffff', 4, 2, 0.3); }
      if (f.k === 'rock') ctx.sfx('bump');
    }
    sim.fx.length = 0;
  }

  return { update, onTap: () => throwNow(), dispose() { bar.remove(); ctx.ui.prompt(''); } };
}

// Vista de Ritmo: una pasarela por la que bajan las notas hasta un gran tambor.
import { THREE, mat, makeAvatars, animateAnimal, makeLabel } from '../render.js';
import { RI_TRAVEL, RI_GOOD, RI_START, judge } from './ritmo.js';

const DRUM_Z = 3.2;
const LEN = 18; // distancia que recorre una nota
const NOTE_COLORS = ['#ff5a5f', '#ffb400', '#3ec300', '#00a6ed'];

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const song = sim.song;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 32), mat('#2b2350'));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.05;
  W.add(floor);
  const lane = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1, LEN + 2), mat('#4b3f8a'));
  lane.position.set(0, 0.45, DRUM_Z - LEN / 2 - 1);
  lane.receiveShadow = true;
  W.add(lane);
  // Marcas de compás sobre la pasarela
  const marks = [];
  for (let i = 0; i < 10; i++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 0.08), mat('#6d5fc0'));
    W.add(m);
    marks.push(m);
  }
  const drum = new THREE.Group();
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 1, 28), mat('#ff5a5f'));
  shell.position.y = 0.5;
  const skin = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.06, 28), new THREE.MeshStandardMaterial({ color: '#fff6e0', emissive: '#ffd23f', emissiveIntensity: 0 }));
  skin.position.y = 1.03;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.1, 6, 28), mat('#ffd23f', { metalness: 0.5 }));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 1.04;
  drum.add(shell, skin, rim);
  drum.position.set(0, 0, DRUM_Z);
  W.add(drum);
  const noteGeo = new THREE.CylinderGeometry(0.75, 0.75, 0.3, 20);
  const pool = new Map();

  // Bailarines a los lados
  const avatars = makeAvatars(players, sim.pids);
  const n = sim.pids.length;
  sim.pids.forEach((pid, i) => {
    const side = i % 2 ? 1 : -1, k = Math.floor(i / 2);
    const a = avatars[pid];
    a.position.set(side * (3 + k * 0.4), 0, DRUM_Z - 1 - k * 2.2);
    a.rotation.y = -side * 0.6;
    W.add(a);
  });
  const floats = [];
  gfx.camPos.set(0, 7.8, 10.5);
  gfx.camLook.set(0, 0.8, -3.5);
  let time = 0, lastBeat = -99, lastHalf = -99, hitGlow = 0, lastPrompt = null;

  function popText(text, color, pos, scale = 1) {
    const s = makeLabel(text, color);
    s.position.copy(pos);
    s.scale.set(3 * scale, 0.75 * scale, 1);
    W.add(s);
    floats.push({ s, life: 0.8 });
  }

  function tap() {
    const me = sim.P[selfPid];
    if (!me || !me.active) return;
    const t = sim.t;
    let best = -1, bd = 1e9;
    for (let i = 0; i < song.notes.length; i++) {
      const d = song.notes[i] - t;
      if (d > 0.5) break;
      if (me.hit.has(i) || d < -0.5) continue;
      if (Math.abs(d) < Math.abs(bd)) { bd = d; best = i; }
    }
    hitGlow = 0.6;
    ctx.sfx('beat');
    if (best >= 0 && Math.abs(bd) <= RI_GOOD) ctx.sendAction({ k: 'hit', i: best, err: Math.round(-bd * 1000) });
    else if (best < 0 || Math.abs(bd) > 0.3) ctx.sendAction({ k: 'air' });
  }

  function update(dt, inp = {}, playing) {
    time += dt;
    const t = sim.t;
    if (playing && inp.aPress) tap();
    // Metrónomo y cuenta atrás de entrada
    const beatN = Math.floor((t - RI_START) / song.beat);
    if (beatN !== lastBeat) {
      lastBeat = beatN;
      if (beatN >= -4 && beatN < 0) ctx.sfx('tick');
      else if (beatN >= 0 && t < song.end - 0.8) ctx.sfx('hihat');
    }
    const halfN = Math.floor((t - RI_START) / (song.beat / 2));
    if (halfN !== lastHalf) { lastHalf = halfN; }
    const beatPhase = ((t - RI_START) / song.beat) % 1;
    // Marcas que bajan al compás
    marks.forEach((m, i) => {
      const bt = RI_START + (Math.floor((t - RI_START) / song.beat) + i) * song.beat;
      const z = DRUM_Z - ((bt - t) / RI_TRAVEL) * LEN;
      m.visible = z > DRUM_Z - LEN && z < DRUM_Z;
      m.position.set(0, 0.97, z);
    });
    // Notas
    const me = sim.P[selfPid];
    const seen = new Set();
    for (let i = 0; i < song.notes.length; i++) {
      const nt = song.notes[i];
      if (nt - t > RI_TRAVEL) break;
      if (t - nt > 0.25 || me?.hit.has(i)) continue;
      seen.add(i);
      let m = pool.get(i);
      if (!m) {
        const half = Math.round((nt - RI_START) / (song.beat / 2));
        m = new THREE.Mesh(noteGeo, mat(NOTE_COLORS[half % 2 ? 1 : (half / 2) % 4 === 0 ? 0 : 2], { emissive: '#ffffff', emissiveIntensity: 0.15 }));
        m.castShadow = true;
        W.add(m);
        pool.set(i, m);
      }
      const z = DRUM_Z - ((nt - t) / RI_TRAVEL) * LEN;
      m.position.set(0, 1.18 + (t > nt ? (t - nt) * 2 : 0), z);
      const s = t > nt ? Math.max(0.1, 1 - (t - nt) * 3) : 1;
      m.scale.set(s, 1, s);
    }
    for (const [i, m] of pool) if (!seen.has(i)) { W.remove(m); pool.delete(i); }
    hitGlow = Math.max(0, hitGlow - dt * 3);
    skin.material.emissiveIntensity = hitGlow;
    drum.scale.setScalar(1 + hitGlow * 0.12);
    for (const pid of sim.pids) {
      const p = sim.P[pid], a = avatars[pid];
      a.visible = p.active;
      a.position.y = t > RI_START ? Math.abs(Math.sin(beatPhase * Math.PI)) * 0.35 : 0;
      animateAnimal(a, time, { happy: p.combo >= 5 });
    }
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.life -= dt;
      f.s.position.y += dt * 1.5;
      f.s.material.opacity = Math.min(1, f.life * 3);
      if (f.life <= 0) { W.remove(f.s); f.s.material.map.dispose(); f.s.material.dispose(); floats.splice(i, 1); }
    }
    for (const f of sim.fx) {
      if (f.k === 'hit') {
        if (f.pid === selfPid) {
          ctx.sfx('note' + ((f.i ?? 0) % 4));
          gfx.burst(new THREE.Vector3(0, 1.3, DRUM_Z), f.pts === 3 ? '#ffd23f' : '#00a6ed', f.pts === 3 ? 12 : 6, 4, 0.5);
          popText(f.pts === 3 ? '¡PERFECTO!' : '¡BIEN!', f.pts === 3 ? '#ffd23f' : '#8ecae6', new THREE.Vector3(0, 2.6, DRUM_Z));
          if (f.combo > 0 && f.combo % 10 === 0) { ctx.ui.big(`¡COMBO ×${f.combo}!`, '#f15bb5'); gfx.shake(0.15); }
        } else if (avatars[f.pid]) {
          const a = avatars[f.pid];
          gfx.burst(a.position.clone().setY(2), players[f.pid]?.color ?? '#fff', 3, 2, 0.4);
        }
      }
      if (f.k === 'miss' && f.pid === selfPid) popText('fallo', '#ff8fab', new THREE.Vector3(0, 2.2, DRUM_Z), 0.7);
      if (f.k === 'air' && f.pid === selfPid) { popText('−1', '#ff5a5f', new THREE.Vector3(0, 2.2, DRUM_Z), 0.8); ctx.sfx('bad'); }
    }
    sim.fx.length = 0;
    const pr = t < RI_START ? '¡Prepárate! Pulsa al llegar al tambor' : '';
    if (pr !== lastPrompt) { lastPrompt = pr; ctx.ui.prompt(pr); }
  }

  return { update, onTap: () => tap(), dispose() { ctx.ui.prompt(''); } };
}

// (exportado para pruebas manuales)
export { judge };

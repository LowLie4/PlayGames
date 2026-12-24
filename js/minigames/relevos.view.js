// Vista de Relevos: pista de atletismo recta con dos calles, vallas, zonas de relevo amarillas y el
// testigo en la mano de quien corre. La cámara sigue al corredor de tu equipo desde un lado.
import { THREE, mat, makeAvatars, animateAnimal, makeLabel } from '../render.js';
import { finishLine } from './carrera.view.js';
import { PH, Q, RL_LEN, ZONE, JUMP_T } from './relevos.js';

const TEAM_COL = ['#ff8c42', '#9b5de5'];
const TEAM_NAME = ['naranja', 'morado'];
const LANE_Z = [-1.4, 1.4]; // calle de cada equipo
const X0 = -RL_LEN / 2; // la salida en el mundo

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const wx = (x) => X0 + x;

  // Césped, pista y líneas
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(RL_LEN + 120, 70), mat('#7ccf6a'));
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = -0.02;
  grass.receiveShadow = true;
  W.add(grass);
  const track = new THREE.Mesh(new THREE.PlaneGeometry(RL_LEN + 24, 6.4), mat('#c8553d'));
  track.rotation.x = -Math.PI / 2;
  track.receiveShadow = true;
  W.add(track);
  for (const z of [-2.8, 0, 2.8]) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(RL_LEN + 24, 0.08), mat('#ffffff'));
    line.rotation.x = -Math.PI / 2;
    line.position.set(0, 0.01, z);
    W.add(line);
  }
  // Salida
  const start = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 5.6), mat('#ffffff'));
  start.rotation.x = -Math.PI / 2;
  start.position.set(wx(0), 0.015, 0);
  W.add(start);
  // Meta
  const fin = finishLine(2.8, 0);
  fin.rotation.y = Math.PI / 2;
  fin.position.x = wx(RL_LEN);
  W.add(fin);
  // Zonas de relevo: franja amarilla antes de cada línea, con la línea blanca
  const zoneMat = new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0.45 });
  for (let k = 1; k < sim.legs; k++) {
    const h = k * sim.leg;
    const zone = new THREE.Mesh(new THREE.PlaneGeometry(ZONE, 5.6), zoneMat);
    zone.rotation.x = -Math.PI / 2;
    zone.position.set(wx(h - ZONE / 2), 0.012, 0);
    W.add(zone);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 5.6), mat('#ffffff'));
    line.rotation.x = -Math.PI / 2;
    line.position.set(wx(h), 0.016, 0);
    W.add(line);
    const tag = makeLabel(`Relevo ${k}`, '#ffd23f');
    tag.position.set(wx(h - ZONE / 2), 0.6, -3.6);
    W.add(tag);
  }
  // Gradas sencillas a un lado
  for (let x = -RL_LEN / 2 - 10; x < RL_LEN / 2 + 10; x += 8) {
    for (let r = 0; r < 3; r++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.5, 1), mat(r % 2 ? '#457b9d' : '#5a8fb8'));
      step.position.set(x, 0.25 + r * 0.5, -6.5 - r * 1);
      W.add(step);
    }
  }

  // Vallas: una por calle, se caen si alguien las tira
  function hurdleMesh() {
    const g = new THREE.Group();
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 2.2), mat('#ffffff'));
    bar.position.y = 0.85;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.19, 0.5), mat('#24203f'));
    stripe.position.y = 0.85;
    g.add(bar, stripe);
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.85, 0.08), mat('#9aa5b1'));
      leg.position.set(0, 0.42, s * 1.05);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.06, 0.1), mat('#9aa5b1'));
      foot.position.set(0.25, 0.03, s * 1.05);
      g.add(leg, foot);
    }
    return g;
  }
  const hurdles = [0, 1].map((t) => sim.hurdles.map((h) => {
    const m = hurdleMesh();
    m.position.set(wx(h), 0, LANE_Z[t]);
    W.add(m);
    return { m, fall: 0 };
  }));

  // Avatares y testigo
  const avatars = makeAvatars(players, sim.pids);
  const vis = {};
  for (const pid of sim.pids) {
    const a = avatars[pid];
    W.add(a);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.55, 24), new THREE.MeshBasicMaterial({ color: TEAM_COL[sim.team[pid]], side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    a.add(ring);
    vis[pid] = { x: wx(0), z: LANE_Z[sim.team[pid]], hop: 0 };
  }
  const batons = [0, 1].map(() => {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.65, 10), mat('#ffd23f', { metalness: 0.4, roughness: 0.3 }));
    b.rotation.z = Math.PI / 2.6;
    W.add(b);
    return b;
  });
  const teamX = [0, 0];

  const me = sim.P[selfPid];
  const myTeam = me ? me.team : 0;
  if (me) {
    const legs = sim.order[me.team].map((p, k) => (p === selfPid ? k + 1 : 0)).filter(Boolean);
    ctx.ui.prompt(`Equipo ${TEAM_NAME[me.team]} · corres el tramo ${legs.join(' y ')} · alterna ← → para correr`);
  }
  let time = 0, hint = 5;
  gfx.camPos.set(wx(-6), 6, 11);
  gfx.camLook.set(wx(4), 0.6, 0);
  const floats = [];
  function floatText(pos, text, color) {
    const l = makeLabel(text, color);
    l.scale.set(2.4, 0.6, 1);
    l.position.set(pos.x, 3, pos.z);
    W.add(l);
    floats.push({ l, life: 1 });
  }

  /** ¿Dónde está cada jugador? El corredor, en el testigo; el siguiente, en su línea; el resto, esperando su tramo o en la grada. */
  function target(pid) {
    const t = sim.team[pid], tm = sim.T[t];
    const order = sim.order[t];
    if (tm.doneT < 0 && order[tm.li] === pid) return { x: wx(tm.x), z: LANE_Z[t], run: true };
    const next = order.findIndex((p, k) => p === pid && k > tm.li);
    if (next >= 0 && tm.doneT < 0) {
      const isRecv = next === tm.li + 1;
      return { x: wx(next * sim.leg + (isRecv ? 0.8 : 0)), z: LANE_Z[t] + (isRecv ? 0 : t ? 1.1 : -1.1), wait: true };
    }
    // Ya ha corrido: a la zona de meta, fuera de la pista
    const k = order.indexOf(pid);
    return { x: wx(RL_LEN + 3 + (k % 3) * 0.9), z: (t ? 1 : -1) * (3.6 + Math.floor(k / 3) * 0.9), done: true };
  }

  function update(dt) {
    time += dt;
    if (hint > 0 && (hint -= dt) <= 0) ctx.ui.prompt('');
    for (const t of [0, 1]) {
      const tm = sim.T[t];
      teamX[t] += (tm.x - teamX[t]) * Math.min(1, dt * 14);
      if (Math.abs(tm.x - teamX[t]) > 6) teamX[t] = tm.x;
      batons[t].visible = tm.active && tm.doneT < 0;
      sim.hurdles.forEach((_, i) => {
        const h = hurdles[t][i];
        if (tm.knocked & (1 << i)) h.fall = Math.min(1, h.fall + dt * 5);
        h.m.rotation.z = -h.fall * Math.PI / 2;
      });
    }
    for (const pid of sim.pids) {
      const p = sim.P[pid], a = avatars[pid], v = vis[pid];
      const t = sim.team[pid], tm = sim.T[t];
      a.visible = p.connected;
      const tg = target(pid);
      if (tg.run) { v.x = wx(teamX[t]); v.z = tg.z; } else {
        v.x += (tg.x - v.x) * Math.min(1, dt * 3);
        v.z += (tg.z - v.z) * Math.min(1, dt * 3);
      }
      v.hop = Math.max(0, v.hop - dt * 3);
      const air = tg.run && tm.jumpT > 0;
      const y = air ? Math.sin((1 - tm.jumpT / JUMP_T) * Math.PI) * 1.25 : v.hop * 0.5;
      a.position.set(v.x, y, v.z);
      const stun = tg.run && tm.stunT > 0;
      const moving = tg.run ? tm.v : Math.hypot(tg.x - v.x, tg.z - v.z) > 0.3 ? 4 : 0;
      a.rotation.set(0, tg.done ? (t ? Math.PI : 0) : Math.PI / 2, stun ? Math.sin(time * 25) * 0.35 : 0);
      if (tg.wait && p.falseT > 0) a.rotation.z = Math.sin(time * 25) * 0.3;
      animateAnimal(a, time, { speed: moving, air, happy: tg.done && sim.ph === PH.END && sim.winner === t, sad: stun || p.falseT > 0 });
      if (tg.run) {
        batons[t].position.set(v.x + 0.35, y + 0.75, v.z + (t ? -0.35 : 0.35));
        batons[t].rotation.x = Math.sin(time * Math.max(2, tm.v * 1.6)) * 0.6;
      }
    }

    for (const f of sim.fx) {
      if (f.k === 'go') { ctx.sfx('go'); ctx.ui.big('¡YA!', '#3ec300'); }
      if (f.k === 'jump' && f.pid === selfPid) ctx.sfx('jump');
      if (f.k === 'crash') {
        const a = avatars[f.pid];
        if (a) gfx.burst(a.position.clone().setY(0.6), '#ffffff', 10, 3, 0.5);
        if (f.team === myTeam) ctx.sfx('bonk');
        if (f.pid === selfPid) { ctx.rumble(150, 0.7); gfx.shake(0.25); floatText(a.position, '¡Valla!', '#ff5a5f'); }
      }
      if (f.k === 'false') {
        const a = avatars[f.pid];
        if (f.pid === selfPid) { ctx.sfx('bad'); ctx.rumble(120, 0.6); }
        if (a) floatText(a.position, '¡Te adelantaste!', '#ff5a5f');
      }
      if (f.k === 'pass') {
        const a = avatars[f.to];
        if (f.to != null && vis[f.to]) vis[f.to].hop = 1;
        if (a && f.q !== Q.NONE) {
          const txt = f.q === Q.PERFECT ? '¡Relevo perfecto!' : f.q === Q.GOOD ? '¡Relevo!' : '¡Tarde!';
          floatText(a.position, txt, f.q === Q.LATE ? '#ff9f1c' : '#3ec300');
        }
        if (f.team === myTeam) ctx.sfx(f.q === Q.PERFECT ? 'coin' : f.q === Q.LATE ? 'bad' : 'whoosh');
        if (f.to === selfPid) { ctx.rumble(40, 0.4); ctx.ui.big('¡Corre!', '#ffd23f'); }
      }
      if (f.k === 'finish') {
        gfx.burst(new THREE.Vector3(wx(RL_LEN), 1, LANE_Z[f.team]), TEAM_COL[f.team], 30, 6, 1);
        ctx.sfx(f.team === myTeam ? 'fanfare' : 'pop');
      }
      if (f.k === 'end') {
        if (f.winner < 0) ctx.ui.big('¡Empate!', '#ffffff');
        else if (me && sim.T[1 - myTeam].active) ctx.ui.big(f.winner === myTeam ? '¡Gana tu equipo!' : '¡Gana el rival!', f.winner === myTeam ? '#3ec300' : '#ff5a5f');
        else ctx.ui.big(`¡Gana el equipo ${TEAM_NAME[f.winner]}!`, TEAM_COL[f.winner]);
      }
    }
    sim.fx.length = 0;
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.life -= dt;
      f.l.position.y += dt * 1.4;
      f.l.material.opacity = Math.min(1, f.life * 2.5);
      if (f.life <= 0) { W.remove(f.l); f.l.material.map?.dispose(); f.l.material.dispose(); floats.splice(i, 1); }
    }

    // Cámara: sigue al corredor de tu equipo (o al que va delante)
    const ct = sim.T[myTeam].active ? myTeam : 1 - myTeam;
    const cx = wx(sim.T[ct].doneT >= 0 ? RL_LEN : teamX[ct]);
    gfx.setCamera(new THREE.Vector3(cx - 5, 5.5, 10.5), new THREE.Vector3(cx + 4, 0.8, 0), Math.min(1, dt * 3));
  }

  return { update, dispose() { ctx.ui.prompt(''); } };
}

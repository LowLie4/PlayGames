// Vista de Tira y afloja: campo con charco de barro, la cuerda con su pañuelo y un tambor que late.
import { THREE, mat, makeAvatars, animateAnimal, makeLabel } from '../render.js';
import { PH, TA_WIN, BEAT0, BEAT_WIN, period } from './tiraafloja.js';

const TEAM_COL = ['#ff8c42', '#9b5de5'];
const TEAM_NAME = ['naranja', 'morado'];
const GAP = 1.15; // separación entre jugadores en la cuerda
const SCALE = 1.1; // metros de mundo por unidad de cuerda

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const grass = new THREE.Mesh(new THREE.CircleGeometry(60, 32), mat('#7ccf6a'));
  grass.rotation.x = -Math.PI / 2;
  grass.receiveShadow = true;
  W.add(grass);
  const mud = new THREE.Mesh(new THREE.CircleGeometry(1, 28), mat('#6b4226', { roughness: 0.4 }));
  mud.rotation.x = -Math.PI / 2;
  mud.scale.set(2.2, 1.4, 1);
  mud.position.y = 0.02;
  W.add(mud);
  // Marcas de victoria a cada lado
  for (const s of [-1, 1]) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 3), mat(TEAM_COL[s < 0 ? 0 : 1]));
    line.rotation.x = -Math.PI / 2;
    line.position.set(s * TA_WIN * SCALE, 0.03, 0);
    W.add(line);
  }
  const center = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 3.2), mat('#ffffff'));
  center.rotation.x = -Math.PI / 2;
  center.position.y = 0.04;
  W.add(center);

  // Cuerda y pañuelo
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 30, 8), mat('#d9b77a'));
  rope.rotation.z = Math.PI / 2;
  rope.position.y = 0.95;
  W.add(rope);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 0.5), mat('#ff3b30', { side: THREE.DoubleSide }));
  flag.position.y = 0.68;
  W.add(flag);

  // Tambor: al fondo, con un anillo que se cierra hasta el pulso
  const drum = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.9, 24), mat('#c1121f'));
  const skin = new THREE.Mesh(new THREE.CircleGeometry(0.98, 24), mat('#fff3e0'));
  skin.rotation.x = -Math.PI / 2;
  skin.position.y = 0.46;
  drum.add(body, skin);
  drum.position.set(0, 0.45, -4.2);
  W.add(drum);
  const ringMat = new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0.9 });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.05, 40), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(0, 0.93, -4.2);
  W.add(ring);

  const avatars = makeAvatars(players, sim.pids);
  const tags = {};
  const slot = {};
  for (const t of [0, 1]) sim.pids.filter((p) => sim.team[p] === t).forEach((pid, i) => { slot[pid] = i; });
  for (const pid of sim.pids) {
    const a = avatars[pid];
    W.add(a);
    // Aro del color del equipo a los pies
    const ringT = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.55, 24), new THREE.MeshBasicMaterial({ color: TEAM_COL[sim.team[pid]], side: THREE.DoubleSide }));
    ringT.rotation.x = -Math.PI / 2;
    ringT.position.y = 0.05;
    a.add(ringT);
    tags[pid] = { hop: 0, fall: 0 };
  }
  const me = sim.P[selfPid];
  if (me) ctx.ui.prompt(`Equipo ${TEAM_NAME[me.team]} · pulsa [A] cuando el anillo llegue al tambor`);
  gfx.camPos.set(0, 5.4, 8.6);
  gfx.camLook.set(0, 0.7, -1);
  let time = 0, lastBeat = -1, ropeVis = 0, hint = 5;
  const floats = [];
  function floatText(pid, text, color) {
    const a = avatars[pid];
    if (!a) return;
    const l = makeLabel(text, color);
    l.scale.set(2, 0.5, 1);
    l.position.set(a.position.x, 2.9, a.position.z);
    W.add(l);
    floats.push({ l, life: 0.8 });
  }

  function update(dt, inp = {}, playing) {
    time += dt;
    if (hint > 0 && (hint -= dt) <= 0) ctx.ui.prompt('');
    if (playing && me && inp.aPress && sim.ph === PH.PLAY) ctx.sendAction({ k: 'pull', t: Math.round(sim.t * 1000) / 1000 });
    ropeVis += (sim.rope - ropeVis) * Math.min(1, dt * 12);
    const rx = ropeVis * SCALE;
    rope.position.x = rx;
    flag.position.x = rx;
    flag.rotation.y = Math.sin(time * 5) * 0.4;

    // Tambor: anillo que se cierra hacia el próximo pulso
    if (sim.ph === PH.PLAY) {
      const per = period(sim.round);
      const u = sim.u - BEAT0;
      const k = Math.floor(u / per);
      const frac = u < 0 ? 0 : (u - k * per) / per; // 0 justo tras el pulso → 1 en el siguiente
      ring.visible = true;
      ring.scale.setScalar(1 + (1 - frac) * 1.4);
      const near = Math.min(frac, 1 - frac) * per < BEAT_WIN;
      ringMat.color.set(near ? '#3ec300' : '#ffd23f');
      if (k !== lastBeat && u >= 0) { lastBeat = k; ctx.sfx('beat'); drum.scale.set(1.12, 0.85, 1.12); }
    } else ring.visible = false;
    drum.scale.lerp(new THREE.Vector3(1, 1, 1), Math.min(1, dt * 10));

    for (const pid of sim.pids) {
      const p = sim.P[pid], a = avatars[pid], tg = tags[pid];
      const s = p.team ? 1 : -1;
      a.visible = p.connected;
      tg.hop = Math.max(0, tg.hop - dt * 4);
      const lost = sim.ph === PH.END && sim.lastWinner >= 0 && sim.lastWinner !== p.team;
      tg.fall = lost ? Math.min(1, tg.fall + dt * 2.5) : Math.max(0, tg.fall - dt * 2);
      const x = rx + s * (1.4 + slot[pid] * GAP) - (lost ? s * tg.fall * (1.2 + slot[pid] * GAP * 0.6) : 0);
      a.position.set(x, -tg.fall * 0.35, (slot[pid] % 2 ? 0.22 : -0.22));
      a.rotation.set(0, s < 0 ? Math.PI / 2 : -Math.PI / 2, 0);
      const stun = p.stunUntil > sim.t;
      a.rotateX(stun ? 0.25 : -0.28 - tg.hop * 0.25 + tg.fall * 1.3);
      animateAnimal(a, time, { speed: sim.ph === PH.PLAY ? 1.5 : 0, happy: sim.ph === PH.END && sim.lastWinner === p.team, sad: stun || lost });
    }

    for (const f of sim.fx) {
      if (f.k === 'good') {
        tags[f.pid] && (tags[f.pid].hop = 1);
        if (f.pid === selfPid) { ctx.sfx('good'); floatText(f.pid, f.perfect ? '¡Perfecto!' : '¡Bien!', '#3ec300'); ctx.rumble(30, 0.4); }
      }
      if (f.k === 'miss' && f.pid === selfPid) { ctx.sfx('bad'); floatText(f.pid, '¡Fuera de ritmo!', '#ff5a5f'); ctx.rumble(120, 0.6); }
      if (f.k === 'start') { ctx.sfx('go'); lastBeat = -1; ctx.ui.big(`Ronda ${sim.round + 1}`, '#ffd23f'); }
      if (f.k === 'round') {
        gfx.burst(new THREE.Vector3(0, 0.4, 0), '#6b4226', 24, 5, 0.8);
        ctx.sfx('splash');
        gfx.shake(0.3);
        if (f.winner < 0) ctx.ui.big('Ronda nula', '#ffffff');
        else if (me) {
          const won = f.winner === me.team;
          ctx.ui.big(won ? '¡Ronda para tu equipo!' : '¡Al barro!', won ? '#3ec300' : '#ff5a5f');
          if (won) ctx.sfx('fanfare');
        } else ctx.ui.big(`¡Gana el equipo ${TEAM_NAME[f.winner]}!`, TEAM_COL[f.winner]);
      }
    }
    sim.fx.length = 0;
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.life -= dt;
      f.l.position.y += dt * 1.5;
      f.l.material.opacity = Math.min(1, f.life * 2.5);
      if (f.life <= 0) { W.remove(f.l); f.l.material.map.dispose(); f.l.material.dispose(); floats.splice(i, 1); }
    }
    gfx.setCamera(new THREE.Vector3(rx * 0.3, 5.4, 8.6), new THREE.Vector3(rx * 0.3, 0.7, -1), Math.min(1, dt * 2));
  }

  return { update, dispose() { ctx.ui.prompt(''); } };
}

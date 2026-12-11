// Vista del Hockey de mesa: mesas blancas con bordes de color, porterías, mazos del color de cada
// jugador y un disco. Ves tu mesa desde detrás de tu portería; si te eliminan (o pasas directo),
// miras un partido que siga en juego.
import { THREE, mat, makeAvatars, animateAnimal } from '../render.js';
import { HW, HL, GOAL_W, MR, PKR, STAGE } from './hockey.js';
import { TABLE_GAP } from './mesas.js';
import { scoreSprite, tableCamera, overviewCamera } from './mesa.view.js';

const TOP = 0.8;

function makeTable() {
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.BoxGeometry(HW * 2, 0.1, HL * 2), mat('#f8f9fa'));
  top.position.y = TOP - 0.05;
  top.receiveShadow = true;
  g.add(top);
  const base = new THREE.Mesh(new THREE.BoxGeometry(HW * 2 - 0.2, TOP - 0.1, HL * 2 - 0.2), mat('#264653'));
  base.position.y = (TOP - 0.1) / 2;
  g.add(base);
  // Bordes (con hueco en las porterías)
  const rail = (w, d, x, z, c = '#e63946') => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), mat(c)); m.position.set(x, TOP + 0.06, z); g.add(m); };
  rail(0.12, HL * 2 + 0.24, -HW - 0.06, 0); rail(0.12, HL * 2 + 0.24, HW + 0.06, 0);
  const sw = HW - GOAL_W;
  for (const s of [-1, 1]) {
    rail(sw, 0.12, -(GOAL_W + sw / 2), s * (HL + 0.06)); rail(sw, 0.12, GOAL_W + sw / 2, s * (HL + 0.06));
    const gl = new THREE.Mesh(new THREE.BoxGeometry(GOAL_W * 2, 0.02, 0.3), mat('#1d3557'));
    gl.position.set(0, TOP - 0.02, s * (HL + 0.12));
    g.add(gl);
  }
  // Líneas
  const line = (w, d, z, c) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.004, d), mat(c)); m.position.set(0, TOP + 0.002, z); g.add(m); };
  line(HW * 2, 0.05, 0, '#e63946');
  line(HW * 2, 0.03, HL * 0.5, '#457b9d'); line(HW * 2, 0.03, -HL * 0.5, '#457b9d');
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.46, 32), mat('#e63946'));
  ring.rotation.x = -Math.PI / 2; ring.position.y = TOP + 0.003;
  g.add(ring);
  return g;
}

function makeMallet() {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(MR, MR, 0.08, 20), mat('#ffffff'));
  base.position.y = 0.04;
  const knob = new THREE.Mesh(new THREE.CylinderGeometry(MR * 0.4, MR * 0.5, 0.18, 12), mat('#ffffff'));
  knob.position.y = 0.17;
  g.add(base, knob);
  return g;
}

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 40), mat('#a8dadc'));
  floor.rotation.x = -Math.PI / 2;
  W.add(floor);
  const tables = sim.tables.map((tb) => {
    const g = makeTable();
    g.position.x = tb.x;
    W.add(g);
    const puck = new THREE.Mesh(new THREE.CylinderGeometry(PKR, PKR, 0.05, 18), mat('#111111', { emissive: '#ff006e', emissiveIntensity: 0.25 }));
    puck.castShadow = true;
    const mallets = [makeMallet(), makeMallet()];
    const sc = scoreSprite();
    sc.position.set(tb.x + HW + 1, 1.6, 0);
    W.add(puck, ...mallets, sc);
    return { puck, mallets, sc, trail: 0 };
  });
  const avatars = makeAvatars(players, sim.pids);
  for (const pid of sim.pids) W.add(avatars[pid]);
  const me = sim.P[selfPid];
  let time = 0, first = true, hint = 4, lastRound = -2, hitCd = 0;
  ctx.ui.prompt('🖱️ Mueve el ratón para mover el mazo');

  // Mesa a la que mira la cámara
  function watchTable() {
    if (me && me.table >= 0 && me.out < 0) return me.table;
    const live = sim.tables.findIndex((tb) => tb.a != null && !tb.fin);
    return live >= 0 ? live : 0;
  }

  function update(dt) {
    time += dt;
    hitCd = Math.max(0, hitCd - dt);
    if (hint > 0) { hint -= dt; if (hint <= 0) ctx.ui.prompt(''); }
    // Paseo de los que no juegan esta ronda: de pie junto a la pared, mirando
    sim.pids.forEach((pid, i) => {
      const p = sim.P[pid];
      if (p.table >= 0 && sim.tables[p.table]?.a != null) return;
      const av = avatars[pid];
      av.visible = p.connected;
      av.position.set(-((sim.pids.length - 1) / 2) * 1.2 + i * 1.2, 0, -HL - 3.2);
      av.rotation.y = 0;
      animateAnimal(av, time, { happy: pid === sim.champion, sad: p.out >= 0 && pid !== sim.champion });
    });
    sim.tables.forEach((tb, i) => {
      const v = tables[i];
      const on = tb.a != null;
      v.puck.visible = on && !tb.fin;
      v.puck.position.set(tb.x + tb.px, TOP + 0.025, tb.pz);
      v.sc.visible = on;
      v.sc.userData.set(tb.sa, tb.sb, players[tb.a]?.color ?? '#fff', players[tb.b]?.color ?? '#fff');
      for (const s of [0, 1]) {
        const pid = s ? tb.b : tb.a;
        const m = v.mallets[s];
        m.visible = on;
        if (!on) continue;
        const p = sim.P[pid];
        const col = players[pid]?.color ?? '#fff';
        if (m.userData.col !== col) { m.userData.col = col; for (const c of m.children) c.material = mat(col); }
        m.position.set(tb.x + p.x, TOP, p.z);
        const av = avatars[pid];
        av.visible = p.connected;
        // De pie en su esquina de la mesa (así no tapa la vista desde detrás)
        av.position.set(tb.x + (s ? -1 : 1) * (HW + 0.6), 0, (s ? -1 : 1) * (HL - 0.4) + p.z * 0.2);
        av.rotation.y = s ? Math.PI / 2 : -Math.PI / 2;
        animateAnimal(av, time, { speed: Math.min(6, Math.hypot(p.vx, p.vz)), happy: tb.fin && tb.win === pid, sad: tb.fin && tb.win !== pid });
      }
    });
    // Anuncio de cada ronda
    if (sim.round !== lastRound && sim.stage === STAGE.PLAY) {
      lastRound = sim.round;
      if (me && me.table >= 0) {
        const tb = sim.tables[me.table];
        const rival = me.side ? tb.a : tb.b;
        ctx.ui.big(`Ronda ${sim.round + 1}: contra ${players[rival]?.name ?? '?'}`, '#ffd23f');
      } else if (me && me.out < 0) ctx.ui.big('¡Pasas directo!', '#3ec300');
      else ctx.ui.big(sim.tables.filter((tb) => tb.a != null).length === 1 ? '¡LA FINAL!' : `Ronda ${sim.round + 1}`, '#ffd23f');
      ctx.sfx('go');
      first = true;
    }
    const wt = watchTable();
    const tb = sim.tables[wt];
    const playing = me && me.table === wt && me.out < 0;
    if (playing) tableCamera(gfx, { tx: tb.x, side: me.side, dist: HL + 2.9, height: 5.4, look: 0, k: first ? 1 : Math.min(1, dt * 5) });
    else if (sim.stage === STAGE.PLAY) tableCamera(gfx, { tx: tb.x, side: null, dist: HL + 5, height: 5, k: first ? 1 : Math.min(1, dt * 3) });
    else overviewCamera(gfx, sim.tables.length, TABLE_GAP, first ? 1 : Math.min(1, dt * 3));
    first = false;
    for (const e of sim.fx) {
      const near = e.table === wt;
      const t2 = sim.tables[e.table];
      if (e.k === 'hit' && near && hitCd <= 0 && (e.power ?? 2) > 1) { hitCd = 0.08; ctx.sfx('clack'); if (e.pid === selfPid) ctx.rumble(30, 0.3); }
      if (e.k === 'wall' && near && hitCd <= 0) { hitCd = 0.08; ctx.sfx('tick'); }
      if (e.k === 'goal' && t2) {
        if (near) {
          gfx.burst(new THREE.Vector3(t2.x, TOP + 0.3, (e.side ? 1 : -1) * HL), players[e.pid]?.color ?? '#fff', 16, 4);
          const mine = e.pid === selfPid;
          const against = me && me.table === e.table && !mine;
          ctx.sfx(mine ? 'fanfare' : against ? 'bad' : 'good');
          ctx.ui.big(mine ? '¡GOOOL!' : against ? 'Gol en contra' : '¡Gol!', mine ? '#3ec300' : '#ff5a5f');
          if (mine) gfx.shake(0.3);
        }
      }
      if (e.k === 'win') {
        if (e.pid === selfPid) { ctx.sfx('fanfare'); ctx.ui.big('¡Pasas de ronda!', '#3ec300'); }
        if (e.loser === selfPid) { ctx.sfx('bad'); ctx.ui.big('Eliminado…', '#ff5a5f'); }
      }
      if (e.k === 'champion') {
        ctx.ui.big(e.pid === selfPid ? '🏆 ¡CAMPEÓN!' : `🏆 ${players[e.pid]?.name ?? '?'}`, '#ffd23f');
        gfx.confetti(e.pid === selfPid ? 140 : 60);
        ctx.sfx('fanfare');
      }
    }
    sim.fx.length = 0;
  }

  return {
    update,
    aimAt: (sx, sy) => gfx.groundPoint(sx, sy, TOP),
    dispose() { ctx.ui.prompt(''); },
  };
}

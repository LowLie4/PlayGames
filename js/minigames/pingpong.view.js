// Vista del Ping pong: varias mesas azules en fila en un gimnasio, cada una con su red, sus palas y su
// marcador. Ves tu mesa desde detrás de tu pala; quien no juega ve todas desde arriba.
import { THREE, mat, makeAvatars, animateAnimal } from '../render.js';
import { TW, TL, PADDLE_Z, PW, BR, OVER, PP_TO } from './pingpong.js';
import { CPU, TABLE_GAP } from './mesas.js';
import { scoreSprite, cpuAvatar, tableCamera, overviewCamera } from './mesa.view.js';

const TOP = 0.76; // altura del tablero
const LAND = TL * 0.55;

function makeTable() {
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.BoxGeometry(TW * 2, 0.06, TL * 2), mat('#1d4e89'));
  top.position.y = TOP - 0.03;
  top.receiveShadow = true;
  g.add(top);
  const line = (w, d, x, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.005, d), mat('#ffffff')); m.position.set(x, TOP + 0.002, z); g.add(m); };
  line(TW * 2, 0.04, 0, TL - 0.02); line(TW * 2, 0.04, 0, -TL + 0.02);
  line(0.04, TL * 2, TW - 0.02, 0); line(0.04, TL * 2, -TW + 0.02, 0); line(0.02, TL * 2, 0, 0);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, TOP, 0.08), mat('#333333'));
    leg.position.set(x * (TW - 0.2), TOP / 2, z * (TL - 0.3));
    g.add(leg);
  }
  const net = new THREE.Mesh(new THREE.BoxGeometry(TW * 2 + 0.2, 0.16, 0.02), new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.7 }));
  net.position.y = TOP + 0.08;
  g.add(net);
  return g;
}

function makePaddle(color) {
  const g = new THREE.Group();
  const head = new THREE.Mesh(new THREE.CylinderGeometry(PW, PW, 0.05, 20), mat(color));
  head.rotation.x = Math.PI / 2;
  head.scale.set(1, 1, 0.75);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.05), mat('#a0522d'));
  handle.position.y = -PW - 0.1;
  g.add(head, handle);
  return g;
}

/** Altura de la bola: vuela desde una pala, bota en la mesa del otro lado y sube hacia su pala. */
function ballHeight(bz, vz) {
  const s = Math.sign(vz) || 1;
  const from = -s * PADDLE_Z, land = s * LAND, to = s * PADDLE_Z;
  const u = (bz - from) / (land - from);
  if (u <= 1) return TOP + 0.05 + Math.sin(Math.PI * Math.max(0, u)) * 0.32 + (1 - Math.max(0, u)) * 0.12;
  const w = (bz - land) / (to - land);
  return TOP + 0.05 + Math.sin((Math.PI / 2) * Math.min(1, w)) * 0.22;
}

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 40), mat('#e9c46a'));
  floor.rotation.x = -Math.PI / 2;
  W.add(floor);
  const tables = sim.tables.map((tb) => {
    const g = makeTable();
    g.position.x = tb.x;
    W.add(g);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(BR, 10, 8), mat('#ffffff', { emissive: '#ff8c42', emissiveIntensity: 0.25 }));
    ball.castShadow = true;
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(BR * 1.4, 10), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.3 }));
    shadow.rotation.x = -Math.PI / 2;
    const paddles = [makePaddle('#ff5a5f'), makePaddle('#00a6ed')];
    const sc = scoreSprite();
    sc.position.set(tb.x + TW + 1, 1.5, 0);
    W.add(ball, shadow, ...paddles, sc);
    const cpu = cpuAvatar();
    cpu.visible = false;
    W.add(cpu);
    return { ball, shadow, paddles, sc, cpu };
  });
  const avatars = makeAvatars(players, sim.pids);
  for (const pid of sim.pids) W.add(avatars[pid]);
  const me = sim.P[selfPid];
  let time = 0, first = true, hint = 4, lastRound = -1;
  ctx.ui.prompt('🖱️ Mueve el ratón para mover la pala · [CLIC] = smash');

  function update(dt) {
    time += dt;
    if (hint > 0) { hint -= dt; if (hint <= 0) ctx.ui.prompt(''); }
    const ph = { r: sim.round, play: sim.playing };
    if (ph.r !== lastRound && lastRound >= 0 && me) {
      const tb = sim.tables[me.table];
      const rival = me.side ? tb.a : tb.b;
      ctx.ui.big(`Ronda ${ph.r + 1}: ${rival === CPU ? '🤖 la máquina' : players[rival]?.name ?? '?'}`, '#ffd23f');
      ctx.sfx('go');
      ctx.ui.prompt('');
      first = true;
    }
    lastRound = ph.r;
    sim.tables.forEach((tb, i) => {
      const v = tables[i];
      const on = tb.a != null;
      v.ball.visible = v.shadow.visible = on && !tb.over && (tb.wait <= 0 || ph.play);
      const h = tb.wait > 0 ? TOP + 0.35 : ballHeight(tb.bz, tb.vz);
      v.ball.position.set(tb.x + tb.bx, h, tb.bz);
      v.shadow.position.set(tb.x + tb.bx, Math.abs(tb.bx) <= TW && Math.abs(tb.bz) <= TL ? TOP + 0.004 : 0.01, tb.bz);
      const pa = players[tb.a], pb = tb.b === CPU ? null : players[tb.b];
      v.sc.visible = on;
      v.sc.userData.set(tb.sa, tb.sb, pa?.color ?? '#fff', pb?.color ?? '#adb5bd');
      for (const s of [0, 1]) {
        const pid = s ? tb.b : tb.a;
        const x = pid === CPU ? tb.cpu : sim.P[pid]?.px ?? 0;
        const z = s ? -PADDLE_Z : PADDLE_Z;
        const pad = v.paddles[s];
        pad.visible = on;
        const col = pid === CPU ? '#adb5bd' : players[pid]?.color ?? '#ff5a5f';
        if (pad.userData.col !== col) { pad.userData.col = col; pad.children[0].material = mat(col); }
        pad.position.set(tb.x + x, TOP + 0.2, z);
        pad.rotation.y = s ? Math.PI : 0;
        pad.rotation.z = Math.sin(time * 2 + s) * 0.1;
        if (pid === CPU) {
          v.cpu.visible = true;
          v.cpu.position.set(tb.x + x + 0.25, 0, z - 0.6);
          v.cpu.rotation.y = 0;
          animateAnimal(v.cpu, time, { speed: 1 });
        } else if (s === 1) v.cpu.visible = false;
        if (pid != null && pid !== CPU && avatars[pid]) {
          const av = avatars[pid];
          const p = sim.P[pid];
          av.visible = p.connected;
          av.position.set(tb.x + x + (s ? -0.3 : 0.3), 0, z + (s ? -0.55 : 0.55));
          av.scale.setScalar(pid === selfPid ? 0.8 : 1);
          av.rotation.y = s ? 0 : Math.PI;
          animateAnimal(av, time, { speed: Math.min(6, Math.abs(p.pvx)) });
        }
      }
    });
    if (me) {
      const tb = sim.tables[me.table];
      tableCamera(gfx, { tx: tb.x, side: me.side, dist: PADDLE_Z + 3.6, height: 4.3, look: TOP - 0.3, k: first ? 1 : Math.min(1, dt * 5) });
    } else overviewCamera(gfx, sim.tables.length, TABLE_GAP, first ? 1 : Math.min(1, dt * 3));
    first = false;
    for (const e of sim.fx) {
      const tb = sim.tables[e.table];
      const near = me && e.table === me.table;
      if (!tb) continue;
      if ((e.k === 'hit' || e.k === 'smash') && near) {
        ctx.sfx(e.k === 'smash' ? 'smash' : 'clack');
        if (e.k === 'smash') gfx.burst(new THREE.Vector3(tb.x + tb.bx, TOP + 0.3, tb.bz), '#ffd23f', 10, 3);
        if (e.pid === selfPid) ctx.rumble(40, 0.4);
      }
      if (e.k === 'bounce' && near) ctx.sfx('tick');
      if (e.k === 'point' && near) {
        const mine = e.pid === selfPid;
        ctx.sfx(mine ? 'coin' : 'bad');
        if (mine) ctx.ui.big(e.why === 'fuera' ? '¡Fuera! +1' : '¡Tanto! +1', '#3ec300');
      }
      if (e.k === 'match' && near) {
        const won = e.pid === selfPid;
        if (e.over === OVER.DRAW) { ctx.ui.big('Empate', '#ffd23f'); ctx.sfx('bonk'); }
        else { ctx.ui.big(won ? '🏆 ¡Partido ganado!' : 'Partido perdido', won ? '#3ec300' : '#ff5a5f'); ctx.sfx(won ? 'fanfare' : 'bad'); }
        ctx.ui.prompt('Esperando a que acaben las otras mesas…'); hint = 0;
      }
      if (e.k === 'gold' && near) { ctx.ui.big('⚡ ¡Punto de oro!', '#ffd23f'); ctx.sfx('whoosh'); }

    }
    sim.fx.length = 0;
  }

  return {
    update,
    aimAt: (sx, sy) => gfx.groundPoint(sx, sy, TOP + 0.2),
    dispose() { ctx.ui.prompt(''); },
  };
}

// Vista de Trileros: mesa, vasos y bola. Cámara frontal elevada.
import { THREE, mat, makeAvatars, animateAnimal } from '../render.js';
import { cupLayoutAt, stepAt, PH, TRI_SHOW } from './trileros.js';

const GAP = 2.3;

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  // Suelo y mesa
  const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 32), mat('#7ccf6a'));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  W.add(floor);
  const table = new THREE.Mesh(new THREE.CylinderGeometry(6.6, 6.9, 0.5, 32), mat('#b5733f'));
  table.position.y = 1.25;
  table.receiveShadow = true; table.castShadow = true;
  W.add(table);
  const cloth = new THREE.Mesh(new THREE.CylinderGeometry(6.1, 6.1, 0.05, 32), mat('#2f8f5b'));
  cloth.position.y = 1.52;
  cloth.receiveShadow = true;
  W.add(cloth);
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1, 1.1, 8), mat('#8a5530'));
  leg.position.y = 0.5;
  W.add(leg);
  const TOP = 1.55;
  // Grada para el público
  const grada = new THREE.Mesh(new THREE.BoxGeometry(17, 1.6, 2.2), mat('#ffb400'));
  grada.position.set(0, 0.8, -7.8);
  grada.receiveShadow = true;
  W.add(grada);

  // Vasos (hasta 5) y bola
  const cupGeo = new THREE.CylinderGeometry(0.55, 0.75, 1.3, 14, 1, true);
  const cups = [];
  for (let i = 0; i < 5; i++) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(cupGeo, mat('#e63946', { side: THREE.DoubleSide }));
    body.position.y = 0.65; body.castShadow = true;
    const top = new THREE.Mesh(new THREE.CircleGeometry(0.55, 14), mat('#e63946'));
    top.rotation.x = -Math.PI / 2; top.position.y = 1.3;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.7, 0.22, 14, 1, true), mat('#ffffff'));
    band.position.y = 0.45;
    g.add(body, top, band);
    g.userData.y = 0;
    W.add(g);
    cups.push(g);
  }
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 2), mat('#ffd23f', { emissive: '#5a4300' }));
  ball.castShadow = true;
  W.add(ball);

  // Cursor del jugador y marcas de elección
  const selfColor = players[selfPid]?.color ?? '#ffffff';
  const cursor = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.1, 6, 24), mat(selfColor, { emissive: selfColor, emissiveIntensity: 0.4 }));
  cursor.rotation.x = -Math.PI / 2;
  W.add(cursor);
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.6, 4), mat(selfColor, { emissive: selfColor, emissiveIntensity: 0.4 }));
  arrow.rotation.x = Math.PI;
  W.add(arrow);
  let sel = 0;

  // Público: los jugadores detrás de la mesa
  const avatars = makeAvatars(players, sim.pids);
  const flags = {};
  sim.pids.forEach((pid, i) => {
    const a = avatars[pid];
    const n = sim.pids.length;
    a.position.set((i - (n - 1) / 2) * 1.9, 1.6, -7.8);
    a.scale.setScalar(1.3);
    W.add(a);
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.5, 4), mat(players[pid]?.color ?? '#fff'));
    f.rotation.x = Math.PI;
    f.visible = false;
    W.add(f);
    flags[pid] = f;
  });
  const check = {};
  for (const pid of sim.pids) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    x.fillStyle = '#3ec300'; x.beginPath(); x.arc(32, 32, 28, 0, 7); x.fill();
    x.strokeStyle = '#fff'; x.lineWidth = 8; x.beginPath(); x.moveTo(18, 33); x.lineTo(28, 43); x.lineTo(46, 22); x.stroke();
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
    s.scale.setScalar(0.8); s.position.set(0, 3.6, 0); s.visible = false;
    avatars[pid].add(s);
    check[pid] = s;
  }

  gfx.camPos.set(0, 10.5, 11.5);
  gfx.camLook.set(0, 1.6, -2.4);
  let lastPh = -1, lastSwap = -1, time = 0;

  const slotX = (slot, n) => (slot - (n - 1) / 2) * GAP;

  function pick(slot) {
    const me = sim.P[selfPid];
    if (!me || sim.ph !== PH.CHOOSE || me.choice >= 0) return;
    ctx.sendAction({ k: 'pick', slot });
  }

  function update(dt, inp) {
    time += dt;
    const r = sim.round;
    const n = r.cups;
    const me = sim.P[selfPid];
    // Mensajes por fase
    if (sim.ph !== lastPh) {
      lastPh = sim.ph;
      lastSwap = -1;
      if (sim.ph === PH.SHOW) { ctx.ui.prompt('¡Fíjate en la bola!'); ctx.sfx('whoosh'); sel = Math.floor(n / 2); }
      if (sim.ph === PH.SHUFFLE) ctx.ui.prompt('Mezclando…');
      if (sim.ph === PH.CHOOSE) { ctx.ui.prompt(me ? '¡Elige un vaso!' : 'Los jugadores eligen…'); ctx.sfx('tick'); }
      if (sim.ph === PH.REVEAL) {
        ctx.ui.prompt('');
        ctx.sfx('whoosh');
        if (me) {
          if (me.choice === r.ballSlot) { ctx.ui.big('¡BIEN!', '#3ec300'); ctx.sfx('good'); gfx.burst(new THREE.Vector3(slotX(r.ballSlot, n), TOP + 1, 0), '#ffd23f', 20, 6); }
          else { ctx.ui.big(me.choice >= 0 ? '¡FALLO!' : '¡TARDE!', '#ff5a5f'); ctx.sfx('bad'); }
        }
      }
    }
    // Posición de los vasos
    let layout;
    if (sim.ph === PH.SHUFFLE) {
      layout = cupLayoutAt(r, sim.phT);
      const k = stepAt(r, sim.phT);
      if (k !== lastSwap && k < r.swaps.length && sim.phT >= r.swaps[k].t0) { lastSwap = k; ctx.sfx('swap'); }
    } else layout = cupLayoutAt(r, sim.ph === PH.SHOW ? 0 : 1e9);
    cups.forEach((c, i) => {
      c.visible = i < n;
      if (i >= n) return;
      let lift = 0;
      if (sim.ph === PH.SHOW && i === r.ball) {
        const u = sim.phT / TRI_SHOW;
        lift = u < 0.15 ? u / 0.15 : u < 0.7 ? 1 : Math.max(0, 1 - (u - 0.7) / 0.2);
        lift *= 1.6;
      }
      if (sim.ph === PH.REVEAL) lift = Math.min(1, sim.phT * 4) * 1.6;
      c.userData.y += (lift - c.userData.y) * Math.min(1, dt * 18);
      c.position.set(slotX(layout[i].x, n), TOP + c.userData.y, layout[i].z * 1.4);
      c.rotation.z = sim.ph === PH.SHUFFLE ? Math.sin(time * 20 + i) * 0.03 : 0;
    });
    const bc = cups[r.ball];
    ball.position.set(bc.position.x, TOP + 0.32, bc.position.z);
    ball.visible = sim.ph === PH.SHOW || sim.ph === PH.REVEAL;

    // Selección propia
    const choosing = sim.ph === PH.CHOOSE && me && me.choice < 0;
    if (choosing) {
      if (inp.left) { sel = (sel + n - 1) % n; ctx.sfx('click'); }
      if (inp.right) { sel = (sel + 1) % n; ctx.sfx('click'); }
      sel = Math.min(sel, n - 1);
      if (inp.aPress) pick(sel);
    }
    const shown = me && me.choice >= 0 && me.choice < n ? me.choice : sel;
    cursor.visible = arrow.visible = !!me && (choosing || (me.choice >= 0 && me.choice < n && sim.ph >= PH.CHOOSE));
    cursor.position.set(slotX(shown, n), TOP + 0.05, 0);
    arrow.position.set(slotX(shown, n), TOP + 2.4 + Math.sin(time * 6) * 0.15 + (sim.ph === PH.REVEAL ? 1.6 : 0), 0);
    cursor.material.emissiveIntensity = me?.choice >= 0 ? 1 : 0.4;

    // Público
    let flagCount = {};
    for (const pid of sim.pids) {
      const p = sim.P[pid];
      const a = avatars[pid];
      const reveal = sim.ph === PH.REVEAL;
      const hit = reveal && p.choice === r.ballSlot;
      animateAnimal(a, time, { happy: hit, sad: reveal && p.choice !== r.ballSlot });
      check[pid].visible = sim.ph === PH.CHOOSE && p.choice >= 0;
      a.visible = p.active;
      const f = flags[pid];
      f.visible = reveal && p.choice >= 0 && p.choice < n && pid !== selfPid;
      if (f.visible) {
        const k = (flagCount[p.choice] = (flagCount[p.choice] || 0) + 1);
        f.position.set(slotX(p.choice, n) + (k - 1) * 0.35 - 0.5, TOP + 3.2 + Math.sin(time * 5 + pid) * 0.1, 0.4);
      }
    }
    sim.fx.length = 0;
  }

  // Toque/clic en un vaso
  const ray = new THREE.Raycaster();
  function onTap(nx, ny) {
    if (sim.ph !== PH.CHOOSE) return;
    ray.setFromCamera(new THREE.Vector2(nx, ny), gfx.camera);
    const n = sim.round.cups;
    let best = -1, bd = 1e9;
    for (let s = 0; s < n; s++) {
      const p = new THREE.Vector3(slotX(s, n), TOP + 0.6, 0);
      const d = ray.ray.distanceToPoint(p);
      if (d < bd) { bd = d; best = s; }
    }
    if (best >= 0 && bd < 1.4) { sel = best; pick(best); }
  }

  return { update, onTap, dispose() {} };
}

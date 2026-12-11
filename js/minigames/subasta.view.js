// Vista de Subasta relámpago: una sala con la caja en el atril, un zorro subastador con su mazo y los
// jugadores en semicírculo levantando la paleta. Un panel muestra el lote, los premios posibles,
// la puja actual y la cuenta atrás.
import { THREE, mat, makeAvatars, makeAnimal, animateAnimal, makeLabel } from '../render.js';
import { PH, KINDS, BID_RESET } from './subasta.js';

const PODIUM = new THREE.Vector3(0, 0, -1.6);

/** Modelo de cada tipo de caja (frente hacia +Z). Devuelve {g, lid}. */
function makeBox(kind) {
  const g = new THREE.Group();
  const lid = new THREE.Group();
  const add = (geo, color, x, y, z, parent = g, opts) => {
    const m = new THREE.Mesh(geo, mat(color, opts));
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  if (kind === 0) {
    // Madera: tablones
    add(new THREE.BoxGeometry(1.4, 1, 1.1), '#b5835a', 0, 0.5, 0);
    for (const y of [0.25, 0.75]) add(new THREE.BoxGeometry(1.44, 0.08, 1.14), '#8d5524', 0, y, 0);
    add(new THREE.BoxGeometry(1.5, 0.16, 1.2), '#a0693b', 0, 0, 0, lid);
  } else if (kind === 1) {
    // Cofre dorado con tapa redonda
    add(new THREE.BoxGeometry(1.4, 0.8, 1), '#e0a526', 0, 0.4, 0, g, { metalness: 0.4, roughness: 0.35 });
    add(new THREE.BoxGeometry(0.24, 0.3, 0.06), '#6b3e00', 0, 0.62, 0.52);
    const top = add(new THREE.CylinderGeometry(0.5, 0.5, 1.4, 16, 1, false, 0, Math.PI), '#ffd23f', 0, 0, 0, lid, { metalness: 0.5, roughness: 0.3 });
    top.rotation.z = Math.PI / 2;
    top.rotation.y = Math.PI / 2;
  } else if (kind === 2) {
    // Regalo con lazo
    add(new THREE.BoxGeometry(1.2, 1, 1.2), '#ff5a8a', 0, 0.5, 0);
    add(new THREE.BoxGeometry(0.22, 1.02, 1.22), '#a2d2ff', 0, 0.5, 0);
    add(new THREE.BoxGeometry(1.3, 0.16, 1.3), '#ff7aa2', 0, 0, 0, lid);
    add(new THREE.BoxGeometry(0.22, 0.18, 1.32), '#a2d2ff', 0, 0, 0, lid);
    for (const s of [-1, 1]) {
      const bow = add(new THREE.TorusGeometry(0.2, 0.07, 8, 16), '#a2d2ff', s * 0.2, 0.25, 0, lid);
      bow.rotation.y = Math.PI / 2;
    }
  } else {
    // Tictac: caja negra con reloj
    add(new THREE.BoxGeometry(1.2, 1.1, 1), '#2b2d42', 0, 0.55, 0);
    const face = add(new THREE.CylinderGeometry(0.36, 0.36, 0.06, 24), '#ffffff', 0, 0.6, 0.52);
    face.rotation.x = Math.PI / 2;
    const hand = add(new THREE.BoxGeometry(0.05, 0.3, 0.02), '#e63946', 0, 0.72, 0.57);
    hand.geometry.translate(0, 0.0, 0);
    g.userData.hand = hand;
    add(new THREE.BoxGeometry(1.26, 0.14, 1.06), '#3d405b', 0, 0, 0, lid);
    add(new THREE.SphereGeometry(0.14, 10, 8), '#e63946', 0, 0.14, 0, lid);
  }
  lid.position.y = kind === 1 ? 0.8 : kind === 3 ? 1.17 : 1.04;
  g.add(lid);
  return { g, lid };
}

function makePaddle(color) {
  const g = new THREE.Group();
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.9, 6), mat('#8d5524'));
  stick.position.y = 0.45;
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.06, 20), mat(color));
  disc.rotation.x = Math.PI / 2;
  disc.position.y = 1.05;
  g.add(stick, disc);
  return g;
}

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 30), mat('#c08552'));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  W.add(floor);
  const carpet = new THREE.Mesh(new THREE.CircleGeometry(3.2, 32), mat('#9d0208'));
  carpet.rotation.x = -Math.PI / 2;
  carpet.position.set(PODIUM.x, 0.01, PODIUM.z);
  W.add(carpet);
  // Telón de fondo con pliegues
  const back = new THREE.Mesh(new THREE.BoxGeometry(26, 9, 0.3), mat('#5a1220'));
  back.position.set(0, 4.5, -6.5);
  W.add(back);
  for (let i = 0; i < 36; i++) {
    const f = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 9, 8, 1, false, 0, Math.PI), mat(i % 2 ? '#7b1e2b' : '#8f2433'));
    f.position.set(-12.25 + i * 0.7, 4.5, -6.3);
    f.rotation.y = -Math.PI / 2;
    W.add(f);
  }
  const valance = new THREE.Mesh(new THREE.BoxGeometry(26, 0.9, 0.5), mat('#ffb703'));
  valance.position.set(0, 8.6, -6);
  W.add(valance);
  // Atril
  const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 1.1, 20), mat('#5c3d2e'));
  stand.position.set(PODIUM.x, 0.55, PODIUM.z);
  stand.castShadow = true;
  W.add(stand);
  const standTop = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.12, 20), mat('#ffd23f', { metalness: 0.4, roughness: 0.4 }));
  standTop.position.set(PODIUM.x, 1.14, PODIUM.z);
  W.add(standTop);
  // Subastador con mazo
  const fox = makeAnimal('zorro', '#ff8c42');
  fox.position.set(2.6, 0, -3.1);
  fox.rotation.y = -0.5;
  W.add(fox);
  const desk = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1, 0.8), mat('#5c3d2e'));
  desk.position.set(2.5, 0.5, -2.4);
  desk.rotation.y = -0.5;
  W.add(desk);
  const hammer = new THREE.Group();
  const hStick = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.7, 6), mat('#8d5524'));
  hStick.position.y = 0.35;
  const hHead = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.36, 10), mat('#6b3e00'));
  hHead.rotation.z = Math.PI / 2;
  hHead.position.y = 0.72;
  hammer.add(hStick, hHead);
  hammer.position.set(2.1, 1.0, -2.1);
  W.add(hammer);

  // Jugadores en semicírculo mirando al atril
  const avatars = makeAvatars(players, sim.pids);
  const seats = {};
  const n = sim.pids.length;
  sim.pids.forEach((pid, i) => {
    const a = n === 1 ? 0 : -0.95 + (1.9 * i) / (n - 1);
    const x = Math.sin(a) * 6.2, z = PODIUM.z + Math.cos(a) * 5.4;
    const av = avatars[pid];
    av.position.set(x, 0, z);
    av.rotation.y = Math.atan2(PODIUM.x - x, PODIUM.z - z);
    W.add(av);
    const paddle = makePaddle(players[pid]?.color ?? '#ffffff');
    paddle.position.set(0.55, 0.5, 0.1);
    av.add(paddle);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.95, 28), mat('#ffd23f', { emissive: '#ffb400', emissiveIntensity: 0.7, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.03, z);
    ring.visible = false;
    W.add(ring);
    seats[pid] = { av, paddle, ring, raiseT: -9, coinKey: '', coin: null, x, z, happy: 0, sad: 0 };
  });
  function setCoins(pid, text) {
    const s = seats[pid];
    if (s.coinKey === text) return;
    s.coinKey = text;
    if (s.coin) { W.remove(s.coin); s.coin.material.map.dispose(); s.coin.material.dispose(); }
    s.coin = makeLabel(text, '#ffd23f');
    s.coin.position.set(s.x, 2.85, s.z);
    s.coin.scale.multiplyScalar(0.9);
    W.add(s.coin);
  }

  // Caja actual
  let box = null, boxLi = -1, valueTag = null;
  function setBox() {
    if (box) W.remove(box.g);
    box = makeBox(sim.lot.kind);
    box.g.position.set(PODIUM.x, 1.2, PODIUM.z);
    W.add(box.g);
    boxLi = sim.li;
    if (valueTag) { W.remove(valueTag); valueTag.material.map.dispose(); valueTag.material.dispose(); valueTag = null; }
  }

  // Panel del lote
  const panel = document.createElement('div');
  panel.className = 'subasta-panel';
  panel.innerHTML = '<div class="sp-lote"></div><div class="sp-premios"></div><div class="sp-puja"></div><div class="sp-tiempo"><i></i></div>';
  ctx.ui.layer.appendChild(panel);
  const el = (c) => panel.querySelector(c);
  const loteEl = el('.sp-lote'), premiosEl = el('.sp-premios'), pujaEl = el('.sp-puja'), barEl = el('.sp-tiempo i');

  gfx.camPos.set(0, 6.4, 9.6);
  gfx.camLook.set(0, 1.2, -1.2);
  let time = 0, lastPrompt = null, panelKey = '', lastTick = -1;

  function bid(d) {
    if (!sim.canBid(selfPid, d)) { if (sim.ph === PH.BID && sim.P[selfPid]?.active && sim.leader !== selfPid) ctx.sfx('bad'); return; }
    ctx.sendAction({ k: 'bid', li: sim.li, d });
  }

  function update(dt, inp = {}, playing) {
    time += dt;
    if (playing && inp.aPress) bid(1);
    if (playing && inp.bPress) bid(3);
    if (boxLi !== sim.li) setBox();
    const lot = sim.lot, kind = KINDS[lot.kind];
    // Caja: gira despacio; al abrir, la tapa sale volando
    box.g.rotation.y = sim.ph === PH.OPEN ? 0 : Math.sin(time * 0.8) * 0.5;
    const op = sim.ph === PH.OPEN ? Math.min(1, sim.phT / 0.5) : 0;
    box.lid.position.x = op * 1.2;
    box.lid.rotation.z = -op * 1.6;
    box.lid.position.y = (lot.kind === 1 ? 0.8 : lot.kind === 3 ? 1.17 : 1.04) + Math.sin(op * Math.PI) * 0.8;
    if (box.g.userData.hand) box.g.userData.hand.rotation.z = -time * 4;
    const appear = sim.ph === PH.SHOW ? Math.min(1, sim.phT / 0.4) : 1;
    box.g.scale.setScalar(0.3 + 0.7 * appear);
    // Martillo: golpe al adjudicar
    hammer.rotation.z = sim.ph === PH.OPEN && sim.phT < 0.3 ? 0.9 * Math.sin((sim.phT / 0.3) * Math.PI) : 0.35 + Math.sin(time * 2) * 0.05;
    animateAnimal(fox, time, { speed: 0, happy: sim.ph === PH.OPEN });

    for (const pid of sim.pids) {
      const s = seats[pid], p = sim.P[pid];
      const raise = time - s.raiseT < 0.6 || sim.leader === pid && sim.ph !== PH.SHOW;
      s.paddle.position.y = raise ? 1.25 : 0.45;
      s.paddle.rotation.z = raise ? -0.15 : 0.4;
      s.ring.visible = sim.leader === pid && sim.ph === PH.BID;
      s.av.visible = p.active || pid === selfPid;
      const happy = sim.ph === PH.OPEN && sim.leader === pid && lot.value > 0;
      const sad = sim.ph === PH.OPEN && sim.leader === pid && lot.value < 0;
      animateAnimal(s.av, time + pid, { speed: 0, happy, sad, air: raise && time - s.raiseT < 0.25 });
      setCoins(pid, `🪙 ${p.coins} · ⭐ ${p.pts}`);
    }

    // Panel
    const leaderName = sim.leader >= 0 ? players[sim.leader]?.name ?? '?' : '';
    const key = `${sim.li}|${sim.ph}|${sim.price}|${sim.leader}`;
    if (key !== panelKey) {
      panelKey = key;
      loteEl.textContent = `Lote ${sim.li + 1}/${sim.plan.length} · ${kind.name}`;
      premiosEl.innerHTML = 'Puede traer: ' + kind.vals.map((v) => `<b class="${v < 0 ? 'neg' : ''}">${v > 0 ? '+' : ''}${v}</b>`).join(' ');
      if (sim.ph === PH.SHOW) pujaEl.textContent = '¡Atentos! Se abre la puja…';
      else if (sim.ph === PH.BID) pujaEl.textContent = sim.leader >= 0 ? `Puja: 🪙 ${sim.price} · ${leaderName}` : 'Sin pujas todavía';
      else pujaEl.textContent = sim.leader >= 0 ? `Adjudicado a ${leaderName} por 🪙 ${sim.price}` : 'Nadie la quiso';
      panel.style.setProperty('--c', sim.leader >= 0 ? players[sim.leader]?.color ?? '#ffd23f' : '#ffd23f');
    }
    const left = sim.left();
    barEl.style.width = `${sim.ph === PH.BID ? Math.min(100, (left / BID_RESET) * 100) : 0}%`;
    panel.classList.toggle('prisa', sim.ph === PH.BID && left < 1);
    if (sim.ph === PH.BID && left < 1.5 && Math.ceil(left * 2) !== lastTick) { lastTick = Math.ceil(left * 2); ctx.sfx('tick'); }

    // Indicación
    const me = sim.P[selfPid];
    let pr = '';
    if (me && sim.ph === PH.BID) {
      if (sim.leader === selfPid) pr = `¡Vas ganando! Pagarías 🪙 ${sim.price}`;
      else if (me.coins < sim.price + 1) pr = 'No te llegan las monedas…';
      else pr = `[A]: +1 (🪙 ${sim.price + 1})` + (me.coins >= sim.price + 3 ? ` · [B]: +3 (🪙 ${sim.price + 3})` : '');
    } else if (me && sim.ph === PH.SHOW) pr = `Tienes 🪙 ${me.coins}`;
    if (pr !== lastPrompt) { lastPrompt = pr; ctx.ui.prompt(pr); }

    for (const f of sim.fx) {
      if (f.k === 'bid') {
        if (seats[f.pid]) seats[f.pid].raiseT = time;
        ctx.sfx(f.d === 3 ? 'coin' : 'pick');
        if (f.pid === selfPid) ctx.rumble(40, 0.3);
      } else if (f.k === 'phase' && sim.ph === PH.BID) ctx.sfx('go');
      else if (f.k === 'open') {
        ctx.sfx('smash');
        gfx.shake(0.2);
        if (f.pid >= 0) {
          valueTag = makeLabel(`${f.v > 0 ? '+' : ''}${f.v} ⭐`, f.v > 0 ? '#3ec300' : '#ff5a5f');
          valueTag.position.set(PODIUM.x, 3.2, PODIUM.z);
          valueTag.scale.multiplyScalar(1.8);
          W.add(valueTag);
          gfx.burst(new THREE.Vector3(PODIUM.x, 2.2, PODIUM.z), f.v > 0 ? '#ffd23f' : '#555555', 24);
          if (f.pid === selfPid) {
            if (f.v > 0) { ctx.ui.big(`+${f.v}`, '#3ec300'); ctx.sfx('fanfare'); }
            else { ctx.ui.big(`${f.v}`, '#ff5a5f'); ctx.sfx('boom'); }
          }
        }
      }
    }
    sim.fx.length = 0;
  }

  return {
    update,
    onTap: (nx) => bid(nx < 0 ? 1 : 3),
    dispose() { panel.remove(); ctx.ui.prompt(''); },
  };
}

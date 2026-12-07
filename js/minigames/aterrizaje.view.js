// Vista de Aterrizaje: cañón rojizo visto de lado, un carril por jugador con su plataforma.
import { THREE, mat, makeLabel } from '../render.js';
import { ST, PH, AT_LANE, AT_HALF, AT_Y0, FUEL, SAFE_VY, laneX, windAt } from './aterrizaje.js';

function makeRocket(color) {
  const g = new THREE.Group();
  const white = mat('#f4f4f8');
  const col = mat(color);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 1.3, 12), white);
  body.position.y = 1.05;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.55, 12), col);
  nose.position.y = 1.98;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.385, 0.385, 0.18, 12), col);
  band.position.y = 0.62;
  const win = new THREE.Mesh(new THREE.CircleGeometry(0.15, 12), mat('#7fd1ff', { emissive: '#3aa0ff', emissiveIntensity: 0.5 }));
  win.position.set(0, 1.25, 0.33);
  g.add(body, nose, band, win);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.55, 0.06), mat('#8d99ae'));
    leg.position.set(Math.sin(a) * 0.4, 0.27, Math.cos(a) * 0.4);
    leg.rotation.set(Math.cos(a) * 0.4, 0, -Math.sin(a) * 0.4);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.4, 0.3), col);
    fin.position.set(Math.sin(a) * 0.38, 0.6, Math.cos(a) * 0.38);
    fin.rotation.y = a;
    g.add(leg, fin);
  }
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.9, 10), new THREE.MeshBasicMaterial({ color: '#ffb400', transparent: true, opacity: 0.9 }));
  flame.rotation.x = Math.PI;
  flame.position.y = 0.05;
  const core = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.5, 8), new THREE.MeshBasicMaterial({ color: '#fff3b0' }));
  core.rotation.x = Math.PI;
  core.position.y = 0.2;
  g.add(flame, core);
  g.traverse((o) => { if (o.isMesh && o !== flame && o !== core) o.castShadow = true; });
  g.userData = { flame, core };
  return g;
}

const PAD_Y = 0.6; // altura de la plataforma (el cohete se posa encima)
const ROCKET_S = 1.4;

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const n = sim.pids.length;
  const span = n * AT_LANE;
  const ground = new THREE.Mesh(new THREE.BoxGeometry(span + 60, 2, 14), mat('#c8553d'));
  ground.position.set(0, -1, -2);
  ground.receiveShadow = true;
  W.add(ground);
  // Mesetas del fondo
  for (let i = 0; i < 9; i++) {
    const h = 6 + ((i * 37) % 9);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(3 + (i % 3), 4 + (i % 3), h, 7), mat(i % 2 ? '#d1603d' : '#b5482f'));
    m.position.set(-span / 2 - 14 + i * ((span + 28) / 8), h / 2 - 0.2, -14 - (i % 3) * 3);
    W.add(m);
  }
  for (let i = 0; i < 14; i++) {
    const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3 + (i % 3) * 0.2, 0), mat('#8c3b2a'));
    r.position.set(-span / 2 + ((i * 53) % Math.max(1, Math.round(span))), 0.1, 1.5 + (i % 4) * 0.5);
    W.add(r);
  }
  // Separadores de carril (postes con luz)
  for (let i = 0; i <= n; i++) {
    const x = -span / 2 + i * AT_LANE;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, AT_Y0 + 3, 6), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.18 }));
    post.position.set(x, (AT_Y0 + 3) / 2, 0);
    W.add(post);
  }
  const rockets = {}, pads = {}, tags = {}, padLights = [];
  sim.pids.forEach((pid, i) => {
    const color = players[pid]?.color ?? '#ffffff';
    const r = makeRocket(color);
    r.scale.setScalar(ROCKET_S);
    W.add(r);
    rockets[pid] = r;
    const pad = new THREE.Group();
    const top = new THREE.Mesh(new THREE.BoxGeometry(1, 0.2, 1.8), mat('#ffd23f', { emissive: '#ffb400', emissiveIntensity: 0.25 }));
    top.position.y = PAD_Y - 0.1;
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.8, PAD_Y, 1.2), mat('#5c677d'));
    base.position.y = PAD_Y / 2 - 0.2;
    pad.add(top, base);
    for (const s of [-1, 1]) {
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: '#ff5a5f' }));
      l.position.set(s * 0.5, PAD_Y + 0.05, 0.9);
      pad.add(l);
      padLights.push(l);
    }
    W.add(pad);
    pads[pid] = { pad, top };
    tags[pid] = { key: '', s: null };
  });
  // Mangas de viento en los extremos
  const socks = [];
  for (const s of [-1, 1]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3, 6), mat('#ffffff'));
    pole.position.set(s * (span / 2 + 1.5), 1.5, 0);
    const sock = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.4, 8, 1, true), mat('#ff8c42', { side: THREE.DoubleSide }));
    sock.position.set(s * (span / 2 + 1.5), 2.8, 0);
    W.add(pole, sock);
    socks.push(sock);
  }
  // Panel propio: combustible y velocidad
  const panel = document.createElement('div');
  panel.className = 'panel-cohete';
  panel.innerHTML = '<div class="pc-fila">⛽ <div class="pc-barra"><div class="pc-fuel"></div></div></div><div class="pc-vel"></div>';
  ctx.ui.layer.appendChild(panel);
  const fuelEl = panel.querySelector('.pc-fuel'), velEl = panel.querySelector('.pc-vel');
  const me = sim.P[selfPid];
  panel.hidden = !me;

  const dist = Math.max(29, span * 1.05);
  gfx.camPos.set(0, AT_Y0 * 0.42, dist);
  gfx.camLook.set(0, AT_Y0 * 0.42, 0);
  let promptT = 0;
  let time = 0, lastPh = -1, lastRi = -1, lastVel = '';

  function setTag(pid, text, color) {
    const t = tags[pid];
    if (t.key === text + color) return;
    t.key = text + color;
    if (t.s) { W.remove(t.s); t.s.material.map.dispose(); t.s.material.dispose(); t.s = null; }
    if (!text) return;
    t.s = makeLabel(text, color);
    t.s.scale.set(3.6, 0.9, 1);
    W.add(t.s);
  }

  function update(dt) {
    time += dt;
    const R = sim.round;
    const w = sim.ph === PH.FLY ? windAt(R, sim.phT) : 0;
    sim.pids.forEach((pid, i) => {
      const p = sim.P[pid], r = rockets[pid];
      const lx = laneX(i, n);
      pads[pid].pad.position.set(lx + R.pad, 0, 0);
      pads[pid].top.scale.x = (R.half * 2) / 1;
      r.visible = p.active && p.st !== ST.CRASH;
      r.position.set(lx + Math.max(-AT_HALF, Math.min(AT_HALF, p.x)), Math.max(0, p.y) + PAD_Y, 0);
      r.rotation.z = p.st === ST.FLY ? -Math.max(-0.35, Math.min(0.35, p.vx * 0.12)) : p.st === ST.OFF ? 0.25 : 0;
      const { flame, core } = r.userData;
      const on = p.thr > 0 && p.st === ST.FLY;
      flame.visible = core.visible = on;
      if (on) { const k = 0.8 + Math.random() * 0.5; flame.scale.set(1, k, 1); core.scale.set(1, k, 1); }
      const name = players[pid]?.name ?? '?';
      const color = players[pid]?.color ?? '#ffffff';
      if (p.st === ST.FLY) setTag(pid, pid === selfPid ? `▼ ${name}` : name, color);
      else if (p.st === ST.LANDED) setTag(pid, `+${p.last}`, '#3ec300');
      else if (p.st === ST.OFF) setTag(pid, '+1 (fuera)', '#ffd23f');
      else if (p.st === ST.CRASH) setTag(pid, '💥 0', '#ff5a5f');
      else setTag(pid, '⌛ 0', '#ff5a5f');
      const t = tags[pid].s;
      if (t) t.position.set(r.position.x, r.position.y + 3.9, 0);
    });
    padLights.forEach((l, i) => { l.visible = Math.sin(time * 6 + i) > 0; });
    socks.forEach((s, i) => { s.rotation.z = (i ? 1 : 1) * (Math.PI / 2) * -Math.sign(w || 1) * Math.min(1, Math.abs(w) / 1.5 + 0.15); s.position.x = (i ? 1 : -1) * (span / 2 + 1.5) + Math.sign(w) * 0.6; });
    if (me) {
      fuelEl.style.width = (me.fuel / FUEL) * 100 + '%';
      fuelEl.classList.toggle('pc-poco', me.fuel < 1.5);
      const vy = Math.abs(me.vy);
      const txt = me.st === ST.FLY ? `${me.vy < 0 ? '⬇️' : '⬆️'} ${vy.toFixed(1)} m/s ${vy > SAFE_VY ? '⚠️' : '✅'}` : '';
      if (txt !== lastVel) { lastVel = txt; velEl.textContent = txt; velEl.classList.toggle('pc-mal', vy > SAFE_VY); }
      // Cámara: sigue algo al propio cohete si hay muchos jugadores
      if (n > 4) {
        const lx = laneX(me.i, n) + me.x;
        gfx.setCamera(new THREE.Vector3(lx * 0.6, AT_Y0 * 0.42, dist * 0.75), new THREE.Vector3(lx * 0.6, AT_Y0 * 0.42, 0), Math.min(1, dt * 2));
      }
    }
    if (promptT > 0 && (promptT -= dt) <= 0) ctx.ui.prompt('');
    if (sim.ph !== lastPh || sim.ri !== lastRi) {
      lastPh = sim.ph; lastRi = sim.ri;
      promptT = 2.5;
      if (sim.ph === PH.FLY) {
        ctx.ui.prompt(R.wind ? `💨 Viento hacia la ${R.wind > 0 ? 'derecha' : 'izquierda'}` : '¡Pósate suave en la plataforma!');
        if (sim.ri > 0) ctx.ui.big(`Ronda ${sim.ri + 1}`, '#ffffff');
      } else {
        const best = sim.pids.slice().sort((a, b) => sim.P[b].last - sim.P[a].last)[0];
        ctx.ui.prompt(sim.P[best]?.last ? `¡Mejor aterrizaje: ${players[best]?.name ?? '?'}!` : 'Nadie se posó…');
      }
    }
    for (const f of sim.fx) {
      const p = sim.P[f.pid];
      const i = sim.pids.indexOf(f.pid);
      const pos = p ? new THREE.Vector3(laneX(i, n) + p.x, 0.4, 0) : null;
      if (f.k === 'land') {
        if (pos) gfx.burst(pos, f.st === ST.LANDED ? '#ffffff' : '#d1603d', 10, 3, 0.5);
        if (f.pid === selfPid) {
          ctx.sfx(f.st === ST.LANDED ? 'fanfare' : 'bump');
          ctx.ui.big(f.st === ST.LANDED ? `¡+${f.pts}!` : 'Fuera… +1', f.st === ST.LANDED ? '#3ec300' : '#ffd23f');
          if (f.st === ST.LANDED && f.pts >= 10) gfx.confetti(50);
          ctx.sendAction({ k: 'land', ri: sim.ri, st: f.st, pts: f.pts, vy: f.vy, t: p.landT });
        }
      }
      if (f.k === 'crash') {
        if (pos) { gfx.burst(pos.setY(0.8), '#ff8c00', 26, 7); gfx.burst(pos, '#555555', 12, 4, 1); }
        ctx.sfx('boom');
        if (f.pid === selfPid) {
          gfx.shake(0.6); ctx.rumble(300, 1); ctx.ui.big('¡CATAPUM!', '#ff5a5f');
          ctx.sendAction({ k: 'land', ri: sim.ri, st: ST.CRASH, pts: 0, vy: f.vy, t: p.landT });
        }
      }
      if (f.k === 'lost' && f.pid === selfPid) { ctx.sfx('bad'); ctx.ui.big('¡Sin tiempo!', '#ff5a5f'); }
    }
    sim.fx.length = 0;
  }
  return { update, dispose() { panel.remove(); ctx.ui.prompt(''); } };
}

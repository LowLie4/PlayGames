// Vista de Torre de cajas: una obra con una plataforma, la torre de cajas (del color de quien la puso)
// y una grúa amarilla que pasea la caja del turno. La cámara sube con la torre. Si se derrumba, las
// cajas caen dando vueltas hacia el lado al que se inclinaban.
import { THREE, mat, makeLabel } from '../render.js';
import { PH, BASE_W, BOX_H, AMP } from './torre.js';

const DEPTH = 1.4;
const DROP_T = 0.45; // lo que tarda la caja en llegar a la torre

function makeBox(w, color) {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, BOX_H * 0.96, DEPTH), mat(color));
  b.castShadow = true;
  b.receiveShadow = true;
  g.add(b);
  // Cinta de embalar
  const tape = new THREE.Mesh(new THREE.BoxGeometry(0.22, BOX_H * 0.97, DEPTH + 0.02), mat('#f1e3c8'));
  g.add(tape);
  return g;
}

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 40), mat('#c2b280'));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.4;
  ground.receiveShadow = true;
  W.add(ground);
  // Plataforma con rayas de obra
  const base = new THREE.Mesh(new THREE.BoxGeometry(BASE_W, 0.4, DEPTH + 0.4), mat('#3d405b'));
  base.position.y = -0.2;
  W.add(base);
  for (let i = 0; i < 8; i++) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(BASE_W / 8, 0.12, 0.02), mat(i % 2 ? '#24203f' : '#ffd23f'));
    st.position.set(-BASE_W / 2 + (i + 0.5) * (BASE_W / 8), -0.12, (DEPTH + 0.4) / 2 + 0.01);
    W.add(st);
  }
  // Conos y vallas de ambiente
  for (const [x, z] of [[-5.5, 2], [5.8, 1.6], [-7, -2.5], [7.5, -3]]) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.8, 12), mat('#ff8c42'));
    cone.position.set(x, 0, z);
    W.add(cone);
  }
  // Grúa: mástil a la derecha, pluma horizontal, carro y cable
  const crane = new THREE.Group();
  W.add(crane);
  const yellow = mat('#ffb703');
  const mast = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1, 0.5), yellow);
  mast.position.x = AMP + 3.2;
  crane.add(mast);
  const jib = new THREE.Mesh(new THREE.BoxGeometry(2 * AMP + 7, 0.35, 0.45), yellow);
  jib.position.x = 1.2;
  crane.add(jib);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1, 0.8, 0.9), mat('#219ebc'));
  cabin.position.set(AMP + 3.2, -0.5, 0.5);
  crane.add(cabin);
  const trolley = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.25, 0.6), mat('#3d405b'));
  crane.add(trolley);
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 6), mat('#24203f'));
  crane.add(cable);

  // Torre
  const towerG = new THREE.Group();
  W.add(towerG);
  let towerKey = '';
  const towerMeshes = [];
  const colorOf = (pid) => players[pid]?.color ?? '#ffffff';
  function syncTower() {
    const key = sim.tower.map((b) => `${b.x},${b.w},${b.pid}`).join(';');
    if (key === towerKey) return;
    towerKey = key;
    towerG.clear();
    towerMeshes.length = 0;
    sim.tower.forEach((b, i) => {
      const m = makeBox(b.w, colorOf(b.pid));
      m.position.set(b.x, i * BOX_H + BOX_H / 2, 0);
      towerG.add(m);
      towerMeshes.push(m);
    });
  }
  // Caja colgando / cayendo y cajas que se derrumban
  let hang = null, hangKey = '';
  function setHang(w, pid) {
    const key = `${sim.ti}`;
    if (key === hangKey) return;
    hangKey = key;
    if (hang) W.remove(hang);
    hang = makeBox(w, colorOf(pid));
    W.add(hang);
  }
  let falling = [], crashDir = 1; // {m, x0, y0, dir, delay}
  function startCrash(last) {
    for (const f of falling) W.remove(f.m);
    falling = [];
    if (!last || last.from < 0) return;
    const sup = last.from === 0 ? { x: 0 } : sim.tower[last.from - 1] ?? { x: 0 };
    let m = 0, mx = 0;
    for (const b of last.fallen) { m += b.w; mx += b.w * b.x; }
    const dir = mx / m >= sup.x ? 1 : -1;
    crashDir = dir;
    last.fallen.forEach((b, k) => {
      if (k === last.fallen.length - 1) return; // la caja nueva ya cae colgada
      const mesh = makeBox(b.w, colorOf(b.pid));
      const y0 = (last.from + k) * BOX_H + BOX_H / 2;
      mesh.position.set(b.x, y0, 0);
      W.add(mesh);
      falling.push({ m: mesh, x0: b.x, y0, dir, delay: DROP_T + k * 0.05, spin: 1 + k * 0.15 });
    });
  }

  // Banner de turno (mismo estilo que Parejas)
  const bar = document.createElement('div');
  bar.className = 'parejas-turno';
  bar.innerHTML = '<span class="pt-nombre"></span><span class="pt-tiempo"><i></i></span>';
  ctx.ui.layer.appendChild(bar);
  const barName = bar.querySelector('.pt-nombre'), barFill = bar.querySelector('i');

  let heightTag = null, heightKey = -1;
  let time = 0, lastPrompt = null, barKey = '', camY = 1.5, lastDropTi = -1;

  function drop() {
    if (sim.ph !== PH.AIM || sim.turnPid !== selfPid || !sim.P[selfPid]?.active) return;
    ctx.sendAction({ k: 'drop', ti: sim.ti, u: sim.phT });
  }

  function update(dt, inp = {}, playing) {
    time += dt;
    if (playing && inp.aPress) drop();
    syncTower();
    const turn = sim.turn, tp = sim.turnPid;
    const last = sim.last;
    const H = sim.tower.length * BOX_H;
    // Durante la caída la torre aún no "tiene" la caja nueva (si aguantó, es la de arriba)
    const falling0 = sim.ph === PH.FALL && last && sim.phT < DROP_T;
    const hiddenTop = sim.ph === PH.FALL && last && last.from < 0 && sim.phT < DROP_T;
    towerMeshes.forEach((m, i) => { m.visible = !(hiddenTop && i === towerMeshes.length - 1); });
    const baseH = sim.ph === PH.FALL && last ? (last.from < 0 ? H - BOX_H : (last.from + last.fallen.length - 1) * BOX_H) : H;
    const jibY = baseH + 3.4;
    crane.position.y = 0;
    mast.scale.y = jibY + 0.4;
    mast.position.y = (jibY + 0.4) / 2 - 0.4;
    jib.position.y = jibY;
    cabin.position.y = jibY - 0.6;
    // Caja del turno
    if (sim.ph === PH.AIM) {
      setHang(turn.w, tp);
      const x = sim.crane();
      hang.position.set(x, jibY - 1.6, 0);
      hang.rotation.set(0, 0, Math.sin(time * 3) * 0.03);
      hang.visible = sim.P[tp]?.active !== false;
    } else if (last) {
      setHang(last.w, last.pid);
      const k = Math.min(1, sim.phT / DROP_T);
      const yTop = baseH + BOX_H / 2;
      const y0 = jibY - 1.6;
      if (last.from === sim.tower.length + 0 && last.from >= 0 && last.fallen.length === 1) {
        // Solo cae la nueva: aterriza en falso y resbala por el lado
        const sup = sim.tower[sim.tower.length - 1] ?? { x: 0, w: BASE_W };
        const dir = last.x >= sup.x ? 1 : -1;
        const after = Math.max(0, sim.phT - DROP_T);
        hang.position.set(last.x + dir * after * 2.2, k < 1 ? y0 + (yTop - y0) * k * k : yTop - after * after * 9, 0);
        hang.rotation.z = -dir * Math.min(2.5, after * 4);
      } else if (last.from >= 0) {
        const after = Math.max(0, sim.phT - DROP_T);
        hang.position.set(last.x + crashDir * after * 2, k < 1 ? y0 + (yTop - y0) * k * k : yTop - after * after * 7, 0);
        hang.rotation.z = -crashDir * Math.min(2.5, after * 3.5);
      } else {
        hang.position.set(last.x, y0 + (yTop - y0) * k * k, 0);
        hang.rotation.z = 0;
      }
      hang.visible = falling0 || last.from >= 0;
    }
    trolley.position.set(hang ? hang.position.x : 0, jibY - 0.3, 0);
    if (sim.ph === PH.AIM && hang) {
      cable.visible = true;
      const len = 1.6 - BOX_H / 2 - 0.3;
      cable.scale.y = len;
      cable.position.set(hang.position.x, jibY - 0.3 - len / 2, 0);
    } else cable.visible = false;
    // Derrumbe
    for (const f of falling) {
      const a = Math.max(0, sim.phT - f.delay);
      f.m.position.x = f.x0 + f.dir * a * 2.4 * f.spin;
      f.m.position.y = f.y0 - a * a * 8;
      f.m.rotation.z = -f.dir * Math.min(3, a * 3 * f.spin);
      f.m.visible = f.m.position.y > -3;
    }
    // Altura
    if (heightKey !== sim.tower.length) {
      heightKey = sim.tower.length;
      if (heightTag) { W.remove(heightTag); heightTag.material.map.dispose(); heightTag.material.dispose(); }
      heightTag = makeLabel(`📏 ${sim.tower.length}`, '#ffd23f');
      heightTag.position.set(-AMP - 1.8, Math.max(0.6, H), 0);
      W.add(heightTag);
    }
    // Cámara: sube con la torre
    camY += (Math.max(1.6, baseH + 0.8) - camY) * Math.min(1, dt * 2.5);
    gfx.camPos.set(0, camY + 2.8, 11.5 + Math.min(4, baseH * 0.2));
    gfx.camLook.set(0, camY - 0.9, 0);

    // Banner
    const left = Math.max(0, 5.5 - sim.phT);
    const name = players[tp]?.name ?? '?';
    const bk = `${sim.ti}|${sim.ph}`;
    if (bk !== barKey) {
      barKey = bk;
      barName.textContent = tp === selfPid ? '¡Tu turno!' : `Turno de ${name}`;
      bar.style.setProperty('--c', colorOf(tp));
      bar.classList.toggle('mio', tp === selfPid);
    }
    barFill.style.width = `${sim.ph === PH.AIM ? (left / 5.5) * 100 : 0}%`;
    bar.classList.toggle('prisa', sim.ph === PH.AIM && left < 2);

    let pr = '';
    if (sim.ph === PH.AIM) pr = tp === selfPid ? '[A] para soltar la caja' : `${name} va a soltar su caja…`;
    if (pr !== lastPrompt) { lastPrompt = pr; ctx.ui.prompt(pr); }

    for (const f of sim.fx) {
      if (f.k === 'drop' && lastDropTi !== sim.ti) {
        lastDropTi = sim.ti;
        hangKey = '';
        setHang(f.w, f.pid);
        startCrash(sim.last);
        ctx.sfx('whoosh');
        const who = players[f.pid]?.name ?? '?';
        setTimeout(() => {
          if (f.from < 0) {
            ctx.sfx(f.pts > 1 ? 'good' : 'bump');
            gfx.burst(new THREE.Vector3(f.x, sim.tower.length * BOX_H, 0.8), '#ffffff', 8, 2, 0.4);
            if (f.pts > 1) {
              if (f.pid === selfPid) ctx.ui.big('¡CLAVADA!', '#ffd23f');
              else ctx.ui.toast(`¡${who} la clavó! +${f.pts}`);
            }
          } else {
            ctx.sfx(f.pts <= -3 ? 'smash' : 'fall');
            gfx.shake(f.pts <= -3 ? 0.5 : 0.2);
            if (f.pid === selfPid) { ctx.ui.big(f.pts <= -3 ? '¡DERRUMBE!' : '¡Se cayó!', '#ff5a5f'); ctx.rumble(200, 0.8); }
            else ctx.ui.toast(f.pts <= -3 ? `💥 ${who} ha derribado ${f.fallen.length} cajas` : `${who} ha tirado su caja`);
          }
        }, DROP_T * 1000);
      } else if (f.k === 'turn' && f.pid === selfPid) { ctx.sfx('pop'); ctx.rumble(60, 0.3); }
    }
    sim.fx.length = 0;
  }

  return { update, onTap: () => drop(), dispose() { bar.remove(); ctx.ui.prompt(''); for (const f of falling) W.remove(f.m); } };
}

// Vista de Suelo de colores: una rejilla de baldosas flotando sobre el vacío. Al acabar el tiempo,
// las baldosas que no son del color pedido se hunden y quien estaba encima cae.
import { THREE, makeAvatars, animateAnimal } from '../render.js';
import { SC_N, SC_TILE, SC_HALF, COLORS, PH, tileCenter, callTime } from './suelocolor.js';

const TILE_H = 0.5;

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const total = SC_N * SC_N;
  // Vacío: niebla oscura abajo y unas "estrellas" para dar profundidad
  const abyss = new THREE.Mesh(new THREE.CircleGeometry(80, 32), new THREE.MeshBasicMaterial({ color: '#1b1435' }));
  abyss.rotation.x = -Math.PI / 2;
  abyss.position.y = -30;
  W.add(abyss);
  const starGeo = new THREE.BufferGeometry();
  const sp = [];
  for (let i = 0; i < 160; i++) {
    const a = (i * 2.399) % (Math.PI * 2), r = 10 + ((i * 37) % 40);
    sp.push(Math.cos(a) * r, -8 - ((i * 13) % 20), Math.sin(a) * r);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  W.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: '#ffffff', size: 0.25 })));
  // Marco del suelo
  const frameMat = new THREE.MeshStandardMaterial({ color: '#3a3355', roughness: 0.8, flatShading: true });
  for (const s of [-1, 1]) {
    const a = new THREE.Mesh(new THREE.BoxGeometry(SC_HALF * 2 + 0.6, 0.6, 0.3), frameMat);
    a.position.set(0, -TILE_H / 2 - 0.05, s * (SC_HALF + 0.15));
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.6, SC_HALF * 2 + 0.6), frameMat);
    b.position.set(s * (SC_HALF + 0.15), -TILE_H / 2 - 0.05, 0);
    W.add(a, b);
  }
  // Baldosas: una malla instanciada con color por baldosa (material propio, no compartido)
  const tileGeo = new THREE.BoxGeometry(SC_TILE - 0.08, TILE_H, SC_TILE - 0.08);
  const tileMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.55, flatShading: true });
  const tiles = new THREE.InstancedMesh(tileGeo, tileMat, total);
  tiles.receiveShadow = true;
  W.add(tiles);
  const tileY = new Float32Array(total); // desplazamiento vertical de cada baldosa
  const tileV = new Float32Array(total);
  const m4 = new THREE.Matrix4(), col = new THREE.Color(), grey = new THREE.Color('#5d5870');
  const palette = COLORS.map((c) => new THREE.Color(c.hex));

  const avatars = makeAvatars(players, sim.pids);
  for (const pid of sim.pids) W.add(avatars[pid]);
  const fallen = new Set();
  let time = 0;
  let shownRound = -1;

  function paintTiles() {
    const cur = sim.cur;
    const showing = sim.ph !== PH.READY;
    const left = sim.left;
    for (let k = 0; k < total; k++) {
      const good = cur.tiles[k] === cur.target;
      col.copy(showing ? palette[cur.tiles[k]] : grey);
      // En el último segundo, las baldosas malas parpadean como aviso
      if (sim.ph === PH.CALL && !good && left < 1 && Math.sin(time * 26) > 0) col.multiplyScalar(0.55);
      if (sim.ph === PH.DROP && good) col.lerp(new THREE.Color('#ffffff'), 0.15 + Math.sin(time * 10) * 0.1);
      tiles.setColorAt(k, col);
    }
    tiles.instanceColor.needsUpdate = true;
  }

  function update(dt) {
    time += dt;
    const cur = sim.cur;
    if (shownRound !== sim.round && sim.ph === PH.CALL) shownRound = sim.round;
    // Baldosas: las malas caen en DROP y suben en RESET
    for (let k = 0; k < total; k++) {
      const good = cur.tiles[k] === cur.target;
      if (sim.ph === PH.DROP && !good) { tileV[k] += 30 * dt; tileY[k] = Math.max(-25, tileY[k] - tileV[k] * dt); }
      else { if (tileY[k] < -5) tileY[k] = -5; tileV[k] = 0; tileY[k] += (0 - tileY[k]) * Math.min(1, dt * 11); }
      let shake = 0;
      if (sim.ph === PH.CALL && !good && sim.left < 0.6) shake = Math.sin(time * 40 + k) * 0.05;
      const c = tileCenter(k);
      m4.makeTranslation(c.x + shake, -TILE_H / 2 + tileY[k], c.z);
      tiles.setMatrixAt(k, m4);
    }
    tiles.instanceMatrix.needsUpdate = true;
    paintTiles();
    // Avatares
    for (const pid of sim.pids) {
      const p = sim.P[pid], a = avatars[pid];
      a.visible = (p.connected || !p.alive) && p.y > -25;
      a.position.set(p.x, p.y, p.z);
      a.rotation.set(0, p.face, 0);
      if (p.alive) {
        fallen.delete(pid);
        animateAnimal(a, time, { speed: Math.hypot(p.vx, p.vz) });
        a.userData.parts.body.scale.setScalar(p.dashT > 0 ? 1.15 : 1);
      } else {
        a.rotation.x = Math.min(1.2, -p.y * 0.2);
        animateAnimal(a, time, { sad: true, air: true });
      }
    }
    // Aviso en grande y cuenta atrás
    if (sim.ph === PH.CALL) {
      const c = COLORS[cur.target];
      ctx.ui.prompt(`${c.emoji} ¡${c.name}! · ${sim.left.toFixed(1)} s`);
    } else if (sim.ph === PH.READY) ctx.ui.prompt('Atento al color… ¡súbete a una baldosa de ese color!');
    else ctx.ui.prompt('');
    for (const f of sim.fx) {
      if (f.k === 'call') {
        const c = COLORS[f.target];
        ctx.ui.big(`¡${c.name}!`, c.hex);
        ctx.sfx(callTime(f.round) < 1.8 ? 'go' : 'pick');
      }
      if (f.k === 'drop') { ctx.sfx('whoosh'); gfx.shake(0.25); }
      if (f.k === 'reset') ctx.sfx('swap');
      if (f.k === 'dash') ctx.sfx('dash');
      if (f.k === 'bump') ctx.sfx('bump');
      if (f.k === 'smash') {
        ctx.sfx('smash');
        gfx.burst(new THREE.Vector3(f.x, 0.8, f.z), '#ffffff', 10, 4);
        if (f.pid === selfPid) ctx.rumble(80, 0.6);
      }
      if (f.k === 'fall' && !fallen.has(f.pid)) {
        fallen.add(f.pid);
        ctx.sfx('fall');
        if (f.pid === selfPid) { ctx.ui.big('¡AL VACÍO!', '#ff5a5f'); ctx.rumble(200, 1); }
        else ctx.ui.toast(`${players[f.pid]?.name ?? '?'} cayó`);
      }
      if (f.k === 'win') { ctx.sfx('fanfare'); ctx.ui.big(f.pid === selfPid ? '¡ÚLTIMO EN PIE!' : `¡Gana ${players[f.pid]?.name ?? '?'}!`, '#ffd23f'); }
    }
    sim.fx.length = 0;
    // Cámara: vista general algo inclinada, sigue un poco al jugador propio
    const me = sim.P[selfPid];
    const fx = me && me.alive ? me.x * 0.25 : 0, fz = me && me.alive ? me.z * 0.2 : 0;
    gfx.setCamera(new THREE.Vector3(fx, 13.5, 11.5 + fz), new THREE.Vector3(fx * 0.8, 0, 0.6 + fz * 0.8), Math.min(1, dt * 3));
  }
  // Colores iniciales (antes del primer fotograma)
  for (let k = 0; k < total; k++) tiles.setColorAt(k, grey);
  gfx.camPos.set(0, 13.5, 11.5);
  gfx.camLook.set(0, 0, 0.6);
  return { update, dispose() { ctx.ui.prompt(''); } };
}

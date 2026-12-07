// Vista de Pintura: tablero de baldosas que cambian al color de quien las pisa.
import { THREE, mat, makeAvatars, animateAnimal } from '../render.js';
import { PI_G, PI_CELL, PI_HALF, cellCenter } from './pintura.js';

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 32), mat('#bde0fe'));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.4;
  W.add(ground);
  const base = new THREE.Mesh(new THREE.BoxGeometry(PI_HALF * 2 + 0.8, 0.5, PI_HALF * 2 + 0.8), mat('#ffffff'));
  base.position.y = -0.3;
  base.receiveShadow = true;
  W.add(base);
  const N = PI_G * PI_G;
  const tiles = new THREE.InstancedMesh(new THREE.BoxGeometry(PI_CELL * 0.94, 0.12, PI_CELL * 0.94), new THREE.MeshStandardMaterial({ roughness: 0.6 }), N);
  tiles.receiveShadow = true;
  const m4 = new THREE.Matrix4();
  for (let c = 0; c < N; c++) {
    const [x, z] = cellCenter(c);
    m4.makeTranslation(x, 0, z);
    tiles.setMatrixAt(c, m4);
  }
  const EMPTY = new THREE.Color('#ece6da');
  const cols = sim.pids.map((pid) => new THREE.Color(players[pid]?.color ?? '#999'));
  for (let c = 0; c < N; c++) tiles.setColorAt(c, EMPTY);
  W.add(tiles);
  const shown = new Uint8Array(N);
  const pulse = new Float32Array(N);

  // Botes de pintura
  const bucketMeshes = sim.buckets.map(() => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.35, 0.7, 16), mat('#ffffff'));
    const paint = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 16), mat('#f15bb5'));
    paint.position.y = 0.36;
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.04, 6, 16, Math.PI), mat('#24203f'));
    handle.position.y = 0.35;
    g.add(body, paint, handle);
    g.visible = false;
    W.add(g);
    return { g, paint };
  });
  const rainbow = ['#f15bb5', '#00a6ed', '#ffb400', '#3ec300', '#9b5de5'];

  const avatars = makeAvatars(players, sim.pids);
  for (const pid of sim.pids) W.add(avatars[pid]);
  let time = 0;
  gfx.camPos.set(0, 17, 12.5);
  gfx.camLook.set(0, 0, 1);

  function update(dt) {
    time += dt;
    let changed = false;
    if (sim.dirty) {
      sim.dirty = false;
      for (let c = 0; c < N; c++) {
        if (shown[c] === sim.grid[c]) continue;
        shown[c] = sim.grid[c];
        tiles.setColorAt(c, shown[c] ? cols[shown[c] - 1] : EMPTY);
        pulse[c] = 1;
        changed = true;
      }
    }
    // Las baldosas recién pintadas saltan un poco
    let moved = false;
    for (let c = 0; c < N; c++) {
      if (pulse[c] <= 0) continue;
      pulse[c] = Math.max(0, pulse[c] - dt * 4);
      const [x, z] = cellCenter(c);
      m4.makeTranslation(x, Math.sin(pulse[c] * Math.PI) * 0.18, z);
      tiles.setMatrixAt(c, m4);
      moved = true;
    }
    if (changed) tiles.instanceColor.needsUpdate = true;
    if (moved) tiles.instanceMatrix.needsUpdate = true;
    sim.buckets.forEach((b, i) => {
      const m = bucketMeshes[i];
      m.g.visible = b.taken < 0 && sim.t >= b.t && sim.t < b.t + 6;
      if (!m.g.visible) return;
      m.g.position.set(b.x, 0.45 + Math.sin(time * 4) * 0.15, b.z);
      m.g.rotation.y = time * 2;
      m.paint.material = mat(rainbow[Math.floor(time * 4) % rainbow.length]);
    });
    for (const pid of sim.pids) {
      const p = sim.P[pid], a = avatars[pid];
      a.visible = p.connected;
      a.position.set(p.x, 0.06, p.z);
      a.rotation.y = p.face;
      animateAnimal(a, time, { speed: Math.hypot(p.vx, p.vz) });
    }
    for (const f of sim.fx) {
      const color = players[f.pid]?.color ?? '#fff';
      if (f.k === 'splash' || f.k === 'bucket') {
        gfx.burst(new THREE.Vector3(f.x, 0.6, f.z), color, f.k === 'bucket' ? 30 : 16, f.k === 'bucket' ? 7 : 5);
        ctx.sfx('splash');
        if (f.pid === selfPid) { gfx.shake(0.2); if (f.k === 'bucket') ctx.ui.big('¡BOTE!', color); }
      }
    }
    sim.fx.length = 0;
  }
  return { update, dispose() {} };
}

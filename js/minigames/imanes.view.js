// Vista de Imanes: plataforma de roca flotando entre nubes; cada jugador lleva un aro rojo (+) o azul (−)
// y entre imanes cercanos se ven las líneas del campo (blancas si se repelen, moradas si se atraen).
import { THREE, mat, makeAvatars, animateAnimal } from '../render.js';
import { platRadius, magForce, MAG_RANGE } from './imanes.js';

const RED = new THREE.Color('#ff4b4b'), BLUE = new THREE.Color('#3b8cff');
const REPEL = new THREE.Color('#ffffff'), ATTRACT = new THREE.Color('#c77dff');
const MAX_PAIRS = 40, SEG = 8; // segmentos por línea de campo

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  // Nubes por debajo para que se note el vacío
  for (let i = 0; i < 18; i++) {
    const a = i * 2.4, r = 10 + (i % 5) * 6;
    const cloud = new THREE.Mesh(new THREE.SphereGeometry(2 + (i % 3), 8, 6), mat('#ffffff', { roughness: 1 }));
    cloud.scale.set(1.8, 0.6, 1.2);
    cloud.position.set(Math.cos(a) * r, -6 - (i % 4) * 2.5, Math.sin(a) * r);
    W.add(cloud);
  }
  // Plataforma: cara superior metálica + roca colgando; se escala con el radio
  const plat = new THREE.Group();
  const topM = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.4, 40), mat('#9aa5b8', { metalness: 0.5, roughness: 0.4 }));
  topM.position.y = -0.2;
  topM.receiveShadow = true;
  // Roca colgante: cono con la base pegada bajo la plataforma y la punta hacia abajo
  const rockGeo = new THREE.ConeGeometry(0.97, 1, 9);
  rockGeo.rotateX(Math.PI);
  rockGeo.translate(0, -0.5, 0);
  const rock = new THREE.Mesh(rockGeo, mat('#6b5b4e'));
  rock.position.y = -0.4;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.018, 6, 64), mat('#ffd23f', { emissive: '#ffb400', emissiveIntensity: 0.5 }));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.01;
  // Dibujo central: polos + y − en el suelo
  const disk = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.34, 32), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35 }));
  disk.rotation.x = -Math.PI / 2;
  disk.position.y = 0.02;
  plat.add(topM, rock, rim, disk);
  W.add(plat);

  const avatars = makeAvatars(players, sim.pids);
  const rings = {}, orbs = {};
  for (const pid of sim.pids) {
    W.add(avatars[pid]);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.07, 6, 28), new THREE.MeshStandardMaterial({ color: RED, emissive: RED, emissiveIntensity: 0.6 }));
    ring.rotation.x = Math.PI / 2;
    W.add(ring);
    rings[pid] = ring;
    // Bolita con el polo encima de la cabeza
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshStandardMaterial({ color: RED, emissive: RED, emissiveIntensity: 0.8 }));
    W.add(orb);
    orbs[pid] = orb;
  }

  // Líneas de campo: segmentos con colores por vértice, rehechos cada fotograma
  const lineGeo = new THREE.BufferGeometry();
  const lpos = new Float32Array(MAX_PAIRS * SEG * 2 * 3), lcol = new Float32Array(MAX_PAIRS * SEG * 2 * 3);
  lineGeo.setAttribute('position', new THREE.BufferAttribute(lpos, 3));
  lineGeo.setAttribute('color', new THREE.BufferAttribute(lcol, 3));
  const lines = new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85 }));
  lines.frustumCulled = false;
  W.add(lines);

  let time = 0, hint = 4;
  ctx.ui.prompt('[A] cambia tu polo: iguales se repelen, distintos se atraen');

  function update(dt) {
    time += dt;
    if (hint > 0 && (hint -= dt) <= 0) ctx.ui.prompt('');
    const R = platRadius(sim.t);
    plat.scale.set(R, 1, R);
    rock.scale.set(1, 1 + R * 0.6, 1);
    rim.material.emissiveIntensity = R < 4 ? 0.5 + Math.abs(Math.sin(time * 6)) * 0.6 : 0.5;
    plat.position.y = Math.sin(time * 0.8) * 0.05;

    for (const pid of sim.pids) {
      const p = sim.P[pid], a = avatars[pid], ring = rings[pid], orb = orbs[pid];
      const vis = p.connected || p.alive;
      a.visible = ring.visible = orb.visible = vis && p.y > -7;
      const y = p.alive ? 0 : p.y;
      a.position.set(p.x, y, p.z);
      if (p.alive && Math.hypot(p.vx, p.vz) > 0.4) p.face = Math.atan2(p.vx, p.vz);
      a.rotation.set(0, p.face, 0);
      animateAnimal(a, time, { speed: p.alive ? Math.hypot(p.vx, p.vz) : 0, air: !p.alive, sad: !p.alive });
      const c = p.pol > 0 ? RED : BLUE;
      ring.material.color.copy(c); ring.material.emissive.copy(c);
      orb.material.color.copy(c); orb.material.emissive.copy(c);
      const pulse = p.flipCd > 0 ? 1 + p.flipCd * 0.8 : 1;
      ring.scale.setScalar(pulse * (1 + Math.sin(time * 5 + pid) * 0.04));
      ring.position.set(p.x, y + 0.08, p.z);
      orb.position.set(p.x, y + 1.85 + Math.sin(time * 3 + pid) * 0.06, p.z);
      ring.material.emissiveIntensity = pid === selfPid ? 1 : 0.55;
    }

    // Líneas de campo entre imanes cercanos (ondulan; más brillantes cuanto más fuerza)
    let k = 0;
    const alive = sim.pids.map((pid) => sim.P[pid]).filter((p) => p.alive);
    for (let i = 0; i < alive.length && k < MAX_PAIRS; i++) {
      for (let j = i + 1; j < alive.length && k < MAX_PAIRS; j++) {
        const a = alive[i], b = alive[j];
        const d = Math.hypot(b.x - a.x, b.z - a.z);
        if (d > MAG_RANGE * 0.65) continue;
        const f = magForce(a.pol, b.pol, d);
        const col = f > 0 ? REPEL : ATTRACT;
        const bright = Math.min(1, Math.abs(f) / 12 + 0.15);
        const nx = -(b.z - a.z) / (d || 1), nz = (b.x - a.x) / (d || 1);
        for (let s = 0; s < SEG; s++) {
          for (let e = 0; e < 2; e++) {
            const u = (s + e) / SEG;
            // Repulsión: zigzag nervioso; atracción: curva suave
            const w = f > 0 ? Math.sin(u * 22 + time * 30) * 0.12 : Math.sin(u * Math.PI) * 0.25 * Math.sin(time * 4 + i);
            const o = (k * SEG + s) * 6 + e * 3;
            lpos[o] = a.x + (b.x - a.x) * u + nx * w;
            lpos[o + 1] = 0.9 + Math.sin(u * Math.PI) * 0.3;
            lpos[o + 2] = a.z + (b.z - a.z) * u + nz * w;
            lcol[o] = col.r * bright; lcol[o + 1] = col.g * bright; lcol[o + 2] = col.b * bright;
          }
        }
        k++;
      }
    }
    lineGeo.setDrawRange(0, k * SEG * 2);
    lineGeo.attributes.position.needsUpdate = true;
    lineGeo.attributes.color.needsUpdate = true;

    for (const f of sim.fx) {
      if (f.k === 'on') { ctx.sfx('go'); ctx.ui.big('🧲 ¡IMANES ACTIVADOS!', '#c77dff'); }
      if (f.k === 'flip') {
        const p = sim.P[f.pid];
        if (f.pid === selfPid) ctx.sfx('swap');
        gfx.burst(new THREE.Vector3(p.x, 0.6, p.z), f.pol > 0 ? '#ff4b4b' : '#3b8cff', 8, 3, 0.4);
      }
      if (f.k === 'zap') {
        ctx.sfx('bump');
        gfx.burst(new THREE.Vector3(f.x, 0.9, f.z), '#fff3a0', 10, 5, 0.4);
        if (f.pid === selfPid) ctx.rumble(90, 0.6);
      }
      if (f.k === 'fall') {
        ctx.sfx('fall');
        if (f.pid === selfPid) { ctx.ui.big('¡AL VACÍO!', '#3b8cff'); ctx.rumble(220, 1); }
        else if (f.by === selfPid) { ctx.ui.big('💥 ¡FUERA!', '#ffd23f'); ctx.sfx('good'); }
        else ctx.ui.toast(`${players[f.pid]?.name ?? '?'} cayó al vacío`);
      }
    }
    sim.fx.length = 0;

    const me = sim.P[selfPid];
    const fx = me && me.alive ? me.x * 0.3 : 0, fz = me && me.alive ? me.z * 0.3 : 0;
    gfx.setCamera(new THREE.Vector3(fx, 11 + R * 0.4, 9 + R * 0.6 + fz), new THREE.Vector3(fx * 0.7, 0, fz * 0.7), Math.min(1, dt * 3));
  }
  gfx.camPos.set(0, 14, 13);
  gfx.camLook.set(0, 0, 0);
  return { update, dispose() { ctx.ui.prompt(''); } };
}

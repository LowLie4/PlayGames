// Vista de Lluvia: plaza redonda; las sombras crecen y del cielo cae de todo.
import { THREE, mat, makeAvatars, animateAnimal, makeLabel } from '../render.js';
import { LL_R, LL_WARN, KINDS } from './lluvia.js';

const FALL = 0.45; // segundos de caída visible

function makeDrop(kind) {
  const g = new THREE.Group();
  if (kind === 0) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.85, 14, 10), mat('#2f9e44'));
    m.scale.set(1, 0.85, 1.15);
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.08, 6, 20), mat('#1b6e2c'));
    stripe.rotation.y = Math.PI / 2;
    g.add(m, stripe);
  } else if (kind === 1) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.45, 0.9), mat('#55606e', { metalness: 0.5 }));
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.4, 0.6), mat('#55606e', { metalness: 0.5 }));
    neck.position.y = 0.4;
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.4, 0.9), mat('#6c7a89', { metalness: 0.5 }));
    top.position.y = 0.8;
    g.add(base, neck, top);
  } else {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(1.7, 0), mat('#8d6e63'));
    m.scale.y = 0.75;
    g.add(m);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

const BURST = ['#ff4d6d', '#8a99a8', '#a1887f'];

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const grass = new THREE.Mesh(new THREE.CircleGeometry(60, 32), mat('#7ccf6a'));
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = -0.3;
  W.add(grass);
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(LL_R, LL_R + 0.3, 0.6, 48), mat('#f4d58d'));
  plaza.position.y = -0.3;
  plaza.receiveShadow = true;
  W.add(plaza);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(LL_R, 0.2, 8, 64), mat('#e09f3e'));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.02;
  W.add(rim);
  const shadowGeo = new THREE.CircleGeometry(1, 28);
  const ringGeo = new THREE.RingGeometry(0.92, 1, 32);
  const live = new Map(); // id → {g, sh, ring}
  const avatars = makeAvatars(players, sim.pids);
  const tags = {};
  for (const pid of sim.pids) { W.add(avatars[pid]); tags[pid] = { key: '', s: null }; }
  let time = 0, lastPrompt = null;
  gfx.camPos.set(0, 15.5, 12);
  gfx.camLook.set(0, 0, 0.6);

  function setTag(pid, text) {
    const t = tags[pid];
    if (t.key === text) return;
    t.key = text;
    if (t.s) { avatars[pid].remove(t.s); t.s.material.map.dispose(); t.s.material.dispose(); }
    if (!text) { t.s = null; return; }
    t.s = makeLabel(text, '#ff5a5f');
    t.s.position.y = 2.9;
    t.s.scale.set(1.6, 0.4, 1);
    avatars[pid].add(t.s);
  }

  function update(dt) {
    time += dt;
    const now = sim.t;
    // Sombras y objetos
    for (const dr of sim.drops) {
      if (dr.t - LL_WARN > now) break;
      if (dr.t - dr.w > now) continue;
      if (now > dr.t + 0.9) {
        const o = live.get(dr.id);
        if (o) { W.remove(o.g, o.sh, o.ring); o.sh.material.dispose(); o.g.traverse((m) => m.geometry?.dispose()); live.delete(dr.id); }
        continue;
      }
      let o = live.get(dr.id);
      const R = KINDS[dr.kind].r;
      if (!o) {
        const sh = new THREE.Mesh(shadowGeo, new THREE.MeshBasicMaterial({ color: '#24203f', transparent: true, opacity: 0.2, depthWrite: false }));
        sh.rotation.x = -Math.PI / 2;
        sh.position.set(dr.x, 0.03, dr.z);
        const ring = new THREE.Mesh(ringGeo, mat('#ff5a5f', { side: THREE.DoubleSide }));
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(dr.x, 0.04, dr.z);
        ring.scale.setScalar(R);
        const g = makeDrop(dr.kind);
        g.visible = false;
        W.add(sh, ring, g);
        o = { g, sh, ring, rot: (dr.id * 1.7) % 6.28 };
        live.set(dr.id, o);
      }
      const k = Math.min(1, 1 - (dr.t - now) / dr.w);
      o.sh.scale.setScalar(R * (0.25 + 0.75 * k));
      o.sh.material.opacity = 0.15 + 0.4 * k;
      o.ring.visible = now < dr.t && Math.sin(time * (10 + k * 20)) > -0.3;
      const left = dr.t - now;
      if (left < FALL) {
        o.g.visible = true;
        const y = Math.max(0, (left / FALL) ** 2 * 10);
        o.g.position.set(dr.x, y + (dr.kind === 1 ? 0 : 0.55), dr.z);
        o.g.rotation.y = o.rot + left * 3;
        if (left < 0) {
          // aplastado tras el impacto
          const s = Math.max(0.01, 1 + left * 1.4);
          o.g.scale.set(1 + (1 - s) * 0.3, s, 1 + (1 - s) * 0.3);
          o.sh.material.opacity *= s;
        }
      }
    }
    for (const pid of sim.pids) {
      const p = sim.P[pid], a = avatars[pid];
      a.visible = p.connected && !p.out && !(p.inv > 0 && Math.sin(time * 30) > 0.3);
      a.position.set(p.x, 0, p.z);
      a.rotation.y = p.face;
      animateAnimal(a, time, { speed: Math.hypot(p.vx, p.vz) });
      setTag(pid, p.out ? '' : '❤️'.repeat(Math.max(0, p.lives)));
    }
    for (const f of sim.fx) {
      if (f.k === 'impact') {
        const dr = sim.drops[f.id];
        if (!dr) continue;
        gfx.burst(new THREE.Vector3(dr.x, 0.5, dr.z), BURST[dr.kind], 6 + dr.kind * 4, 4 + dr.kind);
        if (dr.kind === 0) ctx.sfx('splash'); else ctx.sfx('smash');
        const me = sim.P[selfPid];
        const d = me ? Math.hypot(me.x - dr.x, me.z - dr.z) : 9;
        gfx.shake(Math.max(0, 0.25 - d * 0.03) + dr.kind * 0.05);
      }
      if (f.k === 'hit') {
        const p = sim.P[f.pid];
        gfx.burst(new THREE.Vector3(p.x, 1.2, p.z), '#ffffff', 10, 5);
        if (f.pid === selfPid) {
          ctx.sfx('bump'); ctx.rumble(200, 1); gfx.shake(0.5);
          if (f.lives > 0) ctx.ui.big('¡AY!', '#ff5a5f');
        }
      }
      if (f.k === 'out') {
        const p = sim.P[f.pid];
        gfx.burst(new THREE.Vector3(p.x, 1, p.z), players[f.pid]?.color ?? '#fff', 18, 6);
        ctx.sfx('fall');
        if (f.pid === selfPid) ctx.ui.big('¡FUERA!', '#ff5a5f');
      }
      if (f.k === 'dash' && f.pid === selfPid) ctx.sfx('dash');
    }
    sim.fx.length = 0;
    const me = sim.P[selfPid];
    const pr = me && !me.out && time < 4 ? '¡Mira las sombras y apártate!' : '';
    if (pr !== lastPrompt) { lastPrompt = pr; ctx.ui.prompt(pr); }
  }
  return { update, dispose() { ctx.ui.prompt(''); } };
}

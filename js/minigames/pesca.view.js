// Vista de Pesca rápida: estanque redondo; cada jugador pesca desde la orilla con su corcho.
import { THREE, mat, makeAvatars, animateAnimal, makeLabel } from '../render.js';
import { ST, FISH, markerAt, BITE_WIN } from './pesca.js';

const POND_R = 8.5;
const POND_Z = -2;

function makeFish(kind) {
  const g = new THREE.Group();
  if (kind === 3) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.7, 0.35), mat('#6d4c41'));
    leg.position.y = 0.2;
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.25, 0.35), mat('#6d4c41'));
    foot.position.set(0.18, -0.2, 0);
    g.add(leg, foot);
    return g;
  }
  const color = kind === 2 ? '#ffd23f' : kind === 1 ? '#00a6ed' : '#ff8c42';
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 8), mat(color, kind === 2 ? { metalness: 0.6, emissive: '#7a5a00', emissiveIntensity: 0.5 } : {}));
  body.scale.set(1.4, 0.8, 0.5);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.4, 4), mat(color));
  tail.rotation.z = Math.PI / 2;
  tail.position.x = -0.6;
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), mat('#24203f'));
  eye.position.set(0.3, 0.08, 0.16);
  g.add(body, tail, eye);
  g.scale.setScalar(kind === 1 ? 1.4 : 1);
  return g;
}

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const grass = new THREE.Mesh(new THREE.CircleGeometry(60, 32), mat('#7ccf6a'));
  grass.rotation.x = -Math.PI / 2;
  grass.receiveShadow = true;
  W.add(grass);
  const water = new THREE.Mesh(new THREE.CircleGeometry(POND_R, 48), new THREE.MeshStandardMaterial({ color: '#3fa7d6', roughness: 0.2, metalness: 0.1 }));
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, 0.02, POND_Z);
  W.add(water);
  const shore = new THREE.Mesh(new THREE.RingGeometry(POND_R, POND_R + 1, 48), mat('#e9c46a'));
  shore.rotation.x = -Math.PI / 2;
  shore.position.set(0, 0.03, POND_Z);
  W.add(shore);
  // Nenúfares y juncos
  for (let i = 0; i < 9; i++) {
    const a = i * 2.39, r = 2 + (i % 4) * 1.5;
    const lily = new THREE.Mesh(new THREE.CircleGeometry(0.45, 10), mat('#2a9d8f', { side: THREE.DoubleSide }));
    lily.rotation.x = -Math.PI / 2;
    lily.position.set(Math.cos(a) * r, 0.05, POND_Z + Math.sin(a) * r - 1.5);
    W.add(lily);
  }
  for (let i = 0; i < 14; i++) {
    const a = Math.PI + (i / 13) * Math.PI;
    const reed = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.4, 5), mat('#588157'));
    reed.position.set(Math.cos(a) * (POND_R + 0.6), 0.7, POND_Z + Math.sin(a) * (POND_R + 0.6));
    W.add(reed);
  }

  const avatars = makeAvatars(players, sim.pids);
  const n = sim.pids.length;
  const spots = {};
  sim.pids.forEach((pid, i) => {
    // En la orilla de delante, repartidos en arco y mirando al centro del estanque
    const a = Math.PI * (0.18 + 0.64 * (n === 1 ? 0.5 : i / (n - 1)));
    const px = Math.cos(a) * (POND_R + 0.9), pz = POND_Z + Math.sin(a) * (POND_R + 0.9);
    const dir = new THREE.Vector3(-Math.cos(a), 0, -Math.sin(a));
    const av = avatars[pid];
    av.position.set(px, 0, pz);
    av.rotation.y = Math.atan2(dir.x, dir.z);
    W.add(av);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 2.4, 5), mat('#8d5524'));
    W.add(rod);
    const float = new THREE.Group();
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat('#ff3b30'));
    const bot = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat('#ffffff'));
    float.add(top, bot);
    W.add(float);
    const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: '#ffffff' }));
    W.add(line);
    const target = new THREE.Vector3(px, 0, pz).addScaledVector(dir, 3.8 + (i % 2) * 0.8);
    spots[pid] = { pos: new THREE.Vector3(px, 0, pz), dir, rod, float, line, target, tag: null, tagKey: '', fish: null, fishT: 0 };
  });
  gfx.camPos.set(0, 10.5, 13);
  gfx.camLook.set(0, 0, 0.5);
  let time = 0, lastSt = -1, lastNib = -1;

  // Barra de tensión (solo la tuya)
  const bar = document.createElement('div');
  bar.className = 'barra-tension';
  bar.innerHTML = '<div class="bt-zona"></div><div class="bt-marca"></div>';
  bar.hidden = true;
  ctx.ui.layer.appendChild(bar);
  const zoneEl = bar.querySelector('.bt-zona'), markEl = bar.querySelector('.bt-marca');

  function setTag(pid, text, color = '#ffffff') {
    const s = spots[pid];
    if (s.tagKey === text + color) return;
    s.tagKey = text + color;
    if (s.tag) { avatars[pid].remove(s.tag); s.tag.material.map.dispose(); s.tag.material.dispose(); s.tag = null; }
    if (!text) return;
    s.tag = makeLabel(text, color);
    s.tag.position.y = 2.9;
    s.tag.scale.set(2, 0.5, 1);
    avatars[pid].add(s.tag);
  }

  function press() {
    const p = sim.P[selfPid];
    if (!p || !p.active) return;
    if (p.st === ST.CATCH || p.st === ST.FAIL) return;
    ctx.sendAction({ k: 'a', n: p.n, st: p.st, at: Math.round(p.stT * 1000) / 1000 });
  }

  function update(dt, inp = {}, playing) {
    time += dt;
    if (playing && inp.aPress) press();
    for (const pid of sim.pids) {
      const p = sim.P[pid], s = spots[pid], av = avatars[pid];
      av.visible = p.active;
      animateAnimal(av, time, { happy: p.st === ST.CATCH && p.last !== 3, sad: p.st === ST.FAIL });
      // Caña: apoyada en las manos, inclinada hacia el agua
      const tip = s.pos.clone().addScaledVector(s.dir, 1.9).setY(2.1 + (p.st === ST.REEL ? Math.sin(time * 20) * 0.08 : 0) + (p.st === ST.IDLE ? 0.5 : 0));
      const hand = s.pos.clone().addScaledVector(s.dir, 0.4).setY(0.9);
      s.rod.position.copy(hand).lerp(tip, 0.5);
      s.rod.lookAt(tip);
      s.rod.rotateX(Math.PI / 2);
      // Corcho
      let fp, under = false;
      if (p.st === ST.IDLE || p.st === ST.CATCH || p.st === ST.FAIL) fp = tip.clone().setY(tip.y - 0.9);
      else {
        fp = s.target.clone();
        if (p.st === ST.REEL) fp.lerp(s.pos, Math.min(0.85, (p.hits + p.stT / 5) / (FISH[p.cur.fish].hits + 0.6)));
        let y = 0.08 + Math.sin(time * 2.5 + pid) * 0.03;
        if (p.st === ST.WAIT) for (const nb of p.cur.nibbles) if (Math.abs(p.stT - nb - 0.1) < 0.1) y -= 0.08; // picotazos de mentira
        if (p.st === ST.BITE) { y = -0.25; under = true; }
        if (p.st === ST.REEL) y = 0.02 + Math.abs(Math.sin(time * 14)) * 0.08;
        fp.y = y;
      }
      s.float.position.copy(fp);
      s.float.visible = !under || Math.sin(time * 40) > 0;
      const lp = s.line.geometry.attributes.position;
      lp.setXYZ(0, tip.x, tip.y, tip.z); lp.setXYZ(1, fp.x, fp.y + 0.1, fp.z);
      lp.needsUpdate = true;
      // Pez saltando hacia la orilla
      if (s.fish) {
        s.fishT += dt;
        const k = Math.min(1, s.fishT / 0.7);
        s.fish.position.lerpVectors(s.target, s.pos.clone().setY(0.5), k).y += Math.sin(k * Math.PI) * 2.5;
        s.fish.rotation.z = s.fishT * 8;
        if (s.fishT > 1.2) { W.remove(s.fish); s.fish.traverse((o) => o.isMesh && o.geometry.dispose()); s.fish = null; }
      }
      if (p.st === ST.CATCH) setTag(pid, p.last >= 0 ? `${FISH[p.last].icon} +${FISH[p.last].pts}` : '', p.last === 2 ? '#ffd23f' : p.last === 3 ? '#bbbbbb' : '#3ec300');
      else if (p.st === ST.FAIL) setTag(pid, '💨', '#ff5a5f');
      else if (p.st === ST.BITE && pid !== selfPid) setTag(pid, '❗', '#ffd23f');
      else setTag(pid, `${p.score}`, '#ffffff');
    }
    // Lo tuyo: textos, barra y sonidos
    const me = sim.P[selfPid];
    if (me) {
      if (me.st !== lastSt) {
        lastSt = me.st;
        const txt = ['Pulsa para lanzar 🎣', 'Espera… ¡pulsa cuando se HUNDA!', '¡¡AHORA!!', '¡Pulsa en lo VERDE!', '', ''][me.st];
        ctx.ui.prompt(txt);
      }
      if (me.st === ST.WAIT) {
        const k = me.cur.nibbles.findIndex((nb) => Math.abs(me.stT - nb - 0.1) < 0.05);
        if (k >= 0 && k !== lastNib) { lastNib = k; ctx.sfx('tick'); }
      } else lastNib = -1;
      bar.hidden = !(playing && me.st === ST.REEL);
      if (!bar.hidden) {
        const f = FISH[me.cur.fish];
        const z = me.cur.zones[Math.min(me.hits, 2)];
        zoneEl.style.left = (z - f.zone / 2) * 100 + '%';
        zoneEl.style.width = f.zone * 100 + '%';
        markEl.style.left = markerAt(me.cur.fish, me.cur.phase, me.stT) * 100 + '%';
        bar.dataset.golpes = `${me.hits}/${f.hits}`;
      }
      if (me.st === ST.BITE && me.stT > BITE_WIN) ctx.ui.prompt('');
    }
    for (const f of sim.fx) {
      const s = spots[f.pid];
      if (!s) continue;
      const mine = f.pid === selfPid;
      if (f.k === 'cast' && mine) ctx.sfx('whoosh');
      if (f.k === 'bite') {
        gfx.burst(s.target.clone().setY(0.2), '#bde0fe', 8, 3, 0.5);
        if (mine) { ctx.sfx('splash'); ctx.rumble(120, 0.8); }
      }
      if (f.k === 'hook' && mine) { ctx.sfx('pick'); ctx.ui.big('¡ENGANCHADO!', '#3ec300'); }
      if (f.k === 'pull' && mine) ctx.sfx('swap');
      if (f.k === 'catch') {
        if (s.fish) { W.remove(s.fish); s.fish = null; }
        s.fish = makeFish(f.fish); s.fishT = 0;
        s.fish.position.copy(s.target);
        W.add(s.fish);
        gfx.burst(s.target.clone().setY(0.3), '#bde0fe', 12, 4, 0.6);
        if (mine) {
          const fi = FISH[f.fish];
          ctx.sfx(f.fish === 3 ? 'bad' : f.fish === 2 ? 'fanfare' : 'good');
          ctx.ui.big(f.fish === 3 ? '¡UNA BOTA!' : f.fish === 2 ? '¡DORADO! +5' : `¡${fi.name.toUpperCase()}! +${fi.pts}`, f.fish === 2 ? '#ffd23f' : f.fish === 3 ? '#a1887f' : '#3ec300');
        }
      }
      if (mine && (f.k === 'scare' || f.k === 'escape' || f.k === 'snap')) {
        ctx.sfx('bad');
        ctx.ui.big(f.k === 'scare' ? '¡DEMASIADO PRONTO!' : f.k === 'snap' ? '¡SE SOLTÓ!' : '¡SE ESCAPÓ!', '#ff5a5f');
      }
    }
    sim.fx.length = 0;
  }

  return { update, onTap: () => press(), dispose() { bar.remove(); ctx.ui.prompt(''); } };
}

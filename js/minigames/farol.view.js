// Vista de El farol: una mesa de feria con tres cofres; el cajero detrás con un sombrero de copa
// y los demás en semicírculo delante. El cajero ve flotar lo que hay en cada cofre; el resto,
// solo unas interrogaciones hasta que se abren.
// Nota: el contenido de los cofres sale de la semilla y viaja en la partida, así que un invitado
// con las herramientas del navegador podría verlo; la vista solo lo enseña al cajero.
import { THREE, mat, makeAvatars, animateAnimal, makeLabel } from '../render.js';
import { PH, LOOT, TREASURE, SAY_T, VOTE_T } from './farol.js';

const CHEST_X = [-2.2, 0, 2.2];
const CHEST_Z = -0.6;
const CHEST_Y = 1.05; // altura del tablero de la mesa
const CASHIER = { x: 4.5, y: 0.5, z: CHEST_Z - 0.2 }; // el cajero, en una tarima junto a la mesa

/** Cofre de madera con tapa articulada (frente hacia +Z). */
function makeChest() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.75, 0.9), mat('#9c6b3c'));
  body.position.y = 0.375;
  body.castShadow = true;
  g.add(body);
  for (const x of [-0.55, 0.55]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.78, 0.94), mat('#5c3d2e'));
    band.position.set(x, 0.375, 0);
    g.add(band);
  }
  const lock = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.06), mat('#ffd23f', { metalness: 0.5, roughness: 0.35 }));
  lock.position.set(0, 0.6, 0.47);
  g.add(lock);
  // La bisagra está atrás: la tapa gira sobre su borde trasero
  const lid = new THREE.Group();
  lid.position.set(0, 0.75, -0.45);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.3, 14, 1, false, 0, Math.PI), mat('#b07a45'));
  top.rotation.z = Math.PI / 2;
  top.rotation.y = Math.PI / 2;
  top.position.z = 0.45;
  top.castShadow = true;
  lid.add(top);
  g.add(lid);
  return { g, lid };
}

/** Lo que aparece al abrir: tesoro, moneda o bomba. */
function makeLoot(kind) {
  const g = new THREE.Group();
  if (kind === 0) {
    for (let i = 0; i < 9; i++) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 14), mat('#ffd23f', { metalness: 0.6, roughness: 0.3, emissive: '#ffb400', emissiveIntensity: 0.3 }));
      c.position.set(Math.sin(i * 2.3) * 0.3, 0.05 + i * 0.06, Math.cos(i * 2.3) * 0.2);
      c.rotation.set(Math.sin(i) * 0.4, 0, Math.cos(i) * 0.4);
      g.add(c);
    }
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.18), mat('#4cc9f0', { emissive: '#4cc9f0', emissiveIntensity: 0.4 }));
    gem.position.y = 0.7;
    g.add(gem);
  } else if (kind === 1) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.07, 18), mat('#d9a520', { metalness: 0.5, roughness: 0.35 }));
    c.rotation.x = Math.PI / 2;
    c.position.y = 0.4;
    g.add(c);
  } else {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 10), mat('#2b2d42'));
    b.position.y = 0.4;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.12, 8), mat('#8d99ae'));
    cap.position.y = 0.78;
    const spark = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), mat('#ffb400', { emissive: '#ff6d00', emissiveIntensity: 1 }));
    spark.position.y = 0.9;
    g.add(b, cap, spark);
  }
  return g;
}

/** Sombrero de copa para el cajero. */
function makeTopHat() {
  const g = new THREE.Group();
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 20), mat('#1d1d28'));
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.29, 0.5, 20), mat('#1d1d28'));
  crown.position.y = 0.27;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.295, 0.295, 0.09, 20), mat('#e63946'));
  band.position.y = 0.08;
  g.add(brim, crown, band);
  return g;
}

export function createView(ctx) {
  const { gfx, sim, players, selfPid } = ctx;
  const W = gfx.world;
  const disposables = [];
  const label = (text, color, x, y, z, s = 1) => {
    const l = makeLabel(text, color);
    l.position.set(x, y, z);
    l.scale.multiplyScalar(s);
    W.add(l);
    disposables.push(l);
    return l;
  };
  const drop = (l) => {
    if (!l) return null;
    W.remove(l);
    l.material.map?.dispose();
    l.material.dispose();
    return null;
  };

  // Escenario: suelo de feria, carpa de rayas y mesa
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 30), mat('#3a5a40'));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  W.add(floor);
  const rug = new THREE.Mesh(new THREE.CircleGeometry(6.5, 40), mat('#6a4c93'));
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0, 0.01, 1.2);
  W.add(rug);
  for (let i = 0; i < 14; i++) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.6, 9, 0.3), mat(i % 2 ? '#e63946' : '#f1faee'));
    stripe.position.set(-10.4 + i * 1.6, 4.5, -5.5);
    W.add(stripe);
  }
  const table = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.15, 1.8), mat('#7f5539'));
  table.position.set(0, CHEST_Y - 0.075, CHEST_Z);
  table.castShadow = true;
  W.add(table);
  const cloth = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.9, 0.05), mat('#9d0208'));
  cloth.position.set(0, CHEST_Y - 0.55, CHEST_Z + 0.92);
  W.add(cloth);
  const stage = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1, CASHIER.y, 20), mat('#ffd23f'));
  stage.position.set(CASHIER.x, CASHIER.y / 2, CASHIER.z);
  stage.castShadow = true;
  W.add(stage);
  for (const x of [-3.4, 3.4]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.15, CHEST_Y, 0.15), mat('#5c3d2e'));
    leg.position.set(x, CHEST_Y / 2, CHEST_Z - 0.7);
    W.add(leg);
  }

  // Cofres con su número
  const chests = CHEST_X.map((x, i) => {
    const c = makeChest();
    c.g.position.set(x, CHEST_Y, CHEST_Z);
    W.add(c.g);
    label(String(i + 1), '#ffffff', x, CHEST_Y + 0.4, CHEST_Z + 0.75, 0.8);
    return { ...c, loot: null, peek: null, tag: null };
  });
  // Cursor de selección y flecha del anuncio
  const cursor = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.05, 32), mat('#ffffff', { emissive: '#ffffff', emissiveIntensity: 0.6, side: THREE.DoubleSide }));
  cursor.rotation.x = -Math.PI / 2;
  W.add(cursor);
  const arrow = new THREE.Group();
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.6, 12), mat('#ffd23f', { emissive: '#ffb400', emissiveIntensity: 0.6 }));
  cone.rotation.x = Math.PI;
  arrow.add(cone);
  arrow.visible = false;
  W.add(arrow);

  // Jugadores: el cajero detrás de la mesa, el resto en semicírculo
  const avatars = makeAvatars(players, sim.pids);
  for (const pid of sim.pids) W.add(avatars[pid]);
  const hat = makeTopHat();
  W.add(hat);
  const tags = {};
  function place() {
    const voters = sim.voters();
    const n = voters.length;
    voters.forEach((pid, i) => {
      const a = n === 1 ? 0 : -0.9 + (1.8 * i) / (n - 1);
      const av = avatars[pid];
      av.position.set(Math.sin(a) * 5.2, 0, CHEST_Z + 1.6 + Math.cos(a) * 3.4);
      av.rotation.y = Math.atan2(-av.position.x, CHEST_Z - av.position.z);
    });
    const cav = avatars[sim.cashier];
    cav.position.set(CASHIER.x, CASHIER.y, CASHIER.z);
    cav.rotation.y = -0.7;
  }

  function setTag(pid, text, color) {
    const t = tags[pid];
    if (t && t.text === text) return;
    if (t) drop(t.l);
    if (!text) { delete tags[pid]; return; }
    const av = avatars[pid];
    tags[pid] = { text, l: label(text, color, av.position.x, av.position.y + 2.6, av.position.z, 0.9) };
  }

  gfx.camPos.set(0, 6.2, 9.8);
  gfx.camLook.set(0, 1.1, -0.4);
  let time = 0, builtRi = -1, cur = 1, lastPrompt = null, lastPh = -1, sayLabel = null, lastTick = -1;

  function newRound() {
    builtRi = sim.ri;
    place();
    for (const c of chests) {
      if (c.loot) { W.remove(c.loot); c.loot = null; }
      c.peek = drop(c.peek);
      c.tag = drop(c.tag);
    }
    sayLabel = drop(sayLabel);
    for (const pid of Object.keys(tags)) setTag(+pid, '');
    cur = 1;
    // Solo el cajero ve lo que hay dentro
    if (sim.cashier === selfPid) {
      sim.round.chests.forEach((k, i) => {
        chests[i].peek = label(`${LOOT[k].icon} ${LOOT[k].v > 0 ? '+' : ''}${LOOT[k].v}`, k === 2 ? '#ff5a5f' : '#ffd23f', CHEST_X[i], CHEST_Y + 1.6, CHEST_Z, 0.9);
      });
    }
  }

  /** ¿Qué puedo hacer ahora? 'say', 'vote' o null. */
  function myTurn() {
    const me = sim.P[selfPid];
    if (!me || !me.active) return null;
    if (sim.ph === PH.SAY && sim.cashier === selfPid && sim.said < 0) return 'say';
    if (sim.ph === PH.VOTE && sim.cashier !== selfPid && me.vote < 0) return 'vote';
    return null;
  }
  function choose(c) {
    const turn = myTurn();
    if (!turn) return;
    cur = c;
    ctx.sfx('pick');
    ctx.sendAction({ k: turn, ri: sim.ri, c });
  }

  function update(dt, inp = {}, playing) {
    time += dt;
    if (builtRi !== sim.ri) newRound();
    const turn = myTurn();
    if (turn && playing) {
      if (inp.left && cur > 0) { cur--; ctx.sfx('click'); }
      if (inp.right && cur < 2) { cur++; ctx.sfx('click'); }
      if (inp.aPress) choose(cur);
    }
    const me = sim.P[selfPid];
    // El cursor se queda en lo que elegiste
    const chosen = sim.cashier === selfPid ? sim.said : me?.vote ?? -1;
    const show = turn ? cur : chosen;
    cursor.visible = show >= 0 && sim.ph !== PH.REVEAL;
    if (cursor.visible) {
      cursor.position.set(CHEST_X[show], CHEST_Y + 0.02, CHEST_Z);
      cursor.scale.setScalar(turn ? 1 + Math.sin(time * 6) * 0.06 : 1);
      cursor.material.color.set(turn ? '#ffffff' : players[selfPid]?.color ?? '#ffffff');
    }
    arrow.visible = sim.said >= 0;
    if (arrow.visible) arrow.position.set(CHEST_X[sim.said], CHEST_Y + 2.3 + Math.sin(time * 4) * 0.15, CHEST_Z);
    hat.position.copy(avatars[sim.cashier].position).setY(CASHIER.y + 1.55);
    hat.rotation.z = Math.sin(time * 2) * 0.06;

    // Tapas: se abren en la revelación; el tesoro brilla
    const open = sim.ph === PH.REVEAL ? Math.min(1, sim.phT / 0.4) : 0;
    chests.forEach((c, i) => {
      c.lid.rotation.x = -open * 1.9;
      c.g.position.y = CHEST_Y + (sim.ph === PH.VOTE && i === sim.said ? Math.abs(Math.sin(time * 5)) * 0.06 : 0);
      if (c.loot) {
        c.loot.position.y = CHEST_Y + 0.3 + open * 0.4;
        c.loot.rotation.y = time * 2;
      }
    });

    if (sim.ph !== lastPh) {
      lastPh = sim.ph;
      if (sim.ph === PH.SAY) {
        const name = players[sim.cashier]?.name ?? '?';
        if (sim.cashier === selfPid) { ctx.ui.big('🎭 ¡Eres el cajero!', '#ffd23f'); ctx.sfx('fanfare'); }
        else ctx.ui.big(`🎭 Cajero: ${name}`, players[sim.cashier]?.color ?? '#ffffff');
      } else if (sim.ph === PH.VOTE) ctx.sfx('go');
    }

    // Etiquetas sobre los jugadores
    for (const pid of sim.pids) {
      const p = sim.P[pid];
      avatars[pid].visible = p.active || pid === selfPid;
      let text = '', color = '#ffffff';
      if (sim.ph === PH.REVEAL) {
        text = (pid !== sim.cashier && p.vote >= 0 ? `${p.vote + 1} → ` : '') + `${p.gain > 0 ? '+' : ''}${p.gain}`;
        color = p.gain > 0 ? '#3ec300' : p.gain < 0 ? '#ff5a5f' : '#ffffff';
      } else if (sim.ph === PH.VOTE && pid !== sim.cashier) text = p.vote >= 0 ? '✔' : '🤔';
      setTag(pid, text, color);
      animateAnimal(avatars[pid], time + pid, {
        happy: sim.ph === PH.REVEAL && p.gain > 0,
        sad: sim.ph === PH.REVEAL && p.gain < 0,
      });
    }

    // Indicación
    const cname = players[sim.cashier]?.name ?? '?';
    let pr = '';
    if (sim.ph === PH.SAY) {
      if (turn === 'say') pr = '¿Dónde dices que está el tesoro? ←/→ y [A] (o toca un cofre). ¡Puedes mentir!';
      else if (sim.cashier === selfPid) pr = 'Anunciado. A ver quién se lo cree…';
      else pr = `${cname} está mirando los cofres…`;
    } else if (sim.ph === PH.VOTE) {
      if (sim.cashier === selfPid) pr = 'Los demás están eligiendo… pon cara de póquer 😐';
      else if (turn === 'vote') pr = `${cname} dice: «el tesoro está en el ${sim.said + 1}». ¿Te lo crees? Elige cofre con ←/→ y [A]`;
      else pr = `Abrirás el cofre ${me.vote + 1}. Esperando a los demás…`;
    } else if (sim.ph === PH.REVEAL) {
      const lied = sim.round.chests[sim.said] !== TREASURE;
      pr = lied ? `¡Era un farol! En el ${sim.said + 1} había ${LOOT[sim.round.chests[sim.said]].name}` : `¡Decía la verdad! El tesoro estaba en el ${sim.said + 1}`;
    }
    if (pr !== lastPrompt) { lastPrompt = pr; ctx.ui.prompt(pr); }
    // Prisa: tictac en los últimos segundos de cada fase
    const limit = sim.ph === PH.SAY ? SAY_T : sim.ph === PH.VOTE ? VOTE_T : 0;
    if (turn && limit && limit - sim.phT < 2 && Math.ceil((limit - sim.phT) * 2) !== lastTick) { lastTick = Math.ceil((limit - sim.phT) * 2); ctx.sfx('tick'); }

    for (const f of sim.fx) {
      if (f.k === 'say') {
        sayLabel = drop(sayLabel);
        sayLabel = label(`💬 ¡En el ${f.c + 1}!`, '#ffd23f', CASHIER.x, CASHIER.y + 3, CASHIER.z, 1.1);
        ctx.sfx('pop');
      } else if (f.k === 'vote') {
        if (f.pid === selfPid) ctx.rumble(40, 0.3);
        else ctx.sfx('click');
      } else if (f.k === 'reveal') {
        sayLabel = drop(sayLabel);
        sim.round.chests.forEach((k, i) => {
          const c = chests[i];
          c.peek = drop(c.peek);
          c.loot = makeLoot(k);
          c.loot.position.set(CHEST_X[i], CHEST_Y + 0.3, CHEST_Z);
          W.add(c.loot);
          c.tag = label(`${LOOT[k].icon} ${LOOT[k].v > 0 ? '+' : ''}${LOOT[k].v}`, k === 2 ? '#ff5a5f' : '#ffd23f', CHEST_X[i], CHEST_Y + 1.9, CHEST_Z, 1);
          if (k === 2) gfx.burst(new THREE.Vector3(CHEST_X[i], CHEST_Y + 0.8, CHEST_Z), '#555555', 22, 5);
          if (k === 0) gfx.burst(new THREE.Vector3(CHEST_X[i], CHEST_Y + 0.8, CHEST_Z), '#ffd23f', 18, 4);
        });
        gfx.shake(0.2);
        const g = sim.P[selfPid]?.gain ?? 0;
        if (sim.P[selfPid]) {
          if (g > 0) { ctx.ui.big(`+${g}`, '#3ec300'); ctx.sfx('coin'); }
          else if (g < 0) { ctx.ui.big(`💥 ${g}`, '#ff5a5f'); ctx.sfx('boom'); }
          else ctx.sfx('smash');
        }
      }
    }
    sim.fx.length = 0;
  }

  const ray = new THREE.Raycaster();
  function onTap(nx, ny) {
    if (!myTurn()) return;
    ray.setFromCamera(new THREE.Vector2(nx, ny), gfx.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -CHEST_Z);
    const p = new THREE.Vector3();
    if (!ray.ray.intersectPlane(plane, p)) return;
    if (p.y < CHEST_Y - 0.8 || p.y > CHEST_Y + 2.2) return;
    let best = -1, bd = 1e9;
    CHEST_X.forEach((x, i) => { const d = Math.abs(p.x - x); if (d < bd) { bd = d; best = i; } });
    if (bd < 1.1) choose(best);
  }

  return {
    update,
    onTap,
    dispose() { ctx.ui.prompt(''); for (const l of disposables) { l.material.map?.dispose(); l.material.dispose(); } },
  };
}

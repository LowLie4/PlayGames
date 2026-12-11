// Interfaz DOM: pantallas, cartel/ruleta de minijuego, cuenta atrás, HUD, resultados,
// marcador animado, podio final, avisos y modales.
import { sfx } from './audio.js';
import { summary } from './selection.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const timers = new Set();
const later = (fn, ms) => { const id = setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); return id; };
const ORD = ['', '1.º', '2.º', '3.º', '4.º', '5.º', '6.º', '7.º', '8.º'];
const MEDAL = ['', '🥇', '🥈', '🥉'];

export const ui = {
  $,
  esc,
  show(name) {
    for (const s of document.querySelectorAll('.pantalla')) s.classList.toggle('activa', s.id === 'pantalla-' + name);
    this.screen = name;
  },
  overlay(name) {
    for (const c of document.querySelectorAll('.capa')) c.classList.toggle('activa', c.id === 'ov-' + name);
    // Mientras gira la ruleta no se debe adivinar el minijuego por el escenario ni por el HUD
    if (name !== 'intro') document.body.classList.remove('ruleta-girando');
  },
  clearTimers() { for (const t of timers) clearTimeout(t); timers.clear(); },
  loaded() { $('cargando').classList.add('fuera'); },

  toast(text, ms = 2600) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = text;
    $('toasts').appendChild(el);
    setTimeout(() => el.remove(), ms);
  },
  big(text, color = '#ffffff') {
    const el = $('big');
    el.textContent = text;
    el.style.color = color;
    el.style.textShadow = '0 6px 0 #24203f, 0 0 30px #0006';
    el.classList.remove('ver');
    void el.offsetWidth;
    el.classList.add('ver');
  },
  prompt(text) { $('hud-prompt').textContent = this.keys(text || ''); },
  /**
   * Textos con botones: [A] y [B] salen como ESPACIO y SHIFT con teclado, o como A y B con los
   * botones táctiles. [CLIC] es «clic» o «toca».
   */
  keys(text) {
    const t = this.touchLabels;
    return String(text).replace(/\[A\]/g, t ? 'A' : 'ESPACIO').replace(/\[B\]/g, t ? 'B' : 'SHIFT').replace(/\[CLIC\]/g, t ? 'toca' : 'clic');
  },
  floatEmoji(emoji, color) {
    const el = document.createElement('div');
    el.className = 'flotante';
    el.textContent = emoji;
    el.style.left = 20 + Math.random() * 60 + '%';
    el.style.bottom = '10%';
    if (color) el.style.filter = `drop-shadow(0 0 6px ${color})`;
    document.getElementById('ui').appendChild(el);
    setTimeout(() => el.remove(), 2100);
  },

  // ---------- Sala ----------
  renderLobby(lobby, { isHost, selfKey, status, canKick = false }) {
    $('sala-codigo').textContent = lobby.code || '-----';
    const ul = $('sala-jugadores');
    // Expulsar pide confirmación: el primer toque «arma» el botón unos segundos
    const armed = this._kickArm && performance.now() < this._kickArm.until ? this._kickArm.key : null;
    ul.innerHTML = lobby.players.map((p) => `
      <li class="${p.key === selfKey ? 'yo' : ''} ${p.connected ? '' : 'caido'}">
        <span class="punto" style="background:${esc(p.color)}"></span>
        <span>${esc(p.name)}</span>
        ${p.key === lobby.hostKey ? '<span class="etq">👑</span>' : p.bot ? '<span class="etq" style="background:#9b5de5">BOT</span>' : !p.connected ? '<span class="etq" style="background:#999">caído</span>' : p.ping ? `<span class="etq" style="background:#2ec4b6">${p.ping} ms</span>` : ''}
        ${canKick && p.key !== selfKey ? `<button class="btn-expulsar${armed === p.key ? ' armado' : ''}" data-key="${esc(p.key)}" title="Expulsar de la sala" aria-label="Expulsar a ${esc(p.name)}">${armed === p.key ? '¿Expulsar?' : '✖'}</button>` : ''}
      </li>`).join('');
    $('sala-anfitrion').hidden = !isHost;
    $('sala-espera').hidden = isHost;
    $('sala-rondas').querySelectorAll('.chip').forEach((c) => c.classList.toggle('sel', Number(c.dataset.n) === lobby.rounds));
    // Selección de minijuegos (versiones antiguas del anfitrión no la mandan)
    const sel = { pool: lobby.pool, preset: lobby.pool ? lobby.preset : 'todos', elegir: lobby.elegir };
    $('sala-juegos-txt').textContent = summary(sel).split(' · ')[0];
    $('sala-elegir').querySelectorAll('.chip').forEach((c) => c.classList.toggle('sel', c.dataset.e === (lobby.elegir || 'ruleta')));
    $('sala-resumen').hidden = isHost;
    $('sala-resumen').textContent = `${summary(sel)} · ${lobby.rounds} rondas`;
    const n = lobby.players.filter((p) => p.connected).length;
    $('btn-empezar').disabled = n < 2;
    $('btn-empezar').textContent = n < 2 ? 'Faltan jugadores (o añade bots)' : `▶ ¡Empezar! (${n})`;
    $('sala-estado').textContent = status || '';
  },

  // ---------- Cartel + ruleta ----------
  // ---------- Votación del siguiente minijuego ----------
  vote(defs, { round, rounds, duration = 12 }) {
    this.overlay('voto');
    $('voto-ronda').textContent = `Minijuego ${round + 1} de ${rounds} · ¡Votad!`;
    $('voto-opciones').innerHTML = defs.map((d, i) => `<button class="tarjeta voto-op" data-i="${i}" style="animation-delay:${i * 0.1}s">
      <div class="ico">${esc(d.icon)}</div><div class="nom">${esc(d.name)}</div><div class="tipo">${esc(d.kind || '')}</div>
      <div class="votos"></div></button>`).join('');
    const bar = $('voto-barra');
    bar.style.transition = 'none';
    bar.style.width = '100%';
    void bar.offsetWidth;
    bar.style.transition = `width ${Math.max(0.2, duration)}s linear`;
    bar.style.width = '0%';
    sfx('roulette');
  },

  /** Puntitos de color de quién ha votado qué; al cerrarse, resalta el ganador. */
  voteUpdate(vt, players, { self, cursor }) {
    const ops = document.querySelectorAll('#voto-opciones .voto-op');
    ops.forEach((el, i) => {
      const who = Object.entries(vt.v).filter(([, c]) => c === i).map(([s]) => players[s]).filter(Boolean);
      el.querySelector('.votos').innerHTML = who.map((p) => `<span class="punto" title="${esc(p.name)}" style="background:${esc(p.color)}"></span>`).join('');
      el.classList.toggle('mio', vt.v[self] === i);
      el.classList.toggle('cursor', !vt.w && cursor === i);
      el.classList.toggle('gana', !!vt.w && vt.c[i] === vt.w);
      el.classList.toggle('pierde', !!vt.w && vt.c[i] !== vt.w);
      el.disabled = !!vt.w;
    });
    const n = Object.keys(vt.v).length;
    $('voto-pie').textContent = vt.w ? '¡Decidido!' : self in vt.v ? `✔ Votado · puedes cambiar de idea (${n} votos)` : this.keys(`← → y [A], o haz [CLIC] en una tarjeta · ${n} votos`);
    if (vt.w) { const bar = $('voto-barra'); bar.style.transition = 'width .3s'; bar.style.width = '0%'; }
  },

  intro(def, all, { round, rounds, tiebreak, duration = 5, voted = false }) {
    this.overlay('intro');
    document.body.classList.add('ruleta-girando');
    $('intro-ronda').textContent = tiebreak ? '⚡ ¡DESEMPATE! ⚡' : rounds === 1 ? 'Práctica' : `Minijuego ${round + 1} de ${rounds}`;
    const cartel = $('intro-cartel');
    cartel.classList.remove('visible');
    // Ruleta: tira de iconos que frena en el elegido
    const tira = $('ruleta-tira');
    const H = tira.parentElement.clientHeight || 120;
    const icons = [];
    // Si se ha votado, la ruleta no gira: ya se sabe cuál es
    if (!voted) for (let i = 0; i < 18; i++) icons.push(all[(i * 7 + round) % all.length].icon);
    icons.push(def.icon);
    tira.innerHTML = icons.map((ic) => `<div style="height:${H}px">${ic}</div>`).join('');
    const spin = voted ? 0.05 : Math.min(2.2, duration * 0.45);
    tira.style.transition = 'none';
    tira.style.transform = 'translateY(0)';
    void tira.offsetWidth;
    tira.style.transition = `transform ${spin}s cubic-bezier(.15,.7,.25,1)`;
    tira.style.transform = `translateY(${-H * (icons.length - 1)}px)`;
    let k = 0;
    const tick = () => { if (k++ < 14) { sfx('roulette'); later(tick, 40 + k * k * 1.2); } };
    if (!voted) tick();
    $('intro-icono').textContent = def.icon;
    $('intro-nombre').textContent = def.name;
    $('intro-tipo').textContent = def.kind || '';
    $('intro-desc').textContent = this.keys(def.desc);
    $('intro-controles').textContent = this.controlsText(def);
    later(() => { cartel.classList.add('visible'); document.body.classList.remove('ruleta-girando'); sfx('go'); }, spin * 1000);
    this._introSpin = spin;
    this._introTotal = Math.max(1, duration - spin);
    this.introTime(duration, spin);
  },

  /** Barra que se vacía con el tiempo que queda de presentación. */
  introTime(left, delay = 0) {
    const bar = $('intro-barra');
    const run = Math.max(0.2, left - delay);
    bar.style.transition = 'none';
    bar.style.width = delay > 0 ? '100%' : Math.min(100, (left / (this._introTotal || 30)) * 100) + '%';
    void bar.offsetWidth;
    bar.style.transition = `width ${run}s linear ${delay}s`;
    bar.style.width = '0%';
  },

  /** Quién ha pulsado «¡Entendido!». */
  introReady({ done, total, mine, solo }) {
    const btn = $('intro-listo');
    btn.disabled = mine;
    btn.innerHTML = mine ? (solo ? '¡Vamos!' : '✔ Esperando a los demás…') : `¡Entendido! <small>(${this.keys('[A]')})</small>`;
    $('intro-listos').textContent = solo ? '' : `Listos: ${done}/${total}`;
  },

  /** Texto de ayuda de un minijuego (descripción y controles). */
  helpHtml(def) {
    return `<b>${esc(def.icon)} ${esc(def.name)}</b><p>${esc(this.keys(def.desc))}</p><div class="ayuda-controles">${esc(this.controlsText(def))}</div>`;
  },

  /** Línea de controles: teclado (y ratón) primero; en táctil, la indicación táctil. */
  controlsText(def) {
    const c = def.controls || {};
    if (this.touchLabels && c.tap) return '📱 ' + c.tap;
    return (c.mouse ? '🖱️ ' : '⌨️ ') + this.keys(c.keys || '');
  },

  countdown(seconds = 3, def = null) {
    this.overlay('cuenta');
    // Las indicaciones siguen a la vista durante la cuenta atrás
    const ay = $('cuenta-ayuda');
    ay.innerHTML = def ? this.helpHtml(def) : '';
    ay.hidden = !def;
    const el = $('cuenta-num');
    const show = (n) => {
      el.textContent = n > 0 ? n : '¡YA!';
      el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
      sfx(n > 0 ? 'tick' : 'go');
    };
    for (let i = 0; i < seconds; i++) later(() => show(seconds - i), i * 1000);
    this._showCount = show;
  },
  /** "¡YA!" al empezar a jugar (se llama al entrar en la fase de juego). */
  /** Botón ❔ del juego: vuelve a mostrar las indicaciones del minijuego en curso. */
  setHelp(def) {
    this._helpDef = def;
    $('panel-ayuda').hidden = true;
  },
  toggleHelp() {
    const pa = $('panel-ayuda');
    if (!this._helpDef) return;
    pa.innerHTML = this.helpHtml(this._helpDef) + '<div class="mini">Toca para cerrar</div>';
    pa.hidden = !pa.hidden;
    clearTimeout(this._helpT);
    if (!pa.hidden) this._helpT = setTimeout(() => { pa.hidden = true; }, 12000);
  },
  go() {
    if (this._showCount) {
      this.overlay('cuenta');
      this._showCount(0);
    }
    later(() => this.overlay(null), 700);
  },

  // ---------- HUD ----------
  hud({ title, time, info, scores }) {
    if (title !== undefined) $('hud-titulo').textContent = title;
    if (time !== undefined) {
      const el = $('hud-tiempo');
      el.textContent = time == null ? '' : Math.ceil(time);
      el.classList.toggle('poco', time != null && time <= 5);
    }
    if (info !== undefined) $('hud-info').textContent = this.keys(info ?? '');
    if (scores !== undefined) {
      $('hud-marcador').innerHTML = (scores || []).map((s) => `<li><span class="punto" style="background:${esc(s.color)}"></span>${esc(s.name)}<b>${s.score}</b></li>`).join('');
    }
  },
  spectator(on) { $('hud-espectador').hidden = !on; },

  // ---------- Resultados ----------
  results(def, scored, players, selfSlot) {
    this.overlay('resultados');
    $('res-titulo').textContent = `${def.icon} ${def.name}`;
    $('res-lista').innerHTML = scored.map((e, i) => {
      const p = players[e.pid] || {};
      return `<li style="animation-delay:${i * 0.12}s;${e.pid === selfSlot ? 'outline:3px solid #00a6ed' : ''}">
        <span class="pos">${MEDAL[e.rank] || ORD[e.rank] || e.rank}</span>
        <span class="punto" style="background:${esc(p.color)}"></span>
        <span>${esc(p.name ?? '?')}<div class="det">${esc(e.label ?? '')}</div></span>
        <span class="pts">${e.points != null ? '+' + e.points : ''}</span></li>`;
    }).join('');
  },

  /** Marcador con barras que suben desde el total anterior. */
  scores(prev, totals, players, title = 'Marcador') {
    this.overlay('marcador');
    $('marc-titulo').textContent = title;
    const ids = Object.keys(totals).map(Number).sort((a, b) => (prev[b] ?? 0) - (prev[a] ?? 0));
    const max = Math.max(10, ...Object.values(totals));
    const cont = $('marc-barras');
    cont.innerHTML = ids.map((pid) => {
      const p = players[pid] || {};
      return `<div class="barra" data-pid="${pid}"><span class="nom">${esc(p.name ?? '?')}</span>
        <div class="pista"><div class="relleno" style="background:${esc(p.color)};width:${((prev[pid] ?? 0) / max) * 100}%"></div></div>
        <span class="tot">${prev[pid] ?? 0}</span><span class="suma"></span></div>`;
    }).join('');
    const rowH = 36;
    later(() => {
      ids.forEach((pid) => {
        const row = cont.querySelector(`[data-pid="${pid}"]`);
        const add = (totals[pid] ?? 0) - (prev[pid] ?? 0);
        row.querySelector('.relleno').style.width = ((totals[pid] ?? 0) / max) * 100 + '%';
        const s = row.querySelector('.suma');
        s.textContent = add ? '+' + add : '';
        s.classList.add('ver');
        const tot = row.querySelector('.tot');
        const from = prev[pid] ?? 0, to = totals[pid] ?? 0;
        const t0 = performance.now();
        const anim = () => {
          const u = Math.min(1, (performance.now() - t0) / 1500);
          tot.textContent = Math.round(from + (to - from) * u);
          if (u < 1) requestAnimationFrame(anim);
        };
        anim();
      });
      let k = 0;
      const tick = () => { if (k++ < 10) { sfx('points'); later(tick, 120); } };
      tick();
    }, 500);
    // Reordenar al final de la animación
    later(() => {
      const sorted = ids.slice().sort((a, b) => (totals[b] ?? 0) - (totals[a] ?? 0));
      ids.forEach((pid, i) => {
        const row = cont.querySelector(`[data-pid="${pid}"]`);
        row.style.transform = `translateY(${(sorted.indexOf(pid) - i) * rowH}px)`;
      });
    }, 2200);
  },

  final(ranking, players, selfSlot, awards = [], isHost = true) {
    this.overlay('final');
    // Solo el anfitrión decide cuándo se vuelve a la sala; los demás esperan
    $('btn-final-sala').hidden = !isHost;
    $('final-espera').hidden = isHost;
    const w = players[ranking[0]?.pid];
    $('final-ganador').textContent = w ? `🏆 ¡${w.name} gana! 🏆` : 'Fin de la partida';
    $('final-lista').innerHTML = ranking.map((e) => {
      const p = players[e.pid] || {};
      return `<li style="${e.pid === selfSlot ? 'outline:3px solid #00a6ed' : ''}">${MEDAL[e.rank] || ORD[e.rank]} <span class="punto" style="background:${esc(p.color)}"></span>${esc(p.name ?? '?')} · ${e.score}</li>`;
    }).join('');
    // Premios graciosos: van apareciendo uno a uno
    const box = $('final-premios');
    box.hidden = !awards.length;
    box.innerHTML = awards.map((a, i) => {
      const p = players[a.pid] || {};
      return `<li class="${a.pid === selfSlot ? 'mio' : ''}" style="animation-delay:${1.2 + i * 0.7}s">
        <span class="premio-ico">${esc(a.icon)}</span><span><b>${esc(a.name)}</b> · <span class="punto" style="background:${esc(p.color)}"></span>${esc(p.name ?? '?')}<small>${esc(a.why)}</small></span></li>`;
    }).join('');
    awards.forEach((a, i) => later(() => sfx(a.pid === selfSlot ? 'fanfare' : 'points'), (1.2 + i * 0.7) * 1000));
  },

  touch(controls, force) {
    const show = force;
    $('tactil').hidden = !show || !controls;
    if (!controls) return;
    document.querySelector('.stick').classList.toggle('oculto', !controls.move);
    const a = document.querySelector('.btn-a'), b = document.querySelector('.btn-b');
    a.hidden = !controls.a; b.hidden = !controls.b;
    a.innerHTML = `A<span class="lbl">${esc(controls.a || '')}</span>`;
    b.innerHTML = `B<span class="lbl">${esc(controls.b || '')}</span>`;
  },

  changelog(list) {
    $('novedades').innerHTML = list.map((v) => `<h3>v${esc(v.version)} · ${esc(v.fecha)}</h3><ul>${v.cambios.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>`).join('');
  },
  modal(id, open = true) { $(id).hidden = !open; },
};

export { ORD, MEDAL };

// Arranque: perfil, ajustes, render, interfaz y bucle principal de paso fijo.
import { Gfx } from './render.js';
import { Showcase } from './showcase.js';
import { Game } from './game.js';
import { ui } from './ui.js';
import { initInput, poll, bindTouchControls, isTouchDevice, setVibration } from './input.js';
import { initAudio, setVolumes, sfx } from './audio.js';
import { setAnalyticsEnabled } from './analytics.js';
import { getProvider, ANIMALS, COLORS, sanitize } from './profile.js';
import { KEYS, load, save } from './storage.js';
import { VERSION, CHANGELOG } from './version.js';
import { MINIGAMES } from './minigames/index.js';
import { ROUND_OPTIONS, PHASE } from './match.js';
import { normalizeCode, isValidCode } from './net.js';
import { TICK, MAX_DT } from './minigames/common.js';
import { getStats } from './stats.js';
import { initChat } from './chat.js';

const $ = ui.$;
const params = new URLSearchParams(location.search);
// ?red=local usa BroadcastChannel (pestañas del mismo navegador) en lugar de P2P real
const NET_MODE = params.get('red') === 'local' ? 'local' : 'online';

const settings = load(KEYS.AJUSTES, { calidad: 'media', musica: 0.5, efectos: 0.8, vibracion: true, analitica: true, tactil: isTouchDevice() });
const provider = getProvider();
let profile = await provider.load();
// En red local (pruebas con varias pestañas) cada pestaña es un jugador distinto
const playerKey = NET_MODE === 'local'
  ? (sessionStorage.getItem('pg.claveLocal') || (sessionStorage.setItem('pg.claveLocal', 'L' + Math.random().toString(36).slice(2, 12)), sessionStorage.getItem('pg.claveLocal')))
  : provider.playerKey();

const gfx = new Gfx($('escena'), settings.calidad);
const showcase = new Showcase(gfx);
const game = new Game({ gfx, showcase, getProfile: async () => profile, playerKey, settings });
game.chat = initChat(game, ui);
window.__pg = { game, gfx, ui }; // para depurar y para las pruebas automáticas

function applySettings() {
  setVolumes(settings.musica, settings.efectos);
  setVibration(settings.vibracion);
  setAnalyticsEnabled(settings.analitica);
  gfx.setQuality(settings.calidad);
  save(KEYS.AJUSTES, settings);
}
applySettings();
initInput();
bindTouchControls($('tactil'));

// ---------- Perfil ----------
function renderProfile() {
  $('perfil-nombre').value = profile.name;
  $('animal-nombre').textContent = ANIMALS.find((a) => a.id === profile.animal)?.name ?? '';
  $('perfil-colores').innerHTML = COLORS.map((c) => `<button class="color ${c === profile.color ? 'sel' : ''}" style="background:${c}" data-c="${c}" aria-label="Color ${c}"></button>`).join('');
  showcase.setProfile(profile);
}
function updateProfile(patch) {
  profile = sanitize({ ...profile, ...patch });
  provider.save(profile);
  renderProfile();
}
$('perfil-nombre').addEventListener('change', (e) => updateProfile({ name: e.target.value }));
$('perfil-colores').addEventListener('click', (e) => { const c = e.target.dataset?.c; if (c) { sfx('click'); updateProfile({ color: c }); } });
const cycleAnimal = (d) => {
  const i = ANIMALS.findIndex((a) => a.id === profile.animal);
  updateProfile({ animal: ANIMALS[(i + d + ANIMALS.length) % ANIMALS.length].id });
  sfx('click');
};
$('animal-prev').onclick = () => cycleAnimal(-1);
$('animal-next').onclick = () => cycleAnimal(1);

// ---------- Menú principal ----------
document.addEventListener('pointerdown', () => initAudio(), { capture: true });
document.addEventListener('keydown', () => initAudio(), { capture: true });

async function enterRoom(opts) {
  updateProfile({ name: $('perfil-nombre').value });
  ui.show('sala');
  const ok = await game.openRoom(opts);
  if (!ok) ui.show('inicio');
}
$('btn-crear').onclick = () => enterRoom({ mode: NET_MODE, host: true });
$('btn-unirse').onclick = () => {
  const code = normalizeCode($('codigo-sala').value);
  if (!isValidCode(code)) { ui.toast('El código tiene 5 letras'); $('codigo-sala').focus(); return; }
  enterRoom({ mode: NET_MODE, code, host: false });
};
$('codigo-sala').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btn-unirse').click(); });
$('codigo-sala').addEventListener('input', (e) => { e.target.value = normalizeCode(e.target.value); });
$('btn-rapida').onclick = () => enterRoom({ mode: 'solo', host: true, bots: 3 });
/** Botón «Volver a la sala» si hay una sala reciente (al recargar, o tras ser expulsado). */
function updateRejoin() {
  const last = load(KEYS.ULTIMA_SALA, null);
  const ok = !!last?.code && Date.now() - last.t < 30 * 60 * 1000;
  $('btn-volver-sala').hidden = !ok;
  if (!ok) return;
  $('btn-volver-sala').textContent = `↩ Volver a la sala ${last.code}`;
  $('btn-volver-sala').onclick = () => enterRoom({ mode: last.mode || NET_MODE, code: last.code, host: false });
}
updateRejoin();
game.onRejoinable = updateRejoin;

// Expulsar (solo el anfitrión, en el vestíbulo): primer toque pide confirmación, el segundo expulsa
$('sala-jugadores').addEventListener('click', (e) => {
  const b = e.target.closest('.btn-expulsar');
  if (!b) return;
  const key = b.dataset.key;
  if (ui._kickArm?.key === key && performance.now() < ui._kickArm.until) {
    ui._kickArm = null;
    game.kickPlayer(key);
    return;
  }
  const arm = { key, until: performance.now() + 3000 };
  ui._kickArm = arm;
  game.refreshLobby();
  setTimeout(() => { if (ui._kickArm === arm) { ui._kickArm = null; game.refreshLobby(); } }, 3100);
});

// ---------- Práctica ----------
let pracBots = 2;
function renderPractice() {
  $('prac-bots').textContent = pracBots;
  $('prac-lista').innerHTML = MINIGAMES.map((m) => `<button class="tarjeta" data-id="${m.id}"><div class="ico">${m.icon}</div><div class="nom">${m.name}</div><div class="tipo">${m.kind}</div></button>`).join('');
}
$('btn-practica').onclick = () => { renderPractice(); ui.show('practica'); };
$('prac-menos').onclick = () => { pracBots = Math.max(0, pracBots - 1); renderPractice(); };
$('prac-mas').onclick = () => { pracBots = Math.min(7, pracBots + 1); renderPractice(); };
$('prac-lista').addEventListener('click', (e) => {
  const id = e.target.closest('.tarjeta')?.dataset.id;
  if (id) game.startPractice(id, pracBots);
});
$('btn-prac-volver').onclick = () => ui.show('inicio');

// ---------- Sala ----------
$('sala-rondas').innerHTML = ROUND_OPTIONS.map((n) => `<button class="chip" data-n="${n}">${n}</button>`).join('');
$('sala-rondas').addEventListener('click', (e) => { const n = Number(e.target.dataset?.n); if (n) { sfx('click'); game.setRounds(n); } });
$('bot-mas').onclick = () => game.addBot();
$('bot-menos').onclick = () => game.removeBot();
$('btn-empezar').onclick = () => game.startMatch();
$('btn-salir-sala').onclick = () => game.leaveRoom();
$('btn-copiar').onclick = async () => {
  const url = new URL(location.href);
  url.search = '';
  url.searchParams.set('sala', game.lobby.code);
  if (NET_MODE === 'local') url.searchParams.set('red', 'local');
  try { await navigator.clipboard.writeText(url.toString()); ui.toast('¡Enlace copiado!'); } catch { ui.toast(url.toString(), 6000); }
};

// ---------- Fin de partida y menú en juego ----------
$('btn-final-sala').onclick = () => { if (game.isHost && game.phase === PHASE.FINAL) game.hostPhaseTimeout(); };
$('btn-final-salir').onclick = () => game.leaveRoom();
$('reacciones').innerHTML = ['👏', '😂', '😱', '🔥', '🐢'].map((e) => `<button data-e="${e}">${e}</button>`).join('');
$('reacciones').addEventListener('click', (e) => { const em = e.target.dataset?.e; if (em) game.sendReaction(em); });
$('btn-menu-juego').onclick = () => openSettings(true);

// ---------- Ajustes, novedades, estadísticas ----------
function openSettings(inGame = false) {
  $('aj-calidad').value = settings.calidad;
  $('aj-musica').value = settings.musica;
  $('aj-efectos').value = settings.efectos;
  $('aj-vibracion').checked = settings.vibracion;
  $('aj-tactil').checked = settings.tactil;
  $('aj-analitica').checked = settings.analitica;
  $('btn-abandonar').hidden = !inGame;
  ui.modal('modal-ajustes', true);
}
$('btn-ajustes').onclick = () => openSettings(false);
for (const id of ['aj-calidad', 'aj-musica', 'aj-efectos', 'aj-vibracion', 'aj-tactil', 'aj-analitica']) {
  $(id).addEventListener('input', () => {
    settings.calidad = $('aj-calidad').value;
    settings.musica = Number($('aj-musica').value);
    settings.efectos = Number($('aj-efectos').value);
    settings.vibracion = $('aj-vibracion').checked;
    settings.tactil = $('aj-tactil').checked;
    settings.analitica = $('aj-analitica').checked;
    applySettings();
  });
}
$('btn-pantalla').onclick = () => {
  const el = document.documentElement;
  if (document.fullscreenElement) document.exitFullscreen?.();
  else (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el)?.catch?.(() => ui.toast('Tu navegador no permite pantalla completa'));
};
$('btn-abandonar').onclick = () => { ui.modal('modal-ajustes', false); game.leaveRoom(); };
document.querySelectorAll('[data-cerrar]').forEach((b) => (b.onclick = () => (b.closest('.modal').hidden = true)));
$('version').textContent = VERSION;
$('btn-novedades').onclick = () => { ui.changelog(CHANGELOG); ui.modal('modal-novedades', true); };
$('btn-stats').onclick = () => {
  const s = getStats();
  const rows = MINIGAMES.map((m) => {
    const x = s.minijuegos[m.id];
    return `<tr><td>${m.icon} ${m.name}</td><td>${x?.jugados ?? 0}</td><td>${x?.ganados ?? 0}</td><td>${x?.jugados ? (x.sumaPos / x.jugados).toFixed(1) : '—'}</td></tr>`;
  }).join('');
  $('stats').innerHTML = `<div class="fila"><div><div class="grande">${s.partidas}</div>partidas</div><div><div class="grande">${s.victorias}</div>victorias</div><div><div class="grande">${s.podios}</div>podios</div></div>
    <table><tr><th>Minijuego</th><th>Jugados</th><th>Ganados</th><th>Pos. media</th></tr>${rows}</table>`;
  ui.modal('modal-stats', true);
};

$('intro-listo').onclick = () => game.markReady();
$('btn-ayuda-juego').onclick = () => ui.toggleHelp();
$('panel-ayuda').onclick = () => ui.toggleHelp();

// ---------- Toques en el lienzo (elegir vaso, etc.) ----------
$('escena').addEventListener('pointerdown', (e) => {
  const nx = (e.clientX / innerWidth) * 2 - 1, ny = -(e.clientY / innerHeight) * 2 + 1;
  game.tapAt(nx, ny);
});

// ---------- Bucle principal: simulación a 60 Hz con paso fijo ----------
let lastT = performance.now(), acc = 0, lastFrame = performance.now();
function loop(now) {
  const dt = Math.min((now - lastT) / 1000, MAX_DT);
  lastT = now;
  lastFrame = now;
  acc += dt;
  game.setLocalInput(poll());
  while (acc >= TICK) { game.tick(TICK); acc -= TICK; }
  if (!game.frame(dt)) showcase.update(dt);
  game.chat.update();
  gfx.update(dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
// Con la pestaña oculta el navegador para requestAnimationFrame: el anfitrión sigue simulando
setInterval(() => {
  const now = performance.now();
  if (now - lastFrame < 250) return;
  let steps = Math.min(15, Math.floor((now - lastT) / 1000 / TICK));
  lastT += steps * TICK * 1000;
  while (steps-- > 0) game.tick(TICK);
}, 100);

renderProfile();
showcase.menu(profile);
ui.loaded();
const salaParam = normalizeCode(params.get('sala'));
if (isValidCode(salaParam)) {
  $('codigo-sala').value = salaParam;
  enterRoom({ mode: NET_MODE, code: salaParam, host: false });
}

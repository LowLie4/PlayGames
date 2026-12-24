// Controlador de juego: sala, flujo de partida y sincronización en red.
// Modelo: ANFITRIÓN AUTORITATIVO. El anfitrión simula, decide resultados y reparte
// instantáneas; los invitados envían su input y predicen localmente su personaje.
import { joinP2P, joinLocal, joinSolo, makeRoomCode } from './net.js';
import { MINIGAMES, byId, poolIds, TIEBREAK_GAME } from './minigames/index.js';
import { createMatch, addPlayer, currentGameId, roundSeed, recordResults, advance, finalRanking, voteCandidates, resolveVote, applyVote, PHASE, PHASE_TIME, VOTE_SHOW, DEFAULT_ROUNDS, ROUND_OPTIONS } from './match.js';
import { standings, withPoints } from './points.js';
import { TICK } from './minigames/common.js';
import { makeRng, freshSeed } from './rng.js';
import { packInput, unpackInput, rumble, setMouseMode } from './input.js';
import { ui } from './ui.js';
import { sfx, playMusic, stopMusic } from './audio.js';
import { track } from './analytics.js';
import { VERSION } from './version.js';
import { KEYS, save } from './storage.js';
import { recordGame, recordMatch, recordAwards } from './stats.js';
import { computeAwards } from './awards.js';
import { sanitizeLook, randomLook } from './cosmetics.js';
import { CHOOSE, cleanPool, matchPreset, fromSaved, presetPool } from './selection.js';
import { load } from './storage.js';

export const MAX_PLAYERS = 8;
const INTRO_MIN = 0.25; // margen tras salir el cartel antes de aceptar «¡Entendido!» (para no saltarlo con una pulsación anterior)
const SNAP_EVERY = 3; // ticks entre instantáneas (20 Hz)
const INPUT_EVERY = 2; // ticks entre envíos de input (30 Hz)
const BOT_NAMES = ['Robotín', 'Tuerca', 'Chip', 'Bip-Bop', 'Voltio', 'Píxel', 'Cacharro', 'Tornillo'];
const BOT_ANIMALS = ['oso', 'rana', 'pinguino', 'zorro', 'cerdo', 'conejo', 'perro', 'gato'];
const BOT_COLORS = ['#9b5de5', '#2ec4b6', '#ff8c42', '#f15bb5', '#00a6ed', '#ffb400', '#3ec300', '#ff5a5f'];

export class Game {
  constructor({ gfx, showcase, getProfile, playerKey, settings }) {
    this.gfx = gfx;
    this.showcase = showcase;
    this.getProfile = getProfile;
    this.key = playerKey;
    this.settings = settings;
    this.reset();
  }

  reset() {
    this.net = null;
    this.mode = null; // 'online' | 'local' | 'solo'
    this.role = null; // 'host' | 'guest'
    this.practice = null; // {gameId} en modo práctica
    this.lobby = { code: '', hostKey: '', rounds: DEFAULT_ROUNDS, players: [], v: VERSION, pool: cleanPool(null), preset: 'todos', elegir: CHOOSE.RULETA };
    this.match = null;
    this.phase = PHASE.LOBBY;
    this.phaseEnd = 0;
    this.cur = null;
    this.remote = {};
    this.hostPeer = null;
    this.peerKeys = {};
    this.kicked = {}; // peerId → cuándo se le expulsó (para ignorar saludos rezagados)
    this.tickN = 0;
    this.latch = { a: false, b: false };
    this.ready = new Set(); // jugadores que ya han leído la presentación
    this.vote = null; // votación del minijuego en curso {r, c: candidatos, v: {slot: índice}, w: ganador}
    this.voteBots = {}; // anfitrión: cuándo vota cada bot
    this.voteCursor = 0; // candidato resaltado con el teclado/mando
    this.inp = { mx: 0, my: 0, a: false, b: false, aPress: false, bPress: false, aCount: 0, bCount: 0 };
    this.lastScored = null;
    this.prevTotals = null;
    this.botRng = makeRng(freshSeed());
    this.slotCounter = 0;
    this.orderCounter = 0;
    clearTimeout(this.joinTimer);
    clearTimeout(this.migrateTimer);
    clearInterval(this.pingTimer);
  }

  get isHost() { return this.role === 'host'; }
  get inRoom() { return !!this.net; }
  get self() { return this.lobby.players.find((p) => p.key === this.key); }
  get selfSlot() { return this.self ? this.self.slot : -1; }
  /** slot → {name, color, animal} */
  get players() {
    const o = {};
    for (const p of this.lobby.players) o[p.slot] = p;
    return o;
  }

  // ================= Sala =================

  async openRoom({ mode, code, host, practice = null, bots = 0 }) {
    this.leaveRoom(true);
    this.mode = mode;
    this.role = host ? 'host' : 'guest';
    this.practice = practice;
    code = code || (mode === 'solo' ? '' : makeRoomCode());
    this.lobby.code = code;
    ui.renderLobby(this.lobby, { isHost: this.isHost, selfKey: this.key, status: 'Conectando…' });
    try {
      this.net = mode === 'online' ? await joinP2P(code) : mode === 'local' ? joinLocal(code) : joinSolo();
    } catch (e) {
      console.error(e);
      ui.toast('No se pudo conectar. Revisa tu conexión.');
      this.leaveRoom();
      return false;
    }
    this.bindNet();
    if (this.isHost) {
      const me = this.addPlayer({ key: this.key, ...(await this.getProfile()), peerId: this.net.selfId });
      this.lobby.hostKey = me.key;
      Object.assign(this.lobby, fromSaved(load(KEYS.SELECCION, null)));
      for (let i = 0; i < bots; i++) this.addBot();
      this.pingTimer = setInterval(() => this.pingAll(), 2000);
      if (mode !== 'solo') track('sala_creada', { modo: mode });
    } else {
      this.joinTimer = setTimeout(() => {
        if (!this.hostPeer) { ui.toast('No se encontró la sala. ¿Código correcto?', 4000); this.leaveRoom(); }
      }, 20000);
    }
    if (mode !== 'solo') save(KEYS.ULTIMA_SALA, { code, t: Date.now(), mode });
    if (!practice) this.enterPhase(PHASE.LOBBY);
    this.refreshLobby();
    return true;
  }

  leaveRoom(silent = false) {
    this.endMinigame();
    if (this.net) this.net.leave();
    stopMusic();
    ui.clearTimers();
    ui.overlay(null);
    const wasPractice = !!this.practice;
    this.reset();
    if (!silent) {
      save(KEYS.ULTIMA_SALA, null);
      this.onRejoinable?.();
      ui.show(wasPractice ? 'practica' : 'inicio');
      this.showcase.menu();
    }
  }

  /** Color libre: si otro jugador ya lo lleva, el primero de la paleta que nadie use. */
  freeColor(color, exceptKey = null) {
    const used = new Set(this.lobby.players.filter((x) => x.key !== exceptKey).map((x) => x.color));
    if (color && !used.has(color)) return color;
    return BOT_COLORS.find((c) => !used.has(c)) || color || BOT_COLORS[0];
  }

  addPlayer({ key, name, color, animal, look = null, bot = false, peerId = null }) {
    color = this.freeColor(color, key);
    const p = { slot: this.slotCounter++, key, name, color, animal, look: sanitizeLook(look), bot, peerId, connected: true, order: this.orderCounter++ };
    this.lobby.players.push(p);
    if (this.match) addPlayer(this.match, p.slot);
    return p;
  }

  addBot() {
    if (!this.isHost || this.lobby.players.length >= MAX_PLAYERS) return;
    const n = this.lobby.players.filter((p) => p.bot).length;
    const used = new Set(this.lobby.players.map((p) => p.name));
    const name = BOT_NAMES.find((b) => !used.has(b)) || 'Bot ' + (n + 1);
    this.addPlayer({ key: 'bot-' + Math.random().toString(36).slice(2, 8), name, color: BOT_COLORS[(n + 3) % 8], animal: BOT_ANIMALS[n % 8], look: randomLook(this.botRng), bot: true });
    this.refreshLobby();
  }

  /** El anfitrión saca a alguien de la sala (solo en el vestíbulo). Puede volver a unirse cuando quiera. */
  kickPlayer(key) {
    if (!this.isHost || this.match || this.phase !== PHASE.LOBBY) return;
    const p = this.lobby.players.find((x) => x.key === key);
    if (!p || p.key === this.key) return;
    if (!p.bot && p.peerId) {
      this.net?.send('expulsar', { motivo: 'expulsado' }, p.peerId);
      this.kicked[p.peerId] = performance.now();
    }
    this.lobby.players = this.lobby.players.filter((x) => x !== p);
    ui.toast(`Has expulsado a ${p.name}`);
    sfx('leave');
    this.refreshLobby();
  }

  removeBot() {
    if (!this.isHost || this.match) return;
    const i = this.lobby.players.map((p) => p.bot).lastIndexOf(true);
    if (i >= 0) this.lobby.players.splice(i, 1);
    this.refreshLobby();
  }

  setRounds(n) {
    if (!this.isHost || !ROUND_OPTIONS.includes(n)) return;
    this.lobby.rounds = n;
    this.refreshLobby();
  }

  /** Minijuegos que entran en la partida (lista rápida o a medida). */
  setPool(ids, preset = null) {
    if (!this.isHost || this.match) return;
    this.lobby.pool = preset ? presetPool(preset) : cleanPool(ids);
    this.lobby.preset = preset || matchPreset(this.lobby.pool);
    this.saveSelection();
    this.refreshLobby();
  }

  /** Ruleta (al azar) o votación antes de cada minijuego. */
  setChoose(mode) {
    if (!this.isHost || this.match || !Object.values(CHOOSE).includes(mode)) return;
    this.lobby.elegir = mode;
    this.saveSelection();
    this.refreshLobby();
  }

  saveSelection() {
    const { pool, preset, elegir } = this.lobby;
    save(KEYS.SELECCION, { pool, preset, elegir });
  }

  refreshLobby() {
    if (this.isHost && this.net) this.net.send('sala', this.lobby);
    if (this.phase === PHASE.LOBBY && !this.practice) {
      ui.renderLobby(this.lobby, { isHost: this.isHost, selfKey: this.key, status: this.netStatus(), canKick: this.isHost && !this.match && this.mode !== 'solo' });
      this.showcase.lobby(this.lobby.players);
    }
  }

  netStatus() {
    if (this.mode === 'solo') return 'Modo sin conexión';
    if (!this.isHost && !this.hostPeer) return 'Buscando la sala…';
    const n = this.net ? this.net.peers().length : 0;
    return `Conectado · ${n} ${n === 1 ? 'conexión' : 'conexiones'}${this.mode === 'local' ? ' (local)' : ''}`;
  }

  pingAll() {
    if (!this.net || this.mode === 'solo') return;
    this.net.send('ping', { t: performance.now() });
    if (this.phase === PHASE.LOBBY) this.refreshLobby();
  }

  bindNet() {
    const net = this.net;
    net.onPeerJoin(async (peerId) => {
      net.send('hola', { key: this.key, perfil: await this.getProfile(), v: VERSION }, peerId);
      if (this.isHost) this.net.send('sala', this.lobby, peerId);
    });
    net.onPeerLeave((peerId) => this.onPeerLeave(peerId));
    net.on('hola', (d, peerId) => {
      if (!d || typeof d.key !== 'string') return;
      this.peerKeys[peerId] = d.key;
      if (this.isHost) this.hostOnHello(d, peerId);
    });
    net.on('sala', (lobby, peerId) => this.guestOnLobby(lobby, peerId));
    net.on('partida', (msg, peerId) => { if (!this.isHost && peerId === this.hostPeer) this.guestOnMatch(msg); });
    net.on('snap', (d, peerId) => {
      if (this.isHost || peerId !== this.hostPeer || !this.cur || d[0] !== this.cur.key) return;
      this.cur.sim.applySnapshot(d[1], this.selfSlot);
    });
    net.on('input', (arr, peerId) => {
      if (!this.isHost) return;
      const p = this.lobby.players.find((x) => x.peerId === peerId);
      if (p && Array.isArray(arr)) (this.remote[p.slot] ||= { arr: null, last: null }).arr = arr;
    });
    net.on('accion', (d, peerId) => {
      if (!this.isHost || !this.cur || this.phase !== PHASE.PLAY) return;
      const p = this.lobby.players.find((x) => x.peerId === peerId);
      if (p && this.cur.pids.includes(p.slot)) this.cur.sim.action(p.slot, d);
    });
    net.on('expulsar', (d, peerId) => {
      if (peerId !== this.hostPeer && this.hostPeer) return;
      const { code, mode } = { code: this.lobby.code, mode: this.mode };
      if (d?.motivo === 'expulsado') ui.toast(`El anfitrión te ha sacado de la sala. Puedes volver a unirte con el código ${code}.`, 6000);
      else ui.toast(d?.motivo === 'llena' ? 'La sala está llena (máx. 8).' : 'Has salido de la sala.', 4000);
      this.leaveRoom();
      // Se puede volver a entrar: dejamos a mano el botón «Volver a la sala»
      if (d?.motivo === 'expulsado' && code) { save(KEYS.ULTIMA_SALA, { code, t: Date.now(), mode }); this.onRejoinable?.(); }
    });
    net.on('ping', (d, peerId) => net.send('pong', d, peerId));
    net.on('pong', (d, peerId) => {
      const p = this.lobby.players.find((x) => x.peerId === peerId);
      if (p && d?.t) p.ping = Math.round(performance.now() - d.t);
    });
    net.on('listo', (d, peerId) => {
      if (!this.isHost || this.phase !== PHASE.INTRO || !this.match || d?.k !== this.roundKey()) return;
      const p = this.lobby.players.find((x) => x.peerId === peerId);
      if (p) this.hostReady(p.slot);
    });
    net.on('chat', (d, peerId) => this.chat?.receive(d, peerId));
    net.on('voto', (d, peerId) => {
      if (!this.isHost) return;
      const p = this.lobby.players.find((x) => x.peerId === peerId && !x.bot);
      if (p) this.hostVote(p.slot, d?.r, d?.c);
    });
    net.on('reaccion', (d, peerId) => {
      const p = this.lobby.players.find((x) => x.peerId === peerId);
      if (typeof d?.e === 'string' && d.e.length <= 4) ui.floatEmoji(d.e, p?.color);
    });
  }

  sendReaction(e) {
    ui.floatEmoji(e, this.self?.color);
    this.net?.send('reaccion', { e });
  }

  hostOnHello(d, peerId) {
    // Un saludo rezagado justo después de expulsar a alguien no lo vuelve a meter
    if (this.kicked[peerId] && performance.now() - this.kicked[peerId] < 2500) return;
    delete this.kicked[peerId];
    const perfil = d.perfil || {};
    let p = this.lobby.players.find((x) => x.key === d.key);
    if (p) {
      // Reconexión: mismo hueco, misma puntuación
      p.peerId = peerId;
      p.connected = true;
      Object.assign(p, { name: perfil.name || p.name, color: this.freeColor(perfil.color || p.color, p.key), animal: perfil.animal || p.animal, look: sanitizeLook(perfil.look || p.look) });
      ui.toast(`${p.name} ha vuelto`);
    } else {
      if (this.lobby.players.length >= MAX_PLAYERS) { this.net.send('expulsar', { motivo: 'llena' }, peerId); return; }
      p = this.addPlayer({ key: d.key, name: String(perfil.name || 'Jugador').slice(0, 14), color: perfil.color, animal: perfil.animal, look: perfil.look, peerId });
      ui.toast(`${p.name} se ha unido`);
    }
    sfx('join');
    this.refreshLobby();
    if (this.match || this.phase !== PHASE.LOBBY) this.net.send('partida', this.matchMsg(), peerId);
  }

  guestOnLobby(lobby, peerId) {
    if (this.isHost || !lobby || !Array.isArray(lobby.players)) return;
    if (this.hostPeer && peerId !== this.hostPeer) {
      // Solo aceptamos otro anfitrión durante una migración
      if (!this.expectedHostKey || lobby.hostKey !== this.expectedHostKey) return;
    }
    if (!this.hostPeer) {
      clearTimeout(this.joinTimer);
      if (lobby.v && lobby.v !== VERSION) ui.toast(`El anfitrión usa otra versión (${lobby.v}). Recarga si algo falla.`, 5000);
    }
    this.hostPeer = peerId;
    this.expectedHostKey = null;
    clearTimeout(this.migrateTimer);
    this.lobby = lobby;
    this.refreshLobby();
  }

  onPeerLeave(peerId) {
    if (this.isHost) {
      const p = this.lobby.players.find((x) => x.peerId === peerId && !x.bot);
      if (!p) return;
      sfx('leave');
      if (!this.match) {
        this.lobby.players = this.lobby.players.filter((x) => x !== p);
        ui.toast(`${p.name} se ha ido`);
      } else {
        p.connected = false;
        ui.toast(`${p.name} se ha desconectado`);
        if (this.cur?.pids.includes(p.slot)) this.cur.sim.dropPlayer(p.slot);
        this.checkEnoughPlayers();
      }
      this.refreshLobby();
      return;
    }
    if (peerId === this.hostPeer) this.migrateHost();
  }

  /** El anfitrión se fue: el jugador conectado más antiguo pasa a ser anfitrión. */
  migrateHost() {
    const old = this.lobby.players.find((p) => p.key === this.lobby.hostKey);
    if (old) old.connected = false;
    const alive = new Set(this.net.peers());
    const cands = this.lobby.players
      .filter((p) => !p.bot && p.connected && (p.key === this.key || alive.has(p.peerId)))
      .sort((a, b) => a.order - b.order);
    const next = cands[0];
    if (!next) { this.abort('El anfitrión se ha ido.'); return; }
    if (next.key === this.key) { this.becomeHost(); return; }
    ui.toast(`El anfitrión se fue. ${next.name} toma el mando…`, 3500);
    this.expectedHostKey = next.key;
    this.hostPeer = next.peerId;
    this.migrateTimer = setTimeout(() => this.abort('Se perdió la conexión con la sala.'), 10000);
  }

  becomeHost() {
    this.role = 'host';
    this.hostPeer = null;
    this.lobby.hostKey = this.key;
    this.self.peerId = this.net.selfId;
    this.slotCounter = Math.max(...this.lobby.players.map((p) => p.slot)) + 1;
    this.orderCounter = Math.max(...this.lobby.players.map((p) => p.order)) + 1;
    this.pingTimer = setInterval(() => this.pingAll(), 2000);
    ui.toast('¡Ahora eres el anfitrión!', 3500);
    this.refreshLobby();
    if (!this.match) { this.hostEnter(PHASE.LOBBY); return; }
    if (this.checkEnoughPlayers()) return;
    // Repetimos el minijuego en curso, o seguimos tras el marcador
    if ([PHASE.INTRO, PHASE.COUNTDOWN, PHASE.PLAY].includes(this.phase)) this.hostStartRound();
    else if (this.phase === PHASE.RESULTS || this.phase === PHASE.SCORES) this.hostEnter(PHASE.SCORES);
    else this.hostEnter(this.phase);
  }

  /** Si no quedan al menos 2 jugadores conectados se termina la partida limpiamente. */
  checkEnoughPlayers() {
    if (!this.isHost || !this.match || this.practice || this.phase === PHASE.FINAL) return false;
    const n = this.lobby.players.filter((p) => p.connected).length;
    if (n >= 2) return false;
    ui.toast('No quedan jugadores suficientes: fin de la partida.', 4000);
    this.match.finished = true;
    this.match.winner = standings(this.match.totals)[0]?.pid ?? null;
    this.hostEnter(PHASE.FINAL);
    return true;
  }

  abort(msg) {
    ui.toast(msg, 4500);
    this.leaveRoom();
  }

  // ================= Partida (anfitrión) =================

  startMatch() {
    if (!this.isHost || this.match) return;
    const players = this.lobby.players.filter((p) => p.connected);
    if (players.length < 2) return;
    this.vote = null;
    const pool = cleanPool(this.lobby.pool?.length ? this.lobby.pool : poolIds());
    this.match = createMatch({ seed: freshSeed(), rounds: this.lobby.rounds, players: players.map((p) => p.slot), pool, tiebreakGame: TIEBREAK_GAME, vote: this.lobby.elegir === CHOOSE.VOTO });
    track('partida_inicio', { jugadores: players.length, humanos: players.filter((p) => !p.bot).length, rondas: this.lobby.rounds, modo: this.mode, juegos: pool.length, eleccion: this.lobby.elegir });
    this.hostStartRound();
  }

  startPractice(gameId, bots) {
    this.openRoom({ mode: 'solo', host: true, practice: { gameId }, bots }).then(() => {
      const players = this.lobby.players.map((p) => p.slot);
      this.match = createMatch({ seed: freshSeed(), rounds: 1, players, pool: [gameId], tiebreakGame: gameId });
      this.hostStartRound();
    });
  }

  hostStartRound() {
    const pids = this.match.tiebreak
      ? this.match.tiebreak.players.slice()
      : this.lobby.players.filter((p) => p.connected).map((p) => p.slot);
    this.roundPids = pids;
    // Con votación, antes de cada minijuego (salvo desempate) se elige entre unos candidatos
    if (this.match.vote && !this.match.tiebreak && !this.practice && this.vote?.r !== this.match.round) {
      const c = voteCandidates(this.match);
      if (c.length > 1) {
        this.vote = { r: this.match.round, c, v: {}, w: null };
        this.voteBots = {};
        const now = performance.now();
        for (const p of this.lobby.players) if (p.bot && p.connected) this.voteBots[p.slot] = now + (1.5 + this.botRng.next() * 4) * 1000;
        return this.hostEnter(PHASE.VOTE);
      }
    }
    this.hostEnter(PHASE.INTRO);
  }

  /** Anfitrión: alguien vota (se puede cambiar de idea hasta que se cierra). */
  hostVote(slot, r, c) {
    const vt = this.vote;
    if (this.phase !== PHASE.VOTE || !vt || vt.w || r !== vt.r || !Number.isInteger(c) || c < 0 || c >= vt.c.length) return;
    if (!this.lobby.players.some((p) => p.slot === slot && p.connected)) return;
    vt.v[slot] = c;
    // Si ya han votado todas las personas, se cierra enseguida
    const humans = this.lobby.players.filter((p) => p.connected && !p.bot);
    if (humans.every((p) => p.slot in vt.v)) this.phaseEnd = Math.min(this.phaseEnd, performance.now() + 800);
    this.showVote();
    if (this.net) this.net.send('partida', this.matchMsg());
  }

  /** El jugador local vota por el candidato i. */
  castVote(i) {
    const vt = this.vote;
    if (this.phase !== PHASE.VOTE || !vt || vt.w || this.selfSlot < 0 || !(i >= 0 && i < vt.c.length)) return;
    this.voteCursor = i;
    if (vt.v[this.selfSlot] === i) return;
    sfx('click');
    if (this.isHost) return this.hostVote(this.selfSlot, vt.r, i);
    vt.v[this.selfSlot] = i; // predicción local
    this.showVote();
    this.net?.send('voto', { r: vt.r, c: i }, this.hostPeer);
  }

  showVote() {
    if (this.phase !== PHASE.VOTE || !this.vote) return;
    ui.voteUpdate(this.vote, this.players, { self: this.selfSlot, cursor: this.voteCursor });
  }

  matchMsg() {
    return {
      ph: this.phase,
      left: Math.max(0, (this.phaseEnd - performance.now()) / 1000),
      m: this.match,
      pids: this.roundPids,
      res: this.lastScored,
      prev: this.prevTotals,
      pr: !!this.practice,
      rdy: [...this.ready],
      vt: this.vote,
    };
  }

  hostEnter(phase) {
    // En juego, el tope real es holgado (un móvil lento simula más despacio que el reloj);
    // el tope normal lo marca el reloj de la simulación en tick().
    const dur = phase === PHASE.PLAY ? byId(currentGameId(this.match)).duration * 1.6 + 5 : PHASE_TIME[phase] ?? 0;
    this.enterPhase(phase, phase === PHASE.LOBBY ? 0 : dur);
    if (this.net) this.net.send('partida', this.matchMsg());
  }

  /** El jugador local dice que ya ha leído la presentación (A, B o el botón). */
  markReady() {
    if (this.phase !== PHASE.INTRO || !this.match || this.selfSlot < 0 || this.ready.has(this.selfSlot)) return;
    if (performance.now() - this.introAt < ((ui._introSpin ?? 0) + INTRO_MIN) * 1000) return; // la ruleta aún gira
    this.ready.add(this.selfSlot);
    sfx('click');
    this.showReady();
    if (this.isHost) this.hostReady(this.selfSlot);
    else this.net?.send('listo', { k: this.roundKey() }, this.hostPeer);
  }

  /** Anfitrión: apunta a uno como listo; si ya lo están todos los humanos, pasa a la cuenta atrás. */
  hostReady(slot) {
    if (this.phase !== PHASE.INTRO) return;
    this.ready.add(slot);
    const humans = this.lobby.players.filter((p) => p.connected && !p.bot);
    if (humans.every((p) => this.ready.has(p.slot))) {
      // Un respiro para que se vea el último ✔
      const left = Math.min(0.6, Math.max(0, (this.phaseEnd - performance.now()) / 1000));
      this.phaseEnd = performance.now() + left * 1000;
    }
    this.showReady();
    if (this.net) this.net.send('partida', this.matchMsg());
  }

  showReady() {
    const humans = this.lobby.players.filter((p) => p.connected && !p.bot);
    ui.introReady({ done: humans.filter((p) => this.ready.has(p.slot)).length, total: humans.length, mine: this.ready.has(this.selfSlot), solo: humans.length <= 1 });
  }

  hostPhaseTimeout() {
    switch (this.phase) {
      case PHASE.VOTE: {
        const vt = this.vote;
        if (vt && !vt.w) {
          // Se cierra la votación: se enseña el ganador un momento y luego su presentación
          vt.w = resolveVote(this.match, vt.c, vt.v);
          applyVote(this.match, vt.w);
          this.phaseEnd = performance.now() + VOTE_SHOW * 1000;
          this.showVote();
          sfx('go');
          if (this.net) this.net.send('partida', this.matchMsg());
          return;
        }
        return this.hostEnter(PHASE.INTRO);
      }
      case PHASE.INTRO: return this.hostEnter(PHASE.COUNTDOWN);
      case PHASE.COUNTDOWN: return this.hostEnter(PHASE.PLAY);
      case PHASE.PLAY: return this.hostFinishMinigame();
      case PHASE.RESULTS:
        if (this.practice) { this.enterPhase(PHASE.LOBBY); return; }
        if (this.match.tiebreak) return this.hostAdvance();
        return this.hostEnter(PHASE.SCORES);
      case PHASE.SCORES: return this.hostAdvance();
      case PHASE.FINAL:
        this.match = null;
        this.lastScored = this.prevTotals = null;
        return this.hostEnter(PHASE.LOBBY);
    }
  }

  hostAdvance() {
    const next = advance(this.match);
    if (next === PHASE.FINAL) {
      const fr = finalRanking(this.match);
      track('partida_fin', { jugadores: fr.length, rondas: this.match.rounds, desempate: !!this.match.tiebreak });
      this.hostEnter(PHASE.FINAL);
    } else this.hostStartRound();
  }

  hostFinishMinigame() {
    const { sim, def, pids } = this.cur;
    const results = sim.results().filter((e) => pids.includes(e.pid));
    for (const e of results) e.label = def.resultLabel ? def.resultLabel(e, sim) : '';
    this.prevTotals = { ...this.match.totals };
    this.lastScored = this.practice ? withPoints(results) : recordResults(this.match, results);
    const humans = this.lobby.players.filter((p) => !p.bot && pids.includes(p.slot)).length;
    track('minijuego_fin', { id: def.id, jugadores: pids.length, humanos: humans, duracion: Math.round(sim.t), practica: !!this.practice });
    this.hostEnter(PHASE.RESULTS);
  }

  // ================= Partida (invitado) =================

  guestOnMatch(msg) {
    if (!msg) return;
    this.match = msg.m;
    this.roundPids = msg.pids;
    this.lastScored = msg.res;
    this.prevTotals = msg.prev;
    if (msg.vt !== undefined) {
      // Conservamos nuestro voto si el anfitrión aún no lo ha recibido
      const mine = this.vote?.r === msg.vt?.r ? this.vote?.v?.[this.selfSlot] : undefined;
      const hadWinner = !!this.vote?.w;
      this.vote = msg.vt;
      if (this.vote && mine !== undefined && !(this.selfSlot in this.vote.v) && !this.vote.w) this.vote.v[this.selfSlot] = mine;
      if (this.vote?.w && !hadWinner && msg.ph === PHASE.VOTE && this.phase === PHASE.VOTE) sfx('go');
    }
    if (Array.isArray(msg.rdy)) { const mine = this.ready.has(this.selfSlot); this.ready = new Set(msg.rdy); if (mine && msg.ph === PHASE.INTRO) this.ready.add(this.selfSlot); }
    const roundKey = this.match ? this.roundKey() : '';
    const inGame = [PHASE.INTRO, PHASE.COUNTDOWN, PHASE.PLAY].includes(msg.ph);
    if (msg.ph !== this.phase || (inGame && this.cur?.key !== roundKey)) this.enterPhase(msg.ph, msg.left);
    else {
      this.phaseEnd = performance.now() + msg.left * 1000;
      if (msg.ph === PHASE.INTRO) { this.showReady(); ui.introTime(msg.left); }
      if (msg.ph === PHASE.VOTE) this.showVote();
    }
  }

  // ================= Fases (todos) =================

  roundKey() { return `${this.match.round}-${this.match.tiebreak ? this.match.tiebreak.count : 'n'}-${currentGameId(this.match)}`; }

  enterPhase(phase, left = 0) {
    const prevPhase = this.phase;
    this.phase = phase;
    setMouseMode(false);
    this.phaseEnd = performance.now() + left * 1000;
    ui.clearTimers();
    const players = this.players;
    const needGame = [PHASE.INTRO, PHASE.COUNTDOWN, PHASE.PLAY].includes(phase);
    // La presentación siempre empieza con una simulación nueva (p. ej. al repetir tras migrar de anfitrión)
    if (needGame && this.match && (phase === PHASE.INTRO || !this.cur || this.cur.key !== this.roundKey())) this.setupMinigame();
    switch (phase) {
      case PHASE.LOBBY:
        this.endMinigame();
        stopMusic();
        ui.overlay(null);
        if (this.practice) { ui.show('practica'); this.showcase.menu(); this.practice = null; this.net?.leave(); this.reset(); return; }
        ui.show('sala');
        this.refreshLobby();
        break;
      case PHASE.VOTE:
        this.endMinigame();
        stopMusic();
        ui.touch(null);
        ui.show('juego');
        ui.hud({ title: '', time: null, info: '', scores: this.scoreList() });
        ui.prompt('');
        ui.spectator(false);
        this.voteCursor = this.vote?.v?.[this.selfSlot] ?? 0;
        ui.vote((this.vote?.c || []).map(byId), { round: this.match.round, rounds: this.match.rounds, duration: left });
        this.showVote();
        this.showcase.lobby(this.lobby.players.filter((p) => p.connected));
        break;
      case PHASE.INTRO: {
        ui.show('juego');
        ui.hud({ title: '', time: null, info: '', scores: this.practice ? [] : this.scoreList() });
        ui.prompt('');
        ui.spectator(false);
        const def = this.cur.def;
        if (prevPhase !== PHASE.INTRO || this.introKey !== this.roundKey()) { this.ready = new Set(); this.introAt = performance.now(); this.introKey = this.roundKey(); this.chat?.onGameStart(); }
        ui.intro(def, MINIGAMES, { round: this.match.round, rounds: this.match.rounds, tiebreak: !!this.match.tiebreak, duration: left, voted: this.vote?.r === this.match.round && !!this.vote?.w });
        this.showReady();
        stopMusic();
        break;
      }
      case PHASE.COUNTDOWN:
        ui.show('juego');
        ui.countdown(Math.round(left) || 3, this.cur.def);
        ui.touch(this.cur.def.controls, this.settings.tactil);
        break;
      case PHASE.PLAY:
        ui.show('juego');
        if (prevPhase === PHASE.COUNTDOWN) ui.go(); else ui.overlay(null);
        ui.hud({ title: `${this.cur.def.icon} ${this.cur.def.name}` });
        ui.setHelp(this.cur.def);
        setMouseMode(!!this.cur.def.controls?.mouse && this.cur.pids.includes(this.selfSlot));
        ui.spectator(this.selfSlot < 0 || !this.cur.pids.includes(this.selfSlot));
        ui.touch(this.cur.def.controls, this.settings.tactil && this.cur.pids.includes(this.selfSlot));
        if (this.cur.def.music !== false) playMusic(this.cur.seed);
        if (this.settings.tactil && matchMedia('(orientation: portrait)').matches && this.cur.def.controls?.move) ui.toast('📱 Gira el móvil para verlo mejor', 3000);
        break;
      case PHASE.RESULTS: {
        stopMusic();
        ui.touch(null);
        ui.prompt('');
        ui.spectator(false);
        const def = this.cur?.def || byId(this.lastScored && this.match ? this.match.history.at(-1)?.game : TIEBREAK_GAME);
        const res = this.lastScored || [];
        ui.results(def, res, players, this.selfSlot);
        const mine = res.find((e) => e.pid === this.selfSlot);
        if (mine) {
          recordGame(def.id, mine.rank, res.length);
          this.onStatsChanged?.();
          if (mine.rank === 1) { sfx('fanfare'); this.gfx.confetti(80); } else sfx('good');
        }
        break;
      }
      case PHASE.SCORES:
        this.endMinigame();
        ui.show('juego');
        ui.hud({ title: '', time: null, info: '', scores: [] });
        ui.scores(this.prevTotals || {}, this.match.totals, players, this.match.round + 1 >= this.match.rounds ? 'Marcador final' : `Marcador · ${this.match.round + 1}/${this.match.rounds}`);
        this.showcase.lobby(this.lobby.players.filter((p) => p.slot in this.match.totals));
        break;
      case PHASE.FINAL: {
        this.endMinigame();
        stopMusic();
        ui.touch(null);
        ui.show('juego');
        ui.hud({ title: '', time: null, info: '', scores: [] });
        const ranking = finalRanking(this.match);
        const awards = computeAwards(this.match);
        ui.final(ranking, players, this.selfSlot, awards, this.isHost);
        this.showcase.podium(ranking, players);
        sfx('fanfare');
        setTimeout(() => this.gfx.confetti(160), 400);
        const mine = ranking.find((e) => e.pid === this.selfSlot);
        if (mine && prevPhase !== PHASE.FINAL) {
          recordMatch(mine.rank, ranking.length);
          recordAwards(awards.filter((a) => a.pid === this.selfSlot).map((a) => a.id), ranking.length);
          this.onStatsChanged?.();
        }
        break;
      }
    }
  }

  setupMinigame() {
    this.endMinigame();
    const def = byId(currentGameId(this.match));
    const seed = roundSeed(this.match);
    const pids = (this.roundPids || []).slice();
    const sim = def.createSim(seed, pids, { short: !!this.match.tiebreak });
    for (const p of this.lobby.players) if (pids.includes(p.slot) && !p.connected) sim.dropPlayer(p.slot);
    const cur = { key: this.roundKey(), def, seed, pids, sim, view: null };
    this.cur = cur;
    this.remote = {};
    this.gfx.clearWorld();
    this.showcase.hide();
    def.loadView().then((mod) => {
      if (this.cur !== cur) return;
      cur.view = mod.createView({
        gfx: this.gfx, sim, players: this.players, selfPid: pids.includes(this.selfSlot) ? this.selfSlot : -1,
        sendAction: (data) => this.sendAction(data),
        ui: { prompt: (t) => ui.prompt(t), big: (t, c) => ui.big(t, c), toast: (t) => ui.toast(t), layer: document.getElementById('pantalla-juego'), get touchLabels() { return ui.touchLabels; } },
        sfx, rumble,
      });
    }).catch((e) => { console.error('No se pudo cargar la vista', e); ui.toast('Error cargando el minijuego'); });
  }

  endMinigame() {
    if (!this.cur) return;
    try { this.cur.view?.dispose?.(); } catch (e) { console.error(e); }
    this.cur = null;
    this.gfx.clearWorld();
    ui.prompt('');
  }

  sendAction(data) {
    if (!this.cur || this.phase !== PHASE.PLAY || !this.cur.pids.includes(this.selfSlot)) return;
    this.cur.sim.action(this.selfSlot, data); // predicción local
    if (!this.isHost) this.net.send('accion', data, this.hostPeer);
  }

  scoreList() {
    if (!this.match) return [];
    const pl = this.players;
    return standings(this.match.totals).map((e) => ({ name: pl[e.pid]?.name ?? '?', color: pl[e.pid]?.color ?? '#fff', score: e.score }));
  }

  // ================= Bucle =================

  /** Una vez por fotograma, antes de los ticks: lee el input local. */
  setLocalInput(inp) {
    // Ratón: la vista convierte la posición de pantalla en un punto del mundo (tx, tz)
    const aimAt = this.phase === PHASE.PLAY && inp.aim && this.cur?.view?.aimAt;
    const w = aimAt ? this.cur.view.aimAt(inp.sx, inp.sy) : null;
    if (w) { inp.tx = w.x; inp.tz = w.z; } else inp.aim = false;
    this.inp = inp;
    // Las pulsaciones solo se guardan durante el juego (si no, una A de la presentación se colaba al empezar)
    if (this.phase === PHASE.PLAY) {
      if (inp.aPress) this.latch.a = true;
      if (inp.bPress) this.latch.b = true;
    } else this.latch.a = this.latch.b = false;
    if (this.phase === PHASE.INTRO && (inp.aPress || inp.bPress)) this.markReady();
    if (this.phase === PHASE.VOTE && this.vote && !this.vote.w) {
      const n = this.vote.c.length;
      const d = (inp.right || inp.down ? 1 : 0) - (inp.left || inp.up ? 1 : 0);
      if (d) { this.voteCursor = (this.voteCursor + d + n) % n; sfx('click'); this.showVote(); }
      if (inp.aPress) this.castVote(this.voteCursor);
    }
  }

  /** Paso fijo de simulación (60 Hz). */
  tick(dt) {
    this.tickN++;
    const now = performance.now();
    if (this.isHost && this.phase === PHASE.VOTE && this.vote && !this.vote.w) {
      // Los bots votan al azar, cada uno a su ritmo
      for (const [slot, at] of Object.entries(this.voteBots)) {
        if (now < at) continue;
        delete this.voteBots[slot];
        this.hostVote(Number(slot), this.vote.r, Math.floor(this.botRng.next() * this.vote.c.length));
      }
    }
    if (this.isHost && this.phase !== PHASE.LOBBY && now >= this.phaseEnd && this.match) this.hostPhaseTimeout();
    const cur = this.cur;
    if (!cur || this.phase !== PHASE.PLAY) return;
    const local = { ...this.inp, aPress: this.latch.a, bPress: this.latch.b };
    this.latch.a = this.latch.b = false;
    const self = this.selfSlot;
    const playing = cur.pids.includes(self);
    if (this.isHost) {
      const inputs = {};
      const pl = this.players;
      for (const pid of cur.pids) {
        const p = pl[pid];
        if (!p) continue;
        if (pid === self) inputs[pid] = local;
        else if (p.bot) {
          inputs[pid] = cur.sim.botInput(pid, this.botRng) || {};
          const act = cur.sim.botAction?.(pid, this.botRng);
          if (act) cur.sim.action(pid, act);
        } else {
          const r = this.remote[pid];
          if (r?.arr) {
            const inp = unpackInput(r.arr, r.last);
            r.last = { aCount: inp.aCount, bCount: inp.bCount };
            inputs[pid] = inp;
          } else inputs[pid] = {};
        }
      }
      cur.sim.step(dt, inputs);
      if (cur.sim.t > cur.def.duration + 2) cur.sim.done = true; // tope por si un minijuego no termina solo
      if (this.tickN % SNAP_EVERY === 0 && this.mode !== 'solo') this.net.send('snap', [cur.key, cur.sim.snapshot()]);
      if (cur.sim.done) this.hostFinishMinigame();
    } else {
      cur.sim.step(dt, playing ? { [self]: local } : {});
      if (playing && this.tickN % INPUT_EVERY === 0) this.net.send('input', packInput(this.inp), this.hostPeer);
    }
  }

  /** Una vez por fotograma: vista y HUD. Devuelve true si hay minijuego en pantalla. */
  frame(dt) {
    const cur = this.cur;
    if (!cur?.view) return false;
    const playing = this.phase === PHASE.PLAY;
    cur.view.update(dt, playing ? this.inp : { mx: 0, my: 0 }, playing);
    if (playing) {
      const left = cur.def.showTimer === false ? null : Math.max(0, cur.def.duration - cur.sim.t);
      ui.hud({ time: left, info: cur.sim.hud(this.selfSlot) });
    }
    if (this.isHost || this.phase !== PHASE.PLAY) { /* nada */ }
    return true;
  }

  tapAt(nx, ny) {
    if (this.cur?.view?.onTap && this.phase === PHASE.PLAY) this.cur.view.onTap(nx, ny);
  }
}

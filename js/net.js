// Red P2P: salas con Trystero (WebRTC, señalización por trackers públicos de BitTorrent).
// También hay una sala "local" por BroadcastChannel (pestañas del mismo navegador, para pruebas)
// y una sala vacía para el modo solitario.

/**
 * Eventos de red. ¡SOLO CRECE AL FINAL! Nunca reordenar ni borrar: el índice es el nombre
 * de la acción en el cable ('e0', 'e1', ...).
 */
export const NET_EVENTS = [
  'hola', // 0 invitado → todos: {key, perfil, v}
  'sala', // 1 anfitrión → todos: estado del vestíbulo
  'input', // 2 invitado → anfitrión: [mx, my, botones, contA, contB]
  'accion', // 3 invitado → anfitrión: acción discreta del minijuego
  'snap', // 4 anfitrión → todos: instantánea del minijuego
  'partida', // 5 anfitrión → todos: estado de la partida (fase, ronda, totales...)
  'resultado', // 6 anfitrión → todos: clasificación del minijuego
  'expulsar', // 7 anfitrión → invitado: {motivo}
  'ping', // 8
  'pong', // 9
  'reaccion', // 10 cualquiera → todos: emoji
  'listo', // 11 invitado → anfitrión: {k: clave de ronda} ya ha leído la presentación
  'chat', // 12 cualquiera → todos: {t: texto} mensaje del chat
  'voto', // 13 invitado → anfitrión: {r: ronda, c: índice del candidato} en la votación del minijuego
];

export const APP_ID = 'partygames-p2p-v1';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export function makeRoomCode(rand = Math.random) {
  let s = '';
  for (let i = 0; i < 5; i++) s += CODE_CHARS[Math.floor(rand() * CODE_CHARS.length)];
  return s;
}

export function normalizeCode(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5);
}

export const isValidCode = (c) => /^[A-Z]{5}$/.test(c) && [...c].every((ch) => CODE_CHARS.includes(ch));

/** Envoltorio común sobre cualquier sala con la API de Trystero. */
export class Net {
  constructor(room, selfId) {
    this.room = room;
    this.selfId = selfId;
    this.handlers = {};
    this.senders = {};
    NET_EVENTS.forEach((name, i) => {
      const [send, get] = room.makeAction('e' + i);
      this.senders[name] = send;
      get((data, peerId) => {
        const h = this.handlers[name];
        if (h) {
          try { h(data, peerId); } catch (e) { console.error('Error en evento de red', name, e); }
        }
      });
    });
  }
  on(name, fn) { this.handlers[name] = fn; }
  send(name, data, peers) {
    try { this.senders[name](data, peers ?? null); } catch (e) { console.warn('No se pudo enviar', name, e); }
  }
  onPeerJoin(fn) { this.room.onPeerJoin(fn); }
  onPeerLeave(fn) { this.room.onPeerLeave(fn); }
  peers() { return Object.keys(this.room.getPeers?.() || {}); }
  leave() { try { this.room.leave(); } catch { /* ya cerrada */ } }
}

/** Sala real P2P. Carga Trystero solo cuando hace falta. */
export async function joinP2P(code) {
  const { joinRoom, selfId } = await import('../vendor/trystero/torrent.js');
  const room = joinRoom({ appId: APP_ID }, 'sala-' + code);
  return new Net(room, selfId);
}

/** Sala por BroadcastChannel (misma máquina y navegador). Útil para pruebas sin internet. */
export function joinLocal(code) {
  const selfId = 'L' + Math.random().toString(36).slice(2, 10);
  const ch = new BroadcastChannel('pg-sala-' + code);
  const actions = {};
  const peers = {};
  let onJoin = () => {}, onLeave = () => {};
  const post = (m) => ch.postMessage({ ...m, from: selfId });
  const seen = (id) => {
    const isNew = !peers[id];
    peers[id] = Date.now();
    if (isNew) onJoin(id);
  };
  ch.onmessage = ({ data: m }) => {
    if (m.from === selfId || (m.to && !m.to.includes(selfId))) return;
    if (m.type === 'bye') { if (peers[m.from]) { delete peers[m.from]; onLeave(m.from); } return; }
    if (m.type === 'hello') { seen(m.from); post({ type: 'hb' }); return; }
    seen(m.from);
    if (m.type === 'act') actions[m.action]?.(m.data, m.from);
  };
  const hb = setInterval(() => {
    post({ type: 'hb' });
    const now = Date.now();
    for (const [id, t] of Object.entries(peers)) if (now - t > 4000) { delete peers[id]; onLeave(id); }
  }, 1000);
  const room = {
    makeAction(name) {
      return [(data, to) => post({ type: 'act', action: name, data, to: to ? [].concat(to) : null }), (fn) => (actions[name] = fn)];
    },
    onPeerJoin: (fn) => (onJoin = fn),
    onPeerLeave: (fn) => (onLeave = fn),
    getPeers: () => ({ ...peers }),
    leave() { clearInterval(hb); post({ type: 'bye' }); ch.close(); },
  };
  addEventListener('pagehide', () => room.leave(), { once: true });
  setTimeout(() => post({ type: 'hello' }), 50);
  return new Net(room, selfId);
}

/** Sala sin nadie más (modo solitario / práctica). */
export function joinSolo() {
  const room = {
    makeAction: () => [() => {}, () => {}],
    onPeerJoin() {}, onPeerLeave() {}, getPeers: () => ({}), leave() {},
  };
  return new Net(room, 'solo');
}

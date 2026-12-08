// Chat de texto de la sala: mensajes cortos para todos los de la sala (en el vestíbulo y en partida).
// Viaja por el evento de red `chat` ({t: texto}); el nombre y el color se toman del jugador que lo
// envía según la sala, no del mensaje, para que nadie pueda hacerse pasar por otro.

const $ = (id) => document.getElementById(id);
export const CHAT_MAX = 140;
const HISTORY = 60;
const SEND_GAP = 700; // ms mínimos entre mensajes propios

/** Limpia un texto recibido o escrito: una línea, sin espacios de sobra y con tope de largo. */
export function cleanText(t) {
  return String(t ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX);
}

/** Antispam por remitente: como mucho `max` mensajes cada `win` ms. */
export function makeLimiter(max = 5, win = 4000) {
  const log = new Map();
  return (who, now) => {
    const l = (log.get(who) || []).filter((t) => now - t < win);
    if (l.length >= max) { log.set(who, l); return false; }
    l.push(now);
    log.set(who, l);
    return true;
  };
}

export function initChat(game, ui) {
  const box = $('chat'), panel = $('chat-panel'), list = $('chat-lista'), input = $('chat-texto');
  const badge = $('chat-aviso'), bubbles = $('chat-burbujas');
  let unread = 0, lastSend = 0, room = null;
  const allow = makeLimiter();

  const isOpen = () => !panel.hidden;
  function setUnread(n) { unread = n; badge.hidden = !n; badge.textContent = n > 9 ? '9+' : String(n); }
  function open(on) {
    panel.hidden = !on;
    bubbles.hidden = on;
    if (on) { setUnread(0); list.scrollTop = list.scrollHeight; setTimeout(() => input.focus(), 0); } else input.blur();
  }

  function add({ name, color, text, system = false }) {
    const li = document.createElement('li');
    if (system) { li.className = 'chat-sistema'; li.textContent = text; }
    else {
      const n = document.createElement('span');
      n.className = 'chat-nombre';
      n.style.color = color || '#24203f';
      n.textContent = name + ': ';
      li.append(n, document.createTextNode(text));
    }
    list.appendChild(li);
    while (list.children.length > HISTORY) list.firstChild.remove();
    list.scrollTop = list.scrollHeight;
    if (!isOpen() && !system) {
      setUnread(unread + 1);
      const b = document.createElement('div');
      b.className = 'chat-burbuja';
      const bn = document.createElement('b');
      bn.style.color = color || '#fff';
      bn.textContent = name + ': ';
      b.append(bn, document.createTextNode(text));
      bubbles.appendChild(b);
      while (bubbles.children.length > 3) bubbles.firstChild.remove();
      setTimeout(() => b.remove(), 6000);
    }
  }

  function send(text) {
    text = cleanText(text);
    if (!text || !game.net) return false;
    const now = performance.now();
    if (now - lastSend < SEND_GAP) return false;
    lastSend = now;
    game.net.send('chat', { t: text });
    const me = game.self;
    add({ name: me?.name ?? 'Yo', color: me?.color, text });
    return true;
  }

  $('chat-boton').onclick = () => open(!isOpen());
  $('chat-form').onsubmit = (e) => {
    e.preventDefault();
    if (send(input.value)) input.value = '';
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape') open(false); });
  // T abre el chat (si no se está escribiendo ya en otro sitio)
  addEventListener('keydown', (e) => {
    if (box.hidden || e.repeat) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.code === 'KeyT' && !isOpen()) { e.preventDefault(); open(true); }
  });

  return {
    /** Mensaje recibido por la red. */
    receive(d, peerId) {
      const text = cleanText(d?.t);
      if (!text || !allow(peerId, performance.now())) return;
      const p = game.lobby.players.find((x) => x.peerId === peerId);
      add({ name: p?.name ?? 'Alguien', color: p?.color, text });
    },
    /** Aviso del sistema dentro del chat (no salta como burbuja). */
    system(text) { add({ text, system: true }); },
    /** Cada fotograma: visible solo dentro de una sala con más gente (no en práctica ni contra bots). */
    update() {
      const inRoom = !!game.net && game.mode !== 'solo' && (ui.screen === 'sala' || ui.screen === 'juego');
      if (game.net !== room) {
        room = game.net;
        list.textContent = ''; bubbles.textContent = ''; setUnread(0); open(false);
      }
      if (box.hidden === inRoom) { box.hidden = !inRoom; if (!inRoom) open(false); }
      box.classList.toggle('en-sala', ui.screen === 'sala');
    },
    /** Al empezar un minijuego: el teclado vuelve al juego (si no hay nada a medio escribir, se cierra). */
    onGameStart() {
      if (!input.value.trim()) open(false); else input.blur();
    },
    send,
    open,
  };
}

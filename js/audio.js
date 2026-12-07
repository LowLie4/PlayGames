// Sonido 100 % sintetizado con WebAudio (sin archivos externos).
let ctx = null, master = null, sfxBus = null, musicBus = null;
let musicTimer = null;
const vol = { musica: 0.5, efectos: 0.8 };

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.connect(master);
  applyVolumes();
}

export function setVolumes(musica, efectos) {
  vol.musica = musica; vol.efectos = efectos;
  applyVolumes();
}
function applyVolumes() {
  if (!ctx) return;
  sfxBus.gain.value = vol.efectos;
  musicBus.gain.value = vol.musica * 0.35;
}

function tone({ f = 440, f2 = null, t = 0.15, type = 'sine', v = 0.3, at = 0, bus = sfxBus, attack = 0.005 }) {
  if (!ctx) return;
  const t0 = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t0);
  if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t0 + t);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(v, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + t);
  o.connect(g).connect(bus);
  o.start(t0);
  o.stop(t0 + t + 0.05);
}

function noise({ t = 0.2, v = 0.3, at = 0, freq = 1200, q = 0.8 }) {
  if (!ctx) return;
  const t0 = ctx.currentTime + at;
  const len = Math.ceil(ctx.sampleRate * t);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); g.gain.value = v;
  src.connect(f).connect(g).connect(sfxBus);
  src.start(t0);
}

const SFX = {
  click: () => tone({ f: 660, f2: 880, t: 0.06, type: 'triangle', v: 0.2 }),
  tick: () => tone({ f: 520, t: 0.12, type: 'square', v: 0.15 }),
  go: () => { tone({ f: 784, t: 0.35, type: 'square', v: 0.18 }); tone({ f: 1046, t: 0.35, type: 'triangle', v: 0.2, at: 0.02 }); },
  whoosh: () => noise({ t: 0.25, v: 0.25, freq: 900, q: 0.6 }),
  swap: () => tone({ f: 300, f2: 420, t: 0.12, type: 'triangle', v: 0.12 }),
  pick: () => tone({ f: 880, f2: 1320, t: 0.1, type: 'triangle', v: 0.2 }),
  good: () => [523, 659, 784].forEach((f, i) => tone({ f, t: 0.18, type: 'triangle', v: 0.22, at: i * 0.07 })),
  bad: () => { tone({ f: 300, f2: 180, t: 0.35, type: 'sawtooth', v: 0.12 }); },
  bump: () => { tone({ f: 180, f2: 90, t: 0.15, type: 'sine', v: 0.35 }); noise({ t: 0.08, v: 0.15, freq: 400 }); },
  smash: () => { tone({ f: 140, f2: 60, t: 0.25, type: 'square', v: 0.2 }); noise({ t: 0.15, v: 0.3, freq: 600 }); },
  dash: () => noise({ t: 0.18, v: 0.18, freq: 1800, q: 1.2 }),
  fall: () => tone({ f: 700, f2: 120, t: 0.7, type: 'triangle', v: 0.2 }),
  jump: () => tone({ f: 330, f2: 660, t: 0.14, type: 'square', v: 0.1 }),
  coin: () => { tone({ f: 988, t: 0.07, type: 'square', v: 0.12 }); tone({ f: 1319, t: 0.2, type: 'square', v: 0.12, at: 0.07 }); },
  points: () => tone({ f: 1200 + Math.random() * 300, t: 0.05, type: 'triangle', v: 0.08 }),
  fanfare: () => [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone({ f, t: i === 5 ? 0.6 : 0.16, type: 'square', v: 0.13, at: i * 0.13 })),
  roulette: () => tone({ f: 900 + Math.random() * 200, t: 0.03, type: 'square', v: 0.06 }),
  join: () => { tone({ f: 600, t: 0.1, type: 'triangle', v: 0.2 }); tone({ f: 900, t: 0.15, type: 'triangle', v: 0.2, at: 0.08 }); },
  // Notas de los pads (Secuencia) y del ritmo
  note0: () => tone({ f: 392, t: 0.32, type: 'triangle', v: 0.25 }),
  note1: () => tone({ f: 494, t: 0.32, type: 'triangle', v: 0.25 }),
  note2: () => tone({ f: 587, t: 0.32, type: 'triangle', v: 0.25 }),
  note3: () => tone({ f: 784, t: 0.32, type: 'triangle', v: 0.25 }),
  pop: () => { noise({ t: 0.06, v: 0.35, freq: 2500, q: 0.7 }); tone({ f: 900, f2: 300, t: 0.08, type: 'square', v: 0.08 }); },
  boom: () => { tone({ f: 120, f2: 30, t: 0.7, type: 'sawtooth', v: 0.3 }); noise({ t: 0.6, v: 0.5, freq: 300, q: 0.5 }); },
  beat: () => { tone({ f: 150, f2: 50, t: 0.12, type: 'sine', v: 0.45 }); noise({ t: 0.03, v: 0.12, freq: 5000, q: 1 }); },
  hihat: () => noise({ t: 0.04, v: 0.1, freq: 7000, q: 1.5 }),
  splash: () => { noise({ t: 0.3, v: 0.3, freq: 700, q: 0.4 }); tone({ f: 400, f2: 200, t: 0.2, type: 'sine', v: 0.15 }); },
  baa: () => { tone({ f: 330, f2: 300, t: 0.35, type: 'sawtooth', v: 0.06 }); tone({ f: 335, f2: 305, t: 0.35, type: 'square', v: 0.03 }); },
  hoot: () => { tone({ f: 420, f2: 380, t: 0.28, type: 'sine', v: 0.3 }); tone({ f: 400, f2: 340, t: 0.45, type: 'sine', v: 0.3, at: 0.32 }); },
  bonk: () => { tone({ f: 260, f2: 120, t: 0.12, type: 'square', v: 0.18 }); noise({ t: 0.06, v: 0.25, freq: 1500 }); },
  clack: () => { tone({ f: 1400, f2: 900, t: 0.05, type: 'square', v: 0.12 }); noise({ t: 0.04, v: 0.2, freq: 3000 }); },
  leave: () => { tone({ f: 600, t: 0.1, type: 'triangle', v: 0.2 }); tone({ f: 400, t: 0.15, type: 'triangle', v: 0.2, at: 0.08 }); },
};

export function sfx(name) {
  if (!ctx) return;
  try { SFX[name]?.(); } catch { /* ignorar */ }
}

// ---- Música procedimental: bucle alegre en pentatónica ----
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16];
export function playMusic(seed = 1, bpm = 118) {
  stopMusic();
  if (!ctx) return;
  let s = seed >>> 0 || 1;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const root = 196 * Math.pow(2, Math.floor(rnd() * 5) / 12);
  const melody = Array.from({ length: 16 }, () => (rnd() < 0.7 ? SCALE[Math.floor(rnd() * SCALE.length)] : null));
  const bass = [0, 0, 7, 5].map((x) => x - 12);
  const step = 60 / bpm / 2;
  let i = 0;
  let next = ctx.currentTime + 0.1;
  const sched = () => {
    while (next < ctx.currentTime + 0.3) {
      const at = next - ctx.currentTime;
      const m = melody[i % 16];
      if (m != null) tone({ f: root * Math.pow(2, m / 12) * 2, t: step * 0.9, type: 'triangle', v: 0.18, at, bus: musicBus });
      if (i % 4 === 0) tone({ f: root * Math.pow(2, bass[(i / 4) % 4] / 12), t: step * 3, type: 'sine', v: 0.35, at, bus: musicBus });
      if (i % 2 === 1) tone({ f: 4000, t: 0.03, type: 'square', v: 0.02, at, bus: musicBus });
      i++;
      next += step;
    }
  };
  musicTimer = setInterval(sched, 100);
  sched();
}
export function stopMusic() {
  if (musicTimer) clearInterval(musicTimer);
  musicTimer = null;
}

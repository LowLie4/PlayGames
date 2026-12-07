// Generador pseudoaleatorio determinista (mulberry32).
// Todo lo aleatorio que deba verse igual en todos los clientes usa esto con una semilla compartida.

export function hashString(str) {
  // FNV-1a de 32 bits
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function mixSeed(...parts) {
  return hashString(parts.join('|'));
}

export function makeRng(seed) {
  let s = (typeof seed === 'string' ? hashString(seed) : seed >>> 0) || 0x9e3779b9;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    /** Real en [a, b) */
    range: (a, b) => a + (b - a) * next(),
    /** Entero en [a, b] (ambos incluidos) */
    int: (a, b) => a + Math.floor(next() * (b - a + 1)),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    chance: (p) => next() < p,
    shuffle(arr) {
      const a = arr.slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    },
  };
}

/** Semilla nueva no determinista (solo la genera el anfitrión). */
export function freshSeed() {
  return (Math.random() * 0xffffffff) >>> 0;
}

// Render 3D con Three.js: escena común, luces, cámara con vibración, partículas,
// confeti y los personajes animales low-poly (diseño propio).
import * as THREE from 'three';

export const QUALITY = {
  baja: { ratio: 0.75, shadows: false, mapSize: 512, particles: 0.4 },
  media: { ratio: 1.25, shadows: true, mapSize: 1024, particles: 0.7 },
  alta: { ratio: 2, shadows: true, mapSize: 2048, particles: 1 },
};

const mats = new Map();
/** Material cartoon cacheado por color. */
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, flatShading: true, ...opts }));
  return mats.get(key);
}

export class Gfx {
  constructor(canvas, quality = 'media') {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'baja', powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#8fd3ff');
    this.scene.fog = new THREE.Fog('#bfe6ff', 40, 120);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
    this.camera.position.set(0, 10, 14);
    this.camTarget = new THREE.Vector3();
    this.camPos = this.camera.position.clone();
    this.camLook = new THREE.Vector3();
    this.shakeAmt = 0;
    this.hemi = new THREE.HemisphereLight('#ffffff', '#88aa66', 1.6);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff4dd', 2.2);
    this.sun.position.set(12, 25, 10);
    this.sun.shadow.camera.left = -25; this.sun.shadow.camera.right = 25;
    this.sun.shadow.camera.top = 25; this.sun.shadow.camera.bottom = -25;
    this.sun.shadow.camera.far = 80;
    this.scene.add(this.sun, this.sun.target);
    this.world = new THREE.Group();
    this.scene.add(this.world);
    this.fxGroup = new THREE.Group();
    this.scene.add(this.fxGroup);
    this.particles = [];
    this.addSky();
    this.setQuality(quality);
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  setQuality(q) {
    this.quality = QUALITY[q] ? q : 'media';
    const Q = QUALITY[this.quality];
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, Q.ratio));
    this.renderer.shadowMap.enabled = Q.shadows;
    this.sun.castShadow = Q.shadows;
    this.sun.shadow.mapSize.set(Q.mapSize, Q.mapSize);
    if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    this.resize();
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  addSky() {
    const geo = new THREE.SphereGeometry(200, 24, 12);
    const top = new THREE.Color('#5ab8ff'), bottom = new THREE.Color('#dff4ff');
    const cols = [];
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const t = Math.max(0, Math.min(1, pos.getY(i) / 200 + 0.2));
      const c = bottom.clone().lerp(top, t);
      cols.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    this.sky = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }));
    this.scene.add(this.sky);
    // Nubes sencillas
    const cloud = mat('#ffffff', { roughness: 1 });
    this.clouds = new THREE.Group();
    this.scene.add(this.clouds);
    for (let i = 0; i < 10; i++) {
      const g = new THREE.Group();
      for (let j = 0; j < 4; j++) {
        const s = new THREE.Mesh(new THREE.IcosahedronGeometry(2 + Math.random() * 2, 0), cloud);
        s.position.set(j * 2.5 - 4, Math.random(), Math.random() * 2);
        g.add(s);
      }
      const a = (i / 10) * Math.PI * 2;
      g.position.set(Math.cos(a) * 90, 25 + Math.random() * 15, Math.sin(a) * 90);
      g.lookAt(0, g.position.y, 0);
      this.clouds.add(g);
    }
  }

  /** Modo noche (Linterna): casi sin luz ambiente, sin cielo y con niebla oscura. Se deshace con night(false). */
  night(on) {
    if (on && !this._day) {
      this._day = { h: this.hemi.intensity, s: this.sun.intensity, bg: this.scene.background, fog: this.scene.fog };
      this.hemi.intensity = 0.06;
      this.sun.intensity = 0;
      this.scene.background = new THREE.Color('#05040c');
      this.scene.fog = new THREE.Fog('#05040c', 12, 30);
      if (this.sky) this.sky.visible = false;
      if (this.clouds) this.clouds.visible = false;
    } else if (!on && this._day) {
      this.hemi.intensity = this._day.h;
      this.sun.intensity = this._day.s;
      this.scene.background = this._day.bg;
      this.scene.fog = this._day.fog;
      if (this.sky) this.sky.visible = true;
      if (this.clouds) this.clouds.visible = true;
      this._day = null;
    }
  }

  /** Borra todo lo del minijuego anterior. */
  clearWorld() {
    this.world.traverse((o) => {
      if (o.isMesh || o.isLine) {
        o.geometry?.dispose();
        // Una malla puede llevar un material o una lista de materiales (uno por cara)
        const list = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        for (const m of list) if (m && !m.userData?.shared && ![...mats.values()].includes(m)) m.dispose?.();
      }
      if (o.isSprite) { o.material.map?.dispose(); o.material.dispose(); }
    });
    this.scene.remove(this.world);
    this.world = new THREE.Group();
    this.scene.add(this.world);
    for (const p of this.particles) this.fxGroup.remove(p.mesh);
    this.particles = [];
  }

  /** Punto del plano horizontal y = h bajo la posición de pantalla (sx, sy en -1..1), o null. */
  groundPoint(sx, sy, h = 0) {
    this._ray ||= new THREE.Raycaster();
    this._ray.setFromCamera({ x: sx, y: sy }, this.camera);
    const { origin: o, direction: d } = this._ray.ray;
    if (Math.abs(d.y) < 1e-4) return null;
    const k = (h - o.y) / d.y;
    return k > 0 ? { x: o.x + d.x * k, z: o.z + d.z * k } : null;
  }

  /** Cámara suave hacia una posición/objetivo. */
  setCamera(pos, look, k = 1) {
    this.camPos.lerp(pos, k);
    this.camLook.lerp(look, k);
  }

  shake(a = 0.3) { this.shakeAmt = Math.min(1.2, this.shakeAmt + a); }

  /** Estallido de partículas (cubitos de colores). */
  burst(pos, color = '#ffffff', n = 14, speed = 5, life = 0.8) {
    n = Math.max(2, Math.round(n * QUALITY[this.quality].particles));
    const geo = this._pgeo ||= new THREE.BoxGeometry(0.18, 0.18, 0.18);
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(geo, mat(color));
      m.position.copy(pos);
      const a = Math.random() * Math.PI * 2, e = Math.random() * 0.8 + 0.2;
      this.particles.push({
        mesh: m, life, max: life,
        v: new THREE.Vector3(Math.cos(a) * speed * (1 - e * 0.5), e * speed * 1.2, Math.sin(a) * speed * (1 - e * 0.5)),
        g: 14, spin: Math.random() * 10,
      });
      this.fxGroup.add(m);
    }
  }

  /** Confeti delante de la cámara. */
  confetti(n = 120) {
    n = Math.round(n * QUALITY[this.quality].particles);
    const geo = this._cgeo ||= new THREE.PlaneGeometry(0.25, 0.14);
    const cols = ['#ff5a5f', '#ffb400', '#3ec300', '#00a6ed', '#9b5de5', '#f15bb5'];
    const fwd = new THREE.Vector3();
    this.camera.getWorldDirection(fwd);
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(geo, mat(cols[i % cols.length], { side: THREE.DoubleSide }));
      const p = this.camera.position.clone().addScaledVector(fwd, 8 + Math.random() * 6);
      p.x += (Math.random() - 0.5) * 16; p.y += 5 + Math.random() * 5; p.z += (Math.random() - 0.5) * 6;
      m.position.copy(p);
      this.particles.push({ mesh: m, life: 4, max: 4, v: new THREE.Vector3((Math.random() - 0.5) * 2, -1 - Math.random() * 2, (Math.random() - 0.5) * 2), g: 0.6, spin: 4 + Math.random() * 6, flutter: true });
      this.fxGroup.add(m);
    }
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) { this.fxGroup.remove(p.mesh); this.particles.splice(i, 1); continue; }
      p.v.y -= p.g * dt;
      if (p.flutter) { p.v.x += Math.sin(p.life * 5 + i) * dt * 2; p.v.y = Math.max(p.v.y, -2.5); }
      p.mesh.position.addScaledVector(p.v, dt);
      p.mesh.rotation.x += p.spin * dt; p.mesh.rotation.z += p.spin * 0.7 * dt;
      const s = Math.min(1, p.life / (p.max * 0.3));
      p.mesh.scale.setScalar(s);
    }
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 2.5);
    this.camera.position.copy(this.camPos);
    if (this.shakeAmt > 0) {
      const s = this.shakeAmt * this.shakeAmt * 0.5;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
    }
    this.camera.lookAt(this.camLook);
    this.renderer.render(this.scene, this.camera);
  }
}

// ---------------- Personajes ----------------

const BLACK = '#222233', WHITE = '#ffffff', PINK = '#ff9eb5', ORANGE = '#ff9a1f';

function shade(hex, k) {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + k)));
  return '#' + c.getHexString();
}

function ball(r, color, detail = 1) {
  const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, detail), mat(color));
  m.castShadow = true;
  return m;
}

/**
 * Crea un animal redondo y simpático. El frente mira hacia +Z.
 * Devuelve un Group con `userData.parts` para animarlo con `animateAnimal`.
 */
export function makeAnimal(animal = 'gato', color = '#ff5a5f', look = null) {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const dark = shade(color, -0.15), light = shade(color, 0.25);
  const torso = ball(0.5, color);
  torso.scale.set(1, 0.9, 0.95);
  torso.position.y = 0.55;
  body.add(torso);
  const belly = ball(0.36, animal === 'pinguino' ? WHITE : light);
  belly.scale.set(1, 1, 0.5);
  belly.position.set(0, 0.5, 0.3);
  body.add(belly);
  const head = new THREE.Group();
  head.position.y = 1.25;
  body.add(head);
  const skull = ball(0.48, color);
  head.add(skull);
  // Ojos
  for (const sx of [-1, 1]) {
    const eye = ball(0.085, BLACK, 0);
    eye.position.set(0.17 * sx, 0.06, 0.41);
    eye.scale.set(1, 1.25, 0.6);
    head.add(eye);
    const hl = ball(0.03, WHITE, 0);
    hl.position.set(0.17 * sx + 0.02, 0.1, 0.47);
    head.add(hl);
    const cheek = ball(0.07, PINK, 0);
    cheek.position.set(0.3 * sx, -0.1, 0.33);
    cheek.scale.set(1, 0.6, 0.4);
    head.add(cheek);
  }
  const add = (m, x, y, z) => { m.position.set(x, y, z); head.add(m); return m; };
  switch (animal) {
    case 'gato':
      for (const sx of [-1, 1]) {
        const e = add(new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.32, 4), mat(dark)), 0.27 * sx, 0.42, 0);
        e.rotation.z = -0.35 * sx;
      }
      add(ball(0.05, PINK, 0), 0, -0.04, 0.47);
      break;
    case 'perro':
      for (const sx of [-1, 1]) {
        const e = add(ball(0.18, dark), 0.42 * sx, 0.05, -0.02);
        e.scale.set(0.5, 1.3, 0.9); e.rotation.z = 0.3 * sx;
      }
      add(ball(0.17, light), 0, -0.12, 0.38).scale.set(1.2, 0.8, 0.9);
      add(ball(0.07, BLACK, 0), 0, -0.04, 0.53);
      break;
    case 'conejo':
      for (const sx of [-1, 1]) {
        const e = add(ball(0.13, color), 0.17 * sx, 0.68, -0.05);
        e.scale.set(0.7, 2.6, 0.6); e.rotation.z = -0.15 * sx;
        const inner = add(ball(0.08, PINK, 0), 0.17 * sx, 0.68, 0.02);
        inner.scale.set(0.6, 2.8, 0.4); inner.rotation.z = -0.15 * sx;
      }
      add(ball(0.05, PINK, 0), 0, -0.05, 0.47);
      break;
    case 'oso':
      for (const sx of [-1, 1]) add(ball(0.15, dark), 0.33 * sx, 0.36, -0.05);
      add(ball(0.16, light), 0, -0.13, 0.38).scale.set(1.2, 0.85, 0.9);
      add(ball(0.06, BLACK, 0), 0, -0.07, 0.52);
      break;
    case 'rana':
      for (const sx of [-1, 1]) {
        add(ball(0.17, color), 0.22 * sx, 0.38, 0.1);
        add(ball(0.1, WHITE, 0), 0.22 * sx, 0.42, 0.22);
        add(ball(0.06, BLACK, 0), 0.22 * sx, 0.43, 0.3);
      }
      head.children.filter((c) => c.geometry?.parameters?.radius === 0.085).forEach((c) => (c.visible = false));
      add(new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 4, 12, Math.PI), mat(BLACK)), 0, -0.12, 0.42).rotation.z = Math.PI;
      break;
    case 'cerdo': {
      const sn = add(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.12, 10), mat(PINK)), 0, -0.08, 0.47);
      sn.rotation.x = Math.PI / 2;
      for (const sx of [-1, 1]) {
        add(ball(0.03, BLACK, 0), 0.05 * sx, -0.08, 0.54);
        const e = add(new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.22, 4), mat(dark)), 0.3 * sx, 0.38, 0.05);
        e.rotation.z = -0.5 * sx; e.rotation.x = 0.4;
      }
      break;
    }
    case 'zorro':
      for (const sx of [-1, 1]) {
        const e = add(new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.42, 4), mat(dark)), 0.27 * sx, 0.45, -0.03);
        e.rotation.z = -0.3 * sx;
      }
      add(new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.3, 6), mat(WHITE)), 0, -0.12, 0.47).rotation.x = Math.PI / 2;
      add(ball(0.05, BLACK, 0), 0, -0.1, 0.62);
      break;
    case 'pinguino': {
      add(ball(0.33, WHITE), 0, -0.05, 0.22).scale.set(1, 0.9, 0.7);
      const bk = add(new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 6), mat(ORANGE)), 0, -0.08, 0.52);
      bk.rotation.x = Math.PI / 2;
      head.children.filter((c) => c.geometry?.parameters?.radius === 0.085).forEach((c) => c.position.setZ(0.47));
      break;
    }
  }
  // Pies y manos
  const feet = [], hands = [];
  for (const sx of [-1, 1]) {
    const f = ball(0.16, animal === 'pinguino' ? ORANGE : dark, 0);
    f.scale.set(1, 0.6, 1.3);
    f.position.set(0.22 * sx, 0.1, 0.05);
    g.add(f);
    feet.push(f);
    const h = ball(0.13, color, 0);
    h.position.set(0.5 * sx, 0.6, 0.05);
    body.add(h);
    hands.push(h);
  }
  // Colita
  const tail = ball(animal === 'zorro' ? 0.2 : 0.1, animal === 'zorro' ? WHITE : dark, 0);
  tail.position.set(0, 0.4, -0.5);
  if (animal === 'zorro') tail.scale.set(0.8, 0.8, 1.8);
  body.add(tail);
  // Sombra falsa (para calidad baja)
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.5, 16), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.22, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.02;
  g.add(blob);
  g.userData.parts = { body, head, feet, hands, blob, torso, skull, tail };
  g.userData.phase = Math.random() * 10;
  if (look) dressAnimal(g, look, color, animal);
  return g;
}

/**
 * Anima un animal. speed: velocidad horizontal; air: si está en el aire.
 */
export function animateAnimal(g, t, { speed = 0, air = false, happy = false, sad = false } = {}) {
  const { body, head, feet, hands } = g.userData.parts;
  const ph = t * (6 + speed * 1.6) + g.userData.phase;
  const mv = Math.min(1, speed / 4);
  body.position.y = air ? 0.1 : Math.abs(Math.sin(ph)) * 0.12 * mv + Math.sin(t * 2 + g.userData.phase) * 0.02;
  body.rotation.z = Math.sin(ph) * 0.08 * mv;
  feet[0].position.z = 0.05 + Math.sin(ph) * 0.18 * mv;
  feet[1].position.z = 0.05 - Math.sin(ph) * 0.18 * mv;
  const arm = air ? 1.2 : happy ? 1.4 + Math.sin(t * 14) * 0.3 : Math.sin(ph) * 0.3 * mv;
  hands[0].position.y = 0.6 + Math.max(0, arm) * 0.35;
  hands[1].position.y = 0.6 + Math.max(0, happy ? arm : -arm) * 0.35;
  head.rotation.x = sad ? 0.35 : happy ? -0.2 : 0;
  if (happy) body.position.y += Math.abs(Math.sin(t * 9)) * 0.3;
  if (g.userData.prop) g.userData.prop.rotation.y = t * 12;
}

// ---------------- Vestuario (accesorios y pieles) ----------------

const GOLD = '#ffc83d';
const goldMat = () => mat(GOLD, { metalness: 0.7, roughness: 0.25 });

/** Color que contrasta con el del animal (para manchas, rayas...). */
function contrast(color, k = 0.28) {
  const c = new THREE.Color(color);
  const hsl = {};
  c.getHSL(hsl);
  return shade(color, hsl.l > 0.3 ? -k : k);
}

function mesh(geo, material, x = 0, y = 0, z = 0, parent = null) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  if (parent) parent.add(m);
  return m;
}

function heartShape(s) {
  const sh = new THREE.Shape();
  sh.moveTo(0, -0.9 * s);
  sh.bezierCurveTo(-1.2 * s, -0.1 * s, -0.7 * s, 0.9 * s, 0, 0.35 * s);
  sh.bezierCurveTo(0.7 * s, 0.9 * s, 1.2 * s, -0.1 * s, 0, -0.9 * s);
  return sh;
}
function starShape(r) {
  const sh = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2, rr = i % 2 ? r * 0.45 : r;
    if (i === 0) sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  return sh;
}

/** Puntos repartidos por una esfera (sin el frente de la barriga), siempre los mismos. */
function spots(n, frontCut = 0.45) {
  const out = [];
  for (let i = 0; out.length < n && i < n * 4; i++) {
    const y = 1 - ((i + 0.5) / (n * 2)) * 2 * 0.85;
    const r = Math.sqrt(1 - y * y), a = i * 2.39996;
    const d = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    if (d.z > frontCut && Math.abs(d.y) < 0.6) continue;
    out.push(d);
  }
  return out;
}

function addSpots(parent, center, radius, scale, dirs, size, material) {
  const zAxis = new THREE.Vector3(0, 0, 1);
  for (const d of dirs) {
    const m = mesh(new THREE.IcosahedronGeometry(size, 0), material);
    m.scale.set(1, 1, 0.3);
    m.quaternion.setFromUnitVectors(zAxis, d);
    m.position.set(center.x + d.x * radius * scale.x, center.y + d.y * radius * scale.y, center.z + d.z * radius * scale.z);
    parent.add(m);
  }
}

/** Pone accesorios y piel a un animal hecho con makeAnimal. look = {sombrero, gafas, cuello, piel}. */
export function dressAnimal(g, look, color = '#ff5a5f', animal = 'gato') {
  const { body, head, hands, feet, torso, skull, tail } = g.userData.parts;
  const grp = (parent) => { const x = new THREE.Group(); parent.add(x); return x; };
  // ----- Sombrero -----
  const h = grp(head);
  switch (look.sombrero) {
    case 'fiesta': {
      const c = mesh(new THREE.ConeGeometry(0.2, 0.52, 10), mat('#f15bb5'), 0.06, 0.66, 0, h);
      c.rotation.z = -0.2;
      for (let i = 0; i < 3; i++) mesh(new THREE.TorusGeometry(0.15 - i * 0.045, 0.025, 4, 12), mat('#ffd23f'), 0.06 + 0.035 * i, 0.5 + i * 0.13, 0, h).rotation.set(Math.PI / 2, 0.2, 0);
      mesh(new THREE.IcosahedronGeometry(0.07, 0), mat('#ffd23f'), 0.15, 0.92, 0, h);
      break;
    }
    case 'gorra': {
      const dome = mesh(new THREE.SphereGeometry(0.44, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat('#00a6ed'), 0, 0.2, 0, h);
      dome.scale.y = 0.75;
      const visor = mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 14, 1, false, -Math.PI / 2, Math.PI), mat('#0077b6'), 0, 0.22, 0.3, h);
      visor.scale.z = 1.2;
      mesh(new THREE.IcosahedronGeometry(0.05, 0), mat('#0077b6'), 0, 0.53, 0, h);
      break;
    }
    case 'lana': {
      const dome = mesh(new THREE.SphereGeometry(0.47, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat('#e63946'), 0, 0.14, 0, h);
      dome.scale.y = 0.9;
      mesh(new THREE.TorusGeometry(0.46, 0.06, 6, 20), mat('#ffffff'), 0, 0.16, 0, h).rotation.x = Math.PI / 2;
      mesh(new THREE.IcosahedronGeometry(0.12, 1), mat('#ffffff'), 0, 0.62, 0, h);
      break;
    }
    case 'chistera':
      mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 18), mat('#24203f'), 0, 0.4, 0, h);
      mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.5, 16), mat('#24203f'), 0, 0.66, 0, h);
      mesh(new THREE.CylinderGeometry(0.255, 0.255, 0.09, 16), mat('#e63946'), 0, 0.47, 0, h);
      h.rotation.z = -0.12;
      break;
    case 'helice': {
      const dome = mesh(new THREE.SphereGeometry(0.34, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat('#ffd23f'), 0, 0.3, 0, h);
      dome.scale.y = 0.7;
      mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.2, 6), mat('#24203f'), 0, 0.6, 0, h);
      const prop = new THREE.Group();
      prop.position.y = 0.7;
      h.add(prop);
      mesh(new THREE.BoxGeometry(0.7, 0.02, 0.1), mat('#e63946'), 0, 0, 0, prop);
      mesh(new THREE.BoxGeometry(0.1, 0.02, 0.7), mat('#00a6ed'), 0, 0, 0, prop);
      g.userData.prop = prop;
      break;
    }
    case 'vaquero':
      mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.04, 20), mat('#a0693b'), 0, 0.4, 0, h).scale.z = 0.85;
      mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.34, 14), mat('#a0693b'), 0, 0.58, 0, h);
      mesh(new THREE.CylinderGeometry(0.305, 0.305, 0.07, 14), mat('#5c3d2e'), 0, 0.46, 0, h);
      break;
    case 'casco': {
      const dome = mesh(new THREE.SphereGeometry(0.47, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat('#ffb703'), 0, 0.16, 0, h);
      dome.scale.y = 0.85;
      mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.04, 18), mat('#ffb703'), 0, 0.17, 0.04, h);
      mesh(new THREE.BoxGeometry(0.1, 0.08, 0.7), mat('#f48c06'), 0, 0.55, 0, h);
      break;
    }
    case 'corona': {
      mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.16, 16, 1, true), mat(GOLD, { metalness: 0.7, roughness: 0.25, side: THREE.DoubleSide }), 0, 0.5, 0, h);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        mesh(new THREE.ConeGeometry(0.06, 0.16, 4), goldMat(), Math.sin(a) * 0.26, 0.65, Math.cos(a) * 0.26, h);
      }
      mesh(new THREE.IcosahedronGeometry(0.05, 0), mat('#e63946'), 0, 0.5, 0.28, h);
      break;
    }
  }
  // ----- Gafas -----
  const ez = animal === 'pinguino' ? 0.53 : 0.47;
  const gl = grp(head);
  const frame = mat('#24203f');
  switch (look.gafas) {
    case 'redondas':
      for (const sx of [-1, 1]) mesh(new THREE.TorusGeometry(0.11, 0.022, 6, 16), frame, 0.17 * sx, 0.06, ez, gl);
      mesh(new THREE.BoxGeometry(0.12, 0.025, 0.025), frame, 0, 0.08, ez + 0.01, gl);
      break;
    case 'sol':
      for (const sx of [-1, 1]) mesh(new THREE.BoxGeometry(0.24, 0.14, 0.04), mat('#111122', { metalness: 0.3, roughness: 0.2 }), 0.16 * sx, 0.07, ez + 0.01, gl);
      mesh(new THREE.BoxGeometry(0.5, 0.035, 0.03), frame, 0, 0.13, ez + 0.01, gl);
      break;
    case 'corazon':
      for (const sx of [-1, 1]) {
        const m = mesh(new THREE.ExtrudeGeometry(heartShape(0.13), { depth: 0.03, bevelEnabled: false }), mat('#ff4d8d'), 0.17 * sx, 0.07, ez - 0.01, gl);
        m.rotation.z = Math.PI;
      }
      mesh(new THREE.BoxGeometry(0.1, 0.025, 0.025), mat('#ff4d8d'), 0, 0.08, ez + 0.01, gl);
      break;
    case 'buceo': {
      mesh(new THREE.BoxGeometry(0.52, 0.22, 0.08), mat('#48cae4', { transparent: true, opacity: 0.55 }), 0, 0.07, ez, gl);
      mesh(new THREE.BoxGeometry(0.56, 0.26, 0.05), mat('#ff8c42'), 0, 0.07, ez - 0.04, gl);
      mesh(new THREE.TorusGeometry(0.49, 0.03, 4, 24), mat('#ff8c42'), 0, 0.07, 0, gl).rotation.x = Math.PI / 2;
      break;
    }
    case 'monoculo':
      mesh(new THREE.TorusGeometry(0.12, 0.022, 6, 16), goldMat(), 0.17, 0.06, ez + 0.01, gl);
      mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.4, 4), goldMat(), 0.26, -0.15, ez - 0.03, gl).rotation.z = 0.3;
      break;
    case 'antifaz': {
      const band = mesh(new THREE.CylinderGeometry(0.495, 0.495, 0.17, 20, 1, true, -1.25, 2.5), mat('#24203f', { side: THREE.DoubleSide }), 0, 0.07, 0, gl);
      band.castShadow = false;
      for (const sx of [-1, 1]) {
        const hole = mesh(new THREE.IcosahedronGeometry(0.075, 1), mat('#ffffff'), 0.17 * sx, 0.07, ez + 0.03, gl);
        hole.scale.set(1.2, 0.8, 0.3);
        mesh(new THREE.IcosahedronGeometry(0.035, 0), mat(BLACK), 0.17 * sx, 0.07, ez + 0.06, gl);
      }
      break;
    }
    case 'estrella':
      for (const sx of [-1, 1]) mesh(new THREE.ExtrudeGeometry(starShape(0.14), { depth: 0.03, bevelEnabled: false }), mat('#ffd23f', { emissive: '#ffb400', emissiveIntensity: 0.3 }), 0.17 * sx, 0.07, ez - 0.01, gl);
      mesh(new THREE.BoxGeometry(0.08, 0.025, 0.025), mat('#ffd23f'), 0, 0.08, ez + 0.01, gl);
      break;
  }
  // ----- Cuello -----
  const nk = grp(body);
  switch (look.cuello) {
    case 'pajarita':
      for (const sx of [-1, 1]) {
        const c = mesh(new THREE.ConeGeometry(0.1, 0.18, 4), mat('#e63946'), 0.09 * sx, 0.9, 0.42, nk);
        c.rotation.z = sx * Math.PI / 2;
      }
      mesh(new THREE.IcosahedronGeometry(0.05, 0), mat('#b5131d'), 0, 0.9, 0.44, nk);
      break;
    case 'bufanda': {
      mesh(new THREE.TorusGeometry(0.34, 0.09, 8, 20), mat('#2ec4b6'), 0, 0.92, 0, nk).rotation.x = Math.PI / 2;
      const end = mesh(new THREE.BoxGeometry(0.16, 0.36, 0.06), mat('#2ec4b6'), 0.2, 0.74, 0.36, nk);
      end.rotation.z = 0.2;
      mesh(new THREE.BoxGeometry(0.17, 0.05, 0.07), mat('#ffffff'), 0.22, 0.66, 0.37, nk).rotation.z = 0.2;
      break;
    }
    case 'collar': {
      const cols = ['#ff5a8a', '#ffd23f', '#ffffff', '#9b5de5'];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        mesh(new THREE.IcosahedronGeometry(0.075, 0), mat(cols[i % 4]), Math.sin(a) * 0.36, 0.9 - (Math.cos(a) > 0 ? 0.04 : 0), Math.cos(a) * 0.36, nk);
      }
      break;
    }
    case 'medalla': {
      for (const sx of [-1, 1]) mesh(new THREE.BoxGeometry(0.06, 0.32, 0.03), mat('#00a6ed'), 0.08 * sx, 0.78, 0.44, nk).rotation.z = 0.25 * sx;
      const d = mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.03, 16), goldMat(), 0, 0.6, 0.5, nk);
      d.rotation.x = Math.PI / 2;
      break;
    }
    case 'capa': {
      const cape = mesh(new THREE.PlaneGeometry(0.95, 0.9), mat('#e63946', { side: THREE.DoubleSide }), 0, 0.5, -0.47, nk);
      cape.rotation.x = 0.18;
      mesh(new THREE.TorusGeometry(0.32, 0.05, 6, 18), mat('#e63946'), 0, 0.92, 0, nk).rotation.x = Math.PI / 2;
      mesh(new THREE.IcosahedronGeometry(0.06, 0), goldMat(), 0, 0.9, 0.34, nk);
      break;
    }
  }
  // ----- Piel -----
  const tc = torso.position, ts = torso.scale;
  switch (look.piel) {
    case 'manchas': {
      const m = mat(contrast(color, 0.3));
      addSpots(body, tc, 0.49, ts, spots(9), 0.15, m);
      addSpots(head, skull.position, 0.47, new THREE.Vector3(1, 1, 1), spots(5, 0.2).filter((d) => d.y > 0), 0.12, m);
      break;
    }
    case 'lunares': {
      const m = mat('#ffffff');
      addSpots(body, tc, 0.49, ts, spots(14), 0.075, m);
      addSpots(head, skull.position, 0.47, new THREE.Vector3(1, 1, 1), spots(8, 0.3).filter((d) => d.y > -0.1), 0.06, m);
      break;
    }
    case 'rayas': {
      const m = mat(contrast(color, 0.32));
      for (const dy of [-0.22, 0, 0.22]) {
        const r = Math.sqrt(Math.max(0.01, 0.25 - (dy / ts.y) ** 2)) * 1.01;
        const ring = mesh(new THREE.TorusGeometry(r, 0.028, 4, 24), m, tc.x, tc.y + dy, tc.z, body);
        ring.rotation.x = Math.PI / 2;
        ring.scale.set(ts.x, ts.z, 1);
      }
      for (const a of [-0.5, 0, 0.5]) {
        const arc = mesh(new THREE.TorusGeometry(0.485, 0.03, 4, 16, Math.PI * 0.5), m, 0, 0, 0, head);
        arc.rotation.set(0, Math.PI / 2 + a, Math.PI * 0.25);
      }
      break;
    }
    case 'brillo': {
      const m = mat(color, { metalness: 0.25, roughness: 0.15, emissive: shade(color, -0.2), emissiveIntensity: 0.35 });
      torso.material = m; skull.material = m;
      for (const hd of hands) hd.material = m;
      for (let i = 0; i < 5; i++) {
        const sp = mesh(new THREE.OctahedronGeometry(0.085, 0), mat('#ffffff', { emissive: '#ffffff', emissiveIntensity: 0.8 }), Math.cos(i * 1.7) * 0.55, 0.5 + i * 0.3, Math.sin(i * 1.7) * 0.4, body);
        sp.castShadow = false;
      }
      break;
    }
    case 'dorado':
      for (const x of [...hands, ...feet, tail]) x.material = goldMat();
      for (const c of head.children) if (c !== skull && c.material && c.material.color && c.material.color.getHexString() === new THREE.Color(shade(color, -0.15)).getHexString()) c.material = goldMat();
      break;
  }
  return g;
}

/** Etiqueta con el nombre sobre la cabeza. */
export function makeLabel(text, color = '#ffffff') {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const x = c.getContext('2d');
  x.font = '800 30px Nunito, sans-serif';
  const w = Math.min(250, x.measureText(text).width + 28);
  x.fillStyle = 'rgba(20,20,40,0.6)';
  x.beginPath();
  x.roundRect((256 - w) / 2, 8, w, 46, 23);
  x.fill();
  x.fillStyle = color;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(text, 128, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(2.4, 0.6, 1);
  s.renderOrder = 10;
  return s;
}

/** Crea los avatares de todos los jugadores con etiqueta. */
export function makeAvatars(players, pids) {
  const out = {};
  for (const pid of pids) {
    const pl = players[pid];
    const g = makeAnimal(pl?.animal, pl?.color, pl?.look);
    const label = makeLabel(pl?.name ?? '?', '#ffffff');
    label.position.y = 2.25;
    if (matchMedia('(pointer: coarse)').matches) label.scale.multiplyScalar(1.5); // más legible en móvil
    g.add(label);
    out[pid] = g;
  }
  return out;
}

export { THREE };

// Escenas decorativas fuera de los minijuegos: menú, vestíbulo y podio final.
import { THREE, mat, makeAnimal, animateAnimal, makeLabel } from './render.js';

export class Showcase {
  constructor(gfx) {
    this.gfx = gfx;
    this.group = null;
    this.avatars = [];
    this.t = 0;
    this.spin = false;
  }

  _reset() {
    this.hide();
    this.group = new THREE.Group();
    this.gfx.scene.add(this.group);
    this.avatars = [];
    // Isla con escenario
    const isla = new THREE.Mesh(new THREE.CylinderGeometry(14, 11, 3, 28), mat('#7ccf6a'));
    isla.position.y = -1.5;
    isla.receiveShadow = true;
    const tierra = new THREE.Mesh(new THREE.CylinderGeometry(11, 6, 5, 28), mat('#a0714f'));
    tierra.position.y = -5.5;
    this.group.add(isla, tierra);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.2;
      const r = 10.5 + (i % 3);
      const arbol = new THREE.Group();
      const tronco = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 1.4, 6), mat('#8a5530'));
      tronco.position.y = 0.7;
      const copa = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9 + (i % 3) * 0.25, 0), mat(i % 2 ? '#2f9e44' : '#51cf66'));
      copa.position.y = 1.9;
      copa.castShadow = true;
      arbol.add(tronco, copa);
      arbol.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      if (Math.sin(a) < 0.3 || Math.abs(Math.cos(a)) > 0.5) this.group.add(arbol);
    }
  }

  _addAvatar(p, x, z, y = 0) {
    const a = makeAnimal(p.animal, p.color, p.look);
    a.position.set(x, y, z);
    if (p.name) { const l = makeLabel(p.name); l.position.y = 2.3; a.add(l); }
    this.group.add(a);
    this.avatars.push(a);
    return a;
  }

  /** Menú principal: tu personaje en grande en su hueco de la pantalla. */
  menu(profile) { this._solo('menu', profile); }
  /** Pantalla «Personaje»: igual, pero se gira arrastrando. */
  wardrobe(profile) { this._solo('wardrobe', profile); }

  _solo(mode, profile) {
    this._reset();
    this.mode = mode;
    if (profile) this.profile = profile;
    const p = this.profile || { animal: 'gato', color: '#ff5a5f' };
    const a = this._addAvatar({ ...p, name: '' }, 0, 0);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.2, 0.18, 24), mat('#ffb400'));
    base.position.y = 0.03; // por encima del césped (si coinciden, parpadea)
    a.add(base);
    this.solo = a;
    this.rotY = mode === 'wardrobe' ? 0.35 : 0;
    this.layout(true);
  }

  setProfile(profile) {
    this.profile = profile;
    if (this.mode === 'menu' || this.mode === 'wardrobe') this._solo(this.mode, profile);
  }

  /** Gira el personaje (pantalla Personaje). */
  turn(d) { this.rotY += d; }

  /**
   * Coloca cámara y escala para que el personaje quede centrado en el hueco que le deja la interfaz
   * (.inicio-personaje en el menú, #personaje-vista en Personaje).
   */
  layout(snap = false) {
    const el = document.querySelector(this.mode === 'wardrobe' ? '#personaje-vista' : '#pantalla-inicio .inicio-personaje');
    const r = el?.getBoundingClientRect();
    const W = innerWidth, H = innerHeight;
    let fx = 0.5, fy = 0.45, fh = 0.5;
    if (r && r.width > 10 && r.height > 10) {
      // En el menú la tarjeta del nombre ocupa la parte baja del hueco
      const bottom = this.mode === 'menu' ? r.bottom - 70 : r.bottom - 34;
      fx = (r.left + r.width / 2) / W;
      fy = (r.top + bottom) / 2 / H;
      fh = Math.max(0.12, (bottom - r.top) / H);
    }
    const dist = 11, halfH = Math.tan((this.gfx.camera.fov * Math.PI) / 360) * dist, halfW = halfH * (W / H);
    const scale = Math.max(0.9, Math.min(2.6, (fh * 2 * halfH * 0.9) / 2.2));
    const ay = scale * 1.05;
    if (this.solo) this.solo.scale.setScalar(scale);
    const lx = -(fx - 0.5) * 2 * halfW, ly = ay + (fy - 0.5) * 2 * halfH;
    this.gfx.camLook.set(lx, ly, 0);
    this.gfx.camPos.set(lx, ly + 1.2, dist);
    if (snap) this.gfx.camera.position.copy(this.gfx.camPos);
  }

  lobby(players) {
    const sig = players.map((p) => p.slot + p.animal + p.color + p.name + p.connected + JSON.stringify(p.look || {})).join('|');
    if (this.mode === 'lobby' && this.sig === sig && this.group) return;
    this._reset();
    this.mode = 'lobby';
    this.sig = sig;
    const n = players.length;
    players.forEach((p, i) => {
      const a = this._addAvatar(p, (i - (n - 1) / 2) * 2.1, Math.abs(i - (n - 1) / 2) * -0.4);
      if (!p.connected) a.userData.sad = true;
    });
    this.gfx.camPos.set(0, 5, 13);
    this.gfx.camLook.set(0, 1.2, 0);
  }

  podium(ranking, players) {
    this._reset();
    this.mode = 'podium';
    const steps = [[0, 2.4, '#ffd23f'], [-2.6, 1.6, '#c0c8d8'], [2.6, 1, '#d08a4a']];
    ranking.forEach((e, i) => {
      const p = players[e.pid] || {};
      if (i < 3) {
        const [x, h, c] = steps[i];
        const box = new THREE.Mesh(new THREE.BoxGeometry(2.4, h, 2.4), mat(c));
        box.position.set(x, h / 2, 0);
        box.castShadow = box.receiveShadow = true;
        this.group.add(box);
        const num = makeLabel(['1', '2', '3'][i]);
        num.position.set(x, h / 2, 1.25);
        num.scale.set(1.6, 0.4, 1);
        this.group.add(num);
        const a = this._addAvatar(p, x, 0, h);
        a.userData.happy = i === 0;
        if (i === 0) a.scale.setScalar(1.3);
      } else {
        const k = i - 3;
        const a = this._addAvatar(p, (k % 2 ? 1 : -1) * (5 + Math.floor(k / 2) * 1.8), 1.5);
        a.userData.sad = true;
      }
    });
    this.gfx.camPos.set(0, 4.2, 11);
    this.gfx.camLook.set(0, 1.2, 0);
  }

  hide() {
    if (this.group) {
      this.gfx.scene.remove(this.group);
      this.group.traverse((o) => { if (o.isSprite) { o.material.map?.dispose(); o.material.dispose(); } else if (o.geometry) o.geometry.dispose(); });
    }
    this.group = null;
    this.mode = null;
    this.sig = null;
  }

  update(dt) {
    if (!this.group) return;
    this.t += dt;
    for (const a of this.avatars) {
      animateAnimal(a, this.t, { happy: a.userData.happy, sad: a.userData.sad });
      if (this.mode === 'menu') a.rotation.y = Math.sin(this.t * 0.6) * 0.6;
      if (this.mode === 'wardrobe') a.rotation.y = this.rotY + Math.sin(this.t * 0.8) * 0.08;
    }
    if (this.mode === 'menu' || this.mode === 'wardrobe') this.layout();
  }
}

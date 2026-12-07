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
    const a = makeAnimal(p.animal, p.color);
    a.position.set(x, y, z);
    if (p.name) { const l = makeLabel(p.name); l.position.y = 2.3; a.add(l); }
    this.group.add(a);
    this.avatars.push(a);
    return a;
  }

  menu(profile) {
    this._reset();
    this.mode = 'menu';
    if (profile) this.profile = profile;
    const p = this.profile || { animal: 'gato', color: '#ff5a5f' };
    const a = this._addAvatar({ ...p, name: '' }, 0, 0);
    a.scale.setScalar(2.2);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.6, 0.4, 24), mat('#ffb400'));
    base.position.y = -0.2;
    this.group.add(base);
    this.gfx.camPos.set(0, 4.5, 11);
    this.gfx.camLook.set(0, 2.6, 0);
  }

  setProfile(profile) {
    this.profile = profile;
    if (this.mode === 'menu') this.menu(profile);
  }

  lobby(players) {
    const sig = players.map((p) => p.slot + p.animal + p.color + p.name + p.connected).join('|');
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
    }
  }
}

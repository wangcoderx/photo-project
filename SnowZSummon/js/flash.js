import * as THREE from 'three';

function glowTexture() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(214,232,255,0.95)');
  g.addColorStop(0.18, 'rgba(180,208,244,0.55)');
  g.addColorStop(0.45, 'rgba(130,168,214,0.18)');
  g.addColorStop(1, 'rgba(90,130,180,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class Flash {
  constructor(scene) {
    this.scene = scene;
    const tex = glowTexture();

    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);

    this.lobes = [];
    const defs = [
      { pos: [1.4, 12.5, -10], size: 26, op: 1.0 },
      { pos: [-4.0, 10.0, -14], size: 20, op: 0.55 },
      { pos: [6.5, 9.0, -16], size: 18, op: 0.4 }
    ];
    for (const d of defs) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(d.size, d.size),
        new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          depthWrite: false,
          depthTest: true,
          blending: THREE.AdditiveBlending,
          opacity: 0
        })
      );
      m.position.set(d.pos[0], d.pos[1], d.pos[2]);
      m.renderOrder = -1;
      this.group.add(m);
      this.lobes.push({ mesh: m, base: d.op });
    }

    this.active = false;
    this.t = 0;
    this.flash = 0;
    this.glow = 0;
    this.duration = 1.5;
  }

  strike(camera) {
    this.group.visible = true;
    this.t = 0;
    this.active = true;
    this.cam = camera;
  }

  update(dt) {
    if (!this.active) return;
    this.t += dt;
    const t = this.t;

    let f;
    if (t < 0.30) f = 0.55 * (t / 0.30);
    else if (t < 0.36) f = 1.0;
    else if (t < 0.42) f = 0.30;
    else if (t < 0.50) f = 0.78;
    else if (t < 0.62) f = 0.22;
    else f = Math.max(0, 1 - (t - 0.62) / 0.55) * 0.34;

    f *= 0.94 + Math.random() * 0.10;
    this.flash = Math.max(0, f);

    if (t < 0.22) this.glow = 0.25 * (t / 0.22);
    else if (t < 0.60) this.glow = 0.95;
    else this.glow = Math.max(0, 1 - (t - 0.60) / 0.85) * 0.9;

    for (const l of this.lobes) {
      l.mesh.material.opacity = this.flash * l.base;
      if (this.cam) l.mesh.quaternion.copy(this.cam.quaternion);
    }

    if (t > this.duration) this.hide();
  }

  hide() {
    this.active = false;
    this.flash = 0;
    this.glow = 0;
    this.group.visible = false;
  }
}

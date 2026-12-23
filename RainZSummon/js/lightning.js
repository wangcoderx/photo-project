import * as THREE from 'three';

const BOLT_VERT = /* glsl */`
attribute float aT;
attribute float aSide;
attribute float aPow;
varying float vT;
varying float vSide;
varying float vPow;
void main(){
  vT = aT;
  vSide = aSide;
  vPow = aPow;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const BOLT_FRAG = /* glsl */`
precision mediump float;
uniform float uProgress;
uniform float uIntensity;
varying float vT;
varying float vSide;
varying float vPow;
void main(){
  if (vT > uProgress) discard;
  float edge = 1.0 - abs(vSide * 2.0 - 1.0);
  float a = pow(edge, 2.4) * uIntensity * vPow;
  a *= smoothstep(0.0, 0.05, vT);
  a *= smoothstep(1.0, 0.88, vT) * 0.45 + 0.55;
  vec3 col = mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 1.0, 1.0), pow(edge, 3.0));
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
}`;

const GLOW_VERT = /* glsl */`
varying vec2 vUv;
void main(){
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const GLOW_FRAG = /* glsl */`
precision mediump float;
uniform float uOpacity;
varying vec2 vUv;
void main(){
  vec2 c = vUv - 0.5;
  float d = length(c) * 2.0;
  float a = pow(max(0.0, 1.0 - d), 3.2) * uOpacity;
  float core = pow(max(0.0, 1.0 - d * 1.9), 6.0) * uOpacity;
  gl_FragColor = vec4(vec3(0.82, 0.90, 1.0), a * 0.7 + core);
}`;

function boltPath(from, to, steps, amp, kinkChance) {
  const dir = to.clone().sub(from);
  const down = dir.clone().normalize();
  let side = new THREE.Vector3(0, 0, 1).cross(down);
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
  side.normalize();
  const side2 = new THREE.Vector3().crossVectors(down, side).normalize();

  const pts = [from.clone()];
  let ox = 0;
  let oz = 0;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const env = Math.sin(Math.PI * Math.pow(t, 0.72));
    ox += (Math.random() - 0.5) * amp * env;
    oz += (Math.random() - 0.5) * amp * env;
    ox *= 0.82;
    oz *= 0.82;
    if (Math.random() < kinkChance) {
      ox += (Math.random() - 0.5) * amp * env * 2.4;
      oz += (Math.random() - 0.5) * amp * env * 2.4;
    }
    const p = from.clone().lerp(to, t).addScaledVector(side, ox).addScaledVector(side2, oz);
    pts.push(p);
  }
  pts.push(to.clone());
  return pts;
}

function smoothPath(pts, passes) {
  let p = pts.map(v => v.clone());
  for (let k = 0; k < passes; k++) {
    const q = p.map(v => v.clone());
    for (let i = 1; i < p.length - 1; i++) {
      q[i].copy(p[i - 1]).multiplyScalar(0.24)
        .addScaledVector(p[i], 0.52)
        .addScaledVector(p[i + 1], 0.24);
    }
    p = q;
  }
  return p;
}

function buildRibbon(paths, cam) {
  const pos = [], aT = [], aSide = [], aPow = [], index = [];
  let vertBase = 0;

  for (const item of paths) {
    const pts = item.pts;
    const n = pts.length;
    if (n < 2) continue;
    const lens = [0];
    let total = 0;
    for (let i = 1; i < n; i++) {
      total += pts[i].distanceTo(pts[i - 1]);
      lens.push(total);
    }
    total = Math.max(total, 1e-5);

    for (let i = 0; i < n; i++) {
      const p0 = pts[Math.max(0, i - 2)];
      const p1 = pts[Math.min(n - 1, i + 2)];
      const dir = p1.clone().sub(p0).normalize();
      const toCam = cam.clone().sub(pts[i]).normalize();
      const side = new THREE.Vector3().crossVectors(dir, toCam);
      if (side.lengthSq() < 1e-8) side.set(1, 0, 0);
      side.normalize();

      const t = lens[i] / total;
      const taper = 0.12 + 0.88 * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, t))), 0.8);
      const w = item.w * taper;

      const a = pts[i].clone().addScaledVector(side, w);
      const b = pts[i].clone().addScaledVector(side, -w);
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
      aT.push(t, t);
      aSide.push(0, 1);
      aPow.push(item.pow, item.pow);
    }

    for (let i = 0; i < n - 1; i++) {
      const o = vertBase + i * 2;
      index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
    }
    vertBase += n * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aT', new THREE.Float32BufferAttribute(aT, 1));
  geo.setAttribute('aSide', new THREE.Float32BufferAttribute(aSide, 1));
  geo.setAttribute('aPow', new THREE.Float32BufferAttribute(aPow, 1));
  geo.setIndex(index);
  return geo;
}

function glowTexture() {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(210,230,255,.55)');
  g.addColorStop(0.6, 'rgba(150,190,235,.12)');
  g.addColorStop(1, 'rgba(120,160,210,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class Bolt {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);

    this.coreMat = new THREE.ShaderMaterial({
      vertexShader: BOLT_VERT,
      fragmentShader: BOLT_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uProgress: { value: 0 }, uIntensity: { value: 1 } }
    });
    this.glowMat = this.coreMat.clone();
    this.glowMat.uniforms = { uProgress: { value: 0 }, uIntensity: { value: 0.16 } };

    this.impact = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: glowTexture(),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0
      })
    );
    this.impact.visible = false;
    scene.add(this.impact);

    this.active = false;
    this.t = 0;
    this.flash = 0;
    this.duration = 1.15;
  }

  strike(from, to, cam) {
    this.group.clear();
    this.group.position.set(0, 0, 0);

    const camPos = cam.clone();
    const span = from.distanceTo(to);
    const main = boltPath(from, to, 30, span * 0.052, 0.10);
    const paths = [{ pts: main, w: 0.075, pow: 1 }];

    const branchCount = 3 + Math.floor(Math.random() * 3);
    for (let b = 0; b < branchCount; b++) {
      const i = Math.floor(main.length * (0.12 + Math.random() * 0.62));
      const p = main[i];
      const next = main[Math.min(main.length - 1, i + 1)];
      const dir = next.clone().sub(p).normalize();
      const ang = (Math.random() * 0.9 + 0.35) * (Math.random() > 0.5 ? 1 : -1);
      const ax = new THREE.Vector3(0, 1, 0).cross(dir).normalize();
      if (ax.lengthSq() < 1e-6) ax.set(1, 0, 0);
      const bdir = dir.clone().applyAxisAngle(ax, ang).normalize();
      const len = from.distanceTo(to) * (0.10 + Math.random() * 0.16);
      const end = p.clone().addScaledVector(bdir, len);
      const sub = boltPath(p, end, 9, len * 0.16, 0.16);
      paths.push({ pts: sub, w: 0.038, pow: 0.58 });
    }

    const coreGeo = buildRibbon(paths, camPos);
    const glowGeo = buildRibbon(paths.map(p => ({ ...p, w: p.w * 4.2 })), camPos);

    this.group.add(new THREE.Mesh(glowGeo, this.glowMat));
    this.group.add(new THREE.Mesh(coreGeo, this.coreMat));
    this.group.visible = true;

    this.impact.position.copy(to);
    this.impact.scale.setScalar(0.20);
    this.impact.visible = true;
    this.impact.material.opacity = 0;

    this.camPos = camPos;
    this.t = 0;
    this.active = true;
    this.flash = 0;
    this.coreMat.uniforms.uProgress.value = 0;
    this.glowMat.uniforms.uProgress.value = 0;
  }

  update(dt) {
    if (!this.active) return;

    this.t += dt;
    const t = this.t;

    const draw = Math.min(1, t / 0.14);
    this.coreMat.uniforms.uProgress.value = draw;
    this.glowMat.uniforms.uProgress.value = draw;

    let inten = 0;
    if (t < 0.14) inten = draw * 0.9;
    else if (t < 0.62) inten = 0.72 + Math.random() * 0.35;
    else inten = Math.max(0, 1 - (t - 0.62) / 0.5) * 0.7;
    this.coreMat.uniforms.uIntensity.value = inten;
    this.glowMat.uniforms.uIntensity.value = inten * 0.2;

    const imp = t > 0.1 ? Math.max(0, 1 - (t - 0.1) / 0.55) : 0;
    this.impact.material.opacity = imp * 1.4;
    this.impact.scale.setScalar(0.20 + Math.pow(1 - imp, 2) * 1.35);
    this.impact.lookAt(this.camPos);
    if (this.impact.material.opacity <= 0.001) this.impact.visible = false;

    let f = 0;
    if (t < 0.1) f = (t / 0.1) * 0.9;
    else if (t < 0.16) f = 1.0;
    else if (t < 0.22) f = 0.42;
    else if (t < 0.32) f = 0.86 * (1 - (t - 0.22) / 0.1) + 0.2;
    else f = Math.max(0, 1 - (t - 0.32) / 0.75) * 0.5;
    f *= 0.92 + Math.random() * 0.12;
    this.flash = Math.max(0, f);

    if (t > this.duration) this.hide();
  }

  hide() {
    this.active = false;
    this.flash = 0;
    this.group.visible = false;
    this.impact.visible = false;
    this.group.clear();
  }
}

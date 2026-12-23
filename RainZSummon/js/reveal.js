import * as THREE from 'three';

const P_VERT = /* glsl */`
attribute vec3 aColor;
attribute float aSize;
attribute float aAlpha;
uniform float uScale;
uniform float uPixelRatio;
varying vec3 vColor;
varying float vAlpha;
void main(){
  vColor = aColor;
  vAlpha = aAlpha;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min(aSize * uScale * uPixelRatio / max(-mv.z, 0.05), 44.0);
}`;

const P_FRAG = /* glsl */`
precision mediump float;
varying vec3 vColor;
varying float vAlpha;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  if (d > 0.5) discard;
  float a = smoothstep(0.5, 0.06, d);
  a *= a;
  gl_FragColor = vec4(vColor, a * vAlpha);
}`;

const IMG_VERT = /* glsl */`
varying vec2 vUv;
void main(){
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const IMG_FRAG = /* glsl */`
precision highp float;
uniform sampler2D uMap;
uniform float uTime;
uniform float uOpacity;
uniform float uDissolve;
uniform float uAspect;
varying vec2 vUv;

float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.0-2.0*f);
  return mix(mix(h21(i), h21(i+vec2(1.0,0.0)), f.x),
             mix(h21(i+vec2(0.0,1.0)), h21(i+vec2(1.0,1.0)), f.x), f.y);
}

void main(){
  vec2 uv = vUv;

  float w1 = sin(vUv.y * 26.0 - uTime * 1.3) * 0.0014;
  float w2 = sin(vUv.x * 19.0 + uTime * 1.05) * 0.0011;
  float w3 = sin(vUv.y * 74.0 + uTime * 2.4) * 0.0004;
  uv += vec2(w1 + w3, w2);

  vec3 col = texture2D(uMap, uv).rgb;
  col += 0.024 * smoothstep(0.15, 0.62, vUv.y) * (1.0 - smoothstep(0.62, 1.0, vUv.y));

  vec2 e = smoothstep(vec2(0.0), vec2(0.010), vUv) * smoothstep(vec2(0.0), vec2(0.010), 1.0 - vUv);
  float mask = e.x * e.y;

  float d = 1.0;
  if (uDissolve > 0.001) {
    float n = vn(vUv * vec2(26.0, 18.0)) * 0.10;
    float edge = uDissolve * 1.16 - 0.10 + n;
    d = smoothstep(edge - 0.06, edge + 0.06, vUv.y);
    col += vec3(0.60, 0.80, 1.0) * (1.0 - smoothstep(0.0, 0.06, abs(vUv.y - edge))) * 0.5;
  }

  float a = mask * d * uOpacity;
  if (a < 0.004) discard;
  gl_FragColor = vec4(col, a);
}`;

const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = t => 1 - Math.pow(1 - t, 3);
const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);

export class Reveal {
  constructor(scene, camera, renderer) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.phase = 'idle';
    this.t = 0;
    this.vy = 0;
    this.landed = false;
    this.count = 0;

    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);

    this.planeMat = new THREE.ShaderMaterial({
      vertexShader: IMG_VERT,
      fragmentShader: IMG_FRAG,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uMap: { value: null },
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uDissolve: { value: 0 },
        uAspect: { value: 1 }
      }
    });
    this.plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.planeMat);
    this.plane.visible = false;
    this.scene.add(this.plane);

    this.pMat = new THREE.ShaderMaterial({
      vertexShader: P_VERT,
      fragmentShader: P_FRAG,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uScale: { value: window.innerHeight * 0.5 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) }
      }
    });

    this.rings = [];
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(0.93, 1.0, 72),
        new THREE.MeshBasicMaterial({
          color: 0xbcd4ea,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide
        })
      );
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      this.scene.add(m);
      this.rings.push({ mesh: m, t: 0, on: false });
    }
    this._buildSplashPts();
  }

  _buildSplashPts() {
    const N = 90;
    const pos = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    const size = new Float32Array(N);
    const alpha = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      col[i * 3] = 0.74;
      col[i * 3 + 1] = 0.85;
      col[i * 3 + 2] = 0.98;
      size[i] = 0.014 + Math.random() * 0.016;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 8);
    this.splashPts = new THREE.Points(geo, this.pMat);
    this.splashPts.frustumCulled = false;
    this.splashPts.visible = false;
    this.scene.add(this.splashPts);
    this.spVel = new Float32Array(N * 3);
    this.spLife = new Float32Array(N);
    this.spAttrA = geo.getAttribute('aAlpha');
    this.spAttrP = geo.getAttribute('position');
  }

  _burstSplash(center) {
    const pos = this.spAttrP.array;
    for (let i = 0; i < this.spLife.length; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 0.35;
      pos[i * 3] = center.x + Math.cos(a) * r;
      pos[i * 3 + 1] = 0.02 + Math.random() * 0.04;
      pos[i * 3 + 2] = center.z + Math.sin(a) * r;
      const sp = 0.35 + Math.random() * 1.1;
      this.spVel[i * 3] = Math.cos(a) * sp * 0.55;
      this.spVel[i * 3 + 1] = 0.8 + Math.random() * 1.5;
      this.spVel[i * 3 + 2] = Math.sin(a) * sp * 0.55;
      this.spLife[i] = 0.55 + Math.random() * 0.55;
    }
    this.splashPts.visible = true;
    this.spAttrP.needsUpdate = true;
  }

  _updateSplash(dt) {
    if (!this.splashPts || !this.splashPts.visible) return;
    const pos = this.spAttrP.array;
    const alpha = this.spAttrA.array;
    const v = this.spVel;
    let alive = 0;
    for (let i = 0; i < this.spLife.length; i++) {
      if (this.spLife[i] <= 0) { alpha[i] = 0; continue; }
      this.spLife[i] -= dt;
      if (this.spLife[i] <= 0) { alpha[i] = 0; continue; }
      alive++;
      pos[i * 3] += v[i * 3] * dt;
      pos[i * 3 + 1] += v[i * 3 + 1] * dt;
      pos[i * 3 + 2] += v[i * 3 + 2] * dt;
      v[i * 3 + 1] -= 7.5 * dt;
      if (pos[i * 3 + 1] < 0.012) {
        pos[i * 3 + 1] = 0.012;
        v[i * 3 + 1] *= -0.28;
        v[i * 3] *= 0.5;
        v[i * 3 + 2] *= 0.5;
      }
      alpha[i] = Math.min(1, this.spLife[i] * 1.6) * 0.85;
    }
    this.spAttrP.needsUpdate = true;
    this.spAttrA.needsUpdate = true;
    if (!alive) this.splashPts.visible = false;
  }

  setPixelScale() {
    this.pMat.uniforms.uScale.value = window.innerHeight * 0.5;
    this.pMat.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio, 2);
  }

  async load(url) {
    const img = await new Promise((res, rej) => {
      const el = new Image();
      el.onload = () => res(el);
      el.onerror = rej;
      el.src = url;
    });
    const tex = new THREE.Texture(img);
    tex.needsUpdate = true;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    return { img, tex, aspect: img.naturalWidth / img.naturalHeight };
  }

  _sample(img, cols, rows) {
    const c = document.createElement('canvas');
    c.width = cols;
    c.height = rows;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, cols, rows);
    try {
      return ctx.getImageData(0, 0, cols, rows).data;
    } catch (e) {
      return null;
    }
  }


  begin(origin, asset) {
    const { img, tex, aspect } = asset;
    this.phase = 'burst';
    this.t = 0;
    this.landed = false;
    this.vy = 0;
    this.origin = origin.clone();

    let H = 1.45;
    let W = H * aspect;
    if (W > 2.3) { W = 2.3; H = W / aspect; }
    if (W < 0.9) { W = 0.9; H = W / aspect; }
    this.W = W;
    this.H = H;

    const normal = this.camera.position.clone().sub(origin).normalize();
    const worldUp = new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(worldUp, normal).normalize();
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    const up = new THREE.Vector3().crossVectors(normal, right).normalize();

    this.normal = normal;
    this.right = right;
    this.up = up;
    this.planeCenter = origin.clone();

    const vfov = (this.camera.fov * Math.PI) / 180;
    const dH = (H * 0.5) / Math.tan(vfov / 2);
    const dW = (W * 0.5) / (Math.tan(vfov / 2) * this.camera.aspect);
    this.revealDist = Math.max(dH, dW) * 1.56;

    this.plane.geometry.dispose();
    this.plane.geometry = new THREE.PlaneGeometry(W, H);
    this.planeMat.uniforms.uMap.value = tex;
    this.planeMat.uniforms.uAspect.value = aspect;
    this.planeMat.uniforms.uOpacity.value = 0;
    this.planeMat.uniforms.uDissolve.value = 0;
    this.plane.visible = true;
    this.plane.position.copy(this.planeCenter);
    const m = new THREE.Matrix4().makeBasis(right, up, normal);
    this.plane.quaternion.setFromRotationMatrix(m);


    const cols = 84;
    const rows = Math.max(18, Math.round(cols / aspect));
    const count = cols * rows;
    const data = this._sample(img, cols, rows);

    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const pcol = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const alpha = new Float32Array(count);
    const vel = new Float32Array(count * 3);
    const burst = new Float32Array(count * 3);
    const target = new Float32Array(count * 3);
    const delay = new Float32Array(count);
    const swirl = new Float32Array(count * 3);

    const tmp = new THREE.Vector3();
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const k = j * cols + i;
        const u = (i + 0.5) / cols - 0.5;
        const v = 0.5 - (j + 0.5) / rows;

        tmp.copy(origin)
          .addScaledVector(right, u * W)
          .addScaledVector(up, v * H);
        target[k * 3] = tmp.x;
        target[k * 3 + 1] = tmp.y;
        target[k * 3 + 2] = tmp.z;

        let r = 0.62, g = 0.74, b = 0.88;
        if (data) {
          const o = k * 4;
          r = data[o] / 255; g = data[o + 1] / 255; b = data[o + 2] / 255;
        }
        pcol[k * 3] = r; pcol[k * 3 + 1] = g; pcol[k * 3 + 2] = b;

        col[k * 3] = 0.62; col[k * 3 + 1] = 0.74; col[k * 3 + 2] = 0.90;

        pos[k * 3] = origin.x; pos[k * 3 + 1] = origin.y; pos[k * 3 + 2] = origin.z;

        const dir = new THREE.Vector3(
          Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5
        ).normalize().addScaledVector(right, (Math.random() - 0.5) * 0.9);
        const sp = 0.55 + Math.random() * 1.9;
        vel[k * 3] = dir.x * sp;
        vel[k * 3 + 1] = dir.y * sp;
        vel[k * 3 + 2] = dir.z * sp;

        delay[k] = Math.random();
        size[k] = 0.020 + Math.random() * 0.016;
        alpha[k] = 0;
        swirl[k * 3] = (Math.random() - 0.5) * 0.5;
        swirl[k * 3 + 1] = (Math.random() - 0.5) * 0.5;
        swirl[k * 3 + 2] = (Math.random() - 0.5) * 0.5;
      }
    }

    if (this.points) {
      this.group.remove(this.points);
      this.points.geometry.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
    geo.boundingSphere = new THREE.Sphere(origin.clone(), 6);

    this.points = new THREE.Points(geo, this.pMat);
    this.points.frustumCulled = false;
    this.group.add(this.points);
    this.group.visible = true;

    this.count = count;
    this.cols = cols;
    this.rows = rows;
    this.pos = pos;
    this.col = col;
    this.pcol = pcol;
    this.sizeArr = size;
    this.alphaArr = alpha;
    this.vel = vel;
    this.burstPos = burst;
    this.target = target;
    this.delay = delay;
    this.swirl = swirl;
    this.frozen = false;
    this.alphaAttr = geo.getAttribute('aAlpha');
    this.colAttr = geo.getAttribute('aColor');
    this.posAttr = geo.getAttribute('position');
    this.sizeAttr = geo.getAttribute('aSize');
  }

  update(dt) {
    if (this.phase === 'idle') {
      this._updateRings(dt);
      this._updateSplash(dt);
      return;
    }

    this.t += dt;
    this.planeMat.uniforms.uTime.value += dt;

    if (this.phase === 'burst' || this.phase === 'converge' || this.phase === 'shown') {
      this._updateParticles(dt);
      this._updateRings(dt);
    }

    if (this.phase === 'falling') this._updateFall(dt);
    this._updateSplash(dt);
  }

  _updateParticles(dt) {
    const t = this.t;
    const pos = this.pos, vel = this.vel;
    const n = this.count;

    if (t < 0.5) {
      const sdt = dt * 0.6;
      for (let i = 0; i < n; i++) {
        const o = i * 3;
        pos[o] += vel[o] * sdt;
        pos[o + 1] += vel[o + 1] * sdt;
        pos[o + 2] += vel[o + 2] * sdt;
        const damp = Math.exp(-2.4 * sdt);
        vel[o] *= damp;
        vel[o + 1] = vel[o + 1] * damp - 0.35 * sdt;
        vel[o + 2] *= damp;
      }
      this.phase = t < 0.5 ? 'burst' : this.phase;
    } else {
      if (!this.frozen) {
        this.frozen = true;
        this.burstPos.set(pos);
        this.phase = 'converge';
      }
      const b = this.burstPos, tg = this.target, sw = this.swirl;
      const col = this.col, pc = this.pcol;
      for (let i = 0; i < n; i++) {
        const o = i * 3;
        const d = this.delay[i] * 0.34;
        const e = easeInOut(clamp01((t - 0.5 - d) / 1.32));
        const arc = Math.sin(Math.PI * e);
        pos[o] = b[o] + (tg[o] - b[o]) * e + sw[o] * arc;
        pos[o + 1] = b[o + 1] + (tg[o + 1] - b[o + 1]) * e + sw[o + 1] * arc;
        pos[o + 2] = b[o + 2] + (tg[o + 2] - b[o + 2]) * e + sw[o + 2] * arc;
        const k = easeInOut(clamp01((e - 0.32) / 0.62));
        col[o] = 0.62 + (pc[o] - 0.62) * k;
        col[o + 1] = 0.74 + (pc[o + 1] - 0.74) * k;
        col[o + 2] = 0.90 + (pc[o + 2] - 0.90) * k;
      }
      this.colAttr.needsUpdate = true;
    }

    const fadeIn = clamp01((t - 0.02) / 0.14);
    const fadeOut = 1 - clamp01((t - 1.82) / 0.40);
    const gAlpha = fadeIn * fadeOut;
    for (let i = 0; i < n; i++) this.alphaArr[i] = gAlpha;

    this.alphaAttr.needsUpdate = true;
    this.posAttr.needsUpdate = true;
    if (gAlpha <= 0.001) this.points.visible = false;
    else this.points.visible = true;

    const pOp = clamp01((t - 1.74) / 0.52);
    this.planeMat.uniforms.uOpacity.value = pOp;

    if (t >= 1.74 && this.plane.visible) {
      this.plane.position.y = this.planeCenter.y + Math.sin(t * 0.9) * 0.012;
      this.plane.position.x = this.planeCenter.x + Math.sin(t * 0.55) * 0.008;
    }

    if (t > 2.32 && this.phase !== 'shown') this.phase = 'shown';
  }

  _updateRings(dt) {
    for (const r of this.rings) {
      if (!r.on) continue;
      r.t += dt;
      const p = r.t / 0.95;
      if (p >= 1) {
        r.on = false;
        r.mesh.visible = false;
        r.mesh.material.opacity = 0;
        continue;
      }
      const s = 0.10 + easeOut(p) * 0.62;
      r.mesh.scale.set(s, s, s);
      r.mesh.material.opacity = (1 - p) * 0.20;
    }
  }

  _spawnRings(center) {
    this.rings.forEach((r, i) => {
      r.mesh.position.copy(center);
      r.mesh.position.y = 0.012 + i * 0.006;
      r.mesh.scale.setScalar(0.10);
      r.mesh.visible = true;
      r.mesh.material.opacity = 0.20;
      r.t = -i * 0.16;
      r.on = true;
    });
  }

  dismiss() {
    if (this.phase !== 'shown') return false;
    this.phase = 'falling';
    this.t = 0;
    this.vy = 0;
    this.landed = false;
    this.q0 = this.plane.quaternion.clone();
    const e = new THREE.Euler(-Math.PI / 2 + (Math.random() - 0.5) * 0.05, (Math.random() - 0.5) * 0.55, (Math.random() - 0.5) * 0.07, 'YXZ');
    this.q1 = new THREE.Quaternion().setFromEuler(e);
    this.fallFrom = this.plane.position.clone();
    this.vy = -0.15;
    this.bounced = false;
    this.driftX = (Math.random() - 0.5) * 0.28;
    this.driftZ = 0.16 + Math.random() * 0.14;
    this.points.visible = false;
    return true;
  }

  _updateFall(dt) {
    const t = this.t;

    if (!this.landed) {
      this.vy -= 5.2 * dt;
      this.vy *= Math.exp(-0.22 * dt);
      this.plane.position.y += this.vy * dt;
      this.plane.position.x += this.driftX * dt;
      this.plane.position.z += this.driftZ * dt;

      const p = easeOut(clamp01(t / 1.3));
      this.plane.quaternion.slerpQuaternions(this.q0, this.q1, p);
      this.plane.rotateZ(Math.sin(t * 7.5) * 0.0022 * (1 - p));

      if (this.plane.position.y <= 0.13) {
        const impact = Math.abs(this.vy);
        this.plane.position.y = 0.13;
        if (!this.bounced && impact > 0.5) {
          this.bounced = true;
          this.vy = impact * 0.16;
          this.driftX *= 0.5;
          this.driftZ *= 0.5;
        } else {
          this.landed = true;
          this.landT = t;
          this.vy = 0;
          this._spawnRings(this.plane.position);
          this._burstSplash(this.plane.position);
        }
      }
    } else {
      const d = clamp01((t - this.landT - 0.45) / 1.9);
      this.planeMat.uniforms.uDissolve.value = easeInOut(d);
      this.planeMat.uniforms.uOpacity.value = (1 - d * d) * 0.95;
      this.plane.position.y = 0.13 + Math.sin(d * Math.PI) * 0.004;
    }

    if (t > 4.4) this.reset();
  }

  reset() {
    this.phase = 'idle';
    this.t = 0;
    this.group.visible = false;
    this.plane.visible = false;
    this.planeMat.uniforms.uOpacity.value = 0;
    this.planeMat.uniforms.uDissolve.value = 0;
    if (this.points) this.points.visible = false;
    if (this.splashPts) {
      this.splashPts.visible = false;
      this.spLife.fill(0);
    }
  }
}

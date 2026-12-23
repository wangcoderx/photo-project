import * as THREE from 'three';

const SHARD_VERT = /* glsl */`
attribute vec3 aColor;
attribute float aSize;
attribute float aAlpha;
attribute float aSeed;
uniform float uScale;
uniform float uPixelRatio;
uniform float uTime;
varying vec3 vColor;
varying float vAlpha;
varying float vSpin;
void main(){
  vColor = aColor;
  vAlpha = aAlpha;
  vSpin = aSeed * 6.283 + uTime * (1.2 + aSeed * 2.4);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min(aSize * uScale * uPixelRatio / max(-mv.z, 0.05), 46.0);
}`;

const SHARD_FRAG = /* glsl */`
precision mediump float;
varying vec3 vColor;
varying float vAlpha;
varying float vSpin;

float hexDist(vec2 p){
  p = abs(p);
  return max(dot(p, normalize(vec2(1.0, 1.7320508))), p.x);
}

void main(){
  vec2 c = gl_PointCoord - 0.5;
  float s = sin(vSpin), co = cos(vSpin);
  c = mat2(co, -s, s, co) * c;
  float d = hexDist(c * 2.0);
  if (d > 0.94) discard;
  float edge = smoothstep(0.55, 0.94, d);
  vec3 col = vColor + edge * vec3(0.32, 0.42, 0.58);
  float a = (0.5 + edge * 1.05) * vAlpha;
  gl_FragColor = vec4(col, a);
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
uniform float uFrost;
uniform float uSnow;
uniform float uGone;
uniform float uAspect;
varying vec2 vUv;

float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.0-2.0*f);
  return mix(mix(h21(i), h21(i+vec2(1.0,0.0)), f.x),
             mix(h21(i+vec2(0.0,1.0)), h21(i+vec2(1.0,1.0)), f.x), f.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  for(int i=0;i<4;i++){ v += a*vn(p); p *= 2.03; a *= 0.5; }
  return v;
}

void main(){
  vec2 uv = vUv;
  float w = sin(vUv.y * 21.0 + uTime * 0.7) * 0.0011;
  uv += vec2(w, w * 0.6);
  vec3 photo = texture2D(uMap, uv).rgb;

  vec2 c = (vUv - 0.5) * vec2(uAspect, 1.0);
  float r = length(c);
  float n = fbm(vUv * 9.0);
  float rr = r + (n - 0.5) * 0.15;

  float clearR = (1.0 - uFrost) * 0.58;
  float m = smoothstep(clearR, clearR - 0.11, rr);

  vec3 ice = vec3(0.68, 0.76, 0.86) + fbm(vUv * 30.0) * 0.14;
  ice += pow(1.0 - smoothstep(0.0, 0.35, r), 3.0) * vec3(0.06, 0.08, 0.10);

  vec3 col = mix(ice, photo, m);
  col += vec3(0.80, 0.90, 1.0) * (1.0 - smoothstep(0.0, 0.045, abs(rr - clearR))) * 0.22;

  if (uSnow > 0.001) {
    vec2 g = vUv * vec2(17.0 * uAspect, 17.0) + vec2(2.3, 7.1);
    vec2 cell = floor(g);
    float cover = 0.0;
    float halo = 0.0;
    float tone = 0.0;
    float fh = 1.0;
    float fr = 1.0;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 c = cell + vec2(float(i), float(j));
        float a1 = h21(c * 1.03 + 5.7);
        float a2 = h21(c + 19.19);
        float a3 = h21(c + 47.71);
        float a4 = h21(c + 73.31);
        vec2 ctr = c + 0.5 + (vec2(a1, a2) - 0.5) * 0.70;
        vec2 d = g - ctr;
        float front = a4 * 0.78;
        float grow = smoothstep(front, front + 0.12, uSnow);
        if (grow < 0.01) continue;
        float rad = (0.46 + a3 * 0.24) * grow;
        float hd = max(abs(d.x) * 0.866 + abs(d.y) * 0.5, abs(d.y));
        float mk = 1.0 - smoothstep(rad * 0.88, rad, hd);
        float hl = 1.0 - smoothstep(rad, rad * 1.34, hd);
        if (hl > halo) halo = hl;
        if (mk > cover) {
          cover = mk;
          tone = a1;
          fh = hd;
          fr = rad;
        }
      }
    }
    cover = max(cover, smoothstep(0.93, 1.0, uSnow));
    halo = max(halo, cover);

    float q = clamp(fh / max(fr, 0.001), 0.0, 1.0);
    float amt = clamp(uSnow * 3.6, 0.0, 1.0);
    vec3 snowCol = mix(vec3(0.92, 0.96, 1.0), vec3(0.70, 0.79, 0.93), pow(q, 1.5) * 0.66);
    snowCol = mix(snowCol, vec3(0.99, 1.0, 1.0), 0.22 + tone * 0.30);
    snowCol += (1.0 - smoothstep(0.0, 0.28, q)) * vec3(0.04, 0.06, 0.08);
    snowCol *= 0.90 + fbm(vUv * 5.0) * 0.16;
    col = mix(col, snowCol, cover * amt);
    col = mix(col, vec3(0.84, 0.90, 1.0), halo * 0.30 * amt * (1.0 - cover));
  }

  float bd = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
  bd += (fbm(vUv * 24.0) - 0.5) * 0.045;
  float a = smoothstep(0.0, 0.030, bd) * uOpacity;

  if (uGone > 0.001) {
    float gn = fbm(vUv * 13.0) * 0.62 + fbm(vUv * 34.0) * 0.26;
    float k = uGone * 1.22;
    a *= smoothstep(k - 0.10, k + 0.10, gn + 0.36);
    a *= 1.0 - smoothstep(0.86, 1.0, uGone) * 0.35;
  }
  if (a < 0.004) discard;
  gl_FragColor = vec4(col, a);
}`;

const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = t => 1 - Math.pow(1 - t, 3);
const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);

export class Reveal {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.phase = 'idle';
    this.t = 0;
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
        uFrost: { value: 1 },
        uSnow: { value: 0 },
        uGone: { value: 0 },
        uAspect: { value: 1 }
      }
    });
    this.plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.planeMat);
    this.plane.visible = false;
    this.scene.add(this.plane);

    this.pMat = new THREE.ShaderMaterial({
      vertexShader: SHARD_VERT,
      fragmentShader: SHARD_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uScale: { value: window.innerHeight * 0.5 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
        uTime: { value: 0 }
      }
    });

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

  begin(origin, asset, spinDir) {
    const { img, tex, aspect } = asset;
    spinDir = spinDir === undefined ? 1 : spinDir;
    this.phase = 'burst';
    this.t = 0;
    this.origin = origin.clone();

    let H = 1.42;
    let W = H * aspect;
    if (W > 2.25) { W = 2.25; H = W / aspect; }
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
    this.revealDist = Math.max(dH, dW) * 1.52;

    this.plane.geometry.dispose();
    this.plane.geometry = new THREE.PlaneGeometry(W, H);
    this.planeMat.uniforms.uMap.value = tex;
    this.planeMat.uniforms.uAspect.value = aspect;
    this.planeMat.uniforms.uOpacity.value = 0;
    this.planeMat.uniforms.uFrost.value = 1;
    this.planeMat.uniforms.uSnow.value = 0;
    this.planeMat.uniforms.uGone.value = 0;
    this.plane.visible = false;
    this.plane.position.copy(this.planeCenter);
    const m4 = new THREE.Matrix4().makeBasis(right, up, normal);
    this.plane.quaternion.setFromRotationMatrix(m4);

    const cols = 48;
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
    const seed = new Float32Array(count);

    const tmp = new THREE.Vector3();
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const k = j * cols + i;
        const u = (i + 0.5) / cols - 0.5;
        const v = 0.5 - (j + 0.5) / rows;

        tmp.copy(origin).addScaledVector(right, u * W).addScaledVector(up, v * H);
        target[k * 3] = tmp.x;
        target[k * 3 + 1] = tmp.y;
        target[k * 3 + 2] = tmp.z;

        let r = 0.80, g = 0.88, b = 0.97;
        if (data) {
          const o = k * 4;
          r = data[o] / 255; g = data[o + 1] / 255; b = data[o + 2] / 255;
        }
        pcol[k * 3] = r; pcol[k * 3 + 1] = g; pcol[k * 3 + 2] = b;

        col[k * 3] = 0.80; col[k * 3 + 1] = 0.88; col[k * 3 + 2] = 0.97;

        pos[k * 3] = origin.x; pos[k * 3 + 1] = origin.y; pos[k * 3 + 2] = origin.z;

        const rx = u * W;
        const ry = v * H;
        const rad = new THREE.Vector3()
          .addScaledVector(right, rx)
          .addScaledVector(up, ry);
        if (rad.lengthSq() < 1e-8) rad.copy(right).multiplyScalar(1e-3);
        rad.normalize();
        const tan = new THREE.Vector3()
          .addScaledVector(right, -ry)
          .addScaledVector(up, rx)
          .normalize()
          .multiplyScalar(spinDir);
        const sp = 0.25 + Math.random() * 1.7;
        const tv = 0.45 + Math.random() * 1.75;
        vel[k * 3] = rad.x * sp + tan.x * tv;
        vel[k * 3 + 1] = rad.y * sp + tan.y * tv;
        vel[k * 3 + 2] = rad.z * sp + tan.z * tv;

        delay[k] = Math.random();
        size[k] = 0.030 + Math.random() * 0.030;
        alpha[k] = 0;
        seed[k] = Math.random();
        swirl[k * 3] = (Math.random() - 0.5) * 0.55;
        swirl[k * 3 + 1] = (Math.random() - 0.5) * 0.55;
        swirl[k * 3 + 2] = (Math.random() - 0.5) * 0.55;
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
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geo.boundingSphere = new THREE.Sphere(origin.clone(), 6);

    this.points = new THREE.Points(geo, this.pMat);
    this.points.frustumCulled = false;
    this.group.add(this.points);
    this.group.visible = true;

    this.count = count;
    this.pos = pos;
    this.col = col;
    this.pcol = pcol;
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
        return;
    }
    this.t += dt;
    this.planeMat.uniforms.uTime.value += dt;
    this.pMat.uniforms.uTime.value += dt;

    if (this.phase !== 'sinking') this._updateParticles(dt);
    if (this.phase === 'sinking') this._updateSink(dt);
  }

  _updateParticles(dt) {
    const t = this.t;
    const pos = this.pos;
    const vel = this.vel;
    const n = this.count;

    if (t < 0.5) {
      const sdt = dt * 0.6;
      for (let i = 0; i < n; i++) {
        const o = i * 3;
        pos[o] += vel[o] * sdt;
        pos[o + 1] += vel[o + 1] * sdt;
        pos[o + 2] += vel[o + 2] * sdt;
        const damp = Math.exp(-2.6 * sdt);
        vel[o] *= damp;
        vel[o + 1] = vel[o + 1] * damp - 0.25 * sdt;
        vel[o + 2] *= damp;
      }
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
        const k = easeInOut(clamp01((e - 0.36) / 0.6));
        col[o] = 0.80 + (pc[o] - 0.80) * k;
        col[o + 1] = 0.88 + (pc[o + 1] - 0.88) * k;
        col[o + 2] = 0.97 + (pc[o + 2] - 0.97) * k;
      }
      this.colAttr.needsUpdate = true;
    }

    const fadeIn = clamp01((t - 0.02) / 0.14);
    const fadeOut = 1 - clamp01((t - 2.16) / 0.45);
    const gAlpha = fadeIn * fadeOut;
    for (let i = 0; i < n; i++) this.alphaArr[i] = gAlpha;

    this.alphaAttr.needsUpdate = true;
    this.posAttr.needsUpdate = true;
    this.points.visible = gAlpha > 0.001;

    const imgIn = clamp01((t - 2.26) / 0.50);
    if (imgIn > 0 && !this.plane.visible) this.plane.visible = true;
    this.planeMat.uniforms.uOpacity.value = imgIn;
    this.planeMat.uniforms.uFrost.value = 1 - clamp01((t - 2.52) / 1.20);

    if (t >= 2.40) {
      this.plane.position.y = this.planeCenter.y + Math.sin(t * 0.7) * 0.010;
    }

    if (t > 3.96 && this.phase !== 'shown') this.phase = 'shown';
  }

  dismiss(groundY) {
    if (this.phase !== 'shown') return false;
    this.phase = 'sinking';
    this.t = 0;
    this.q0 = this.plane.quaternion.clone();
    this.from = this.plane.position.clone();
    this.groundY = (typeof groundY === 'number' ? groundY : 0.16);
    this.points.visible = false;

    const away = new THREE.Vector3(this.from.x - this.camera.position.x, 0, this.from.z - this.camera.position.z);
    if (away.lengthSq() < 1e-6) away.set(0, 0, -1);
    away.normalize();
    const nUp = new THREE.Vector3(0, 1, 0);
    const nRight = new THREE.Vector3().crossVectors(away, nUp).normalize();
    const mFlat = new THREE.Matrix4().makeBasis(nRight, away, nUp);
    this.q1 = new THREE.Quaternion().setFromRotationMatrix(mFlat);
    return true;
  }

  _updateSink(dt) {
    const t = this.t;
    const p = clamp01(t / 0.95);
    const e = easeOut(p);
    this.plane.position.y = this.from.y + (this.groundY - this.from.y) * e;
    this.plane.position.z = this.from.z + 0.22 * e;
    this.plane.quaternion.slerpQuaternions(this.q0, this.q1, Math.min(1, e * 1.12));

    this.planeMat.uniforms.uSnow.value = clamp01((t - 0.92) / 1.92);
    this.planeMat.uniforms.uGone.value = clamp01((t - 2.90) / 1.35);
    this.planeMat.uniforms.uOpacity.value = 0.96;

    if (t > 4.45) this.reset();
  }

  reset() {
    this.phase = 'idle';
    this.t = 0;
    this.group.visible = false;
    this.plane.visible = false;
    this.planeMat.uniforms.uOpacity.value = 0;
    this.planeMat.uniforms.uFrost.value = 1;
    this.planeMat.uniforms.uSnow.value = 0;
    this.planeMat.uniforms.uGone.value = 0;
    if (this.points) this.points.visible = false;
  }
}

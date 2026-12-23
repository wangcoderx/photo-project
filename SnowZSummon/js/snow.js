import * as THREE from 'three';

const SNOW_VERT = /* glsl */`
attribute vec3 aBase;
attribute float aSpeed;
attribute float aSeed;
attribute float aSize;
uniform float uPixelRatio;
uniform float uTime;
uniform float uFreeze;
uniform float uSlow;
uniform vec3 uCenter;
uniform float uSlowRadius;
uniform float uWind;
uniform float uBoxH;
uniform float uBoxR;
uniform float uOpacity;
uniform float uAlphaMul;
uniform float uFlash;
uniform vec3 uCam;
varying float vA;
varying float vSpark;

vec3 posAt(float t) {
  vec3 p;
  float y = mod(aBase.y - t * aSpeed, uBoxH);
  float sway = sin(t * 0.55 + aSeed * 6.283) * 0.5 + sin(t * 1.6 + aSeed * 11.0) * 0.16;
  p.x = aBase.x + sway * (1.1 + uWind * 2.2) + t * uWind * 0.55;
  p.z = aBase.z + cos(t * 0.4 + aSeed * 9.0) * 0.3;
  p.x = mod(p.x + uBoxR, uBoxR * 2.0) - uBoxR;
  p.z = mod(p.z + uBoxR, uBoxR * 2.0) - uBoxR;
  p.y = y;
  return p;
}

void main(){
  vec3 p1 = posAt(uTime);
  vec3 p2 = posAt(uFreeze);
  float d = distance(p1, uCenter);
  float k = smoothstep(uSlowRadius, uSlowRadius * 0.25, d) * uSlow;
  vec3 p = mix(p1, p2, k);

  float dist = length(p - uCam);
  vA = uOpacity * uAlphaMul * (0.35 + aSeed * 0.75);
  vA *= smoothstep(0.35, 1.6, dist) * (1.0 - smoothstep(26.0, 44.0, dist));
  vSpark = 0.55 + 0.45 * sin(uTime * 2.4 + aSeed * 47.0);

  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float size = aSize * (1.0 + uFlash * 0.35);
  gl_PointSize = clamp(size * uPixelRatio * (8.0 / max(-mv.z, 0.5)), 1.2, 46.0);
}`;

const SNOW_FRAG = /* glsl */`
precision highp float;
uniform vec3 uColor;
uniform float uFlash;
varying float vA;
varying float vSpark;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  float a = smoothstep(1.0, 0.15, d) * vA * vSpark;
  vec3 col = uColor + uFlash * vec3(0.55, 0.62, 0.75);
  gl_FragColor = vec4(col, a);
}`;

const MIST_VERT = /* glsl */`
attribute vec3 aBase;
attribute float aSeed;
attribute float aSize;
uniform float uPixelRatio;
uniform float uTime;
uniform float uOpacity;
uniform vec3 uCam;
varying float vA;
void main(){
  vec3 p = aBase;
  p.x += sin(uTime * 0.09 + aSeed * 6.0) * 3.2;
  p.z += cos(uTime * 0.07 + aSeed * 4.0) * 2.4;
  float dist = length(p - uCam);
  vA = uOpacity * (1.0 - smoothstep(8.0, 30.0, dist)) * smoothstep(1.0, 4.0, dist);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * (18.0 / max(-mv.z, 1.0)), 4.0, 320.0);
}`;

const MIST_FRAG = /* glsl */`
precision mediump float;
varying float vA;
uniform vec3 uColor;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  float a = pow(1.0 - d, 2.6) * vA;
  gl_FragColor = vec4(uColor, a);
}`;

export class Snow {
  constructor(scene) {
    this.scene = scene;
    this.boxH = 16;
    this.boxR = 12;
    this.wind = 0.35;
    this.cam = new THREE.Vector3();

    this.uniforms = {
      uTime: { value: 0 },
      uFreeze: { value: 0 },
      uSlow: { value: 0 },
      uCenter: { value: new THREE.Vector3(0, 1.8, 2.4) },
      uSlowRadius: { value: 1.35 },
      uWind: { value: this.wind },
      uBoxH: { value: this.boxH },
      uBoxR: { value: this.boxR },
      uOpacity: { value: 0.8 },
      uAlphaMul: { value: 0.55 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      uFlash: { value: 0 },
      uCam: { value: this.cam },
      uColor: { value: new THREE.Color(0xd8e6f6) }
    };

    this.layers = [];
    this._layer(15000, 1.1, 2.6, 0.5);
    this._layer(5200, 2.6, 5.2, 0.72);
    this._nearLayer(300, 8, 20, 0.55);
    this._mist();
  }

  _layer(count, sizeMin, sizeMax, alphaMul) {
    const base = new Float32Array(count * 3);
    const speed = new Float32Array(count);
    const seed = new Float32Array(count);
    const size = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      base[i * 3] = (Math.random() * 2 - 1) * this.boxR;
      base[i * 3 + 1] = Math.random() * this.boxH;
      base[i * 3 + 2] = (Math.random() * 2 - 1) * this.boxR;
      speed[i] = 0.35 + Math.random() * 0.55;
      seed[i] = Math.random();
      size[i] = sizeMin + Math.random() * (sizeMax - sizeMin);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(base, 3));
    geo.setAttribute('aBase', new THREE.BufferAttribute(base.slice(), 3));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));

    const mat = new THREE.ShaderMaterial({
      vertexShader: SNOW_VERT,
      fragmentShader: SNOW_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: Object.assign({}, this.uniforms, { uAlphaMul: { value: alphaMul } })
    });

    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.scene.add(pts);
    this.layers.push(pts);
  }

  _nearLayer(count, sizeMin, sizeMax, alphaMul) {
    const base = new Float32Array(count * 3);
    const speed = new Float32Array(count);
    const seed = new Float32Array(count);
    const size = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      base[i * 3] = (Math.random() * 2 - 1) * 6;
      base[i * 3 + 1] = Math.random() * 8;
      base[i * 3 + 2] = (Math.random() * 2 - 1) * 6;
      speed[i] = 0.3 + Math.random() * 0.4;
      seed[i] = Math.random();
      size[i] = sizeMin + Math.random() * (sizeMax - sizeMin);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(base, 3));
    geo.setAttribute('aBase', new THREE.BufferAttribute(base.slice(), 3));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));

    const uniforms = Object.assign({}, this.uniforms, { uAlphaMul: { value: alphaMul } });
    const mat = new THREE.ShaderMaterial({
      vertexShader: SNOW_VERT,
      fragmentShader: SNOW_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.scene.add(pts);
    this.layers.push(pts);
    this.near = pts;
  }

  _mist() {
    const count = 14;
    const base = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    const size = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 3 + Math.random() * 12;
      base[i * 3] = Math.cos(a) * r;
      base[i * 3 + 1] = 0.2 + Math.random() * 1.2;
      base[i * 3 + 2] = Math.sin(a) * r;
      seed[i] = Math.random();
      size[i] = 6 + Math.random() * 10;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(base, 3));
    geo.setAttribute('aBase', new THREE.BufferAttribute(base.slice(), 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));

    this.mistMat = new THREE.ShaderMaterial({
      vertexShader: MIST_VERT,
      fragmentShader: MIST_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.045 },
        uCam: { value: this.cam },
        uColor: { value: new THREE.Color(0x8fa8c4) }
      }
    });
    this.mist = new THREE.Points(geo, this.mistMat);
    this.mist.frustumCulled = false;
    this.scene.add(this.mist);
  }

  setCamera(cam) {
    this.camera = cam;
  }

  freezeAt(t, center) {
    this.uniforms.uFreeze.value = t;
    this.uniforms.uCenter.value.copy(center);
  }

  setSlow(v) {
    this.uniforms.uSlow.value = v;
  }

  setFlash(v) {
    this.uniforms.uFlash.value = v;
  }

  setOpacity(v) {
    this.uniforms.uOpacity.value = v;
  }

  update(t) {
    if (this.camera) this.cam.copy(this.camera.position);
    this.uniforms.uTime.value = t;
    this.mistMat.uniforms.uTime.value = t;
    const w = this.wind + Math.sin(t * 0.21) * 0.28 + Math.sin(t * 0.07) * 0.14;
    this.uniforms.uWind.value = w;
  }
}

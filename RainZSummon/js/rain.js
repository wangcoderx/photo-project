import * as THREE from 'three';

const RAIN_VERT = /* glsl */`
attribute vec3 aBase;
attribute float aSpeed;
attribute float aTail;
attribute float aSeed;
uniform float uTime;
uniform float uOpacity;
uniform float uWind;
uniform float uBoxH;
uniform vec3 uCam;
varying float vAlpha;

void main(){
  vec3 p = aBase;
  p.y = mod(aBase.y - uTime * aSpeed, uBoxH);
  p.x += (uBoxH - p.y) * uWind;

  float dist = length(p - uCam);
  float tail = aSpeed * 0.052;
  p.y += aTail * tail;
  p.x -= aTail * tail * uWind * 1.6;

  vAlpha = uOpacity * smoothstep(0.45, 2.1, dist) * (1.0 - smoothstep(20.0, 40.0, dist));
  vAlpha *= 0.42 + aSeed * 0.85;

  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const RAIN_FRAG = /* glsl */`
precision mediump float;
varying float vAlpha;
uniform vec3 uColor;
void main(){
  gl_FragColor = vec4(uColor, vAlpha);
}`;

const BOKEH_VERT = /* glsl */`
attribute vec3 aBase;
attribute float aSpeed;
attribute float aSeed;
attribute float aSize;
uniform float uTime;
uniform float uPixelRatio;
uniform vec3 uCam;
varying float vAlpha;
void main(){
  vec3 p = aBase;
  p.y = mod(aBase.y - uTime * aSpeed, 7.0) + 0.15;
  float dist = length(p - uCam);
  vAlpha = smoothstep(0.7, 2.2, dist) * (1.0 - smoothstep(6.5, 12.0, dist)) * (0.10 + aSeed * 0.20);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uPixelRatio * (2.2 / max(-mv.z, 0.4)), 1.0, 78.0);
}`;

const BOKEH_FRAG = /* glsl */`
precision mediump float;
varying float vAlpha;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  float body = smoothstep(1.0, 0.72, d);
  float rim = smoothstep(0.98, 0.80, d) * smoothstep(0.55, 0.82, d);
  vec3 col = vec3(0.62, 0.74, 0.88);
  float a = (body * 0.30 + rim * 0.55) * vAlpha;
  gl_FragColor = vec4(col, a);
}`;

export class Rain {
  constructor(scene) {
    this.scene = scene;
    this.boxH = 26;
    this.wind = 0.022;
    this.cam = new THREE.Vector3();

    this._lines();
    this._bokeh();
  }

  _lines() {
    const N = 9000;
    const R = 26;
    const base = new Float32Array(N * 2 * 3);
    const speed = new Float32Array(N * 2);
    const tail = new Float32Array(N * 2);
    const seed = new Float32Array(N * 2);

    for (let i = 0; i < N; i++) {
      const x = (Math.random() * 2 - 1) * R;
      const z = (Math.random() * 2 - 1) * R;
      const y = Math.random() * this.boxH;
      const s = 9 + Math.random() * 13;
      const sd = Math.random();
      for (let k = 0; k < 2; k++) {
        const vi = i * 2 + k;
        base[vi * 3] = x;
        base[vi * 3 + 1] = y;
        base[vi * 3 + 2] = z;
        speed[vi] = s;
        tail[vi] = k;
        seed[vi] = sd;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(base, 3));
    geo.setAttribute('aBase', new THREE.BufferAttribute(base.slice(), 3));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
    geo.setAttribute('aTail', new THREE.BufferAttribute(tail, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));

    this.lineMat = new THREE.ShaderMaterial({
      vertexShader: RAIN_VERT,
      fragmentShader: RAIN_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.34 },
        uWind: { value: this.wind },
        uBoxH: { value: this.boxH },
        uCam: { value: this.cam },
        uColor: { value: new THREE.Color(0x9fc0da) }
      }
    });

    this.lines = new THREE.LineSegments(geo, this.lineMat);
    this.lines.frustumCulled = false;
    this.scene.add(this.lines);
  }

  _bokeh() {
    const N = 240;
    const base = new Float32Array(N * 3);
    const speed = new Float32Array(N);
    const seed = new Float32Array(N);
    const size = new Float32Array(N);

    for (let i = 0; i < N; i++) {
      const r = 1.0 + Math.random() * 6.5;
      const a = Math.random() * Math.PI * 2;
      base[i * 3] = Math.cos(a) * r;
      base[i * 3 + 1] = Math.random() * 7;
      base[i * 3 + 2] = Math.sin(a) * r - 2;
      speed[i] = 3 + Math.random() * 4;
      seed[i] = Math.random();
      size[i] = 14 + Math.random() * 32;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(base, 3));
    geo.setAttribute('aBase', new THREE.BufferAttribute(base.slice(), 3));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));

    this.bokehMat = new THREE.ShaderMaterial({
      vertexShader: BOKEH_VERT,
      fragmentShader: BOKEH_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uCam: { value: this.cam },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) }
      }
    });

    this.bokeh = new THREE.Points(geo, this.bokehMat);
    this.bokeh.frustumCulled = false;
    this.scene.add(this.bokeh);
  }

  setCamera(camera) {
    this.camera = camera;
  }

  setOpacity(v) {
    this.lineMat.uniforms.uOpacity.value = 0.34 * v;
  }

  update(t, timeScale) {
    if (this.camera) this.cam.copy(this.camera.position);
    this.lineMat.uniforms.uTime.value = t;
    this.lineMat.uniforms.uWind.value = this.wind * (1 + Math.sin(t * 0.4) * 0.35);
    this.bokehMat.uniforms.uTime.value = t;
  }
}

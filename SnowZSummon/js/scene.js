import * as THREE from 'three';
import { Snow } from './snow.js';

const NOISE = /* glsl */`
float hash21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453123); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.0-2.0*f);
  return mix(mix(hash21(i), hash21(i+vec2(1.0,0.0)), f.x),
             mix(hash21(i+vec2(0.0,1.0)), hash21(i+vec2(1.0,1.0)), f.x), f.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  for(int i=0;i<5;i++){ v += a*vnoise(p); p *= 2.03; a *= 0.5; }
  return v;
}
`;

const SKY_VERT = /* glsl */`
varying vec3 vDir;
void main(){
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const SKY_FRAG = /* glsl */`
precision highp float;
uniform float uTime;
uniform float uFlash;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uMoonDir;
varying vec3 vDir;
${NOISE}
void main(){
  vec3 d = normalize(vDir);
  float up = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uZenith, pow(up, 0.5));

  float moon = pow(clamp(dot(d, normalize(uMoonDir)), 0.0, 1.0), 62.0);
  float moonHalo = pow(clamp(dot(d, normalize(uMoonDir)), 0.0, 1.0), 6.0);
  col += vec3(0.42, 0.50, 0.62) * moon * 0.9;
  col += vec3(0.10, 0.14, 0.20) * moonHalo * 0.35;

  vec2 cuv = d.xz / max(d.y, 0.06) * 0.40;
  float cl = fbm(cuv * 1.25 + vec2(uTime * 0.008, uTime * 0.004));
  cl = smoothstep(0.40, 0.82, cl);
  col += cl * vec3(0.026, 0.034, 0.046);

  col += uFlash * vec3(0.52, 0.60, 0.78) * (0.32 + cl * 0.9) * smoothstep(-0.12, 0.5, d.y);
  col += uFlash * 0.055 * vec3(0.5, 0.6, 0.8) * smoothstep(-0.05, 0.35, d.y);

  gl_FragColor = vec4(col, 1.0);
}`;

const GROUND_VERT = /* glsl */`
varying vec3 vW;
varying vec2 vXZ;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vXZ = w.xz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const GROUND_FRAG = /* glsl */`
precision highp float;
uniform float uFlash;
uniform float uTime;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform vec3 uCam;
varying vec3 vW;
varying vec2 vXZ;
${NOISE}
void main(){
  vec3 V = normalize(uCam - vW);
  float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0);

  float n = fbm(vXZ * 0.42);
  float n2 = fbm(vXZ * 2.6 + 13.7);
  float n3 = fbm(vXZ * 9.0 - 5.1);

  vec3 base = mix(vec3(0.082, 0.104, 0.140), vec3(0.185, 0.216, 0.268), smoothstep(0.25, 0.8, n));
  base = mix(base, vec3(0.245, 0.282, 0.335), smoothstep(0.45, 0.9, n2) * 0.7);
  base += (n3 - 0.5) * 0.02;

  base += vec3(0.115, 0.150, 0.205) * fres;

  float sp = step(0.984, hash21(floor(vXZ * 320.0) + floor(uTime * 1.4)));
  float glint = sp * (0.35 + fres * 1.4) * (0.4 + uFlash * 2.2);
  base += glint * vec3(0.85, 0.93, 1.0);

  base += uFlash * vec3(0.30, 0.38, 0.50) * (0.45 + fres * 0.8);

  float d = length(uCam - vW);
  float f = 1.0 - exp(-uFogDensity * uFogDensity * d * d);
  base = mix(base, uFogColor, clamp(f, 0.0, 1.0));

  gl_FragColor = vec4(base, 1.0);
}`;

const GRASS_VERT = /* glsl */`
attribute float aH;
attribute float aPhase;
attribute float aTint;
uniform float uTime;
uniform float uWind;
varying float vH;
varying float vTint;
varying float vFog;
void main(){
  vec3 p = position;
  float h = aH;
  float s1 = sin(uTime * 1.3 + aPhase + p.x * 0.4 + p.z * 0.3);
  float s2 = cos(uTime * 0.9 + aPhase * 1.6);
  p.x += s1 * (0.05 + uWind * 0.16) * h * h;
  p.z += s2 * (0.03 + uWind * 0.09) * h * h;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vFog = -mv.z;
  vH = h;
  vTint = aTint;
  gl_Position = projectionMatrix * mv;
}`;

const GRASS_FRAG = /* glsl */`
precision highp float;
uniform float uFlash;
uniform vec3 uFogColor;
uniform float uFogDensity;
varying float vH;
varying float vTint;
varying float vFog;
void main(){
  vec3 straw = mix(vec3(0.045, 0.038, 0.026), vec3(0.135, 0.115, 0.072), vH);
  straw *= 0.75 + vTint * 0.6;
  vec3 snowCap = vec3(0.30, 0.36, 0.44);
  vec3 col = mix(straw, snowCap, smoothstep(0.72, 1.0, vH) * 0.85);
  col += uFlash * vec3(0.45, 0.52, 0.60) * (0.15 + vH * 0.7);
  float f = 1.0 - exp(-uFogDensity * uFogDensity * vFog * vFog);
  col = mix(col, uFogColor, clamp(f, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
}`;

function jhash(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function jvnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = jhash(ix, iz), b = jhash(ix + 1, iz);
  const c = jhash(ix, iz + 1), d = jhash(ix + 1, iz + 1);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}
function jfbm(x, z) {
  let v = 0, a = 0.5, fx = x, fz = z;
  for (let i = 0; i < 4; i++) {
    v += a * jvnoise(fx, fz);
    fx *= 2.03; fz *= 2.03; a *= 0.5;
  }
  return v;
}

export function groundAt(x, z) {
  const d = Math.hypot(x, z);
  const drift = jfbm(x * 0.06, z * 0.06) * 0.55 + jfbm(x * 0.22, z * 0.22) * 0.09;
  const edge = Math.min(1, d / 6) * 0.55 + 0.45;
  return (drift - 0.28) * edge;
}

export class World {
  constructor(mount) {
    this.mount = mount;
    this.fogColor = new THREE.Color(0x111c2b);
    this.fogDensity = 0.040;
    this.flash = 0;
    this.moonDir = new THREE.Vector3(-0.35, 0.42, -0.84).normalize();

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.35;
    this.renderer.setClearColor(0x05080f, 1);
    mount.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.01, 260);
    this.camera.position.set(0, 1.62, 5.9);

    this.clock = 0;
    this._sky();
    this._lights();
    this._ground();
    this._grass();

    this.snow = new Snow(this.scene);
    this.snow.setCamera(this.camera);

    window.addEventListener('resize', () => this.resize());
  }

  _sky() {
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uFlash: { value: 0 },
        uZenith: { value: new THREE.Color(0x05080f) },
        uHorizon: { value: new THREE.Color(0x16233a) },
        uMoonDir: { value: this.moonDir }
      }
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(150, 40, 24), this.skyMat);
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);
  }

  _lights() {
    this.scene.add(new THREE.HemisphereLight(0x2a3c50, 0x0d141c, 1.05));
    const moon = new THREE.DirectionalLight(0xa8c2e0, 0.55);
    moon.position.copy(this.moonDir).multiplyScalar(40);
    this.scene.add(moon);

    this.flashLight = new THREE.PointLight(0xd6e6ff, 0, 110, 1.4);
    this.flashLight.position.set(1.0, 6.0, -2.0);
    this.scene.add(this.flashLight);
  }

  _ground() {
    const geo = new THREE.PlaneGeometry(180, 180, 150, 150);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const d = Math.hypot(x, z);
      const drift = jfbm(x * 0.06, z * 0.06) * 0.55 + jfbm(x * 0.22, z * 0.22) * 0.09;
      const edge = Math.min(1, d / 6) * 0.55 + 0.45;
      pos.setY(i, (drift - 0.28) * edge);
    }
    geo.computeVertexNormals();

    this.groundMat = new THREE.ShaderMaterial({
      vertexShader: GROUND_VERT,
      fragmentShader: GROUND_FRAG,
      uniforms: {
        uFlash: { value: 0 },
        uTime: { value: 0 },
        uFogColor: { value: this.fogColor },
        uFogDensity: { value: this.fogDensity },
        uCam: { value: new THREE.Vector3() }
      }
    });
    this.ground = new THREE.Mesh(geo, this.groundMat);
    this.scene.add(this.ground);
  }

  _grass() {
    const COUNT = 2600;
    const RADIUS = 20;
    const pos = new Float32Array(COUNT * 4 * 3);
    const aH = new Float32Array(COUNT * 4);
    const aPhase = new Float32Array(COUNT * 4);
    const aTint = new Float32Array(COUNT * 4);
    const index = new Uint32Array(COUNT * 6);

    for (let i = 0; i < COUNT; i++) {
      const r = Math.pow(Math.random(), 1.35) * RADIUS;
      const a = Math.random() * Math.PI * 2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const groundY = (jfbm(x * 0.06, z * 0.06) * 0.55 + jfbm(x * 0.22, z * 0.22) * 0.09 - 0.28) *
        (Math.min(1, Math.hypot(x, z) / 6) * 0.55 + 0.45);
      const h = 0.10 + Math.random() * 0.22;
      const w = 0.006 + Math.random() * 0.008;
      const lean = (Math.random() - 0.5) * 0.3;
      const rot = Math.random() * Math.PI;
      const cx = Math.cos(rot), sx = Math.sin(rot);
      const phase = Math.random() * Math.PI * 2;
      const tint = Math.random();

      const corners = [
        [-w * 0.5, 0], [w * 0.5, 0],
        [-w * 0.2 + lean * h, h], [w * 0.2 + lean * h, h]
      ];
      for (let k = 0; k < 4; k++) {
        const [lx, ly] = corners[k];
        const vi = i * 4 + k;
        pos[vi * 3] = x + lx * cx;
        pos[vi * 3 + 1] = groundY + ly;
        pos[vi * 3 + 2] = z + lx * sx;
        aH[vi] = ly / h;
        aPhase[vi] = phase;
        aTint[vi] = tint;
      }
      const b = i * 4;
      const o = i * 6;
      index[o] = b; index[o + 1] = b + 1; index[o + 2] = b + 2;
      index[o + 3] = b + 1; index[o + 4] = b + 3; index[o + 5] = b + 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aH', new THREE.BufferAttribute(aH, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(aPhase, 1));
    geo.setAttribute('aTint', new THREE.BufferAttribute(aTint, 1));
    geo.setIndex(new THREE.BufferAttribute(index, 1));

    this.grassMat = new THREE.ShaderMaterial({
      vertexShader: GRASS_VERT,
      fragmentShader: GRASS_FRAG,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uWind: { value: 0.35 },
        uFlash: { value: 0 },
        uFogColor: { value: this.fogColor },
        uFogDensity: { value: this.fogDensity }
      }
    });
    this.grass = new THREE.Mesh(geo, this.grassMat);
    this.scene.add(this.grass);
  }

  setFlash(v) {
    this.flash = v;
    this.skyMat.uniforms.uFlash.value = v;
    this.groundMat.uniforms.uFlash.value = v;
    this.grassMat.uniforms.uFlash.value = v;
    this.snow.setFlash(v);
    this.flashLight.intensity = v * 220;
    this.renderer.toneMappingExposure = 1.35 + v * 0.4;
  }

  update(dt, timeScale) {
    this.clock += dt * timeScale;
    const t = this.clock;

    this.skyMat.uniforms.uTime.value = t;
    this.groundMat.uniforms.uTime.value = t;
    this.groundMat.uniforms.uCam.value.copy(this.camera.position);
    this.grassMat.uniforms.uTime.value = t;
    this.grassMat.uniforms.uWind.value = 0.3 + Math.sin(t * 0.17) * 0.18;

    this.snow.update(t);
    this.sky.position.copy(this.camera.position);

    this.renderer.render(this.scene, this.camera);
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }
}

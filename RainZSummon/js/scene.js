import * as THREE from 'three';
import { Rain } from './rain.js';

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
varying vec3 vDir;
${NOISE}
void main(){
  vec3 d = normalize(vDir);
  float up = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uZenith, pow(up, 0.55));

  vec2 cuv = d.xz / max(d.y, 0.07) * 0.42;
  float cl = fbm(cuv * 1.5 + vec2(uTime * 0.012, uTime * 0.006));
  cl = smoothstep(0.44, 0.86, cl);
  float cl2 = fbm(cuv * 3.3 - vec2(uTime * 0.02, 0.0));
  col += cl * vec3(0.030, 0.040, 0.052);
  col += cl2 * cl * vec3(0.020, 0.026, 0.034);

  col += uFlash * vec3(0.50, 0.58, 0.74) * (0.34 + cl * 0.85) * smoothstep(-0.08, 0.45, d.y);
  col += uFlash * 0.10 * vec3(0.55, 0.65, 0.85);

  gl_FragColor = vec4(col, 1.0);
}`;

const GROUND_VERT = /* glsl */`
varying vec3 vW;
varying vec2 vUv2;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vUv2 = w.xz;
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
varying vec2 vUv2;
${NOISE}
void main(){
  vec3 V = normalize(uCam - vW);
  float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 3.4);

  float n = fbm(vUv2 * 0.85);
  float n2 = fbm(vUv2 * 6.2 + 13.7);
  float wet = smoothstep(0.38, 0.72, n) * 0.85 + smoothstep(0.55, 0.9, n2) * 0.3;
  wet = clamp(wet, 0.0, 1.0);

  vec3 soil = vec3(0.012, 0.020, 0.015);
  vec3 grassTint = vec3(0.024, 0.042, 0.030);
  vec3 base = mix(soil, grassTint, smoothstep(0.3, 0.8, n2));

  vec3 skyRefl = mix(vec3(0.016, 0.024, 0.032), vec3(0.24, 0.32, 0.40), fres);
  vec3 col = base + skyRefl * wet * 0.42;
  col += uFlash * vec3(0.36, 0.42, 0.44) * (0.25 + wet * 1.6) * (0.4 + fres);

  float d = length(uCam - vW);
  float f = 1.0 - exp(-uFogDensity * uFogDensity * d * d);
  col = mix(col, uFogColor, clamp(f, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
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
  float s1 = sin(uTime * 1.7 + aPhase + p.x * 0.42 + p.z * 0.31);
  float s2 = cos(uTime * 1.13 + aPhase * 1.6 + p.z * 0.5);
  p.x += s1 * (0.052 + uWind * 0.115) * h * h;
  p.z += s2 * (0.036 + uWind * 0.075) * h * h;
  p.y -= uWind * 0.055 * h * h;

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
  vec3 base = vec3(0.012, 0.020, 0.015);
  vec3 tip  = vec3(0.150, 0.225, 0.160);
  vec3 col = mix(base, tip, vH);
  col *= 0.72 + vTint * 0.62;

  col += vec3(0.030, 0.044, 0.036) * pow(vH, 2.2);
  col += uFlash * vec3(0.58, 0.66, 0.55) * (0.16 + vH * 1.05);
  col += uFlash * 0.42 * pow(vH, 7.0) * (0.4 + vTint);

  float f = 1.0 - exp(-uFogDensity * uFogDensity * vFog * vFog);
  col = mix(col, uFogColor, clamp(f, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
}`;

const SPLASH_VERT = /* glsl */`
attribute float aPhase;
attribute float aScale;
varying vec2 vUv;
varying float vPh;
void main(){
  vUv = uv;
  vPh = aPhase;
  vec3 p = position * aScale;
  vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const SPLASH_FRAG = /* glsl */`
precision highp float;
uniform float uTime;
uniform float uOpacity;
varying vec2 vUv;
varying float vPh;
void main(){
  vec2 c = vUv - 0.5;
  float r = length(c) * 2.0;
  float t = fract(uTime * 1.15 + vPh);
  float ring = smoothstep(0.13, 0.0, abs(r - t * 0.96));
  float a = ring * pow(1.0 - t, 1.7) * 0.5 * uOpacity;
  a *= smoothstep(1.0, 0.72, r);
  gl_FragColor = vec4(vec3(0.60, 0.72, 0.86), a);
}`;

const DROP_VERT = /* glsl */`
varying vec3 vN;
varying vec3 vV;
varying vec3 vWN;
void main(){
  vN = normalize(normalMatrix * normal);
  vWN = normalize(mat3(modelMatrix) * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vV = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;

const DROP_FRAG = /* glsl */`
precision highp float;
uniform float uFlash;
uniform float uTime;
uniform vec3 uLightDir;
varying vec3 vN;
varying vec3 vV;
varying vec3 vWN;
void main(){
  vec3 n = normalize(vN);
  vec3 v = normalize(vV);
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 2.6);

  vec3 r = reflect(-v, n);
  float envY = clamp(r.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 env = mix(vec3(0.010, 0.016, 0.022), vec3(0.52, 0.64, 0.78), pow(envY, 1.5));

  vec3 col = env * (0.30 + 0.90 * fres);
  col += vec3(0.07, 0.10, 0.13) * (1.0 - fres);

  float spec = pow(max(dot(reflect(-uLightDir, n), v), 0.0), 74.0);
  col += vec3(1.0, 0.99, 0.965) * spec * 2.2;

  float irid = 0.5 + 0.5 * sin(vWN.y * 9.0 + uTime * 0.6);
  col += vec3(0.05, 0.07, 0.09) * irid * fres * 0.6;
  col += uFlash * vec3(0.55, 0.68, 0.85) * (0.35 + fres);

  float a = clamp(0.24 + fres * 0.72 + spec, 0.0, 1.0);
  gl_FragColor = vec4(col, a);
}`;

export class World {
  constructor(mount) {
    this.mount = mount;
    this.fogColor = new THREE.Color(0x0a1116);
    this.fogDensity = 0.036;
    this.flash = 0;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.28;
    this.renderer.setClearColor(0x05080a, 1);
    mount.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.01, 260);
    this.camera.position.set(0, 1.58, 6.0);

    this.clock = 0;
    this._buildSky();
    this._buildLights();
    this._buildGround();
    this._buildGrass();
    this._buildSplashes();
    this._buildDrop();

    this.rain = new Rain(this.scene);
    this.rain.setCamera(this.camera);

    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
  }

  _buildSky() {
    const geo = new THREE.SphereGeometry(150, 40, 24);
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uFlash: { value: 0 },
        uZenith: { value: new THREE.Color(0x080d13) },
        uHorizon: { value: new THREE.Color(0x16212a) }
      }
    });
    this.sky = new THREE.Mesh(geo, this.skyMat);
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);
  }

  _buildLights() {
    this.scene.add(new THREE.HemisphereLight(0x22333d, 0x0a1210, 0.85));
    const moon = new THREE.DirectionalLight(0x87a9c9, 0.35);
    moon.position.set(7, 14, -9);
    this.scene.add(moon);

    this.boltLight = new THREE.PointLight(0xcfe2ff, 0, 90, 1.6);
    this.boltLight.position.set(0.5, 3.5, 2.0);
    this.scene.add(this.boltLight);
  }

  _buildGround() {
    const geo = new THREE.PlaneGeometry(200, 200, 1, 1);
    geo.rotateX(-Math.PI / 2);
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
    this.ground.position.y = -0.005;
    this.scene.add(this.ground);
  }

  _buildGrass() {
    const COUNT = 44000;
    const RADIUS = 42;
    const pos = new Float32Array(COUNT * 4 * 3);
    const aH = new Float32Array(COUNT * 4);
    const aPhase = new Float32Array(COUNT * 4);
    const aTint = new Float32Array(COUNT * 4);
    const index = new Uint32Array(COUNT * 6);

    for (let i = 0; i < COUNT; i++) {
      const r = Math.pow(Math.random(), 1.12) * RADIUS;
      const a = Math.random() * Math.PI * 2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const h = 0.10 + Math.random() * 0.22;
      const w = 0.009 + Math.random() * 0.011;
      const lean = (Math.random() - 0.5) * 0.22;
      const rot = Math.random() * Math.PI;
      const cx = Math.cos(rot), sx = Math.sin(rot);
      const phase = Math.random() * Math.PI * 2;
      const tint = Math.random();

      const corners = [
        [-w * 0.5, 0], [w * 0.5, 0],
        [-w * 0.22 + lean * h, h], [w * 0.22 + lean * h, h]
      ];
      for (let k = 0; k < 4; k++) {
        const [lx, ly] = corners[k];
        const vi = (i * 4 + k);
        pos[vi * 3] = x + lx * cx;
        pos[vi * 3 + 1] = ly;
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
        uWind: { value: 0.15 },
        uFlash: { value: 0 },
        uFogColor: { value: this.fogColor },
        uFogDensity: { value: this.fogDensity }
      }
    });
    this.grass = new THREE.Mesh(geo, this.grassMat);
    this.scene.add(this.grass);
  }

  _buildSplashes() {
    const COUNT = 240;
    const base = new THREE.PlaneGeometry(1, 1);
    base.rotateX(-Math.PI / 2);

    const phase = new Float32Array(COUNT);
    const scale = new Float32Array(COUNT);
    const dummy = new THREE.Object3D();

    base.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phase, 1));
    base.setAttribute('aScale', new THREE.InstancedBufferAttribute(scale, 1));

    this.splashMat = new THREE.ShaderMaterial({
      vertexShader: SPLASH_VERT,
      fragmentShader: SPLASH_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 1 } }
    });

    this.splash = new THREE.InstancedMesh(base, this.splashMat, COUNT);

    for (let i = 0; i < COUNT; i++) {
      const r = Math.pow(Math.random(), 0.6) * 16;
      const a = Math.random() * Math.PI * 2;
      dummy.position.set(Math.cos(a) * r, 0.004, Math.sin(a) * r);
      dummy.rotation.set(0, Math.random() * Math.PI, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      this.splash.setMatrixAt(i, dummy.matrix);
      phase[i] = Math.random();
      scale[i] = 0.22 + Math.random() * 0.5;
    }
    this.splash.instanceMatrix.needsUpdate = true;
    this.splash.frustumCulled = false;
    this.scene.add(this.splash);
  }

  _buildDrop() {
    const prof = [];
    const N = 56;
    const S = 0.031;
    for (let i = 0; i <= N; i++) {
      const y = -1 + 2 * (i / N);
      const k = Math.max(0, (y - 0.02) / 0.98);
      const r = Math.sqrt(Math.max(0, 1 - y * y)) * (1 - 0.88 * Math.pow(k, 1.5));
      prof.push(new THREE.Vector2(Math.max(r * S, 0.00004), y * 1.28 * S));
    }

    this.droplet = new THREE.Mesh(
      new THREE.LatheGeometry(prof, 40),
      new THREE.ShaderMaterial({
        vertexShader: DROP_VERT,
        fragmentShader: DROP_FRAG,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uFlash: { value: 0 },
          uTime: { value: 0 },
          uLightDir: { value: new THREE.Vector3(0.4, 1, -0.6).normalize() }
        }
      })
    );
    this.droplet.position.set(0.52, 1.92, 2.30);
    this.droplet.visible = false;
    this.scene.add(this.droplet);
  }

  setFlash(v) {
    this.flash = v;
    this.skyMat.uniforms.uFlash.value = v;
    this.grassMat.uniforms.uFlash.value = v;
    this.groundMat.uniforms.uFlash.value = v;
    this.droplet.material.uniforms.uFlash.value = v;
    this.boltLight.intensity = v * 260;
    this.renderer.toneMappingExposure = 1.28 + v * 0.35;
  }

  update(dt, timeScale) {
    this.clock += dt * timeScale;
    const t = this.clock;

    this.skyMat.uniforms.uTime.value = t;
    this.grassMat.uniforms.uTime.value = t;
    this.groundMat.uniforms.uTime.value = t;
    this.groundMat.uniforms.uCam.value.copy(this.camera.position);
    this.splashMat.uniforms.uTime.value = t;
    this.droplet.material.uniforms.uTime.value += dt;

    this.grassMat.uniforms.uWind.value = 0.12 + 0.09 * Math.sin(t * 0.23) + this.flash * 0.55;
    this.splashMat.uniforms.uOpacity.value = 0.35 + 0.65 * Math.min(1, timeScale);

    this.rain.update(t, timeScale);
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

import * as THREE from 'three';

const MASK_SIZE = 512;

const QUAD_VERT = /* glsl */`
varying vec2 vUv;
void main(){
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const PAINT_FRAG = /* glsl */`
precision highp float;
uniform sampler2D uPrev;
uniform vec2  uP0;
uniform vec2  uP1;
uniform float uR0;
uniform float uR1;
uniform float uAspect;
uniform float uStrength;
uniform float uDecay;
varying vec2 vUv;

void main(){
  float m = texture2D(uPrev, vUv).r * uDecay;
  vec2 a = (vUv - uP0) * vec2(uAspect, 1.0);
  m += (1.0 - smoothstep(uR0 * 0.68, uR0, length(a))) * uStrength;
  vec2 b = (vUv - uP1) * vec2(uAspect, 1.0);
  m += (1.0 - smoothstep(uR1 * 0.68, uR1, length(b))) * uStrength;
  gl_FragColor = vec4(clamp(m, 0.0, 1.0), 0.0, 0.0, 1.0);
}`;

const GLASS_FRAG = /* glsl */`
precision highp float;

uniform sampler2D uPhoto;
uniform sampler2D uMask;
uniform vec2  uRes;
uniform vec3  uAvg;
uniform float uTime;
uniform float uFog;
uniform float uWarm;
uniform float uFade;
uniform float uImgAspect;
uniform float uZoom;
uniform vec2  uParallax;
varying vec2 vUv;

float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x),
             mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++){ v += a * vn(p); p *= 2.03; a *= 0.5; }
  return v;
}

vec2 coverUV(vec2 uv, float screenAspect){
  vec2 k = vec2(1.0);
  if (uImgAspect > screenAspect) k.x = screenAspect / uImgAspect;
  else k.y = uImgAspect / screenAspect;
  return 0.5 + (uv - 0.5) * k / uZoom;
}

vec3 blurPhoto(vec2 p, float r){
  vec3 s = texture2D(uPhoto, p).rgb * 0.28;
  s += texture2D(uPhoto, p + vec2( r, 0.0)).rgb * 0.18;
  s += texture2D(uPhoto, p + vec2(-r, 0.0)).rgb * 0.18;
  s += texture2D(uPhoto, p + vec2(0.0,  r)).rgb * 0.18;
  s += texture2D(uPhoto, p + vec2(0.0, -r)).rgb * 0.18;
  return s;
}

void main(){
  float aspect = uRes.x / uRes.y;
  vec2 uv = vUv;

  vec2 jit = vec2(vn(uv * vec2(aspect, 1.0) * 118.0),
                  vn(uv * vec2(aspect, 1.0) * 118.0 + 41.3)) - 0.5;
  float mask = texture2D(uMask, uv + jit * 0.011).r;
  float open = max(mask, uWarm);

  float shine = 0.0;
  float beads = 0.0;
  vec2 warp = vec2(0.0);

  vec2 gp = uv * vec2(aspect, 1.0);

  for (int i = 0; i < 2; i++){
    float fi = float(i);
    float scale = mix(13.0, 6.0, fi);
    float spd   = mix(0.035, 0.10, fi);
    float radB  = mix(0.055, 0.095, fi);
    vec2 g = gp * scale;
    vec2 cell = floor(g);
    float a1 = h21(cell + fi * 17.3);
    float a2 = h21(cell + 31.7 + fi * 5.1);
    vec2 c = cell + 0.5 + (vec2(a1, a2) - 0.5) * 0.55;
    vec2 d = g - c;
    d.y = mod(d.y + uTime * spd * scale * (0.55 + a1 * 0.9), 1.0) - 0.5;
    d.x += sin(uTime * 0.7 + a2 * 6.28) * 0.05;
    float rad = radB * (0.55 + a2 * 0.9);
    float dl = length(d * vec2(1.0, 1.18));
    float bead = 1.0 - smoothstep(rad * 0.55, rad, dl);
    warp += normalize(d + vec2(1e-4)) * bead * 0.0042;
    shine += bead * smoothstep(rad * 0.80, 0.0, length(d - vec2(-rad * 0.32, -rad * 0.36))) * 0.55;
    shine += bead * 0.05;
    beads += bead;
  }

  vec2 photoUV = coverUV(uv, aspect) + uParallax;
  float blur = 0.0045 + (1.0 - open) * 0.030;
  vec3 photo = blurPhoto(photoUV + warp, blur * 0.9);

  float lum = dot(photo, vec3(0.299, 0.587, 0.114));
  vec3 cold = mix(vec3(lum), photo, 0.70) * vec3(0.78, 0.85, 0.97) * (0.40 + 0.60 * open);
  vec3 warm = photo * vec3(1.02, 0.99, 0.95);
  vec3 scene = mix(cold, warm, clamp(max(uWarm, open * open), 0.0, 1.0));

  float f1 = fbm(uv * vec2(aspect, 1.0) * 2.4 + vec2(uTime * 0.0055, -uTime * 0.0038));
  float f2 = fbm(uv * vec2(aspect, 1.0) * 6.3 - vec2(uTime * 0.011, uTime * 0.006));
  float grain = vn(uv * vec2(aspect, 1.0) * 190.0) * 0.5;

  float fog = uFog * (1.0 - open * 0.97);
  fog *= 0.95 + 0.05 * f1;
  fog = clamp(fog, 0.0, 1.0);

  float bleed = dot(uAvg, vec3(0.333));
  vec3 fogCol = mix(vec3(0.268, 0.306, 0.372), vec3(0.82, 0.87, 0.97), clamp(bleed * 1.2, 0.0, 1.0) * 0.50);
  vec2 lc = (uv - vec2(0.52, 0.44)) * vec2(aspect, 1.0);
  float lamp = smoothstep(0.95, 0.05, length(lc));
  fogCol *= 0.86 + 0.30 * lamp;
  float meso = fbm(uv * vec2(aspect, 1.0) * 9.0 + vec2(uTime * 0.008, -uTime * 0.005));
  float micro = vn(uv * vec2(aspect, 1.0) * 74.0);
  fogCol *= 0.972 + 0.040 * (meso - 0.5) * 2.0;
  fogCol += (micro - 0.5) * 0.038;
  fogCol += beads * 0.030;

  vec3 col = mix(scene, fogCol, fog);

  float edge = smoothstep(0.02, 0.16, mask) * (1.0 - smoothstep(0.16, 0.46, mask)) * (1.0 - uWarm);
  col += edge * vec3(0.055, 0.065, 0.078);

  col += shine * (0.10 + 0.40 * open) * (0.30 + 0.70 * (1.0 - fog)) * vec3(0.86, 0.93, 1.0);

  float band = smoothstep(0.42, 0.0, abs(dot(uv - 0.5, vec2(0.62, 0.78)) + 0.16));
  col += band * 0.030 * vec3(0.80, 0.88, 1.0);

  float vig = smoothstep(1.18, 0.30, length((uv - 0.5) * vec2(aspect, 1.0)));
  col *= 0.80 + 0.20 * vig;

  col *= uFade;

  gl_FragColor = vec4(col, 1.0);
}`;

export class Glass {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x05070a, 1);

    this.camera = new THREE.Camera();
    this.quadGeo = new THREE.PlaneGeometry(2, 2);
    this.quad = new THREE.Mesh(this.quadGeo, null);
    this.scene = new THREE.Scene();
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);

    this.rtOpts = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      stencilBuffer: false
    };
    this.rtA = new THREE.WebGLRenderTarget(MASK_SIZE, MASK_SIZE, this.rtOpts);
    this.rtB = new THREE.WebGLRenderTarget(MASK_SIZE, MASK_SIZE, this.rtOpts);
    this._clearMask();

    this.paintMat = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT,
      fragmentShader: PAINT_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uPrev: { value: null },
        uP0: { value: new THREE.Vector2(0.5, 0.5) },
        uP1: { value: new THREE.Vector2(-4, -4) },
        uR0: { value: 0.1 },
        uR1: { value: 0.0 },
        uAspect: { value: 1 },
        uStrength: { value: 0 },
        uDecay: { value: 1 }
      }
    });

    this.glassMat = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT,
      fragmentShader: GLASS_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uPhoto: { value: this._blank() },
        uMask: { value: this.rtA.texture },
        uRes: { value: new THREE.Vector2(1, 1) },
        uAvg: { value: new THREE.Vector3(0.4, 0.42, 0.48) },
        uTime: { value: 0 },
        uFog: { value: 1 },
        uWarm: { value: 0 },
        uFade: { value: 0 },
        uImgAspect: { value: 1.5 },
        uZoom: { value: 1 },
        uParallax: { value: new THREE.Vector2(0, 0) }
      }
    });

    this.time = 0;
    this.idx = 0;
    this.tau = 17;
    this.brushes = [
      { x: 0.5, y: 0.5, r: 0.1, on: false },
      { x: -4, y: -4, r: 0.01, on: false }
    ];

    this.onResize = () => this.resize();
    window.addEventListener('resize', this.onResize);
    this.resize();
  }

  _blank() {
    const tex = new THREE.DataTexture(new Uint8Array([30, 34, 42, 255]), 1, 1);
    tex.needsUpdate = true;
    return tex;
  }

  _clearMask() {
    const prev = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.rtA);
    this.renderer.clear(true, false, false);
    this.renderer.setRenderTarget(this.rtB);
    this.renderer.clear(true, false, false);
    this.renderer.setRenderTarget(prev);
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.glassMat.uniforms.uRes.value.set(w, h);
    this.paintMat.uniforms.uAspect.value = w / h;
  }

  setPhoto(tex, aspect) {
    this.glassMat.uniforms.uPhoto.value = tex;
    this.glassMat.uniforms.uImgAspect.value = aspect;
  }

  setAvg(r, g, b) {
    this.glassMat.uniforms.uAvg.value.set(r, g, b);
  }

  setBrush(i, x, y, r, on) {
    const b = this.brushes[i];
    if (!b) return;
    b.on = !!on;
    if (!on) {
      b.x = -4;
      b.y = -4;
      b.r = 0.001;
      return;
    }
    b.x = x;
    b.y = y;
    b.r = r;
  }

  clearMask() {
    this._clearMask();
  }

  update(dt) {
    this.time += dt;
    const u = this.paintMat.uniforms;
    const b0 = this.brushes[0];
    const b1 = this.brushes[1];

    u.uPrev.value = this.idx === 0 ? this.rtA.texture : this.rtB.texture;
    u.uP0.value.set(b0.x, b0.y);
    u.uR0.value = b0.r;
    u.uP1.value.set(b1.x, b1.y);
    u.uR1.value = b1.r;
    u.uStrength.value = b0.on || b1.on
      ? (1 - Math.exp(-dt * 24)) * (b0.on && b1.on ? 0.72 : 1)
      : 0;
    u.uDecay.value = Math.exp(-dt / this.tau);

    this.quad.material = this.paintMat;
    const dst = this.idx === 0 ? this.rtB : this.rtA;
    this.renderer.setRenderTarget(dst);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    this.idx = 1 - this.idx;

    this.glassMat.uniforms.uMask.value = dst.texture;
    this.glassMat.uniforms.uTime.value = this.time;

    this.quad.material = this.glassMat;
    this.renderer.render(this.scene, this.camera);
  }
}

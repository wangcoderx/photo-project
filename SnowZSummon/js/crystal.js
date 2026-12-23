import * as THREE from 'three';

const CRYSTAL_VERT = /* glsl */`
varying vec3 vN;
varying vec3 vV;
varying vec3 vW;
void main(){
  vN = normalize(normalMatrix * normal);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vec4 mv = viewMatrix * w;
  vV = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;

const CRYSTAL_FRAG = /* glsl */`
precision highp float;
uniform float uGlow;
uniform float uTime;
uniform vec3 uLightDir;
varying vec3 vN;
varying vec3 vV;
varying vec3 vW;

void main(){
  vec3 n = normalize(vN);
  vec3 v = normalize(vV);
  float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 2.2);

  float film = fres * 1.5 + sin(vW.y * 22.0 + uTime * 0.5) * 0.06;
  vec3 irid = 0.5 + 0.5 * cos(6.28318 * (vec3(1.0, 0.94, 0.82) * film + vec3(0.0, 0.33, 0.66)));

  vec3 base = mix(vec3(0.24, 0.34, 0.50), vec3(0.78, 0.86, 0.98), pow(ndv, 1.5));
  vec3 col = base * 0.62;
  col += vec3(0.58, 0.78, 1.0) * pow(fres, 1.2) * 1.05;
  col += irid * pow(fres, 1.1) * 0.30;

  float spec = pow(max(dot(reflect(-uLightDir, n), v), 0.0), 46.0);
  col += vec3(1.0, 1.0, 1.0) * spec * 1.45;

  col += uGlow * (vec3(0.66, 0.84, 1.0) * (0.55 + fres * 1.5) + irid * 0.25);

  float a = clamp(0.62 + fres * 0.38 + spec * 0.30 + uGlow * 0.22, 0.0, 1.0);
  gl_FragColor = vec4(col, a);
}`;

function armShape() {
  const L = 0.66;
  const w = 0.075;
  const right = [
    [0, 0.015],
    [w * 0.95, 0.10],
    [w * 0.62, 0.30],
    [w * 2.15, 0.405],
    [w * 0.80, 0.475],
    [w * 0.52, 0.60],
    [w * 1.65, 0.688],
    [w * 0.66, 0.745],
    [0, L]
  ];
  const pts = right.slice();
  for (let i = right.length - 2; i >= 1; i--) pts.push([-right[i][0], right[i][1]]);

  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();
  return shape;
}

export class Crystal {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);

    this.mat = new THREE.ShaderMaterial({
      vertexShader: CRYSTAL_VERT,
      fragmentShader: CRYSTAL_FRAG,
      transparent: true,
      depthWrite: true,
      side: THREE.DoubleSide,
      uniforms: {
        uGlow: { value: 0 },
        uTime: { value: 0 },
        uLightDir: { value: new THREE.Vector3(0.3, 1, -0.7).normalize() }
      }
    });

    this.baseScale = 0.05;
    this.grow = 1;
    this.modelReady = false;
    this._buildFallback();
    // Public example uses the built-in procedural crystal.
  }

  async loadModel(url) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const buf = await res.arrayBuffer();
      const dv = new DataView(buf);
      const vc = dv.getUint32(0, true);
      const ic = dv.getUint32(4, true);
      const pos = new Float32Array(buf, 8, vc * 3);
      const nor = new Float32Array(buf, 8 + vc * 12, vc * 3);
      const idx = new Uint32Array(buf, 8 + vc * 24, ic);

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('aDummy', new THREE.BufferAttribute(new Float32Array(vc), 1));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      geo.computeBoundingSphere();

      this.group.clear();
      const mesh = new THREE.Mesh(geo, this.mat);
      this.group.add(mesh);
      this.modelReady = true;
      console.log('[crystal] 模型已载入', vc, '顶点', ic / 3, '三角面');
    } catch (e) {
      console.warn('[crystal] 模型载入失败，使用程序化雪花', e && e.message);
    }
  }

  _buildFallback() {
    const extrude = {
      depth: 0.028,
      bevelEnabled: true,
      bevelThickness: 0.009,
      bevelSize: 0.010,
      bevelSegments: 2,
      curveSegments: 2
    };

    const armGeo = new THREE.ExtrudeGeometry(armShape(), extrude);
    armGeo.translate(0, 0, -0.014);

    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(armGeo, this.mat);
      m.rotation.z = (i / 6) * Math.PI * 2;
      this.group.add(m);
    }

    const coreShape = new THREE.Shape();
    const cr = 0.235;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(a) * cr;
      const y = Math.sin(a) * cr;
      if (i === 0) coreShape.moveTo(x, y);
      else coreShape.lineTo(x, y);
    }
    coreShape.closePath();

    const coreGeo = new THREE.ExtrudeGeometry(coreShape, {
      depth: 0.055,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 2,
      curveSegments: 1
    });
    coreGeo.translate(0, 0, -0.0275);
    this.group.add(new THREE.Mesh(coreGeo, this.mat));

    const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.085, 6), this.mat);
    inner.rotation.x = Math.PI / 2;
    this.group.add(inner);
  }

  place(pos, camera, scale) {
    this.group.position.copy(pos);
    this.baseScale = scale || 0.055;
    this.grow = 0.001;
    this.group.scale.setScalar(0.0001);
    this.group.quaternion.copy(camera.quaternion);
    this.group.rotateX(0.22);
    this.group.rotateZ(Math.random() * Math.PI);
    this.group.visible = true;
  }

  setGrow(v) {
    this.grow = v;
    this.group.scale.setScalar(Math.max(0.0001, this.baseScale * v));
  }

  setGlow(v) {
    this.mat.uniforms.uGlow.value = v;
  }

  update(dt, time, spinRate) {
    if (!this.group.visible) return;
    this.mat.uniforms.uTime.value = time;
    this.group.rotateZ((spinRate || 0) * dt);
  }
}

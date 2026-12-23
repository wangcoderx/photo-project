const MP_NOISE = /gl_context\.cc|inference_feedback_manager|XNNPACK delegate|Graph successfully started|OpenGL error checking|vision_wasm_internal|Created TensorFlow Lite|Feedback manager/;

if (typeof window !== 'undefined' && !window.__mpLogFilter) {
  window.__mpLogFilter = true;
  ['log', 'info', 'warn', 'error'].forEach(kind => {
    const orig = console[kind].bind(console);
    console[kind] = (...args) => {
      if (typeof args[0] === 'string' && MP_NOISE.test(args[0])) return;
      orig(...args);
    };
  });
}

const TIP = 8;
const THUMB = 4;
const WRIST = 0;
const MID_MCP = 9;
const IDX_PIP = 6;

function dist2(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

function segDist(p, a, b) {
  const vx = b.x - a.x, vy = b.y - a.y;
  const wx = p.x - a.x, wy = p.y - a.y;
  const len = vx * vx + vy * vy;
  let t = len > 0 ? (wx * vx + wy * vy) / len : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + vx * t), p.y - (a.y + vy * t));
}

function rdp(pts, eps) {
  if (pts.length < 3) return pts.slice();
  let maxD = 0, idx = 0;
  const a = pts[0], b = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) {
    const d = segDist(pts[i], a, b);
    if (d > maxD) { maxD = d; idx = i; }
  }
  if (maxD > eps) {
    const left = rdp(pts.slice(0, idx + 1), eps);
    const right = rdp(pts.slice(idx), eps);
    return left.slice(0, -1).concat(right);
  }
  return [a, b];
}

export const LIMIT = {
  minSamples: 5,
  minDur: 200,
  maxDur: 6000,
  minPath: 0.30,
  minW: 0.09,
  minH: 0.07,
  maxRatioHW: 3.0,
  minRatioHW: 0.22,
  accept: 0.23,
  acceptSoft: 0.30
};

const RESAMPLE = 48;

function resample(pts, N) {
  const src = pts.map(p => ({ x: p.x, y: p.y }));
  let total = 0;
  for (let i = 1; i < src.length; i++) total += Math.hypot(src[i].x - src[i - 1].x, src[i].y - src[i - 1].y);
  if (total < 1e-6) return new Array(N).fill(null).map(() => ({ ...src[0] }));
  const step = total / (N - 1);
  const out = [{ ...src[0] }];
  let i = 1;
  let acc = 0;
  let cur = { ...src[0] };
  while (i < src.length && out.length < N) {
    const seg = Math.hypot(src[i].x - cur.x, src[i].y - cur.y);
    if (seg < 1e-9) { i++; continue; }
    if (acc + seg >= step) {
      const t = (step - acc) / seg;
      cur = { x: cur.x + (src[i].x - cur.x) * t, y: cur.y + (src[i].y - cur.y) * t };
      out.push({ ...cur });
      acc = 0;
    } else {
      acc += seg;
      cur = { ...src[i] };
      i++;
    }
  }
  while (out.length < N) out.push({ ...src[src.length - 1] });
  return out;
}

function bboxNorm(pts) {
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const w = Math.max(maxX - minX, 1e-6);
  const h = Math.max(maxY - minY, 1e-6);
  return {
    w, h,
    pts: pts.map(p => ({ x: (p.x - minX) / w, y: (p.y - minY) / h }))
  };
}

function makeTemplate(points) {
  return bboxNorm(resample(points.map(p => ({ x: p[0], y: p[1] })), RESAMPLE)).pts;
}

const TEMPLATES = (() => {
  const list = [];
  const shears = [-0.42, -0.15, 0.15, 0.42];
  const variants = [
    ['', ([x, y]) => [x, y]],
    ['镜像', ([x, y]) => [1 - x, y]],
    ['倒画', ([x, y]) => [1 - x, 1 - y]],
    ['倒画镜像', ([x, y]) => [x, 1 - y]]
  ];
  for (const s1 of shears) {
    for (const s3 of shears) {
      const base = [[0, 0], [1, s1], [0, 1], [1, 1 + s3]];
      for (const [tag, fn] of variants) {
        list.push({ name: `Z${tag}(${s1.toFixed(2)},${s3.toFixed(2)})`, pts: makeTemplate(base.map(fn)) });
      }
    }
  }
  const curved = [[0, 0], [0.5, -0.05], [1, 0.02], [0.5, 0.5], [0, 0.98], [0.5, 1.03], [1, 1]];
  for (const [tag, fn] of variants) {
    list.push({ name: `Z${tag}(弧)`, pts: makeTemplate(curved.map(fn)) });
  }
  return list;
})();

function sampleDistance(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += Math.hypot(a[i].x - b[i].x, a[i].y - b[i].y);
  }
  return sum / a.length;
}

function zShapeDetail(pts) {
  const r = { xAlt: false, m1: 0, m2: 0, m3: 0 };
  if (pts.length < 4) return r;
  let iTop = 1, iBot = 1;
  for (let i = 1; i < pts.length - 1; i++) {
    if (pts[i].y < pts[iTop].y) iTop = i;
    if (pts[i].y > pts[iBot].y) iBot = i;
  }
  if (iTop >= iBot) return r;
  const A = pts[iTop], B = pts[iBot];
  const s1 = { x: A.x - pts[0].x, y: A.y - pts[0].y };
  const s2 = { x: B.x - A.x, y: B.y - A.y };
  const s3 = { x: pts[pts.length - 1].x - B.x, y: pts[pts.length - 1].y - B.y };
  r.m1 = Math.hypot(s1.x, s1.y);
  r.m2 = Math.hypot(s2.x, s2.y);
  r.m3 = Math.hypot(s3.x, s3.y);
  r.xAlt = Math.sign(s1.x) === Math.sign(s3.x) && Math.sign(s2.x) !== Math.sign(s1.x);
  return r;
}

export function analyze(stroke) {
  const st = {
    ok: false, reason: '', score: 0, dist: 1, tpl: '',
    samples: stroke.length, dur: 0, path: 0, rdp: 0,
    w: 0, h: 0, m1: 0, m2: 0, m3: 0
  };
  if (stroke.length < LIMIT.minSamples) {
    st.reason = `采样点太少(${stroke.length})`;
    return st;
  }
  st.dur = Math.round(stroke[stroke.length - 1].t - stroke[0].t);
  for (let i = 1; i < stroke.length; i++) {
    st.path += Math.abs(stroke[i].x - stroke[i - 1].x) + Math.abs(stroke[i].y - stroke[i - 1].y);
  }
  if (st.dur < LIMIT.minDur) { st.reason = `画得太快(${st.dur}ms)`; return st; }
  if (st.dur > LIMIT.maxDur) { st.reason = `画得太慢(${st.dur}ms)`; return st; }
  if (st.path < LIMIT.minPath) { st.reason = `轨迹太短(路径${st.path.toFixed(2)})`; return st; }

  const box = bboxNorm(stroke);
  st.w = box.w;
  st.h = box.h;
  if (box.w < LIMIT.minW) { st.reason = `太窄(宽${box.w.toFixed(3)})`; return st; }
  if (box.h < LIMIT.minH) { st.reason = `太扁(高${box.h.toFixed(3)})`; return st; }
  const hw = box.h / box.w;
  if (hw > LIMIT.maxRatioHW || hw < LIMIT.minRatioHW) {
    st.reason = `高宽比不对(${hw.toFixed(2)})`;
    return st;
  }

  const seq = bboxNorm(resample(stroke, RESAMPLE)).pts;
  let best = 9;
  let bestName = '';
  for (const t of TEMPLATES) {
    const d = sampleDistance(seq, t.pts);
    if (d < best) { best = d; bestName = t.name; }
  }
  st.dist = best;
  st.tpl = bestName;

  const r = zShapeDetail(rdp(stroke, Math.max(0.008, Math.min(0.02, Math.min(box.w, box.h) * 0.08))));
  st.m1 = r.m1; st.m2 = r.m2; st.m3 = r.m3;

  if (best <= LIMIT.accept) {
    st.ok = true;
    st.reason = `贴合模板 ${bestName}`;
    st.score = Math.round(100 * (1 - best / 0.34));
    return st;
  }
  if (best <= LIMIT.acceptSoft && r.xAlt) {
    st.ok = true;
    st.reason = `近似模板 ${bestName}（方向交替成立）`;
    st.score = Math.round(100 * (1 - best / 0.34) * 0.85);
    return st;
  }
  st.reason = `不像 Z(距离${best.toFixed(3)}>${LIMIT.accept}，最像${bestName})`;
  st.score = 0;
  return st;
}

export function isZ(stroke) {
  return analyze(stroke).ok;
}

export function reportZ(st) {
  const tag = st.ok ? '%c[Z] ✓ 识别成功' : '%c[Z] ✗ 未识别';
  const style = st.ok ? 'color:#7fe3b0;font-weight:bold' : 'color:#ff9a8b;font-weight:bold';
  const info = `准确度 ${st.score} | ${st.reason} | 距离${st.dist.toFixed(3)} 时长${st.dur}ms 宽${st.w.toFixed(2)} 高${st.h.toFixed(2)} 采样${st.samples}`;
  console.log(tag + ' ' + info, style);
  if (!window.__zlog) window.__zlog = [];
  window.__zlog.push({ t: new Date().toLocaleTimeString(), ...st });
  if (window.__zlog.length > 12) window.__zlog.shift();
}

export class HandTracker {
  constructor({ video, canvas, label, onZ, onPinch }) {
    this.video = video;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.label = label;
    this.onZ = onZ || (() => {});
    this.onPinch = onPinch || (() => {});
    this.ready = false;
    this.running = false;
    this.stroke = [];
    this.lastMove = 0;
    this.trail = [];
    this.hand = false;
    this.lastZ = 0;
    this.lastPinch = 0;
    this.pinchState = false;
    this.fps = 0;
    this.debug = new URLSearchParams(location.search).has('debug');
  }

  async init() {
    const mod = await import(new URL('../../vendor/mediapipe/vision_bundle.mjs', import.meta.url).href);
    const { FilesetResolver, HandLandmarker } = mod;
    const wasmRoot = new URL('../../vendor/mediapipe/wasm', import.meta.url).href;
    const modelPath = new URL('../../vendor/mediapipe/hand_landmarker.task', import.meta.url).href;
    const fileset = await FilesetResolver.forVisionTasks(wasmRoot);
    const opts = {
      baseOptions: { modelAssetPath: modelPath, delegate: 'GPU' },
      runningMode: 'VIDEO',
      numHands: 1,
      minHandDetectionConfidence: 0.45,
      minHandPresenceConfidence: 0.4,
      minTrackingConfidence: 0.4
    };
    try {
      this.lm = await HandLandmarker.createFromOptions(fileset, opts);
    } catch (e) {
      opts.baseOptions.delegate = 'CPU';
      this.lm = await HandLandmarker.createFromOptions(fileset, opts);
    }
    this.ready = true;
  }

  async start() {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
      audio: false
    });
    this.video.srcObject = stream;
    await this.video.play();
    this.running = true;
    this._loop();
  }

  stop() {
    this.running = false;
    if (this.video.srcObject) {
      this.video.srcObject.getTracks().forEach(t => t.stop());
      this.video.srcObject = null;
    }
  }

  _loop() {
    if (!this.running) return;
    requestAnimationFrame(() => this._loop());
    const now = performance.now();
    if (!this.lm || this.video.readyState < 2) return;
    if (now - (this._last || 0) < 34) return;
    this._last = now;

    let res;
    try {
      res = this.lm.detectForVideo(this.video, now);
    } catch (e) {
      return;
    }
    const lm = res && res.landmarks && res.landmarks[0];
    this._process(lm, now);
    this._draw();
  }

  _process(lm, now) {
    if (!lm) {
      this.hand = false;
      this.pinchFrames = 0;
      if (this.stroke.length && now - this.lastSeen > 300) this._finishStroke(now);
      if (now - (this.lastSeen || 0) > 700) { this.handSince = 0; this.anchor = null; }
      this._setLabel('手 · 未出现');
      return;
    }

    this.lastSeen = now;
    this.hand = true;
    const tip = { x: 1 - lm[TIP].x, y: lm[TIP].y, t: now };
    const thumb = { x: 1 - lm[THUMB].x, y: lm[THUMB].y };
    const wrist = { x: 1 - lm[WRIST].x, y: lm[WRIST].y };
    const midMcp = { x: 1 - lm[MID_MCP].x, y: lm[MID_MCP].y };
    const pip = { x: 1 - lm[IDX_PIP].x, y: lm[IDX_PIP].y };

    const handScale = Math.max(0.03, dist2(wrist, midMcp));
    const idxMcp = { x: 1 - lm[5].x, y: lm[5].y };
    const extended =
      dist2(tip, idxMcp) > dist2(pip, idxMcp) * 1.5 ||
      dist2(tip, wrist) > dist2(pip, wrist) * 1.3;

    if (!this.handSince) this.handSince = now;
    const settled = now - this.handSince > 150;

    const pinchD = dist2(tip, thumb) / handScale;
    const pinching = pinchD < 0.42 && handScale > 0.055;
    this.pinchFrames = pinching ? (this.pinchFrames || 0) + 1 : 0;
    if (this.pinchFrames === 4 && now - this.lastPinch > 3600) {
      this.lastPinch = now;
      this.onPinch();
      this._flashLabel('手 · 抓取');
    }

    if (settled) {
      if (!this.stroke.length) {
        if (!this.anchor) {
          this.anchor = tip;
          this.lastMove = now;
        } else {
          const gap = dist2(tip, this.anchor);
          if (gap > 0.06) {
            this.stroke.push(tip);
            this.anchor = null;
            this.lastMove = now;
          } else if (gap > 0.022) {
            this.stroke.push(this.anchor, tip);
            this.anchor = null;
            this.lastMove = now;
          } else if (gap > 0.004) {
            this.anchor = tip;
          }
        }
      } else {
        const prev = this.stroke[this.stroke.length - 1];
        if (dist2(tip, prev) > 0.0035) {
          this.stroke.push(tip);
          this.lastMove = now;
        }
      }
      this.trail.push({ x: tip.x, y: tip.y, t: now });
      if (this.trail.length > 70) this.trail.shift();
      if (this.stroke.length && now - this.lastMove > 260) this._finishStroke(now);
      if (this.stroke.length > 240) this._finishStroke(now);
      this._setLabel(this.stroke.length > 1 ? `手 · 轨迹 ${this._strokeW().toFixed(2)}` : '手 · 就位');
    } else {
      this._setLabel('手 · 就位');
    }
  }

  _strokeW() {
    let minX = 9, maxX = -9;
    for (const p of this.stroke) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
    }
    return Math.max(0, maxX - minX);
  }

  _finishStroke(now) {
    const stroke = this.stroke;
    this.stroke = [];
    this.anchor = null;
    this.trail = [];
    if (stroke.length < 4) return;
    const st = analyze(stroke);
    if (st.ok || st.path >= 0.18) reportZ(st);
    if (st.ok) {
      if (now - this.lastZ > 2600) {
        this.lastZ = now;
        this._flashLabel('手 · 识别到 Z');
        this.onZ();
      }
    } else if (st.path >= 0.22) {
      this._flashLabel('手 · ' + st.reason.split('(')[0].slice(0, 7));
    }
  }

  _setLabel(text) {
    if (this.flashUntil && performance.now() < this.flashUntil) return;
    if (this._labelText === text) return;
    this._labelText = text;
    if (this.label) this.label.textContent = text;
  }

  _flashLabel(text) {
    this._labelText = text;
    if (this.label) this.label.textContent = text;
    this.flashUntil = performance.now() + 1200;
    this.flashText = text;
  }

  _draw() {
    const c = this.canvas;
    const ctx = this.ctx;
    const W = c.width, H = c.height;
    ctx.clearRect(0, 0, W, H);

    const now = performance.now();

    if (this.trail.length > 1) {
      for (let i = 1; i < this.trail.length; i++) {
        const p0 = this.trail[i - 1], p1 = this.trail[i];
        const a = (i / this.trail.length) * 0.85;
        ctx.strokeStyle = `rgba(206,230,248,${a})`;
        ctx.lineWidth = 2.4 * (0.4 + i / this.trail.length);
        ctx.beginPath();
        ctx.moveTo(p0.x * W, p0.y * H);
        ctx.lineTo(p1.x * W, p1.y * H);
        ctx.stroke();
      }
      const last = this.trail[this.trail.length - 1];
      ctx.strokeStyle = 'rgba(255,255,255,.9)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(last.x * W, last.y * H, 5, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (this.flashUntil && now < this.flashUntil) {
      const p = 1 - (this.flashUntil - now) / 1200;
      ctx.strokeStyle = `rgba(214,236,255,${(1 - p) * 0.9})`;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(4 + p * 4, 4 + p * 4, W - 8 - p * 8, H - 8 - p * 8);
    } else if (this.flashUntil) {
      this.flashUntil = 0;
      this._setLabel(this.hand ? '手 · 待命' : '手 · 未出现');
    }

    if (!this.hand) {
      ctx.fillStyle = 'rgba(232,238,243,.22)';
      ctx.font = '10px ui-monospace, monospace';
      ctx.fillText('NO HAND', 12, H - 12);
    }
  }
}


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

/* 判定口径：只要是一笔闭合、绕了将近一圈的图形就算圆。
 * 半径波动、宽高比、转角范围都放宽，椭圆 / 手抖 / 略方的闭合圈都能过；
 * 真正的门槛落在「闭合 + 方向一致」上，Z、直线、波浪、8 字仍会被拒。 */
export const LIMIT = {
  minSamples: 7,
  minDur: 220,
  maxDur: 6500,
  minPath: 0.55,
  minSize: 0.095,
  maxAspect: 2.4,
  minAspect: 0.42,
  maxRadiusCv: 0.36,
  minTurn: 4.2,
  maxTurn: 10.6,
  maxClosure: 0.78,
  minDirConsist: 0.70
};

const DEG = 180 / Math.PI;
const RAD = Math.PI / 180;

export function analyze(stroke) {
  const st = {
    ok: false, reason: '', score: 0,
    samples: stroke.length, dur: 0, path: 0,
    w: 0, h: 0, rCv: 0, turn: 0, close: 0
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

  let minX = 9, maxX = -9, minY = 9, maxY = -9;
  let cx = 0, cy = 0;
  for (const p of stroke) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    cx += p.x; cy += p.y;
  }
  const n = stroke.length;
  cx /= n; cy /= n;
  const w = maxX - minX;
  const h = maxY - minY;
  st.w = w; st.h = h;

  if (w < LIMIT.minSize || h < LIMIT.minSize) {
    st.reason = `太小(宽${w.toFixed(2)} 高${h.toFixed(2)})`;
    return st;
  }
  const aspect = w / h;
  if (aspect > LIMIT.maxAspect || aspect < LIMIT.minAspect) {
    st.reason = `不是圆的形状(宽高比${aspect.toFixed(2)})`;
    return st;
  }

  let R = 0;
  const rs = [];
  for (const p of stroke) {
    const r = Math.hypot(p.x - cx, p.y - cy);
    rs.push(r);
    R += r;
  }
  R /= n;
  if (R < 0.03) { st.reason = '轨迹太挤'; return st; }

  let dev = 0;
  for (const r of rs) dev += (r - R) * (r - R);
  const cv = Math.sqrt(dev / n) / R;
  st.rCv = cv;
  if (cv > LIMIT.maxRadiusCv) {
    st.reason = `不像圆(半径波动${cv.toFixed(2)}>${LIMIT.maxRadiusCv})`;
    return st;
  }

  let turn = 0, pos = 0, neg = 0;
  let prev = Math.atan2(stroke[0].y - cy, stroke[0].x - cx);
  for (let i = 1; i < n; i++) {
    const a = Math.atan2(stroke[i].y - cy, stroke[i].x - cx);
    let d = a - prev;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    if (Math.abs(d) > 1e-4) {
      turn += d;
      if (d > 0) pos++; else neg++;
    }
    prev = a;
  }
  st.turn = Math.abs(turn) * DEG;
  if (st.turn < LIMIT.minTurn * DEG) {
    st.reason = `没绕满一圈(转了${Math.round(st.turn)}°)`;
    return st;
  }
  if (st.turn > LIMIT.maxTurn * DEG) {
    st.reason = `绕多了(转了${Math.round(st.turn)}°)`;
    return st;
  }
  const dirConsist = Math.max(pos, neg) / Math.max(1, pos + neg);
  if (dirConsist < LIMIT.minDirConsist) {
    st.reason = `方向来回变(${dirConsist.toFixed(2)})`;
    return st;
  }

  /* 闭合度取「终点到前 60% 轨迹」的最近距离：只认真正绕回来合上的圈，
   * 不会把终点和最后几个采样点自己的邻近当成闭合；起笔带个小尾巴也不影响 */
  let close = Infinity;
  const upto = Math.max(1, Math.floor(n * 0.6));
  for (let i = 0; i < upto; i++) {
    const d = Math.hypot(stroke[n - 1].x - stroke[i].x, stroke[n - 1].y - stroke[i].y);
    if (d < close) close = d;
  }
  close = (isFinite(close) ? close : 0) / R;
  st.close = close;
  if (close > LIMIT.maxClosure) {
    st.reason = `没闭合(端点差${close.toFixed(2)}个半径)`;
    return st;
  }

  st.ok = true;
  st.reason = '闭合的圈';
  const sCv = 1 - Math.min(1, cv / LIMIT.maxRadiusCv);
  const sClose = 1 - Math.min(1, close / LIMIT.maxClosure);
  const sTurn = 1 - Math.min(1, Math.abs(Math.abs(turn) - Math.PI * 2) / Math.PI);
  const sSize = Math.min(1, Math.min(w, h) / 0.28);
  st.score = Math.round(100 * (0.32 * sCv + 0.24 * sClose + 0.26 * sTurn + 0.18 * sSize));
  return st;
}

export function isZ(stroke) {
  return analyze(stroke).ok;
}

export function reportShape(st) {
  const tag = st.ok ? '%c[○] ✓ 认出来了' : '%c[○] ✗ 未识别';
  const style = st.ok ? 'color:#7fe3b0;font-weight:bold' : 'color:#ff9a8b;font-weight:bold';
  const info = `准确度 ${st.score} | ${st.reason} | 时长${st.dur}ms 宽${st.w.toFixed(2)} 高${st.h.toFixed(2)} 半径波动${st.rCv.toFixed(2)} 转角${Math.round(st.turn)}° 闭合${st.close.toFixed(2)} 采样${st.samples}`;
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
    if (st.ok || st.path >= 0.25) reportShape(st);
    if (st.ok) {
      if (now - this.lastZ > 2600) {
        this.lastZ = now;
        this._flashLabel('手 · 识别到圆');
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


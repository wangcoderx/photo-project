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

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export class PalmTracker {
  constructor({ video, canvas, label, onPalms }) {
    this.video = video;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.label = label;
    this.onPalms = onPalms;
    this.running = false;
    this.ready = false;
    this.palms = [];
    this._labelText = '';
    this.mirror = !new URLSearchParams(location.search).has('nomirror');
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
      numHands: 2,
      minHandDetectionConfidence: 0.4,
      minHandPresenceConfidence: 0.35,
      minTrackingConfidence: 0.35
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
    if (now - (this._last || 0) < 33) return;
    this._last = now;

    let res;
    try {
      res = this.lm.detectForVideo(this.video, now);
    } catch (e) {
      return;
    }
    this._process((res && res.landmarks) || [], now);
    this._draw();
  }

  _process(list, now) {
    const palms = [];
    for (const lm of list) {
      if (!lm || lm.length < 21) continue;
      const wrist = lm[0];
      const mcp = lm[9];
      const scale = Math.max(0.02, dist(wrist, mcp));
      const x = this.mirror ? 1 - mcp.x : mcp.x;
      const y = 1 - mcp.y;
      const r = Math.min(0.17, Math.max(0.048, scale * 1.18));
      const spread = (dist(lm[8], lm[4]) + dist(lm[12], lm[0])) * 0.5;
      palms.push({ x, y, r, scale, spread, raw: lm });
    }
    palms.sort((a, b) => b.scale - a.scale);
    this.palms = palms.slice(0, 2);
    if (this.onPalms) this.onPalms(this.palms, now);
    this._setLabel(this.palms.length ? `手 · ${this.palms.length} 只` : '手 · 未出现');
  }

  _setLabel(text) {
    if (this._labelText === text) return;
    this._labelText = text;
    if (this.label) this.label.textContent = text;
  }

  _draw() {
    const c = this.canvas;
    const w = c.width;
    const h = c.height;
    this.ctx.clearRect(0, 0, w, h);
    for (const p of this.palms) {
      const x = p.x * w;
      const y = (1 - p.y) * h;
      this.ctx.beginPath();
      this.ctx.arc(x, y, Math.max(6, p.r * h * 0.9), 0, Math.PI * 2);
      this.ctx.strokeStyle = 'rgba(255,255,255,.55)';
      this.ctx.lineWidth = 1;
      this.ctx.stroke();
      this.ctx.beginPath();
      this.ctx.arc(x, y, 1.6, 0, Math.PI * 2);
      this.ctx.fillStyle = 'rgba(255,255,255,.8)';
      this.ctx.fill();
    }
  }
}

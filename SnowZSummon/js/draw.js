import { analyze, reportShape } from './hands.js';

export class MouseZ {
  constructor({ canvas, canStart, onZ }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.canStart = canStart;
    this.onZ = onZ;
    this.stroke = [];
    this.trail = [];
    this.drawing = false;
    this.fade = 0;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.resize();
    window.addEventListener('resize', () => this.resize());

    window.addEventListener('pointerdown', e => this._down(e));
    window.addEventListener('pointermove', e => this._move(e));
    window.addEventListener('pointerup', e => this._up(e));
    window.addEventListener('pointercancel', () => this._cancel());

    this._loop();
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(window.innerWidth * this.dpr);
    this.canvas.height = Math.round(window.innerHeight * this.dpr);
    this.canvas.style.width = window.innerWidth + 'px';
    this.canvas.style.height = window.innerHeight + 'px';
  }

  _down(e) {
    if (e.button !== 0) return;
    if (!this.canStart()) return;
    this.drawing = true;
    this.trail = [];
    this.stroke = [{ x: e.clientX / window.innerWidth, y: e.clientY / window.innerHeight, t: performance.now() }];
    this.trail.push(this.stroke[0]);
    this.fade = 1;
  }

  _move(e) {
    if (!this.drawing) return;
    const p = { x: e.clientX / window.innerWidth, y: e.clientY / window.innerHeight, t: performance.now() };
    const prev = this.trail[this.trail.length - 1];
    if (prev && Math.hypot(p.x - prev.x, p.y - prev.y) < 0.002) return;
    this.stroke.push(p);
    this.trail.push(p);
  }

  _up(e) {
    if (!this.drawing) return;
    this.drawing = false;
    const stroke = this.stroke;
    this.stroke = [];
    if (stroke.length > 4) {
      const st = analyze(stroke);
      reportShape(st);
      if (st.ok) {
        this.onZ();
        this.fade = 1;
      }
    }
  }

  _cancel() {
    this.drawing = false;
    this.stroke = [];
  }

  _loop() {
    requestAnimationFrame(() => this._loop());
    if (!this.trail.length) {
      if (this.fade > 0) {
        this.fade = Math.max(0, this.fade - 0.06);
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      }
      return;
    }
    this._draw();
    if (!this.drawing) {
      this.fade = Math.max(0, this.fade - 0.035);
      if (this.fade <= 0) this.trail = [];
    }
  }

  _draw() {
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    ctx.clearRect(0, 0, W, H);
    if (this.trail.length < 2) {
      if (this.trail.length === 1) {
        const p = this.trail[0];
        ctx.beginPath();
        ctx.arc(p.x * W, p.y * H, 3 * this.dpr, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(214,236,255,${0.8 * this.fade})`;
        ctx.fill();
      }
      return;
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 1; i < this.trail.length; i++) {
      const a = this.trail[i - 1];
      const b = this.trail[i];
      const r = i / this.trail.length;
      ctx.strokeStyle = `rgba(206,230,248,${(0.25 + r * 0.7) * this.fade})`;
      ctx.lineWidth = (1.2 + r * 1.6) * this.dpr;
      ctx.beginPath();
      ctx.moveTo(a.x * W, a.y * H);
      ctx.lineTo(b.x * W, b.y * H);
      ctx.stroke();
    }
    const last = this.trail[this.trail.length - 1];
    ctx.beginPath();
    ctx.arc(last.x * W, last.y * H, 3.4 * this.dpr, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,255,255,${0.85 * this.fade})`;
    ctx.fill();
  }
}

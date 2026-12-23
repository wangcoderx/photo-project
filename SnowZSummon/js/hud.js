export class Hud {
  constructor() {
    this.hud = document.getElementById('hud');
    this.gestureEl = document.getElementById('hud-gesture');
    this.windEl = document.getElementById('hud-wind');
    this.soundEl = document.getElementById('hud-sound');
    this.captionEl = document.getElementById('caption');
    this.barEl = document.getElementById('timer-bar');
    this.barFill = this.barEl.querySelector('i');
    this.flashEl = document.getElementById('flash');
    this._g = '';
    this._c = null;
    this._w = -1;
  }

  show() { this.hud.classList.add('on'); }

  gesture(text) {
    if (this._g === text) return;
    this._g = text;
    this.gestureEl.textContent = text;
  }

  setWind(v) {
    const s = v.toFixed(1);
    if (this._w === s) return;
    this._w = s;
    this.windEl.textContent = s + ' m/s';
  }

  setSound(on) {
    if (!this.soundEl) return;
    if (this._s !== on) {
      this._s = on;
      this.soundEl.textContent = on ? '开' : '静音';
    }
  }

  caption(text) {
    if (this._c === text) return;
    this._c = text;
    if (text) {
      this.captionEl.textContent = text;
      this.captionEl.classList.add('on');
    } else {
      this.captionEl.classList.remove('on');
    }
  }

  countdown(sec) {
    this.barEl.hidden = false;
    this.barFill.style.transform = 'scaleX(1)';
    this._total = sec;
  }

  tick(remaining) {
    if (this.barEl.hidden) return;
    const r = Math.max(0, Math.min(1, remaining / this._total));
    this.barFill.style.transform = `scaleX(${r.toFixed(4)})`;
  }

  stopCountdown() {
    this.barEl.hidden = true;
  }

  flash(v) {
    this.flashEl.style.opacity = v.toFixed(3);
  }
}

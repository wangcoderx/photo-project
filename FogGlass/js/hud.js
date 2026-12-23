export class Hud {
  constructor() {
    this.root = document.getElementById('hud');
    this.gestureEl = document.getElementById('hud-gesture');
    this.openEl = document.getElementById('hud-open');
    this.soundEl = document.getElementById('hud-sound');
    this.captionEl = document.getElementById('caption');
    this.barEl = document.getElementById('timer-bar');
    this.barFill = this.barEl ? this.barEl.querySelector('i') : null;
    this._g = '';
    this._o = -1;
    this._s = null;
    this._cap = null;
  }

  show() {
    if (this.root) this.root.classList.add('on');
  }

  gesture(text) {
    if (this._g === text) return;
    this._g = text;
    if (this.gestureEl) this.gestureEl.textContent = text;
  }

  setOpen(p) {
    const v = Math.round(p * 100);
    if (this._o === v) return;
    this._o = v;
    if (this.openEl) this.openEl.textContent = v + '%';
  }

  setSound(on) {
    if (this._s === on) return;
    this._s = on;
    if (this.soundEl) this.soundEl.textContent = on ? '开' : '静音';
  }

  caption(text) {
    if (this._cap === text) return;
    this._cap = text;
    if (!this.captionEl) return;
    if (text) {
      this.captionEl.textContent = text;
      this.captionEl.classList.add('on');
    } else {
      this.captionEl.classList.remove('on');
    }
  }

  countdown(sec) {
    this.total = sec;
    if (this.barEl) this.barEl.hidden = false;
    this.tick(sec);
  }

  tick(left) {
    if (!this.barFill) return;
    const p = Math.max(0, Math.min(1, left / (this.total || 60)));
    this.barFill.style.transform = `scaleX(${p})`;
  }

  stopCountdown() {
    if (this.barEl) this.barEl.hidden = true;
  }
}

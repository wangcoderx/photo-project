export class Sound {
  constructor() {
    this.on = true;
    this.ready = false;
    this.duckLevel = 0.26;
    this.cur = 0;
    this.ctx = null;
    this.cutoff = 420;

    this.wind = new Audio('./audio/wind.mp3');
    this.wind.loop = true;
    this.wind.volume = 0;
    this.wind.preload = 'auto';

    this.crack = new Audio('./audio/thunder-crack.mp3');
    this.crack.preload = 'auto';
    this.rumble = new Audio('./audio/thunder-rumble.mp3');
    this.rumble.preload = 'auto';
  }

  _chain(el, freq) {
    const src = this.ctx.createMediaElementSource(el);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = freq;
    lp.Q.value = 0.6;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highshelf';
    hp.frequency.value = 900;
    hp.gain.value = -18;
    src.connect(lp);
    lp.connect(hp);
    hp.connect(this.ctx.destination);
    return el;
  }

  start() {
    this.ready = true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC && !this.ctx) {
        this.ctx = new AC();
        this._chain(this.wind, 2200);
        this._chain(this.crack, 380);
        this._chain(this.rumble, 210);
      }
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    } catch (e) {}
    const p = this.wind.play();
    if (p && p.catch) p.catch(() => {});
  }

  thunder() {
    if (!this.ready || !this.on) return;
    try {
      this.crack.currentTime = 0;
      this.crack.volume = 0.7;
      this.crack.play().catch(() => {});
    } catch (e) {}
    clearTimeout(this._rumbleTimer);
    this._rumbleTimer = setTimeout(() => {
      if (!this.ready || !this.on) return;
      try {
        this.rumble.currentTime = 0;
        this.rumble.volume = 0.55;
        this.rumble.play().catch(() => {});
      } catch (e) {}
    }, 520);
  }

  stopThunder() {
    clearTimeout(this._rumbleTimer);
    try {
      this.crack.pause();
      this.rumble.pause();
    } catch (e) {}
  }

  duck(level) {
    this.duckLevel = level;
  }

  update(dt) {
    const target = this.on ? this.duckLevel : 0;
    this.cur += (target - this.cur) * Math.min(1, dt * 1.6);
    this.wind.volume = Math.max(0, Math.min(1, this.cur));
  }

  toggle() {
    this.on = !this.on;
    if (!this.on) this.stopThunder();
    else if (this.ready) this.wind.play().catch(() => {});
    return this.on;
  }
}

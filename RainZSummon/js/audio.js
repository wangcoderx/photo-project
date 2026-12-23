export class Sound {
  constructor() {
    this.on = true;
    this.ready = false;
    this.duckLevel = 0.3;
    this.cur = 0;

    this.rain = new Audio('./audio/rain.mp3');
    this.rain.loop = true;
    this.rain.volume = 0;
    this.rain.preload = 'auto';

    this.crack = new Audio('./audio/thunder-crack.mp3');
    this.crack.preload = 'auto';
    this.crack.volume = 0;

    this.rumble = new Audio('./audio/thunder-rumble.mp3');
    this.rumble.preload = 'auto';
    this.rumble.volume = 0;
  }

  start() {
    this.ready = true;
    const p = this.rain.play();
    if (p && p.catch) p.catch(() => {});
  }

  thunder() {
    if (!this.ready || !this.on) return;
    try {
      this.crack.currentTime = 0;
      this.crack.volume = 0.85;
      this.crack.play().catch(() => {});
    } catch (e) {}
    clearTimeout(this._rumbleTimer);
    this._rumbleTimer = setTimeout(() => {
      if (!this.ready || !this.on) return;
      try {
        this.rumble.currentTime = 0;
        this.rumble.volume = 0.5;
        this.rumble.play().catch(() => {});
      } catch (e) {}
    }, 380);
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
    this.cur += (target - this.cur) * Math.min(1, dt * 2.2);
    this.rain.volume = Math.max(0, Math.min(1, this.cur));
  }

  toggle() {
    this.on = !this.on;
    if (!this.on) this.stopThunder();
    else if (this.ready) this.rain.play().catch(() => {});
    return this.on;
  }
}

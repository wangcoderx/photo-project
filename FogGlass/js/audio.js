export class Sound {
  constructor() {
    this.on = true;
    this.ready = false;
    this.cur = 0;
    this.target = 0.26;
    this.wipeNow = 0;
    this.wipeWant = 0;

    this.rain = new Audio('./audio/rain.mp3');
    this.rain.loop = true;
    this.rain.volume = 0;
    this.rain.preload = 'auto';
  }

  start() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!this.ac) {
      this.ac = new AC();
      const len = this.ac.sampleRate * 2;
      const buf = this.ac.createBuffer(1, len, this.ac.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noise = buf;

      const src = this.ac.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const bp = this.ac.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1450;
      bp.Q.value = 0.7;

      const hp = this.ac.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 620;

      this.wipeGain = this.ac.createGain();
      this.wipeGain.gain.value = 0.0001;

      src.connect(bp).connect(hp).connect(this.wipeGain).connect(this.ac.destination);
      src.start();
    }
    if (this.ac.state === 'suspended') this.ac.resume();

    const p = this.rain.play();
    if (p && p.catch) p.catch(() => {});
    this.ready = true;
  }

  wipe(v) {
    this.wipeWant = Math.max(0, Math.min(1, v));
  }

  duck(v) {
    this.target = v;
  }

  toggle() {
    this.on = !this.on;
    if (!this.on) this.rain.pause();
    else if (this.ready) this.rain.play().catch(() => {});
    return this.on;
  }

  inhale() {
    if (!this.ac || !this.on) return;
    const g = this.wipeGain.gain;
    const t = this.ac.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(0.20, t, 0.06);
    g.setTargetAtTime(0.0001, t + 0.55, 0.45);
  }

  update(dt) {
    if (!this.ready) return;
    const k = 1 - Math.exp(-dt * 3);
    this.cur += ((this.on ? this.target : 0) - this.cur) * k;
    this.rain.volume = Math.max(0, Math.min(1, this.cur));

    this.wipeNow += (this.wipeWant - this.wipeNow) * (1 - Math.exp(-dt * 12));
    if (this.wipeGain) {
      const v = this.on ? this.wipeNow * 0.14 + 0.0001 : 0.0001;
      this.wipeGain.gain.setTargetAtTime(v, this.ac.currentTime, 0.05);
    }
  }
}

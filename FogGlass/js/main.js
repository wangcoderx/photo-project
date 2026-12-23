import * as THREE from 'three';
import { Glass } from './fog.js';
import { PalmTracker } from './hands.js';
import { Sound } from './audio.js';
import { Hud } from './hud.js';
import { activeImages } from '../../js/gallery.js';

const IMG_FALLBACK = [
  '01-仰头看天.jpg', '02-暖光里托腮.jpg', '03-黄叶遮脸.jpg', '05-操场上比耶.jpg',
  '06-秋天的叶.jpg', '08-窗边托腮.jpg', '09-四双手捂脸拍摄.jpg', '10-草地上的白裙.jpg',
  '11-草地上坐着.jpg', '12-银杏树下.jpg'
].map(n => new URL('../../img/' + encodeURIComponent(n), import.meta.url).href);

const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = t => 1 - Math.pow(1 - t, 3);

const canvas = document.getElementById('stage-canvas');
const glass = new Glass(canvas);
const hud = new Hud();
const sound = new Sound();

let state = 'boot';
let st = 0;
let clock = 0;
let countdownLeft = 0;
let autoMode = new URLSearchParams(location.search).has('auto');

let galleryUrls = [];
let lastName = '';
let busy = false;

const GRID = 56;
const grid = new Float32Array(GRID * GRID);
let openRatio = 0;

const pointer = { x: 0.5, y: 0.5, down: false, inside: false };
const soft = [
  { x: 0.5, y: 0.5, r: 0.1, on: false },
  { x: 0.5, y: 0.5, r: 0.1, on: false }
];
let palmDriven = false;

const par = { x: 0, y: 0 };
let zoom = 1;

function imageList() {
  return (galleryUrls.length ? galleryUrls : IMG_FALLBACK);
}

async function loadManifest() {
  try {
    galleryUrls = (await activeImages()).map(it => it.url);
  } catch (e) {
    galleryUrls = [];
  }
}

function average(img) {
  const n = 8;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, n, n);
  let r = 0, gg = 0, b = 0;
  try {
    const d = g.getImageData(0, 0, n, n).data;
    for (let i = 0; i < d.length; i += 4) {
      r += d[i];
      gg += d[i + 1];
      b += d[i + 2];
    }
    const k = 255 * (d.length / 4);
    return [r / k, gg / k, b / k];
  } catch (e) {
    return [0.42, 0.44, 0.5];
  }
}

async function loadNext() {
  if (busy) return;
  busy = true;
  const list = imageList();
  if (!list.length) { busy = false; return; }
  let url = list[Math.floor(Math.random() * list.length)];
  for (let i = 0; i < 4 && url === lastName && list.length > 1; i++) {
    url = list[Math.floor(Math.random() * list.length)];
  }
  lastName = url;
  try {
    const img = await new Promise((res, rej) => {
      const el = new Image();
      el.onload = () => res(el);
      el.onerror = rej;
      el.src = url;
    });
    const tex = new THREE.Texture(img);
    tex.needsUpdate = true;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    glass.setPhoto(tex, img.naturalWidth / img.naturalHeight);
    const [r, g, b] = average(img);
    glass.setAvg(r, g, b);
  } catch (e) {
    glass.setAvg(0.42, 0.44, 0.5);
  }
  busy = false;
}

function resetWipe() {
  grid.fill(0);
  openRatio = 0;
  glass.clearMask();
  zoom = 1;
}

function startExperience(withCam) {
  sound.start();
  document.getElementById('boot').classList.add('gone');
  hud.show();
  state = 'wipe';
  st = 0;
  resetWipe();
  hud.gesture(withCam ? '手 · 擦一擦玻璃' : '按住鼠标 · 擦');
  hud.caption(withCam ? '把手贴在玻璃上擦过去' : '按住鼠标左键，在玻璃上擦');
  loadManifest().then(loadNext);
}

function reveal() {
  state = 'reveal';
  st = 0;
  countdownLeft = 60;
  hud.gesture('雾散了');
  hud.caption('任意键 · 让它重新起雾');
  hud.countdown(60);
  sound.inhale();
}

function frost() {
  if (state !== 'reveal') return;
  state = 'frost';
  st = 0;
  hud.gesture('雾又上来了');
  hud.caption(null);
  hud.stopCountdown();
}

function paintGrid(x, y, r) {
  const aspect = (glass.glassMat.uniforms.uRes.value.x || 1) / (glass.glassMat.uniforms.uRes.value.y || 1);
  const cs = 1 / GRID;
  const x0 = Math.max(0, Math.floor((x - r) * GRID));
  const x1 = Math.min(GRID - 1, Math.ceil((x + r) * GRID));
  const y0 = Math.max(0, Math.floor((y - r) * GRID));
  const y1 = Math.min(GRID - 1, Math.ceil((y + r) * GRID));
  for (let j = y0; j <= y1; j++) {
    for (let i = x0; i <= x1; i++) {
      const dx = ((i + 0.5) * cs - x) * aspect;
      const dy = (j + 0.5) * cs - y;
      if (Math.hypot(dx, dy) < r * 0.92) grid[j * GRID + i] = 1;
    }
  }
}

function measure() {
  let n = 0;
  for (let i = 0; i < grid.length; i++) if (grid[i] > 0.32) n++;
  openRatio = n / grid.length;
}

function update(dt) {
  clock += dt;
  st += dt;

  const k = 1 - Math.exp(-dt * 26);
  const aspect = (glass.glassMat.uniforms.uRes.value.x || 1) / (glass.glassMat.uniforms.uRes.value.y || 1);

  let target = null;
  if (palmDriven && tracker.palms.length) {
    target = tracker.palms[0];
  } else if (pointer.down) {
    target = { x: pointer.x, y: pointer.y, r: 0.085 };
  } else if (autoMode && state === 'wipe' && st > 0.8) {
    target = {
      x: 0.5 + Math.sin(clock * 0.9) * 0.3,
      y: 0.5 + Math.cos(clock * 0.65) * 0.26,
      r: 0.1
    };
  }

  const goal = target || soft[0];
  if (target && !soft[0].on) {
    soft[0].x = goal.x;
    soft[0].y = goal.y;
    soft[0].r = goal.r;
  } else {
    soft[0].x += (goal.x - soft[0].x) * k;
    soft[0].y += (goal.y - soft[0].y) * k;
    soft[0].r += (goal.r - soft[0].r) * k;
  }
  soft[0].on = !!target;

  const second = palmDriven && tracker.palms[1] ? tracker.palms[1] : null;
  if (second) {
    if (!soft[1].on) {
      soft[1].x = second.x;
      soft[1].y = second.y;
      soft[1].r = second.r;
    } else {
      soft[1].x += (second.x - soft[1].x) * k;
      soft[1].y += (second.y - soft[1].y) * k;
      soft[1].r += (second.r - soft[1].r) * k;
    }
    soft[1].on = true;
  } else {
    soft[1].on = false;
  }

  glass.setBrush(0, soft[0].x, soft[0].y, soft[0].r, soft[0].on);
  glass.setBrush(1, soft[1].x, soft[1].y, soft[1].r, soft[1].on);

  const decay = Math.exp(-dt / 17);
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] > 0) grid[i] *= decay;
  }

  if (soft[0].on) paintGrid(soft[0].x, soft[0].y, soft[0].r);
  if (soft[1].on) paintGrid(soft[1].x, soft[1].y, soft[1].r);

  measure();

  const px = (target ? target.x : 0.5) - 0.5;
  const py = (target ? target.y : 0.5) - 0.5;
  par.x += (px * 0.022 - par.x) * (1 - Math.exp(-dt * 3));
  par.y += (-py * 0.018 - par.y) * (1 - Math.exp(-dt * 3));

  sound.wipe(soft[0].on ? 0.55 + (soft[1].on ? 0.45 : 0) : 0);

  const u = glass.glassMat.uniforms;

  switch (state) {
    case 'boot': {
      u.uFog.value = 1;
      u.uFade.value = Math.min(1, st / 1.4);
      break;
    }

    case 'wipe': {
      glass.tau = 17;
      u.uFog.value = 1;
      u.uWarm.value += (0 - u.uWarm.value) * Math.min(1, dt * 3);
      u.uFade.value = 1;
      if (openRatio > 0.52) reveal();
      break;
    }

    case 'reveal': {
      const p = clamp01(st / 1.9);
      u.uFog.value = 1 - easeInOut(p);
      u.uWarm.value = easeOut(p);
      u.uFade.value = 1;
      zoom += (1.035 - zoom) * Math.min(1, dt * 0.8);
      countdownLeft -= dt;
      hud.tick(countdownLeft);
      if (countdownLeft <= 0) frost();
      break;
    }

    case 'frost': {
      glass.tau = 1.3;
      const p = clamp01(st / 2.8);
      u.uFog.value = easeInOut(p);
      u.uWarm.value = 1 - easeInOut(p);
      zoom += (1 - zoom) * Math.min(1, dt * 1.4);
      if (p >= 1) {
        state = 'wipe';
        st = 0;
        resetWipe();
        hud.gesture(palmDriven ? '手 · 擦一擦玻璃' : '按住鼠标 · 擦');
        hud.caption(palmDriven ? '把手贴在玻璃上擦过去' : '按住鼠标左键，在玻璃上擦');
        loadNext();
      }
      break;
    }
  }

  u.uParallax.value.set(par.x, par.y);
  u.uZoom.value = zoom;

  hud.setSound(sound.on);
  hud.setOpen(state === 'reveal' || state === 'frost' ? 1 : openRatio);
  sound.update(dt);
}

let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  try {
    update(dt);
    glass.update(dt);
  } catch (e) {
    if (!window.__frameErr) {
      window.__frameErr = e;
      console.error('[frame]', e);
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

const tracker = new PalmTracker({
  video: document.getElementById('cam'),
  canvas: document.getElementById('cam-overlay'),
  label: document.getElementById('cam-label'),
  onPalms: list => {
    palmDriven = list.length > 0;
  }
});

window.addEventListener('pointerdown', e => {
  if (state !== 'wipe') return;
  if (e.target && e.target.closest && e.target.closest('button')) return;
  pointer.down = true;
  updatePointer(e);
});
window.addEventListener('pointermove', e => {
  updatePointer(e);
  if (state === 'wipe' && !pointer.down && e.pointerType === 'pen') pointer.down = true;
});
window.addEventListener('pointerup', () => {
  pointer.down = false;
});
window.addEventListener('pointercancel', () => {
  pointer.down = false;
});

function updatePointer(e) {
  const r = canvas.getBoundingClientRect();
  pointer.x = clamp01((e.clientX - r.left) / r.width);
  pointer.y = 1 - clamp01((e.clientY - r.top) / r.height);
}

const boot = document.getElementById('boot');
const bootStatus = document.getElementById('boot-status');
const camPanel = document.getElementById('cam-panel');
const btnCam = document.getElementById('btn-cam');
const btnSkip = document.getElementById('btn-skip');

btnCam.addEventListener('click', async () => {
  btnCam.disabled = true;
  bootStatus.textContent = '正在打开摄像头…';
  try {
    await tracker.start();
    camPanel.hidden = false;
    requestAnimationFrame(() => camPanel.classList.add('on'));
    bootStatus.textContent = '正在载入手部模型（约 17 MB）…';
    await tracker.init();
    bootStatus.textContent = '准备好 —— 把手贴在玻璃上';
    setTimeout(() => startExperience(true), 420);
  } catch (e) {
    btnCam.disabled = false;
    bootStatus.textContent = '摄像头不可用（' + (e && e.message ? e.message : '未知错误') + '）。可用鼠标擦。';
  }
});

btnSkip.addEventListener('click', () => {
  palmDriven = false;
  startExperience(false);
});

window.addEventListener('keydown', e => {
  if (e.code === 'KeyM') {
    const on = sound.toggle();
    hud.caption(on ? '声音 开' : '声音 静音');
    setTimeout(() => {
      if (state === 'wipe') hud.caption(palmDriven ? '把手贴在玻璃上擦过去' : '按住鼠标左键，在玻璃上擦');
    }, 1400);
    return;
  }
  if (state === 'reveal') {
    frost();
    return;
  }
  if (state === 'wipe' && (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyL')) {
    e.preventDefault();
    for (let i = 0; i < 40; i++) {
      paintGrid(Math.random(), Math.random(), 0.14);
    }
    measure();
  }
});

if (autoMode) startExperience(false);

window.__stage = {
  get state() { return state; },
  get open() { return openRatio; },
  glass, tracker, sound,
  reveal,
  frost,
  wipeAll() {
    for (let i = 0; i < grid.length; i++) grid[i] = 1;
    measure();
  }
};

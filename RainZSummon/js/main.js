import * as THREE from 'three';
import { World } from './scene.js';
import { Bolt } from './lightning.js';
import { Reveal } from './reveal.js';
import { HandTracker } from './hands.js';
import { Hud } from './hud.js';
import { Sound } from './audio.js';
import { MouseZ } from './draw.js';
import { activeImages } from '../../js/gallery.js';

const IMG_FALLBACK = [
  '01-仰头看天.jpg', '02-暖光里托腮.jpg', '03-黄叶遮脸.jpg', '05-操场上比耶.jpg',
  '06-秋天的叶.jpg', '08-窗边托腮.jpg', '09-四双手捂脸拍摄.jpg', '10-草地上的白裙.jpg',
  '11-草地上坐着.jpg', '12-银杏树下.jpg'
].map(n => new URL('../../img/' + encodeURIComponent(n), import.meta.url).href);

const easeOut = t => 1 - Math.pow(1 - t, 3);
const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);

const world = new World(document.getElementById('stage'));
const bolt = new Bolt(world.scene);
const reveal = new Reveal(world.scene, world.camera, world.renderer);
const hud = new Hud();
const sound = new Sound();

const DROP = world.droplet.position.clone();
const SKY_POINT = new THREE.Vector3(2.6, 13.5, -5.5);

const camera = world.camera;
const camPos = camera.position.clone();
const camLook = new THREE.Vector3(0.06, 1.42, 0.4);

let state = 'boot';
let st = 0;
let clock = 0;
let timeScale = 1;
let countdownLeft = 0;
let diveDir = new THREE.Vector3(0, 0, 1);
let nextAsset = null;
let lastName = '';
let galleryUrls = [];
let autoMode = new URLSearchParams(location.search).has('auto');
let autoTimer = 0;

const _cp = new THREE.Vector3();
const _cv = new THREE.Vector3();

/* ── 镜头 ─────────────────────────────── */
function aim(pos, look, lambda, dt) {
  const k = 1 - Math.exp(-lambda * dt);
  camPos.lerp(pos, k);
  camLook.lerp(look, k);
}

function commitCamera(t) {
  const dust = state === 'boot' || state === 'idle' ? 1 : 0.25;
  const bx = (Math.sin(t * 0.31) * 0.014 + Math.sin(t * 0.77 + 1.2) * 0.006) * dust;
  const by = (Math.sin(t * 0.23 + 0.4) * 0.011 + Math.sin(t * 0.61) * 0.004) * dust;
  let sx = 0, sy = 0;
  const f = bolt.active ? bolt.flash : 0;
  if (f > 0.05) {
    const a = f * 0.02;
    sx = (Math.random() - 0.5) * a;
    sy = (Math.random() - 0.5) * a;
  }
  camera.position.set(camPos.x + bx + sx, camPos.y + by + sy, camPos.z);
  camera.lookAt(camLook);
}

function idlePos() { return _cp.set(0.0, 1.58, 5.95); }
function idleLook() { return _cv.set(0.06, 1.42, 0.4); }
function chargePos() { return _cp.set(0.12, 1.52, 5.3); }
function chargeLook() { return _cv.set(0.45, 6.0, -3.0); }
function dropClosePos() {
  return _cp.copy(DROP).addScaledVector(diveDir, 0.19);
}
function revealViewPos() {
  return _cp.copy(reveal.planeCenter).addScaledVector(reveal.normal, reveal.revealDist);
}

/* ── 图片 ─────────────────────────────── */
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

async function loadNext() {
  const list = imageList();
  if (!list.length) { nextAsset = null; return; }
  let url = list[Math.floor(Math.random() * list.length)];
  for (let i = 0; i < 4 && url === lastName && list.length > 1; i++) {
    url = list[Math.floor(Math.random() * list.length)];
  }
  lastName = url;
  try {
    nextAsset = await reveal.load(url);
  } catch (e) {
    nextAsset = null;
  }
}

/* ── 状态机 ───────────────────────────── */
function summon() {
  if (state !== 'idle') return;
  state = 'charge';
  st = 0;
  hud.caption(null);
  hud.gesture('天 · 聚拢');
  world.droplet.visible = true;
  world.droplet.scale.setScalar(0.05);
}

function fireBolt() {
  state = 'strike';
  st = 0;
  hud.gesture('天 · 应答');
  bolt.strike(SKY_POINT.clone(), DROP.clone(), camPos.clone());
  sound.thunder();
}

function dive() {
  state = 'dive';
  st = 0;
  hud.gesture('一滴');
  diveDir.copy(camPos).sub(DROP).normalize();
}

function shatter() {
  if (!nextAsset) {
    loadNext();
    return;
  }
  state = 'shatter';
  st = 0;
  hud.gesture('散 · 聚');
  world.droplet.visible = false;
  reveal.begin(DROP.clone(), nextAsset);
  nextAsset = null;
}

function enterReveal() {
  state = 'reveal';
  st = 0;
  countdownLeft = 60;
  hud.gesture('图');
  hud.caption('任意键 · 让它落下');
  hud.countdown(60);
}

function dismiss() {
  if (state !== 'reveal') return;
  if (!reveal.dismiss()) return;
  state = 'falling';
  st = 0;
  hud.gesture('落');
  hud.caption(null);
  hud.stopCountdown();
  sound.stopThunder();
}

function update(dt) {
  clock += dt;
  st += dt;
  bolt.update(dt);

  switch (state) {
    case 'boot':
    case 'idle': {
      aim(idlePos(), idleLook(), 1.5, dt);
      timeScale += (1 - timeScale) * Math.min(1, dt * 1.6);
      sound.duck(0.30);
      if (state === 'idle' && autoMode) {
        autoTimer += dt;
        if (autoTimer > 1.2) { autoTimer = 0; summon(); }
      }
      break;
    }

    case 'charge': {
      const p = clamp01(st / 0.95);
      world.droplet.scale.setScalar(0.05 + 0.95 * easeOut(p));
      aim(chargePos(), chargeLook(), 2.4, dt);
      timeScale += (1 - timeScale) * Math.min(1, dt * 2);
      sound.duck(0.24);
      if (p >= 1) fireBolt();
      break;
    }

    case 'strike': {
      aim(chargePos(), DROP, 7.0, dt);
      timeScale += (0.26 - timeScale) * Math.min(1, dt * 4.5);
      sound.duck(0.18);
      if (st > 0.46) dive();
      break;
    }

    case 'dive': {
      const p = clamp01(st / 1.35);
      aim(dropClosePos(), DROP, 3.6, dt);
      timeScale += (0.045 - timeScale) * Math.min(1, dt * 2.2);
      sound.duck(0.09);
      if (p >= 1) shatter();
      break;
    }

    case 'shatter': {
      if (reveal.phase === 'idle') {
        aim(dropClosePos(), DROP, 3.6, dt);
        break;
      }
      if (reveal.t > 0.08) aim(revealViewPos(), reveal.planeCenter, 1.8, dt);
      else aim(dropClosePos(), DROP, 3.0, dt);
      timeScale += (0.11 - timeScale) * Math.min(1, dt * 1.8);
      sound.duck(0.07);
      if (reveal.phase === 'shown') enterReveal();
      break;
    }

    case 'reveal': {
      countdownLeft -= dt;
      hud.tick(countdownLeft);
      const drift = _cv.copy(reveal.planeCenter);
      drift.x += Math.sin(clock * 0.16) * 0.22;
      drift.y += Math.sin(clock * 0.11 + 1.0) * 0.14;
      aim(revealViewPos(), drift, 1.2, dt);
      timeScale += (0.3 - timeScale) * Math.min(1, dt * 1.2);
      sound.duck(0.15);
      if (countdownLeft <= 0) dismiss();
      break;
    }

    case 'falling': {
      const fp = _cp.copy(reveal.planeCenter).addScaledVector(reveal.normal, reveal.revealDist * 1.04);
      fp.y += 0.26;
      _cv.copy(reveal.plane.position);
      _cv.y = Math.max(0.10, _cv.y + 0.04);
      aim(fp, _cv, 2.4, dt);
      timeScale += (0.6 - timeScale) * Math.min(1, dt * 1.4);
      sound.duck(0.22);
      if (reveal.phase === 'idle') {
        state = 'idle';
        st = 0;
        hud.gesture('等待起笔');
        hud.caption(camPanel.hidden ? '按住鼠标画一个 Z · 或按空格' : '对镜头画一个 Z · 或按住鼠标画');
        world.droplet.visible = false;
        loadManifest().then(loadNext);
      }
      break;
    }
  }

  commitCamera(clock);

  const f = bolt.active ? bolt.flash : 0;
  world.setFlash(f);
  hud.flash(Math.min(0.55, f * 0.5));
  hud.setTime(timeScale);
  hud.setSound(sound.on);
  sound.update(dt);
}

/* ── 主循环 ───────────────────────────── */
let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  update(dt);
  world.update(dt, timeScale);
  reveal.update(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* ── 手部识别 ─────────────────────────── */
const hands = new HandTracker({
  video: document.getElementById('cam'),
  canvas: document.getElementById('cam-overlay'),
  label: document.getElementById('cam-label'),
  onZ: () => summon(),
  onPinch: () => summon()
});

/* ── 鼠标画 Z ─────────────────────────── */
const mouseZ = new MouseZ({
  canvas: document.getElementById('draw-layer'),
  canStart: () => state === 'idle',
  onZ: () => summon()
});

/* ── 启动 ─────────────────────────────── */
const boot = document.getElementById('boot');
const bootStatus = document.getElementById('boot-status');
const camPanel = document.getElementById('cam-panel');
const btnCam = document.getElementById('btn-cam');
const btnSkip = document.getElementById('btn-skip');

function startExperience(withCam) {
  sound.start();
  boot.classList.add('gone');
  hud.show();
  state = 'idle';
  st = 0;
  hud.gesture('等待起笔');
  hud.caption(withCam ? '对镜头画一个 Z · 或按住鼠标画' : '按住鼠标画一个 Z · 或按空格');
  loadManifest().then(loadNext);
}

btnCam.addEventListener('click', async () => {
  btnCam.disabled = true;
  bootStatus.textContent = '正在打开摄像头…';
  try {
    await hands.start();
    camPanel.hidden = false;
    requestAnimationFrame(() => camPanel.classList.add('on'));
    bootStatus.textContent = '正在载入手部模型（约 17 MB）…';
    await hands.init();
    bootStatus.textContent = '准备好 —— 画一个 Z';
    setTimeout(() => startExperience(true), 420);
  } catch (e) {
    btnCam.disabled = false;
    bootStatus.textContent = '摄像头不可用（' + (e && e.message ? e.message : '未知错误') + '）。可用键盘触发。';
  }
});

btnSkip.addEventListener('click', () => startExperience(false));

/* ── 交互 ─────────────────────────────── */
window.addEventListener('keydown', e => {
  if (e.code === 'KeyM') {
    const on = sound.toggle();
    hud.caption(on ? '声音 开' : '声音 静音');
    setTimeout(() => { if (state === 'idle') hud.caption(camPanel.hidden ? '按住鼠标画一个 Z · 或按空格' : '对镜头画一个 Z · 或按住鼠标画'); }, 1400);
    return;
  }
  if (state === 'reveal') { dismiss(); return; }
  if (state === 'idle' && (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyL')) {
    e.preventDefault();
    summon();
  }
});

window.addEventListener('pointerdown', () => {
  if (state === 'reveal') dismiss();
});

window.addEventListener('resize', () => reveal.setPixelScale());

if (autoMode) startExperience(false);

window.__stage = { get state() { return state; }, get revealPhase() { return reveal.phase; }, summon, dismiss, hands, sound };

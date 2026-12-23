import * as THREE from 'three';
import { World, groundAt } from './scene.js';
import { Crystal } from './crystal.js';
import { Flash } from './flash.js';
import { Reveal } from './reveal.js';
import { HandTracker } from './hands.js';
import { MouseZ } from './draw.js';
import { Hud } from './hud.js';
import { Sound } from './audio.js';
import { activeImages } from '../../js/gallery.js';

const IMG_FALLBACK = [
  '01-仰头看天.jpg', '02-暖光里托腮.jpg', '03-黄叶遮脸.jpg', '05-操场上比耶.jpg',
  '06-秋天的叶.jpg', '08-窗边托腮.jpg', '09-四双手捂脸拍摄.jpg', '10-草地上的白裙.jpg',
  '11-草地上坐着.jpg', '12-银杏树下.jpg'
].map(n => new URL('../../img/' + encodeURIComponent(n), import.meta.url).href);

const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = t => 1 - Math.pow(1 - t, 3);

const world = new World(document.getElementById('stage'));
const crystal = new Crystal(world.scene);
const flash = new Flash(world.scene);
const reveal = new Reveal(world.scene, world.camera);
const hud = new Hud();
const sound = new Sound();

const camera = world.camera;
const camPos = camera.position.clone();
const camLook = new THREE.Vector3(0.05, 1.55, 0.6);

const FLAKE_POS = new THREE.Vector3(0.34, 1.80, 2.45);

let state = 'boot';
let st = 0;
let clock = 0;
let timeScale = 1;
let countdownLeft = 0;
let diveDir = new THREE.Vector3(0, 0, 1);
let slowAmt = 0;
let spinRate = 0;
let spinDir = 1;
let nextAsset = null;
let lastName = '';
let galleryUrls = [];
let autoMode = new URLSearchParams(location.search).has('auto');
let autoTimer = 0;

const _cp = new THREE.Vector3();
const _cv = new THREE.Vector3();

function aim(pos, look, lambda, dt) {
  const k = 1 - Math.exp(-lambda * dt);
  camPos.lerp(pos, k);
  camLook.lerp(look, k);
}

function commitCamera(t) {
  const dust = state === 'boot' || state === 'idle' ? 1 : 0.2;
  const bx = (Math.sin(t * 0.27) * 0.016 + Math.sin(t * 0.71 + 1.2) * 0.007) * dust;
  const by = (Math.sin(t * 0.19 + 0.4) * 0.012 + Math.sin(t * 0.53) * 0.005) * dust;
  camera.position.set(camPos.x + bx, camPos.y + by, camPos.z);
  camera.lookAt(camLook);
}

function idlePos() { return _cp.set(0.0, 1.62, 5.9); }
function idleLook() { return _cv.set(0.05, 1.55, 0.6); }
function driftPos() { return _cp.set(0.06, 1.64, 5.35); }
function dropClosePos() { return _cp.copy(FLAKE_POS).addScaledVector(diveDir, 0.178); }
function revealViewPos() {
  return _cp.copy(reveal.planeCenter).addScaledVector(reveal.normal, reveal.revealDist);
}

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

function summon() {
  if (state !== 'idle') return;
  state = 'appear';
  st = 0;
  hud.caption(null);
  hud.gesture('一片 · 停下');

  FLAKE_POS.set(0.16 + Math.random() * 0.44, 1.68 + Math.random() * 0.22, 2.35 + Math.random() * 0.25);
  spinDir = Math.random() > 0.5 ? 1 : -1;
  spinRate = 0;
  crystal.place(FLAKE_POS, camera, 0.05);
  crystal.setGrow(0.001);
  crystal.setGlow(0);
  world.snow.freezeAt(world.snow.uniforms.uTime.value, FLAKE_POS);
}

function startSpin() {
  state = 'spin';
  st = 0;
  hud.gesture('转起来了');
  sound.thunder();
  flash.strike(camera);
  diveDir.copy(camPos).sub(FLAKE_POS).normalize();
}

function shatter() {
  if (!nextAsset) {
    loadNext();
    return;
  }
  state = 'shatter';
  st = 0;
  hud.gesture('碎 · 聚');
  crystal.group.visible = false;
  reveal.begin(FLAKE_POS.clone(), nextAsset, spinDir);
  nextAsset = null;
}

function enterReveal() {
  state = 'reveal';
  st = 0;
  countdownLeft = 60;
  hud.gesture('图');
  hud.caption('任意键 · 让它落进雪里');
  hud.countdown(60);
}

function dismiss() {
  if (state !== 'reveal') return;
  const gy = groundAt(reveal.planeCenter.x, reveal.planeCenter.z + 0.22) + 0.17;
  if (!reveal.dismiss(gy)) return;
  state = 'sinking';
  st = 0;
  hud.gesture('落');
  hud.caption(null);
  hud.stopCountdown();
  sound.stopThunder();
}

function update(dt) {
  clock += dt;
  st += dt;
  flash.update(dt);

  switch (state) {
    case 'boot':
    case 'idle': {
      aim(idlePos(), idleLook(), 1.4, dt);
      timeScale += (1 - timeScale) * Math.min(1, dt * 1.6);
      slowAmt = Math.max(0, slowAmt - dt * 0.8);
      sound.duck(0.26);
      if (state === 'idle' && autoMode) {
        autoTimer += dt;
        if (autoTimer > 1.4) { autoTimer = 0; summon(); }
      }
      break;
    }

    case 'appear': {
      const p = clamp01(st / 0.95);
      crystal.setGrow(easeOut(p));
      crystal.setGlow(0.28 * Math.sin(p * Math.PI));
      spinRate = 0.7 * p;
      aim(driftPos(), FLAKE_POS, 1.6, dt);
      slowAmt = Math.min(1, slowAmt + dt * 1.1);
      timeScale += (0.75 - timeScale) * Math.min(1, dt * 1.2);
      sound.duck(0.26 - 0.15 * slowAmt);
      if (p >= 1) startSpin();
      break;
    }

    case 'spin': {
      const p = clamp01(st / 3.1);
      spinRate = 0.7 + 7.8 * easeInOut(p);
      crystal.setGlow(0.22 + 0.55 * p);
      aim(dropClosePos(), FLAKE_POS, 3.2, dt);
      timeScale += (0.42 - timeScale) * Math.min(1, dt * 1.6);
      sound.duck(0.12);
      if (p >= 1) shatter();
      break;
    }

    case 'shatter': {
      if (reveal.phase === 'idle') {
        aim(dropClosePos(), FLAKE_POS, 3.4, dt);
        break;
      }
      const lam = reveal.t < 0.55 ? 1.1 : 2.2;
      aim(revealViewPos(), reveal.planeCenter, lam, dt);
      slowAmt = Math.max(0, slowAmt - dt * 1.1);
      timeScale += (0.55 - timeScale) * Math.min(1, dt * 1.5);
      sound.duck(0.13);
      if (reveal.phase === 'shown') enterReveal();
      break;
    }

    case 'reveal': {
      countdownLeft -= dt;
      hud.tick(countdownLeft);
      const drift = _cv.copy(reveal.planeCenter);
      drift.x += Math.sin(clock * 0.14) * 0.20;
      drift.y += Math.sin(clock * 0.10 + 1.0) * 0.12;
      aim(revealViewPos(), drift, 1.1, dt);
      timeScale += (0.7 - timeScale) * Math.min(1, dt * 1.2);
      sound.duck(0.17);
      if (countdownLeft <= 0) dismiss();
      break;
    }

    case 'sinking': {
      const pc = reveal.plane.position;
      _cp.set(pc.x + reveal.normal.x * 1.52, pc.y + 1.60, pc.z + reveal.normal.z * 1.52);
      _cv.set(pc.x - reveal.normal.x * 0.16, pc.y + 0.10, pc.z - reveal.normal.z * 0.16);
      aim(_cp, _cv, 2.1, dt);
      timeScale += (0.8 - timeScale) * Math.min(1, dt * 1.4);
      sound.duck(0.21);
      if (reveal.phase === 'idle') {
        state = 'idle';
        st = 0;
        hud.gesture('等一片雪');
        hud.caption(camPanel.hidden ? '按住鼠标画一个圈 · 或按空格' : '对镜头画一个圈 · 或按住鼠标画');
        camera.fov = 54;
        camera.updateProjectionMatrix();
        loadManifest().then(loadNext);
      }
      break;
    }
  }

  world.snow.setSlow(slowAmt);
  commitCamera(clock);

  const f = flash.active ? flash.flash : 0;
  world.setFlash(f);
  hud.flash(Math.min(0.42, f * 0.42));
  hud.setWind(world.snow.uniforms.uWind.value * 9.2);
  hud.setSound(sound.on);
  sound.update(dt);
}

let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  try {
    update(dt);
    world.update(dt, timeScale);
    crystal.update(dt, clock, spinRate);
    reveal.update(dt);
  } catch (e) {
    if (!window.__frameErr) {
      window.__frameErr = e;
      console.error('[frame] 渲染循环出错：', e);
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

const hands = new HandTracker({
  video: document.getElementById('cam'),
  canvas: document.getElementById('cam-overlay'),
  label: document.getElementById('cam-label'),
  onZ: () => summon(),
  onPinch: () => summon()
});

const mouseZ = new MouseZ({
  canvas: document.getElementById('draw-layer'),
  canStart: () => state === 'idle',
  onZ: () => summon()
});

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
  hud.gesture('等一片雪');
  hud.caption(withCam ? '对镜头画一个圈 · 或按住鼠标画' : '按住鼠标画一个圈 · 或按空格');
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

window.addEventListener('keydown', e => {
  if (e.code === 'KeyM') {
    const on = sound.toggle();
    hud.caption(on ? '声音 开' : '声音 静音');
    setTimeout(() => {
      if (state === 'idle') hud.caption(camPanel.hidden ? '按住鼠标画一个圈 · 或按空格' : '对镜头画一个圈 · 或按住鼠标画');
    }, 1400);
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

window.__stage = {
  get state() { return state; },
  get revealPhase() { return reveal.phase; },
  summon, dismiss, hands, sound, crystal, flash, reveal
};

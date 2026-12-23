/* 共享图库 —— 三个作品共用同一套照片
 *
 * 两套来源：
 *   default  站点根目录 img/ 里的照片（随站点发布，静态文件）
 *   upload   用户在首页上传的照片，存在浏览器 IndexedDB 里，不上传服务器
 *
 * 首页与三个作品都走本模块取图，子应用里不要再写死 img/ 路径。
 */

const DB_NAME = 'photo-gallery';
const STORE = 'photos';
const SOURCE_KEY = 'photo-gallery.source';
const MAX_SIDE = 2400;
const QUALITY = 0.87;

const FALLBACK = ["01-dawn.jpg", "02-twilight.jpg", "03-mist.jpg", "04-snow.jpg", "05-night.jpg", "06-lake.jpg"];

/* gallery.js 固定在 <站点根>/js/ 下，所以 ../img/ 永远是站点根图库 */
const IMG_DIR = new URL('../img/', import.meta.url);
const MANIFEST_URL = new URL('../img/manifest.json', import.meta.url);

const objectUrls = new Map();
let defaultsCache = null;
let dbPromise = null;

function imageUrl(name) {
  return new URL(encodeURIComponent(name), IMG_DIR).href;
}

function shortName(name) {
  return String(name || '').replace(/\.[^.]+$/, '');
}

/* ── 默认图库 ─────────────────────────── */
export async function getDefaults() {
  if (defaultsCache) return defaultsCache;
  let names = null;
  try {
    const r = await fetch(MANIFEST_URL, { cache: 'no-store' });
    if (r.ok) {
      const j = await r.json();
      if (Array.isArray(j.images) && j.images.length) names = j.images;
    }
  } catch (e) {
    names = null;
  }
  const list = (names || FALLBACK).map(n => ({
    id: 'default/' + n,
    name: shortName(n),
    source: 'default',
    url: imageUrl(n)
  }));
  defaultsCache = list;
  return list;
}

/* ── IndexedDB ────────────────────────── */
function db() {
  if (!('indexedDB' in window)) return Promise.reject(new Error('浏览器不支持 IndexedDB'));
  if (!dbPromise) {
    dbPromise = new Promise((res, rej) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains(STORE)) {
          d.createObjectStore(STORE, { keyPath: 'id' }).createIndex('addedAt', 'addedAt');
        }
      };
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    });
  }
  return dbPromise.catch(e => {
    dbPromise = null;
    throw e;
  });
}

function request(req) {
  return new Promise((res, rej) => {
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}

/* 事务必须在同一个同步块里建好并发请求，await 之后复用 store 会失效 */
async function read(fn) {
  const d = await db();
  return request(fn(d.transaction(STORE, 'readonly').objectStore(STORE)));
}

async function write(fn) {
  const d = await db();
  return request(fn(d.transaction(STORE, 'readwrite').objectStore(STORE)));
}

function urlFor(rec) {
  let u = objectUrls.get(rec.id);
  if (!u) {
    u = URL.createObjectURL(rec.blob);
    objectUrls.set(rec.id, u);
  }
  return u;
}

/* ── 用户上传的照片 ───────────────────── */
export async function getUploads() {
  let rows = [];
  try {
    rows = await read(s => s.getAll());
  } catch (e) {
    return [];
  }
  rows.sort((a, b) => a.addedAt - b.addedAt);
  return rows.map(r => ({
    id: r.id,
    name: r.name,
    source: 'upload',
    width: r.w,
    height: r.h,
    url: urlFor(r)
  }));
}

function decode(file) {
  if (window.createImageBitmap) {
    return createImageBitmap(file).catch(() => decodeWithImg(file));
  }
  return decodeWithImg(file);
}

function decodeWithImg(file) {
  return new Promise((res, rej) => {
    const el = new Image();
    const u = URL.createObjectURL(file);
    el.onload = () => { URL.revokeObjectURL(u); res(el); };
    el.onerror = () => { URL.revokeObjectURL(u); rej(new Error('图片无法解码')); };
    el.src = u;
  });
}

/* 长边压到 MAX_SIDE 以内再存，避免 IndexedDB 里塞原图 */
async function shrink(img) {
  const w = img.width || img.naturalWidth;
  const h = img.height || img.naturalHeight;
  if (!w || !h) throw new Error('图片尺寸为空');
  const k = Math.min(1, MAX_SIDE / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext('2d');
  g.fillStyle = '#0A0A0B';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  if (img.close) img.close();
  const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', QUALITY));
  if (!blob) throw new Error('图片压缩失败');
  return blob;
}

export async function addFiles(fileList) {
  const all = [...fileList];
  const files = all.filter(f =>
    /^image\//i.test(f.type) || /\.(jpe?g|png|webp|gif|avif|bmp)$/i.test(f.name)
  );
  const out = { ok: 0, fail: 0, skipped: all.length - files.length };
  if (!files.length) return out;
  for (const f of files) {
    try {
      const img = await decode(f);
      const blob = await shrink(img);
      /* 每条记录单独开事务：await 之间事务会提交，复用同一个 store 会报 TransactionInactiveError */
      await write(s => s.put({
        id: 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
        name: shortName(f.name),
        blob,
        addedAt: Date.now()
      }));
      out.ok++;
    } catch (e) {
      out.fail++;
    }
  }
  return out;
}

export async function deleteUpload(id) {
  await write(s => s.delete(id));
  const u = objectUrls.get(id);
  if (u) {
    URL.revokeObjectURL(u);
    objectUrls.delete(id);
  }
}

export async function clearUploads() {
  const ids = (await read(s => s.getAllKeys())) || [];
  await write(s => s.clear());
  ids.forEach(id => {
    const u = objectUrls.get(id);
    if (u) URL.revokeObjectURL(u);
    objectUrls.delete(id);
  });
}

/* ── 当前使用哪一套 ───────────────────── */
export function currentSource() {
  try {
    return localStorage.getItem(SOURCE_KEY) === 'upload' ? 'upload' : 'default';
  } catch (e) {
    return 'default';
  }
}

export function setSource(src) {
  try {
    localStorage.setItem(SOURCE_KEY, src === 'upload' ? 'upload' : 'default');
  } catch (e) {
    /* 隐私模式下写不进去，本次会话仍按内存值走 */
  }
}

/* 作品取图入口：我的照片为空时自动退回默认图库 */
export async function activeImages() {
  const uploads = await getUploads();
  if (currentSource() === 'upload' && uploads.length) return uploads;
  const defaults = await getDefaults();
  return defaults.length ? defaults : uploads;
}

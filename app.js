// ASCII VTuber: the webcam drives a dense colored ASCII idol.
// Face tracking: MediaPipe Face Landmarker (vendored in ./vendor), all on-device.
import { FaceLandmarker, FilesetResolver } from './vendor/vision_bundle.mjs';

const $ = (id) => document.getElementById(id);
const FONT_PX = 16;
const FONT = `700 ${FONT_PX}px "JetBrains Mono", ui-monospace, monospace`;

const ui = {
  start: $('start'), err: $('err'), intro: $('intro'), panel: $('panel'), status: $('status'),
  blinkSens: $('blinkSens'), mouthSens: $('mouthSens'), headAmt: $('headAmt'),
  mirror: $('mirror'), swapEyes: $('swapEyes'), bg: $('bg'),
  mL: $('mL'), mR: $('mR'), mM: $('mM'), cam: $('cam'), rig: $('rig'), canvas: $('avatar'),
};

/* ---------------- avatar rendering ---------------- */

let A, cw, chH, baseGet;
const patches = { eyes: [], mouth: [] }; // eyes[frame] = {L:canvas, R:canvas}

function cellsGetter(chars, cols, x0, y0, w) {
  return (x, y) => {
    const i = (y - y0) * w + (x - x0);
    return [chars[i], cols.substr(i * 6, 6)];
  };
}

function drawCells(ctx, get, x0, y0, x1, y1, ox, oy) {
  ctx.font = FONT;
  ctx.textBaseline = 'top';
  for (let y = y0; y < y1; y++) {
    if (y < 0 || y >= A.H) continue;
    let run = '', runCol = null, runX = 0;
    const flush = () => { if (run) { ctx.fillStyle = '#' + runCol; ctx.fillText(run, ox + (runX - x0) * cw, oy + (y - y0) * chH); } };
    for (let x = x0; x < x1; x++) {
      if (x < 0 || x >= A.W) continue;
      const [c, col] = get(x, y);
      if (col !== runCol) { flush(); run = ''; runCol = col; runX = x; }
      run += c;
    }
    flush();
  }
}

// Draws cells for a region onto a new canvas, with a soft glow like the original page.
function makeRegion(get, x0, y0, x1, y1) {
  const m = 3;
  const tmp = document.createElement('canvas');
  tmp.width = Math.ceil((x1 - x0 + 2 * m) * cw); tmp.height = (y1 - y0 + 2 * m) * chH;
  const t = tmp.getContext('2d');
  drawCells(t, get, x0 - m, y0 - m, x1 + m, y1 + m, 0, 0);
  const out = document.createElement('canvas');
  out.width = Math.ceil((x1 - x0) * cw); out.height = (y1 - y0) * chH;
  const o = out.getContext('2d');
  if ('filter' in o) {
    o.filter = 'blur(4px)'; o.globalAlpha = 0.85;
    o.drawImage(tmp, -m * cw, -m * chH);
    o.filter = 'none'; o.globalAlpha = 1;
  }
  o.drawImage(tmp, -m * cw, -m * chH);
  return out;
}

async function buildAvatar() {
  const [data] = await Promise.all([
    fetch('assets/avatar.json').then((r) => r.json()),
    document.fonts ? document.fonts.load(FONT).catch(() => {}) : null,
  ]);
  A = data;
  const c = ui.canvas.getContext('2d');
  c.font = FONT;
  cw = c.measureText('MMMMMMMMMM').width / 10;
  chH = FONT_PX;
  ui.canvas.width = Math.ceil(A.W * cw);
  ui.canvas.height = A.H * chH;
  baseGet = cellsGetter(A.c, A.k, 0, 0, A.W);

  // whole picture
  const base = makeRegion(baseGet, 0, 0, A.W, A.H);
  c.drawImage(base, 0, 0);

  // eye frames (0 open, 1 half, 2 closed), split into the two eyes so winks work
  const [ex0, ey0, ex1, ey1] = A.eyes.box, split = A.eyes.split;
  for (const f of A.eyes.frames) {
    const g = cellsGetter(f.c, f.k, ex0, ey0, ex1 - ex0);
    const get = (x, y) => (x >= ex0 && x < ex1 && y >= ey0 && y < ey1 ? g(x, y) : baseGet(x, y));
    patches.eyes.push({ L: makeRegion(get, ex0, ey0, split, ey1), R: makeRegion(get, split, ey0, ex1, ey1) });
  }
  // mouth shapes: index = width * openLevels + open
  const [mx0, my0, mx1, my1] = A.mouth.box;
  for (const s of A.mouth.states) {
    const g = cellsGetter(s.c, s.k, mx0, my0, mx1 - mx0);
    const get = (x, y) => (x >= mx0 && x < mx1 && y >= my0 && y < my1 ? g(x, y) : baseGet(x, y));
    patches.mouth.push(makeRegion(get, mx0, my0, mx1, my1));
  }
  fit();
}

const shown = { eyeL: 0, eyeR: 0, mouth: -1 };
// eyeScreenL = eye on the left of the screen (her right eye)
function show(eyeScreenL, eyeScreenR, mouthIdx) {
  const c = ui.canvas.getContext('2d');
  const [ex0, ey0] = A.eyes.box, split = A.eyes.split;
  const [mx0, my0] = A.mouth.box;
  const put = (img, x, y) => { x = Math.round(x); y = Math.round(y); c.clearRect(x, y, img.width, img.height); c.drawImage(img, x, y); };
  if (mouthIdx !== shown.mouth) { put(patches.mouth[mouthIdx], mx0 * cw, my0 * chH); shown.mouth = mouthIdx; shown.eyeL = shown.eyeR = -1; }
  if (eyeScreenL !== shown.eyeL) { put(patches.eyes[eyeScreenL].L, ex0 * cw, ey0 * chH); shown.eyeL = eyeScreenL; }
  if (eyeScreenR !== shown.eyeR) { put(patches.eyes[eyeScreenR].R, split * cw, ey0 * chH); shown.eyeR = eyeScreenR; }
}

function fit() {
  if (!A) return;
  const w = ui.canvas.width, h = ui.canvas.height;
  const s = Math.min(innerWidth / w, innerHeight / h) * 0.96;
  ui.canvas.style.width = w * s + 'px';
  ui.canvas.style.height = h * s + 'px';
}
addEventListener('resize', fit);

/* ---------------- face tracking ---------------- */

let landmarker = null, video = ui.cam, lastVideoTime = -1;
const st = { blinkL: 0, blinkR: 0, open: 0, pucker: 0, smile: 0, roll: 0, yaw: 0, pitch: 0, px: 0, py: 0, pitch0: null, seen: 0 };
const ema = (a, b, k) => a + (b - a) * k;

let lmPromise = null;
function initLandmarker() {
  if (!lmPromise) lmPromise = createLandmarker().catch((e) => { lmPromise = null; throw e; });
  return lmPromise;
}
async function createLandmarker() {
  const files = await FilesetResolver.forVisionTasks(new URL('./vendor/wasm', location.href).href);
  const opts = (delegate) => ({
    baseOptions: { modelAssetPath: 'vendor/face_landmarker.task', delegate },
    runningMode: 'VIDEO', numFaces: 1,
    outputFaceBlendshapes: true, outputFacialTransformationMatrixes: false,
  });
  try { landmarker = await FaceLandmarker.createFromOptions(files, opts('GPU')); }
  catch (e) { console.warn('GPU delegate failed, using CPU', e); landmarker = await FaceLandmarker.createFromOptions(files, opts('CPU')); }
}

function track(now) {
  if (!landmarker || video.readyState < 2 || video.currentTime === lastVideoTime) return false;
  lastVideoTime = video.currentTime;
  const r = landmarker.detectForVideo(video, now);
  if (!r.faceLandmarks || !r.faceLandmarks.length) return false;
  const bs = {};
  for (const c of r.faceBlendshapes[0].categories) bs[c.categoryName] = c.score;
  const lm = r.faceLandmarks[0], vw = video.videoWidth, vh = video.videoHeight;
  const P = (i) => ({ x: lm[i].x * vw, y: lm[i].y * vh });

  st.blinkL = ema(st.blinkL, bs.eyeBlinkLeft ?? 0, 0.7);
  st.blinkR = ema(st.blinkR, bs.eyeBlinkRight ?? 0, 0.7);
  st.open = ema(st.open, bs.jawOpen ?? 0, 0.55);
  st.pucker = ema(st.pucker, Math.max(bs.mouthPucker ?? 0, bs.mouthFunnel ?? 0), 0.4);
  st.smile = ema(st.smile, ((bs.mouthSmileLeft ?? 0) + (bs.mouthSmileRight ?? 0)) / 2 + ((bs.mouthStretchLeft ?? 0) + (bs.mouthStretchRight ?? 0)) / 4, 0.4);

  // head pose from landmarks, in image coordinates (x right, y down)
  const eR = P(33), eL = P(263), nose = P(1), cR = P(234), cL = P(454), top = P(10), chin = P(152);
  const roll = Math.atan2(eL.y - eR.y, eL.x - eR.x);
  const fw = Math.hypot(cL.x - cR.x, cL.y - cR.y) || 1;
  const yaw = ((nose.x - (cR.x + cL.x) / 2) / fw);
  const fh = Math.hypot(chin.x - top.x, chin.y - top.y) || 1;
  const pitch = ((nose.y - (top.y + chin.y) / 2) / fh);
  if (st.pitch0 === null) st.pitch0 = pitch; else st.pitch0 = ema(st.pitch0, pitch, 0.002);
  st.roll = ema(st.roll, roll, 0.35);
  st.yaw = ema(st.yaw, yaw, 0.35);
  st.pitch = ema(st.pitch, pitch - st.pitch0, 0.35);
  st.px = ema(st.px, (cR.x + cL.x) / 2 / vw - 0.5, 0.25);
  st.py = ema(st.py, (top.y + chin.y) / 2 / vh - 0.5, 0.25);
  return true;
}

/* ---------------- main loop ---------------- */

let tracking = false, lastSeen = -1e9;
let idleBlinkAt = performance.now() + 1500, idleBlinkStart = -1;

function idleBlink(now) {
  if (idleBlinkStart < 0 && now > idleBlinkAt) idleBlinkStart = now;
  if (idleBlinkStart < 0) return 0;
  const t = now - idleBlinkStart;
  if (t > 300) { idleBlinkStart = -1; idleBlinkAt = now + 2200 + Math.random() * 2800; return 0; }
  return t < 60 || t > 230 ? 1 : 2;
}

function eyeLevel(v, sens) {
  const s = v * sens;
  return s > 0.5 ? 2 : s > 0.28 ? 1 : 0;
}

function loop(now) {
  requestAnimationFrame(loop);
  if (!A) return;
  let ok = false;
  if (tracking) { try { ok = track(now); } catch (e) { console.error(e); } }
  if (ok) lastSeen = now;
  const live = tracking && now - lastSeen < 800;
  ui.status.className = tracking ? (live ? 'on' : 'lost') : '';
  ui.status.textContent = tracking ? (live ? '● トラッキング中' : '● 顔を探しています') : '●';

  const mirror = ui.mirror.checked;
  let eyeScreenL, eyeScreenR, mouthIdx;
  const nOpen = A.mouth.open.length;
  if (live) {
    const bs = +ui.blinkSens.value, ms = +ui.mouthSens.value;
    // user's right eye -> her eye on the screen's right when mirrored (like a mirror),
    // and her own right eye (screen left) when not mirrored.
    let userR = eyeLevel(st.blinkR, bs), userL = eyeLevel(st.blinkL, bs);
    if (ui.swapEyes.checked) [userR, userL] = [userL, userR];
    [eyeScreenL, eyeScreenR] = mirror ? [userL, userR] : [userR, userL];
    const open = Math.min(1, Math.max(0, (st.open - 0.03) * ms / 0.42));
    const oi = Math.round(open * (nOpen - 1));
    const wi = st.pucker > 0.38 ? 0 : st.smile > 0.42 ? 2 : 1;
    mouthIdx = wi * nOpen + oi;
    ui.mL.textContent = '○◐●'[eyeScreenL]; ui.mR.textContent = '○◐●'[eyeScreenR];
    ui.mM.textContent = `${oi}${'うあい'[wi]}`;
  } else {
    const b = idleBlink(now);
    eyeScreenL = eyeScreenR = b; mouthIdx = 1 * nOpen + 0;
    ui.mL.textContent = ui.mR.textContent = ui.mM.textContent = '–';
  }
  if (window.__force) [eyeScreenL, eyeScreenR, mouthIdx] = window.__force; // debug/preview hook
  show(eyeScreenL, eyeScreenR, mouthIdx);

  // head motion (CSS transform of the whole picture) + gentle breathing
  const amt = +ui.headAmt.value, sx = mirror ? -1 : 1;
  const breathe = Math.sin(now / 1400) * 0.004;
  let rot = 0, tx = 0, ty = 0, sxk = 1;
  if (live) {
    rot = Math.max(-14, Math.min(14, sx * st.roll * (180 / Math.PI) * 0.6)) * amt;
    tx = sx * (st.yaw * 30 + st.px * 40) * amt;
    ty = (st.pitch * 40 + st.py * 20) * amt;
    sxk = 1 - Math.min(0.08, Math.abs(st.yaw) * 0.25 * amt);
  } else {
    rot = Math.sin(now / 2300) * 0.8;
  }
  ui.rig.style.transform = `translate(${tx}vmin, ${ty}vmin) rotate(${rot}deg) scale(${sxk * (1 + breathe)}, ${1 + breathe})`;
}

/* ---------------- start / UI ---------------- */

async function startCamera() {
  ui.start.disabled = true; ui.start.textContent = 'カメラを準備中…'; ui.err.hidden = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    video.srcObject = stream;
    await video.play();
    await initLandmarker();
    tracking = true;
    ui.intro.hidden = true; ui.panel.hidden = false;
  } catch (e) {
    console.error(e);
    ui.err.hidden = false;
    ui.err.textContent = e && e.name === 'NotAllowedError'
      ? 'カメラの使用が許可されませんでした。ブラウザの設定でカメラを許可してから、もう一度押してね。'
      : 'カメラを起動できませんでした: ' + (e && e.message ? e.message : e);
    ui.start.disabled = false; ui.start.textContent = 'もう一度試す';
  }
}

ui.start.addEventListener('click', startCamera);
$('toggleCam').addEventListener('click', () => { video.hidden = !video.hidden; });
$('hide').addEventListener('click', () => { ui.panel.hidden = true; });
addEventListener('keydown', (e) => {
  if (e.key === 'h' || e.key === 'H') { if (tracking) ui.panel.hidden = !ui.panel.hidden; }
});
const applyMirrorPreview = () => { video.style.transform = ui.mirror.checked ? 'scaleX(-1)' : 'none'; };
ui.mirror.addEventListener('change', applyMirrorPreview);
ui.bg.addEventListener('change', () => { document.body.style.background = ui.bg.value; document.documentElement.style.background = ui.bg.value; });

// restore settings
const KEYS = ['blinkSens', 'mouthSens', 'headAmt', 'mirror', 'swapEyes', 'bg'];
try {
  const saved = JSON.parse(localStorage.getItem('ascii-vtuber') || '{}');
  for (const k of KEYS) if (k in saved) { const el = ui[k]; if (el.type === 'checkbox') el.checked = saved[k]; else el.value = saved[k]; }
} catch {}
const save = () => { const o = {}; for (const k of KEYS) { const el = ui[k]; o[k] = el.type === 'checkbox' ? el.checked : el.value; } localStorage.setItem('ascii-vtuber', JSON.stringify(o)); };
for (const k of KEYS) ui[k].addEventListener('change', save);
ui.bg.dispatchEvent(new Event('change')); applyMirrorPreview();

buildAvatar().then(() => {
  ui.start.disabled = false; ui.start.textContent = 'カメラを起動する';
  requestAnimationFrame(loop);
}).catch((e) => { ui.err.hidden = false; ui.err.textContent = '読み込みに失敗しました: ' + e.message; });
// warm up the tracker in the background so starting is quick
initLandmarker().catch((e) => console.warn('preload failed', e));

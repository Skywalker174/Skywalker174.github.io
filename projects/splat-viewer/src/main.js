// main.js - ui, orbit camera, loading
import { SplatRenderer } from './renderer.js';
import { SplatData, parsePly, parseSplatInto, SPLAT_BYTES } from './loaders.js';
import { demoScene } from './demo.js';

const $ = id => document.getElementById(id);
const r = new SplatRenderer();
const mobile = matchMedia('(pointer: coarse)').matches;

// public sample scenes (antimatter15 / cakewalk on hugging face)
const HF = 'https://huggingface.co/cakewalk/splat-data/resolve/main/';
const SAMPLES = {
  nike: { url: HF + 'nike.splat', mb: 8.7 },
  plush: { url: HF + 'plush.splat', mb: 9 },
  train: { url: HF + 'train.splat', mb: 33 },
  room: { url: HF + 'room.splat', mb: 51 },
};

// ---------- camera ----------
const cam = { target: [0, -1, 0], yaw: 0.6, pitch: 0.35, dist: 7, fovy: 50 * Math.PI / 180, up: [0, -1, 0], auto: true };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = v => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
let bounds = { center: [0, 0, 0], rmax: 10 };

function camFrame() {
  const U = cam.up;
  const e1 = nrm(crs(U, Math.abs(U[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const e2 = crs(U, e1);
  const cp = Math.cos(cam.pitch), o = [0, 1, 2].map(k => cp * (Math.cos(cam.yaw) * e1[k] + Math.sin(cam.yaw) * e2[k]) + Math.sin(cam.pitch) * U[k]);
  const pos = add(cam.target, o, cam.dist);
  const f = o.map(v => -v);
  const right = nrm(crs(f, U));
  const down = crs(f, right);
  const R = [right, down, f];
  const t = R.map(row => -dot(row, pos));
  // depth range for the 16 bit sort key: just what the scene can cover
  const dc = Math.hypot(...sub(pos, bounds.center));
  const far = dc + bounds.rmax;
  const near = Math.max(0.02, cam.dist * 0.01);
  return { R, t, pos, fovy: cam.fovy, near, far: Math.max(far, near + 1), right, down };
}

function frameScene(b, scale = 1) {
  bounds = b;
  cam.target = b.center.slice();
  cam.dist = b.r50 * 2.2 * scale;
  cam.minD = b.r50 * 0.02; cam.maxD = b.rmax * 3;
}

// ---------- input ----------
const canvas = $('view');
const ptrs = new Map();
let lastPinch = 0, lastMid = null;
canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button, shift: e.shiftKey });
  cam.auto = false;
});
canvas.addEventListener('pointermove', e => {
  const p = ptrs.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()];
    const dist = Math.hypot(a.x - b.x, a.y - b.y), mid = [(a.x + b.x) / 2, (a.y + b.y) / 2];
    if (lastPinch) zoom(lastPinch / dist);
    if (lastMid) pan(mid[0] - lastMid[0], mid[1] - lastMid[1]);
    lastPinch = dist; lastMid = mid;
    return;
  }
  if (p.b === 2 || p.b === 1 || p.shift) pan(dx, dy);
  else {
    cam.yaw += dx * 0.006;
    cam.pitch = Math.max(-1.5, Math.min(1.5, cam.pitch + dy * 0.006));
  }
});
const up = e => { ptrs.delete(e.pointerId); lastPinch = 0; lastMid = null; };
canvas.addEventListener('pointerup', up);
canvas.addEventListener('pointercancel', up);
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => { e.preventDefault(); cam.auto = false; zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
canvas.addEventListener('dblclick', () => frameScene(bounds));

function zoom(k) {
  cam.dist = Math.max(cam.minD ?? 0.05, Math.min(cam.maxD ?? 1e4, cam.dist * k));
}
function pan(dx, dy) {
  const f = camFrame();
  const s = cam.dist * 2 * Math.tan(cam.fovy / 2) / canvas.clientHeight;
  cam.target = add(add(cam.target, f.right, -dx * s), f.down, -dy * s);
}
const keys = new Set();
addEventListener('keydown', e => { if (e.target.tagName !== 'INPUT') keys.add(e.code); });
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
function keyMove(dt) {
  if (!keys.size) return;
  const f = camFrame(), s = cam.dist * dt;
  const fwd = nrm(sub(cam.target, f.pos));
  let m = [0, 0, 0];
  if (keys.has('KeyW')) m = add(m, fwd, s);
  if (keys.has('KeyS')) m = add(m, fwd, -s);
  if (keys.has('KeyA')) m = add(m, f.right, -s);
  if (keys.has('KeyD')) m = add(m, f.right, s);
  if (keys.has('KeyQ')) m = add(m, cam.up, -s);
  if (keys.has('KeyE')) m = add(m, cam.up, s);
  cam.target = add(cam.target, m);
  if (keys.size) cam.auto = false;
}

// ---------- options ----------
const opt = { cpuSort: false, sh: true, splatScale: 1 };
function seg(id, fn) {
  const el = $(id);
  el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    for (const x of el.querySelectorAll('button')) x.classList.toggle('on', x === b);
    fn(b.dataset.v);
  });
}
seg('sortMode', v => { opt.cpuSort = v === 'cpu'; });
seg('shMode', v => { opt.sh = v === 'on'; });
$('scale').addEventListener('input', e => { opt.splatScale = +e.target.value; });
$('flip').addEventListener('click', () => { cam.up = cam.up.map(v => -v); cam.pitch = -cam.pitch; });

// ---------- loading ----------
let loadToken = 0;
function setStatus(text, frac = null) {
  $('status').textContent = text;
  $('bar').style.width = frac === null ? '0' : (frac * 100).toFixed(1) + '%';
  $('bar').parentElement.classList.toggle('hidden', frac === null);
}
function setScene(name) {
  for (const b of document.querySelectorAll('#scenes button')) b.classList.toggle('on', b.dataset.s === name);
  $('shRow').classList.toggle('hidden', !r.shDeg);
}

function loadDemo() {
  const tok = ++loadToken;
  const data = demoScene(mobile ? 0.6 : 1);
  if (tok !== loadToken) return;
  r.alloc(data.n, 0);
  r.upload(data);
  frameScene(data.bounds());
  cam.target = [0.7, -1.0, -0.4]; cam.dist = 7.6;
  cam.yaw = 0.6; cam.pitch = 0.42; cam.up = [0, -1, 0]; cam.auto = true;
  setScene('demo');
  setStatus(`Procedural demo · ${data.n.toLocaleString()} splats`);
}

async function loadUrl(url, name) {
  const tok = ++loadToken;
  setScene(name);
  setStatus('Connecting…', 0);
  let res;
  try {
    res = await fetch(url, { mode: 'cors' });
    if (!res.ok) throw new Error(res.status + ' ' + res.statusText);
  } catch (e) {
    if (tok === loadToken) setStatus('Could not download: ' + e.message);
    return;
  }
  const isPly = /\.ply($|\?)/i.test(url);
  const total = +res.headers.get('content-length') || 0;
  if (isPly || !total || !res.body) {
    const ab = await res.arrayBuffer();
    if (tok !== loadToken) return;
    return useBuffer(ab, isPly ? 'x.ply' : 'x.splat', name);
  }
  // stream .splat and draw while it downloads
  const cap = Math.floor(total / SPLAT_BYTES);
  const data = new SplatData(cap);
  r.alloc(cap, 0);
  const all = new Uint8Array(cap * SPLAT_BYTES);
  let got = 0, parsed = 0, framed = false;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (tok !== loadToken) { reader.cancel(); return; }
    if (done) break;
    const take = Math.min(value.length, all.length - got);
    all.set(value.subarray(0, take), got);
    got += take;
    const ready = Math.floor(got / SPLAT_BYTES);
    if (ready > parsed) {
      parseSplatInto(data, all, parsed, ready);
      r.upload(data, parsed, ready);
      parsed = ready;
      if (!framed && parsed > Math.min(cap, 30000)) { frameScene(data.bounds()); cam.yaw = 0; cam.pitch = 0.2; cam.up = [0, -1, 0]; cam.auto = false; framed = true; }
    }
    setStatus(`${name} · ${(got / 1048576).toFixed(1)} / ${(total / 1048576).toFixed(1)} MB`, got / total);
  }
  if (!framed) { frameScene(data.bounds()); cam.auto = false; }
  setStatus(`${name} · ${data.n.toLocaleString()} splats`);
}

function useBuffer(ab, fname, label) {
  let data;
  try {
    if (/\.ply$/i.test(fname)) data = parsePly(ab);
    else {
      const n = Math.floor(ab.byteLength / SPLAT_BYTES);
      data = new SplatData(n);
      parseSplatInto(data, new Uint8Array(ab), 0, n);
    }
  } catch (e) {
    setStatus('Could not read file: ' + e.message);
    return;
  }
  r.alloc(data.n, data.shDeg || 0);
  r.upload(data);
  frameScene(data.bounds());
  cam.yaw = 0; cam.pitch = 0.2; cam.up = [0, -1, 0]; cam.auto = false;
  setScene(label);
  const sh = data.fileDeg ? ` · SH degree ${r.shDeg}${r.shDeg < data.fileDeg ? ' (reduced)' : ''}` : '';
  setStatus(`${label} · ${data.n.toLocaleString()} splats${sh}`);
}

async function loadFile(file) {
  ++loadToken;
  setStatus(`Reading ${file.name}…`, 0.5);
  const ab = await file.arrayBuffer();
  useBuffer(ab, file.name, file.name);
}

$('scenes').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const s = b.dataset.s;
  if (s === 'demo') loadDemo();
  else if (s === 'file') $('file').click();
  else loadUrl(SAMPLES[s].url, s);
});
$('file').addEventListener('change', e => { const f = e.target.files[0]; if (f) loadFile(f); e.target.value = ''; });
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('drag'); });
addEventListener('dragleave', () => document.body.classList.remove('drag'));
addEventListener('drop', e => {
  e.preventDefault(); document.body.classList.remove('drag');
  const f = e.dataTransfer.files[0]; if (f) loadFile(f);
});
$('collapse').addEventListener('click', () => document.body.classList.toggle('mini'));
// small screens start with the panel folded so the scene is visible
if (matchMedia('(max-width: 600px)').matches) document.body.classList.add('mini');

// ---------- loop ----------
let last = performance.now(), fps = 60, statT = 0;
function loop(now) {
  if (window.__stop) return;
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  fps += (1 / Math.max(dt, 1e-3) - fps) * 0.05;
  if (cam.auto) cam.yaw += dt * 0.12;
  keyMove(dt);
  r.resize(mobile ? 1.5 : 2);
  r.frame(camFrame(), opt);
  statT -= dt;
  if (statT <= 0) { statT = 0.25; showStats(); }
  requestAnimationFrame(loop);
}

function showStats() {
  const s = r.stats, f = (x, d = 2) => x.toFixed(d);
  const rows = [
    ['Splats', r.n.toLocaleString()],
    ['Visible', opt.cpuSort ? '—' : s.visible.toLocaleString()],
    ['FPS', f(fps, 0)],
  ];
  if (r.timing) {
    rows.push(['Project', f(s.pre) + ' ms'], ['Sort', opt.cpuSort ? 'CPU' : f(s.sort) + ' ms'], ['Draw', f(s.draw) + ' ms']);
  }
  if (opt.cpuSort) rows.push(['CPU sort', f(s.cpuSort, 1) + ' ms']);
  $('stats').innerHTML = rows.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('') +
    (r.timing ? '' : '<p class="note">GPU timers unavailable in this browser</p>');
}

async function boot() {
  try {
    await r.init(canvas);
  } catch (e) {
    $('nogpu').classList.remove('hidden');
    $('gpuErr').textContent = String(e.message || e);
    return;
  }
  r.device.lost.then(i => { if (i.reason !== 'destroyed') { $('nogpu').classList.remove('hidden'); $('gpuErr').textContent = 'GPU device lost: ' + i.message; } });
  const q = new URLSearchParams(location.search);
  if (q.get('url')) loadUrl(q.get('url'), q.get('url').split('/').pop());
  else if (SAMPLES[q.get('scene')]) loadUrl(SAMPLES[q.get('scene')].url, q.get('scene'));
  else loadDemo();
  if (q.get('sort') === 'cpu') $('sortMode').querySelector('[data-v=cpu]').click();
  requestAnimationFrame(t => { last = t; loop(t); });
}
boot();

window.__sv = { r, cam, opt, camFrame, loadDemo, useBuffer, frameScene, get bounds() { return bounds; } };
window.__resume = t => { last = t; loop(t); };

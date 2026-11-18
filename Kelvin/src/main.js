// main.js - screens, game loop, saving
import { Game, CFG, FIRE, ICE } from './game.js';
import { LEVELS } from './levels.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { Sfx } from './audio.js';
import { Touch, isTouch } from './touch.js';

const $ = id => document.getElementById(id);
const screens = ['title', 'select', 'how', 'pause', 'result', 'nogpu'];

const input = new Input();
const sfx = new Sfx();
const renderer = new Renderer();

// phones / tablets get on-screen buttons
let touch = null;
if (isTouch) {
  document.body.classList.add('touch');
  renderer.maxDpr = 1.5;
  touch = new Touch($('pad'), a => { toast(a ? 'Kelvin' : 'Celsius', 'Now playing'); markActive(); });
  input.touch = touch;
}
const portrait = () => isTouch && innerHeight > innerWidth;
function markActive() {
  const solo = touch && touch.mode === 1;
  $('hudFire').classList.toggle('me', !!solo && touch.active === 0);
  $('hudIce').classList.toggle('me', !!solo && touch.active === 1);
  $('btnMode').textContent = touch?.mode === 2 ? '2P' : '1P';
  layoutPad();
}
// leave room on the sides for the buttons, more for two players
function layoutPad() {
  if (!touch) return;
  const side = Math.min(innerWidth * 0.17, touch.mode === 2 ? 150 : 120);
  renderer.padX = mode === 'play' || mode === 'pause' ? side : 0;
  document.body.style.setProperty('--padw', side + 'px');
}
// key names in hints mean nothing on a phone
const touchHint = h => !isTouch ? h : h.replace(/holds S/g, 'uses Heat').replace(/holds ↓/g, 'uses Chill').replace(/\(S\)/g, '(Heat)');

let mode = 'title';          // title | select | how | play | pause | result
let levelIdx = 0;
let game = new Game(LEVELS[0]);
let acc = 0;
let last = performance.now();
let fadeIn = 1;              // black -> scene after (re)start
let flash = 0;
let wonT = -1;
let pendingJump = [false, false];

// ---------- save ----------
const SAVE_KEY = 'kelvin-save-v1';
let save = { unlocked: 1, best: {} };
try { save = { ...save, ...JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') }; } catch (e) { /* private mode etc */ }
function writeSave() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { } }

const fmt = t => {
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
};
const RANKS = ['S', 'A', 'B', 'C'];

// ---------- screens ----------
function show(name) {
  for (const s of screens) $(s).classList.toggle('hidden', s !== name);
  if (name !== null && name !== 'pause') $('hint').classList.add('hidden');
  $('hud').classList.toggle('hidden', !(name === 'play' || name === 'pause'));
  mode = name === null ? 'play' : name;
  document.body.classList.toggle('playing', mode === 'play' || mode === 'pause');
  layoutPad();
}

function startLevel(i) {
  levelIdx = i;
  game = new Game(LEVELS[i]);
  acc = 0; fadeIn = 1; wonT = -1;
  $('hudLevel').textContent = i + 1;
  $('hudName').textContent = LEVELS[i].name;
  show(null);
  for (const s of screens) $(s).classList.add('hidden');
  $('hud').classList.remove('hidden');
  mode = 'play';
  document.body.classList.add('playing');
  layoutPad();
  touch?.clear();
  toast(LEVELS[i].name, `Level ${i + 1}`);
  // the level's hint stays at the bottom the whole time
  $('hint').textContent = touchHint(LEVELS[i].hint || '');
  $('hint').classList.toggle('hidden', !LEVELS[i].hint);
}

let toastTimer = 0;
function toast(text, small = '') {
  const t = $('toast');
  t.innerHTML = (small ? `<small>${small}</small>` : '') + text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
}

function buildCards() {
  const box = $('cards');
  box.innerHTML = '';
  LEVELS.forEach((lv, i) => {
    const locked = i >= save.unlocked;
    const b = save.best[i];
    const el = document.createElement('button');
    el.className = 'card' + (locked ? ' locked' : '');
    el.innerHTML = `<div class="num">${i + 1}</div><div class="nm">${lv.name}</div>
      <div class="meta"><span>${b ? 'Best ' + fmt(b.time) : 'Not cleared'}</span><span class="rk">${b ? b.rank : ''}</span></div>`;
    if (!locked) el.onclick = () => { sfx.play('click'); startLevel(i); };
    else el.disabled = true;
    box.appendChild(el);
  });
}

function showResult() {
  const time = game.time, gems = game.sparksGot(), rank = game.rank();
  const prev = save.best[levelIdx];
  const better = !prev || RANKS.indexOf(rank) < RANKS.indexOf(prev.rank) || (rank === prev.rank && time < prev.time);
  if (better) save.best[levelIdx] = { time, gems, rank };
  save.unlocked = Math.max(save.unlocked, Math.min(LEVELS.length, levelIdx + 2));
  writeSave();
  $('resLevel').textContent = `Level ${levelIdx + 1} · ${LEVELS[levelIdx].name}`;
  const r = $('resRank');
  r.textContent = rank; r.className = 'rank r-' + rank;
  $('resTime').textContent = fmt(time);
  $('resGems').textContent = `${gems} / ${game.sparkTotal}`;
  const b = save.best[levelIdx];
  $('resBest').textContent = better ? 'New!' : `${b.rank} · ${fmt(b.time)}`;
  const last = levelIdx >= LEVELS.length - 1;
  $('btnNext').textContent = last ? 'Title' : 'Next';
  show('result');
}

function pause(on) {
  if (on && mode === 'play') { show('pause'); $('btnResume').focus(); }
  else if (!on && mode === 'pause') {
    if (portrait()) return;
    show(null); for (const s of screens) $(s).classList.add('hidden'); $('hud').classList.remove('hidden'); mode = 'play';
    document.body.classList.add('playing');
    if (LEVELS[levelIdx].hint) $('hint').classList.remove('hidden');
  }
  touch?.clear();
}

// ---------- buttons ----------
const click = (id, fn) => $(id).addEventListener('click', () => { sfx.unlock(); sfx.play('click'); fn(); });
click('btnPlay', () => { goFull(); startLevel(Math.min(save.unlocked - 1, LEVELS.length - 1)); });
click('btnMode', () => { touch.setMode(touch.mode === 2 ? 1 : 2); toast(touch.mode === 2 ? 'Two players' : 'One player', 'Controls'); markActive(); });
// android: go fullscreen + landscape on the first tap. iphone ignores this, fine
function goFull() {
  if (!isTouch || document.fullscreenElement) return;
  const el = document.documentElement;
  el.requestFullscreen?.({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape')).catch(() => { });
}
addEventListener('resize', () => { if (portrait() && mode === 'play') pause(true); layoutPad(); });
click('btnLevels', () => { buildCards(); show('select'); });
click('btnHow', () => show('how'));
document.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', () => { sfx.play('click'); toTitle(); }));
click('btnPause', () => pause(true));
click('btnResume', () => pause(false));
click('btnRestart', () => startLevel(levelIdx));
click('btnQuit', () => toTitle());
click('btnMute', () => setMute(!sfx.muted));
click('btnRetry', () => startLevel(levelIdx));
click('btnResLevels', () => { buildCards(); show('select'); });
click('btnNext', () => levelIdx >= LEVELS.length - 1 ? toTitle() : startLevel(levelIdx + 1));

function toTitle() {
  game = new Game(LEVELS[0]);
  fadeIn = 1;
  show('title');
}
function setMute(m) {
  sfx.setMuted(m);
  $('btnMute').textContent = `Sound: ${m ? 'off' : 'on'}`;
}
addEventListener('pointerdown', () => sfx.unlock(), { once: true });
addEventListener('keydown', () => sfx.unlock(), { once: true });

// ---------- loop ----------
function handleKeys() {
  if (input.pressed('Escape') || input.pressed('KeyP')) {
    if (mode === 'play') pause(true);
    else if (mode === 'pause') pause(false);
    else if (mode === 'select' || mode === 'how') toTitle();
  }
  if (input.pressed('KeyM')) setMute(!sfx.muted);
  if (mode === 'play' && input.pressed('KeyR')) startLevel(levelIdx);
  if (mode === 'title' && (input.pressed('Enter') || input.pressed('Space'))) $('btnPlay').click();
  if (mode === 'result' && input.pressed('Enter')) $('btnNext').click();
}

function updateHud() {
  $('hudTime').textContent = fmt(game.time);
  $('hudSparks').textContent = `${game.sparksGot()}/${game.sparkTotal}`;
  // little temperature read-outs for both spirits
  const [f, i] = game.players;
  $('hudFire').classList.toggle('on', !!f?.act);
  $('hudIce').classList.toggle('on', !!i?.act);
}

function frame(now) {
  if (window.__stop) return;    // test hook
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  handleKeys();

  let inp = [{}, {}];
  if (mode === 'play') inp = input.poll();
  else input.poll();
  // on fast screens a frame can be shorter than one physics step,
  // so hold on to a jump press until a step actually uses it
  inp.forEach((p, k) => { if (p.jumpPressed) pendingJump[k] = true; });

  const events = [];
  renderer.simulate(game, dt, mode !== 'pause' && game.state === 'play');
  if (mode !== 'pause') {
    acc += dt;
    while (acc >= CFG.dt) {
      const use = inp.map((p, k) => ({ ...p, jumpPressed: pendingJump[k] }));
      pendingJump = [false, false];
      game.step(use);
      events.push(...game.takeEvents());
      acc -= CFG.dt;
    }
  }

  for (const e of events) {
    const elem = e.who !== undefined ? game.players[e.who]?.elem : undefined;
    if (mode === 'play') sfx.play(e.type, elem);
    if (e.type === 'spark') flash = 0.06;
    if (e.type === 'death') flash = 0.12;
    if (e.type === 'respawn') fadeIn = 1;
    if (e.type === 'win') { wonT = 0; flash = 0.25; }
  }

  // fades: death fades out, (re)start fades in
  let fade = 0;
  if (game.state === 'dead') fade = Math.min(1, Math.max(0, (game.stateT - 0.55) / 0.6));
  fadeIn = Math.max(0, fadeIn - dt * 2.2);
  fade = Math.max(fade, fadeIn);
  flash = Math.max(0, flash - dt * 0.8);

  if (wonT >= 0 && mode === 'play') {
    wonT += dt;
    if (wonT > 1.4) { wonT = -1; showResult(); }
  }

  if (mode === 'play') updateHud();

  try {
    renderer.frame(game, dt, events, { fade: mode === 'title' ? Math.max(fade, 0.0) : fade, flash });
  } catch (e) {
    console.error(e);
  }
  input.endFrame();
  requestAnimationFrame(frame);
}

async function boot() {
  try {
    await renderer.init($('view'));
    renderer.device.lost.then(info => {
      if (info.reason !== 'destroyed') { $('gpuErr').textContent = 'GPU device lost: ' + info.message; show('nogpu'); }
    });
  } catch (e) {
    $('gpuErr').textContent = String(e.message || e);
    show('nogpu');
    return;
  }
  show('title');
  requestAnimationFrame(t => { last = t; frame(t); });
}
boot();
markActive();
if (isTouch) $('btnMode').classList.remove('hidden');

// for quick testing from the console
window.__fi = { startLevel, renderer, get game() { return game; } };
window.__resume = t => { last = t; frame(t); };

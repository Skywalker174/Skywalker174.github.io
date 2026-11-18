// Browser entry point: input, fixed-step loop, HUD. Rules live in game.js, drawing in render.js.
import { createMatch, step, botInput, STEP, WIN_SCORE } from './game.js';
import { createRenderer, COLORS } from './render.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const NAMES = ['Amber', 'Cyan', 'Rose'];
// Player 1: W A S D to move, Space or F to dash.  Player 2: arrow keys, Enter or / to dash.
const KEYS = [
  { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', dash: ['Space', 'KeyF'] },
  { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', dash: ['Enter', 'Slash', 'ShiftRight'] }];
const held = new Set(), stick = { x: 0, y: 0, dash: false };
const tapped = [false, false];              // a dash press is kept until the next physics step, so quick taps are never lost
let human = [true, false, false];              // player 2 is a computer until someone uses its keys
let match, matchId = 0, renderer, accumulator = 0, last = 0, hudClock = 0;
let seed = parseInt(params.get('seed')) || (Date.now() % 100000);
if (params.has('demo')) human = [false, false, false];   // all computer players, for automated checks

function newMatch() { match = createMatch({ players: 3, seed: seed++ }); matchId++; buildHud(); }

function inputFor(i) {
  if (!human[i]) return botInput(match, i);
  const k = KEYS[i], on = code => held.has(code) ? 1 : 0;
  const input = { x: on(k.right) - on(k.left), y: on(k.down) - on(k.up), dash: tapped[i] || k.dash.some(code => held.has(code)) };
  if (i === 0) { input.x += stick.x; input.y += stick.y; input.dash = input.dash || stick.dash; }
  return input;
}

function press(code) {
  held.add(code);
  KEYS.forEach((k, i) => { if (k.dash.includes(code)) tapped[i] = true; });
  const two = KEYS[1];
  if (!human[1] && [two.up, two.down, two.left, two.right, ...two.dash].includes(code)) { human[1] = true; buildHud(); }
  if (match.phase === 'match' && [...KEYS[0].dash, ...KEYS[1].dash].includes(code)) newMatch();
}

function buildHud() {
  $('scores').innerHTML = match.players.map((p, i) => {
    const c = COLORS[i].map(v => Math.round(v * 255)).join(',');
    const pips = Array.from({ length: WIN_SCORE }, () => '<i></i>').join('');
    return `<span style="--c: rgb(${c})"><b>${NAMES[i]}</b>${human[i] ? '' : '<small>CPU</small>'}<em id="dmg${i}">0%</em>${pips}</span>`;
  }).join('');
  updateHud();
}

function updateHud() {
  const m = match;
  m.players.forEach((p, i) => {
    $(`dmg${i}`).textContent = `${Math.round(p.damage * 100)}%`;
    $(`dmg${i}`).parentElement.classList.toggle('out', !p.alive);
    $(`dmg${i}`).parentElement.querySelectorAll('i').forEach((pip, n) => pip.classList.toggle('on', n < p.score));
  });
  $('banner').textContent =
    m.phase === 'countdown' ? (m.round === 0 ? 'Knock the others off the platform' : 'Ready')
    : m.phase === 'over' ? (m.roundWinner < 0 ? 'Nobody left standing' : `${NAMES[m.roundWinner]} takes the round`)
    : m.phase === 'match' ? `${NAMES[m.champion]} wins the match` : '';
  $('sub').textContent = m.phase === 'match' ? 'Press a dash key or tap Dash to play again'
    : m.phase === 'countdown' && !human[1] ? 'Second player: press an arrow key to join' : '';
}

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000 || 0);
  last = now;
  accumulator += dt;
  while (accumulator >= STEP) {
    step(match, match.players.map((_, i) => inputFor(i)));
    accumulator -= STEP; tapped[0] = tapped[1] = false;
  }
  if ((hudClock += dt) > 0.1) { hudClock = 0; updateHud(); }
  renderer.draw(match, now / 1000, matchId);
  requestAnimationFrame(frame);
}

addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Slash'].includes(e.code)) e.preventDefault();
  if (!e.repeat) press(e.code);
});
addEventListener('keyup', e => held.delete(e.code));
addEventListener('blur', () => held.clear());

// Touch: drag anywhere on the left half to steer (a floating stick), tap Dash on the right.
const zone = $('stickzone'), knob = $('knob');
let origin = null;
zone.addEventListener('pointerdown', e => { e.preventDefault(); zone.setPointerCapture(e.pointerId); origin = { x: e.clientX, y: e.clientY };
  knob.style.left = `${e.clientX}px`; knob.style.top = `${e.clientY}px`; knob.hidden = false; });
zone.addEventListener('pointermove', e => {
  if (!origin) return;
  const dx = e.clientX - origin.x, dy = e.clientY - origin.y, len = Math.hypot(dx, dy), reach = 44;
  stick.x = len > 6 ? dx / Math.max(len, reach) : 0; stick.y = len > 6 ? dy / Math.max(len, reach) : 0;
  knob.style.transform = `translate(${stick.x * reach}px, ${stick.y * reach}px)`;
});
const letGo = () => { origin = null; stick.x = stick.y = 0; knob.hidden = true; knob.style.transform = ''; };
zone.addEventListener('pointerup', letGo); zone.addEventListener('pointercancel', letGo);
$('dash').addEventListener('pointerdown', e => { e.preventDefault(); stick.dash = true; tapped[0] = true; if (match.phase === 'match') newMatch(); });
for (const end of ['pointerup', 'pointercancel', 'pointerleave']) $('dash').addEventListener(end, () => { stick.dash = false; });

try {
  renderer = await createRenderer($('stage'), { offscreen: params.has('offscreen') });
  // Hooks for automated checks: read pixels, press keys, inspect the match.
  window.ringout = { snapshot: () => renderer.snapshot(), match: () => match, press, release: code => held.delete(code) };
  newMatch();
  requestAnimationFrame(frame);
} catch (error) {
  $('banner').textContent = 'WebGPU is required';
  $('sub').textContent = `${error.message} Try a current version of Chrome, Edge or Safari.`;
}

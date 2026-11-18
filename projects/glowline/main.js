// Browser entry point: input, fixed-step loop, HUD. Rules live in game.js, drawing in render.js.
import { createMatch, step, botInput, STEP, WIN_SCORE } from './game.js';
import { createRenderer, COLORS } from './render.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const NAMES = ['Amber', 'Cyan', 'Rose'];
// Player 1: A / D.  Player 2: left / right arrows.  Both keys together (or W / up) = hop.
const KEYS = [{ left: 'KeyA', right: 'KeyD', hop: 'KeyW' }, { left: 'ArrowLeft', right: 'ArrowRight', hop: 'ArrowUp' }];
const held = new Set();                        // keyboard codes and touch button ids, in one set
let human = [true, false, false];              // rider 2 is a computer until someone uses its keys
let match, matchId = 0, renderer, accumulator = 0, last = 0, seed = parseInt(params.get('seed')) || (Date.now() % 100000);
if (params.has('demo')) human = [false, false, false];   // all computer riders, for automated checks

function newMatch() { match = createMatch({ riders: 3, seed: seed++ }); matchId++; }

function inputFor(i) {
  if (!human[i]) return botInput(match, i);
  const k = KEYS[i], left = held.has(k.left) || held.has(`p${i}left`), right = held.has(k.right) || held.has(`p${i}right`);
  return { turn: (right ? 1 : 0) - (left ? 1 : 0), hop: held.has(k.hop) || (left && right) };
}

function press(code) {
  held.add(code);
  if (!human[1] && (Object.values(KEYS[1]).includes(code) || code.startsWith('p1'))) { human[1] = true; updateHud(); }
  if ((code === 'Enter' || code === 'Space' || code.startsWith('p')) && match.phase === 'match') newMatch();
}

function updateHud() {
  $('scores').innerHTML = match.riders.map((r, i) => {
    const c = COLORS[i].map(v => Math.round(v * 255)).join(',');
    const pips = Array.from({ length: WIN_SCORE }, (_, n) => `<i class="${n < r.score ? 'on' : ''}"></i>`).join('');
    return `<span style="--c: rgb(${c})"><b>${NAMES[i]}</b>${human[i] ? '' : '<small>CPU</small>'}${pips}</span>`;
  }).join('');
  const m = match;
  $('banner').textContent =
    m.phase === 'countdown' ? (m.round === 0 ? 'Steer left and right. Do not touch a trail.' : 'Ready')
    : m.phase === 'over' ? (m.roundWinner < 0 ? 'Everyone crashed' : `${NAMES[m.roundWinner]} takes the round`)
    : m.phase === 'match' ? `${NAMES[m.champion]} wins the match` : '';
  $('sub').textContent = m.phase === 'match' ? 'Press Enter or tap a button to play again'
    : m.phase === 'countdown' && !human[1] ? 'Second player: press an arrow key to join' : '';
  $('join').hidden = human[1];
}

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000 || 0);
  last = now;
  accumulator += dt;
  let phase = match.phase, round = match.round;
  while (accumulator >= STEP) {
    step(match, match.riders.map((_, i) => inputFor(i)));
    accumulator -= STEP;
  }
  if (phase !== match.phase || round !== match.round) updateHud();
  renderer.draw(match, now / 1000, matchId);
  requestAnimationFrame(frame);
}

addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (!e.repeat) press(e.code);
});
addEventListener('keyup', e => held.delete(e.code));
addEventListener('blur', () => held.clear());
for (const id of ['p0left', 'p0right', 'p1left', 'p1right']) {
  const button = $(id);
  button.addEventListener('pointerdown', e => { e.preventDefault(); press(id); });
  for (const end of ['pointerup', 'pointercancel', 'pointerleave']) button.addEventListener(end, () => held.delete(id));
}

try {
  renderer = await createRenderer($('stage'), { offscreen: params.has('offscreen') });
  // Hooks for automated checks: read pixels, press keys, inspect the match.
  window.glowline = { snapshot: () => renderer.snapshot(), match: () => match, press, release: code => held.delete(code) };
  newMatch(); updateHud();
  requestAnimationFrame(frame);
} catch (error) {
  $('banner').textContent = 'WebGPU is required';
  $('sub').textContent = `${error.message} Try a current version of Chrome, Edge or Safari.`;
}

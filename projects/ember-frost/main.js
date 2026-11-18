// Browser entry point: input, fixed-step loop, HUD. Rules live in game.js, drawing in render.js.
import { createGame, step, gemCount, STEP, EMBER, FROST } from './game.js';
import { LEVELS } from './levels.js';
import { createRenderer } from './render.js';

const $ = id => document.getElementById(id);
const keys = new Set(), touch = { left: false, right: false, jump: false };
let levelIndex = Math.max(0, Math.min(LEVELS.length - 1, (parseInt(new URLSearchParams(location.search).get('level')) || 1) - 1));
let game, renderer, active = EMBER, deaths = 0, totalTime = 0, totalGems = 0, deadFor = 0, accumulator = 0, last = 0;

function load(index) {
  levelIndex = index;
  game = createGame(LEVELS[index]);
  renderer?.resetTrails();
  deadFor = 0;
  $('level').textContent = `${index + 1}/${LEVELS.length}  ${game.name}`;
  $('hint').textContent = game.hint;
  $('overlay').hidden = true;
}

function readInput() {
  const pad = who => who === active
    ? { x: (touch.right ? 1 : 0) - (touch.left ? 1 : 0), jump: touch.jump } : { x: 0, jump: false };
  const ember = pad(EMBER), frost = pad(FROST);
  ember.x += (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
  ember.jump = ember.jump || keys.has('ArrowUp');
  frost.x += (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
  frost.jump = frost.jump || keys.has('KeyW');
  return [ember, frost];
}

function showOverlay(title, text, button, action) {
  $('overlay-title').textContent = title;
  $('overlay-text').textContent = text;
  $('overlay-button').textContent = button;
  $('overlay-button').onclick = action;
  $('overlay').hidden = false;
}

function advance() {
  if ($('overlay').hidden) return;
  $('overlay-button').click();
}

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000 || 0);
  last = now;
  if (game.status === 'play') {
    accumulator += dt;
    const input = readInput();
    while (accumulator >= STEP && game.status === 'play') { step(game, input); accumulator -= STEP; }
    if (game.status === 'dead') deaths++;
    if (game.status === 'won') {
      totalTime += game.time; totalGems += gemCount(game).taken;
      const finalLevel = levelIndex === LEVELS.length - 1;
      const gems = gemCount(game);
      if (finalLevel) {
        const all = LEVELS.reduce((n, l) => n + createGame(l).gems.length, 0);
        showOverlay('All levels complete', `Time ${totalTime.toFixed(1)} s · gems ${totalGems}/${all} · retries ${deaths}`,
          'Play again', () => { deaths = totalTime = totalGems = 0; load(0); });
      } else {
        showOverlay('Level complete', `Time ${game.time.toFixed(1)} s · gems ${gems.taken}/${gems.total}`,
          'Next level', () => load(levelIndex + 1));
      }
    }
  } else if (game.status === 'dead') {
    deadFor += dt;
    if (deadFor > 0.9) load(levelIndex);      // short pause, then retry the level
  }
  const gems = gemCount(game);
  $('stats').textContent = `gems ${gems.taken}/${gems.total}  ·  ${game.time.toFixed(1)} s  ·  retries ${deaths}`;
  document.body.classList.toggle('dead', game.status === 'dead');
  renderer.draw(game, now / 1000);
  requestAnimationFrame(frame);
}

addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.code === 'KeyR') load(levelIndex);
  if (e.code === 'Enter' || e.code === 'Space') advance();
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

// Touch: one set of buttons drives the active character; "swap" changes who that is.
for (const name of ['left', 'right', 'jump']) {
  const button = $(name);
  const set = on => e => { e.preventDefault(); touch[name] = on; };
  button.addEventListener('pointerdown', set(true));
  for (const end of ['pointerup', 'pointercancel', 'pointerleave']) button.addEventListener(end, set(false));
}
const showActive = () => { $('swap').textContent = active === EMBER ? 'Ember' : 'Frost'; $('swap').dataset.who = active; };
$('swap').addEventListener('click', () => { active = active === EMBER ? FROST : EMBER; showActive(); });
$('restart').addEventListener('click', () => load(levelIndex));
showActive();

try {
  renderer = await createRenderer($('stage'), { offscreen: new URLSearchParams(location.search).has('offscreen') });
  window.emberFrost = { snapshot: () => renderer.snapshot() };   // for automated visual checks
  load(levelIndex);
  requestAnimationFrame(frame);
} catch (error) {
  $('overlay-title').textContent = 'WebGPU is required';
  $('overlay-text').textContent = `${error.message} Try a current version of Chrome, Edge or Safari.`;
  $('overlay-button').hidden = true;
  $('overlay').hidden = false;
}

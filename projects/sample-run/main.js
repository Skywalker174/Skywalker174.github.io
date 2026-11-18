// Browser entry point: input, fixed-step loop, HUD. Rules live in game.js, drawing in render.js.
import { createGame, step, STEP, SEAL, DRONE } from './game.js';
import { LEVELS } from './levels.js';
import { createRenderer } from './render.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const keys = new Set(), touch = { left: false, right: false, up: false, down: false, act: false };
let levelIndex = Math.max(0, Math.min(LEVELS.length - 1, (parseInt(params.get('level')) || 1) - 1));
let game, renderer, active = SEAL, retries = 0, totalTime = 0, lostFor = 0, accumulator = 0, last = 0;

function load(index) {
  levelIndex = index;
  game = createGame(LEVELS[index]);
  renderer?.resetTrails();
  lostFor = 0;
  $('level').textContent = `${index + 1}/${LEVELS.length}  ${game.name}`;
  $('hint').textContent = game.hint;
  $('overlay').hidden = true;
}

// Keyboard: seal on A/D/W, drone on the arrow keys with Space to fold and unfold.
// Touch: one pad drives whichever body is active.
function readInput() {
  const k = code => keys.has(code) ? 1 : 0, b = flag => flag ? 1 : 0;
  const pad = active === SEAL ? SEAL : DRONE;
  const seal = { x: k('KeyD') - k('KeyA'), jump: keys.has('KeyW') };
  const drone = { x: k('ArrowRight') - k('ArrowLeft'), y: k('ArrowDown') - k('ArrowUp'), lock: keys.has('Space') };
  if (pad === SEAL) { seal.x += b(touch.right) - b(touch.left); seal.jump = seal.jump || touch.up || touch.act; }
  else { drone.x += b(touch.right) - b(touch.left); drone.y += b(touch.down) - b(touch.up); drone.lock = drone.lock || touch.act; }
  return [seal, drone];
}

function showOverlay(title, text, button, action) {
  $('overlay-title').textContent = title;
  $('overlay-text').textContent = text;
  $('overlay-button').textContent = button;
  $('overlay-button').onclick = action;
  $('overlay').hidden = false;
}

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000 || 0);
  last = now;
  if (game.status === 'play') {
    accumulator += dt;
    const input = readInput();
    while (accumulator >= STEP && game.status === 'play') { step(game, input); accumulator -= STEP; }
    if (game.status === 'lost') retries++;
    if (game.status === 'won') {
      totalTime += game.time;
      if (levelIndex === LEVELS.length - 1)
        showOverlay('All samples delivered', `Total time ${totalTime.toFixed(1)} s · retries ${retries}`,
          'Play again', () => { retries = totalTime = 0; load(0); });
      else showOverlay('Samples delivered', `Time ${game.time.toFixed(1)} s`, 'Next level', () => load(levelIndex + 1));
    }
  } else if (game.status === 'lost') {
    lostFor += dt;
    if (lostFor > 0.8) load(levelIndex);         // short pause, then retry the level
  }
  const got = game.crystals.filter(c => c.taken).length;
  $('stats').textContent = `samples ${got}/${game.crystals.length}  ·  ${game.time.toFixed(1)} s  ·  retries ${retries}`;
  document.body.classList.toggle('lost', game.status === 'lost');
  renderer.draw(game, now / 1000);
  requestAnimationFrame(frame);
}

addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.code === 'KeyR') load(levelIndex);
  if (e.code === 'Enter' && !$('overlay').hidden) $('overlay-button').click();
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

for (const name of Object.keys(touch)) {
  const button = $(name);
  const set = on => e => { e.preventDefault(); touch[name] = on; };
  button.addEventListener('pointerdown', set(true));
  for (const end of ['pointerup', 'pointercancel', 'pointerleave']) button.addEventListener(end, set(false));
}
const showActive = () => {
  $('swap').textContent = active === SEAL ? 'Seal' : 'Drone';
  $('act').textContent = active === SEAL ? 'Jump' : 'Fold';
  $('down').style.visibility = active === SEAL ? 'hidden' : 'visible';
};
$('swap').addEventListener('click', () => { active = active === SEAL ? DRONE : SEAL; showActive(); });
$('restart').addEventListener('click', () => load(levelIndex));
showActive();

try {
  renderer = await createRenderer($('stage'), { offscreen: params.has('offscreen') });
  // Hooks for automated checks: read pixels, and drive the game without a keyboard.
  window.sampleRun = { snapshot: () => renderer.snapshot(), game: () => game, press: code => keys.add(code), release: code => keys.delete(code) };
  load(levelIndex);
  requestAnimationFrame(frame);
} catch (error) {
  $('overlay-title').textContent = 'WebGPU is required';
  $('overlay-text').textContent = `${error.message} Try a current version of Chrome, Edge or Safari.`;
  $('overlay-button').hidden = true;
  $('overlay').hidden = false;
}

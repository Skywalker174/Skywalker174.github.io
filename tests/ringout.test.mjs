import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, step, botInput, fingerprint, fromCentre, ARENA, STEP, WIN_SCORE, PUCK_RADIUS,
  DASH_COOLDOWN, RING_START, RING_END } from '../projects/ringout/game.js';

const idle = { x: 0, y: 0, dash: false };
const run = (m, seconds, inputs = () => []) => { for (let i = 0; i < seconds / STEP; i++) step(m, inputs(m)); };
const start = options => { const m = createMatch(options); run(m, 1.25); return m; };   // skip the countdown
const place = (m, i, x, y, vx = 0, vy = 0) => Object.assign(m.players[i], { x: ARENA.cx + x, y: ARENA.cy + y, vx, vy, alive: true });
const speed = p => Math.hypot(p.vx, p.vy);
const bots = m => m.players.map((_, i) => botInput(m, i));

test('pucks wait for the countdown, accelerate, and settle at a top speed', () => {
  const m = createMatch({ players: 2, seed: 1 });
  const x0 = m.players[0].x;
  run(m, 1, () => [{ x: 1, y: 0 }]);
  assert.equal(m.players[0].x, x0);
  run(m, 0.25);
  place(m, 0, -30, 0); place(m, 1, 0, 30);
  run(m, 0.2, () => [{ x: 1, y: 0 }]);
  const early = speed(m.players[0]);
  run(m, 0.8, () => [{ x: 1, y: 0 }]);
  assert.ok(early > 5 && early < 30);
  assert.ok(Math.abs(speed(m.players[0]) - 150 / 4.5) < 2, 'top speed is about 33');
  run(m, 0.2, () => [{ x: 1, y: 1 }]);
  assert.ok(speed(m.players[0]) < 36, 'diagonal input is not faster');
});

test('a dash is a burst of speed with a cooldown, and needs a fresh press', () => {
  const m = start({ players: 2, seed: 1 });
  place(m, 0, -20, 0); place(m, 1, 0, 30);
  step(m, [{ x: 1, y: 0, dash: true }]);
  assert.ok(speed(m.players[0]) > 55);
  assert.ok(Math.abs(m.players[0].cooldown - DASH_COOLDOWN) < 0.02);
  run(m, DASH_COOLDOWN + 0.1, () => [{ x: 0, y: 0, dash: true }]);     // still holding the button
  assert.ok(speed(m.players[0]) < 5, 'holding does not dash again');
  step(m, [idle]); step(m, [{ x: 1, y: 0, dash: true }]);
  assert.ok(speed(m.players[0]) > 55, 'a new press does');
});

// Drive puck 0 into a resting puck 1 and report how fast puck 1 leaves.
function ram({ damage = 0, dash = false }) {
  const m = start({ players: 2, seed: 1 });
  place(m, 0, -12, 0, 33, 0); place(m, 1, 0, 0);
  m.players[1].damage = damage;
  let peak = 0;
  for (let i = 0; i < 60; i++) {
    if (dash) m.players[0].armed = 0.28;                 // keep the dash window open until contact
    step(m, [{ x: 1, y: 0 }, idle]); peak = Math.max(peak, m.players[1].vx);
  }
  return { peak, m };
}

test('a hit knocks the target away, damages it, and never leaves pucks overlapping', () => {
  const { peak, m } = ram({});
  assert.ok(peak > 15, `target was thrown at ${peak.toFixed(1)}`);
  assert.ok(m.players[1].damage > 0.05);
  assert.ok(Math.hypot(m.players[1].x - m.players[0].x, m.players[1].y - m.players[0].y) >= PUCK_RADIUS * 2 - 1e-6);
  assert.ok(m.events.some(e => e.type === 'hit'));
});

test('damage and dashing both make a hit throw the target further', () => {
  const plain = ram({}).peak, hurt = ram({ damage: 1 }).peak, dashed = ram({ dash: true }).peak;
  assert.ok(hurt > plain * 1.8, `${hurt.toFixed(1)} vs ${plain.toFixed(1)}`);
  assert.ok(dashed > plain * 1.5, `${dashed.toFixed(1)} vs ${plain.toFixed(1)}`);
  const attacker = ram({ dash: true }).m.players[0], passive = ram({}).m.players[0];
  assert.ok(attacker.vx > passive.vx, 'a dashing attacker recoils less');
});

test('leaving the platform ends the round for that puck and scores the survivor', () => {
  const m = start({ players: 2, seed: 1 });
  place(m, 0, RING_START - 2, 0, 40, 0); place(m, 1, 0, 0);
  run(m, 0.5);
  assert.equal(m.players[0].alive, false);
  assert.equal(m.phase, 'over');
  assert.equal(m.roundWinner, 1);
  assert.equal(m.players[1].score, 1);
});

test('the platform shrinks after a delay and stops at its minimum', () => {
  const m = start({ players: 1, seed: 1 });
  run(m, 4);
  assert.equal(m.ring, RING_START);
  run(m, 12, bots);                                      // a bot keeps the puck on the platform
  assert.ok(m.ring < RING_START - 5 && m.ring > RING_END);
  run(m, 30, bots);
  assert.equal(m.ring, RING_END);
});

test('the same seed and inputs always give the same match', () => {
  const play = seed => { const m = createMatch({ players: 3, seed }); run(m, 20, bots); return fingerprint(m); };
  assert.equal(play(42), play(42));
  assert.notEqual(play(42), play(43));
});

test('a computer player alone stays on the platform while it shrinks', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const m = start({ players: 1, seed });
    run(m, 45, bots);
    assert.ok(m.players[0].alive, `seed ${seed}`);
    assert.ok(fromCentre(m.players[0]) < RING_END);
  }
});

test('computer players finish a full match, and rounds are short', () => {
  const m = createMatch({ players: 3, seed: 9 });
  let t = 0;
  while (m.phase !== 'match' && t < 600) { step(m, bots(m)); t += STEP; }
  assert.equal(m.phase, 'match');
  assert.equal(m.players[m.champion].score, WIN_SCORE);
  const perRound = t / (m.round + 1);
  console.log(`  ${m.round + 1} rounds, ${perRound.toFixed(1)} s per round on average; scores ${m.players.map(p => p.score)}`);
  assert.ok(perRound < 30, 'rounds should not drag');
});

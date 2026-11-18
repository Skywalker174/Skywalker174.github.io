import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, step, botInput, blocked, fingerprint, ARENA, STEP, WIN_SCORE, HOP_COOLDOWN }
  from '../projects/glowline/game.js';

const none = { turn: 0, hop: false };
const run = (m, seconds, inputs = () => []) => { for (let i = 0; i < seconds / STEP; i++) step(m, inputs(m)); };
const start = (options) => { const m = createMatch(options); run(m, 1.25); return m; };   // skip the countdown
// Put a rider somewhere specific for a test.
const place = (m, i, x, y, a) => Object.assign(m.riders[i], { x, y, a, alive: true, gapIn: 99, gapLeft: 0 });
const bots = m => m.riders.map((_, i) => botInput(m, i));

test('riders wait during the countdown, then move at constant speed', () => {
  const m = createMatch({ riders: 2, seed: 3 });
  const x0 = m.riders[0].x;
  run(m, 1);
  assert.equal(m.riders[0].x, x0);
  assert.equal(m.phase, 'countdown');
  run(m, 0.25);
  assert.equal(m.phase, 'run');
  place(m, 0, 20, 45, 0); place(m, 1, 20, 70, 0);
  run(m, 1);
  assert.ok(Math.abs(m.riders[0].x - 46) < 0.5, 'about 26 units per second');
});

test('hitting a wall knocks a rider out and the other one scores', () => {
  const m = start({ riders: 2, seed: 1 });
  place(m, 0, 150, 45, 0); place(m, 1, 20, 20, 0);
  run(m, 0.6);
  assert.equal(m.riders[0].alive, false);
  assert.equal(m.phase, 'over');
  assert.equal(m.roundWinner, 1);
  assert.equal(m.riders[1].score, 1);
});

test('crossing another trail is fatal; your own fresh trail is not', () => {
  const m = start({ riders: 2, seed: 1 });
  place(m, 0, 40, 45, 0); place(m, 1, 80, 85, 0);      // rider 0 draws a horizontal line
  run(m, 1.5);
  assert.ok(m.riders[0].alive, 'not killed by the trail right behind it');
  assert.ok(blocked(m, 1, 60, 45), 'the line is solid for the other rider');
  place(m, 1, 60, 60, -Math.PI / 2);                    // rider 1 drives up into the line
  place(m, 0, 20, 10, 0);
  run(m, 0.8);
  assert.equal(m.riders[1].alive, false);
});

test('a rider that circles back into its own older trail is out', () => {
  const m = start({ riders: 2, seed: 1 });
  place(m, 0, 80, 45, 0); place(m, 1, 10, 80, 0);
  run(m, 2.5, () => [{ turn: 1, hop: false }, { turn: -1, hop: false }]);   // tight full circle
  assert.equal(m.riders[0].alive, false);
});

test('a hop clears one trail and then has a cooldown', () => {
  const m = start({ riders: 2, seed: 1 });
  place(m, 0, 40, 45, 0); place(m, 1, 20, 85, 0);
  run(m, 1.5);
  place(m, 1, 60, 49, -Math.PI / 2); place(m, 0, 20, 10, 0);   // 4 units below the line, heading up
  step(m, [none, { turn: 0, hop: true }]);
  assert.ok(m.riders[1].hop > 0);
  assert.ok(Math.abs(m.riders[1].cooldown - HOP_COOLDOWN) < 0.02);
  run(m, 0.5);
  assert.ok(m.riders[1].alive, 'hopped over the line');
  assert.ok(m.riders[1].y < 44);
  const before = m.riders[1].hop;
  step(m, [none, { turn: 0, hop: true }]);
  assert.equal(m.riders[1].hop, before, 'cannot hop again during the cooldown');
});

test('trails are left with gaps', () => {
  const m = start({ riders: 2, seed: 1 });
  place(m, 0, 20, 45, 0); place(m, 1, 20, 80, 0);
  Object.assign(m.riders[0], { gapIn: 0.5 });
  run(m, 1.5);
  let holes = 0;
  for (let x = 24; x < 55; x += 0.5) if (!blocked(m, 1, x, 45)) holes++;
  assert.ok(holes >= 6 && holes <= 20, `expected one short gap, found ${holes} open samples`);
});

test('the same seed and inputs always give the same match', () => {
  const play = () => { const m = createMatch({ riders: 3, seed: 42 }); run(m, 20, bots); return fingerprint(m); };
  assert.equal(play(), play());
  const other = createMatch({ riders: 3, seed: 43 }); run(other, 20, bots);
  assert.notEqual(fingerprint(other), play());
});

test('a computer rider alone survives a useful amount of time', () => {
  // The bot is meant to be beatable, so it may trap itself eventually. It must never
  // crash straight away, and it should usually last a while.
  const times = [];
  for (let seed = 1; seed <= 12; seed++) {
    const m = start({ riders: 1, seed });
    let t = 0;
    while (m.riders[0].alive && t < 60) { step(m, bots(m)); t += STEP; }
    times.push(t);
  }
  times.sort((a, b) => a - b);
  assert.ok(times[0] >= 4, `shortest run ${times[0].toFixed(1)} s`);
  assert.ok(times[6] >= 15, `median run ${times[6].toFixed(1)} s`);
});

test('computer riders finish a full match with a champion', () => {
  const m = createMatch({ riders: 3, seed: 9 });
  let t = 0;
  while (m.phase !== 'match' && t < 600) { step(m, bots(m)); t += STEP; }
  assert.equal(m.phase, 'match');
  assert.equal(m.riders[m.champion].score, WIN_SCORE);
  assert.ok(m.round >= WIN_SCORE - 1);
  console.log(`  match took ${t.toFixed(0)} s of game time over ${m.round + 1} rounds; scores ${m.riders.map(r => r.score)}`);
});

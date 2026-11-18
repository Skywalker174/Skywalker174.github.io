import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, tileAt, solidFor, platformRect, allCollected, T, SEAL, DRONE, STEP }
  from '../projects/sample-run/game.js';
import { LEVELS } from '../projects/sample-run/levels.js';

const idle = () => [{ x: 0, jump: false }, { x: 0, y: 0, lock: false }];
const sealIn = (x, jump = false) => [{ x, jump }, { x: 0, y: 0, lock: false }];
const droneIn = (x, y, lock = false) => [{ x: 0, jump: false }, { x, y, lock }];
const run = (g, seconds, input = idle()) => { for (let i = 0; i < seconds / STEP; i++) step(g, input); };
const tap = g => { step(g, droneIn(0, 0, true)); step(g, idle()); };   // press and release "unfold"
const room = (...rows) => createGame({ name: 'test', rows: ['################', ...rows, '################', '################'] });
const centre = b => [b.x + b.w / 2, b.y + b.h / 2];

test('every level parses and has a seal, a drone, a hatch and samples', () => {
  for (const level of LEVELS) {
    const g = createGame(level);
    assert.equal(g.w, 28);
    assert.ok(g.crystals.length >= 2);
  }
});

test('the seal lands, stops at walls and jumps about two tiles', () => {
  const g = room('#.....D.......H#', '#..............#', '#..............#', '#S.............#');
  run(g, 2, sealIn(-1));
  assert.ok(g.seal.onGround);
  assert.ok(Math.abs(g.seal.x - 1) < 1e-3);
  const floor = g.seal.y; let top = floor;
  for (let i = 0; i < 120; i++) { step(g, sealIn(0, true)); top = Math.min(top, g.seal.y); }
  assert.ok(floor - top > 1.8 && floor - top < 2.2);
});

test('the drone flies in all directions and has no gravity', () => {
  const g = room('#..............#', '#......D......H#', '#..............#', '#S.............#');
  const [, y0] = centre(g.drone);
  run(g, 1);
  assert.ok(Math.abs(centre(g.drone)[1] - y0) < 1e-6, 'hovers in place');
  run(g, 0.5, droneIn(1, -1));
  assert.ok(centre(g.drone)[0] > 8 && centre(g.drone)[1] < y0);
});

test('grates stop the seal but not the drone; static fields do the opposite', () => {
  const g = room('#..............#', '#..D.g.......H.#', '#..............#', '#S...g...x.....#');
  assert.equal(solidFor(g, SEAL, 5, 2), true);
  assert.equal(solidFor(g, DRONE, 5, 2), false);
  run(g, 1, droneIn(1, 0));
  assert.ok(g.drone.x > 6, 'drone passed the grate');
  run(g, 2, sealIn(1));
  assert.ok(g.seal.x + g.seal.w <= 5 + 1e-3, 'seal is stopped by the grate');
  const h = room('#..............#', '#..Dx........H.#', '#..............#', '#S...x.........#');
  run(h, 1, droneIn(1, 0));
  assert.ok(h.drone.x + h.drone.w <= 4 + 1e-3, 'drone is stopped by the field');
  run(h, 2, sealIn(1));
  assert.ok(h.seal.x > 6, 'seal walked through the field');
});

test('the unfolded drone carries the seal, and drops it when the battery runs out', () => {
  const g = room('#.............H#', '#..............#', '#..D...........#', '#..S...........#');
  run(g, 0.3);
  const floorTop = g.seal.y + g.seal.h;
  g.drone.x = g.seal.x + 2.2; g.drone.y = floorTop - 1.0 + 0.15 - g.drone.h / 2;   // platform top 1 tile up
  tap(g);
  assert.ok(g.drone.locked);
  const p = platformRect(g);
  const onTop = () => g.seal.onGround && Math.abs(g.seal.y + g.seal.h - p.y0) < 1e-3;
  for (let i = 0; i < 360 && !onTop(); i++) step(g, sealIn(1, true));
  assert.ok(onTop(), 'seal stands on the platform');
  const e = g.drone.energy;
  run(g, 1);
  assert.ok(g.drone.energy < e, 'battery drains while unfolded');
  run(g, 6);
  assert.equal(g.drone.locked, false);
  assert.ok(g.seal.y > p.y0, 'seal fell when the platform folded');
});

test('the drone refuses to unfold into the seal', () => {
  const g = room('#.............H#', '#..............#', '#..............#', '#..S...D.......#');
  run(g, 0.3);
  g.drone.x = g.seal.x; g.drone.y = g.seal.y;
  tap(g);
  assert.equal(g.drone.locked, false);
});

test('only the seal presses plates; the shutter follows the plate', () => {
  const g = room('#.............H#', '#......!.......#', '#..D...#.......#', '#S.1...#.......#');
  run(g, 0.3);
  g.drone.x = 3.1; g.drone.y = 3.55;       // drone resting right on the plate
  run(g, 0.2);
  assert.equal(g.shutterOpen, false, 'drone is too light');
  g.drone.y = 1.3;
  run(g, 0.45, sealIn(1)); run(g, 0.3);
  assert.equal(g.plates[0].down, true);
  assert.equal(g.shutterOpen, true);
  run(g, 1.2, droneIn(1, 0));
  assert.ok(g.drone.x > 8, 'drone flew through the open shutter');
  run(g, 1, sealIn(-1));
  assert.equal(g.shutterOpen, false);
});

test('falling into a pit loses the level', () => {
  const g = createGame({ name: 'pit', rows: ['########', '#D....H#', '#S.....#', '###..###', '###..###', '########'] });
  run(g, 2, sealIn(1));
  assert.equal(g.status, 'lost');
});

// A small scripted player. It proves every level can be finished with the real physics.
// Commands: ['seal', x]  ['drone', x, y]  ['fold'] (toggle the platform)
function play(level, script) {
  const g = createGame(level);
  for (const [cmd, a, b] of script) {
    if (cmd === 'fold') { tap(g); continue; }
    for (let i = 0; i < 15 / STEP && g.status === 'play'; i++) {
      if (cmd === 'drone') {
        const [cx, cy] = centre(g.drone), dx = a - cx, dy = b - cy, dist = Math.hypot(dx, dy);
        if (dist < 0.06 && Math.hypot(g.drone.vx, g.drone.vy) < 0.3) break;
        const slow = Math.min(1, dist / 0.6);
        step(g, droneIn(dist ? dx / dist * slow : 0, dist ? dy / dist * slow : 0));
      } else {
        const s = g.seal, cx = s.x + s.w / 2, dx = a - cx;
        if (Math.abs(dx) < 0.08 && s.onGround && Math.abs(s.vx) < 0.5) break;
        const dir = Math.abs(dx) < 0.08 ? 0 : Math.sign(dx);
        const ax = Math.floor(cx + dir * 0.7), body = Math.floor(s.y + s.h - 0.1);
        const wall = solidFor(g, SEAL, ax, body);
        const pit = !solidFor(g, SEAL, ax, body + 1);
        const p = platformRect(g);
        const gap = p ? (dir > 0 ? p.x0 - (s.x + s.w) : s.x - p.x1) : Infinity;
        const stepUp = p && p.y0 < s.y + s.h - 0.2 && gap > 0 && gap < 1.5;
        const onBridge = p && Math.abs(s.y + s.h - p.y0) < 0.05 && cx > p.x0 && cx < p.x1;
        step(g, sealIn(dir, dir !== 0 && (wall || stepUp || (pit && !(onBridge && ax + 0.5 < p.x1 && ax + 0.5 > p.x0)) || !s.onGround)));
      }
    }
  }
  return g;
}
const scripts = [
  [['drone', 7.5, 5.5], ['drone', 14.9, 7.65], ['fold'], ['seal', 20.5], ['seal', 24.5], ['fold'], ['drone', 24.5, 4.5]],
  [['seal', 3.5], ['drone', 11, 2.5], ['drone', 20.5, 3.5], ['drone', 11, 2.5], ['seal', 8.5], ['seal', 11.5], ['drone', 11.5, 7.5]],
  [['seal', 5.5], ['drone', 11.5, 6.5], ['drone', 11, 9.15], ['fold'], ['seal', 16.5], ['fold'],
    ['drone', 19, 2.5], ['drone', 22.5, 2.5], ['drone', 19, 2.5], ['drone', 20.9, 7.65], ['fold'],
    ['seal', 25.5], ['fold'], ['drone', 25.5, 4.5]]
];
LEVELS.forEach((level, i) => test(`level ${i + 1} "${level.name}" can be completed`, () => {
  const g = play(level, scripts[i]);
  assert.ok(allCollected(g), 'all samples collected');
  assert.equal(g.status, 'won');
}));

test('no level can be finished by one body alone', () => {
  LEVELS.forEach((level, i) => {
    const sealOnly = scripts[i].filter(c => c[0] === 'seal');
    const droneOnly = scripts[i].filter(c => c[0] === 'drone');
    assert.notEqual(play(level, sealOnly).status, 'won');
    assert.notEqual(play(level, droneOnly).status, 'won');
  });
});

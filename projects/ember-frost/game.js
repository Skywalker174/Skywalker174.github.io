// Ember & Frost: game rules and physics. No DOM, no WebGPU: this file runs in Node
// for tests and in the browser for play. Units are tiles; +x is right, +y is down.

export const T = { EMPTY: 0, SOLID: 1, LAVA: 2, WATER: 3, ACID: 4, ICE: 5, GATE: 6, FROZEN: 7 };
export const EMBER = 0, FROST = 1;
export const STEP = 1 / 120;            // fixed physics timestep (seconds)

const MAX_SPEED = 6.5, GROUND_ACCEL = 70, AIR_ACCEL = 42;
const GRAVITY = 38, JUMP_SPEED = 13.5;  // peak height = v^2 / 2g = about 2.4 tiles
const COYOTE = 0.09, JUMP_BUFFER = 0.11;
export const MELT_TIME = 0.45, FREEZE_TIME = 5;
const W = 0.6, H = 0.9, EPS = 1e-4;

export function createGame(level) {
  const rows = level.rows, h = rows.length, w = rows[0].length;
  const g = {
    name: level.name, hint: level.hint, w, h,
    tiles: new Uint8Array(w * h),
    timer: new Float32Array(w * h),   // ICE: melt countdown, FROZEN: time left
    players: [], exits: [], gems: [], plates: [],
    gateOpen: false, time: 0, status: 'play'
  };
  for (let y = 0; y < h; y++) {
    if (rows[y].length !== w) throw new Error(`${level.name}: row ${y} has wrong width`);
    for (let x = 0; x < w; x++) {
      const c = rows[y][x], i = y * w + x;
      if (c === '#') g.tiles[i] = T.SOLID;
      else if (c === 'L') g.tiles[i] = T.LAVA;
      else if (c === 'W') g.tiles[i] = T.WATER;
      else if (c === 'A') g.tiles[i] = T.ACID;
      else if (c === 'I') g.tiles[i] = T.ICE;
      else if (c === '!') g.tiles[i] = T.GATE;
      else if (c === 'E' || c === 'F') g.players[c === 'E' ? EMBER : FROST] = makePlayer(x, y);
      else if (c === 'e' || c === 'f') g.exits[c === 'e' ? EMBER : FROST] = { x, y };
      else if (c === 'r' || c === 'b') g.gems.push({ x, y, who: c === 'r' ? EMBER : FROST, taken: false });
      else if (c === '1') g.plates.push({ x, y, down: false });
    }
  }
  if (!g.players[0] || !g.players[1] || !g.exits[0] || !g.exits[1])
    throw new Error(`${level.name}: needs E, F, e and f`);
  return g;
}

function makePlayer(tx, ty) {
  return { x: tx + (1 - W) / 2, y: ty + 1 - H, w: W, h: H, vx: 0, vy: 0,
    onGround: false, coyote: 0, buffer: 0, jumpHeld: false, alive: true, atExit: false, facing: 1 };
}

export function tileAt(g, tx, ty) {
  if (tx < 0 || ty < 0 || tx >= g.w || ty >= g.h) return T.SOLID;
  return g.tiles[ty * g.w + tx];
}
function solid(g, tx, ty) {
  const t = tileAt(g, tx, ty);
  return t === T.GATE ? !g.gateOpen : t !== T.EMPTY;
}
function overlaps(p, x0, y0, x1, y1) {
  return p.x < x1 && p.x + p.w > x0 && p.y < y1 && p.y + p.h > y0;
}

// Push the player out of any solid tile along one axis (called after moving on that axis).
function resolve(g, p, axis) {
  const x0 = Math.floor(p.x), x1 = Math.floor(p.x + p.w - EPS);
  const y0 = Math.floor(p.y), y1 = Math.floor(p.y + p.h - EPS);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    if (!solid(g, tx, ty)) continue;
    if (axis === 'x') {
      if (p.vx > 0) p.x = tx - p.w; else if (p.vx < 0) p.x = tx + 1;
      p.vx = 0;
    } else {
      if (p.vy > 0) { p.y = ty - p.h; p.onGround = true; } else if (p.vy < 0) p.y = ty + 1;
      p.vy = 0;
    }
    return;
  }
}

// Advance the game by one fixed step. input = [{x: -1..1, jump: bool}, {x, jump}].
export function step(g, input) {
  if (g.status !== 'play') return;
  const dt = STEP;
  g.time += dt;

  // Plates and the gate. The gate also stays open while someone stands in it,
  // so it can never close on a player.
  let held = false;
  for (const plate of g.plates) {
    plate.down = g.players.some(p => p.alive &&
      overlaps(p, plate.x + 0.1, plate.y + 0.7, plate.x + 0.9, plate.y + 1));
    held = held || plate.down;
  }
  if (!held) {
    for (let i = 0; i < g.tiles.length && !held; i++) {
      if (g.tiles[i] !== T.GATE) continue;
      const tx = i % g.w, ty = (i - tx) / g.w;
      held = g.players.some(p => overlaps(p, tx, ty, tx + 1, ty + 1));
    }
  }
  g.gateOpen = held;

  g.players.forEach((p, who) => {
    if (!p.alive) return;
    const want = Math.max(-1, Math.min(1, input[who].x || 0)), jump = !!input[who].jump;

    // Horizontal: accelerate toward the target speed.
    const accel = (p.onGround ? GROUND_ACCEL : AIR_ACCEL) * dt, target = want * MAX_SPEED;
    p.vx += Math.max(-accel, Math.min(accel, target - p.vx));
    if (want) p.facing = Math.sign(want);

    // Jump: a short buffer before landing and a short grace period after leaving a ledge.
    p.coyote = p.onGround ? COYOTE : Math.max(0, p.coyote - dt);
    p.buffer = jump && !p.jumpHeld ? JUMP_BUFFER : Math.max(0, p.buffer - dt);
    p.jumpHeld = jump;
    if (p.buffer > 0 && p.coyote > 0) { p.vy = -JUMP_SPEED; p.buffer = 0; p.coyote = 0; }
    // Releasing jump early adds gravity, which gives variable jump height.
    p.vy += GRAVITY * (p.vy < 0 && !jump ? 2.2 : 1) * dt;
    p.vy = Math.min(p.vy, 24);

    p.x += p.vx * dt; resolve(g, p, 'x');
    p.onGround = false;
    p.y += p.vy * dt; resolve(g, p, 'y');

    // What is under the feet? Two sample points just below the sole.
    if (p.onGround) {
      const fy = Math.floor(p.y + p.h + 0.05);
      for (const fx of [Math.floor(p.x + 0.1), Math.floor(p.x + p.w - 0.1)]) {
        const i = fy * g.w + fx, t = tileAt(g, fx, fy);
        if (t === T.ACID || (t === T.LAVA && who === FROST) || (t === T.WATER && who === EMBER)) p.alive = false;
        else if ((t === T.WATER || t === T.FROZEN) && who === FROST) { g.tiles[i] = T.FROZEN; g.timer[i] = FREEZE_TIME; }
      }
    }
    // Ember starts melting any ice wall it touches.
    if (who === EMBER) {
      for (let ty = Math.floor(p.y - 0.06); ty <= Math.floor(p.y + p.h + 0.06); ty++)
        for (let tx = Math.floor(p.x - 0.06); tx <= Math.floor(p.x + p.w + 0.06); tx++) {
          const i = ty * g.w + tx;
          if (tileAt(g, tx, ty) === T.ICE && g.timer[i] === 0) g.timer[i] = MELT_TIME;
        }
    }
    for (const gem of g.gems)
      if (!gem.taken && gem.who === who && overlaps(p, gem.x + 0.2, gem.y + 0.2, gem.x + 0.8, gem.y + 0.8)) gem.taken = true;
    const door = g.exits[who], cx = p.x + p.w / 2;
    p.atExit = p.onGround && Math.abs(cx - (door.x + 0.5)) < 0.5 && Math.abs(p.y + p.h - (door.y + 1)) < 0.1;
  });

  // Tile timers: melting ice disappears, frozen water thaws.
  for (let i = 0; i < g.tiles.length; i++) {
    if (g.timer[i] <= 0) continue;
    g.timer[i] = Math.max(0, g.timer[i] - dt);
    if (g.timer[i] === 0) g.tiles[i] = g.tiles[i] === T.ICE ? T.EMPTY : T.WATER;
  }

  if (g.players.some(p => !p.alive)) g.status = 'dead';
  else if (g.players.every(p => p.atExit)) g.status = 'won';
}

export function gemCount(g) {
  return { taken: g.gems.filter(x => x.taken).length, total: g.gems.length };
}

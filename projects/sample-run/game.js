// Sample Run 174: game rules and physics. No DOM, no WebGPU: this file runs in Node
// for tests and in the browser for play. Units are tiles; +x is right, +y is down.
//
// Two different bodies share one level:
//   seal  - walks and jumps, is heavy enough for floor plates, passes static fields
//   drone - flies freely, passes grates, and can unfold into a platform the seal stands on

export const T = { EMPTY: 0, SOLID: 1, GRATE: 2, FIELD: 3, SHUTTER: 4 };
export const SEAL = 0, DRONE = 1;
export const STEP = 1 / 120;                 // fixed physics timestep (seconds)

const SEAL_SPEED = 5.5, GROUND_ACCEL = 60, AIR_ACCEL = 42;
const GRAVITY = 38, JUMP_SPEED = 12.33;      // peak height = v^2 / 2g = about 2 tiles
const COYOTE = 0.09, JUMP_BUFFER = 0.11;
const DRONE_SPEED = 6.5, DRONE_ACCEL = 40;
export const PLATFORM_HALF_WIDTH = 0.9, PLATFORM_HALF_HEIGHT = 0.15;
const DRAIN = 1 / 6, RECHARGE = 1 / 3, MIN_TO_LOCK = 0.15;   // battery: 6 s unfolded, 3 s to refill
const EPS = 1e-4;

export function createGame(level) {
  const rows = level.rows, h = rows.length, w = rows[0].length;
  const g = { name: level.name, hint: level.hint, w, h, tiles: new Uint8Array(w * h),
    seal: null, drone: null, hatch: null, crystals: [], plates: [],
    shutterOpen: false, time: 0, status: 'play' };
  for (let y = 0; y < h; y++) {
    if (rows[y].length !== w) throw new Error(`${level.name}: row ${y} has wrong width`);
    for (let x = 0; x < w; x++) {
      const c = rows[y][x], i = y * w + x;
      if (c === '#') g.tiles[i] = T.SOLID;
      else if (c === 'g') g.tiles[i] = T.GRATE;
      else if (c === 'x') g.tiles[i] = T.FIELD;
      else if (c === '!') g.tiles[i] = T.SHUTTER;
      else if (c === 'S') g.seal = { x: x + 0.05, y: y + 0.4, w: 0.9, h: 0.6, vx: 0, vy: 0,
        onGround: false, coyote: 0, buffer: 0, jumpHeld: false, facing: 1 };
      else if (c === 'D') g.drone = { x: x + 0.1, y: y + 0.3, w: 0.8, h: 0.4, vx: 0, vy: 0,
        locked: false, lockHeld: false, energy: 1, facing: 1 };
      else if (c === 'c') g.crystals.push({ x, y, taken: false });
      else if (c === '1') g.plates.push({ x, y, down: false });
      else if (c === 'H') g.hatch = { x, y };
    }
  }
  if (!g.seal || !g.drone || !g.hatch) throw new Error(`${level.name}: needs S, D and H`);
  return g;
}

export function tileAt(g, tx, ty) {
  if (tx < 0 || ty < 0 || tx >= g.w || ty >= g.h) return T.SOLID;
  return g.tiles[ty * g.w + tx];
}
// The same tile can be solid for one body and open for the other.
export function solidFor(g, who, tx, ty) {
  const t = tileAt(g, tx, ty);
  if (t === T.SOLID) return true;
  if (t === T.GRATE) return who === SEAL;
  if (t === T.FIELD) return who === DRONE;
  if (t === T.SHUTTER) return !g.shutterOpen;
  return false;
}
// The unfolded drone, as a rectangle the seal collides with (null while flying).
export function platformRect(g) {
  const d = g.drone;
  if (!d.locked) return null;
  const cx = d.x + d.w / 2, cy = d.y + d.h / 2;
  return { x0: cx - PLATFORM_HALF_WIDTH, x1: cx + PLATFORM_HALF_WIDTH, y0: cy - PLATFORM_HALF_HEIGHT, y1: cy + PLATFORM_HALF_HEIGHT };
}
export function allCollected(g) { return g.crystals.every(c => c.taken); }

const overlaps = (b, x0, y0, x1, y1) => b.x < x1 && b.x + b.w > x0 && b.y < y1 && b.y + b.h > y0;

// Push a body out of solid tiles along one axis (called right after moving on that axis).
function resolveTiles(g, b, who, axis) {
  const x0 = Math.floor(b.x), x1 = Math.floor(b.x + b.w - EPS);
  const y0 = Math.floor(b.y), y1 = Math.floor(b.y + b.h - EPS);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    if (!solidFor(g, who, tx, ty)) continue;
    pushOut(b, axis, tx, ty, tx + 1, ty + 1);
    return;
  }
}
function pushOut(b, axis, x0, y0, x1, y1) {
  if (axis === 'x') {
    if (b.vx > 0) b.x = x0 - b.w; else if (b.vx < 0) b.x = x1;
    b.vx = 0;
  } else {
    if (b.vy > 0) { b.y = y0 - b.h; b.onGround = true; } else if (b.vy < 0) b.y = y1;
    b.vy = 0;
  }
}

// Advance one fixed step.
// input = [{ x: -1..1, jump: bool }, { x: -1..1, y: -1..1, lock: bool }]  (seal, drone)
export function step(g, input) {
  if (g.status !== 'play') return;
  const dt = STEP, seal = g.seal, drone = g.drone;
  g.time += dt;

  // Plates and shutters. A shutter also stays open while a body is inside it,
  // so it can never close on the drone.
  let held = false;
  for (const plate of g.plates) {
    plate.down = overlaps(seal, plate.x + 0.1, plate.y + 0.7, plate.x + 0.9, plate.y + 1);
    held = held || plate.down;
  }
  for (let i = 0; i < g.tiles.length && !held; i++) {
    if (g.tiles[i] !== T.SHUTTER) continue;
    const tx = i % g.w, ty = (i - tx) / g.w;
    held = overlaps(seal, tx, ty, tx + 1, ty + 1) || overlaps(drone, tx, ty, tx + 1, ty + 1);
  }
  g.shutterOpen = held;

  // ---- drone: toggle the platform, drain or refill the battery, fly
  const wantLock = !!input[DRONE].lock;
  if (wantLock && !drone.lockHeld) {
    if (drone.locked) drone.locked = false;
    else if (drone.energy >= MIN_TO_LOCK) {
      drone.locked = true;
      const p = platformRect(g);
      if (overlaps(seal, p.x0, p.y0, p.x1, p.y1)) drone.locked = false;   // never unfold into the seal
      else drone.vx = drone.vy = 0;
    }
  }
  drone.lockHeld = wantLock;
  if (drone.locked) {
    drone.energy = Math.max(0, drone.energy - DRAIN * dt);
    if (drone.energy === 0) drone.locked = false;
  } else {
    drone.energy = Math.min(1, drone.energy + RECHARGE * dt);
    const clamp = v => Math.max(-1, Math.min(1, v || 0));
    const ix = clamp(input[DRONE].x), iy = clamp(input[DRONE].y), accel = DRONE_ACCEL * dt;
    drone.vx += Math.max(-accel, Math.min(accel, ix * DRONE_SPEED - drone.vx));
    drone.vy += Math.max(-accel, Math.min(accel, iy * DRONE_SPEED - drone.vy));
    if (ix) drone.facing = Math.sign(ix);
    drone.x += drone.vx * dt; resolveTiles(g, drone, DRONE, 'x');
    drone.y += drone.vy * dt; resolveTiles(g, drone, DRONE, 'y');
  }

  // ---- seal: run, jump, collide with tiles and with the unfolded drone
  const want = Math.max(-1, Math.min(1, input[SEAL].x || 0)), jump = !!input[SEAL].jump;
  const accel = (seal.onGround ? GROUND_ACCEL : AIR_ACCEL) * dt;
  seal.vx += Math.max(-accel, Math.min(accel, want * SEAL_SPEED - seal.vx));
  if (want) seal.facing = Math.sign(want);
  // A short buffer before landing and a short grace period after leaving a ledge.
  seal.coyote = seal.onGround ? COYOTE : Math.max(0, seal.coyote - dt);
  seal.buffer = jump && !seal.jumpHeld ? JUMP_BUFFER : Math.max(0, seal.buffer - dt);
  seal.jumpHeld = jump;
  if (seal.buffer > 0 && seal.coyote > 0) { seal.vy = -JUMP_SPEED; seal.buffer = 0; seal.coyote = 0; }
  // Releasing jump early adds gravity, which gives variable jump height.
  seal.vy = Math.min(24, seal.vy + GRAVITY * (seal.vy < 0 && !jump ? 2.2 : 1) * dt);

  const platform = platformRect(g);
  const hitsPlatform = () => platform && overlaps(seal, platform.x0, platform.y0, platform.x1, platform.y1);
  seal.x += seal.vx * dt;
  resolveTiles(g, seal, SEAL, 'x');
  if (hitsPlatform()) pushOut(seal, 'x', platform.x0, platform.y0, platform.x1, platform.y1);
  seal.onGround = false;
  seal.y += seal.vy * dt;
  resolveTiles(g, seal, SEAL, 'y');
  if (hitsPlatform()) pushOut(seal, 'y', platform.x0, platform.y0, platform.x1, platform.y1);

  // ---- samples, pit, hatch
  for (const c of g.crystals)
    if (!c.taken && [seal, drone].some(b => overlaps(b, c.x + 0.2, c.y + 0.15, c.x + 0.8, c.y + 0.85))) c.taken = true;
  if (seal.onGround && seal.y + seal.h > g.h - 1 - 0.01) g.status = 'lost';   // bottom of a pit
  else if (allCollected(g) && sealInHatch(g) && droneDocked(g)) g.status = 'won';
}

export function sealInHatch(g) {
  const cx = g.seal.x + g.seal.w / 2;
  return g.seal.onGround && Math.abs(cx - (g.hatch.x + 0.5)) < 0.5 && Math.abs(g.seal.y + g.seal.h - (g.hatch.y + 1)) < 0.1;
}
// The drone docks by hovering just above the hatch.
export function droneDocked(g) {
  const cx = g.drone.x + g.drone.w / 2, cy = g.drone.y + g.drone.h / 2;
  return Math.abs(cx - (g.hatch.x + 0.5)) < 0.7 && Math.abs(cy - (g.hatch.y - 0.5)) < 0.7;
}

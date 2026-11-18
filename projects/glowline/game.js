// Glowline: rules for a light-trail arena game. No DOM, no WebGPU: this file runs in
// Node for tests and in the browser for play.
//
// Every rider moves forward at constant speed and can only steer left or right. It leaves
// a solid trail behind. Touching a wall or any trail knocks it out; the last rider alive
// takes the round. A short hop clears one trail, with a cooldown.

export const ARENA = { w: 160, h: 90 };       // world units
export const STEP = 1 / 120;                  // fixed timestep (seconds)
export const WIN_SCORE = 5;
const CELL = 0.5;                             // collision grid resolution
const SPEED = 26, TURN = 3.2;                 // units/s, radians/s (turn radius about 8 units)
const TRAIL_RADIUS = 0.5;
const IMMUNE_TICKS = 36;                      // a rider cannot hit trail it laid this recently
export const HOP_TIME = 0.32, HOP_COOLDOWN = 2.5;
const GAP_TIME = 0.22, COUNTDOWN = 1.2, ROUND_PAUSE = 1.6;

// Small seeded generator, so a match can be replayed exactly from its seed and inputs.
function makeRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createMatch({ riders = 3, seed = 1 } = {}) {
  const gw = Math.round(ARENA.w / CELL), gh = Math.round(ARENA.h / CELL);
  const m = {
    gw, gh, owner: new Uint8Array(gw * gh), stamp: new Int32Array(gw * gh),
    random: makeRandom(seed), tick: 0, round: 0, phase: 'countdown', timer: COUNTDOWN,
    roundWinner: -1, champion: -1,
    riders: Array.from({ length: riders }, (_, i) => ({ score: 0, botRandom: makeRandom(seed * 7919 + i + 1), wander: 0, lastTurn: 0 }))
  };
  startRound(m);
  return m;
}

function startRound(m) {
  m.owner.fill(0);
  m.phase = 'countdown'; m.timer = COUNTDOWN; m.roundWinner = -1;
  const base = m.random() * Math.PI * 2, n = m.riders.length;
  m.riders.forEach((r, i) => {
    const angle = base + i * Math.PI * 2 / n;       // spread around a ring, all circling the same way
    Object.assign(r, { x: ARENA.w / 2 + Math.cos(angle) * 30, y: ARENA.h / 2 + Math.sin(angle) * 22,
      a: angle + Math.PI / 2, alive: true, hop: 0, cooldown: 0, laying: false,
      gapIn: 1.5 + m.random() * 2, gapLeft: 0 });
  });
}

const cellOf = (m, x, y) => Math.floor(y / CELL) * m.gw + Math.floor(x / CELL);
export const outside = (x, y, margin = TRAIL_RADIUS) =>
  x < margin || y < margin || x > ARENA.w - margin || y > ARENA.h - margin;

// Would rider i crash at (x, y)? Its own very recent trail does not count.
export function blocked(m, i, x, y, immune = IMMUNE_TICKS) {
  if (outside(x, y)) return true;
  const c = cellOf(m, x, y), o = m.owner[c];
  if (!o) return false;
  return !(o - 1 === i && m.tick - m.stamp[c] < immune);
}

function mark(m, i, x, y) {
  const x0 = Math.max(0, Math.floor((x - TRAIL_RADIUS) / CELL)), x1 = Math.min(m.gw - 1, Math.floor((x + TRAIL_RADIUS) / CELL));
  const y0 = Math.max(0, Math.floor((y - TRAIL_RADIUS) / CELL)), y1 = Math.min(m.gh - 1, Math.floor((y + TRAIL_RADIUS) / CELL));
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
    const dx = (cx + 0.5) * CELL - x, dy = (cy + 0.5) * CELL - y;
    if (dx * dx + dy * dy > TRAIL_RADIUS * TRAIL_RADIUS) continue;
    m.owner[cy * m.gw + cx] = i + 1; m.stamp[cy * m.gw + cx] = m.tick;
  }
}

// Advance one fixed step. inputs[i] = { turn: -1 | 0 | 1, hop: bool }
export function step(m, inputs) {
  const dt = STEP;
  m.tick++;
  if (m.phase === 'match') return;
  if (m.phase === 'countdown') { if ((m.timer -= dt) <= 0) m.phase = 'run'; return; }
  if (m.phase === 'over') {
    if ((m.timer -= dt) > 0) return;
    if (m.champion >= 0) { m.phase = 'match'; return; }
    m.round++; startRound(m); return;
  }

  // Move everyone first and test against the trails as they were, then lay new trail.
  // That way two riders meeting head-on are treated the same regardless of their order.
  m.riders.forEach((r, i) => {
    if (!r.alive) return;
    const input = inputs[i] || {};
    r.a += Math.sign(input.turn || 0) * TURN * dt;
    r.cooldown = Math.max(0, r.cooldown - dt);
    r.hop = Math.max(0, r.hop - dt);
    if (input.hop && r.cooldown === 0) { r.hop = HOP_TIME; r.cooldown = HOP_COOLDOWN; }
    // Trails have short random gaps, which open escape routes later in the round.
    if (r.gapLeft > 0) r.gapLeft = Math.max(0, r.gapLeft - dt);
    else if ((r.gapIn -= dt) <= 0) { r.gapLeft = GAP_TIME; r.gapIn = 2.2 + m.random() * 1.6; }
    r.x += Math.cos(r.a) * SPEED * dt; r.y += Math.sin(r.a) * SPEED * dt;
    r.laying = r.hop === 0 && r.gapLeft === 0;
    if (outside(r.x, r.y) || (r.hop === 0 && blocked(m, i, r.x, r.y))) { r.alive = false; r.laying = false; }
  });
  m.riders.forEach((r, i) => { if (r.alive && r.laying) mark(m, i, r.x, r.y); });

  const alive = m.riders.filter(r => r.alive);
  if (alive.length <= (m.riders.length > 1 ? 1 : 0)) {
    m.phase = 'over'; m.timer = ROUND_PAUSE;
    m.roundWinner = alive.length ? m.riders.indexOf(alive[0]) : -1;   // -1: everyone crashed
    if (alive.length && ++alive[0].score >= WIN_SCORE) m.champion = m.roundWinner;
  }
}

// Computer rider. It looks along three possible paths (left, straight, right), measures
// how far each one stays clear, and takes the longest. It hops when all three are short.
export function botInput(m, i) {
  const r = m.riders[i];
  if (!r.alive || m.phase !== 'run') return { turn: 0, hop: false };
  const reach = turn => {
    let { x, y, a } = r;
    const ds = 0.5, steps = 44;
    for (let s = 1; s <= steps; s++) {
      a += turn * TURN * ds / SPEED; x += Math.cos(a) * ds; y += Math.sin(a) * ds;
      if (outside(x, y, 1.5) || blocked(m, i, x, y, IMMUNE_TICKS / 2)) return s * ds;
    }
    return steps * ds;
  };
  // A slowly changing preference keeps bots from all driving the same line.
  if (r.botRandom() < 0.01) r.wander = Math.floor(r.botRandom() * 3) - 1;
  const d = { '-1': reach(-1), '0': reach(0), '1': reach(1) };
  let turn = 0, best = d[0] + 1.5;
  // Staying with the previous choice gets a bonus; without it the bot can flip between
  // left and right every step and drive straight into what it is avoiding.
  for (const t of [-1, 1]) {
    const score = d[t] + (t === r.wander ? 1 : 0) + (t === r.lastTurn ? 3 : 0);
    if (score > best) { best = score; turn = t; }
  }
  if (d[0] > 20 && r.wander && d[r.wander] > 18) turn = r.botRandom() < 0.3 ? r.wander : 0;
  r.lastTurn = turn;
  return { turn, hop: Math.max(d[-1], d[0], d[1]) < 2.2 && r.cooldown === 0 };
}

// A compact fingerprint of the match state, used by tests to compare two runs.
export function fingerprint(m) {
  let h = 2166136261;
  const mix = v => { h = Math.imul(h ^ (v | 0), 16777619) >>> 0; };
  for (const r of m.riders) { mix(r.x * 1000); mix(r.y * 1000); mix(r.a * 1000); mix(r.score); mix(r.alive ? 1 : 0); }
  mix(m.round); mix(m.tick);
  return h;
}

// Ringout: rules and physics for a bumper-brawl arena game. No DOM, no WebGPU: this file
// runs in Node for tests and in the browser for play.
//
// Players are pucks on a round platform that keeps shrinking. Ram the others off the
// edge. Every hit you take raises your damage, and damage multiplies how far the next
// hit sends you, so rounds speed up and comebacks happen. A dash is the attack: for a
// moment after dashing your hits are stronger and you barely recoil.

export const ARENA = { w: 160, h: 90, cx: 80, cy: 45 };   // world units
export const STEP = 1 / 120;                              // fixed timestep (seconds)
export const WIN_SCORE = 5;
export const PUCK_RADIUS = 3.2;
const ACCEL = 150, DRAG = 4.5;                 // top speed = ACCEL / DRAG, about 33 units/s
const DASH_SPEED = 62;
export const DASH_COOLDOWN = 1.1, DASH_ARMED = 0.28;
const BOUNCE = 0.9, DAMAGE_PER_SPEED = 0.006, DAMAGE_BOOST = 1.2, ARMED_POWER = 1.7, ARMED_RECOIL = 0.45, MAX_DAMAGE = 3;
export const RING_START = 40, RING_END = 17;
const SHRINK_DELAY = 5, SHRINK_TIME = 28;
const COUNTDOWN = 1.2, ROUND_PAUSE = 1.6;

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

export function createMatch({ players = 3, seed = 1 } = {}) {
  const m = { random: makeRandom(seed), tick: 0, round: 0, phase: 'countdown', timer: COUNTDOWN,
    roundTime: 0, ring: RING_START, roundWinner: -1, champion: -1, events: [],
    players: Array.from({ length: players }, (_, i) => ({ score: 0, botRandom: makeRandom(seed * 7919 + i + 1), botAim: 0 })) };
  startRound(m);
  return m;
}

function startRound(m) {
  m.phase = 'countdown'; m.timer = COUNTDOWN; m.roundTime = 0; m.ring = RING_START; m.roundWinner = -1;
  const base = m.random() * Math.PI * 2, n = m.players.length;
  m.players.forEach((p, i) => {
    const angle = base + i * Math.PI * 2 / n;
    Object.assign(p, { x: ARENA.cx + Math.cos(angle) * 22, y: ARENA.cy + Math.sin(angle) * 22, vx: 0, vy: 0,
      fx: -Math.cos(angle), fy: -Math.sin(angle),        // facing: toward the centre
      alive: true, damage: 0, cooldown: 0, armed: 0, dashHeld: false });
  });
}

export const fromCentre = p => Math.hypot(p.x - ARENA.cx, p.y - ARENA.cy);

// Advance one fixed step. inputs[i] = { x: -1..1, y: -1..1, dash: bool }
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

  m.roundTime += dt;
  const shrink = Math.min(1, Math.max(0, (m.roundTime - SHRINK_DELAY) / SHRINK_TIME));
  m.ring = RING_START + (RING_END - RING_START) * shrink;

  const drag = Math.exp(-DRAG * dt);
  m.players.forEach((p, i) => {
    if (!p.alive) return;
    const input = inputs[i] || {};
    let ix = input.x || 0, iy = input.y || 0;
    const len = Math.hypot(ix, iy);
    if (len > 1) { ix /= len; iy /= len; }
    if (len > 0.01) { const f = Math.hypot(ix, iy); p.fx = ix / f; p.fy = iy / f; }   // remember the facing
    p.vx += ix * ACCEL * dt; p.vy += iy * ACCEL * dt;
    p.cooldown = Math.max(0, p.cooldown - dt);
    p.armed = Math.max(0, p.armed - dt);
    // Dash on a fresh press: a burst of speed in the direction you are steering or facing.
    if (input.dash && !p.dashHeld && p.cooldown === 0) {
      p.vx = p.vx * 0.3 + p.fx * DASH_SPEED; p.vy = p.vy * 0.3 + p.fy * DASH_SPEED;
      p.cooldown = DASH_COOLDOWN; p.armed = DASH_ARMED;
      m.events.push({ type: 'dash', x: p.x, y: p.y, who: i });
    }
    p.dashHeld = !!input.dash;
    p.vx *= drag; p.vy *= drag;
    p.x += p.vx * dt; p.y += p.vy * dt;
  });

  // Puck against puck.
  for (let i = 0; i < m.players.length; i++) for (let j = i + 1; j < m.players.length; j++) {
    const a = m.players[i], b = m.players[j];
    if (!a.alive || !b.alive) continue;
    let nx = b.x - a.x, ny = b.y - a.y;
    const dist = Math.hypot(nx, ny);
    if (dist >= PUCK_RADIUS * 2 || dist === 0) continue;
    nx /= dist; ny /= dist;
    const overlap = PUCK_RADIUS * 2 - dist;              // push them apart so they never stick
    a.x -= nx * overlap / 2; a.y -= ny * overlap / 2; b.x += nx * overlap / 2; b.y += ny * overlap / 2;
    const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (closing <= 0) continue;
    const powerA = a.armed > 0 ? ARMED_POWER : 1, powerB = b.armed > 0 ? ARMED_POWER : 1;
    // Each puck is thrown back by the closing speed, scaled by its own damage and the
    // other puck's attack; an attacker in its dash window takes much less recoil.
    const kickB = closing * BOUNCE * (1 + b.damage * DAMAGE_BOOST) * powerA * (b.armed > 0 ? ARMED_RECOIL : 1);
    const kickA = closing * BOUNCE * (1 + a.damage * DAMAGE_BOOST) * powerB * (a.armed > 0 ? ARMED_RECOIL : 1);
    b.vx += nx * kickB; b.vy += ny * kickB; a.vx -= nx * kickA; a.vy -= ny * kickA;
    b.damage = Math.min(MAX_DAMAGE, b.damage + closing * DAMAGE_PER_SPEED * powerA * (b.armed > 0 ? 0.5 : 1));
    a.damage = Math.min(MAX_DAMAGE, a.damage + closing * DAMAGE_PER_SPEED * powerB * (a.armed > 0 ? 0.5 : 1));
    m.events.push({ type: 'hit', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, strength: Math.max(kickA, kickB) });
  }

  // Over the edge.
  m.players.forEach((p, i) => {
    if (p.alive && fromCentre(p) > m.ring + PUCK_RADIUS * 0.2) {
      p.alive = false;
      m.events.push({ type: 'out', x: p.x, y: p.y, who: i });
    }
  });

  const alive = m.players.filter(p => p.alive);
  if (alive.length <= (m.players.length > 1 ? 1 : 0)) {
    m.phase = 'over'; m.timer = ROUND_PAUSE;
    m.roundWinner = alive.length ? m.players.indexOf(alive[0]) : -1;
    if (alive.length && ++alive[0].score >= WIN_SCORE) m.champion = m.roundWinner;
  }
  if (m.events.length > 64) m.events.splice(0, m.events.length - 64);   // nobody is reading them
}

// Computer player: stay away from the edge, chase the nearest rival, and dash when the
// dash would push that rival outward.
export function botInput(m, i) {
  const p = m.players[i];
  if (!p.alive || m.phase !== 'run') return { x: 0, y: 0, dash: false };
  const cx = ARENA.cx - p.x, cy = ARENA.cy - p.y, out = Math.hypot(cx, cy);
  let target = null, best = Infinity;
  m.players.forEach((q, j) => {
    if (j === i || !q.alive) return;
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d < best) { best = d; target = q; }
  });
  // Sliding outward near the edge: steer home, and dash home if it is urgent.
  const outwardSpeed = out ? -(p.vx * cx + p.vy * cy) / out : 0;
  if (out > m.ring * 0.74 || (out > m.ring * 0.55 && outwardSpeed > 22)) {
    const urgent = out + outwardSpeed * 0.25 > m.ring * 0.95;
    return { x: cx / out, y: cy / out, dash: urgent && p.cooldown === 0 && !p.dashHeld };
  }
  if (!target) return { x: cx * 0.05, y: cy * 0.05, dash: false };
  // Aim a little off-centre, re-chosen now and then, so bots are not perfectly accurate.
  if (p.botRandom() < 0.03) p.botAim = (p.botRandom() - 0.5) * 0.7;
  const angle = Math.atan2(target.y - p.y, target.x - p.x) + p.botAim;
  const dx = Math.cos(angle), dy = Math.sin(angle);
  const tx = target.x - ARENA.cx, ty = target.y - ARENA.cy, tOut = Math.hypot(tx, ty) || 1;
  const pushesOut = (dx * tx + dy * ty) / tOut;           // 1 = straight toward the edge
  const dash = p.cooldown === 0 && !p.dashHeld && best < 17 && pushesOut > 0.1 && p.botRandom() < 0.12;
  return { x: dx, y: dy, dash };
}

// A compact fingerprint of the match state, used by tests to compare two runs.
export function fingerprint(m) {
  let h = 2166136261;
  const mix = v => { h = Math.imul(h ^ (v | 0), 16777619) >>> 0; };
  for (const p of m.players) { mix(p.x * 1000); mix(p.y * 1000); mix(p.damage * 1000); mix(p.score); mix(p.alive ? 1 : 0); }
  mix(m.round); mix(m.tick);
  return h;
}

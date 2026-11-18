// game.js - players, goals, rules. the world itself is the GPU grid (sim.js)
// coords: 1 unit = 1 tile = CELLS grid cells. x right, y up. bodies: x = center, y = feet
import { CELLS, M, SOLID, START_T } from './sim.js';

export const FIRE = 0, ICE = 1;

export const CFG = {
  dt: 1 / 120,
  grav: 44,
  maxFall: 20,
  run: 6.6,
  accGround: 80,
  accAir: 62,
  jumpV: 16.5,
  jumpCut: 0.45,
  coyote: 0.1,
  buffer: 0.12,
  w: 0.62,
  h: 0.95,
  stepCells: 4,
  // heat / cold the spirits put into the world (radius in tiles)
  passive: { r: 0.75, rate: 0.02, fire: 70, ice: 8 },
  active: { r: 3.2, rate: 0.16, fire: 900, ice: -160 },
};

const CH = {
  ' ': M.AIR, '#': M.ROCK, 'w': M.WATER, 'i': M.ICE, 'l': M.LAVA, 'b': M.BASALT,
  'W': M.WSRC, 'L': M.LSRC, 'v': M.VENT, 's': M.STEAM, 'd': M.DRAIN,
};

export class Game {
  constructor(def) {
    this.def = def;
    this.reset();
  }

  reset() {
    const rows = this.def.map;
    this.H = rows.length; this.W = rows[0].length;
    this.gw = this.W * CELLS; this.gh = this.H * CELLS;
    const mat = new Uint32Array(this.gw * this.gh);
    const temp = new Float32Array(this.gw * this.gh);
    this.players = [];
    this.sparks = [];
    this.exit = null;
    this.events = [];
    this.time = 0;
    this.state = 'play';
    this.stateT = 0;
    this.exitT = 0;

    for (let row = 0; row < this.H; row++) {
      const ty = this.H - 1 - row;
      for (let c = 0; c < this.W; c++) {
        const ch = rows[row][c] ?? ' ';
        const m = CH[ch] ?? M.AIR;
        if (ch === '1') this._addPlayer(FIRE, c + 0.5, ty);
        if (ch === '2') this._addPlayer(ICE, c + 0.5, ty);
        if (ch === '*') this.sparks.push({ x: c + 0.5, y: ty + 0.5, got: false });
        if (ch === 'X') this.exit = { x: c, y: ty, w: 2, h: 3 };
        for (let sy = 0; sy < CELLS; sy++) {
          for (let sx = 0; sx < CELLS; sx++) {
            const i = (ty * CELLS + sy) * this.gw + c * CELLS + sx;
            mat[i] = m;
            temp[i] = START_T[m];
          }
        }
      }
    }
    this.players.sort((a, b) => a.elem - b.elem);
    this.initMat = mat;
    this.initTemp = temp;
    this.grid = mat;                    // replaced by gpu readbacks
    this.gen = (this.gen || 0) + 1;     // renderer re-uploads the sim when this changes
    this.sparkTotal = this.sparks.length;
  }

  _addPlayer(elem, x, y) {
    this.players.push({
      elem, x, y, vx: 0, vy: 0, w: CFG.w, h: CFG.h,
      grounded: false, coyote: 0, buf: 0, jumping: false, face: 1, alive: true,
      landT: 0, runT: 0, act: false, actT: 0, inExit: false,
      wet: 0, lava: 0, steam: 0, swim: false,
    });
  }

  // ---- grid queries ----
  cell(cx, cy) {
    if (cx < 0 || cx >= this.gw || cy < 0 || cy >= this.gh) return M.ROCK;
    return this.grid[cy * this.gw + cx];
  }

  // 0 = open, 1 = hard (rock, springs, big chunks of ice/basalt), 2 = soft
  // soft = thin or tiny ice/basalt: you pass through it from below and the sides,
  // but you can still land on top of it (one-way platform)
  kind(x, y) {
    const m = this.cell(x, y);
    if (!SOLID.has(m)) return 0;
    if (m !== M.ICE && m !== M.BASALT) return 1;
    let around = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (SOLID.has(this.cell(x + dx, y + dy))) around++;
    return around >= 14 ? 1 : 2;
  }

  _cells(l, b, r, t) {
    return [Math.floor(l * CELLS), Math.floor(b * CELLS), Math.ceil(r * CELLS) - 1, Math.ceil(t * CELLS) - 1];
  }

  solidRect(l, b, r, t) {
    const [x0, y0, x1, y1] = this._cells(l, b, r, t);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (this.kind(x, y) === 1) return true;
    return false;
  }

  // highest soft surface we would land on when the feet go from oldY down to p.y
  _softLanding(p, oldY) {
    const x0 = Math.floor((p.x - p.w / 2 + 1e-4) * CELLS), x1 = Math.ceil((p.x + p.w / 2 - 1e-4) * CELLS) - 1;
    const yTop = Math.floor(oldY * CELLS - 1e-4), yBot = Math.floor(p.y * CELLS);
    for (let y = yTop; y >= yBot; y--) {
      const top = (y + 1) / CELLS;
      if (top > oldY + 1e-4) continue;
      for (let x = x0; x <= x1; x++) if (this.kind(x, y) === 2) return top;
    }
    return null;
  }

  // how much of the body sits in each fluid
  _fluids(p) {
    const x0 = Math.floor((p.x - p.w / 2) * CELLS), x1 = Math.ceil((p.x + p.w / 2) * CELLS) - 1;
    const y0 = Math.floor(p.y * CELLS), y1 = Math.ceil((p.y + p.h) * CELLS) - 1;
    let n = 0, w = 0, l = 0, s = 0, head = 0, headN = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const m = this.cell(x, y); n++;
      if (m === M.WATER) w++;
      else if (m === M.LAVA) l++;
      else if (m === M.STEAM) s++;
      if (y >= y1 - 1) { headN++; if (m === M.WATER || m === M.LAVA) head++; }
    }
    // steam right under the feet counts too, so a plume can carry you
    let sb = 0, nb = 0;
    for (let y = y0 - 10; y < y0; y++) for (let x = x0; x <= x1; x++) { nb++; if (this.cell(x, y) === M.STEAM) sb++; }
    return { water: w / n, lava: l / n, steam: Math.max(s / n, sb / nb * 0.8), headWet: head / Math.max(1, headN) };
  }

  _box(p) { return [p.x - p.w / 2 + 1e-4, p.y + 1e-4, p.x + p.w / 2 - 1e-4, p.y + p.h - 1e-4]; }
  _hit(p) { return this.solidRect(...this._box(p)); }

  _moveX(p, dx) {
    const steps = Math.ceil(Math.abs(dx) / 0.1);
    const s = dx / Math.max(1, steps);
    for (let i = 0; i < steps; i++) {
      const ox = p.x, oy = p.y;
      p.x += s;
      if (!this._hit(p)) continue;
      // little bumps: walk up them. in the air too when not going up fast (ledge assist)
      let ok = false;
      if (p.grounded || p.swim || p.vy < 3) {
        const n = p.grounded || p.swim ? CFG.stepCells : 3;
        for (let k = 1; k <= n; k++) {
          p.y = oy + k / CELLS;
          if (!this._hit(p)) { ok = true; break; }
        }
      }
      if (ok) continue;
      p.x = ox; p.y = oy; p.vx = 0;
      break;
    }
    // walking into a small soft bump: ride up onto it instead of sinking into it
    if (p.grounded && !p.swim) {
      const [x0, , x1] = this._cells(p.x - p.w / 2 + 1e-4, 0, p.x + p.w / 2 - 1e-4, 0);
      const fy = Math.round(p.y * CELLS);
      for (let k = CFG.stepCells - 1; k >= 0; k--) {
        let soft = false;
        for (let x = x0; x <= x1; x++) if (this.kind(x, fy + k) === 2) { soft = true; break; }
        if (soft) {
          const ny = (fy + k + 1) / CELLS;
          const oy = p.y; p.y = ny;
          if (this._hit(p)) p.y = oy;
          break;
        }
      }
    }
  }

  _moveY(p, dy) {
    const steps = Math.ceil(Math.abs(dy) / 0.1);
    const s = dy / Math.max(1, steps);
    for (let i = 0; i < steps; i++) {
      const oy = p.y;
      p.y += s;
      if (s < 0) {
        const soft = this._softLanding(p, oy);
        if (soft !== null && !this._hit({ ...p, y: soft })) {
          p.y = soft;
          if (p.vy < -7) p.landT = 0.12;
          p.vy = 0; p.grounded = true;
          break;
        }
      }
      if (!this._hit(p)) continue;
      if (s < 0) {
        p.y = Math.ceil(p.y * CELLS - 1e-6) / CELLS;
        let tries = 0;
        while (this._hit(p) && tries++ < 3) p.y += 1 / CELLS;
        if (this._hit(p)) p.y = oy;
        if (p.vy < -7) p.landT = 0.12;
        p.vy = 0; p.grounded = true;
      } else {
        // bumped a ceiling corner: slide around it if it's only a few cells
        const ox = p.x;
        let freed = false;
        for (let k = 1; k <= 3 && !freed; k++) {
          for (const sgn of [1, -1]) {
            p.x = ox + sgn * k / CELLS;
            if (!this._hit(p)) { freed = true; break; }
          }
        }
        if (freed) continue;
        p.x = ox; p.y = oy; if (p.vy > 0) p.vy = 0;
      }
      break;
    }
  }

  // the world changed under us (fresh ice etc): get out of it
  _unstick(p) {
    if (!this._hit(p)) return;
    const y0 = p.y, x0 = p.x;
    for (let k = 1; k <= 14; k++) { p.y = y0 + k / CELLS; if (!this._hit(p)) return; }
    p.y = y0;
    for (let k = 1; k <= 6; k++) {
      p.x = x0 + k / CELLS; if (!this._hit(p)) return;
      p.x = x0 - k / CELLS; if (!this._hit(p)) return;
    }
    p.x = x0;
  }

  emit(type, data = {}) { this.events.push({ type, ...data }); }

  // heat / cold the sim should apply this tick, in cell units
  sources() {
    const out = [];
    for (const p of this.players) {
      if (!p.alive) continue;
      const fire = p.elem === FIRE;
      const cx = p.x * CELLS;
      if (p.act) out.push({ x: cx, y: (p.y + p.h * 0.5) * CELLS, r: CFG.active.r * CELLS, target: fire ? CFG.active.fire : CFG.active.ice, rate: CFG.active.rate });
      else out.push({ x: cx, y: (p.y + 0.15) * CELLS, r: CFG.passive.r * CELLS, target: fire ? CFG.passive.fire : CFG.passive.ice, rate: CFG.passive.rate });
    }
    return out;
  }

  step(input) {
    const dt = CFG.dt;
    this.stateT += dt;
    if (this.state === 'dead') {
      if (this.stateT > 1.4) { this.reset(); this.emit('respawn'); }
      return;
    }
    if (this.state === 'won') return;
    this.time += dt;

    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      if (!p.alive) continue;
      const inp = input[i] || {};
      this._unstick(p);

      const fl = this._fluids(p);
      p.wet = fl.water; p.lava = fl.lava; p.steam = fl.steam;
      const mine = p.elem === FIRE ? fl.lava : fl.water;
      const wasSwim = p.swim;
      p.swim = mine > 0.3;
      if (p.swim && !wasSwim && p.vy < -3) this.emit('splash', { who: i, x: p.x, y: p.y + 0.3, elem: p.elem });

      const dir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      if (dir) p.face = dir;
      const was = p.act;
      p.act = !!inp.act;
      if (p.act && !was) this.emit('power', { who: i, elem: p.elem });
      p.actT = p.act ? p.actT + dt : 0;

      const run = CFG.run * (p.swim ? 0.65 : 1) * (p.act ? 0.85 : 1);
      const acc = p.grounded ? CFG.accGround : CFG.accAir;
      const target = dir * run;
      if (p.vx < target) p.vx = Math.min(target, p.vx + acc * dt);
      else if (p.vx > target) p.vx = Math.max(target, p.vx - acc * dt);

      p.coyote = p.grounded ? CFG.coyote : p.coyote - dt;
      p.buf = inp.jumpPressed ? CFG.buffer : p.buf - dt;
      if (p.buf > 0 && (p.coyote > 0 || (p.swim && fl.headWet < 0.5))) {
        p.vy = p.swim ? CFG.jumpV * 0.8 : CFG.jumpV;
        p.buf = 0; p.coyote = 0; p.jumping = true; p.grounded = false;
        this.emit('jump', { who: i, x: p.x, y: p.y });
      }
      if (p.jumping && !inp.jump && p.vy > 0) { p.vy *= CFG.jumpCut; p.jumping = false; }
      if (p.vy <= 0) p.jumping = false;

      if (p.swim) {
        // float up to the surface, hold jump to rise faster
        p.vy += (inp.jump ? 22 : (fl.headWet > 0.5 ? 12 : -6)) * dt;
        p.vy = Math.max(-3, p.vy);
        if (!p.jumping) p.vy = Math.min(p.vy, 4.5);
        p.vy *= Math.exp(-2.5 * dt);
      } else {
        // fall a bit faster than you rise, float a little at the top while jump is held
        let g = CFG.grav;
        if (p.vy < 0) g *= 1.3;
        else if (inp.jump && p.vy < 2.5) g *= 0.6;
        p.vy = Math.max(-CFG.maxFall, p.vy - g * dt);
      }
      // rising steam pushes you up
      // (fades after a couple of seconds so nobody gets pinned to the roof)
      if (fl.steam > 0.03) {
        p.liftT = (p.liftT || 0) + dt;
        const fade = Math.max(0, 1 - Math.max(0, p.liftT - 3.5) / 1.0);
        p.vy = Math.min(9, p.vy + 260 * Math.sqrt(fl.steam) * dt * fade);
      } else if (p.grounded) p.liftT = 0;

      const wasGround = p.grounded;
      this._moveX(p, p.vx * dt);
      p.grounded = false;
      this._moveY(p, p.vy * dt);
      if (!wasGround && p.grounded) this.emit('land', { who: i, x: p.x, y: p.y });
      p.landT = Math.max(0, p.landT - dt);
      p.runT += Math.abs(p.vx) * dt;

      // hazards
      // a few drops are fine, being in it is not
      const bad = p.elem === FIRE ? fl.water : fl.lava;
      p.hurtT = bad > 0.28 ? (p.hurtT || 0) + dt : Math.max(0, (p.hurtT || 0) - dt);
      if (p.hurtT > 0.2) { this._kill(i, p.elem === FIRE ? M.WATER : M.LAVA); return; }

      for (const s of this.sparks) {
        if (s.got) continue;
        if (Math.abs(s.x - p.x) < 0.6 && Math.abs(s.y - (p.y + p.h / 2)) < 0.75) {
          s.got = true;
          this.emit('spark', { who: i, x: s.x, y: s.y });
        }
      }
      const e = this.exit;
      const cx = p.x, cy = p.y + p.h / 2;
      p.inExit = !!e && cx > e.x && cx < e.x + e.w && cy > e.y && cy < e.y + e.h;
    }

    const both = this.players.length === 2 && this.players.every(p => p.alive && p.inExit);
    this.exitT = both ? this.exitT + dt : Math.max(0, this.exitT - dt * 2);
    if (this.exitT > 0.7) {
      this.state = 'won'; this.stateT = 0;
      this.emit('win');
    }
  }

  _kill(i, what) {
    const p = this.players[i];
    p.alive = false;
    this.state = 'dead'; this.stateT = 0;
    this.emit('death', { who: i, x: p.x, y: p.y + p.h / 2, what });
  }

  sparksGot() { return this.sparks.filter(s => s.got).length; }

  rank() {
    const all = this.sparksGot() === this.sparkTotal;
    const par = this.def.par ?? 90;
    if (all && this.time <= par) return 'S';
    if (all || this.time <= par) return 'A';
    if (this.sparksGot() >= this.sparkTotal / 2) return 'B';
    return 'C';
  }

  takeEvents() { const e = this.events; this.events = []; return e; }
}

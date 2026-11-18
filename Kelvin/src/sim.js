// sim.js - the thermal sandbox. lives on the GPU
// grid of cells (CELLS per tile), each has a material + a temperature
// passes per tick: margolus moves (sand/water/steam) then heat + phase changes

export const CELLS = 8;
export const M = {
  AIR: 0, ROCK: 1, WATER: 2, ICE: 3, STEAM: 4, LAVA: 5, BASALT: 6,
  WSRC: 7, LSRC: 8, VENT: 9, DRAIN: 10,
};
export const SOLID = new Set([M.ROCK, M.ICE, M.BASALT, M.WSRC, M.LSRC, M.VENT, M.DRAIN]);
export const START_T = { 0: 20, 1: 20, 2: 12, 3: -80, 4: 120, 5: 1100, 6: 20, 7: 15, 8: 1100, 9: 450, 10: 20 };
export const MAX_SRC = 8;

const SIM_COMMON = /* wgsl */`
struct SimU {
  size: vec4u,                    // gw, gh, frame, nsrc
  src: array<vec4f, 8>,           // x, y (cells), radius (cells), target temp
  rate: array<vec4f, 8>,          // x = rate
};
@group(0) @binding(0) var<uniform> U: SimU;
@group(0) @binding(1) var<storage, read_write> mat: array<u32>;
@group(0) @binding(2) var<storage, read_write> temp: array<f32>;
@group(0) @binding(3) var<storage, read_write> temp2: array<f32>;

const AIR = 0u; const ROCK = 1u; const WATER = 2u; const ICE = 3u; const STEAM = 4u;
const LAVA = 5u; const BASALT = 6u; const WSRC = 7u; const LSRC = 8u; const VENT = 9u; const DRAIN = 10u;

fn hash3(a: u32, b: u32, c: u32) -> f32 {
  var h = a * 374761393u + b * 668265263u + c * 2246822519u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  h = h ^ (h >> 16u);
  return f32(h & 0xffffu) / 65535.0;
}
fn dens(m: u32) -> u32 {
  switch (m) {
    case 4u: { return 0u; }     // steam
    case 0u: { return 1u; }     // air
    case 2u: { return 3u; }     // water
    case 5u: { return 4u; }     // lava
    default: { return 100u; }   // solid, never moves
  }
}
fn movable(m: u32) -> bool { return dens(m) < 50u; }
fn liquid(m: u32) -> bool { return m == WATER || m == LAVA; }
`;

const MOVE = SIM_COMMON + /* wgsl */`
fn idx(x: i32, y: i32) -> i32 {
  let gw = i32(U.size.x); let gh = i32(U.size.y);
  if (x < 0 || y < 0 || x >= gw || y >= gh) { return -1; }
  return y * gw + x;
}

// solid that never moves on its own (out of bounds counts)
fn fixedAt(x: i32, y: i32) -> bool {
  let i = idx(x, y);
  if (i < 0) { return true; }
  let q = mat[i];
  return q == ROCK || q == ICE || q == BASALT || q >= WSRC;
}

fn swap(m: ptr<function, array<u32, 4>>, t: ptr<function, array<f32, 4>>, d: ptr<function, array<u32, 4>>, a: i32, b: i32) {
  let tm = (*m)[a]; (*m)[a] = (*m)[b]; (*m)[b] = tm;
  let tt = (*t)[a]; (*t)[a] = (*t)[b]; (*t)[b] = tt;
  let td = (*d)[a]; (*d)[a] = (*d)[b]; (*d)[b] = td;
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let off = i32(U.size.z & 1u);
  let bx = i32(id.x) * 2 - off;
  let by = i32(id.y) * 2 - off;
  if (bx >= i32(U.size.x) || by >= i32(U.size.y)) { return; }

  // 0 BL, 1 BR, 2 TL, 3 TR (y goes up)
  var ii = array<i32, 4>(idx(bx, by), idx(bx + 1, by), idx(bx, by + 1), idx(bx + 1, by + 1));
  var m = array<u32, 4>(ROCK, ROCK, ROCK, ROCK);
  var t = array<f32, 4>(20.0, 20.0, 20.0, 20.0);
  for (var k = 0; k < 4; k++) {
    if (ii[k] >= 0) { m[k] = mat[ii[k]]; t[k] = temp[ii[k]]; }
  }
  // loose bits of ice / basalt (a frozen drop with almost nothing around it)
  // fall like hail instead of hanging in the air. big chunks stay put
  var px = array<i32, 4>(bx, bx + 1, bx, bx + 1);
  var py = array<i32, 4>(by, by, by + 1, by + 1);
  var d = array<u32, 4>(0u, 0u, 0u, 0u);
  for (var k = 0; k < 4; k++) {
    d[k] = dens(m[k]);
    if (m[k] == ICE || m[k] == BASALT) {
      let n = i32(fixedAt(px[k] + 1, py[k])) + i32(fixedAt(px[k] - 1, py[k])) + i32(fixedAt(px[k], py[k] + 1)) + i32(fixedAt(px[k], py[k] - 1));
      if (n < 2) { d[k] = select(5u, 2u, m[k] == ICE); }   // ice floats on water, basalt sinks
    }
  }
  let r0 = hash3(u32(bx + 4096), u32(by + 4096), U.size.z);
  let r1 = hash3(u32(by + 77), u32(bx + 913), U.size.z * 7u + 1u);
  let r2 = hash3(u32(bx * 3 + 5), u32(by * 5 + 3), U.size.z * 13u + 2u);
  var changed = false;

  // lava is thick, only moves some of the time
  let slow = r2 < 0.55;

  // 1. fall / rise in each column
  for (var c = 0; c < 2; c++) {
    let top = 2 + c; let bot = c;
    let lv = (m[top] == LAVA || m[bot] == LAVA) && slow;
    // steam drifts up lazily so it hangs around as a plume
    let st = m[bot] == STEAM && m[top] == AIR && r1 > 0.35;
    if (d[top] < 50u && d[bot] < 50u && d[top] > d[bot] && !lv && !st) {
      swap(&m, &t, &d, top, bot);
      changed = true;
    }
  }
  // 2. slide diagonally when straight down is blocked
  if (!changed) {
    let lvA = m[2] == LAVA && slow;
    if (d[2] < 50u && d[1] < 50u && d[2] > d[1] && d[0] >= d[2] && !lvA && r0 < 0.5) {
      swap(&m, &t, &d, 2, 1); changed = true;
    } else if (d[3] < 50u && d[0] < 50u && d[3] > d[0] && d[1] >= d[3] && !(m[3] == LAVA && slow)) {
      swap(&m, &t, &d, 3, 0); changed = true;
    }
  }
  // 3. spread sideways (liquids flatten out, steam drifts)
  if (!changed) {
    for (var row = 0; row < 2; row++) {
      let a = row * 2; let b = a + 1;
      if (d[a] >= 50u || d[b] >= 50u || m[a] == m[b]) { continue; }
      let la = liquid(m[a]) || liquid(m[b]);
      let gas = m[a] == STEAM || m[b] == STEAM;
      let lavaHere = m[a] == LAVA || m[b] == LAVA;
      var p = 0.0;
      if (la) { p = select(0.85, 0.35, lavaHere); }
      if (gas && !la) { p = 0.5; }
      if (r1 < p) { swap(&m, &t, &d, a, b); }
    }
  }
  for (var k = 0; k < 4; k++) {
    if (ii[k] >= 0) { mat[ii[k]] = m[k]; temp[ii[k]] = t[k]; }
  }
}
`;

const HEAT = SIM_COMMON + /* wgsl */`
fn cond(m: u32) -> f32 {
  switch (m) {
    case 0u: { return 0.06; }
    case 1u: { return 0.12; }
    case 2u: { return 0.40; }
    case 3u: { return 0.45; }
    case 4u: { return 0.12; }
    case 5u: { return 0.30; }
    case 6u: { return 0.20; }
    default: { return 0.15; }
  }
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let gw = i32(U.size.x); let gh = i32(U.size.y);
  let x = i32(id.x); let y = i32(id.y);
  if (x >= gw || y >= gh) { return; }
  let i = y * gw + x;
  var m = mat[i];
  var T = temp[i];
  let k0 = cond(m);

  var sum = 0.0;
  var wn = 0;
  var nb = array<vec2i, 4>(vec2i(1, 0), vec2i(-1, 0), vec2i(0, 1), vec2i(0, -1));
  for (var n = 0; n < 4; n++) {
    let q = vec2i(x, y) + nb[n];
    if (q.x < 0 || q.y < 0 || q.x >= gw || q.y >= gh) { continue; }
    let j = q.y * gw + q.x;
    let mj = mat[j];
    if (mj == WATER) { wn++; }
    sum += min(k0, cond(mj)) * (temp[j] - T);
  }
  T += 0.24 * sum;

  // things that keep their own temperature
  switch (m) {
    case 5u: { T += (1100.0 - T) * 0.08; }
    case 7u: { T = 15.0; }
    case 8u: { T = 1100.0; }
    case 9u: { T = 450.0; }
    case 0u: { T += (20.0 - T) * 0.02; }
    case 4u: { T += (20.0 - T) * 0.002; }
    // ice in the open stays frozen; ice touching water doesn't (or pools would freeze forever)
    case 3u: { if (wn == 0) { T += (-30.0 - T) * 0.01; } }
    default: { }
  }

  // the two spirits
  let p = vec2f(f32(x) + 0.5, f32(y) + 0.5);
  for (var s = 0u; s < U.size.w; s++) {
    let S = U.src[s];
    let d = distance(p, S.xy);
    if (d < S.z) {
      let f = 1.0 - d / S.z;
      T += (S.w - T) * U.rate[s].x * f;
    }
  }

  // phase changes
  let r = hash3(u32(x), u32(y), U.size.z * 31u + 5u);
  if (m == WATER && T <= -4.0) { m = ICE; }
  else if (m == ICE && T >= 4.0) { m = WATER; }
  else if (m == WATER && T >= 100.0) { m = STEAM; }
  else if (m == STEAM && T < 65.0 && r < 0.03) { m = WATER; }
  else if (m == STEAM && r < 0.0012) { m = AIR; T = 25.0; }
  else if (m == LAVA && T < 480.0) { m = BASALT; }
  else if (m == BASALT && T > 950.0) { m = LAVA; }

  // springs drip into the air under them
  if (m == AIR && y + 1 < gh) {
    let above = mat[(y + 1) * gw + x];
    if (above == WSRC && r < 0.06) { m = WATER; T = 15.0; }
    if (above == LSRC && r < 0.04) { m = LAVA; T = 1100.0; }
  }
  // drains swallow liquid next to them (overflow control)
  if ((m == WATER || m == LAVA) && r < 0.5) {
    for (var n = 0; n < 4; n++) {
      let q = vec2i(x, y) + nb[n];
      if (q.x < 0 || q.y < 0 || q.x >= gw || q.y >= gh) { continue; }
      if (mat[q.y * gw + q.x] == DRAIN) { m = AIR; T = 20.0; break; }
    }
  }

  mat[i] = m;
  temp2[i] = T;
}
`;

export class Sim {
  constructor(device) {
    this.device = device;
  }

  init(gw, gh, matInit, tempInit) {
    const d = this.device;
    this.gw = gw; this.gh = gh;
    const n = gw * gh;
    for (const b of [this.matBuf, this.tBuf, this.t2Buf]) b?.destroy();
    this.matBuf = d.createBuffer({ size: n * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    this.tBuf = d.createBuffer({ size: n * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    this.t2Buf = d.createBuffer({ size: n * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(this.matBuf, 0, matInit);
    d.queue.writeBuffer(this.tBuf, 0, tempInit);
    if (!this.uBuf) {
      this.u = new ArrayBuffer(16 + MAX_SRC * 32);
      this.uBuf = d.createBuffer({ size: this.u.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      const layout = d.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: {} },
          { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
          { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
          { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        ],
      });
      this.layout = layout;
      const pl = d.createPipelineLayout({ bindGroupLayouts: [layout] });
      this.movePipe = d.createComputePipeline({ layout: pl, compute: { module: d.createShaderModule({ code: MOVE, label: 'sim-move' }), entryPoint: 'main' } });
      this.heatPipe = d.createComputePipeline({ layout: pl, compute: { module: d.createShaderModule({ code: HEAT, label: 'sim-heat' }), entryPoint: 'main' } });
      // a few staging buffers so the cpu can read the grid without stalling
      this.stage = [];
    }
    this.group = d.createBindGroup({
      layout: this.layout,
      entries: [
        { binding: 0, resource: { buffer: this.uBuf } },
        { binding: 1, resource: { buffer: this.matBuf } },
        { binding: 2, resource: { buffer: this.tBuf } },
        { binding: 3, resource: { buffer: this.t2Buf } },
      ],
    });
    for (const s of this.stage) s.buf.destroy();
    this.stage = [0, 1, 2].map(() => ({ buf: d.createBuffer({ size: n * 4, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), busy: false }));
    this.frame = 0;
    this.latest = matInit.slice();     // cpu copy used for collisions
    this.gen = (this.gen || 0) + 1;
  }

  // sources: [{x, y, r, target, rate}] in cell units
  _uniform(sources) {
    const u32 = new Uint32Array(this.u, 0, 4);
    const f32 = new Float32Array(this.u);
    const n = Math.min(MAX_SRC, sources.length);
    u32[0] = this.gw; u32[1] = this.gh; u32[2] = this.frame; u32[3] = n;
    for (let i = 0; i < n; i++) {
      const s = sources[i];
      f32.set([s.x, s.y, s.r, s.target], 4 + i * 4);
      f32.set([s.rate, 0, 0, 0], 4 + MAX_SRC * 4 + i * 4);
    }
    this.device.queue.writeBuffer(this.uBuf, 0, this.u);
  }

  // one tick = a few move passes + one heat pass
  // every pass gets its own submit since the uniform (frame parity) changes
  tick(sources, movePasses = 4) {
    const d = this.device;
    const wgM = [Math.ceil((this.gw / 2 + 1) / 8), Math.ceil((this.gh / 2 + 1) / 8)];
    const wgH = [Math.ceil(this.gw / 8), Math.ceil(this.gh / 8)];
    const run = (pipe, wg, extra) => {
      this._uniform(sources);
      const e = d.createCommandEncoder();
      const cp = e.beginComputePass();
      cp.setPipeline(pipe); cp.setBindGroup(0, this.group);
      cp.dispatchWorkgroups(wg[0], wg[1]);
      cp.end();
      extra?.(e);
      d.queue.submit([e.finish()]);
      this.frame++;
    };
    for (let p = 0; p < movePasses; p++) run(this.movePipe, wgM);
    run(this.heatPipe, wgH, e => e.copyBufferToBuffer(this.t2Buf, 0, this.tBuf, 0, this.gw * this.gh * 4));
  }

  // queue a copy of the material grid back to the cpu
  readback(enc) {
    const s = this.stage.find(x => !x.busy);
    if (!s) return null;
    s.busy = true;
    enc.copyBufferToBuffer(this.matBuf, 0, s.buf, 0, this.gw * this.gh * 4);
    return s;
  }

  // call after submitting the encoder that had readback()
  collect(s) {
    if (!s) return;
    const gen = this.gen;
    s.buf.mapAsync(GPUMapMode.READ).then(() => {
      if (gen === this.gen) this.latest = new Uint32Array(s.buf.getMappedRange()).slice();
      s.buf.unmap();
      s.busy = false;
    }).catch(() => { s.busy = false; });
  }
}

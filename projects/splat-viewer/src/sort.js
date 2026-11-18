// sort.js - LSD radix sort on the gpu, 16 bit keys + u32 values
// 4 passes x 4 bits. each pass: histogram -> one-workgroup scan -> stable scatter
// a block is 1024 elements (4 tiles of 256), ranks inside a tile come from a
// workgroup scan over packed 16-bit counters (8 u32 = 16 bins)

const BLOCK = 1024;

const COMMON = /* wgsl */`
struct P { n: u32, blocks: u32, shift: u32, _p: u32 };
@group(0) @binding(0) var<uniform> P_: P;
@group(0) @binding(1) var<storage, read_write> hist: array<u32>;
`;

const HIST = COMMON + /* wgsl */`
@group(0) @binding(2) var<storage, read> keys: array<u32>;
var<workgroup> h: array<atomic<u32>, 16>;

@compute @workgroup_size(256)
fn main(@builtin(local_invocation_index) t: u32, @builtin(workgroup_id) wg: vec3u) {
  if (t < 16u) { atomicStore(&h[t], 0u); }
  workgroupBarrier();
  let base = wg.x * ${BLOCK}u;
  for (var k = 0u; k < 4u; k++) {
    let i = base + k * 256u + t;
    if (i < P_.n) {
      atomicAdd(&h[(keys[i] >> P_.shift) & 15u], 1u);
    }
  }
  workgroupBarrier();
  if (t < 16u) { hist[t * P_.blocks + wg.x] = atomicLoad(&h[t]); }
}`;

// exclusive scan over hist (bin-major), done by a single workgroup
const SCAN = COMMON + /* wgsl */`
var<workgroup> part: array<u32, 256>;

@compute @workgroup_size(256)
fn main(@builtin(local_invocation_index) t: u32) {
  let len = P_.blocks * 16u;
  let per = (len + 255u) / 256u;
  let a = t * per;
  var s = 0u;
  for (var i = 0u; i < per; i++) {
    let j = a + i;
    if (j < len) { s += hist[j]; }
  }
  part[t] = s;
  workgroupBarrier();
  // hillis-steele, inclusive
  for (var o = 1u; o < 256u; o <<= 1u) {
    var v = 0u;
    if (t >= o) { v = part[t - o]; }
    workgroupBarrier();
    part[t] += v;
    workgroupBarrier();
  }
  var run = part[t] - s;
  for (var i = 0u; i < per; i++) {
    let j = a + i;
    if (j < len) { let x = hist[j]; hist[j] = run; run += x; }
  }
}`;

const SCATTER = COMMON + /* wgsl */`
@group(0) @binding(2) var<storage, read> kin: array<u32>;
@group(0) @binding(3) var<storage, read> vin: array<u32>;
@group(0) @binding(4) var<storage, read_write> kout: array<u32>;
@group(0) @binding(5) var<storage, read_write> vout: array<u32>;

var<workgroup> cnt: array<array<u32, 8>, 256>;
var<workgroup> off: array<u32, 16>;

@compute @workgroup_size(256)
fn main(@builtin(local_invocation_index) t: u32, @builtin(workgroup_id) wg: vec3u) {
  if (t < 16u) { off[t] = hist[t * P_.blocks + wg.x]; }
  let base = wg.x * ${BLOCK}u;
  for (var k = 0u; k < 4u; k++) {
    let i = base + k * 256u + t;
    let ok = i < P_.n;
    var key = 0u;
    var d = 16u;
    if (ok) { key = kin[i]; d = (key >> P_.shift) & 15u; }
    // one-hot, two bins per u32
    for (var w = 0u; w < 8u; w++) { cnt[t][w] = 0u; }
    if (ok) { cnt[t][d >> 1u] = 1u << ((d & 1u) * 16u); }
    workgroupBarrier();
    for (var o = 1u; o < 256u; o <<= 1u) {
      var add: array<u32, 8>;
      if (t >= o) { add = cnt[t - o]; }
      workgroupBarrier();
      if (t >= o) { for (var w = 0u; w < 8u; w++) { cnt[t][w] += add[w]; } }
      workgroupBarrier();
    }
    if (ok) {
      let rank = ((cnt[t][d >> 1u] >> ((d & 1u) * 16u)) & 0xffffu) - 1u;
      let dst = off[d] + rank;
      kout[dst] = key;
      vout[dst] = vin[i];
    }
    workgroupBarrier();
    if (t < 16u) { off[t] += (cnt[255][t >> 1u] >> ((t & 1u) * 16u)) & 0xffffu; }
    workgroupBarrier();
  }
}`;

export class RadixSort {
  // keysA/valsA hold the input and get the sorted result back (4 passes, even)
  constructor(device, cap, keysA, valsA) {
    this.device = device;
    this.cap = cap;
    this.keysA = keysA; this.valsA = valsA;
    const S = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
    const blocks = Math.max(1, Math.ceil(cap / BLOCK));
    this.keysB = device.createBuffer({ size: cap * 4, usage: S });
    this.valsB = device.createBuffer({ size: cap * 4, usage: S });
    this.hist = device.createBuffer({ size: blocks * 16 * 4, usage: S });
    // one 256-byte slot per pass
    this.ubuf = device.createBuffer({ size: 256 * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });

    const mk = code => device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code }), entryPoint: 'main' } });
    this.histPipe = mk(HIST);
    this.scanPipe = mk(SCAN);
    this.scatPipe = mk(SCATTER);

    this.passes = [];
    for (let p = 0; p < 4; p++) {
      const [ki, vi, ko, vo] = p % 2 === 0
        ? [this.keysA, this.valsA, this.keysB, this.valsB]
        : [this.keysB, this.valsB, this.keysA, this.valsA];
      const u = { buffer: this.ubuf, offset: p * 256, size: 16 };
      const bg = (pipe, extra) => device.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: [{ binding: 0, resource: u }, { binding: 1, resource: { buffer: this.hist } }, ...extra],
      });
      this.passes.push({
        hist: bg(this.histPipe, [{ binding: 2, resource: { buffer: ki } }]),
        scan: bg(this.scanPipe, []),
        scat: bg(this.scatPipe, [
          { binding: 2, resource: { buffer: ki } }, { binding: 3, resource: { buffer: vi } },
          { binding: 4, resource: { buffer: ko } }, { binding: 5, resource: { buffer: vo } },
        ]),
      });
    }
    this.n = -1;
  }

  _setN(n) {
    if (n === this.n) return;
    this.n = n;
    const blocks = Math.max(1, Math.ceil(n / BLOCK));
    const a = new Uint32Array(256);
    for (let p = 0; p < 4; p++) a.set([n, blocks, p * 4, 0], p * 64);
    this.device.queue.writeBuffer(this.ubuf, 0, a);
  }

  // record the sort into an existing encoder
  encode(enc, n, timestampWrites) {
    this._setN(n);
    const blocks = Math.max(1, Math.ceil(n / BLOCK));
    const cp = enc.beginComputePass(timestampWrites ? { timestampWrites } : undefined);
    for (const p of this.passes) {
      cp.setPipeline(this.histPipe); cp.setBindGroup(0, p.hist); cp.dispatchWorkgroups(blocks);
      cp.setPipeline(this.scanPipe); cp.setBindGroup(0, p.scan); cp.dispatchWorkgroups(1);
      cp.setPipeline(this.scatPipe); cp.setBindGroup(0, p.scat); cp.dispatchWorkgroups(blocks);
    }
    cp.end();
  }
}

// cpu reference / fallback: 16 bit counting sort, two 8 bit passes, stable
export function cpuSort16(keys, vals, n, tmpK, tmpV) {
  const c = new Uint32Array(256);
  for (let pass = 0; pass < 2; pass++) {
    const sh = pass * 8;
    const [ki, vi, ko, vo] = pass === 0 ? [keys, vals, tmpK, tmpV] : [tmpK, tmpV, keys, vals];
    c.fill(0);
    for (let i = 0; i < n; i++) c[(ki[i] >> sh) & 255]++;
    let s = 0;
    for (let b = 0; b < 256; b++) { const x = c[b]; c[b] = s; s += x; }
    for (let i = 0; i < n; i++) {
      const d = (ki[i] >> sh) & 255, j = c[d]++;
      ko[j] = ki[i]; vo[j] = vi[i];
    }
  }
}

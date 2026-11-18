// renderer.js - buffers, pipelines, one frame = preprocess -> sort -> draw
import { PREPROCESS, RENDER } from './shaders.js';
import { RadixSort, cpuSort16 } from './sort.js';
import { WORDS, SH_WORDS } from './loaders.js';

export class SplatRenderer {
  async init(canvas) {
    if (!navigator.gpu) throw new Error('WebGPU is not available in this browser');
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new Error('no WebGPU adapter');
    const features = [];
    if (adapter.features.has('timestamp-query')) features.push('timestamp-query');
    const L = adapter.limits;
    this.device = await adapter.requestDevice({
      requiredFeatures: features,
      requiredLimits: {
        maxStorageBufferBindingSize: L.maxStorageBufferBindingSize,
        maxBufferSize: L.maxBufferSize,
      },
    });
    this.timing = features.includes('timestamp-query');
    this.canvas = canvas;
    this.ctx = canvas.getContext('webgpu');
    this.format = navigator.gpu.getPreferredCanvasFormat();
    this.ctx.configure({ device: this.device, format: this.format, alphaMode: 'opaque' });

    const d = this.device;
    this.ubuf = d.createBuffer({ size: 112, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.ind = d.createBuffer({ size: 16, usage: GPUBufferUsage.INDIRECT | GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });

    const mod = code => d.createShaderModule({ code });
    this.prePipe = d.createComputePipeline({ layout: 'auto', compute: { module: mod(PREPROCESS), entryPoint: 'main' } });
    const rm = mod(RENDER);
    const blend = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' };
    this.drawPipe = d.createRenderPipeline({
      layout: 'auto',
      vertex: { module: rm, entryPoint: 'vs' },
      fragment: { module: rm, entryPoint: 'fs', targets: [{ format: this.format, blend: { color: blend, alpha: blend } }] },
      primitive: { topology: 'triangle-strip' },
    });

    if (this.timing) {
      this.qs = d.createQuerySet({ type: 'timestamp', count: 6 });
      this.qResolve = d.createBuffer({ size: 64, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
    }
    this.statBuf = d.createBuffer({ size: 80, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    this.statBusy = false;
    this.stats = { pre: 0, sort: 0, draw: 0, visible: 0, cpuSort: 0 };
    this.cap = 0;
    this.n = 0;
    this.maxBinding = Math.min(L.maxStorageBufferBindingSize, L.maxBufferSize);
  }

  // allocate for cap splats; drops SH if it would not fit in one binding
  alloc(cap, shDeg) {
    const d = this.device;
    for (const b of [this.splatBuf, this.shBuf, this.s2Buf, this.keys, this.vals]) b?.destroy();
    this.sorter && [this.sorter.keysB, this.sorter.valsB, this.sorter.hist, this.sorter.ubuf].forEach(b => b.destroy());
    if (shDeg && cap * SH_WORDS * 4 > this.maxBinding) shDeg = 0;
    this.shDeg = shDeg;
    this.cap = cap;
    this.n = 0;
    const S = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
    this.splatBuf = d.createBuffer({ size: Math.max(48, cap * WORDS * 4), usage: S });
    this.shBuf = d.createBuffer({ size: shDeg ? cap * SH_WORDS * 4 : 16, usage: S });
    this.s2Buf = d.createBuffer({ size: Math.max(32, cap * 32), usage: S });
    this.keys = d.createBuffer({ size: Math.max(4, cap * 4), usage: S });
    this.vals = d.createBuffer({ size: Math.max(4, cap * 4), usage: S });
    this.sorter = new RadixSort(d, Math.max(1, cap), this.keys, this.vals);
    const u = { binding: 0, resource: { buffer: this.ubuf } };
    this.preG0 = d.createBindGroup({ layout: this.prePipe.getBindGroupLayout(0), entries: [u] });
    this.preG1 = d.createBindGroup({
      layout: this.prePipe.getBindGroupLayout(1),
      entries: [this.splatBuf, this.shBuf, this.s2Buf, this.keys, this.vals, this.ind].map((b, i) => ({ binding: i, resource: { buffer: b } })),
    });
    this.drawG0 = d.createBindGroup({ layout: this.drawPipe.getBindGroupLayout(0), entries: [u] });
    this.drawG1 = d.createBindGroup({
      layout: this.drawPipe.getBindGroupLayout(1),
      entries: [{ binding: 0, resource: { buffer: this.s2Buf } }, { binding: 1, resource: { buffer: this.vals } }],
    });
    // cpu sort scratch
    this.cpuKeys = this.cpuVals = null;
  }

  // copy splats [from, to) of data to the gpu
  upload(data, from = 0, to = data.n) {
    if (to <= from) return;
    const q = this.device.queue;
    q.writeBuffer(this.splatBuf, from * WORDS * 4, data.buf, from * WORDS * 4, (to - from) * WORDS * 4);
    if (this.shDeg && data.sh) q.writeBuffer(this.shBuf, from * SH_WORDS * 4, data.sh.buffer, from * SH_WORDS * 4, (to - from) * SH_WORDS * 4);
    this.n = Math.max(this.n, to);
    this.data = data;
  }

  resize(maxDpr = 2) {
    const dpr = Math.min(devicePixelRatio || 1, maxDpr);
    const w = Math.max(2, Math.round(this.canvas.clientWidth * dpr)), h = Math.max(2, Math.round(this.canvas.clientHeight * dpr));
    if (w !== this.canvas.width || h !== this.canvas.height) { this.canvas.width = w; this.canvas.height = h; }
  }

  // cam: { view rows R (3x vec3), t (vec3), pos, fovy, near, far }
  frame(cam, opt = {}) {
    const d = this.device, n = this.n;
    const W = this.canvas.width, H = this.canvas.height;
    const fy = H / (2 * Math.tan(cam.fovy / 2)), fx = fy;
    const cpu = !!opt.cpuSort;
    const R = cam.R, t = cam.t;
    const deg = opt.sh === false ? 0 : this.shDeg;
    d.queue.writeBuffer(this.ubuf, 0, new Float32Array([
      ...R[0], t[0], ...R[1], t[1], ...R[2], t[2],
      ...cam.pos, deg,
      fx, fy, W / 2, H / 2,
      W, H, cam.near, cam.far,
      n, cpu ? 1 : 0, opt.splatScale ?? 1, 0,
    ]));
    d.queue.writeBuffer(this.ind, 0, new Uint32Array([4, cpu ? n : 0, 0, 0]));

    if (cpu && n) this._cpuSort(cam, n);

    const enc = d.createCommandEncoder();
    const ts = (a, b) => this.timing ? { querySet: this.qs, beginningOfPassWriteIndex: a, endOfPassWriteIndex: b } : undefined;
    if (n) {
      const cp = enc.beginComputePass(this.timing ? { timestampWrites: ts(0, 1) } : undefined);
      cp.setPipeline(this.prePipe);
      cp.setBindGroup(0, this.preG0);
      cp.setBindGroup(1, this.preG1);
      cp.dispatchWorkgroups(Math.ceil(n / 256));
      cp.end();
      if (!cpu) this.sorter.encode(enc, n, ts(2, 3));
    }
    const rp = enc.beginRenderPass({
      colorAttachments: [{ view: this.ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: opt.bg || { r: 0.05, g: 0.055, b: 0.07, a: 1 } }],
      ...(this.timing ? { timestampWrites: ts(4, 5) } : {}),
    });
    if (n) {
      rp.setPipeline(this.drawPipe);
      rp.setBindGroup(0, this.drawG0);
      rp.setBindGroup(1, this.drawG1);
      rp.drawIndirect(this.ind, 0);
    }
    rp.end();

    const wantStats = !this.statBusy && opt.stats !== false;
    if (wantStats) {
      if (this.timing) {
        enc.resolveQuerySet(this.qs, 0, 6, this.qResolve, 0);
        enc.copyBufferToBuffer(this.qResolve, 0, this.statBuf, 0, 48);
      }
      enc.copyBufferToBuffer(this.ind, 0, this.statBuf, 64, 16);
    }
    d.queue.submit([enc.finish()]);
    if (wantStats) {
      this.statBusy = true;
      const cpuMode = cpu;
      this.statBuf.mapAsync(GPUMapMode.READ).then(() => {
        const a = this.statBuf.getMappedRange();
        if (this.timing) {
          const q = new BigUint64Array(a, 0, 6);
          const ms = (x, y) => Number(q[y] - q[x]) / 1e6;
          this.stats.pre = ms(0, 1);
          this.stats.sort = cpuMode ? 0 : ms(2, 3);
          this.stats.draw = ms(4, 5);
        }
        this.stats.visible = new Uint32Array(a, 64, 4)[1];
        this.statBuf.unmap();
        this.statBusy = false;
      }).catch(() => { this.statBusy = false; });
    }
  }

  // the "classic" way: depth + counting sort on the cpu every frame, upload the order
  _cpuSort(cam, n) {
    const t0 = performance.now();
    if (!this.cpuKeys || this.cpuKeys.length < n) {
      this.cpuKeys = new Uint32Array(n); this.cpuVals = new Uint32Array(n);
      this.cpuTK = new Uint32Array(n); this.cpuTV = new Uint32Array(n);
    }
    const f = this.data.f, k = this.cpuKeys, v = this.cpuVals;
    const [a, b, c] = cam.R[2], tz = cam.t[2], near = cam.near, span = cam.far - cam.near;
    for (let i = 0; i < n; i++) {
      const o = i * WORDS;
      const z = a * f[o] + b * f[o + 1] + c * f[o + 2] + tz;
      let q = (z - near) / span;
      q = q < 0 ? 0 : q > 1 ? 1 : q;
      k[i] = ((1 - q) * 65534) | 0;
      v[i] = i;
    }
    cpuSort16(k, v, n, this.cpuTK, this.cpuTV);
    this.device.queue.writeBuffer(this.vals, 0, v.buffer, 0, n * 4);
    this.stats.cpuSort = performance.now() - t0;
  }
}

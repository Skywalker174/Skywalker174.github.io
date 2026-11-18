// render.js - WebGPU side: runs the sim, draws the world, sprites, particles, bloom
import { FIRE } from './game.js';
import { Sim, CELLS, M } from './sim.js';
import { WORLD, SPRITE, PARTICLE_CS, PARTICLE_DRAW, BRIGHT, BLUR, COMPOSITE } from './shaders.js';

const K = { SPIRIT: 8, RIFT: 9, AURA: 10, SPARK: 11 };
const INST_FLOATS = 12;
const MAX_INST = 256;
const MAX_PARTS = 8192;
const PART_FLOATS = 8;
const HDR = 'rgba16float';
const SIM_HZ = 60;

export class Renderer {
  async init(canvas) {
    if (!navigator.gpu) throw new Error('WebGPU not available');
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new Error('no WebGPU adapter');
    this.adapter = adapter;
    this.device = await adapter.requestDevice();
    this.canvas = canvas;
    this.ctx = canvas.getContext('webgpu');
    this.format = navigator.gpu.getPreferredCanvasFormat();
    this.ctx.configure({ device: this.device, format: this.format, alphaMode: 'opaque' });

    const d = this.device;
    this.sim = new Sim(d);
    this.simAcc = 0;
    this.globals = new Float32Array(16 + 32 * 4 * 2);
    this.gBuf = d.createBuffer({ size: this.globals.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.ppBuf = d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.dirH = d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.dirV = d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.sampler = d.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
    this.dynBuf = d.createBuffer({ size: MAX_INST * INST_FLOATS * 4, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    this.dyn = new Float32Array(MAX_INST * INST_FLOATS);
    this.partBuf = d.createBuffer({ size: MAX_PARTS * PART_FLOATS * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.partHead = 0;
    this.spawnQ = [];
    this.time = 0;
    this.lavaLights = [];
    this.scanT = 0;
    this._pipelines();
    this.resize();
  }

  _pipelines() {
    const d = this.device;
    const mod = (code, label) => d.createShaderModule({ code, label });
    const all = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE;
    this.gLayout = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: all, buffer: {} }] });
    this.gGroup = d.createBindGroup({ layout: this.gLayout, entries: [{ binding: 0, resource: { buffer: this.gBuf } }] });
    const alpha = { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } };
    const add = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };

    this.worldLayout = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } },
      ],
    });
    const wMod = mod(WORLD, 'world');
    this.worldPipe = d.createRenderPipeline({
      layout: d.createPipelineLayout({ bindGroupLayouts: [this.gLayout, this.worldLayout] }),
      vertex: { module: wMod, entryPoint: 'vs' },
      fragment: { module: wMod, entryPoint: 'fs', targets: [{ format: HDR }] },
    });

    const spMod = mod(SPRITE, 'sprite');
    const f4 = (loc, off) => ({ shaderLocation: loc, offset: off, format: 'float32x4' });
    this.spritePipe = d.createRenderPipeline({
      layout: d.createPipelineLayout({ bindGroupLayouts: [this.gLayout] }),
      vertex: {
        module: spMod, entryPoint: 'vs',
        buffers: [{
          arrayStride: INST_FLOATS * 4, stepMode: 'instance',
          attributes: [
            { shaderLocation: 0, offset: 0, format: 'float32x2' },
            { shaderLocation: 1, offset: 8, format: 'float32x2' },
            f4(2, 16), f4(3, 32),
          ],
        }],
      },
      fragment: { module: spMod, entryPoint: 'fs', targets: [{ format: HDR, blend: alpha }] },
      primitive: { topology: 'triangle-strip' },
    });

    this.pcLayout = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } }] });
    this.prLayout = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } }] });
    this.pcGroup = d.createBindGroup({ layout: this.pcLayout, entries: [{ binding: 0, resource: { buffer: this.partBuf } }] });
    this.prGroup = d.createBindGroup({ layout: this.prLayout, entries: [{ binding: 0, resource: { buffer: this.partBuf } }] });
    const pcMod = mod(PARTICLE_CS, 'pcs');
    this.pcPipe = d.createComputePipeline({
      layout: d.createPipelineLayout({ bindGroupLayouts: [this.gLayout, this.pcLayout] }),
      compute: { module: pcMod, entryPoint: 'cs' },
    });
    const prMod = mod(PARTICLE_DRAW, 'pdraw');
    this.prPipe = d.createRenderPipeline({
      layout: d.createPipelineLayout({ bindGroupLayouts: [this.gLayout, this.prLayout] }),
      vertex: { module: prMod, entryPoint: 'vs' },
      fragment: { module: prMod, entryPoint: 'fs', targets: [{ format: HDR, blend: add }] },
      primitive: { topology: 'triangle-strip' },
    });

    const texL = (n, extra = 0) => d.createBindGroupLayout({
      entries: [
        ...Array.from({ length: n }, (_, i) => ({ binding: i, visibility: GPUShaderStage.FRAGMENT, texture: {} })),
        { binding: n, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
        ...Array.from({ length: extra }, (_, i) => ({ binding: n + 1 + i, visibility: GPUShaderStage.FRAGMENT, buffer: {} })),
      ],
    });
    this.brightLayout = texL(1);
    this.blurLayout = texL(1, 1);
    this.compLayout = texL(2, 1);
    const post = (code, layout, format) => {
      const m = mod(code, 'post');
      return d.createRenderPipeline({
        layout: d.createPipelineLayout({ bindGroupLayouts: [layout] }),
        vertex: { module: m, entryPoint: 'vs' },
        fragment: { module: m, entryPoint: 'fs', targets: [{ format }] },
      });
    };
    this.brightPipe = post(BRIGHT, this.brightLayout, HDR);
    this.blurPipe = post(BLUR, this.blurLayout, HDR);
    this.compPipe = post(COMPOSITE, this.compLayout, this.format);
  }

  resize() {
    // phones: 1.5x is plenty sharp for pixel cells and saves a lot of fill
    const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr || 2);
    this.dpr = dpr;
    const w = Math.max(2, Math.floor(this.canvas.clientWidth * dpr));
    const h = Math.max(2, Math.floor(this.canvas.clientHeight * dpr));
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    this.canvas.width = w; this.canvas.height = h;
    const d = this.device;
    const tex = (tw, th) => d.createTexture({ size: [tw, th], format: HDR, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    for (const t of [this.hdr, this.b1, this.b2]) t?.destroy();
    this.hdr = tex(w, h);
    const hw = Math.max(1, w >> 1), hh = Math.max(1, h >> 1);
    this.b1 = tex(hw, hh); this.b2 = tex(hw, hh);
    d.queue.writeBuffer(this.dirH, 0, new Float32Array([1 / hw, 0, 0, 0]));
    d.queue.writeBuffer(this.dirV, 0, new Float32Array([0, 1 / hh, 0, 0]));
    const v = t => t.createView();
    this.brightGroup = d.createBindGroup({ layout: this.brightLayout, entries: [{ binding: 0, resource: v(this.hdr) }, { binding: 1, resource: this.sampler }] });
    this.blurHGroup = d.createBindGroup({ layout: this.blurLayout, entries: [{ binding: 0, resource: v(this.b1) }, { binding: 1, resource: this.sampler }, { binding: 2, resource: { buffer: this.dirH } }] });
    this.blurVGroup = d.createBindGroup({ layout: this.blurLayout, entries: [{ binding: 0, resource: v(this.b2) }, { binding: 1, resource: this.sampler }, { binding: 2, resource: { buffer: this.dirV } }] });
    this.compGroup = d.createBindGroup({ layout: this.compLayout, entries: [{ binding: 0, resource: v(this.hdr) }, { binding: 1, resource: v(this.b1) }, { binding: 2, resource: this.sampler }, { binding: 3, resource: { buffer: this.ppBuf } }] });
  }

  // new level (or restart): push the starting grid to the gpu
  _load(game) {
    this.game = game;
    this.gen = game.gen;
    this.sim.init(game.gw, game.gh, game.initMat, game.initTemp);
    this.worldGroup = this.device.createBindGroup({
      layout: this.worldLayout,
      entries: [{ binding: 0, resource: { buffer: this.sim.matBuf } }, { binding: 1, resource: { buffer: this.sim.tBuf } }],
    });
    this.device.queue.writeBuffer(this.partBuf, 0, new Float32Array(MAX_PARTS * PART_FLOATS));
    this.partHead = 0;
    this.simAcc = 0;
    this.lavaLights = [];
    this.scanT = 0;
  }

  // advance the sandbox. called every frame, keeps its own fixed rate
  simulate(game, dt, running = true) {
    if (this.game !== game || this.gen !== game.gen) this._load(game);
    if (!running) return;
    this.simAcc = Math.min(this.simAcc + dt, 4 / SIM_HZ);
    let ticks = 0;
    while (this.simAcc >= 1 / SIM_HZ) {
      this.sim.tick(game.sources(), 4);
      this.simAcc -= 1 / SIM_HZ;
      ticks++;
    }
    if (ticks) {
      const e = this.device.createCommandEncoder();
      const s = this.sim.readback(e);
      this.device.queue.submit([e.finish()]);
      this.sim.collect(s);
    }
    game.grid = this.sim.latest;
  }

  spawn(x, y, vx, vy, life, size, kind) {
    if (this.spawnQ.length > 12000) return;
    this.spawnQ.push(x, y, vx, vy, life, life, size, kind);
  }

  burst(x, y, n, kind, speed = 4, life = 0.8, size = 0.12, up = 0) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.3 + Math.random() * 0.7);
      this.spawn(x, y, Math.cos(a) * s, Math.sin(a) * s + up, life * (0.6 + Math.random() * 0.6), size * (0.6 + Math.random() * 0.8), kind);
    }
  }

  _flushSpawns() {
    const q = this.spawnQ;
    if (!q.length) return;
    let count = q.length / PART_FLOATS;
    const arr = new Float32Array(q);
    let src = 0;
    while (count > 0) {
      const room = Math.min(count, MAX_PARTS - this.partHead);
      this.device.queue.writeBuffer(this.partBuf, this.partHead * PART_FLOATS * 4, arr, src * PART_FLOATS, room * PART_FLOATS);
      this.partHead = (this.partHead + room) % MAX_PARTS;
      src += room; count -= room;
    }
    this.spawnQ = [];
  }

  // look at the cpu copy of the grid now and then: lava lights + ambient particles
  _scan(game) {
    const g = game.grid, gw = game.gw, gh = game.gh;
    const lights = [];
    const lavaCells = [], steamCells = [], wsrc = [];
    for (let ty = 0; ty < game.H; ty++) {
      let run = null;
      for (let tx = 0; tx <= game.W; tx++) {
        let n = 0;
        if (tx < game.W) {
          for (let sy = 0; sy < CELLS; sy += 2) for (let sx = 0; sx < CELLS; sx += 2) {
            const m = g[(ty * CELLS + sy) * gw + tx * CELLS + sx];
            if (m === M.LAVA || m === M.LSRC || m === M.VENT) n++;
          }
        }
        if (n > 3) { if (run) run.x1 = tx; else run = { x0: tx, x1: tx, y: ty }; }
        else if (run) { lights.push(run); run = null; }
      }
    }
    this.lavaLights = lights.slice(0, 18);
    // a few random samples for particles
    for (let i = 0; i < 400; i++) {
      const x = (Math.random() * gw) | 0, y = (Math.random() * gh) | 0;
      const m = g[y * gw + x];
      if (m === M.LAVA && y + 1 < gh && g[(y + 1) * gw + x] === M.AIR) lavaCells.push([x, y]);
      else if (m === M.STEAM) steamCells.push([x, y]);
    }
    this.lavaSurf = lavaCells;
    this.steamCells = steamCells;
  }

  _effects(game, dt, events) {
    const r = Math.random;
    for (const p of game.players) {
      if (!p.alive) continue;
      const cx = p.x, cy = p.y + 0.5;
      const fire = p.elem === FIRE;
      let n = dt * (fire ? 45 : 16);
      for (let i = 0; i < n || r() < n - i; i++) {
        if (fire) this.spawn(cx + (r() - 0.5) * 0.4, cy + 0.15 + r() * 0.3, (r() - 0.5) * 0.8 - p.vx * 0.15, 0.6 + r() * 1.2, 0.35 + r() * 0.45, 0.07 + r() * 0.09, 0);
        else this.spawn(cx + (r() - 0.5) * 0.6, cy + (r() - 0.3) * 0.6, (r() - 0.5) * 0.6 - p.vx * 0.1, (r() - 0.2) * 0.6, 0.6 + r() * 0.6, 0.05 + r() * 0.06, 1);
      }
      if (p.act) {
        // the power: sprays outward
        n = dt * 120;
        for (let i = 0; i < n; i++) {
          const a = r() * Math.PI * 2, s = 3 + r() * 4;
          this.spawn(cx, cy, Math.cos(a) * s, Math.sin(a) * s, 0.3 + r() * 0.3, fire ? 0.1 + r() * 0.1 : 0.06 + r() * 0.06, fire ? 0 : 1);
        }
      }
    }
    for (const [x, y] of this.lavaSurf ?? []) if (r() < dt * 6) this.spawn((x + 0.5) / CELLS, (y + 1) / CELLS, (r() - 0.5) * 0.6, 1.5 + r() * 2, 0.6 + r() * 0.5, 0.05 + r() * 0.05, 0);
    for (const [x, y] of this.steamCells ?? []) if (r() < dt * 3) this.spawn((x + 0.5) / CELLS, (y + 0.5) / CELLS, (r() - 0.5) * 0.4, 0.8, 1.2, 0.25, 4);

    for (const e of events) {
      const el = e.who !== undefined ? game.players[e.who]?.elem : 0;
      switch (e.type) {
        case 'jump': this.burst(e.x, e.y + 0.05, 8, el === FIRE ? 0 : 1, 2.5, 0.4, 0.09); break;
        case 'land': this.burst(e.x, e.y + 0.05, 10, el === FIRE ? 0 : 1, 3, 0.35, 0.08, 1); break;
        case 'splash': this.burst(e.x, e.y, 16, el === FIRE ? 0 : 1, 4, 0.6, 0.1, 2); break;
        case 'spark': this.burst(e.x, e.y, 30, 2, 5, 0.8, 0.08); this.burst(e.x, e.y, 14, 5, 3, 0.9, 0.12); this.burst(e.x, e.y, 14, 6, 3, 0.9, 0.12); break;
        case 'death':
          this.burst(e.x, e.y, 90, el === FIRE ? 0 : 1, 7, 1.1, 0.15);
          this.burst(e.x, e.y, 40, 4, 2, 1.4, 0.35, 1.5);
          break;
        case 'win':
          for (const p of game.players) { this.burst(p.x, p.y + 0.6, 80, 5, 6, 1.4, 0.12, 2); this.burst(p.x, p.y + 0.6, 80, 6, 6, 1.4, 0.12, 2); }
          break;
      }
    }
  }

  frame(game, dt, events, fx = {}) {
    this.time += dt;
    if (this.game !== game || this.gen !== game.gen) this._load(game);
    this.resize();
    const d = this.device;
    const W = game.W, H = game.H;

    this.scanT -= dt;
    if (this.scanT <= 0) { this._scan(game); this.scanT = 0.25; }

    // padX (css px) keeps the side strips free for touch buttons
    const pad = (this.padX || 0) * (this.dpr || 1);
    let ppu = Math.min(Math.max(this.w * 0.5, this.w - 2 * pad) / W, this.h / H);
    let cx = W / 2, cy = H / 2;
    if (this.debugCam) { const c = this.debugCam; ppu = this.h / c.units; cx = c.x; cy = c.y; }
    const sx = 2 * ppu / this.w, sy = 2 * ppu / this.h;
    const g = this.globals;
    g.set([sx, sy, -cx * sx, -cy * sy, this.w, this.h, ppu, this.time, 0, fx.flash ?? 0, fx.fade ?? 0, dt, W, H, game.gw, game.gh]);

    const lights = [];
    const L = (x, y, rad, s, c) => lights.push([x, y, rad, s, ...c]);
    for (const p of game.players) {
      if (!p.alive) continue;
      const fl = 1 + 0.08 * Math.sin(this.time * 17 + p.x) + 0.05 * Math.sin(this.time * 7.3);
      const boost = p.act ? 1.6 : 1;
      if (p.elem === FIRE) L(p.x, p.y + 0.5, 7.5 * Math.sqrt(boost), 1.4 * fl * boost, [1.0, 0.5, 0.18]);
      else L(p.x, p.y + 0.5, 6.5 * Math.sqrt(boost), 1.05 * boost, [0.35, 0.75, 1.0]);
    }
    for (const run of this.lavaLights) {
      const len = run.x1 - run.x0 + 1;
      L((run.x0 + run.x1 + 1) / 2, run.y + 0.8, len * 0.6 + 3.5, 0.95, [1.0, 0.38, 0.08]);
    }
    if (game.exit) {
      const e = game.exit;
      L(e.x + e.w / 2, e.y + e.h / 2, 5 + game.exitT * 4, 0.6 + game.exitT, [0.8, 0.6, 1.0]);
    }
    for (const s of game.sparks) if (!s.got) L(s.x, s.y, 2.0, 0.4, [1, 0.85, 0.5]);
    const nL = Math.min(32, lights.length);
    g[8] = nL;
    for (let i = 0; i < nL; i++) {
      const [x, y, rad, st, r, gg, b] = lights[i];
      g.set([x, y, rad, st], 16 + i * 4);
      g.set([r, gg, b, 1], 16 + 128 + i * 4);
    }
    d.queue.writeBuffer(this.gBuf, 0, g);
    d.queue.writeBuffer(this.ppBuf, 0, new Float32Array([fx.flash ?? 0, fx.fade ?? 0, this.time % 100, 0]));

    // sprites
    const a = this.dyn;
    let n = 0;
    const put = (x, y, w, h, k, p1 = 0, p2 = 0, p3 = 0, c0 = 0, c1 = 0, c2 = 0, c3 = 1) => {
      if (n >= MAX_INST) return;
      a.set([x, y, w, h, k, p1, p2, p3, c0, c1, c2, c3], n * INST_FLOATS); n++;
    };
    if (game.exit) {
      const e = game.exit;
      put(e.x + e.w / 2, e.y + e.h / 2, 3.4, 4.0, K.RIFT, Math.min(1, game.exitT / 0.7));
    }
    for (const s of game.sparks) if (!s.got) put(s.x, s.y + Math.sin(this.time * 2.2 + s.x) * 0.08, 1.0, 1.0, K.SPARK);
    for (const p of game.players) if (p.alive && p.act) put(p.x, p.y + p.h * 0.5, 5, 5, K.AURA, p.elem, Math.min(1, p.actT * 4));
    game.players.forEach((p, i) => {
      if (!p.alive) return;
      let sq = 1 + Math.max(-0.18, Math.min(0.22, p.vy * 0.016));
      if (p.landT > 0) sq = 1 - p.landT * 1.6;
      if (p.grounded && Math.abs(p.vx) > 0.5) sq += Math.sin(p.runT * 5) * 0.035;
      const blink = (this.time + i * 1.7) % 3.7 < 0.12 ? 1 : 0;
      put(p.x, p.y + 0.72, 1.45, 1.65, K.SPIRIT, p.elem, p.face, sq, blink, i * 0.37, 0, 1);
    });
    d.queue.writeBuffer(this.dynBuf, 0, a, 0, n * INST_FLOATS);

    this._effects(game, dt, events);
    this._flushSpawns();

    const enc = d.createCommandEncoder();
    const cp = enc.beginComputePass();
    cp.setPipeline(this.pcPipe);
    cp.setBindGroup(0, this.gGroup);
    cp.setBindGroup(1, this.pcGroup);
    cp.dispatchWorkgroups(Math.ceil(MAX_PARTS / 64));
    cp.end();

    const sp = enc.beginRenderPass({ colorAttachments: [{ view: this.hdr.createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } }] });
    sp.setBindGroup(0, this.gGroup);
    sp.setPipeline(this.worldPipe);
    sp.setBindGroup(1, this.worldGroup);
    sp.draw(3);
    sp.setPipeline(this.spritePipe);
    sp.setBindGroup(0, this.gGroup);
    sp.setVertexBuffer(0, this.dynBuf);
    if (n) sp.draw(4, n);
    sp.setPipeline(this.prPipe);
    sp.setBindGroup(1, this.prGroup);
    sp.draw(4, MAX_PARTS);
    sp.end();

    const pass = (view, pipe, group) => {
      const p = enc.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } }] });
      p.setPipeline(pipe); p.setBindGroup(0, group); p.draw(3); p.end();
    };
    pass(this.b1.createView(), this.brightPipe, this.brightGroup);
    pass(this.b2.createView(), this.blurPipe, this.blurHGroup);
    pass(this.b1.createView(), this.blurPipe, this.blurVGroup);
    pass(this.b2.createView(), this.blurPipe, this.blurHGroup);
    pass(this.b1.createView(), this.blurPipe, this.blurVGroup);
    pass(this.ctx.getCurrentTexture().createView(), this.compPipe, this.compGroup);
    d.queue.submit([enc.finish()]);
  }
}

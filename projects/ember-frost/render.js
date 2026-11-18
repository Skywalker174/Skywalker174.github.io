// WebGPU renderer for Ember & Frost.
// Two pipelines, one uniform buffer, no textures:
//   1. sprites   - one instanced quad per tile/object; the fragment shader draws each
//                  shape procedurally (signed-distance shapes, animated liquids).
//   2. particles - a static buffer of random seeds; the vertex shader places every
//                  particle from the seed, the clock and a short history of character
//                  positions, so the CPU never updates individual particles.
import { T, EMBER, MELT_TIME } from './game.js';

const MAX_SPRITES = 640, SPRITE_FLOATS = 12, TRAIL = 16, PARTICLES_EACH = 72;

const SHARED = /* wgsl */`
struct Uniforms {
  view: vec4f,                 // world -> clip: xy scale, zw offset
  misc: vec4f,                 // x: time in seconds
  trail: array<vec4f, 32>,     // 16 past positions per character (xy), z: 1 alive / 0 hidden
};
@group(0) @binding(0) var<uniform> u: Uniforms;
fn corner(vi: u32) -> vec2f {
  var corners = array<vec2f, 6>(vec2f(0, 0), vec2f(1, 0), vec2f(0, 1), vec2f(0, 1), vec2f(1, 0), vec2f(1, 1));
  return corners[vi];
}
fn hash(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }
`;

const SPRITES = SHARED + /* wgsl */`
struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) world: vec2f,
  @location(2) @interpolate(flat) color: vec4f,
  @location(3) @interpolate(flat) misc: vec4f,   // x: kind, y: seed, z: state
};
@vertex fn vs(@builtin(vertex_index) vi: u32, @location(0) rect: vec4f,
              @location(1) color: vec4f, @location(2) misc: vec4f) -> VOut {
  var out: VOut;
  let c = corner(vi);
  out.world = rect.xy + c * rect.zw;
  out.pos = vec4f(out.world * u.view.xy + u.view.zw, 0, 1);
  out.uv = c; out.color = color; out.misc = misc;
  return out;
}
fn eyes(p: vec2f, facing: f32, tint: vec3f, col: vec3f) -> vec3f {
  let shift = vec2f(0.05 * facing, 0.0);
  let e = min(length(p - vec2f(-0.11, 0.0) - shift), length(p - vec2f(0.11, 0.0) - shift));
  let shine = min(length(p - vec2f(-0.125, -0.02) - shift), length(p - vec2f(0.095, -0.02) - shift));
  let withEye = mix(col, tint, smoothstep(0.066, 0.052, e));
  return mix(withEye, vec3f(1.0), smoothstep(0.022, 0.012, shine));
}
@fragment fn fs(in: VOut) -> @location(0) vec4f {
  let kind = i32(round(in.misc.x));
  let uv = in.uv;
  let t = u.misc.x;
  let state = in.misc.z;
  var col = in.color.rgb;
  var a = in.color.a;
  let cell = floor(in.world);

  if (kind == 0) {                       // solid block
    col *= 0.88 + 0.14 * hash(cell);
    let edge = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
    col *= 0.84 + 0.16 * smoothstep(0.0, 0.07, edge);
    if (state > 0.5 && uv.y < 0.13) { col = mix(col, vec3f(0.66, 0.71, 0.63), 0.6); }
  } else if (kind == 1) {                // liquid pool with a moving surface
    let wave = 0.17 + 0.05 * sin(in.world.x * 5.0 + t * 2.6) + 0.025 * sin(in.world.x * 11.0 - t * 3.7);
    let depth = uv.y - wave;
    if (depth < 0.0) {
      col = vec3f(0.05, 0.07, 0.08) + in.color.rgb * 0.10 * smoothstep(-0.2, 0.0, depth);
    } else {
      col = mix(in.color.rgb * 1.35, in.color.rgb * 0.5, smoothstep(0.0, 0.8, depth));
      col += vec3f(0.5) * smoothstep(0.05, 0.0, depth);
      col += in.color.rgb * 0.25 * step(0.965, hash(floor(in.world * 9.0) + floor(t * 3.0)));
    }
  } else if (kind == 2) {                // ice (walls and frozen water)
    let streak = fract((uv.x + uv.y) * 2.5 + hash(cell));
    col += vec3f(0.22) * smoothstep(0.07, 0.0, abs(streak - 0.5));
    let edge = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
    col *= 0.86 + 0.14 * smoothstep(0.0, 0.1, edge);
    a *= 1.0 - state * 0.85;
  } else if (kind == 3) {                // gem
    var p = uv - vec2f(0.5);
    p.y += 0.06 * sin(t * 3.0 + in.misc.y * 6.28);
    let d = abs(p.x) * 1.25 + abs(p.y) - 0.27;
    let body = smoothstep(0.02, 0.0, d);
    col = in.color.rgb * (0.7 + 0.6 * smoothstep(0.0, -0.27, d));
    col += vec3f(0.45) * smoothstep(0.03, 0.0, abs(p.x + p.y + 0.07)) * body;
    let glow = 0.5 * exp(-max(d, 0.0) * 16.0);
    col = mix(in.color.rgb, col, body);
    a = max(body, glow);
  } else if (kind == 4) {                // exit door: arch, 1 x 1.5 tiles
    let q = vec2f(uv.x - 0.5, (uv.y - 0.3) * 1.5);
    let arch = select(length(q), abs(q.x), uv.y >= 0.3);
    let pulse = 0.5 + 0.5 * sin(t * 5.0);
    let inner = in.color.rgb * mix(0.22, 0.75 + 0.25 * pulse, state);
    col = mix(inner, in.color.rgb * 0.95, smoothstep(0.30, 0.33, arch));
    a = smoothstep(0.42, 0.40, arch);
  } else if (kind == 5) {                // pressure plate
    a = step(0.80 + 0.12 * state, uv.y) * step(abs(uv.x - 0.5), 0.4);
    col *= 1.0 - 0.35 * state;
  } else if (kind == 6) {                // gate bars
    a = 0.30 + 0.70 * step(0.45, fract(uv.x * 3.0 + 0.2));
    col *= 0.8 + 0.2 * step(0.5, fract(uv.y * 4.0));
    a *= mix(1.0, 0.14, state);
  } else if (kind == 7) {                // Ember: a flame with a flickering tip
    let p = uv - vec2f(0.5, 0.62);
    let up = clamp(-p.y / 0.56, 0.0, 1.0);
    let sway = 0.07 * sin(t * 9.0 + up * 5.0) * up;
    let halfWidth = 0.34 * pow(1.0 - up, 0.75);
    let tip = smoothstep(0.02, 0.0, abs(p.x - sway) - halfWidth) * step(p.y, 0.0) * step(-0.56, p.y);
    let body = smoothstep(0.02, 0.0, length(p) - 0.34);
    a = max(body, tip);
    let heat = length(uv - vec2f(0.5, 0.70));
    col = mix(vec3f(1.0, 0.94, 0.58), vec3f(1.0, 0.48, 0.12), smoothstep(0.04, 0.30, heat));
    col = mix(col, vec3f(0.86, 0.20, 0.08), smoothstep(0.30, 0.52, heat));
    col = eyes(p, state, vec3f(0.16, 0.05, 0.03), col);
  } else if (kind == 8) {                // Frost: a faceted crystal with three spikes
    let p = uv - vec2f(0.5, 0.62);
    let q = abs(p);
    let hex = max(q.x * 0.866 + q.y * 0.5, q.y) - 0.31;
    var d = hex;
    for (var i = -1; i <= 1; i++) {
      let ox = f32(i) * 0.15;
      let top = select(-0.47, -0.56, i == 0);
      let spike = max(abs(p.x - ox) * 2.6 + (top - p.y), p.y + 0.2);
      d = min(d, spike);
    }
    a = smoothstep(0.02, 0.0, d);
    col = mix(vec3f(0.93, 0.98, 1.0), vec3f(0.33, 0.70, 0.96), smoothstep(-0.35, 0.38, p.y + p.x * 0.35));
    col += vec3f(0.14) * step(0.90, fract((p.x - p.y) * 5.0 + 0.2));
    col = eyes(p, state, vec3f(0.05, 0.12, 0.28), col);
  } else {                               // background wall
    let row = floor(in.world.y * 2.0);
    let brick = vec2f(in.world.x * 1.0 + 0.5 * (row % 2.0), in.world.y * 2.0);
    let f = fract(brick);
    let mortar = smoothstep(0.0, 0.05, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y) * 0.5));
    col = mix(vec3f(0.060, 0.082, 0.088), vec3f(0.095, 0.125, 0.130), mortar);
    col *= 0.9 + 0.2 * hash(floor(brick));
    col *= 1.0 - 0.35 * smoothstep(3.0, 9.0, in.world.y);
    a = 1.0;
  }
  return vec4f(col * a, a);              // premultiplied alpha
}`;

const PARTICLES = SHARED + /* wgsl */`
struct POut { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) color: vec3f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @location(0) seed: vec4f) -> POut {
  var out: POut;
  let c = corner(vi);
  let who = u32(seed.w);
  let age = fract(u.misc.x * (0.7 + seed.z * 0.5) + seed.x);      // 0 = newborn, 1 = gone
  let past = u.trail[min(u32(age * 16.0), 15u) + who * 16u];      // where the character was
  let ember = who == 0u;
  let drift = select(0.9, -1.4, ember) * age * (0.4 + seed.z * 0.6);  // sparks rise, snow falls
  let wobble = 0.08 * sin(age * 12.0 + seed.x * 40.0);
  let centre = past.xy + vec2f((seed.y - 0.5) * 0.5 + wobble, drift - 0.05);
  let size = mix(0.22, 0.04, age) * past.z;
  out.pos = vec4f((centre + (c - 0.5) * size) * u.view.xy + u.view.zw, 0, 1);
  out.uv = c;
  let hot = mix(vec3f(1.0, 0.80, 0.30), vec3f(0.90, 0.20, 0.05), age);
  let cold = mix(vec3f(0.90, 0.97, 1.0), vec3f(0.30, 0.60, 1.0), age);
  out.color = select(cold, hot, ember) * (1.0 - age) * 0.6;
  return out;
}
@fragment fn fs(in: POut) -> @location(0) vec4f {
  let soft = smoothstep(0.5, 0.0, length(in.uv - 0.5));
  return vec4f(in.color * soft, 0.0);    // additive
}`;

// offscreen: true skips the canvas swap chain; frames are only produced by snapshot().
// Automated checks use it because headless browsers may not be able to present.
export async function createRenderer(canvas, { offscreen = false } = {}) {
  if (!navigator.gpu) throw new Error('WebGPU is not available in this browser.');
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error('No WebGPU adapter was found on this device.');
  const device = await adapter.requestDevice();
  device.addEventListener('uncapturederror', e => console.error('WebGPU:', e.error.message));
  device.lost.then(info => console.error('WebGPU device lost:', info.message));
  const format = offscreen ? 'rgba8unorm' : navigator.gpu.getPreferredCanvasFormat();
  const context = offscreen ? null : canvas.getContext('webgpu');
  context?.configure({ device, format, alphaMode: 'opaque' });

  const uniformData = new Float32Array(8 + TRAIL * 2 * 4);
  const uniformBuffer = device.createBuffer({ size: uniformData.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const spriteData = new Float32Array(MAX_SPRITES * SPRITE_FLOATS);
  const spriteBuffer = device.createBuffer({ size: spriteData.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });

  // Particle seeds are written once and never touched again.
  const seeds = new Float32Array(PARTICLES_EACH * 2 * 4);
  let random = 174;
  const next = () => (random = (Math.imul(random, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < PARTICLES_EACH * 2; i++) seeds.set([next(), next(), next(), i < PARTICLES_EACH ? 0 : 1], i * 4);
  const seedBuffer = device.createBuffer({ size: seeds.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(seedBuffer, 0, seeds);

  const layout = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: {} }] });
  const bindGroup = device.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer: uniformBuffer } }] });
  const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [layout] });
  const makePipeline = (code, attributes, arrayStride, blend) => {
    const module = device.createShaderModule({ code });
    return device.createRenderPipeline({
      layout: pipelineLayout,
      vertex: { module, entryPoint: 'vs', buffers: [{ arrayStride, stepMode: 'instance', attributes }] },
      fragment: { module, entryPoint: 'fs', targets: [{ format, blend }] },
      primitive: { topology: 'triangle-list' }
    });
  };
  const over = { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } };
  const add = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } };
  const spritePipeline = makePipeline(SPRITES, [
    { shaderLocation: 0, offset: 0, format: 'float32x4' },
    { shaderLocation: 1, offset: 16, format: 'float32x4' },
    { shaderLocation: 2, offset: 32, format: 'float32x4' }], 48, over);
  const particlePipeline = makePipeline(PARTICLES, [{ shaderLocation: 0, offset: 0, format: 'float32x4' }], 16, add);

  let count = 0;
  const sprite = (x, y, w, h, color, kind, seed = 0, state = 0) => {
    if (count >= MAX_SPRITES) return;
    spriteData.set([x, y, w, h, color[0], color[1], color[2], color[3] ?? 1, kind, seed, state, 0], count++ * SPRITE_FLOATS);
  };
  const COLOR = {
    solid: [0.27, 0.33, 0.32], lava: [1.0, 0.42, 0.08], water: [0.15, 0.52, 0.95], acid: [0.45, 0.85, 0.2],
    ice: [0.70, 0.89, 1.0, 0.94], frozen: [0.80, 0.94, 1.0], gate: [0.86, 0.74, 0.42], plate: [0.90, 0.80, 0.45],
    ember: [1.0, 0.48, 0.16], frost: [0.40, 0.74, 1.0]
  };
  const trail = [[], []];
  let trailClock = 0, lastTime = 0;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }

  function draw(g, time) {
    resize();
    // Fit the whole level in the canvas, centred, with square tiles.
    const scale = Math.min(canvas.width / g.w, canvas.height / g.h);
    const ox = (canvas.width - g.w * scale) / 2, oy = (canvas.height - g.h * scale) / 2;
    uniformData.set([2 * scale / canvas.width, -2 * scale / canvas.height,
      2 * ox / canvas.width - 1, 1 - 2 * oy / canvas.height, time, 0, 0, 0]);

    // Record where each character was, a few dozen times per second, for the particle trails.
    trailClock += Math.min(0.1, Math.max(0, time - lastTime)); lastTime = time;
    const record = trailClock >= 1 / 40;
    if (record) trailClock = 0;
    g.players.forEach((p, who) => {
      const now = [p.x + p.w / 2, p.y + p.h * 0.45, p.alive ? 1 : 0, 0];
      if (record || !trail[who].length) trail[who].unshift(now);
      trail[who].length = Math.min(trail[who].length, TRAIL);
      for (let i = 0; i < TRAIL; i++) uniformData.set(i === 0 ? now : trail[who][i] || now, 8 + (who * TRAIL + i) * 4);
    });
    device.queue.writeBuffer(uniformBuffer, 0, uniformData);

    count = 0;
    sprite(0, 0, g.w, g.h, [0, 0, 0], 9);
    for (const door of g.exits) {
      const who = g.exits.indexOf(door);
      sprite(door.x, door.y - 0.5, 1, 1.5, who === EMBER ? COLOR.ember : COLOR.frost, 4, 0, g.players[who].atExit ? 1 : 0);
    }
    for (let ty = 0; ty < g.h; ty++) for (let tx = 0; tx < g.w; tx++) {
      const i = ty * g.w + tx, t = g.tiles[i];
      if (t === T.SOLID) sprite(tx, ty, 1, 1, COLOR.solid, 0, 0, ty > 0 && g.tiles[i - g.w] !== T.SOLID ? 1 : 0);
      else if (t === T.LAVA) sprite(tx, ty, 1, 1, COLOR.lava, 1);
      else if (t === T.WATER) sprite(tx, ty, 1, 1, COLOR.water, 1);
      else if (t === T.ACID) sprite(tx, ty, 1, 1, COLOR.acid, 1);
      else if (t === T.ICE) sprite(tx, ty, 1, 1, COLOR.ice, 2, 0, g.timer[i] > 0 ? 1 - g.timer[i] / MELT_TIME : 0);
      else if (t === T.FROZEN) sprite(tx, ty, 1, 1, COLOR.frozen, 2, 0, g.timer[i] < 1 ? (1 - g.timer[i]) * 0.5 : 0);
      else if (t === T.GATE) sprite(tx, ty, 1, 1, COLOR.gate, 6, 0, g.gateOpen ? 1 : 0);
    }
    for (const plate of g.plates) sprite(plate.x, plate.y, 1, 1, COLOR.plate, 5, 0, plate.down ? 1 : 0);
    for (const gem of g.gems) if (!gem.taken) sprite(gem.x, gem.y, 1, 1, gem.who === EMBER ? COLOR.ember : COLOR.frost, 3, gem.x * 0.37);
    g.players.forEach((p, who) => {
      if (p.alive) sprite(p.x + p.w / 2 - 0.6, p.y + p.h - 1.25, 1.2, 1.3, [1, 1, 1], 7 + who, 0, p.facing);
    });
    device.queue.writeBuffer(spriteBuffer, 0, spriteData, 0, count * SPRITE_FLOATS);

    if (!context) return;
    const encoder = device.createCommandEncoder();
    encodePass(encoder, context.getCurrentTexture().createView());
    device.queue.submit([encoder.finish()]);
  }

  function encodePass(encoder, view) {
    const pass = encoder.beginRenderPass({ colorAttachments: [{
      view, loadOp: 'clear', storeOp: 'store', clearValue: { r: 0.03, g: 0.04, b: 0.045, a: 1 } }] });
    pass.setBindGroup(0, bindGroup);
    pass.setPipeline(spritePipeline); pass.setVertexBuffer(0, spriteBuffer); pass.draw(6, count);
    pass.setPipeline(particlePipeline); pass.setVertexBuffer(0, seedBuffer); pass.draw(6, PARTICLES_EACH * 2);
    pass.end();
  }

  // Re-render the last frame into an offscreen texture and read the pixels back (RGBA).
  // Used for automated visual checks, where the canvas itself cannot be captured.
  async function snapshot() {
    const width = canvas.width, height = canvas.height, bytesPerRow = Math.ceil(width * 4 / 256) * 256;
    const texture = device.createTexture({ size: [width, height], format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    const buffer = device.createBuffer({ size: bytesPerRow * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const encoder = device.createCommandEncoder();
    encodePass(encoder, texture.createView());
    encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow }, [width, height]);
    device.queue.submit([encoder.finish()]);
    await buffer.mapAsync(GPUMapMode.READ);
    const padded = new Uint8Array(buffer.getMappedRange()), data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) data.set(padded.subarray(y * bytesPerRow, y * bytesPerRow + width * 4), y * width * 4);
    if (format === 'bgra8unorm') for (let i = 0; i < data.length; i += 4) [data[i], data[i + 2]] = [data[i + 2], data[i]];
    buffer.unmap(); buffer.destroy(); texture.destroy();
    return { width, height, data };
  }
  return { draw, snapshot, resetTrails() { trail[0].length = trail[1].length = 0; } };
}

// WebGPU renderer for Sample Run 174.
// Two pipelines, one uniform buffer, no textures:
//   1. sprites   - one instanced quad per tile/object; the fragment shader draws each
//                  shape procedurally from signed-distance functions.
//   2. particles - a static buffer of random seeds; the vertex shader places every
//                  particle from its seed, the clock and a short history of emitter
//                  positions, so the CPU never updates individual particles.
import { T, platformRect, allCollected, sealInHatch, PLATFORM_HALF_WIDTH, PLATFORM_HALF_HEIGHT } from './game.js';

const MAX_SPRITES = 640, SPRITE_FLOATS = 12, TRAIL = 16, PARTICLES_EACH = 56;
const K = { SOLID: 0, GRATE: 1, FIELD: 2, CRYSTAL: 3, HATCH: 4, PLATE: 5, SHUTTER: 6, SEAL: 7, DRONE: 8, PAPER: 9, PLATFORM: 10, FLAT: 11 };

const SHARED = /* wgsl */`
struct Uniforms {
  view: vec4f,                 // world -> clip: xy scale, zw offset
  misc: vec4f,                 // x: time in seconds
  trail: array<vec4f, 32>,     // 16 past positions per emitter (xy), z: 1 on / 0 off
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
  @location(2) @interpolate(flat) rect: vec4f,
  @location(3) @interpolate(flat) color: vec4f,
  @location(4) @interpolate(flat) misc: vec4f,   // x: kind, y: seed, z: state
};
@vertex fn vs(@builtin(vertex_index) vi: u32, @location(0) rect: vec4f,
              @location(1) color: vec4f, @location(2) misc: vec4f) -> VOut {
  var out: VOut;
  let c = corner(vi);
  out.world = rect.xy + c * rect.zw;
  out.pos = vec4f(out.world * u.view.xy + u.view.zw, 0, 1);
  out.uv = c; out.rect = rect; out.color = color; out.misc = misc;
  return out;
}
// Distance helpers. All shapes are measured in tiles so circles stay round.
fn ellipse(p: vec2f, c: vec2f, r: vec2f) -> f32 { return (length((p - c) / r) - 1.0) * min(r.x, r.y); }
fn box(p: vec2f, c: vec2f, half: vec2f, round: f32) -> f32 {
  let q = abs(p - c) - half + vec2f(round);
  return length(max(q, vec2f(0))) + min(max(q.x, q.y), 0.0) - round;
}
fn blend(a: f32, b: f32, k: f32) -> f32 {       // smooth union: shapes melt into each other
  let h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}
fn fill(d: f32) -> f32 { return smoothstep(0.015, -0.015, d); }

@fragment fn fs(in: VOut) -> @location(0) vec4f {
  let kind = i32(round(in.misc.x));
  let uv = in.uv;
  let p = uv * in.rect.zw;                       // position inside the sprite, in tiles
  let t = u.misc.x;
  let state = in.misc.z;
  var col = in.color.rgb;
  var a = in.color.a;
  let cell = floor(in.world);

  if (kind == 0) {                               // wall / floor block
    col *= 0.90 + 0.12 * hash(cell);
    let edge = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
    col *= 0.88 + 0.12 * smoothstep(0.0, 0.06, edge);
    if (state > 0.5 && uv.y < 0.16) { col = vec3f(0.55, 0.64, 0.53) * (0.94 + 0.1 * hash(cell)); }
  } else if (kind == 1) {                        // grate: a lattice the drone slips through
    let g = abs(fract(uv * 4.0) - 0.5);
    let bars = smoothstep(0.36, 0.42, max(g.x, g.y));
    a = mix(0.10, 0.95, bars);
  } else if (kind == 2) {                        // static field: drifting diagonal bands
    let band = 0.5 + 0.5 * sin((in.world.x + in.world.y) * 9.0 - t * 4.0);
    let spark = step(0.94, hash(floor(in.world * 8.0) + floor(t * 12.0)));
    a = 0.16 + 0.22 * band + 0.5 * spark;
    col = mix(col, vec3f(1.0, 0.95, 0.8), spark);
  } else if (kind == 3) {                        // crystal sample: a tall octahedron
    var q = p - vec2f(0.5, 0.5);
    q.y += 0.06 * sin(t * 2.4 + in.misc.y * 6.28);
    let d = abs(q.x) * 1.618 + abs(q.y) - 0.36;
    let breathe = 0.85 + 0.25 * sin(t * 1.7 + in.misc.y * 4.0);
    let facet = select(0.78, 1.08, q.x < 0.0) * select(0.9, 1.12, q.y < 0.0);
    let body = fill(d);
    let glow = 0.45 * exp(-max(d, 0.0) * 13.0) * breathe;
    col = mix(in.color.rgb, in.color.rgb * facet * breathe + vec3f(0.25) * fill(abs(q.x) * 1.618 + abs(q.y + 0.12) - 0.1), body);
    a = max(body * 0.92, glow);
  } else if (kind == 4) {                        // hatch: a ring that lights up when open
    let q = p - vec2f(0.75, 0.80);
    let r = length(q);
    let ring = fill(abs(r - 0.52) - 0.07);
    let inside = fill(r - 0.46);
    let lit = step(0.5, state);
    let spin = 0.5 + 0.5 * sin(atan2(q.y, q.x) * 6.0 + t * 3.0);
    let ringColor = mix(vec3f(0.46, 0.45, 0.40), in.color.rgb * (0.8 + 0.3 * spin), lit);
    let coreColor = mix(vec3f(0.20, 0.26, 0.26), in.color.rgb * (0.45 + 0.25 * step(1.5, state)), lit);
    col = mix(coreColor, ringColor, ring);
    a = max(ring, inside * mix(0.85, 0.75, lit));
  } else if (kind == 5) {                        // floor plate
    a = step(0.80 + 0.12 * state, uv.y) * step(abs(uv.x - 0.5), 0.4);
    col *= 1.0 - 0.3 * state;
  } else if (kind == 6) {                        // shutter slats
    a = 0.25 + 0.75 * step(0.35, fract(uv.y * 4.0));
    a *= mix(1.0, 0.12, state);
  } else if (kind == 7) {                        // UNIT 174, the seal pup (side view)
    var q = p;
    if (state < 0.0) { q.x = in.rect.z - q.x; }  // face left
    var d = ellipse(q, vec2f(0.70, 0.70), vec2f(0.50, 0.26));           // body
    d = blend(d, ellipse(q, vec2f(1.12, 0.55), vec2f(0.27, 0.26)), 0.12); // head
    d = blend(d, ellipse(q, vec2f(0.22, 0.80), vec2f(0.22, 0.10)), 0.10); // tail
    d = blend(d, ellipse(q, vec2f(0.07, 0.70), vec2f(0.07, 0.13)), 0.06); // tail flipper
    let flipper = ellipse(q, vec2f(0.86, 0.93), vec2f(0.17, 0.055));
    a = max(fill(d), fill(flipper));
    col = mix(vec3f(0.985, 0.978, 0.94), vec3f(0.86, 0.85, 0.80), smoothstep(0.45, 1.0, q.y));
    col = mix(col, vec3f(0.80, 0.79, 0.74), fill(flipper) * (1.0 - fill(d + 0.03)));
    col = mix(col, vec3f(0.42, 0.44, 0.42), smoothstep(-0.035, 0.0, min(d, flipper)));   // outline
    col = mix(col, vec3f(0.72, 0.72, 0.69), fill(ellipse(q, vec2f(1.33, 0.61), vec2f(0.075, 0.055))));
    col = mix(col, vec3f(0.16, 0.17, 0.17), fill(length(q - vec2f(1.385, 0.575)) - 0.028));
    col = mix(col, vec3f(0.07, 0.08, 0.09), fill(length(q - vec2f(1.20, 0.49)) - 0.048));
    col = mix(col, vec3f(1.0), fill(length(q - vec2f(1.215, 0.475)) - 0.015));
  } else if (kind == 8) {                        // drone, flying
    var q = p;
    if (state < 0.0) { q.x = in.rect.z - q.x; }
    let hull = box(q, vec2f(0.6, 0.42), vec2f(0.34, 0.15), 0.13);
    let blur = 0.55 + 0.45 * sin(t * 55.0);
    let rotors = min(ellipse(q, vec2f(0.27, 0.20), vec2f(0.22 * blur + 0.04, 0.025)),
                     ellipse(q, vec2f(0.93, 0.20), vec2f(0.22 * blur + 0.04, 0.025)));
    let masts = min(box(q, vec2f(0.27, 0.27), vec2f(0.018, 0.07), 0.0), box(q, vec2f(0.93, 0.27), vec2f(0.018, 0.07), 0.0));
    let eye = length(q - vec2f(0.74, 0.42)) - 0.075;
    a = max(max(fill(hull), fill(masts)), fill(rotors) * 0.55);
    col = mix(vec3f(0.20, 0.29, 0.29), vec3f(0.30, 0.42, 0.41), smoothstep(0.55, 0.28, q.y));
    col = mix(col, in.color.rgb * (0.9 + 0.2 * sin(t * 4.0)), fill(eye));
    col = mix(col, vec3f(1.0), fill(length(q - vec2f(0.76, 0.40)) - 0.022));
  } else if (kind == 10) {                       // drone, unfolded into a platform
    let d = box(p, in.rect.zw * 0.5, in.rect.zw * 0.5 - vec2f(0.0, 0.02), 0.08);
    a = fill(d);
    col = mix(vec3f(0.20, 0.29, 0.29), vec3f(0.30, 0.42, 0.41), smoothstep(0.7, 0.2, uv.y));
    let lamp = step(abs(uv.y - 0.72), 0.14) * step(uv.x, state) * step(0.04, uv.x) * step(fract(uv.x * 12.0), 0.8);
    col = mix(col, in.color.rgb, lamp);          // battery gauge along the underside
  } else if (kind == 9) {                        // background: a field-notebook page
    let minor = abs(fract(in.world * 2.0) - 0.5);
    let major = abs(fract(in.world * 0.25) - 0.5) * 8.0;
    let line = max(smoothstep(0.46, 0.5, max(minor.x, minor.y)) * 0.35,
                   smoothstep(3.94, 4.0, max(major.x, major.y)) * 0.9);
    col = mix(vec3f(0.914, 0.890, 0.815), vec3f(0.80, 0.78, 0.69), line);
    col *= 0.97 + 0.05 * hash(floor(in.world * 24.0));
    a = 1.0;
  }
  return vec4f(col * a, a);                      // premultiplied alpha (kind 11: flat colour)
}`;

const PARTICLES = SHARED + /* wgsl */`
struct POut { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) color: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @location(0) seed: vec4f) -> POut {
  var out: POut;
  let c = corner(vi);
  let who = u32(seed.w);                                           // 0: drone wash, 1: hatch beacon
  let age = fract(u.misc.x * (0.7 + seed.z * 0.5) + seed.x);       // 0 = newborn, 1 = gone
  let past = u.trail[min(u32(age * 16.0), 15u) + who * 16u];       // where the emitter was
  let wash = who == 0u;
  let drift = select(-1.6, 0.9, wash) * age * (0.4 + seed.z * 0.6); // wash sinks, beacon rises
  let spread = select(1.0, 0.55, wash);
  let centre = past.xy + vec2f((seed.y - 0.5) * spread + 0.06 * sin(age * 12.0 + seed.x * 40.0), drift);
  let size = mix(0.16, 0.03, age) * past.z;
  out.pos = vec4f((centre + (c - 0.5) * size) * u.view.xy + u.view.zw, 0, 1);
  out.uv = c;
  out.color = vec4f(select(vec3f(0.16, 0.78, 0.62), vec3f(0.22, 0.40, 0.38), wash), (1.0 - age) * 0.7);
  return out;
}
@fragment fn fs(in: POut) -> @location(0) vec4f {
  let a = smoothstep(0.5, 0.1, length(in.uv - 0.5)) * in.color.a;
  return vec4f(in.color.rgb * a, a);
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
  const over = { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } };
  const makePipeline = (code, attributes, arrayStride) => {
    const module = device.createShaderModule({ code });
    return device.createRenderPipeline({
      layout: pipelineLayout,
      vertex: { module, entryPoint: 'vs', buffers: [{ arrayStride, stepMode: 'instance', attributes }] },
      fragment: { module, entryPoint: 'fs', targets: [{ format, blend: over }] },
      primitive: { topology: 'triangle-list' }
    });
  };
  const spritePipeline = makePipeline(SPRITES, [
    { shaderLocation: 0, offset: 0, format: 'float32x4' },
    { shaderLocation: 1, offset: 16, format: 'float32x4' },
    { shaderLocation: 2, offset: 32, format: 'float32x4' }], 48);
  const particlePipeline = makePipeline(PARTICLES, [{ shaderLocation: 0, offset: 0, format: 'float32x4' }], 16);

  let count = 0;
  const sprite = (x, y, w, h, color, kind, seed = 0, state = 0) => {
    if (count >= MAX_SPRITES) return;
    spriteData.set([x, y, w, h, color[0], color[1], color[2], color[3] ?? 1, kind, seed, state, 0], count++ * SPRITE_FLOATS);
  };
  // Colours follow the room on the home page: dark green, sage, clay orange, teal crystals.
  const COLOR = { wall: [0.20, 0.29, 0.29], grate: [0.46, 0.41, 0.33], field: [0.84, 0.50, 0.32], teal: [0.29, 0.90, 0.73],
    plate: [0.84, 0.50, 0.32], shutter: [0.90, 0.75, 0.45], pit: [0.13, 0.18, 0.18, 0.5] };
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

    // Emitters: the flying drone, and the hatch once it is open.
    const open = allCollected(g), d = g.drone, s = g.seal;
    trailClock += Math.min(0.1, Math.max(0, time - lastTime)); lastTime = time;
    const record = trailClock >= 1 / 40;
    if (record) trailClock = 0;
    const emitters = [[d.x + d.w / 2, d.y + d.h, d.locked ? 0 : 1, 0], [g.hatch.x + 0.5, g.hatch.y + 0.6, open ? 1 : 0, 0]];
    emitters.forEach((now, who) => {
      if (record || !trail[who].length) trail[who].unshift(now);
      trail[who].length = Math.min(trail[who].length, TRAIL);
      for (let i = 0; i < TRAIL; i++) uniformData.set(i === 0 ? now : trail[who][i] || now, 8 + (who * TRAIL + i) * 4);
    });
    device.queue.writeBuffer(uniformBuffer, 0, uniformData);

    count = 0;
    sprite(0, 0, g.w, g.h, [0, 0, 0], K.PAPER);
    sprite(g.hatch.x - 0.25, g.hatch.y - 0.5, 1.5, 1.5, COLOR.teal, K.HATCH, 0, open ? (sealInHatch(g) ? 2 : 1) : 0);
    for (let ty = 0; ty < g.h; ty++) for (let tx = 0; tx < g.w; tx++) {
      const i = ty * g.w + tx, t = g.tiles[i];
      if (t === T.SOLID) sprite(tx, ty, 1, 1, COLOR.wall, K.SOLID, 0, ty > 0 && g.tiles[i - g.w] !== T.SOLID ? 1 : 0);
      else if (t === T.GRATE) sprite(tx, ty, 1, 1, COLOR.grate, K.GRATE);
      else if (t === T.FIELD) sprite(tx, ty, 1, 1, COLOR.field, K.FIELD);
      else if (t === T.SHUTTER) sprite(tx, ty, 1, 1, COLOR.shutter, K.SHUTTER, 0, g.shutterOpen ? 1 : 0);
      else if (ty >= g.h - 3) sprite(tx, ty, 1, 1, COLOR.pit, K.FLAT);          // shade the pits
    }
    for (const plate of g.plates) sprite(plate.x, plate.y, 1, 1, COLOR.plate, K.PLATE, 0, plate.down ? 1 : 0);
    for (const c of g.crystals) if (!c.taken) sprite(c.x, c.y, 1, 1, COLOR.teal, K.CRYSTAL, c.x * 0.37);
    sprite(s.x + s.w / 2 - 0.75, s.y + s.h - 1.0, 1.5, 1.0, [1, 1, 1], K.SEAL, 0, s.facing);
    const p = platformRect(g);
    if (p) sprite(p.x0, p.y0, PLATFORM_HALF_WIDTH * 2, PLATFORM_HALF_HEIGHT * 2, COLOR.teal, K.PLATFORM, 0, d.energy);
    else sprite(d.x + d.w / 2 - 0.6, d.y + d.h - 0.62, 1.2, 0.7, COLOR.teal, K.DRONE, 0, d.facing);
    if (!p && d.energy < 0.999) {                // battery refilling: a small gauge under the drone
      sprite(d.x, d.y + d.h + 0.08, d.w, 0.07, [0.20, 0.29, 0.29, 0.5], K.FLAT);
      sprite(d.x, d.y + d.h + 0.08, d.w * d.energy, 0.07, COLOR.teal, K.FLAT);
    }
    device.queue.writeBuffer(spriteBuffer, 0, spriteData, 0, count * SPRITE_FLOATS);

    if (!context) return;
    const encoder = device.createCommandEncoder();
    encodePass(encoder, context.getCurrentTexture().createView());
    device.queue.submit([encoder.finish()]);
  }

  function encodePass(encoder, view) {
    const pass = encoder.beginRenderPass({ colorAttachments: [{
      view, loadOp: 'clear', storeOp: 'store', clearValue: { r: 0.20, g: 0.29, b: 0.29, a: 1 } }] });
    pass.setBindGroup(0, bindGroup);
    pass.setPipeline(spritePipeline); pass.setVertexBuffer(0, spriteBuffer); pass.draw(6, count);
    pass.setPipeline(particlePipeline); pass.setVertexBuffer(0, seedBuffer); pass.draw(6, PARTICLES_EACH * 2);
    pass.end();
  }

  // Re-render the last frame into an offscreen texture and read the pixels back (RGBA).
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

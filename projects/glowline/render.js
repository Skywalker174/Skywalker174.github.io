// WebGPU renderer for Glowline. Three small pipelines:
//   1. trail   - draws only this frame's new trail segments into a texture that is never
//                cleared during a round, so the cost per frame does not grow with trail length.
//   2. screen  - one full-arena quad: background grid, the trail texture, and a glow made
//                by sampling that texture in two rings around each pixel.
//   3. heads   - one instanced quad per rider (plus a direction marker and a hop ring).
import { ARENA, HOP_TIME } from './game.js';

const TRAIL_SIZE = [1280, 720], MAX_RIDERS = 8;

const COMMON = /* wgsl */`
const ARENA = vec2f(${ARENA.w}, ${ARENA.h});
fn corner(vi: u32) -> vec2f {
  var corners = array<vec2f, 6>(vec2f(0, 0), vec2f(1, 0), vec2f(0, 1), vec2f(0, 1), vec2f(1, 0), vec2f(1, 1));
  return corners[vi];
}
fn toClip(p: vec2f) -> vec2f { return vec2f(p.x / ARENA.x * 2.0 - 1.0, 1.0 - p.y / ARENA.y * 2.0); }
`;

const TRAIL = COMMON + /* wgsl */`
struct Out { @builtin(position) pos: vec4f, @location(0) p: vec2f,
  @location(1) @interpolate(flat) seg: vec4f, @location(2) @interpolate(flat) color: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @location(0) seg: vec4f, @location(1) color: vec4f) -> Out {
  var out: Out;
  let pad = vec2f(color.a + 0.4);                       // color.a carries the half-width
  out.p = mix(min(seg.xy, seg.zw) - pad, max(seg.xy, seg.zw) + pad, corner(vi));
  out.pos = vec4f(toClip(out.p), 0, 1);
  out.seg = seg; out.color = color;
  return out;
}
@fragment fn fs(in: Out) -> @location(0) vec4f {
  let ab = in.seg.zw - in.seg.xy;                       // distance to a capsule (rounded segment)
  let h = clamp(dot(in.p - in.seg.xy, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
  let d = length(in.p - in.seg.xy - ab * h) - in.color.a;
  let a = smoothstep(0.14, -0.14, d);
  return vec4f(in.color.rgb * a, a);
}`;

const SCREEN = COMMON + /* wgsl */`
struct Uniforms { view: vec4f, misc: vec4f };           // view.xy: letterbox scale, misc.x: time, misc.y: flash
@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var trail: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;
struct Out { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) vi: u32) -> Out {
  var out: Out;
  out.uv = corner(vi);
  out.pos = vec4f(toClip(out.uv * ARENA) * u.view.xy, 0, 1);
  return out;
}
@fragment fn fs(in: Out) -> @location(0) vec4f {
  let p = in.uv * ARENA;
  let core = textureSample(trail, samp, in.uv);
  var glow = vec3f(0);
  for (var i = 0; i < 12; i++) {
    let angle = f32(i) * 0.5236;
    let dir = vec2f(cos(angle), sin(angle)) / ARENA;
    glow += textureSample(trail, samp, in.uv + dir * 1.3).rgb + 0.6 * textureSample(trail, samp, in.uv + dir * 3.0).rgb;
  }
  glow /= 12.0;
  // Background: dark floor, faint grid, bright border.
  let grid = abs(fract(p / 10.0) - 0.5) * 10.0;
  let line = smoothstep(4.88, 5.0, max(grid.x, grid.y));
  let border = min(min(p.x, ARENA.x - p.x), min(p.y, ARENA.y - p.y));
  var col = vec3f(0.035, 0.040, 0.075) + vec3f(0.05, 0.06, 0.12) * line;
  col *= 1.0 - 0.35 * length(in.uv - 0.5);
  col += vec3f(0.55, 0.60, 0.95) * smoothstep(0.9, 0.2, border);
  col += core.rgb + vec3f(0.5) * core.a * core.a * core.a + glow * 0.85;
  col += vec3f(u.misc.y * 0.18);
  return vec4f(col, 1);
}`;

const HEADS = COMMON + /* wgsl */`
struct Uniforms { view: vec4f, misc: vec4f };
@group(0) @binding(0) var<uniform> u: Uniforms;
struct Out { @builtin(position) pos: vec4f, @location(0) uv: vec2f,
  @location(1) @interpolate(flat) color: vec4f, @location(2) @interpolate(flat) ring: f32 };
@vertex fn vs(@builtin(vertex_index) vi: u32, @location(0) disc: vec4f, @location(1) color: vec4f) -> Out {
  var out: Out;                                         // disc: x, y, radius, ring (0 = dot, 1 = hop ring)
  out.uv = corner(vi) * 2.0 - 1.0;
  out.pos = vec4f(toClip(disc.xy + out.uv * disc.z) * u.view.xy, 0, 1);
  out.color = color; out.ring = disc.w;
  return out;
}
@fragment fn fs(in: Out) -> @location(0) vec4f {
  let r = length(in.uv);
  let dot = smoothstep(1.0, 0.0, r) * smoothstep(1.0, 0.25, r) + smoothstep(0.38, 0.2, r);
  let ring = smoothstep(0.16, 0.0, abs(r - 0.78));
  let a = mix(dot, ring, in.ring) * in.color.a;
  return vec4f(in.color.rgb * a, 0);                    // additive
}`;

export const COLORS = [[1.0, 0.70, 0.18], [0.20, 0.82, 1.0], [1.0, 0.32, 0.68], [0.55, 1.0, 0.40]];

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

  const trailTexture = device.createTexture({ size: TRAIL_SIZE, format: 'rgba8unorm',
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
  const trailView = trailTexture.createView();
  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const uniformData = new Float32Array(8);
  const uniformBuffer = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const segmentData = new Float32Array(MAX_RIDERS * 8), headData = new Float32Array(MAX_RIDERS * 3 * 8);
  const vertexBuffer = data => device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
  const segmentBuffer = vertexBuffer(segmentData), headBuffer = vertexBuffer(headData);

  const over = { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } };
  const add = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } };
  const twoVec4 = [{ arrayStride: 32, stepMode: 'instance', attributes: [
    { shaderLocation: 0, offset: 0, format: 'float32x4' }, { shaderLocation: 1, offset: 16, format: 'float32x4' }] }];
  const pipeline = (code, buffers, targetFormat, blend) => {
    const module = device.createShaderModule({ code });
    return device.createRenderPipeline({ layout: 'auto',
      vertex: { module, entryPoint: 'vs', buffers },
      fragment: { module, entryPoint: 'fs', targets: [{ format: targetFormat, blend }] } });
  };
  const trailPipeline = pipeline(TRAIL, twoVec4, 'rgba8unorm', over);
  const screenPipeline = pipeline(SCREEN, [], format, undefined);
  const headPipeline = pipeline(HEADS, twoVec4, format, add);
  const screenBind = device.createBindGroup({ layout: screenPipeline.getBindGroupLayout(0), entries: [
    { binding: 0, resource: { buffer: uniformBuffer } }, { binding: 1, resource: trailView }, { binding: 2, resource: sampler }] });
  const headBind = device.createBindGroup({ layout: headPipeline.getBindGroupLayout(0), entries: [
    { binding: 0, resource: { buffer: uniformBuffer } }] });

  let shownRound = null, previous = [], headCount = 0;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }

  function draw(m, time, matchId = 0) {
    resize();
    const scale = Math.min(canvas.width / ARENA.w, canvas.height / ARENA.h);
    const flash = m.phase === 'over' ? Math.max(0, m.timer - 1.3) / 0.3 : 0;
    uniformData.set([scale * ARENA.w / canvas.width, scale * ARENA.h / canvas.height, 0, 0, time, flash, 0, 0]);
    device.queue.writeBuffer(uniformBuffer, 0, uniformData);

    // New round: wipe the trail texture. Otherwise add only the pieces drawn since last frame.
    const roundKey = `${matchId}:${m.round}`, fresh = roundKey !== shownRound;
    if (fresh) { shownRound = roundKey; previous = []; }
    let segments = 0;
    m.riders.forEach((r, i) => {
      const before = previous[i], color = COLORS[i % COLORS.length];
      if (before && before.laying && r.laying && r.alive && (before.x !== r.x || before.y !== r.y))
        segmentData.set([before.x, before.y, r.x, r.y, color[0], color[1], color[2], 0.5], segments++ * 8);
      previous[i] = { x: r.x, y: r.y, laying: r.laying && r.alive };
    });
    device.queue.writeBuffer(segmentBuffer, 0, segmentData, 0, segments * 8);

    headCount = 0;
    const head = (x, y, radius, ring, color, alpha) => headData.set([x, y, radius, ring, color[0], color[1], color[2], alpha], headCount++ * 8);
    m.riders.forEach((r, i) => {
      if (!r.alive) return;
      const color = COLORS[i % COLORS.length], lift = r.hop > 0 ? Math.sin(Math.PI * (1 - r.hop / HOP_TIME)) : 0;
      const pulse = m.phase === 'countdown' ? 0.75 + 0.25 * Math.sin(time * 12) : 1;
      head(r.x, r.y, 2.4 + lift * 1.6, 0, color, pulse);
      head(r.x + Math.cos(r.a) * 2.2, r.y + Math.sin(r.a) * 2.2, 1.1, 0, color, 0.8 * pulse);   // shows the heading
      if (lift > 0) head(r.x, r.y, 3.2 + lift * 2.2, 1, color, 0.9);
      else if (r.cooldown === 0 && m.phase === 'run') head(r.x, r.y, 3.4, 1, color, 0.22);         // hop is ready
    });
    device.queue.writeBuffer(headBuffer, 0, headData, 0, headCount * 8);

    const encoder = device.createCommandEncoder();
    const trailPass = encoder.beginRenderPass({ colorAttachments: [{ view: trailView,
      loadOp: fresh ? 'clear' : 'load', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 0 } }] });
    if (segments) { trailPass.setPipeline(trailPipeline); trailPass.setVertexBuffer(0, segmentBuffer); trailPass.draw(6, segments); }
    trailPass.end();
    if (context) screenPass(encoder, context.getCurrentTexture().createView());
    device.queue.submit([encoder.finish()]);
  }

  function screenPass(encoder, view) {
    const pass = encoder.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store',
      clearValue: { r: 0.012, g: 0.014, b: 0.03, a: 1 } }] });
    pass.setPipeline(screenPipeline); pass.setBindGroup(0, screenBind); pass.draw(6);
    if (headCount) { pass.setPipeline(headPipeline); pass.setBindGroup(0, headBind); pass.setVertexBuffer(0, headBuffer); pass.draw(6, headCount); }
    pass.end();
  }

  // Render the last frame into an offscreen texture and read the pixels back (RGBA).
  async function snapshot() {
    const width = canvas.width, height = canvas.height, bytesPerRow = Math.ceil(width * 4 / 256) * 256;
    const texture = device.createTexture({ size: [width, height], format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    const buffer = device.createBuffer({ size: bytesPerRow * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const encoder = device.createCommandEncoder();
    screenPass(encoder, texture.createView());
    encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow }, [width, height]);
    device.queue.submit([encoder.finish()]);
    await buffer.mapAsync(GPUMapMode.READ);
    const padded = new Uint8Array(buffer.getMappedRange()), data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) data.set(padded.subarray(y * bytesPerRow, y * bytesPerRow + width * 4), y * width * 4);
    if (format === 'bgra8unorm') for (let i = 0; i < data.length; i += 4) [data[i], data[i + 2]] = [data[i + 2], data[i]];
    buffer.unmap(); buffer.destroy(); texture.destroy();
    return { width, height, data };
  }
  return { draw, snapshot };
}

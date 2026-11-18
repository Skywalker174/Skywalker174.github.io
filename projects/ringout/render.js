// WebGPU renderer for Ringout. Four small pipelines:
//   1. fade    - dims a persistent "smear" texture a little every frame
//   2. smear   - adds this frame's movement of each puck to that texture (motion trails)
//   3. screen  - one full-arena quad: the void, the shrinking platform, the smear and its glow
//   4. discs   - one instanced quad per puck, shockwave ring or light
import { ARENA, PUCK_RADIUS, RING_END, DASH_ARMED } from './game.js';

const SMEAR_SIZE = [1280, 720], MAX_DISCS = 96;

const COMMON = /* wgsl */`
const ARENA = vec2f(${ARENA.w}, ${ARENA.h});
const CENTRE = vec2f(${ARENA.cx}, ${ARENA.cy});
struct Uniforms { view: vec4f, misc: vec4f, more: vec4f };
// view.xy: letterbox scale, view.zw: screen-shake offset
// misc: time, flash, platform radius, 1 while shrinking      more.x: smear fade this frame
@group(0) @binding(0) var<uniform> u: Uniforms;
fn corner(vi: u32) -> vec2f {
  var corners = array<vec2f, 6>(vec2f(0, 0), vec2f(1, 0), vec2f(0, 1), vec2f(0, 1), vec2f(1, 0), vec2f(1, 1));
  return corners[vi];
}
fn toClip(p: vec2f) -> vec2f { return vec2f(p.x / ARENA.x * 2.0 - 1.0, 1.0 - p.y / ARENA.y * 2.0); }
fn hash(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }
`;

const FADE = COMMON + /* wgsl */`
@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f { return vec4f(corner(vi) * 2.0 - 1.0, 0, 1); }
@fragment fn fs() -> @location(0) vec4f { return vec4f(0, 0, 0, u.more.x); }   // "over" blend: dst *= 1 - fade
`;

const SMEAR = COMMON + /* wgsl */`
struct Out { @builtin(position) pos: vec4f, @location(0) p: vec2f,
  @location(1) @interpolate(flat) seg: vec4f, @location(2) @interpolate(flat) color: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @location(0) seg: vec4f, @location(1) color: vec4f) -> Out {
  var out: Out;
  let pad = vec2f(color.a + 0.5 + u.misc.x * 0.0);       // color.a carries the half-width
  out.p = mix(min(seg.xy, seg.zw) - pad, max(seg.xy, seg.zw) + pad, corner(vi));
  out.pos = vec4f(toClip(out.p), 0, 1);
  out.seg = seg; out.color = color;
  return out;
}
@fragment fn fs(in: Out) -> @location(0) vec4f {
  let ab = in.seg.zw - in.seg.xy;                        // distance to a capsule (rounded segment)
  let h = clamp(dot(in.p - in.seg.xy, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
  let d = length(in.p - in.seg.xy - ab * h) - in.color.a;
  let a = smoothstep(0.3, -0.3, d) * 0.5;
  return vec4f(in.color.rgb * a, a);
}`;

const SCREEN = COMMON + /* wgsl */`
@group(0) @binding(1) var smear: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;
struct Out { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) vi: u32) -> Out {
  var out: Out;
  out.uv = corner(vi);
  out.pos = vec4f(toClip(out.uv * ARENA) * u.view.xy + u.view.zw, 0, 1);
  return out;
}
@fragment fn fs(in: Out) -> @location(0) vec4f {
  let p = in.uv * ARENA;
  let t = u.misc.x;
  let ring = u.misc.z;
  let d = length(p - CENTRE);
  let trail = textureSample(smear, samp, in.uv);
  var glow = vec3f(0);
  for (var i = 0; i < 8; i++) {
    let angle = f32(i) * 0.7854;
    glow += textureSample(smear, samp, in.uv + vec2f(cos(angle), sin(angle)) / ARENA * 2.2).rgb;
  }
  glow /= 8.0;
  // The void: a few slow stars.
  let star = step(0.9965, hash(floor(p * 1.6))) * (0.4 + 0.6 * sin(t * 2.0 + hash(floor(p * 1.6) + 7.0) * 6.28));
  var col = vec3f(0.018, 0.016, 0.040) + vec3f(0.5, 0.55, 0.8) * star * 0.5;
  // The platform: ripple lines, a mark at its final size, and a hot rim.
  let inside = smoothstep(ring + 0.25, ring - 0.25, d);
  let ripple = smoothstep(0.42, 0.5, abs(fract(d / 6.0) - 0.5));
  var floor = mix(vec3f(0.085, 0.085, 0.17), vec3f(0.12, 0.11, 0.24), 1.0 - d / 45.0) + vec3f(0.035, 0.04, 0.08) * ripple;
  floor += vec3f(0.10, 0.12, 0.25) * smoothstep(0.35, 0.0, abs(d - ${RING_END.toFixed(1)}));
  let warn = u.misc.w * (0.5 + 0.5 * sin(t * 9.0));
  let rimColor = mix(vec3f(0.35, 0.80, 1.0), vec3f(1.0, 0.30, 0.45), warn);
  floor += rimColor * smoothstep(3.5, 0.0, ring - d) * (0.35 + 0.3 * warn);
  col = mix(col, floor, inside);
  col += rimColor * smoothstep(0.7, 0.0, abs(d - ring)) * 1.1;
  col += rimColor * 0.25 * exp(-max(d - ring, 0.0) * 0.35) * (1.0 - inside);
  col += trail.rgb * 0.9 + glow * 0.6;
  col += vec3f(u.misc.y * 0.22);
  return vec4f(col, 1);
}`;

const DISCS = COMMON + /* wgsl */`
struct Out { @builtin(position) pos: vec4f, @location(0) uv: vec2f,
  @location(1) @interpolate(flat) color: vec4f, @location(2) @interpolate(flat) kind: f32 };
@vertex fn vs(@builtin(vertex_index) vi: u32, @location(0) disc: vec4f, @location(1) color: vec4f) -> Out {
  var out: Out;                                          // disc: x, y, radius, kind
  out.uv = corner(vi) * 2.0 - 1.0;
  out.pos = vec4f(toClip(disc.xy + out.uv * disc.z) * u.view.xy + u.view.zw, 0, 1);
  out.color = color; out.kind = disc.w;
  return out;
}
@fragment fn fs(in: Out) -> @location(0) vec4f {
  let r = length(in.uv);
  var col = in.color.rgb;
  var a = 0.0;
  if (in.kind < 0.5) {                                   // puck: color.a - 1 is its damage (0..3)
    let heat = clamp((in.color.a - 1.0) / 3.0, 0.0, 1.0);
    a = smoothstep(1.0, 0.94, r);
    col = in.color.rgb * (0.55 + 0.45 * smoothstep(1.0, 0.2, r));
    col = mix(col, in.color.rgb * 1.5 + vec3f(0.15), smoothstep(0.10, 0.0, abs(r - 0.84)));   // rim
    col = mix(col, vec3f(0.06, 0.06, 0.12), smoothstep(0.50, 0.44, r) * 0.55);                 // hub
    let throb = 0.6 + 0.4 * sin(u.misc.x * (6.0 + heat * 14.0));
    col = mix(col, vec3f(1.0, 0.93, 0.80), heat * throb * smoothstep(0.50, 0.44, r));          // hub glows with damage
  } else if (in.kind < 1.5) {                            // ring
    a = smoothstep(0.14, 0.0, abs(r - 0.85)) * in.color.a;
  } else {                                               // soft light
    a = smoothstep(1.0, 0.0, r) * smoothstep(1.0, 0.3, r) * in.color.a;
  }
  return vec4f(col * a, a);
}`;

export const COLORS = [[1.0, 0.68, 0.16], [0.18, 0.80, 1.0], [1.0, 0.30, 0.64], [0.55, 1.0, 0.40]];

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

  const smearTexture = device.createTexture({ size: SMEAR_SIZE, format: 'rgba8unorm',
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
  const smearView = smearTexture.createView();
  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const uniformData = new Float32Array(12);
  const uniformBuffer = device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const segmentData = new Float32Array(8 * 8), discData = new Float32Array(MAX_DISCS * 8);
  const vertexBuffer = data => device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
  const segmentBuffer = vertexBuffer(segmentData), discBuffer = vertexBuffer(discData);

  const over = { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } };
  const twoVec4 = [{ arrayStride: 32, stepMode: 'instance', attributes: [
    { shaderLocation: 0, offset: 0, format: 'float32x4' }, { shaderLocation: 1, offset: 16, format: 'float32x4' }] }];
  const make = (code, buffers, targetFormat, blend, textured = false) => {
    const module = device.createShaderModule({ code });
    const pipeline = device.createRenderPipeline({ layout: 'auto',
      vertex: { module, entryPoint: 'vs', buffers },
      fragment: { module, entryPoint: 'fs', targets: [{ format: targetFormat, blend }] } });
    const entries = [{ binding: 0, resource: { buffer: uniformBuffer } }];
    if (textured) entries.push({ binding: 1, resource: smearView }, { binding: 2, resource: sampler });
    return { pipeline, bind: device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries }) };
  };
  const fade = make(FADE, [], 'rgba8unorm', over);
  const smear = make(SMEAR, twoVec4, 'rgba8unorm', over);
  const screen = make(SCREEN, [], format, undefined, true);
  const discs = make(DISCS, twoVec4, format, over);

  let shownRound = null, previous = [], discCount = 0, lastTime = 0, shake = 0;
  const effects = [];                                    // shockwave rings, driven by game events

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }

  function draw(m, time, matchId = 0) {
    resize();
    const dt = Math.min(0.1, Math.max(0, time - lastTime)); lastTime = time;

    // Turn game events into effects, then forget them.
    for (const e of m.events) {
      if (e.type === 'hit') { effects.push({ x: e.x, y: e.y, age: 0, life: 0.32, size: 4 + Math.min(14, e.strength * 0.18), color: [1, 1, 1] }); shake = Math.min(1.6, shake + e.strength * 0.02); }
      else if (e.type === 'out') { effects.push({ x: e.x, y: e.y, age: 0, life: 0.7, size: 26, color: COLORS[e.who % COLORS.length] }); shake = 1.6; }
      else if (e.type === 'dash') effects.push({ x: e.x, y: e.y, age: 0, life: 0.25, size: 6, color: COLORS[e.who % COLORS.length] });
    }
    m.events.length = 0;
    shake *= Math.exp(-dt * 9);

    const scale = Math.min(canvas.width / ARENA.w, canvas.height / ARENA.h);
    const flash = m.phase === 'over' ? Math.max(0, m.timer - 1.3) / 0.3 : 0;
    uniformData.set([scale * ARENA.w / canvas.width, scale * ARENA.h / canvas.height,
      Math.sin(time * 91) * shake * 0.012, Math.cos(time * 73) * shake * 0.012,
      time, flash, m.ring, m.phase === 'run' && m.ring < 39.9 && m.ring > RING_END ? 1 : 0,
      1 - Math.exp(-dt * 5), 0, 0, 0]);
    device.queue.writeBuffer(uniformBuffer, 0, uniformData);

    const roundKey = `${matchId}:${m.round}`, fresh = roundKey !== shownRound;
    if (fresh) { shownRound = roundKey; previous = []; }
    let segments = 0;
    m.players.forEach((p, i) => {
      const before = previous[i], color = COLORS[i % COLORS.length];
      if (before && p.alive && (before.x !== p.x || before.y !== p.y)) {
        const boost = p.armed > 0 ? 1.6 : 0.7;           // dashes leave a brighter streak
        segmentData.set([before.x, before.y, p.x, p.y, color[0] * boost, color[1] * boost, color[2] * boost, PUCK_RADIUS * 0.8], segments++ * 8);
      }
      previous[i] = p.alive ? { x: p.x, y: p.y } : null;
    });
    device.queue.writeBuffer(segmentBuffer, 0, segmentData, 0, segments * 8);

    discCount = 0;
    const disc = (x, y, radius, kind, color, alpha) => { if (discCount < MAX_DISCS) discData.set([x, y, radius, kind, color[0], color[1], color[2], alpha], discCount++ * 8); };
    for (let i = effects.length - 1; i >= 0; i--) {
      const e = effects[i]; e.age += dt;
      if (e.age >= e.life) { effects.splice(i, 1); continue; }
      const k = e.age / e.life;
      disc(e.x, e.y, 2 + e.size * Math.sqrt(k), 1, e.color, (1 - k) * 0.9);
    }
    m.players.forEach((p, i) => {
      if (!p.alive) return;
      const color = COLORS[i % COLORS.length];
      const pulse = m.phase === 'countdown' ? 0.5 + 0.5 * Math.sin(time * 12) : 0;
      disc(p.x, p.y, PUCK_RADIUS * 2.6, 2, color, 0.28 + 0.2 * pulse);                         // glow under the puck
      if (p.armed > 0) disc(p.x, p.y, PUCK_RADIUS * (1.5 + 0.8 * (1 - p.armed / DASH_ARMED)), 1, [1, 1, 1], 0.9);
      else if (p.cooldown === 0 && m.phase === 'run') disc(p.x, p.y, PUCK_RADIUS * 1.45, 1, color, 0.35); // dash ready
      disc(p.x, p.y, PUCK_RADIUS, 0, color, 1 + p.damage);
      disc(p.x + p.fx * PUCK_RADIUS * 0.62, p.y + p.fy * PUCK_RADIUS * 0.62, PUCK_RADIUS * 0.3, 2, [1, 1, 1], 0.95);   // facing
    });
    device.queue.writeBuffer(discBuffer, 0, discData, 0, discCount * 8);

    const encoder = device.createCommandEncoder();
    const smearPass = encoder.beginRenderPass({ colorAttachments: [{ view: smearView,
      loadOp: fresh ? 'clear' : 'load', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 0 } }] });
    smearPass.setPipeline(fade.pipeline); smearPass.setBindGroup(0, fade.bind); smearPass.draw(6);
    if (segments) { smearPass.setPipeline(smear.pipeline); smearPass.setBindGroup(0, smear.bind); smearPass.setVertexBuffer(0, segmentBuffer); smearPass.draw(6, segments); }
    smearPass.end();
    if (context) screenPass(encoder, context.getCurrentTexture().createView());
    device.queue.submit([encoder.finish()]);
  }

  function screenPass(encoder, view) {
    const pass = encoder.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store',
      clearValue: { r: 0.018, g: 0.016, b: 0.04, a: 1 } }] });
    pass.setPipeline(screen.pipeline); pass.setBindGroup(0, screen.bind); pass.draw(6);
    if (discCount) { pass.setPipeline(discs.pipeline); pass.setBindGroup(0, discs.bind); pass.setVertexBuffer(0, discBuffer); pass.draw(6, discCount); }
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

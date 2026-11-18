// shaders.js - all the WGSL lives here as strings

// shared stuff: globals, noise, lights
const COMMON = /* wgsl */`
struct Globals {
  view : vec4f,   // xy = ndc per unit, zw = ndc offset
  res  : vec4f,   // px w, px h, px per unit, time
  info : vec4f,   // light count, flash, fade, dt
  world: vec4f,   // level w, h, 0, 0
  lights: array<vec4f, 32>,  // x, y, radius, strength
  lcols : array<vec4f, 32>,
};
@group(0) @binding(0) var<uniform> G : Globals;

fn hash21(p: vec2f) -> f32 {
  var q = fract(p * vec2f(123.34, 456.21));
  q += dot(q, q + 45.32);
  return fract(q.x * q.y);
}
fn hash11(x: f32) -> f32 { return fract(sin(x * 91.3458) * 47453.5453); }

fn vnoise(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = hash21(i); let b = hash21(i + vec2f(1.0, 0.0));
  let c = hash21(i + vec2f(0.0, 1.0)); let d = hash21(i + vec2f(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
fn fbm(p0: vec2f) -> f32 {
  var p = p0; var s = 0.0; var a = 0.5;
  for (var i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + vec2f(1.7, 9.2); a *= 0.5; }
  return s;
}

fn lightAt(p: vec2f) -> vec3f {
  var c = vec3f(0.11, 0.115, 0.16);
  let n = u32(G.info.x);
  for (var i = 0u; i < n; i++) {
    let L = G.lights[i];
    let d = distance(p, L.xy);
    let f = clamp(1.0 - d / L.z, 0.0, 1.0);
    c += G.lcols[i].rgb * L.w * f * f;
  }
  return c;
}

fn sdBox(p: vec2f, b: vec2f) -> f32 {
  let d = abs(p) - b;
  return length(max(d, vec2f(0.0))) + min(max(d.x, d.y), 0.0);
}
fn sdRBox(p: vec2f, b: vec2f, r: f32) -> f32 { return sdBox(p, b - vec2f(r)) - r; }
fn sdSeg(p: vec2f, a: vec2f, b: vec2f) -> f32 {
  let pa = p - a; let ba = b - a;
  let h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}
fn sdRhombus(p0: vec2f, b: vec2f) -> f32 {
  let p = abs(p0);
  let h = clamp((-2.0 * (p.x * b.x - p.y * b.y) + b.x * b.x - b.y * b.y) / dot(b, b), -1.0, 1.0);
  let d = length(p - 0.5 * b * vec2f(1.0 - h, 1.0 + h));
  return d * sign(p.x * b.y + p.y * b.x - b.x * b.y);
}
fn sdHex(p0: vec2f, r: f32) -> f32 {
  let k = vec3f(-0.866025404, 0.5, 0.577350269);
  var p = abs(p0);
  p -= 2.0 * min(dot(k.xy, p), 0.0) * k.xy;
  p -= vec2f(clamp(p.x, -k.z * r, k.z * r), r);
  return length(p) * sign(p.y);
}
fn toNdc(w: vec2f) -> vec2f { return w * G.view.xy + G.view.zw; }
fn worldFromPx(px: vec2f) -> vec2f {
  let ndc = vec2f(px.x / G.res.x * 2.0 - 1.0, 1.0 - px.y / G.res.y * 2.0);
  return (ndc - G.view.zw) / G.view.xy;
}
`;

// the simulated world: back wall + every cell of the grid, in one full screen pass
export const WORLD = COMMON + /* wgsl */`
@group(1) @binding(0) var<storage, read> mat: array<u32>;
@group(1) @binding(1) var<storage, read> tmp: array<f32>;

const CELLS = 8.0;

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  var p = array(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  return vec4f(p[i], 0.0, 1.0);
}

fn cm(c: vec2i) -> u32 {
  let gw = i32(G.world.z); let gh = i32(G.world.w);
  if (c.x < 0 || c.y < 0 || c.x >= gw || c.y >= gh) { return 1u; }
  return mat[c.y * gw + c.x];
}
fn ct(c: vec2i) -> f32 {
  let gw = i32(G.world.z); let gh = i32(G.world.w);
  let q = clamp(c, vec2i(0), vec2i(gw - 1, gh - 1));
  return tmp[q.y * gw + q.x];
}
fn isRock(m: u32) -> bool { return m == 1u || m == 7u || m == 8u || m == 9u || m == 10u; }

fn stoneCol(w: vec2f) -> vec3f {
  // rough natural rock: big blotches + small grain + cracks
  let n = fbm(w * 0.9);
  let n2 = fbm(w * 4.0 + vec2f(5.2, 1.3));
  var base = mix(vec3f(0.20, 0.17, 0.15), vec3f(0.40, 0.34, 0.29), n);
  base *= 0.85 + 0.3 * n2;
  // cracks from the zero line of a noise field
  let cr = abs(fbm(w * 1.6 + vec2f(17.0, 3.0)) - 0.5);
  base *= mix(0.45, 1.0, smoothstep(0.0, 0.035, cr));
  // faint layers
  base *= 0.92 + 0.08 * sin(w.y * 5.0 + n * 6.0);
  return base;
}

// how deep inside the rock we are, in tiles (0 at the surface, caps at 4)
fn rockDepth(c: vec2i) -> f32 {
  var d = 9.0;
  var dirs = array<vec2i, 4>(vec2i(0, 1), vec2i(0, -1), vec2i(1, 0), vec2i(-1, 0));
  for (var k = 0; k < 4; k++) {
    for (var s = 1; s <= 3; s++) {
      if (!isRock(cm(c + dirs[k] * s))) { d = min(d, f32(s) / CELLS); break; }
    }
    for (var s = 1; s <= 4; s++) {
      if (!isRock(cm(c + dirs[k] * s * 8))) { d = min(d, f32(s)); break; }
    }
  }
  return min(d, 4.0);
}

// distance (in cells, capped) from this rock cell to open space in one direction
fn openDist(c: vec2i, d: vec2i) -> f32 {
  for (var k = 1; k <= 3; k++) {
    if (!isRock(cm(c + d * k))) { return f32(k); }
  }
  return 9.0;
}

@fragment fn fs(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let w = worldFromPx(fp.xy);
  let t = G.res.w;
  if (w.x < 0.0 || w.y < 0.0 || w.x > G.world.x || w.y > G.world.y) {
    return vec4f(0.01, 0.01, 0.016, 1.0);
  }
  let g = w * CELLS;
  let ci = vec2i(floor(g));
  let m = cm(ci);
  let L = lightAt(w);

  // smooth occupancy of each fluid from the 4 nearest cells
  let gb = g - 0.5;
  let b0 = vec2i(floor(gb));
  let f = fract(gb);
  var occ = array<f32, 11>(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  var T = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1);
    let wx = select(1.0 - f.x, f.x, o.x == 1);
    let wy = select(1.0 - f.y, f.y, o.y == 1);
    let wt = wx * wy;
    let mm = cm(b0 + o);
    occ[mm] += wt;
    T += ct(b0 + o) * wt;
  }

  // rock is drawn crisp, everything else smooth
  if (isRock(m)) {
    var c = stoneCol(w);
    let up = openDist(ci, vec2i(0, 1));
    let sub = fract(g);
    if (up < 3.5) {
      let e = (up - 1.0 + (1.0 - sub.y)) / CELLS;     // tiles to the open top
      c = mix(c * 1.45 + vec3f(0.05, 0.04, 0.03), c, smoothstep(0.07, 0.13, e));
      c *= mix(1.35, 1.0, smoothstep(0.0, 0.025, e));
    }
    let depth = rockDepth(ci);
    c *= mix(1.0, 0.18, smoothstep(0.15, 2.2, depth));
    c = c * (L * 1.6 + 0.04);
    // the three special blocks
    if (m == 7u) {
      let gr = step(0.5, fract(w.x * 4.0));
      c = mix(c, vec3f(0.25, 0.7, 1.4) * (0.6 + 0.4 * gr), 0.6);
    } else if (m == 8u) {
      let gr = step(0.5, fract(w.x * 4.0));
      c = mix(c, vec3f(2.6, 0.9, 0.2) * (0.6 + 0.4 * gr), 0.65);
    } else if (m == 10u) {
      let gr = step(0.55, fract(w.x * 5.0)) * step(0.3, fract(w.y * 2.0));
      c = mix(c * 0.5, vec3f(0.02, 0.02, 0.03), gr);
    } else if (m == 9u) {
      let slot = smoothstep(0.1, 0.0, abs(fract(w.x * 3.0) - 0.5) - 0.12);
      c = mix(c, vec3f(3.0, 0.8, 0.15) * (0.7 + 0.3 * sin(t * 4.0 + w.x)), slot * 0.8);
    }
    return vec4f(c, 1.0);
  }

  // back wall: dark cave rock far behind
  let bn = fbm(w * 0.35 + vec2f(3.0, 7.0));
  let bn2 = fbm(w * 1.8);
  var col = mix(vec3f(0.035, 0.035, 0.05), vec3f(0.10, 0.095, 0.12), bn) * (0.8 + 0.35 * bn2);
  let ridge = smoothstep(0.03, 0.0, abs(fbm(w * 0.7 + vec2f(9.0, 2.0)) - 0.5));
  col += vec3f(0.03, 0.03, 0.04) * ridge;
  col = col * (L * 0.75 + 0.25);

  // heat you can see: warm glow / frost tint in the air
  let hot = smoothstep(150.0, 900.0, T);
  let cold = smoothstep(5.0, -90.0, T);
  let shimmer = 0.75 + 0.25 * sin(w.y * 9.0 - t * 6.0 + fbm(w * 3.0) * 4.0);
  col += vec3f(0.9, 0.28, 0.04) * hot * 0.22 * shimmer;
  col = mix(col, vec3f(0.55, 0.8, 1.0) * (L * 0.5 + 0.25), cold * 0.35);

  // basalt (cooled lava)
  let ob = occ[6];
  if (ob > 0.0) {
    let a = smoothstep(0.3, 0.6, ob);
    var c = mix(vec3f(0.07, 0.065, 0.07), vec3f(0.16, 0.14, 0.15), fbm(w * 5.0)) * L * 1.6;
    let glow = smoothstep(380.0, 900.0, T);
    let cracks = smoothstep(0.08, 0.0, abs(fbm(w * 4.0) - 0.5));
    c += vec3f(2.4, 0.5, 0.08) * glow * (0.25 + cracks);
    col = mix(col, c, a);
  }
  // ice
  let oi = occ[3];
  if (oi > 0.0) {
    let a = smoothstep(0.3, 0.6, oi);
    let n = fbm(w * 6.0 + vec2f(3.0, 0.0));
    var c = mix(vec3f(0.16, 0.38, 0.62), vec3f(0.5, 0.75, 0.92), n) * (L * 0.75 + 0.28);
    let facet = smoothstep(0.04, 0.0, abs(fract((w.x + w.y * 0.6) * 2.2 + n) - 0.5) - 0.45);
    c += vec3f(0.5, 0.8, 1.0) * facet * 0.5;
    c += vec3f(0.6, 1.0, 1.4) * smoothstep(0.55, 0.3, oi) * a * 1.2;   // bright rim
    let melt = smoothstep(-10.0, 4.0, T);
    c = mix(c, c * vec3f(0.8, 0.9, 1.0) + vec3f(0.1, 0.2, 0.35), melt * 0.5);
    col = mix(col, c, a * 0.95);
  }
  // lava
  let ol = occ[5];
  if (ol > 0.0) {
    let a = smoothstep(0.3, 0.6, ol);
    let n = fbm(w * 2.4 + vec2f(t * 0.25, -t * 0.15));
    var c = mix(vec3f(2.4, 0.75, 0.12), vec3f(0.9, 0.12, 0.02), smoothstep(0.3, 0.7, n));
    c = mix(c, vec3f(0.14, 0.035, 0.02), smoothstep(0.58, 0.7, fbm(w * 1.3 + vec2f(-t * 0.1, 0.0))));
    let cool = smoothstep(900.0, 500.0, T);
    c = mix(c, vec3f(0.5, 0.08, 0.02), cool * 0.7);
    let surf = cm(ci + vec2i(0, 1)) != 5u && cm(ci) == 5u;
    if (surf) { c += vec3f(2.2, 1.1, 0.25) * (1.0 - fract(g.y)); }
    col = mix(col, c, a);
  }
  // water
  let ow = occ[2];
  if (ow > 0.0) {
    let a = smoothstep(0.3, 0.6, ow);
    var depth = 0.0;
    for (var k = 1; k <= 6; k++) { if (cm(ci + vec2i(0, k * 2)) == 2u) { depth += 1.0; } }
    var c = mix(vec3f(0.08, 0.42, 0.95), vec3f(0.02, 0.10, 0.36), depth / 6.0);
    let ca = pow(abs(sin(w.x * 3.7 + t * 0.9 + sin(w.y * 9.0 + t * 1.3) * 1.5)), 12.0);
    c += vec3f(0.3, 0.6, 0.9) * ca * 0.12;
    c = c * (L * 0.8 + 0.3);
    let surf = cm(ci + vec2i(0, 1)) != 2u && cm(ci) == 2u;
    if (surf) { c += vec3f(0.5, 1.2, 1.9) * (1.0 - fract(g.y)); }
    let warm = smoothstep(40.0, 100.0, T);
    c = mix(c, c + vec3f(0.35, 0.3, 0.3), warm * 0.5);
    col = mix(col, c, a * 0.88);
  }
  // steam drawn last, soft and see through
  // steam is soft: density on a coarse 3x3-cell grid, then bilinear between blocks
  let cg = g / 3.0 - 0.5;
  let c0 = vec2i(floor(cg));
  let cf = fract(cg);
  var dd = array<f32, 4>(0.0, 0.0, 0.0, 0.0);
  for (var k = 0; k < 4; k++) {
    let o = c0 + vec2i(k & 1, k >> 1);
    var cnt = 0.0;
    for (var sy = 0; sy < 3; sy++) {
      for (var sx = 0; sx < 3; sx++) {
        if (cm(o * 3 + vec2i(sx, sy)) == 4u) { cnt += 1.0; }
      }
    }
    dd[k] = cnt / 9.0;
  }
  let sm = cf * cf * (3.0 - 2.0 * cf);
  let os = mix(mix(dd[0], dd[1], sm.x), mix(dd[2], dd[3], sm.x), sm.y);
  if (os > 0.0) {
    let n = fbm(w * 2.2 + vec2f(0.0, -t * 0.8));
    let a = smoothstep(0.0, 0.45, os) * (0.3 + 0.45 * n);
    col = mix(col, vec3f(0.8, 0.84, 0.9) * (L * 0.8 + 0.35), a);
  }
  return vec4f(col, 1.0);
}
`;

// every sprite in the game is one instanced quad + an SDF in here
export const SPRITE = COMMON + /* wgsl */`
struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) local: vec2f,
  @location(1) size: vec2f,
  @location(2) prm: vec4f,
  @location(3) col: vec4f,
  @location(4) world: vec2f,
};

@vertex fn vs(@builtin(vertex_index) vi: u32,
              @location(0) center: vec2f, @location(1) size: vec2f,
              @location(2) prm: vec4f, @location(3) col: vec4f) -> VOut {
  var c = array(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0), vec2f(1.0, 1.0));
  var o: VOut;
  let local = c[vi] * size * 0.5;
  let w = center + local;
  o.pos = vec4f(toNdc(w), 0.0, 1.0);
  o.local = local; o.size = size; o.prm = prm; o.col = col; o.world = w;
  return o;
}

// the two spirits
fn spirit(l: vec2f, elem: f32, face: f32, sq: f32, ex: vec4f) -> vec4f {
  let t = G.res.w + ex.y * 10.0;
  let sy = sq; let sx = 1.0 / sqrt(sq);
  // body center is 0.46 above feet; quad center is 0.75 above feet
  var q = (l - vec2f(0.0, -0.29)) / vec2f(sx, sy);
  var d = 0.0;
  var c = vec3f(0.0);
  var glowc = vec3f(0.0);
  if (elem < 0.5) {
    // fire: soft egg + flickering tips on top
    let up = max(q.y, 0.0);
    d = length(vec2f(q.x * (1.0 + up * 2.3), q.y * 0.92 - up * 0.25)) - 0.34;
    let fl = smoothstep(0.0, 0.5, q.y);
    let tongue = 0.08 * sin(q.x * 13.0 + t * 8.0 + q.y * 6.0) + 0.09 * (vnoise(q * 6.0 + vec2f(0.0, -t * 5.0)) - 0.4);
    d -= fl * tongue;
    let core = clamp(-d / 0.28, 0.0, 1.0);
    c = mix(vec3f(1.1, 0.16, 0.03), vec3f(2.3, 1.25, 0.35), core);
    c = mix(c, vec3f(2.8, 2.0, 0.9), smoothstep(0.55, 1.0, core));
    c = mix(c, vec3f(0.6, 0.05, 0.02), smoothstep(-0.05, -0.36, q.y) * 0.55);
    glowc = vec3f(1.3, 0.42, 0.08);
  } else {
    // ice: faceted crystal + three spikes
    let hq = vec2f(q.x, q.y * 0.86);
    d = sdHex(vec2f(hq.y, hq.x), 0.33) - 0.02;
    let s1 = sdRhombus(q - vec2f(0.0, 0.40), vec2f(0.07, 0.17));
    let s2 = sdRhombus(q - vec2f(-0.17, 0.33), vec2f(0.05, 0.12));
    let s3 = sdRhombus(q - vec2f(0.17, 0.33), vec2f(0.05, 0.12));
    d = min(d, min(s1, min(s2, s3)));
    let ang = atan2(q.y, q.x);
    let facet = 0.75 + 0.25 * sign(sin(ang * 3.0 + 0.5));
    c = mix(vec3f(0.10, 0.34, 0.85), vec3f(0.75, 1.35, 1.7), clamp(0.55 + q.y * 1.2, 0.0, 1.0)) * facet;
    c += vec3f(1.6, 2.0, 2.2) * smoothstep(0.03, 0.0, abs(d + 0.025)) * 0.6;
    glowc = vec3f(0.25, 0.7, 1.3);
  }
  if (d > 0.0) {
    let g = exp(-d * 9.0) * 0.4;
    return vec4f(glowc, g * ex.w);
  }
  // eyes
  let blink = select(1.0, 0.12, ex.x > 0.5);
  for (var i = -1; i <= 1; i += 2) {
    let ep = q - vec2f(f32(i) * 0.115 + face * 0.05, 0.0);
    let eo = length(vec2f(ep.x / 0.075, ep.y / (0.095 * blink))) - 1.0;
    if (eo < 0.0) {
      var ec = vec3f(1.6, 1.6, 1.5);
      let pp = ep - vec2f(face * 0.028, -0.01);
      if (length(pp) < 0.042 && blink > 0.5) { ec = select(vec3f(0.02, 0.03, 0.1), vec3f(0.12, 0.02, 0.0), elem < 0.5); }
      return vec4f(ec, ex.w);
    }
  }
  return vec4f(c, ex.w);
}

fn rift(l: vec2f, prog: f32) -> vec4f {
  let t = G.res.w;
  // tall lens, wobbly edge
  let q = vec2f(l.x / (0.62 * (1.0 - pow(abs(l.y) / 1.5, 2.0)) + 0.001), l.y);
  let d = abs(q.x) - 1.0 + 0.08 * sin(l.y * 7.0 + t * 3.0);
  let ang = atan2(l.y, l.x) + t * 0.8;
  let swirl = fbm(vec2f(ang * 1.5, length(l) * 3.0 - t * 1.2));
  let side = smoothstep(-0.3, 0.3, l.x + (swirl - 0.5) * 0.6);
  let fc = vec3f(2.6, 0.9, 0.2); let ic = vec3f(0.4, 1.4, 2.6);
  let base = mix(fc, ic, side);
  if (d < 0.0) {
    let core = smoothstep(-1.0, -0.2, d);
    var c = mix(vec3f(0.05, 0.03, 0.08), base * (0.6 + swirl), core);
    c += vec3f(2.5) * smoothstep(0.7, 1.0, 1.0 - abs(q.x)) * prog;
    c += base * prog * 1.5;
    return vec4f(c, 1.0);
  }
  let g = exp(-d * 2.5) * (0.35 + prog * 0.6);
  return vec4f(base, g);
}

fn aura(l: vec2f, elem: f32, k: f32) -> vec4f {
  let t = G.res.w;
  let r = length(l);
  let R = 2.4;
  if (r > R) { return vec4f(0.0); }
  let dir = select(-1.0, 1.0, elem < 0.5);
  let wave = pow(0.5 + 0.5 * sin(r * 9.0 - t * 9.0 * dir), 6.0);
  let edge = smoothstep(R, R * 0.6, r);
  let c = select(vec3f(0.4, 1.0, 1.8), vec3f(1.8, 0.6, 0.1), elem < 0.5);
  return vec4f(c, (wave * 0.22 + 0.06) * edge * k);
}

fn spark(l: vec2f) -> vec4f {
  let t = G.res.w;
  let r = length(l);
  let core = smoothstep(0.16, 0.1, r);
  let pulse = 0.8 + 0.2 * sin(t * 4.0);
  let ray = (exp(-abs(l.x) * 40.0) * exp(-abs(l.y) * 5.0) + exp(-abs(l.y) * 40.0) * exp(-abs(l.x) * 5.0)) * pulse;
  let c = mix(vec3f(2.6, 2.0, 1.1), vec3f(3.5, 3.3, 3.0), core);
  let a = clamp(core + ray * 0.8 + exp(-r * 8.0) * 0.5, 0.0, 1.0);
  return vec4f(c, a);
}

@fragment fn fs(in: VOut) -> @location(0) vec4f {
  let k = in.prm.x;
  let l = in.local;
  var o = vec4f(0.0);
  if (k < 8.5) { o = spirit(l, in.prm.y, in.prm.z, in.prm.w, in.col); }
  else if (k < 9.5) { o = rift(l, in.prm.y); }
  else if (k < 10.5) { o = aura(l, in.prm.y, in.prm.z); }
  else { o = spark(l); }
  // fade soft glows out before the quad edge so no boxes show up
  let e = in.size * 0.5 - abs(l);
  let ef = smoothstep(0.0, 0.14, min(e.x, e.y));
  if (o.a < 0.999) { o.a *= ef; }
  if (o.a <= 0.002) { discard; }
  return o;
}
`;

// GPU particles: update in compute, draw as additive quads
const PSTRUCT = /* wgsl */`
struct P { pos: vec2f, vel: vec2f, life: f32, maxl: f32, size: f32, kind: f32 };
`;

export const PARTICLE_CS = COMMON + PSTRUCT + /* wgsl */`
@group(1) @binding(0) var<storage, read_write> ps: array<P>;
@compute @workgroup_size(64) fn cs(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&ps)) { return; }
  var p = ps[i];
  if (p.life <= 0.0) { return; }
  let dt = G.info.w;
  let k = p.kind;
  var acc = vec2f(0.0, 0.0);
  var drag = 1.0;
  if (k < 0.5) { acc = vec2f(0.0, 5.0); drag = 1.6; }
  else if (k < 1.5) { acc = vec2f(sin(p.pos.y * 6.0 + p.life * 5.0) * 1.5, -1.2); drag = 1.2; }
  else if (k < 2.5) { acc = vec2f(0.0, -9.0); drag = 0.6; }
  else if (k < 3.5) { acc = vec2f(0.0, 1.2); drag = 2.0; }
  else if (k < 4.5) { acc = vec2f(0.0, 2.5); drag = 2.5; }
  else { acc = vec2f(0.0, -4.0); drag = 1.0; }
  p.vel = (p.vel + acc * dt) * exp(-drag * dt);
  p.pos += p.vel * dt;
  p.life -= dt;
  ps[i] = p;
}
`;

export const PARTICLE_DRAW = COMMON + PSTRUCT + /* wgsl */`
@group(1) @binding(0) var<storage, read> ps: array<P>;
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) col: vec3f };

fn ramp(k: f32, f: f32) -> vec3f {
  if (k < 0.5) { return mix(vec3f(1.1, 0.15, 0.02), vec3f(4.5, 2.4, 0.6), f * f); }
  if (k < 1.5) { return mix(vec3f(0.15, 0.45, 1.3), vec3f(2.2, 3.0, 3.6), f); }
  if (k < 2.5) { return vec3f(3.0, 2.3, 0.9) * f; }
  if (k < 3.5) { return vec3f(0.4, 2.0, 0.3) * f; }
  if (k < 4.5) { return vec3f(0.35, 0.37, 0.42) * f; }
  if (k < 5.5) { return vec3f(3.5, 0.6, 0.3) * f; }
  return vec3f(0.5, 2.0, 4.0) * f;
}

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var c = array(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0), vec2f(1.0, 1.0));
  let p = ps[ii];
  var o: VO;
  if (p.life <= 0.0) { o.pos = vec4f(9.0, 9.0, 0.0, 1.0); return o; }
  let f = clamp(p.life / p.maxl, 0.0, 1.0);
  var s = p.size * (0.35 + 0.65 * f);
  if (p.kind > 3.5 && p.kind < 4.5) { s = p.size * (1.0 + (1.0 - f) * 2.5); }
  o.pos = vec4f(toNdc(p.pos + c[vi] * s), 0.0, 1.0);
  o.uv = c[vi];
  o.col = ramp(p.kind, f);
  return o;
}
@fragment fn fs(in: VO) -> @location(0) vec4f {
  let r = length(in.uv);
  let a = pow(clamp(1.0 - r, 0.0, 1.0), 2.0);
  return vec4f(in.col * a, a);
}
`;

// post: bright pass, blur, final composite
const FS_TRI = /* wgsl */`
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> VO {
  var p = array(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: VO;
  o.pos = vec4f(p[i], 0.0, 1.0);
  o.uv = vec2f(p[i].x * 0.5 + 0.5, 0.5 - p[i].y * 0.5);
  return o;
}
`;

export const BRIGHT = FS_TRI + /* wgsl */`
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@fragment fn fs(in: VO) -> @location(0) vec4f {
  let c = textureSample(src, smp, in.uv).rgb;
  let b = max(c.r, max(c.g, c.b));
  return vec4f(c * smoothstep(1.1, 2.8, b), 1.0);
}
`;

export const BLUR = FS_TRI + /* wgsl */`
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var<uniform> dir: vec4f;
@fragment fn fs(in: VO) -> @location(0) vec4f {
  var w = array(0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);
  var c = textureSample(src, smp, in.uv).rgb * w[0];
  for (var i = 1; i < 5; i++) {
    let o = dir.xy * f32(i) * 1.6;
    c += textureSample(src, smp, in.uv + o).rgb * w[i];
    c += textureSample(src, smp, in.uv - o).rgb * w[i];
  }
  return vec4f(c, 1.0);
}
`;

export const COMPOSITE = FS_TRI + /* wgsl */`
@group(0) @binding(0) var hdr: texture_2d<f32>;
@group(0) @binding(1) var bloom: texture_2d<f32>;
@group(0) @binding(2) var smp: sampler;
@group(0) @binding(3) var<uniform> pp: vec4f;   // flash, fade, time, 0
fn aces(x: vec3f) -> vec3f {
  let a = 2.51; let b = 0.03; let c = 2.43; let d = 0.59; let e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), vec3f(0.0), vec3f(1.0));
}
@fragment fn fs(in: VO) -> @location(0) vec4f {
  var c = textureSample(hdr, smp, in.uv).rgb;
  c += textureSample(bloom, smp, in.uv).rgb * 0.7;
  c += vec3f(pp.x);
  c = aces(c * 1.05);
  let v = in.uv - 0.5;
  c *= 1.0 - dot(v, v) * 0.9;
  let n = fract(sin(dot(in.uv * 1000.0 + pp.z, vec2f(12.9898, 78.233))) * 43758.5453);
  c += (n - 0.5) * 0.015;
  c = pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.2));
  c *= 1.0 - pp.y;
  return vec4f(c, 1.0);
}
`;

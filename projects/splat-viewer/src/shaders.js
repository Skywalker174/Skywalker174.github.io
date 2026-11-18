// shaders.js
// camera space is x right, y down, z forward (same as the 3dgs / colmap data)

export const UNIFORMS = /* wgsl */`
struct U {
  rx: vec4f, ry: vec4f, rz: vec4f,   // view rows: rotation + translation in w
  cam: vec4f,                         // camera pos, w = sh degree
  f: vec4f,                           // fx, fy, cx, cy (px)
  vp: vec4f,                          // width, height, near, far
  misc: vec4f,                        // n, cpu mode, splat scale, _
};
@group(0) @binding(0) var<uniform> u: U;
`;

// one thread per splat: cull, project, 2d covariance, color, depth key
export const PREPROCESS = UNIFORMS + /* wgsl */`
// u32 color fields so f16 bits never pass through a float register
struct Splat { p: vec3f, op: f32, xx: f32, xy: f32, xz: f32, rg: u32, yy: f32, yz: f32, zz: f32, bb: u32 };
struct S2 { a: vec4f, conic: vec3f, col: u32 };   // a = px center, radius
struct Ind { vc: u32, ic: atomic<u32>, fv: u32, fi: u32 };

@group(1) @binding(0) var<storage, read> splats: array<Splat>;
@group(1) @binding(1) var<storage, read> sh: array<u32>;
@group(1) @binding(2) var<storage, read_write> out: array<S2>;
@group(1) @binding(3) var<storage, read_write> keys: array<u32>;
@group(1) @binding(4) var<storage, read_write> vals: array<u32>;
@group(1) @binding(5) var<storage, read_write> ind: Ind;

const SH_C1 = 0.4886025119029199;
const SH_C2 = array<f32, 5>(1.0925484305920792, -1.0925484305920792, 0.31539156525252005, -1.0925484305920792, 0.5462742152960396);
const SH_C3 = array<f32, 7>(-0.5900435899266435, 2.890611442640554, -0.4570457994644658, 0.3731763325901154, -0.4570457994644658, 1.445305721320277, -0.5900435899266435);

fn coef(i: u32, k: u32) -> vec3f {
  // 15 rgb triplets packed as halves, 24 u32 per splat
  let h = k * 3u;
  let b = i * 24u;
  let w0 = unpack2x16float(sh[b + h / 2u]);
  let w1 = unpack2x16float(sh[b + h / 2u + 1u]);
  if ((h & 1u) == 0u) { return vec3f(w0.x, w0.y, w1.x); }
  return vec3f(w0.y, w1.x, w1.y);
}

fn shColor(i: u32, deg: u32, d: vec3f) -> vec3f {
  var c = vec3f(0.0);
  if (deg == 0u) { return c; }
  let x = d.x; let y = d.y; let z = d.z;
  c += SH_C1 * (-y * coef(i, 0u) + z * coef(i, 1u) - x * coef(i, 2u));
  if (deg == 1u) { return c; }
  let xx = x * x; let yy = y * y; let zz = z * z;
  c += SH_C2[0] * x * y * coef(i, 3u) + SH_C2[1] * y * z * coef(i, 4u)
     + SH_C2[2] * (2.0 * zz - xx - yy) * coef(i, 5u)
     + SH_C2[3] * x * z * coef(i, 6u) + SH_C2[4] * (xx - yy) * coef(i, 7u);
  if (deg == 2u) { return c; }
  c += SH_C3[0] * y * (3.0 * xx - yy) * coef(i, 8u)
     + SH_C3[1] * x * y * z * coef(i, 9u)
     + SH_C3[2] * y * (4.0 * zz - xx - yy) * coef(i, 10u)
     + SH_C3[3] * z * (2.0 * zz - 3.0 * xx - 3.0 * yy) * coef(i, 11u)
     + SH_C3[4] * x * (4.0 * zz - xx - yy) * coef(i, 12u)
     + SH_C3[5] * z * (xx - yy) * coef(i, 13u)
     + SH_C3[6] * x * (xx - 3.0 * yy) * coef(i, 14u);
  return c;
}

fn cull(i: u32) {
  out[i].a = vec4f(0.0);
  if (u.misc.y < 0.5) { keys[i] = 0xffffu; vals[i] = i; }
}

@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= u32(u.misc.x)) { return; }
  let s = splats[i];
  let p = s.p;
  let R0 = u.rx.xyz; let R1 = u.ry.xyz; let R2 = u.rz.xyz;
  let c = vec3f(dot(R0, p) + u.rx.w, dot(R1, p) + u.ry.w, dot(R2, p) + u.rz.w);
  if (c.z < u.vp.z) { cull(i); return; }

  let fx = u.f.x; let fy = u.f.y;
  // keep the jacobian sane for splats far off to the side
  let lx = 1.3 * u.vp.x * 0.5 / fx;
  let ly = 1.3 * u.vp.y * 0.5 / fy;
  let tx = clamp(c.x / c.z, -lx, lx) * c.z;
  let ty = clamp(c.y / c.z, -ly, ly) * c.z;
  let iz = 1.0 / c.z;
  let t0 = fx * iz * R0 - fx * tx * iz * iz * R2;
  let t1 = fy * iz * R1 - fy * ty * iz * iz * R2;

  let sc = u.misc.z * u.misc.z;
  let S = mat3x3f(s.xx, s.xy, s.xz,
                  s.xy, s.yy, s.yz,
                  s.xz, s.yz, s.zz) * sc;
  let St0 = S * t0;
  let St1 = S * t1;
  let a = dot(t0, St0) + 0.3;
  let b = dot(t0, St1);
  let d = dot(t1, St1) + 0.3;
  let det = a * d - b * b;
  if (det <= 0.0) { cull(i); return; }
  let mid = 0.5 * (a + d);
  let l1 = mid + sqrt(max(0.1, mid * mid - det));
  let r = min(ceil(3.0 * sqrt(l1)), 2048.0);

  let px = vec2f(fx * c.x * iz + u.f.z, fy * c.y * iz + u.f.w);
  if (px.x + r < 0.0 || px.y + r < 0.0 || px.x - r > u.vp.x || px.y - r > u.vp.y) { cull(i); return; }

  let cg = unpack2x16float(s.rg);
  let cb = unpack2x16float(s.bb);
  var col = vec3f(cg.x, cg.y, cb.x);
  let deg = u32(u.cam.w);
  if (deg > 0u) { col += shColor(i, deg, normalize(p - u.cam.xyz)); }
  col = clamp(col, vec3f(0.0), vec3f(1.0));

  out[i].a = vec4f(px, r, 0.0);
  out[i].conic = vec3f(d / det, -b / det, a / det);
  out[i].col = pack4x8unorm(vec4f(col, s.op));

  if (u.misc.y < 0.5) {
    // far splats get small keys so an ascending sort gives back-to-front
    let q = clamp((c.z - u.vp.z) / (u.vp.w - u.vp.z), 0.0, 1.0);
    keys[i] = u32((1.0 - q) * 65534.0);
    vals[i] = i;
    atomicAdd(&ind.ic, 1u);
  }
}
`;

export const RENDER = UNIFORMS + /* wgsl */`
struct S2 { a: vec4f, conic: vec3f, col: u32 };
@group(1) @binding(0) var<storage, read> s2: array<S2>;
@group(1) @binding(1) var<storage, read> order: array<u32>;

struct VO {
  @builtin(position) pos: vec4f,
  @location(0) d: vec2f,
  @location(1) @interpolate(flat) conic: vec3f,
  @location(2) @interpolate(flat) col: vec4f,
};

@vertex
fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO;
  let s = s2[order[ii]];
  let r = s.a.z;
  if (r <= 0.0) { o.pos = vec4f(0.0, 0.0, 2.0, 1.0); return o; }
  let corner = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  let px = s.a.xy + corner * r;
  o.pos = vec4f(px.x / u.vp.x * 2.0 - 1.0, 1.0 - px.y / u.vp.y * 2.0, 0.0, 1.0);
  o.d = corner * r;
  o.conic = s.conic;
  o.col = unpack4x8unorm(s.col);
  return o;
}

@fragment
fn fs(in: VO) -> @location(0) vec4f {
  let d = in.d;
  let power = -0.5 * (in.conic.x * d.x * d.x + in.conic.z * d.y * d.y) - in.conic.y * d.x * d.y;
  if (power > 0.0) { discard; }
  let a = min(0.99, in.col.a * exp(power));
  if (a < 1.0 / 255.0) { discard; }
  return vec4f(in.col.rgb * a, a);
}
`;

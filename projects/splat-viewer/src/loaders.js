// loaders.js - .ply (3dgs training output) and .splat (antimatter15 format)
// everything ends up in one layout: 12 words per splat
//   px py pz opacity | xx xy xz rg(f16x2) | yy yz zz b_(f16x2)   (cov = 3d covariance)
// plus optional view dependent SH: 24 u32 per splat (15 rgb f16 triplets)

export const WORDS = 12;
export const SH_WORDS = 24;
const SH_C0 = 0.28209479177387814;

// float -> half bits (round to nearest, good enough for colors / sh)
const f32 = new Float32Array(1), u32v = new Uint32Array(f32.buffer);
export function toHalf(v) {
  f32[0] = v;
  const x = u32v[0];
  const sign = (x >>> 16) & 0x8000;
  let e = ((x >>> 23) & 0xff) - 127 + 15;
  let m = x & 0x7fffff;
  if (e >= 31) return sign | 0x7c00;
  if (e <= 0) {
    if (e < -10) return sign;
    m = (m | 0x800000) >> (1 - e);
    return sign | ((m + 0x1000) >> 13);
  }
  const h = sign | (e << 10) | ((m + 0x1000) >> 13);
  return h;
}

export class SplatData {
  constructor(cap, shDeg = 0) {
    this.cap = cap;
    this.n = 0;
    this.buf = new ArrayBuffer(cap * WORDS * 4);
    this.f = new Float32Array(this.buf);
    this.u = new Uint32Array(this.buf);
    this.shDeg = shDeg;
    this.sh = shDeg ? new Uint32Array(cap * SH_WORDS) : null;
  }

  // q = w,x,y,z (not necessarily normalised), s = linear scales
  pushQuat(x, y, z, sx, sy, sz, qw, qx, qy, qz, r, g, b, a) {
    const l = Math.hypot(qw, qx, qy, qz) || 1;
    qw /= l; qx /= l; qy /= l; qz /= l;
    // rotation matrix columns scaled = M = R S, cov = M M^T
    const m00 = (1 - 2 * (qy * qy + qz * qz)) * sx, m01 = (2 * (qx * qy - qw * qz)) * sy, m02 = (2 * (qx * qz + qw * qy)) * sz;
    const m10 = (2 * (qx * qy + qw * qz)) * sx, m11 = (1 - 2 * (qx * qx + qz * qz)) * sy, m12 = (2 * (qy * qz - qw * qx)) * sz;
    const m20 = (2 * (qx * qz - qw * qy)) * sx, m21 = (2 * (qy * qz + qw * qx)) * sy, m22 = (1 - 2 * (qx * qx + qy * qy)) * sz;
    this.pushCov(x, y, z,
      m00 * m00 + m01 * m01 + m02 * m02, m00 * m10 + m01 * m11 + m02 * m12, m00 * m20 + m01 * m21 + m02 * m22,
      m10 * m10 + m11 * m11 + m12 * m12, m10 * m20 + m11 * m21 + m12 * m22, m20 * m20 + m21 * m21 + m22 * m22,
      r, g, b, a);
  }

  pushCov(x, y, z, xx, xy, xz, yy, yz, zz, r, g, b, a) {
    const i = this.n++, o = i * WORDS, f = this.f, u = this.u;
    f[o] = x; f[o + 1] = y; f[o + 2] = z; f[o + 3] = a;
    f[o + 4] = xx; f[o + 5] = xy; f[o + 6] = xz;
    u[o + 7] = toHalf(r) | (toHalf(g) << 16);
    f[o + 8] = yy; f[o + 9] = yz; f[o + 10] = zz;
    u[o + 11] = toHalf(b);
    return i;
  }

  bounds() {
    // robust-ish center + radius from a subsample
    const n = this.n, step = Math.max(1, Math.floor(n / 20000)), f = this.f;
    let cx = 0, cy = 0, cz = 0, k = 0;
    for (let i = 0; i < n; i += step) { cx += f[i * WORDS]; cy += f[i * WORDS + 1]; cz += f[i * WORDS + 2]; k++; }
    cx /= k; cy /= k; cz /= k;
    const d = [];
    for (let i = 0; i < n; i += step) d.push(Math.hypot(f[i * WORDS] - cx, f[i * WORDS + 1] - cy, f[i * WORDS + 2] - cz));
    d.sort((a, b) => a - b);
    return { center: [cx, cy, cz], r50: d[Math.floor(d.length * 0.5)] || 1, r95: d[Math.floor(d.length * 0.95)] || 1, rmax: d[d.length - 1] || 1 };
  }
}

// ---------- .splat: 32 bytes, pos f32x3, scale f32x3, rgba u8, rot u8x4 (w x y z) ----------
export const SPLAT_BYTES = 32;

export function parseSplatInto(data, bytes, from, to) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = from; i < to; i++) {
    const o = i * 32;
    const q = k => (bytes[o + 28 + k] - 128) / 128;
    data.pushQuat(
      dv.getFloat32(o, true), dv.getFloat32(o + 4, true), dv.getFloat32(o + 8, true),
      dv.getFloat32(o + 12, true), dv.getFloat32(o + 16, true), dv.getFloat32(o + 20, true),
      q(0), q(1), q(2), q(3),
      bytes[o + 24] / 255, bytes[o + 25] / 255, bytes[o + 26] / 255, bytes[o + 27] / 255);
  }
}

// ---------- .ply ----------
const PLY_TYPES = { float: 4, float32: 4, double: 8, float64: 8, uchar: 1, uint8: 1, char: 1, int8: 1, short: 2, int16: 2, ushort: 2, uint16: 2, int: 4, int32: 4, uint: 4, uint32: 4 };

export function parsePly(ab, maxShDeg = 3) {
  const bytes = new Uint8Array(ab);
  const head = new TextDecoder().decode(bytes.subarray(0, Math.min(bytes.length, 16384)));
  const end = head.indexOf('end_header');
  if (!head.startsWith('ply') || end < 0) throw new Error('not a ply file');
  const lines = head.slice(0, end).split(/\r?\n/);
  if (!lines.some(l => l.startsWith('format binary_little_endian'))) throw new Error('only binary little endian ply is supported');
  let n = 0, inVertex = false;
  const props = [];
  for (const l of lines) {
    const w = l.trim().split(/\s+/);
    if (w[0] === 'element') { inVertex = w[1] === 'vertex'; if (inVertex) n = +w[2]; }
    else if (w[0] === 'property' && inVertex) {
      if (w[1] === 'list') throw new Error('list properties in vertex element');
      props.push({ name: w[2], type: w[1], size: PLY_TYPES[w[1]] });
    }
  }
  let off = 0;
  const P = {};
  for (const p of props) { p.off = off; off += p.size; P[p.name] = p; }
  const stride = off;
  const dataStart = new TextEncoder().encode(head.slice(0, end + 'end_header'.length)).length + 1;
  const dv = new DataView(ab, dataStart);
  const rd = (p, base) => {
    const o = base + p.off;
    switch (p.type) {
      case 'float': case 'float32': return dv.getFloat32(o, true);
      case 'double': case 'float64': return dv.getFloat64(o, true);
      case 'uchar': case 'uint8': return dv.getUint8(o);
      case 'char': case 'int8': return dv.getInt8(o);
      case 'short': case 'int16': return dv.getInt16(o, true);
      case 'ushort': case 'uint16': return dv.getUint16(o, true);
      case 'int': case 'int32': return dv.getInt32(o, true);
      default: return dv.getUint32(o, true);
    }
  };

  const gauss = !!(P.scale_0 && P.rot_0 && P.opacity);
  let rest = 0;
  while (P['f_rest_' + rest]) rest++;
  const per = rest / 3;
  const fileDeg = per >= 15 ? 3 : per >= 8 ? 2 : per >= 3 ? 1 : 0;
  const deg = Math.min(fileDeg, maxShDeg);
  const ncoef = [0, 3, 8, 15][deg];
  const data = new SplatData(n, deg);
  const sig = x => 1 / (1 + Math.exp(-x));

  if (!gauss) {
    // plain point cloud: small round splats, size from point density
    let mn = [1e30, 1e30, 1e30], mx = [-1e30, -1e30, -1e30];
    for (let i = 0; i < n; i++) { const b = i * stride; for (let k = 0; k < 3; k++) { const v = rd(P['xyz'[k]], b); mn[k] = Math.min(mn[k], v); mx[k] = Math.max(mx[k], v); } }
    const ext = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]);
    const s = ext / Math.cbrt(Math.max(n, 1)) * 0.6, v = s * s;
    const col = P.red ? (b, c) => rd(P[c], b) / (P[c].size === 1 ? 255 : 1) : () => 0.8;
    for (let i = 0; i < n; i++) {
      const b = i * stride;
      data.pushCov(rd(P.x, b), rd(P.y, b), rd(P.z, b), v, 0, 0, v, 0, v, col(b, 'red'), col(b, 'green'), col(b, 'blue'), 1);
    }
    return data;
  }

  const fr = [];
  for (let k = 0; k < rest; k++) fr.push(P['f_rest_' + k]);
  for (let i = 0; i < n; i++) {
    const b = i * stride;
    const idx = data.n;
    data.pushQuat(
      rd(P.x, b), rd(P.y, b), rd(P.z, b),
      Math.exp(rd(P.scale_0, b)), Math.exp(rd(P.scale_1, b)), Math.exp(rd(P.scale_2, b)),
      rd(P.rot_0, b), rd(P.rot_1, b), rd(P.rot_2, b), rd(P.rot_3, b),
      0.5 + SH_C0 * rd(P.f_dc_0, b), 0.5 + SH_C0 * rd(P.f_dc_1, b), 0.5 + SH_C0 * rd(P.f_dc_2, b),
      sig(rd(P.opacity, b)));
    if (deg) {
      // f_rest is channel major: all R coefs, then G, then B
      const sh = data.sh, o = idx * SH_WORDS;
      const h = new Array(48).fill(0);
      for (let k = 0; k < ncoef; k++) for (let c = 0; c < 3; c++) h[k * 3 + c] = toHalf(rd(fr[c * per + k], b));
      for (let w = 0; w < 24; w++) sh[o + w] = h[w * 2] | (h[w * 2 + 1] << 16);
    }
  }
  data.fileDeg = fileDeg;
  return data;
}

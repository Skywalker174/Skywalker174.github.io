// node tests/loaders.test.mjs
import { parsePly, SplatData, parseSplatInto, toHalf, WORDS } from '../src/loaders.js';
import assert from 'node:assert/strict';

const half = h => { const s = h >> 15 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023; return e ? s * 2 ** (e - 15) * (1 + m / 1024) : s * 2 ** -14 * (m / 1024); };
for (const v of [0, 0.5, 1, -0.25, 0.1234, 3.3]) assert(Math.abs(half(toHalf(v)) - v) < 2e-3, 'half ' + v);

// a tiny ply in the 3dgs training output layout, SH degree 3
const props = ['x', 'y', 'z', 'nx', 'ny', 'nz', 'f_dc_0', 'f_dc_1', 'f_dc_2', ...Array.from({ length: 45 }, (_, i) => 'f_rest_' + i),
  'opacity', 'scale_0', 'scale_1', 'scale_2', 'rot_0', 'rot_1', 'rot_2', 'rot_3'];
const N = 3;
const head = new TextEncoder().encode('ply\nformat binary_little_endian 1.0\nelement vertex ' + N + '\n' + props.map(p => 'property float ' + p + '\n').join('') + 'end_header\n');
const body = new Float32Array(N * props.length);
for (let i = 0; i < N; i++) {
  const row = new Array(props.length).fill(0);
  row[0] = i;
  row[9 + 2] = -1.2; row[9 + 30 + 2] = 1.2;          // R and B x-coefficient (channel major)
  row[54] = 3; row[55] = Math.log(0.06); row[56] = Math.log(0.06); row[57] = Math.log(0.01); row[58] = 1;
  body.set(row, i * props.length);
}
const ply = new Uint8Array(head.length + body.byteLength);
ply.set(head); ply.set(new Uint8Array(body.buffer), head.length);
const d = parsePly(ply.buffer);
assert.equal(d.n, N); assert.equal(d.shDeg, 3);
const o = 0;
// identity rotation, scale (.06,.06,.01) -> cov diag
assert(Math.abs(d.f[o + 4] - 0.0036) < 1e-6 && Math.abs(d.f[o + 8] - 0.0036) < 1e-6 && Math.abs(d.f[o + 10] - 0.0001) < 1e-7, 'cov');
assert(Math.abs(d.f[o + 5]) < 1e-9, 'offdiag');
assert(Math.abs(d.f[o + 3] - 1 / (1 + Math.exp(-3))) < 1e-6, 'opacity');
assert(Math.abs(half(d.u[o + 7] & 0xffff) - 0.5) < 1e-3, 'dc');
// coef k=2 (x term), R at half index 6, B at 8
const sh = d.sh, hh = i => half(i & 1 ? sh[i >> 1] >>> 16 : sh[i >> 1] & 0xffff);
assert(Math.abs(hh(6) + 1.2) < 2e-3 && Math.abs(hh(8) - 1.2) < 2e-3 && hh(7) === 0, 'sh layout');

// rotation: 90deg about z swaps x/y variances
const sd = new SplatData(1);
const c = Math.SQRT1_2;
sd.pushQuat(0, 0, 0, 2, 1, 1, c, 0, 0, c, 1, 1, 1, 1);
assert(Math.abs(sd.f[4] - 1) < 1e-6 && Math.abs(sd.f[8] - 4) < 1e-6, 'rotated cov');

// .splat record
const rec = new Uint8Array(32), dv = new DataView(rec.buffer);
[1, 2, 3, 0.5, 0.5, 0.5].forEach((v, i) => dv.setFloat32(i * 4, v, true));
rec.set([255, 128, 0, 255, 255, 128, 128, 128], 24);
const s2 = new SplatData(1); parseSplatInto(s2, rec, 0, 1);
assert.deepEqual([...s2.f.slice(0, 3)], [1, 2, 3]);
assert(Math.abs(s2.f[4] - 0.25) < 1e-3, 'splat cov');
console.log('loaders ok', WORDS);

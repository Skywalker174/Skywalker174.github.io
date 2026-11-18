// demo.js - a procedural scene built from gaussians, so the viewer works offline
// world is y-down like the colmap scenes, so "up" here is -y

import { SplatData } from './loaders.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const norm = v => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function hsv(h, s, v) {
  const f = n => { const k = (n + h * 6) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return [f(5), f(3), f(1)];
}

// cov from three axes + scales: sum s_i^2 a_i a_i^T
function push(d, p, axes, sc, col, a) {
  let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0;
  for (let k = 0; k < 3; k++) {
    const v = axes[k], s2 = sc[k] * sc[k];
    xx += s2 * v[0] * v[0]; xy += s2 * v[0] * v[1]; xz += s2 * v[0] * v[2];
    yy += s2 * v[1] * v[1]; yz += s2 * v[1] * v[2]; zz += s2 * v[2] * v[2];
  }
  d.pushCov(p[0], p[1], p[2], xx, xy, xz, yy, yz, zz, col[0], col[1], col[2], a);
}

const LIGHT = norm([-0.5, -1, -0.35]);   // towards the light (up and a bit to the side)
const shade = (c, n, amb = 0.35) => { const l = amb + (1 - amb) * Math.max(0, dot(n, LIGHT)); return [c[0] * l, c[1] * l, c[2] * l]; };

// build a tangent frame around a normal
function frame(n) {
  const t = norm(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  return [t, cross(n, t), n];
}

export function demoScene(scale = 1) {
  const R = rng(174);
  const nFloor = Math.round(70000 * scale), nKnot = Math.round(110000 * scale), nBall = Math.round(45000 * scale), nSpark = Math.round(500 * scale);
  const d = new SplatData(nFloor + nKnot + nBall + nSpark);

  // floor: a disc of flat splats with a soft checker
  const up = [0, -1, 0];
  for (let i = 0; i < nFloor; i++) {
    const r = 5.2 * Math.sqrt(R()), a = R() * Math.PI * 2;
    const x = r * Math.cos(a), z = r * Math.sin(a);
    const chk = (Math.floor(x / 0.8 + 100) + Math.floor(z / 0.8 + 100)) & 1;
    const base = chk ? [0.78, 0.72, 0.62] : [0.55, 0.5, 0.44];
    const nz = 0.92 + 0.16 * R();
    // fake contact shadow under the knot and the ball
    const sh1 = Math.exp(-((x * x + z * z) / 1.6)) * 0.45;
    const sh2 = Math.exp(-(((x - 2.6) ** 2 + (z + 1.2) ** 2) / 0.7)) * 0.5;
    const edge = Math.min(1, (5.2 - r) / 0.6);
    const k = nz * (1 - sh1 - sh2);
    push(d, [x, 0, z], [[1, 0, 0], [0, 0, 1], up], [0.05, 0.05, 0.004], [base[0] * k, base[1] * k, base[2] * k], 0.95 * edge);
  }

  // torus knot (2,3) tube, splats stretched along the curve
  const C = t => {
    const r = 2 + Math.cos(3 * t);
    return [r * Math.cos(2 * t) * 0.48, -1.75 + Math.sin(3 * t) * 0.48, r * Math.sin(2 * t) * 0.48];
  };
  for (let i = 0; i < nKnot; i++) {
    const t = R() * Math.PI * 2, e = 1e-3;
    const p0 = C(t), p1 = C(t + e);
    const T = norm([p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]]);
    const [B, N] = frame(T).slice(0, 2);
    const th = R() * Math.PI * 2, tube = 0.2;
    const nrm = [Math.cos(th) * B[0] + Math.sin(th) * N[0], Math.cos(th) * B[1] + Math.sin(th) * N[1], Math.cos(th) * B[2] + Math.sin(th) * N[2]];
    const p = [p0[0] + nrm[0] * tube, p0[1] + nrm[1] * tube, p0[2] + nrm[2] * tube];
    const side = cross(nrm, T);
    const c = hsv((t / (Math.PI * 2) + 0.55) % 1, 0.65, 1);
    const spec = Math.pow(Math.max(0, dot(nrm, norm([LIGHT[0] + 0.3, LIGHT[1], LIGHT[2] - 0.6]))), 24) * 0.6;
    const col = shade(c, nrm, 0.28).map(v => Math.min(1, v + spec));
    push(d, p, [T, side, nrm], [0.06, 0.022, 0.006], col, 0.9);
  }

  // a striped ball
  const bc = [2.6, -0.8, -1.2], br = 0.8;
  for (let i = 0; i < nBall; i++) {
    const zz = R() * 2 - 1, a = R() * Math.PI * 2, s = Math.sqrt(1 - zz * zz);
    const n = [s * Math.cos(a), zz, s * Math.sin(a)];
    const lat = Math.asin(-zz);
    const band = Math.sin(lat * 9 + Math.sin(a * 3) * 0.6);
    const c = band > 0 ? [0.95, 0.55, 0.25] : [0.98, 0.9, 0.78];
    const spec = Math.pow(Math.max(0, dot(n, norm([LIGHT[0] + 0.2, LIGHT[1], LIGHT[2] - 0.8]))), 40) * 0.8;
    const col = shade(c, n).map(v => Math.min(1, v + spec));
    const [t1, t2] = frame(n);
    push(d, [bc[0] + n[0] * br, bc[1] + n[1] * br, bc[2] + n[2] * br], [t1, t2, n], [0.035, 0.035, 0.004], col, 0.95);
  }

  // sparkles in the air
  for (let i = 0; i < nSpark; i++) {
    const r = 1.8 + R() * 3, a = R() * Math.PI * 2;
    const p = [r * Math.cos(a), -0.4 - R() * 3, r * Math.sin(a)];
    const s = 0.008 + R() * 0.012;
    const c = hsv(0.1 + R() * 0.1, 0.35, 1);
    push(d, p, [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [s, s, s], c, 0.5 + R() * 0.4);
  }
  return d;
}

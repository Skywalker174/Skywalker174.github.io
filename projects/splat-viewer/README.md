# Splat Viewer

A 3D Gaussian Splatting viewer written from scratch in WebGPU / WGSL. No engine, no libraries.

Live: https://skywalker174.github.io/projects/splat-viewer/

![preview](preview.png)

## What it does

- Loads `.ply` files straight out of 3DGS training (position, scale, rotation, opacity, SH up to degree 3)
  and the compact `.splat` format. `.splat` scenes stream in and draw while they download.
- A procedural demo scene (about 225k splats) so it works offline.
- Orbit / pan / zoom with mouse, touch and WASD.

## How a frame works

1. **Project** (compute, one thread per splat): cull, transform to camera space, build the 2D covariance
   with the EWA approximation `J W Σ Wᵀ Jᵀ`, invert it to a conic, take a 3σ radius,
   evaluate view-dependent color from the SH coefficients, and write a 16-bit depth key.
   Visible splats are counted with an atomic straight into the indirect draw buffer.
2. **Sort** (compute): LSD radix sort on the GPU, 4 passes × 4 bits.
   Each pass is a block histogram, a single-workgroup exclusive scan and a stable scatter.
   Ranks inside a 256-element tile come from a workgroup scan over packed 16-bit counters.
3. **Draw**: one instanced quad per visible splat in back-to-front order (`drawIndirect`),
   Gaussian falloff in the fragment shader, premultiplied alpha blending.

The **Sort** toggle switches to the usual CPU path: compute depths in JS, counting sort, and upload the
order every frame. That makes it easy to compare the two. When the browser supports `timestamp-query`,
the stats panel shows per-stage GPU times.

`bench.html` times the GPU radix sort against the CPU sort for 100k–4M keys on your machine. It also checks
that both give exactly the same order.

## Files

| file | |
|---|---|
| `src/shaders.js` | projection + SH compute shader, splat vertex/fragment shaders |
| `src/sort.js` | GPU radix sort (and the CPU reference) |
| `src/renderer.js` | buffers, pipelines, per-frame encoding, GPU timers |
| `src/loaders.js` | `.ply` / `.splat` parsing, quaternion + scale → covariance, half floats |
| `src/demo.js` | procedural scene |
| `src/main.js` | UI, camera, streaming loader |

## Tests

```
node tests/loaders.test.mjs            # parsing / covariance / SH layout
# serve the folder and open tests/sorttest.html in a WebGPU browser
```

The GPU sort matches the CPU sort exactly (keys and values, so it is stable) for sizes from 1 to 1,000,003.

Sample scenes are loaded from the public `cakewalk/splat-data` repo on Hugging Face.

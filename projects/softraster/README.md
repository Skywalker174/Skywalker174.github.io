# softraster

A small CPU triangle rasterizer in C++17 with tile-based multithreading.
Standard library only: no graphics API, no model files, no third-party code.

![preview](preview.png)

## What it does

1. **Vertex stage** – model/view/projection transform, perspective divide, viewport mapping.
2. **Triangle setup** – back-face culling by signed screen area, bounding box, and binning
   into 64x64 pixel tiles.
3. **Rasterization** – edge functions stepped incrementally per pixel, z-buffer depth test,
   perspective-correct interpolation of normals and world position.
4. **Shading** – per-pixel Blinn-Phong.
5. **Threading** – worker threads claim whole tiles from one atomic counter. Tiles cover
   disjoint pixels, so no locks are needed, and each tile processes triangles in submission
   order, so the image is bit-identical for any thread count.

All of it is in `src/softraster.hpp` (about 280 lines). `src/main.cpp` builds the demo scene
and runs the benchmark.

## Build and run

```
g++ -std=c++17 -O2 -pthread src/main.cpp -o softraster
g++ -std=c++17 -O2 -pthread tests/test.cpp -o softraster_tests
```

MSVC (Developer Command Prompt): `cl /std:c++17 /O2 /EHsc src\main.cpp /Fe:softraster.exe`.
CMake also works: `cmake -B build && cmake --build build --config Release`.

```
softraster                  # writes out.bmp
softraster --bench          # timing table at 1, 2, 4, ... threads
softraster_tests            # prints "all tests passed"
```

Options: `--width --height --grid N --seg S --frames F --threads T --out FILE`.

## Tests

`tests/test.cpp` checks projection and look-at math, pixel coverage of a known triangle,
back-face culling, depth-test order independence, no holes along a shared edge, and that
1, 2, 3 and 8 threads produce the same image checksum.

## Benchmark

Method: the same 30 animated frames are rendered for each thread count after two warm-up
frames; the table reports the median frame. "setup" is the single-threaded stage (1-2 above),
"raster" is the parallel stage (3-4). The checksum column must match across rows.

Reference run (default scene, 1280x720, 331,776 triangles per frame; 2-vCPU Intel Xeon
2.1 GHz cloud VM, g++ 13.3 -O2, Linux). Numbers depend on the machine: rerun
`softraster --bench` on your own hardware before quoting them.

| threads | setup ms | raster ms | total ms | raster speedup | total speedup | checksum |
|--:|--:|--:|--:|--:|--:|:--|
| 1 | 7.98 | 25.42 | 33.40 | 1.00x | 1.00x | 66aa1af91342a7b7 |
| 2 | 7.93 | 13.21 | 21.14 | 1.92x | 1.58x | 66aa1af91342a7b7 |

## Known limits

- No near-plane clipping: a triangle that touches the near plane is dropped.
- No top-left fill rule: pixels exactly on a shared edge can be shaded twice (harmless for
  opaque geometry with a depth test).
- The setup stage is single-threaded, so it caps total speedup (Amdahl's law).
- Threads are created per frame instead of using a persistent pool.
- Normals assume rotation plus uniform scale; no textures, no anti-aliasing.

## Next steps

Parallelize the vertex stage, keep a persistent thread pool, add SIMD edge evaluation,
near-plane clipping, and a WebAssembly build for an in-browser demo.

## References

The pipeline follows standard texts: Dmitry Sokolov's *tinyrenderer* course, Fabian
Giesen's "Optimizing the basic rasterizer" series, and Scratchapixel's rasterization
chapter. The code here was written for this project and does not copy from them.

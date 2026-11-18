# tests

- `node tests/loaders.test.mjs` – ply / splat parsing, covariance, half floats, SH layout
- `tests/sorttest.html` – open in a WebGPU browser (served over http); compares the GPU radix sort
  against the CPU counting sort for sizes 1 … 1,000,003 and prints the number of mismatches

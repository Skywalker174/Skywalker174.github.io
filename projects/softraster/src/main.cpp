// Demo scene + benchmark driver for softraster.
//   softraster                      render one frame to out.bmp
//   softraster --bench              time the same frames at 1, 2, 4, ... threads
// Options: --width W --height H --grid N --seg S --frames F --out FILE --threads T
#include <cstdlib>
#include <cstring>
#include <string>
#include "softraster.hpp"
using namespace sr;

struct Options {
  int width = 1280, height = 720, grid = 6, seg = 96, frames = 30, threads = 0;
  bool bench = false;
  std::string out = "out.bmp";
};

// grid x grid tori, each with its own colour and spin, viewed from above.
static std::vector<Instance> buildScene(const Mesh& torus, int grid, float time) {
  static const Vec3 palette[] = {{0.29f, 0.90f, 0.73f}, {0.84f, 0.50f, 0.32f},
                                 {0.38f, 0.50f, 0.55f}, {0.90f, 0.75f, 0.45f},
                                 {0.96f, 0.94f, 0.85f}};
  std::vector<Instance> scene;
  for (int i = 0; i < grid; i++)
    for (int j = 0; j < grid; j++) {
      int k = i * grid + j;
      Vec3 at{(i - (grid - 1) * 0.5f) * 2.6f, 0, (j - (grid - 1) * 0.5f) * 2.6f};
      Mat4 model = translate(at) * rotateY(time * 0.7f + k) * rotateX(time + k * 0.37f);
      scene.push_back({&torus, model, palette[k % 5]});
    }
  return scene;
}

int main(int argc, char** argv) {
  Options o;
  for (int i = 1; i < argc; i++) {
    auto is = [&](const char* name) { return !std::strcmp(argv[i], name); };
    auto num = [&] { return i + 1 < argc ? std::atoi(argv[++i]) : 0; };
    if (is("--bench")) o.bench = true;
    else if (is("--width")) o.width = num();
    else if (is("--height")) o.height = num();
    else if (is("--grid")) o.grid = num();
    else if (is("--seg")) o.seg = num();
    else if (is("--frames")) o.frames = num();
    else if (is("--threads")) o.threads = num();
    else if (is("--out") && i + 1 < argc) o.out = argv[++i];
    else { std::printf("unknown option %s\n", argv[i]); return 1; }
  }
  int hw = std::max(1u, std::thread::hardware_concurrency());
  if (o.threads <= 0) o.threads = hw;

  Mesh torus = makeTorus(1.0f, 0.42f, o.seg, o.seg / 2);
  Framebuffer fb(o.width, o.height);
  Renderer renderer;
  float span = o.grid * 2.6f;
  renderer.eye = {span * 0.62f, span * 0.85f, span * 1.08f};
  Mat4 view = lookAt(renderer.eye, {0, 0, 0}, {0, 1, 0});
  Mat4 proj = perspective(0.75f, float(o.width) / o.height, 0.1f, 200.0f);
  const uint32_t background = 0x1d2a2b;

  if (!o.bench) {
    fb.clear(background);
    Stats s = renderer.draw(fb, buildScene(torus, o.grid, 0.6f), view, proj, o.threads);
    std::printf("%dx%d, %zu triangles in, %zu after culling, %d threads\n", o.width, o.height,
                s.trisIn, s.trisBinned, o.threads);
    std::printf("setup %.2f ms, raster %.2f ms, checksum %016llx\n", s.setupMs, s.rasterMs,
                (unsigned long long)fb.checksum());
    if (!fb.writeBMP(o.out.c_str())) { std::printf("cannot write %s\n", o.out.c_str()); return 1; }
    std::printf("wrote %s\n", o.out.c_str());
    return 0;
  }

  // Benchmark: identical frames for every thread count; report the median frame.
  std::vector<int> counts;
  for (int t = 1; t < hw; t *= 2) counts.push_back(t);
  counts.push_back(hw);
  std::printf("%dx%d, grid %d, %zu triangles/frame, %d frames, %d hardware threads\n\n",
              o.width, o.height, o.grid, torus.idx.size() / 3 * o.grid * o.grid, o.frames, hw);
  std::printf("| threads | setup ms | raster ms | total ms | raster speedup | total speedup | checksum |\n");
  std::printf("|--:|--:|--:|--:|--:|--:|:--|\n");
  double baseRaster = 0, baseTotal = 0;
  for (int threads : counts) {
    std::vector<double> setup, raster;
    uint64_t sum = 0;
    for (int f = -2; f < o.frames; f++) {  // two warm-up frames are not recorded
      fb.clear(background);
      Stats s = renderer.draw(fb, buildScene(torus, o.grid, std::max(f, 0) * 0.05f), view, proj, threads);
      if (f < 0) continue;
      setup.push_back(s.setupMs); raster.push_back(s.rasterMs);
      sum ^= fb.checksum() + f;
    }
    auto median = [](std::vector<double> v) { std::sort(v.begin(), v.end()); return v[v.size() / 2]; };
    double ms = median(setup), mr = median(raster);
    if (threads == 1) { baseRaster = mr; baseTotal = ms + mr; }
    std::printf("| %d | %.2f | %.2f | %.2f | %.2fx | %.2fx | %016llx |\n", threads, ms, mr, ms + mr,
                baseRaster / mr, baseTotal / (ms + mr), (unsigned long long)sum);
  }
  return 0;
}

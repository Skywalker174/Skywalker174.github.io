// Dependency-free tests. Build and run: see README. Exit code 0 means all passed.
#include "../src/softraster.hpp"
using namespace sr;

static int failures = 0;
#define CHECK(cond) do { if (!(cond)) { std::printf("FAIL line %d: %s\n", __LINE__, #cond); failures++; } } while (0)

// One mesh made of loose triangles; identity transforms put it straight into NDC.
static Mesh triangles(std::initializer_list<Vec3> points) {
  Mesh m;
  for (Vec3 p : points) { m.idx.push_back(uint32_t(m.pos.size())); m.pos.push_back(p); m.nrm.push_back({0, 0, 1}); }
  return m;
}
static size_t covered(const Framebuffer& fb) {
  size_t n = 0;
  for (float d : fb.depth) n += d < 1.0f;
  return n;
}

int main() {
  Mat4 identity;
  Renderer r;

  // 1. Math: a point on the view axis lands in the centre; near/far map to -1/+1.
  {
    Mat4 proj = perspective(1.0f, 1.0f, 1.0f, 10.0f);
    Vec4 nearPoint = proj * Vec4{0, 0, -1, 1}, farPoint = proj * Vec4{0, 0, -10, 1};
    CHECK(std::fabs(nearPoint.z / nearPoint.w + 1) < 1e-5f);
    CHECK(std::fabs(farPoint.z / farPoint.w - 1) < 1e-4f);
    Vec4 v = lookAt({0, 0, 5}, {0, 0, 0}, {0, 1, 0}) * Vec4{0, 0, 0, 1};
    CHECK(std::fabs(v.x) < 1e-6f && std::fabs(v.y) < 1e-6f && std::fabs(v.z + 5) < 1e-5f);
  }
  // 2. Coverage: a triangle over the lower-left half of the screen fills ~half the pixels.
  {
    Framebuffer fb(128, 128); fb.clear(0);
    Mesh m = triangles({{-1, -1, 0}, {1, -1, 0}, {-1, 1, 0}});
    r.draw(fb, {{&m, identity, {1, 1, 1}}}, identity, identity, 1);
    double ratio = double(covered(fb)) / (128 * 128);
    CHECK(ratio > 0.49 && ratio < 0.51);
  }
  // 3. Back-face culling: the same triangle with clockwise winding draws nothing.
  {
    Framebuffer fb(64, 64); fb.clear(0);
    Mesh m = triangles({{-1, -1, 0}, {-1, 1, 0}, {1, -1, 0}});
    r.draw(fb, {{&m, identity, {1, 1, 1}}}, identity, identity, 1);
    CHECK(covered(fb) == 0);
  }
  // 4. Depth test: the nearer triangle wins regardless of submission order.
  {
    Mesh nearTri = triangles({{-1, -1, -0.5f}, {1, -1, -0.5f}, {-1, 1, -0.5f}});
    Mesh farTri = triangles({{-1, -1, 0.5f}, {1, -1, 0.5f}, {-1, 1, 0.5f}});
    Instance red{&nearTri, identity, {1, 0, 0}}, blue{&farTri, identity, {0, 0, 1}};
    Framebuffer a(64, 64), b(64, 64); a.clear(0); b.clear(0);
    r.draw(a, {red, blue}, identity, identity, 1);
    r.draw(b, {blue, red}, identity, identity, 1);
    CHECK(a.checksum() == b.checksum());
    uint32_t pixel = a.color[size_t(48) * 64 + 8];  // well inside both triangles
    CHECK((pixel >> 16) > (pixel & 255));           // red (near) is on top
  }
  // 5. Shared edge: two triangles forming a full-screen quad leave no holes.
  {
    Framebuffer fb(100, 60); fb.clear(0);
    Mesh m = triangles({{-1, -1, 0}, {1, -1, 0}, {-1, 1, 0}, {1, -1, 0}, {1, 1, 0}, {-1, 1, 0}});
    r.draw(fb, {{&m, identity, {1, 1, 1}}}, identity, identity, 1);
    CHECK(covered(fb) == size_t(100 * 60));
  }
  // 6. Determinism: the multithreaded image is bit-identical to the single-threaded one.
  {
    Mesh torus = makeTorus(1.0f, 0.42f, 48, 24);
    std::vector<Instance> scene;
    for (int i = 0; i < 9; i++)
      scene.push_back({&torus, translate({(i % 3 - 1) * 2.2f, 0, (i / 3 - 1) * 2.2f}) * rotateX(i * 0.5f),
                       {0.3f + 0.07f * i, 0.8f, 0.6f}});
    r.eye = {4, 6, 8};
    Mat4 view = lookAt(r.eye, {0, 0, 0}, {0, 1, 0}), proj = perspective(0.8f, 320.0f / 200, 0.1f, 100);
    uint64_t reference = 0;
    for (int threads : {1, 2, 3, 8}) {
      Framebuffer fb(320, 200); fb.clear(0);
      Stats s = r.draw(fb, scene, view, proj, threads);
      CHECK(s.trisBinned > 0 && s.trisBinned < s.trisIn);  // some drawn, back faces culled
      if (threads == 1) reference = fb.checksum(); else CHECK(fb.checksum() == reference);
    }
  }
  std::printf(failures ? "%d check(s) FAILED\n" : "all tests passed\n", failures);
  return failures ? 1 : 0;
}

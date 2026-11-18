// softraster: a small CPU triangle rasterizer with tile-based multithreading.
// C++17, standard library only. Read top to bottom: math -> mesh -> renderer.
#pragma once
#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <thread>
#include <vector>

namespace sr {

// ---------------------------------------------------------------- math
struct Vec3 { float x = 0, y = 0, z = 0; };
inline Vec3 operator+(Vec3 a, Vec3 b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
inline Vec3 operator-(Vec3 a, Vec3 b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
inline Vec3 operator*(Vec3 a, float s) { return {a.x * s, a.y * s, a.z * s}; }
inline float dot(Vec3 a, Vec3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
inline Vec3 cross(Vec3 a, Vec3 b) {
  return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x};
}
inline Vec3 normalize(Vec3 a) {
  float len = std::sqrt(dot(a, a));
  return len > 0 ? a * (1.0f / len) : a;
}
struct Vec4 { float x = 0, y = 0, z = 0, w = 1; };

// Row-major 4x4 matrix; vectors are columns, so transforms compose as P * V * M.
struct Mat4 {
  float m[4][4] = {{1, 0, 0, 0}, {0, 1, 0, 0}, {0, 0, 1, 0}, {0, 0, 0, 1}};
};
inline Mat4 operator*(const Mat4& a, const Mat4& b) {
  Mat4 r;
  for (int i = 0; i < 4; i++)
    for (int j = 0; j < 4; j++) {
      r.m[i][j] = 0;
      for (int k = 0; k < 4; k++) r.m[i][j] += a.m[i][k] * b.m[k][j];
    }
  return r;
}
inline Vec4 operator*(const Mat4& a, Vec4 v) {
  return {a.m[0][0] * v.x + a.m[0][1] * v.y + a.m[0][2] * v.z + a.m[0][3] * v.w,
          a.m[1][0] * v.x + a.m[1][1] * v.y + a.m[1][2] * v.z + a.m[1][3] * v.w,
          a.m[2][0] * v.x + a.m[2][1] * v.y + a.m[2][2] * v.z + a.m[2][3] * v.w,
          a.m[3][0] * v.x + a.m[3][1] * v.y + a.m[3][2] * v.z + a.m[3][3] * v.w};
}
inline Mat4 translate(Vec3 t) {
  Mat4 r; r.m[0][3] = t.x; r.m[1][3] = t.y; r.m[2][3] = t.z; return r;
}
inline Mat4 rotateX(float a) {
  Mat4 r; float c = std::cos(a), s = std::sin(a);
  r.m[1][1] = c; r.m[1][2] = -s; r.m[2][1] = s; r.m[2][2] = c; return r;
}
inline Mat4 rotateY(float a) {
  Mat4 r; float c = std::cos(a), s = std::sin(a);
  r.m[0][0] = c; r.m[0][2] = s; r.m[2][0] = -s; r.m[2][2] = c; return r;
}
// Right-handed view space looking down -Z; NDC depth in [-1, 1] (OpenGL convention).
inline Mat4 perspective(float fovY, float aspect, float zNear, float zFar) {
  Mat4 r; float f = 1.0f / std::tan(fovY * 0.5f);
  r.m[0][0] = f / aspect; r.m[1][1] = f;
  r.m[2][2] = (zFar + zNear) / (zNear - zFar);
  r.m[2][3] = 2 * zFar * zNear / (zNear - zFar);
  r.m[3][2] = -1; r.m[3][3] = 0;
  return r;
}
inline Mat4 lookAt(Vec3 eye, Vec3 at, Vec3 up) {
  Vec3 f = normalize(at - eye), s = normalize(cross(f, up)), u = cross(s, f);
  Mat4 r;
  r.m[0][0] = s.x;  r.m[0][1] = s.y;  r.m[0][2] = s.z;  r.m[0][3] = -dot(s, eye);
  r.m[1][0] = u.x;  r.m[1][1] = u.y;  r.m[1][2] = u.z;  r.m[1][3] = -dot(u, eye);
  r.m[2][0] = -f.x; r.m[2][1] = -f.y; r.m[2][2] = -f.z; r.m[2][3] = dot(f, eye);
  return r;
}

// ---------------------------------------------------------------- mesh
struct Mesh {
  std::vector<Vec3> pos, nrm;
  std::vector<uint32_t> idx;  // 3 per triangle, counter-clockwise seen from outside
};
// Procedural torus, so the project needs no model files.
inline Mesh makeTorus(float R, float r, int segU, int segV) {
  const float TAU = 6.28318530718f;
  Mesh mesh;
  for (int i = 0; i < segU; i++)
    for (int j = 0; j < segV; j++) {
      float u = TAU * i / segU, v = TAU * j / segV;
      float cu = std::cos(u), su = std::sin(u), cv = std::cos(v), sv = std::sin(v);
      mesh.pos.push_back({(R + r * cv) * cu, r * sv, (R + r * cv) * su});
      mesh.nrm.push_back({cv * cu, sv, cv * su});
    }
  for (int i = 0; i < segU; i++)
    for (int j = 0; j < segV; j++) {
      uint32_t a = i * segV + j, b = ((i + 1) % segU) * segV + j;
      uint32_t c = ((i + 1) % segU) * segV + (j + 1) % segV, d = i * segV + (j + 1) % segV;
      mesh.idx.insert(mesh.idx.end(), {a, d, c, a, c, b});
    }
  return mesh;
}
struct Instance { const Mesh* mesh; Mat4 model; Vec3 color; };

// ---------------------------------------------------------------- framebuffer
struct Framebuffer {
  int w = 0, h = 0;
  std::vector<uint32_t> color;  // 0x00RRGGBB
  std::vector<float> depth;     // 0 = near plane, 1 = far plane
  Framebuffer(int w_, int h_) : w(w_), h(h_), color(size_t(w_) * h_), depth(size_t(w_) * h_) {}
  void clear(uint32_t c) {
    std::fill(color.begin(), color.end(), c);
    std::fill(depth.begin(), depth.end(), 1.0f);
  }
  // FNV-1a hash of the colour buffer: lets tests compare whole images cheaply.
  uint64_t checksum() const {
    uint64_t hash = 1469598103934665603ull;
    for (uint32_t c : color) { hash ^= c; hash *= 1099511628211ull; }
    return hash;
  }
  bool writeBMP(const char* path) const {
    FILE* f = std::fopen(path, "wb");
    if (!f) return false;
    int row = (w * 3 + 3) & ~3, size = 54 + row * h;
    unsigned char head[54] = {'B', 'M'};
    auto put = [&](int at, int v) { for (int i = 0; i < 4; i++) head[at + i] = (v >> (8 * i)) & 255; };
    put(2, size); put(10, 54); put(14, 40); put(18, w); put(22, h);
    head[26] = 1; head[28] = 24; put(34, row * h);
    std::fwrite(head, 1, 54, f);
    std::vector<unsigned char> line(row);
    for (int y = h - 1; y >= 0; y--) {  // BMP rows are stored bottom-up, pixels as BGR
      for (int x = 0; x < w; x++) {
        uint32_t c = color[size_t(y) * w + x];
        line[x * 3] = c & 255; line[x * 3 + 1] = (c >> 8) & 255; line[x * 3 + 2] = (c >> 16) & 255;
      }
      std::fwrite(line.data(), 1, row, f);
    }
    std::fclose(f);
    return true;
  }
};

// ---------------------------------------------------------------- renderer
struct Stats {
  double setupMs = 0;   // vertex transform + triangle setup + binning (single thread)
  double rasterMs = 0;  // per-tile rasterization and shading (parallel)
  size_t trisIn = 0, trisBinned = 0;
};

class Renderer {
 public:
  static constexpr int TILE = 64;
  Vec3 eye{0, 0, 5};
  Vec3 lightDir = normalize({0.4f, 0.8f, 0.5f});  // direction towards the light

  Stats draw(Framebuffer& fb, const std::vector<Instance>& scene,
             const Mat4& view, const Mat4& proj, int threads) {
    using clock = std::chrono::steady_clock;
    auto t0 = clock::now();
    Stats stats;
    int tilesX = (fb.w + TILE - 1) / TILE, tilesY = (fb.h + TILE - 1) / TILE;
    tris_.clear();
    bins_.resize(size_t(tilesX) * tilesY);
    for (auto& bin : bins_) bin.clear();

    // Stage 1 (single thread): transform vertices, set up triangles, bin them to tiles.
    Mat4 viewProj = proj * view;
    for (const Instance& inst : scene) {
      const Mesh& mesh = *inst.mesh;
      Mat4 mvp = viewProj * inst.model;
      verts_.resize(mesh.pos.size());
      for (size_t i = 0; i < mesh.pos.size(); i++) {
        Vec3 p = mesh.pos[i], n = mesh.nrm[i];
        Vec4 clip = mvp * Vec4{p.x, p.y, p.z, 1};
        Vec4 world = inst.model * Vec4{p.x, p.y, p.z, 1};
        // Normals use the model matrix directly: valid for rotation + uniform scale.
        Vec4 wn = inst.model * Vec4{n.x, n.y, n.z, 0};
        Vert& v = verts_[i];
        v.clipW = clip.w;
        if (clip.w <= 1e-4f) continue;  // behind the camera; triangle is rejected below
        float invW = 1.0f / clip.w;
        v.x = (clip.x * invW * 0.5f + 0.5f) * fb.w;
        v.y = (1.0f - (clip.y * invW * 0.5f + 0.5f)) * fb.h;  // screen Y points down
        v.z = clip.z * invW * 0.5f + 0.5f;
        v.invW = invW;
        // Attributes are stored divided by w so they interpolate linearly in screen space.
        v.nOverW = Vec3{wn.x, wn.y, wn.z} * invW;
        v.pOverW = Vec3{world.x, world.y, world.z} * invW;
      }
      for (size_t i = 0; i + 2 < mesh.idx.size(); i += 3) {
        stats.trisIn++;
        const Vert& a = verts_[mesh.idx[i]];
        const Vert& b = verts_[mesh.idx[i + 1]];
        const Vert& c = verts_[mesh.idx[i + 2]];
        // Simplification: no near-plane clipping; a triangle touching it is dropped.
        if (a.clipW <= 1e-4f || b.clipW <= 1e-4f || c.clipW <= 1e-4f) continue;
        float area = edge(a, b, c.x, c.y);
        if (area <= 0) continue;  // back-face (or degenerate) in screen space
        int minX = std::max(0, int(std::floor(std::min({a.x, b.x, c.x}))));
        int minY = std::max(0, int(std::floor(std::min({a.y, b.y, c.y}))));
        int maxX = std::min(fb.w - 1, int(std::ceil(std::max({a.x, b.x, c.x}))));
        int maxY = std::min(fb.h - 1, int(std::ceil(std::max({a.y, b.y, c.y}))));
        if (minX > maxX || minY > maxY) continue;                       // off screen
        if (std::max({a.z, b.z, c.z}) < 0 || std::min({a.z, b.z, c.z}) > 1) continue;
        uint32_t id = uint32_t(tris_.size());
        tris_.push_back({{a, b, c}, inst.color, 1.0f / area, minX, minY, maxX, maxY});
        // Triangles are appended in submission order, so every tile sees them in the
        // same order no matter how many threads run later.
        for (int ty = minY / TILE; ty <= maxY / TILE; ty++)
          for (int tx = minX / TILE; tx <= maxX / TILE; tx++)
            bins_[size_t(ty) * tilesX + tx].push_back(id);
      }
    }
    stats.trisBinned = tris_.size();
    auto t1 = clock::now();

    // Stage 2 (parallel): each worker claims whole tiles from an atomic counter.
    // Tiles cover disjoint pixels, so colour/depth writes need no locks.
    std::atomic<int> next{0};
    int tileCount = int(bins_.size());
    auto worker = [&] {
      for (;;) {
        int t = next.fetch_add(1, std::memory_order_relaxed);
        if (t >= tileCount) break;
        rasterTile(fb, t % tilesX, t / tilesX, bins_[t]);
      }
    };
    std::vector<std::thread> pool;
    for (int i = 1; i < threads; i++) pool.emplace_back(worker);
    worker();
    for (auto& th : pool) th.join();
    auto t2 = clock::now();

    stats.setupMs = std::chrono::duration<double, std::milli>(t1 - t0).count();
    stats.rasterMs = std::chrono::duration<double, std::milli>(t2 - t1).count();
    return stats;
  }

 private:
  struct Vert { float x, y, z, invW, clipW; Vec3 nOverW, pOverW; };
  struct Tri { Vert v[3]; Vec3 color; float invArea; int minX, minY, maxX, maxY; };
  std::vector<Vert> verts_;
  std::vector<Tri> tris_;
  std::vector<std::vector<uint32_t>> bins_;

  // Signed area of (a, b, p) times two; > 0 when p is on the inner side of edge a->b.
  static float edge(const Vert& a, const Vert& b, float px, float py) {
    return (b.y - a.y) * (px - a.x) - (b.x - a.x) * (py - a.y);
  }

  void rasterTile(Framebuffer& fb, int tx, int ty, const std::vector<uint32_t>& ids) const {
    int tileX0 = tx * TILE, tileY0 = ty * TILE;
    int tileX1 = std::min(fb.w, tileX0 + TILE) - 1, tileY1 = std::min(fb.h, tileY0 + TILE) - 1;
    for (uint32_t id : ids) {
      const Tri& t = tris_[id];
      const Vert &a = t.v[0], &b = t.v[1], &c = t.v[2];
      int x0 = std::max(t.minX, tileX0), x1 = std::min(t.maxX, tileX1);
      int y0 = std::max(t.minY, tileY0), y1 = std::min(t.maxY, tileY1);
      // Edge functions are linear, so stepping one pixel in x adds a constant.
      float stepA = c.y - b.y, stepB = a.y - c.y, stepC = b.y - a.y;
      for (int y = y0; y <= y1; y++) {
        float px = x0 + 0.5f, py = y + 0.5f;  // sample at pixel centres
        // Barycentric weights (unnormalised): each is the sub-triangle opposite a vertex.
        float wa = edge(b, c, px, py), wb = edge(c, a, px, py), wc = edge(a, b, px, py);
        size_t at = size_t(y) * fb.w + x0;
        for (int x = x0; x <= x1; x++, at++, wa += stepA, wb += stepB, wc += stepC) {
          if (wa < 0 || wb < 0 || wc < 0) continue;
          float ba = wa * t.invArea, bb = wb * t.invArea, bc = wc * t.invArea;
          float z = ba * a.z + bb * b.z + bc * c.z;
          if (z < 0 || z >= fb.depth[at]) continue;  // depth test (and near/far reject)
          fb.depth[at] = z;
          // Perspective-correct interpolation: interpolate attr/w and 1/w, then divide.
          float w = 1.0f / (ba * a.invW + bb * b.invW + bc * c.invW);
          Vec3 n = normalize((a.nOverW * ba + b.nOverW * bb + c.nOverW * bc) * w);
          Vec3 p = (a.pOverW * ba + b.pOverW * bb + c.pOverW * bc) * w;
          fb.color[at] = shade(n, p, t.color);
        }
      }
    }
  }

  // Blinn-Phong: ambient + diffuse + a white specular highlight.
  uint32_t shade(Vec3 n, Vec3 p, Vec3 base) const {
    Vec3 viewDir = normalize(eye - p), half = normalize(lightDir + viewDir);
    float diffuse = std::max(0.0f, dot(n, lightDir));
    float spec = std::pow(std::max(0.0f, dot(n, half)), 32.0f) * 0.35f;
    auto channel = [&](float c) {
      float v = c * (0.18f + 0.82f * diffuse) + spec;
      return uint32_t(std::min(1.0f, v) * 255.0f + 0.5f);
    };
    return channel(base.x) << 16 | channel(base.y) << 8 | channel(base.z);
  }
};

}  // namespace sr

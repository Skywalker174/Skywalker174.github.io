# Sample Run 174

A two-player co-op puzzle game drawn with WebGPU, set in the Field Lab from the home page.
UNIT 174 (the seal) and its survey drone collect every crystal sample and return to the hatch.

![preview](preview.png)

The two bodies are deliberately different, so neither can finish a level alone:

| | Seal | Drone |
|---|---|---|
| Moves by | walking and jumping (about 2 tiles) | flying freely |
| Passes | static fields | grates |
| Special | heavy enough for floor plates | unfolds into a platform the seal can stand on |

The platform runs on a battery: about 6 s unfolded, 3 s to refill. Shutters stay open only
while the seal holds a plate. A gap in the floor is a pit.

Controls: seal on A / D / W, drone on the arrow keys with Space to fold or unfold, R restarts.
On a phone one pad drives the active body and the Seal/Drone button switches.

## Run

```
python -m http.server 4174 --bind 127.0.0.1
# http://127.0.0.1:4174/projects/sample-run/      add ?level=2 to start at a level
```

Needs a browser with WebGPU (current Chrome, Edge or Safari).

## How it is built

| File | Role |
|---|---|
| `levels.js` | Three levels as plain text, with a legend at the top. |
| `game.js` | Rules and physics. No DOM or GPU code, so Node can run it. |
| `render.js` | WebGPU renderer: two pipelines, one uniform buffer, no textures. |
| `main.js` | Keyboard and touch input, fixed-step loop, HUD. |

**Physics.** Fixed 120 Hz step. Bodies are resolved one axis at a time against the tile
grid; each tile type can be solid for one body and open for the other. The unfolded drone
is one extra rectangle in the seal's collision pass.

**Rendering.** Every tile and object is one instance of a single quad (one draw call).
The fragment shader draws each shape from signed-distance functions, including the seal
and the drone. No image files are loaded.

**Particles.** A static vertex buffer holds one random seed per particle and is written
once. The vertex shader derives each particle's age from the clock and its position from
a 16-sample history of the emitter stored in the uniform buffer, so the CPU never updates
individual particles (second draw call).

## Tests

```
node --test tests/sample-run.test.mjs
```

Twelve tests: level format, seal movement and jump height, drone flight, grate and field
rules, standing on the platform and battery drain, plates and shutters, pits. A scripted
player then finishes all three levels with the real physics, and the same scripts with
one body removed fail, which shows each level needs both.

Rendering is checked visually. `?offscreen=1` renders to a texture and
`window.sampleRun.snapshot()` returns the pixels, for headless browsers that cannot
present a WebGPU canvas.

## Known limits

- Three short levels; no sound.
- Touch play drives one body at a time.
- No fallback when WebGPU is missing.

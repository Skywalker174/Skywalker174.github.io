# Ember & Frost

A two-character co-op puzzle platformer drawn with WebGPU. Original characters, levels
and code; it replaces the earlier `FinalProject/` course build.

![preview](preview.png)

- **Ember** walks on lava and melts ice walls. Water kills it.
- **Frost** walks on water and freezes it into a bridge for about five seconds. Lava kills it.
- Acid kills both. Pressure plates hold a gate open, so levels 3 and 4 need both characters.

Controls: Ember uses the arrow keys, Frost uses W A D, R restarts. On a phone, one set of
buttons drives the active character and the name button switches between them.

## Run

Serve the repository root and open `projects/ember-frost/`:

```
python -m http.server 4174 --bind 127.0.0.1
# http://127.0.0.1:4174/projects/ember-frost/      add ?level=3 to start at a level
```

Needs a browser with WebGPU (current Chrome, Edge or Safari).

## How it is built

| File | Role |
|---|---|
| `levels.js` | Four levels as plain text, with a legend at the top. |
| `game.js` | Rules and physics. No DOM or GPU code, so Node can run it. |
| `render.js` | WebGPU renderer: two pipelines, one uniform buffer, no textures. |
| `main.js` | Keyboard and touch input, fixed-step loop, HUD. |

**Physics.** Fixed 120 Hz step, so behaviour does not depend on frame rate. Movement is
resolved one axis at a time against the tile grid. Jumps have a short input buffer, a
short grace period after leaving a ledge, and variable height.

**Rendering.** Every tile and object is one instance of a single quad (one draw call).
The fragment shader draws each shape procedurally: animated liquid surfaces, ice streaks,
the flame and crystal characters. Nothing is loaded from image files.

**Particles.** A static vertex buffer holds one random seed per particle and is written
once. The vertex shader derives each particle's age from the clock and its seed, and its
origin from a 16-sample history of the character's position stored in the uniform buffer.
The CPU never updates individual particles (second draw call, additive blending).

## Tests

```
node --test tests/ember-frost.test.mjs
```

Twelve tests: level format, wall and floor collision, jump height, each hazard rule,
freezing and thawing, ice melting, plate and gate logic. A waypoint bot then finishes all
four levels with the real physics, and confirms levels 3 and 4 cannot be finished alone.

Rendering is checked visually. `?offscreen=1` renders to a texture instead of the canvas
and `window.emberFrost.snapshot()` returns the pixels, for headless browsers that cannot
present a WebGPU canvas.

## Known limits

- Levels are single-corridor layouts: no slopes, moving platforms or vertical sections.
- No sound.
- Touch play controls one character at a time.
- No WebGL or 2D fallback when WebGPU is missing.

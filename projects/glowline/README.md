# Glowline

A two-button light-trail arena game for the browser, drawn with WebGPU.

![preview](preview.png)

Every rider moves forward on its own and can only steer left or right. It leaves a solid
glowing trail. Touch a wall or any trail and you are out; the last rider alive takes the
round, and the first to five rounds wins the match.

- **Amber** steers with A / D, **Cyan** with the left / right arrows.
- Pressing both of your keys together (or W / up) makes a short **hop** that clears one
  trail. It needs 2.5 s to recharge; a faint ring around your rider shows when it is ready.
- Trails are laid with short random gaps, which open escape routes late in a round.
- Riders nobody controls are driven by the computer, so one person can play straight away.
  Cyan becomes a human the moment someone presses its keys. On a phone each player has two
  buttons in a bottom corner.

## Run

```
python -m http.server 4174 --bind 127.0.0.1
# http://127.0.0.1:4174/projects/glowline/     ?seed=7 replays the same spawns, ?demo=1 is all-computer
```

Needs a browser with WebGPU (current Chrome, Edge or Safari).

## How it is built

| File | Role |
|---|---|
| `game.js` | Rules, collision grid and the computer rider. No DOM or GPU code, so Node can run it. |
| `render.js` | WebGPU renderer: three small pipelines. |
| `main.js` | Keyboard and touch input, fixed-step loop, HUD. |

**Simulation.** Fixed 120 Hz step. Trails are stamped into a 320x180 grid that stores
the owner and the tick of each cell, so a collision test is one array lookup, and a rider
can ignore the trail it laid in the last 0.3 s. All riders move and are tested before any
new trail is stamped, so the result does not depend on rider order. Random numbers come
from one seeded generator: the same seed and inputs replay the same match.

**Computer rider.** Each step it traces three paths (left, straight, right) through the
grid for 22 units and takes the one that stays clear longest, with a bonus for keeping
its previous choice so it does not flip-flop. It hops when all three are short. It is
meant to be beatable.

**Rendering.** Trails are never redrawn. Each frame only the new segments are drawn, as
rounded capsules, into a texture that is kept for the whole round, so frame cost does not
grow as the arena fills. A second pass draws the arena: background grid, that texture, and
a glow made by sampling it in two rings around each pixel. Rider dots and hop rings are a
third, additive pipeline.

## Tests

```
node --test tests/glowline.test.mjs
```

Nine tests: countdown and speed, wall and trail collisions, the own-trail grace period,
circling into your own trail, hop and cooldown, trail gaps, determinism from the seed,
how long a computer rider survives alone, and a full computer-only match that must end
with a champion.

Rendering is checked visually. `?offscreen=1` renders to a texture and
`window.glowline.snapshot()` returns the pixels, for headless browsers that cannot
present a WebGPU canvas.

## Known limits

- No sound. Two human players at most (the third rider is always the computer).
- The glow is a fixed-radius sample pattern, not a full blur, so its edge is visible up close.
- No fallback when WebGPU is missing.

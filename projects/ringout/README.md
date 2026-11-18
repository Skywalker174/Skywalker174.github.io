# Ringout

A bumper-brawl arena game for the browser, drawn with WebGPU. Knock the other pucks off a
platform that keeps shrinking.

![preview](preview.png)

- Move freely; **dash** is your attack. For a moment after a dash your hits are much
  stronger and you barely recoil.
- Every hit raises the victim's **damage %**, and damage multiplies how far the next hit
  throws them, so rounds accelerate and comebacks are possible.
- The platform starts shrinking after five seconds. Last puck on it takes the round;
  first to five rounds wins the match.
- **Amber**: W A S D, Space or F to dash. **Cyan**: arrow keys, Enter or / to dash.
  Anyone not controlled by a person is played by the computer, so one visitor can play
  straight away, and Cyan becomes human as soon as someone presses its keys.
- On a phone: drag on the left half to steer, tap Dash on the right (one player).

## Run

```
python -m http.server 4174 --bind 127.0.0.1
# http://127.0.0.1:4174/projects/ringout/     ?seed=7 replays the same spawns, ?demo=1 is all-computer
```

Needs a browser with WebGPU (current Chrome, Edge or Safari).

## How it is built

| File | Role |
|---|---|
| `game.js` | Rules, physics and the computer player. No DOM or GPU code, so Node can run it. |
| `render.js` | WebGPU renderer: four small pipelines. |
| `main.js` | Keyboard and touch input, fixed-step loop, HUD. |

**Simulation.** Fixed 120 Hz step with exponential drag, so top speed and feel do not
depend on frame rate. Puck collisions separate the pair, then throw each one back by the
closing speed scaled by its own damage and the other's attack. Random numbers come from
one seeded generator, so the same seed and inputs replay the same match. Dash presses are
latched until the next physics step, so a quick tap between two frames is never lost.

**Computer player.** It steers home when it is near the edge or sliding outward, otherwise
chases the nearest rival with a slightly wrong aim, and dashes when the dash would push
that rival toward the edge.

**Rendering.** Motion trails live in a texture that is dimmed a little each frame and
then receives only that frame's movement of each puck. One full-arena pass draws the
void, the platform (its radius is a uniform) and that texture with a glow. Pucks,
shockwave rings and lights are one instanced draw. Hits and ring-outs come from the
simulation as events and drive the rings and screen shake.

## Tests

```
node --test tests/ringout.test.mjs
```

Nine tests: countdown, acceleration and top speed, dash and cooldown, knockback, the
damage and dash multipliers, ring-outs and scoring, platform shrinking, determinism from
the seed, a computer player staying on the shrinking platform, and a full computer-only
match that must end with a champion in short rounds.

Rendering is checked visually. `?offscreen=1` renders to a texture and
`window.ringout.snapshot()` returns the pixels, for headless browsers that cannot
present a WebGPU canvas.

## Known limits

- No sound. Two human players at most; touch controls are for one player.
- No fallback when WebGPU is missing.

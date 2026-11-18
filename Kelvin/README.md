# Kelvin & Celsius

A two player co-op puzzle game on a thermal sandbox. Everything is written from scratch with WebGPU + WGSL, no engine.

Ember heats, Frost chills, and the world reacts: water freezes, boils into steam and rains back down,
lava cools into stone, ice melts and drains away. You solve each level by changing the terrain for each other.

## Run it

Any static server works (modules + WebGPU need http, not file://):

```
python -m http.server 8000
```

then open `http://localhost:8000/Kelvin/` in a recent Chrome / Edge.

## Controls

| | move | jump | power |
|---|---|---|---|
| Ember | A / D | W | S (heat) |
| Frost | ← / → | ↑ | ↓ (chill) |

R restart · Esc pause · M mute · gamepads work too (button 0 jump, button 2 power)

## How it works

- **Sandbox sim (`src/sim.js`)**: every tile is 8x8 cells, each cell has a material and a temperature, all in GPU storage buffers.
  Each tick runs a few compute passes:
  - *move*: Margolus 2x2 blocks (no write conflicts), heavier stuff falls, liquids spread, steam rises lazily
  - *heat*: diffusion between neighbours with per material conductivity, the two spirits as heat/cold sources,
    then phase changes (water ⇄ ice, water ⇄ steam, lava → basalt), springs and drains
- **Physics (`src/game.js`)**: fixed 120 Hz step. The CPU gets a copy of the material grid back every tick
  (async map, a few frames behind) and collides the players against it, with step-up, swimming,
  steam updraft, coyote time, jump buffering and variable jump height.
- **Rendering (`src/render.js`, `src/shaders.js`)**: one full screen pass draws the grid straight from the storage buffers
  (smooth fluid edges, rock depth shading, heat haze / frost tint from the temperature field), instanced SDF sprites for the
  spirits / rift / sparks, GPU particles (compute updated), up to 32 dynamic point lights, HDR target + bloom + ACES tonemap.

## Tests

`tests/harness.html` runs a level with scripted input against the real GPU sim, no main loop.
`tests/scripts/level*.json` are play-throughs that finish each level.

# Event Horizon

A browser-based optics exhibit using WebGL 2 and GLSL. Run the portfolio's
local HTTP server and open /projects/event-horizon/. No asset downloads or
third-party libraries are needed.

## Controls

Drag to orbit; scroll to zoom. When the canvas has keyboard focus, use arrow
keys to orbit and +/- to zoom. Change inclination and light bending directly
with the sliders. At 0% bending, rays travel in straight lines; compare the
disk profile with the lensed image at 100%. Pause freezes the animation without
disabling the controls. Motion starts paused if reduced motion is requested.

## Rendering notes

A fullscreen triangle launches one fragment shader invocation per render pixel.
The shader marches each camera ray through a simplified central bending field,
takes shorter steps near the center, and accumulates emission whenever the ray
crosses the disk plane. The disk and star field are generated procedurally.
Ray steps and internal pixel count are capped, with a lower budget for coarse
pointers. Hidden pages and settled paused views do not render continuously.

This is an artistic approximation: the field, emissivity and directional
brightness are chosen for visual readability. It does not solve relativistic
geodesics or predict the appearance of a specific black hole.

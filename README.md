# Titus’s Room / FIELD LAB 174

A static bilingual portfolio with a text homepage by default. `/#explore` opens the optional Three.js room and `/#index` opens the text index. No build step is required.

## Preview

Run `python -m http.server 4174 --bind 127.0.0.1` from this directory and open http://127.0.0.1:4174/. GitHub Pages can serve these files directly.

## Experience and controls

- Follow project links on the homepage. Enter 3D loads Three.js and the interactive package. The corner menu returns home. Use `?lang=en` or `?lang=zh` to override browser language.
- In 3D, drag right or swipe upward to peel the seal. Partial progress remains attached after release. Flaps stay locked until the full sticker is detached. A Finish peeling button appears only after visible progress; keyboard Enter/Space also provides assistance.
- WASD / arrows move UNIT 174. E uses a nearby object. R resets the character.
- Click or tap objects and crystals to interact directly from anywhere in the room. Touch screens also offer the left joystick and contextual button.
- The camera preserves a diagonal room composition and uses dedicated shots for objects.
- Five slender, faceted octahedral crystal markers with soft bobbing and brightness changes identify the computer, research hand, controller, workbench and backpack.
- Chair and bed provide sit / stand and sleep / wake interactions. Sitting is optional for computer access.
- FIELD OS opens Resume.pdf, About Me and Reach Me, with direct GitHub / LinkedIn links.
- The corner menu contains Index, About and Resume. `/#index` provides direct project links and graphics settings.

The Google Form is created only when Reach Me opens, and removed when the window closes. Phones receive a direct form link. Resume opens through explicit view / download links; PDFs are not fetched at startup. WebGL failure and disabled JavaScript expose the index.

## Implementation

- `assets/field-lab/world.js`: original procedural geometry, package animation, fixed camera, object shots, character poses and controls.
- `assets/field-lab/room-math.js`: collision sliding and joystick normalization.
- `assets/field-lab/app.js`: factual content, FIELD OS, lazy contact window and routing.
- `assets/field-lab/lab.css`: minimal HUD, windows and accessible index.
- `assets/field-lab/vendor/`: locally hosted Three.js 0.180.0 with MIT license.

Run `node --test tests/*.test.mjs` for movement, proximity and peel-lock checks.

## Rendering budget

The room uses instanced static geometry, a shared sign atlas, simple flat Lambert materials and five instanced unlit crystals. One hemisphere light and one directional light illuminate the scene. On phones the renderer skips MSAA, caps DPR at 1.75 (auto quality can drop it to 1) and hides the dust particles. There are no dynamic shadows, post-processing passes, model downloads, remote fonts or CDNs. A small graphics experiment screen updates at 6 Hz. The unified Projects monitor contains Kelvin & Celsius, WebGPU Learning Projects and Virtual Art Gallery. A text selector switches one active project view, with no demo loaded at startup.

DPR is capped at 1.5 on desktop and 1 on touch / weaker devices. Automatic quality reduces DPR toward 0.8 when sustained frame times exceed the budget. Light mode is available in Index. Rendering pauses behind the menu/index, hidden tabs and settled exhibit shots. Reduced motion simplifies the camera reveal and removes character / dust motion. Manual peeling still follows input and never bypasses the seal lock. Crystal markers retain slow, small bobbing and brightness changes so their interaction cue stays visible.

Visual and structural references: Henry Heffernan, Messenger by Abeto and Bruno Simon. All room, character, marker and package geometry is original.

Existing WebGPU experiments, Sign2Sign links, PDFs and robot video remain available. Hardware and systems descriptions use verified existing content; no unprovided ESP32, FPGA or networking projects are claimed. Columbia education is listed as M.S. Computer Engineering, Columbia University · expected December 2027, and B.S. Computer Science & Engineering, Bucknell University · 2026.

Interaction zones follow each object's reachable side. Prompt hysteresis avoids flickering between adjacent objects. Crystal tap targets stay at least 48 by 62 CSS pixels on touch screens, independent of render resolution.

The paper uses one 32-segment mesh driven by a normalized peel value, without physics. Normal opening lasts 1.35 seconds after a brief sticker detachment. Fast full swipes are rate-limited to at least 1.5 seconds of visible peeling.

Movement input above 3% exits sitting / sleeping and continues walking. The bedside lamp toggles its shade emission and an opaque warm light pool without additional lights. After unsealing, flaps open over 1.35 seconds, then the camera follows a eased spherical path into the room over 2.1 seconds.

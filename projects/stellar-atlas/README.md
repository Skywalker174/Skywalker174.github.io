# Stellar Atlas

Fly from a schematic Milky Way into the Solar System and down to a live Earth.
Three.js (the site's local copy), no other runtime requests.

- **Galaxy**: a barred spiral built from ~70k points (32k on phones) with four
  logarithmic arms. The marker is roughly where the Sun sits, about 26,000 light
  years from the center.
- **Solar System**: planet directions come from the JPL approximate orbital elements
  (Table 1, 1800–2050) for the chosen date. Ring radii and planet sizes are not to
  scale. Click a planet label to focus on it. The card shows live distances from the
  Sun and from Earth, how long sunlight takes to reach it, its year and its diameter.
- **Earth**: rotation uses approximate Greenwich mean sidereal time and lighting uses
  the Earth–Sun vector, so the day–night line matches the clock. The card shows
  the sub-solar point, the place where the Sun is straight overhead right now.
  Clouds are a static texture, not live weather.

## Moving around

Drag to look around (with inertia). Scroll, pinch, the +/− buttons or the +/- keys
zoom. Keep zooming past the limit to fly to the next scale. Pushing in from the
planet overview first lands on Earth, and pushing again dives to the globe. A single
fast flick never skips a scale: the switch needs sustained overscroll, and input is
locked briefly after each flight. The breadcrumb at the top jumps straight to any
scale. `#system` and `#earth` in the URL open those scales directly.

The time dock (Solar System and Earth) plays forward or backward from 1 hour/s up to
10 years/s, pauses, and returns to live UTC. Playback stops at 1800 and 2050, the
range of the JPL elements.

- JPL approximate positions: https://ssd.jpl.nasa.gov/planets/approx_pos.html
- USNO sidereal time: https://aa.usno.navy.mil/faq/GAST

## Image credits

Earth Day Map and Earth Clouds by Solar System Scope:
https://cdn.solarsystemscope.com/textures/

Licensed under Creative Commons Attribution 4.0 International:
https://creativecommons.org/licenses/by/4.0/

The day map is unchanged; the cloud image was resized and converted to grayscale.

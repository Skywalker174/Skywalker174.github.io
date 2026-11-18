import * as T from '../../assets/field-lab/vendor/three.module.min.js';
import { planetPosition, earthSpin, earthSunDirection } from './ephemeris.js';
import { createTimeline } from './timeline.js';

const $ = id => document.getElementById(id);
const canvas = $('view');
const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const motion = !matchMedia('(prefers-reduced-motion: reduce)').matches;
const phone = matchMedia('(max-width: 720px)').matches || matchMedia('(pointer: coarse)').matches;

try { launch(); } catch (error) {
  console.error(error);
  $('fallback').hidden = false;
  $('go').hidden = true;
  document.querySelector('.zoom').hidden = true;
}

function launch() {
  const renderer = new T.WebGLRenderer({ canvas, antialias: !phone, powerPreference: 'high-performance' });
  renderer.setClearColor(0x05070e);
  const camera = new T.PerspectiveCamera(45, 1, .01, 4000);
  const scenes = [new T.Scene(), new T.Scene(), new T.Scene()];
  const sphere = new T.SphereGeometry(1, 64, 40);
  let seed = 174;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const gauss = () => { let u = 0; for (let i = 0; i < 4; i++) u += rand(); return (u - 2) * 1.7; };

  // ---------- point clouds (stars) ----------
  const pointMats = [];
  function points(parent, n, make, fixed = false) {
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const s = make(i);
      pos.set(s.p, i * 3); col.set(s.c, i * 3); size[i] = s.s;
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setAttribute('color', new T.BufferAttribute(col, 3));
    g.setAttribute('aSize', new T.BufferAttribute(size, 1));
    const m = new T.ShaderMaterial({
      uniforms: { uScale: { value: 1 }, uMax: { value: 8 } },
      defines: fixed ? { FIXED: '' } : {},
      vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      vertexShader: `attribute float aSize; uniform float uScale; uniform float uMax; varying vec3 vC; varying float vA;
        void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p;
          #ifdef FIXED
          float s = aSize * uScale;
          #else
          float s = aSize * uScale / max(.001, -p.z);
          #endif
          gl_PointSize = clamp(s, 1., uMax); vA = clamp(s * s, .05, 1.) * clamp(2.2 / s, .25, 1.) * .8; vC = color; }`,
      fragmentShader: `varying vec3 vC; varying float vA;
        void main(){ float r = length(gl_PointCoord - .5); float a = smoothstep(.5, .05, r); gl_FragColor = vec4(vC, a * vA); }`,
    });
    m.userData.fixed = fixed;
    pointMats.push(m);
    const p = new T.Points(g, m);
    p.frustumCulled = false;
    parent.add(p);
    return p;
  }

  // far background stars, shared look in every scene
  for (const sc of scenes) {
    points(sc, phone ? 1800 : 3500, () => {
      const z = rand() * 2 - 1, a = rand() * TAU, s = Math.sqrt(1 - z * z), b = .25 + Math.pow(rand(), 3) * .75;
      const warm = rand();
      return { p: [s * Math.cos(a) * 1500, z * 1500, s * Math.sin(a) * 1500], c: [b * (.8 + warm * .2), b * .88, b * (1 - warm * .2)], s: .7 + rand() * 1.4 };
    }, true);
  }

  // ---------- galaxy: bar + four log spiral arms ----------
  // 1 unit ~ 3,300 light years, disk radius ~15 units (~50k ly), sun at ~8 units (~26k ly)
  const galaxy = new T.Group();
  scenes[0].add(galaxy);
  const PITCH = 1 / Math.tan(13 * Math.PI / 180);
  const armAngle = (arm, r) => arm * TAU / 4 + Math.log(r / 2) * PITCH * .5;
  const nGal = phone ? 32000 : 70000;
  points(galaxy, nGal, i => {
    const k = i / nGal;
    if (k < .14) {
      // bar / bulge
      const x = gauss() * 1.9, z = gauss() * .75, y = gauss() * .45, b = .4 + rand() * .6;
      const c = Math.cos(.45), s = Math.sin(.45);
      return { p: [x * c - z * s, y, x * s + z * c], c: [b * .55, b * .45, b * .32], s: .06 + rand() * .05 };
    }
    if (k < .3) {
      // smooth disk
      const r = -Math.log(1 - rand() * .97) * 4.2, a = rand() * TAU, b = .12 + rand() * .3;
      return { p: [r * Math.cos(a), gauss() * .22, r * Math.sin(a)], c: [b * .9, b * .9, b], s: .05 + rand() * .04 };
    }
    const arm = i % 4, major = arm % 2 === 0;
    const r = 2 + Math.pow(rand(), major ? .9 : 1.15) * 13;
    const spread = (major ? .32 : .26) * (1.2 - r / 20);
    const a = armAngle(arm, r) + gauss() * spread;
    const rr = r + gauss() * .25;
    const hii = rand() < .025;
    const b = (major ? .35 : .25) + rand() * .6;
    const c = hii ? [1, .45, .62] : rand() < .5 ? [b * .72, b * .82, b] : [b, b * .96, b * .9];
    return { p: [rr * Math.cos(a), gauss() * (.12 + r * .008), rr * Math.sin(a)], c, s: hii ? .16 : .045 + rand() * .05 };
  });
  const glowTex = (inner, mid) => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, inner); gr.addColorStop(.3, mid); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return new T.CanvasTexture(c);
  };
  const sprite = (tex, s) => {
    const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
    sp.scale.set(s, s, 1);
    return sp;
  };
  galaxy.add(sprite(glowTex('rgba(255,214,160,.55)', 'rgba(255,170,90,.14)'), 8));
  // the sun sits on a minor spur between two arms
  const sunR = 8, sunA = armAngle(1, sunR) + .5;
  const home = new T.Vector3(sunR * Math.cos(sunA), 0, sunR * Math.sin(sunA));
  const homeMark = sprite(glowTex('rgba(170,255,245,1)', 'rgba(120,230,220,.35)'), .9);
  homeMark.position.copy(home);
  galaxy.add(homeMark);

  // ---------- solar system (orbits and sizes are not to scale) ----------
  const system = scenes[1];
  const sun = new T.Mesh(sphere, new T.MeshBasicMaterial({ color: 0xffc36e }));
  sun.scale.setScalar(.7);
  system.add(sun, sprite(glowTex('rgba(255,200,120,.95)', 'rgba(255,140,50,.35)'), 5.2), sprite(glowTex('rgba(255,170,80,.25)', 'rgba(255,120,40,.06)'), 14));
  system.add(new T.PointLight(0xfff1dc, 3.2, 0, 0), new T.AmbientLight(0x8090b0, .18));
  const PLANETS = [
    ['Mercury', 1.25, .12, 0x9c8c7b, 87.97, 4879],
    ['Venus', 2, .2, 0xe9c48a, 224.7, 12104],
    ['Earth', 3, .22, 0x3f86c6, 365.26, 12756],
    ['Mars', 4, .16, 0xcf6a4d, 686.98, 6792],
    ['Jupiter', 5.9, .52, 0xd2ab86, 4332.6, 142984],
    ['Saturn', 7.6, .44, 0xe4cd98, 10759, 120536],
    ['Uranus', 9.3, .3, 0x9fd6dc, 30687, 51118],
    ['Neptune', 11, .29, 0x5a7fd6, 60190, 49528],
  ];
  const planets = PLANETS.map(([name, radius, size, color, period, km], index) => {
    const ring = [];
    for (let j = 0; j <= 160; j++) { const a = j / 160 * TAU; ring.push(new T.Vector3(radius * Math.cos(a), 0, radius * Math.sin(a))); }
    const orbit = new T.Line(new T.BufferGeometry().setFromPoints(ring), new T.LineBasicMaterial({ color: 0x5470a0, transparent: true, opacity: .28 }));
    system.add(orbit);
    const mesh = new T.Mesh(sphere, new T.MeshStandardMaterial({ color, roughness: .9, metalness: 0 }));
    mesh.scale.setScalar(size);
    system.add(mesh);
    if (name === 'Saturn') {
      const rg = new T.RingGeometry(1.3, 2.2, 96);
      const rm = new T.Mesh(rg, new T.MeshBasicMaterial({ color: 0xd9be8f, side: T.DoubleSide, transparent: true, opacity: .55 }));
      rm.rotation.x = -Math.PI / 2 + .47;
      mesh.add(rm);
    }
    return { name, radius, size, index, mesh, orbit, period, km };
  });
  const earthPlanet = planets[2];

  // ---------- earth ----------
  const globe = scenes[2];
  const earthMat = new T.MeshStandardMaterial({ color: 0x2f6aa0, roughness: .92, metalness: 0 });
  const earth = new T.Mesh(sphere, earthMat);
  const clouds = new T.Mesh(sphere, new T.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: .7, depthWrite: false, roughness: 1 }));
  clouds.scale.setScalar(1.008); clouds.visible = false;
  const sunDirU = { value: new T.Vector3(1, 0, 0) };
  const atmo = new T.Mesh(sphere, new T.ShaderMaterial({
    uniforms: { uSun: sunDirU },
    transparent: true, side: T.BackSide, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vW;
      void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz);
        vW = normalize((modelMatrix * vec4(position, 0.)).xyz); gl_Position = projectionMatrix * p; }`,
    fragmentShader: `uniform vec3 uSun; varying vec3 vN; varying vec3 vV; varying vec3 vW;
      void main(){ float rim = pow(1. - abs(dot(vN, vV)), 2.6);
        float day = smoothstep(-.35, .45, dot(vW, uSun));
        gl_FragColor = vec4(vec3(.25, .55, 1.) * rim * (.12 + 1.1 * day), 1.); }`,
  }));
  atmo.scale.setScalar(1.06);
  const daylight = new T.DirectionalLight(0xfff3e0, 2.6);
  globe.add(earth, clouds, atmo, daylight, new T.AmbientLight(0x6080c0, .045));

  let loadedEarth = false, loadedClouds = false;
  const loadEarth = () => {
    if (loadedEarth) return; loadedEarth = true;
    new T.TextureLoader().load('./earth.jpg', tex => {
      tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
      for (const m of [earthMat, earthPlanet.mesh.material]) { m.color.set(0xffffff); m.map = tex; m.needsUpdate = true; }
      need();
    }, undefined, () => { loadedEarth = false; });
  };
  const loadClouds = () => {
    if (loadedClouds) return; loadedClouds = true;
    new T.TextureLoader().load('./clouds.jpg', tex => { clouds.material.alphaMap = tex; clouds.material.needsUpdate = true; clouds.visible = true; need(); }, undefined, () => { loadedClouds = false; });
  };

  // ---------- stages ----------
  const STAGES = [
    { chapter: '01 / GALACTIC SCALE', title: 'Milky Way', fit: phone ? 14 : 16.5, min: 5, max: 70, elev: .62, az: .5,
      desc: 'A schematic barred spiral built from 70,000 points. The glowing marker is roughly where the Sun sits.',
      go: 'Enter the Solar System ↘' },
    { chapter: '02 / PLANETARY SCALE', title: 'Solar System', fit: 12, min: 2.5, max: 45, elev: .78, az: .3,
      desc: 'Planet directions come from JPL orbital elements for the chosen date. Orbits and sizes are not to scale.',
      go: 'Approach Earth ↘' },
    { chapter: '03 / SURFACE SCALE', title: 'Earth', fit: 1.55, min: 1.22, max: 7, elev: .2, az: 0,
      desc: 'Rotation and the day–night line follow the clock below. Clouds are a static image, not live weather.' },
  ];
  const autoOrbit = [true, false, false];
  let stage = 0, focus = -1;
  const view = { az: .5, elev: .62, dist: 40, target: new T.Vector3() };
  const goal = { dist: 40, target: new T.Vector3() };
  let vAz = 0, vEl = 0;
  const timeline = createTimeline();
  let flight = null, lockUntil = 0, pressure = 0, lastZoom = 0;
  let frameWanted = true, lastDraw = 0, last = 0;
  const need = () => { frameWanted = true; };

  // available screen box (the card covers part of it on phones)
  function layout() {
    const w = innerWidth, h = innerHeight;
    const top = phone ? 96 : 64;
    const card = $('card').getBoundingClientRect();
    const bottom = phone ? h - card.top + 8 : 24;
    return { w, h, top, bottom, avail: Math.max(120, h - top - bottom) };
  }
  function fitDist(r) {
    const L = layout();
    const tv = Math.tan(camera.fov * Math.PI / 360);
    const th = tv * L.w / L.h;
    const t = Math.min(tv * L.avail / L.h, th * (phone ? .96 : .8));
    return r / t;
  }
  const baseDist = () => focus >= 0 ? fitDist(planets[focus].size * (planets[focus].name === 'Saturn' ? 4 : 2.4)) : fitDist(STAGES[stage].fit);
  const minDist = () => focus >= 0 ? planets[focus].size * 3 : stage === 2 ? STAGES[2].min : fitDist(STAGES[stage].min);
  const maxDist = () => stage === 2 ? STAGES[2].max : fitDist(STAGES[stage].max);

  function setStage(next, how = 'cut') {
    stage = next; focus = -1;
    const s = STAGES[stage];
    view.elev = s.elev; view.az = s.az; vAz = vEl = 0;
    if (stage === 2) {
      // face the day side a bit off the sub-solar point
      const [x, , z] = earthSunDirection(timeline.read().date);
      view.az = Math.atan2(x, z) + .7;
    }
    goal.target.set(0, 0, 0);
    goal.dist = baseDist();
    if (how === 'cut') { view.target.copy(goal.target); view.dist = goal.dist; }
    if (stage > 0) loadEarth();
    if (stage === 2) loadClouds();
    camera.near = stage === 2 ? .005 : .02;
    camera.updateProjectionMatrix();
    buildLabels();
    updateUI();
    const tag = ['', '#system', '#earth'][stage];
    if (location.hash !== tag) history.replaceState(null, '', tag || location.pathname + location.search);
    need();
  }

  // fly to a neighbouring scale: dive into the marker, cut, arrive from far
  function travel(to) {
    if (flight || to === stage || to < 0 || to > 2) return;
    if (!motion) { setStage(to); return; }
    const kind = Math.abs(to - stage) > 1 ? 'cut' : to > stage ? 'in' : 'out';
    flight = { from: stage, to, kind, t: 0, dur: kind === 'cut' ? .8 : 1.6, switched: false,
      d0: view.dist, t0: view.target.clone() };
    document.body.classList.add('flying');
    need();
  }
  const focusPoint = st => st === 0 ? home.clone() : earthPlanet.mesh.position.clone();

  function stepFlight(dt) {
    const f = flight;
    f.t = Math.min(1, f.t + dt / f.dur);
    const p = f.t;
    let dip;
    if (f.kind === 'cut') {
      dip = Math.sin(Math.PI * p);
      if (p >= .5 && !f.switched) { f.switched = true; setStage(f.to); }
    } else if (p < .5) {
      const q = ease(p / .5);
      if (f.kind === 'in') {
        const fp = focusPoint(f.from);
        view.target.lerpVectors(f.t0, fp, q);
        const end = f.from === 0 ? .25 : earthPlanet.size * 1.4;
        view.dist = f.d0 * Math.pow(end / f.d0, q);
      } else {
        view.dist = f.d0 * Math.pow(4, q);
      }
      dip = Math.max(0, (p - .3) / .2);
    } else {
      if (!f.switched) {
        f.switched = true;
        setStage(f.to, 'fly');
        if (f.kind === 'in') { f.a = baseDist() * 6; f.ta = new T.Vector3(); }
        else { f.a = f.to === 0 ? .3 : earthPlanet.size * 1.5; f.ta = focusPoint(f.to); }
        f.b = baseDist();
      }
      const q = ease((p - .5) / .5);
      view.dist = f.a * Math.pow(f.b / f.a, q);
      view.target.lerpVectors(f.ta, goal.target, q);
      dip = Math.max(0, 1 - (p - .5) / .22);
    }
    $('dip').style.opacity = String(dip * .92);
    if (p >= 1) {
      flight = null;
      $('dip').style.opacity = '0';
      document.body.classList.remove('flying');
      goal.dist = view.dist; view.target.copy(goal.target);
      lockUntil = performance.now() + 700;
      pressure = 0;
      updateUI();
    }
  }

  // ---------- zoom with an overscroll "pressure" so one flick can't skip a scale ----------
  function zoomBy(k) {
    if (flight) return;
    const now = performance.now();
    if (now - lastZoom > 260) pressure = 0;
    lastZoom = now;
    const lo = minDist(), hi = maxDist();
    const next = goal.dist * Math.exp(k);
    if (k < 0 && next <= lo) {
      goal.dist = lo;
      pressure += -k;
      if (pressure > .55 && now > lockUntil) {
        // from the planet overview, the first push lands on earth, the next one dives
        if (stage === 1 && focus !== 2) { select(2); pressure = 0; lockUntil = now + 600; }
        else if (stage < 2) travel(stage + 1);
      }
    } else if (k > 0 && next >= hi) {
      goal.dist = hi;
      pressure += k;
      if (pressure > .55 && stage > 0 && now > lockUntil) travel(stage - 1);
    } else {
      pressure = 0;
      goal.dist = next;
      // zooming well out of a planet lets go of it
      if (focus >= 0 && goal.dist > fitDist(STAGES[1].fit) * .5) select(-1);
    }
    hideHelp();
    need();
  }

  // ---------- picking a planet ----------
  function select(i) {
    focus = i;
    for (const p of planets) {
      p.orbit.material.opacity = p.index === i ? .75 : .28;
      p.orbit.material.color.set(p.index === i ? 0x8de7e0 : 0x5470a0);
    }
    if (i >= 0) goal.dist = baseDist();
    else { goal.target.set(0, 0, 0); goal.dist = fitDist(STAGES[1].fit); }
    updateUI();
    need();
  }

  // ---------- labels ----------
  const labelBox = $('labels');
  let labels = [];
  function buildLabels() {
    labelBox.innerHTML = '';
    labels = [];
    const add = (text, where, onClick, cls = '', r = () => 0) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'tag ' + cls; b.textContent = text; b.hidden = true;
      b.addEventListener('click', e => { e.stopPropagation(); onClick?.(); });
      labelBox.appendChild(b);
      labels.push({ el: b, where, r });
    };
    if (stage === 0) {
      add('Sun · you are here', () => home, () => travel(1), 'home');
      add('Galactic center · Sgr A*', () => new T.Vector3(0, 0, 0), null, 'dim');
    } else if (stage === 1) {
      add('Sun', () => new T.Vector3(0, .8, 0), () => select(-1), 'dim');
      for (const p of planets) add(p.name, () => p.mesh.position, () => p.index === focus && p.index === 2 ? travel(2) : select(p.index), p.index === 2 ? 'home' : '', () => p.size * (p.name === 'Saturn' ? 2.2 : 1.1));
    } else {
      add('Sun overhead', () => sunDirU.value.clone().multiplyScalar(1.01), null, 'dim');
    }
  }
  const proj = new T.Vector3(), camDir = new T.Vector3(), camRight = new T.Vector3(), tmp = new T.Vector3();
  function placeLabels() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    camRight.setFromMatrixColumn(camera.matrixWorld, 0);
    for (const l of labels) {
      const wp = l.where();
      proj.copy(tmp.copy(wp).addScaledVector(camRight, l.r())).project(camera);
      let ok = proj.z < 1 && Math.abs(proj.x) < 1.02 && Math.abs(proj.y) < 1.02;
      if (stage === 2) { camDir.copy(camera.position).normalize(); ok = ok && camDir.dot(wp) / wp.length() > .15; }
      l.el.hidden = !ok;
      if (!ok) continue;
      // keep the tag on screen
      const x = Math.min((proj.x + 1) / 2 * w, w - l.el.offsetWidth - 16), y = (1 - proj.y) / 2 * h;
      l.el.style.transform = `translate(${Math.round(x - 4)}px, ${Math.round(y)}px) translateY(-50%)`;
    }
    labels.forEach((l, i) => l.el.classList.toggle('on', stage === 1 && i - 1 === focus));
  }

  // ---------- card ----------
  const fmtDate = ms => new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  const deg = (v, pos, neg) => `${Math.abs(v).toFixed(1)}°${v >= 0 ? pos : neg}`;
  const PERIOD = d => d < 1000 ? `${Math.round(d)} days` : `${(d / 365.25).toFixed(1)} years`;
  function facts(rows) {
    $('facts').innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  }
  let factsT = 0;
  function updateFacts(date) {
    if (stage === 0) {
      facts([['Diameter', '≈ 100,000 ly'], ['Stars', '100–400 billion'], ['Sun to center', '≈ 26,000 ly'], ['One galactic orbit', '≈ 230 million yr']]);
    } else if (stage === 1 && focus < 0) {
      const e = planetPosition(2, date);
      facts([['Date', fmtDate(date)], ['Earth–Sun', Math.hypot(...e).toFixed(4) + ' AU'], ['Shown', 'directions true · distances not']]);
    } else if (stage === 1) {
      const p = planets[focus], P = planetPosition(focus, date), E = planetPosition(2, date);
      const rs = Math.hypot(...P);
      const rows = [['From the Sun', rs.toFixed(3) + ' AU'], ['Sunlight takes', (rs * 8.317).toFixed(1) + ' min']];
      if (focus !== 2) rows.push(['From Earth', Math.hypot(P[0] - E[0], P[1] - E[1], P[2] - E[2]).toFixed(3) + ' AU']);
      rows.push(['Year', PERIOD(p.period)], ['Diameter', p.km.toLocaleString('en-US') + ' km']);
      facts(rows);
    } else {
      // sub-solar point: declination and longitude where the sun is straight overhead
      const [x, y, z] = earthSunDirection(date);
      const l = Math.hypot(x, y, z);
      const dec = Math.asin(y / l) * 180 / Math.PI;
      const ra = Math.atan2(-z, x);
      let lon = (ra - earthSpin(date)) * 180 / Math.PI;
      lon = ((lon + 540) % 360) - 180;
      facts([['Sun overhead', `${deg(dec, 'N', 'S')}, ${deg(lon, 'E', 'W')}`], ['Time', fmtDate(date)], ['Earth–Sun', Math.hypot(...planetPosition(2, date)).toFixed(4) + ' AU']]);
    }
  }
  function updateUI() {
    const s = STAGES[stage];
    const planet = stage === 1 && focus >= 0 ? planets[focus] : null;
    $('chapter').textContent = planet ? '02 / PLANET ' + (focus + 1) : s.chapter;
    $('title').textContent = planet ? planet.name : s.title;
    $('desc').textContent = planet ? (focus === 2 ? 'Home. Click its label again, or zoom in, to fly down to the globe.' : 'Shown in its true direction from the Sun for the selected date.') : s.desc;
    const go = $('go'), up = $('back-up');
    go.hidden = stage === 2 || (planet && focus !== 2);
    go.textContent = planet ? 'Fly to Earth ↘' : s.go || '';
    up.hidden = stage === 0 && !planet;
    up.textContent = planet ? '← All planets' : '↖ Zoom out';
    document.querySelectorAll('[data-stage]').forEach(b => b.setAttribute('aria-current', String(+b.dataset.stage === stage)));
    $('dock').hidden = stage === 0;
    document.body.classList.toggle('has-dock', stage > 0);
    $('orbit').setAttribute('aria-pressed', String(autoOrbit[stage]));
    factsT = 0;
  }
  $('go').addEventListener('click', () => stage === 1 && focus === 2 ? travel(2) : travel(stage + 1));
  $('back-up').addEventListener('click', () => stage === 1 && focus >= 0 ? select(-1) : travel(stage - 1));
  document.querySelectorAll('[data-stage]').forEach(b => b.addEventListener('click', () => travel(+b.dataset.stage)));
  $('orbit').addEventListener('click', () => { autoOrbit[stage] = !autoOrbit[stage]; updateUI(); need(); });
  $('fold').addEventListener('click', () => { document.body.classList.toggle('folded'); $('fold').textContent = document.body.classList.contains('folded') ? '+' : '–'; need(); });
  if (phone) { document.body.classList.add('folded'); $('fold').textContent = '+'; }

  // ---------- time dock ----------
  let shownMode = '', shownSpeed = 0;
  function updateClock(state) {
    $('clock').textContent = fmtDate(state.date);
    $('clock').dateTime = new Date(state.date).toISOString();
    if (state.mode !== shownMode || state.speed !== shownSpeed) {
      shownMode = state.mode; shownSpeed = state.speed;
      $('mode').textContent = state.mode === 'live' ? 'LIVE' : state.mode === 'paused' ? 'PAUSED' : (state.mode === 'reverse' ? '◀ ' : '▶ ') + label(state.speed);
      for (const [id, m] of [['now', 'live'], ['pause', 'paused'], ['forward', 'forward'], ['reverse', 'reverse']]) $(id).setAttribute('aria-pressed', String(state.mode === m));
      document.querySelectorAll('[data-speed]').forEach(b => b.setAttribute('aria-pressed', String(state.mode !== 'live' && +b.dataset.speed === state.speed)));
      if ([...$('speed-pick').options].some(o => +o.value === state.speed)) $('speed-pick').value = String(state.speed);
    }
  }
  const label = s => ({ 60: '1 MIN/S', 3600: '1 H/S', 86400: '1 DAY/S', 864000: '10 DAYS/S', 8640000: '100 DAYS/S', 31557600: '1 YEAR/S', 315576000: '10 YEARS/S' })[s] || '×' + s;
  for (const [id, m] of [['forward', 'forward'], ['reverse', 'reverse'], ['pause', 'paused'], ['now', 'live']]) {
    $(id).addEventListener('click', () => { timeline.setMode(m); need(); });
  }
  function pickSpeed(v) {
    const st = timeline.read();
    timeline.setSpeed(v);
    if (st.mode === 'paused' || st.mode === 'reverse') timeline.setMode(st.mode === 'reverse' ? 'reverse' : 'forward');
    shownSpeed = -1;
    need();
  }
  document.querySelectorAll('[data-speed]').forEach(b => b.addEventListener('click', () => pickSpeed(+b.dataset.speed)));
  $('speed-pick').addEventListener('change', e => pickSpeed(+e.target.value));

  // ---------- input ----------
  const ptrs = new Map();
  let pinch = 0, moved = 0;
  const gap = () => { const [a, b] = ptrs.values(); return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    canvas.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pinch = gap(); moved = 0; vAz = vEl = 0;
    hideHelp();
  });
  canvas.addEventListener('pointermove', e => {
    const o = ptrs.get(e.pointerId); if (!o) return;
    const dx = e.clientX - o.x, dy = e.clientY - o.y;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (flight) return;
    if (ptrs.size > 1) { const g = gap(); if (pinch > 0 && g > 0) zoomBy(Math.log(pinch / g) * 1.2); pinch = g; return; }
    moved += Math.abs(dx) + Math.abs(dy);
    const s = stage === 2 ? .005 * Math.min(1, (view.dist - 1) / 1.2 + .25) : .006;
    vAz = -dx * s; vEl = dy * s;
    view.az += vAz; view.elev = clamp(view.elev + vEl, -1.35, 1.35);
    need();
  });
  const release = e => { ptrs.delete(e.pointerId); pinch = gap(); need(); };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('wheel', e => { e.preventDefault(); zoomBy(clamp(e.deltaY * (e.deltaMode === 1 ? .03 : .0015), -.3, .3)); }, { passive: false });
  canvas.addEventListener('keydown', e => {
    const k = { ArrowLeft: [.12, 0], ArrowRight: [-.12, 0], ArrowUp: [0, .1], ArrowDown: [0, -.1] }[e.key];
    if (k) { view.az += k[0]; view.elev = clamp(view.elev + k[1], -1.35, 1.35); }
    else if (e.key === '+' || e.key === '=') zoomBy(-.2);
    else if (e.key === '-') zoomBy(.2);
    else return;
    e.preventDefault(); need();
  });
  $('zoom-in').addEventListener('click', () => { zoomBy(-.35); });
  $('zoom-out').addEventListener('click', () => { zoomBy(.35); });
  let helpShown = true;
  function hideHelp() { if (helpShown) { helpShown = false; $('help').classList.add('gone'); } }
  document.addEventListener('visibilitychange', () => { last = 0; need(); });
  addEventListener('resize', () => { if (!flight) { goal.dist = clamp(baseDist(), minDist(), maxDist()); view.dist = goal.dist; } need(); });

  // ---------- frame ----------
  function draw(now) {
    requestAnimationFrame(draw);
    if (document.hidden) return;
    const dt = last ? Math.min(.05, (now - last) / 1000) : .016;
    last = now;

    const state = stage > 0 ? timeline.read(now) : null;
    const playing = state && (state.mode === 'forward' || state.mode === 'reverse');
    const spinning = autoOrbit[stage] && !ptrs.size && !flight;
    const settling = Math.abs(goal.dist - view.dist) > view.dist * 1e-3 || view.target.distanceToSquared(goal.target) > 1e-8 || Math.abs(vAz) + Math.abs(vEl) > 1e-5;
    const focusMoving = focus >= 0 && state && state.mode !== 'paused';
    // nothing moving: idle at ~1 fps so live time still ticks
    if (!frameWanted && !flight && !playing && !spinning && !settling && !focusMoving && now - lastDraw < 1000) return;
    frameWanted = false;
    lastDraw = now;

    if (flight) stepFlight(dt);
    else {
      const k = 1 - Math.exp(-dt * 7);
      view.dist += (goal.dist - view.dist) * k;
      view.target.lerp(goal.target, k);
      if (!ptrs.size) {
        // drag inertia
        view.az += vAz; view.elev = clamp(view.elev + vEl, -1.35, 1.35);
        const damp = Math.exp(-dt * 5);
        vAz *= damp; vEl *= damp;
      }
      if (spinning) view.az += dt * (stage === 0 ? .05 : .03);
    }

    // size + projection
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const ratio = Math.min(devicePixelRatio || 1, phone ? 1.5 : 2, Math.sqrt(2.4e6 / (w * h)));
    const W = Math.max(1, Math.floor(w * ratio)), H = Math.max(1, Math.floor(h * ratio));
    if (canvas.width !== W || canvas.height !== H) renderer.setSize(W, H, false);
    camera.aspect = w / h;
    camera.fov = w / h < .8 ? 55 : 45;
    // keep the subject centred in the space the card leaves free
    const L = layout();
    const cy = (L.top + (L.h - L.bottom)) / 2;
    camera.setViewOffset(w, h, 0, Math.round(h / 2 - cy), w, h);
    camera.updateProjectionMatrix();
    const focal = H / (2 * Math.tan(camera.fov * Math.PI / 360));
    for (const m of pointMats) { m.uniforms.uScale.value = m.userData.fixed ? ratio : focal; m.uniforms.uMax.value = 7 * ratio; }

    // world state from the clock
    if (state) {
      updateClock(state);
      if (stage === 1) {
        for (const p of planets) {
          const [x, y] = planetPosition(p.index, state.date);
          const a = Math.atan2(y, x);
          p.mesh.position.set(p.radius * Math.cos(a), 0, -p.radius * Math.sin(a));
          p.mesh.rotation.y += dt * .3;
        }
        if (focus >= 0 && !flight) goal.target.copy(planets[focus].mesh.position);
      }
      if (stage === 2) {
        earth.rotation.y = earthSpin(state.date);
        clouds.rotation.y = earth.rotation.y + .02;
        sunDirU.value.set(...earthSunDirection(state.date)).normalize();
        daylight.position.copy(sunDirU.value).multiplyScalar(10);
      }
    } else if (flight && flight.from === 1) {
      // earth keeps its place while we dive at it
    }

    const ce = Math.cos(view.elev);
    camera.position.set(
      view.target.x + view.dist * ce * Math.sin(view.az),
      view.target.y + view.dist * Math.sin(view.elev),
      view.target.z + view.dist * ce * Math.cos(view.az));
    camera.lookAt(view.target);
    camera.updateMatrixWorld();
    if (stage === 0) homeMark.scale.setScalar(.7 + .25 * Math.sin(now / 400));
    renderer.render(scenes[stage], camera);
    placeLabels();
    factsT -= dt;
    if (factsT <= 0) { factsT = .25; updateFacts(state ? state.date : Date.now()); }
  }

  const start = { '#system': 1, '#earth': 2 }[location.hash] ?? 0;
  setStage(start);
  requestAnimationFrame(draw);
  window.__atlas = { travel, select, zoomBy, get stage() { return stage; }, get focus() { return focus; }, get flying() { return !!flight; }, timeline };
}

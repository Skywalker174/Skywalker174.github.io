import { translate } from './locale.js';
import * as THREE from './vendor/three.module.min.js';

import {
  createPeelState,
  requestPeel,
  advancePeel,
  peelComplete
} from './peel-state.js?v=1';

import {
  moveWithCollisions,
  normalizeStick,
  nearbyInteraction,
  shouldLeaveRest
} from './room-math.js?v=3';


export function createRoom({
  container,
  openExhibit,
  onReady,
  onNearby,
  onStatus,
  onFailure,
  onQuality,
  onEntry,
  onSecondary,
  onPeel,
  onMoveIntent
}) {

  // Keep full room animations regardless of the operating system preference.
  const reduced = false;

  const coarse =
    matchMedia(
      '(pointer: coarse)'
    ).matches;

  const handheld = coarse || Math.min(innerWidth, innerHeight) < 650;

  const weak =
    (
      navigator.deviceMemory &&
      navigator.deviceMemory <= 4
    ) ||
    (
      navigator.hardwareConcurrency &&
      navigator.hardwareConcurrency <= 4
    );

  let quality = 'auto';
  // Phones: no MSAA, DPR capped at 1.75; auto quality may drop to 1 if frames stay slow.
  const autoDprFloor = Math.min(devicePixelRatio, handheld ? 1 : 1.25);

  let dpr =
    Math.min(
      devicePixelRatio,
      handheld ? (weak ? 1.25 : 1.75) : weak ? 1.25 : 1.5
    );


  const scene =
    new THREE.Scene();

  scene.background =
    new THREE.Color(
      '#d7d8cf'
    );


  const renderer =
    new THREE.WebGLRenderer({
      antialias: !handheld,
      powerPreference: 'low-power'
    });

  renderer.setPixelRatio(dpr);

  renderer.outputColorSpace =
    THREE.SRGBColorSpace;

  container.appendChild(
    renderer.domElement
  );


  // No shadow maps and no post-processing.
  // Contact patches and window light are geometry.

  scene.add(
    new THREE.HemisphereLight(
      0xfff7e6,
      0xa6a496,
      2.15
    )
  );

  const sunlight =
    new THREE.DirectionalLight(
      0xffe6be,
      1.7
    );

  sunlight.position.set(
    -4,
    8,
    2
  );

  scene.add(sunlight);


  const camera =
    new THREE.PerspectiveCamera(
      40,
      1,
      .075,
      120
    );


  const palette = {
    // Warm casework and paper; cooler textiles and enamel equipment.
    wall: '#dddccb',
    floor: '#c5ac85',
    wood: '#af8056',
    edge: '#706758',
    cream: '#e8dec4',
    dark: '#334740',
    green: '#728871',
    sage: '#a4b3a2',
    orange: '#cc7545',
    blue: '#627e86',
    rose: '#ad8978',
    paper: '#f1ebd8',
    yellow: '#d7b575',
    metal: '#77867e',
    ink: '#3b5149'
  };


  const materials =
    new Map();

  const batches =
    new Map();

  const unitBox =
    new THREE.BoxGeometry(
      1,
      1,
      1
    );

  const plane =
    new THREE.PlaneGeometry(
      1,
      1
    );

  const cylinders =
    new Map();

  const solids = [];

  const scratch =
    new THREE.Object3D();

  const textured = [];


  function mat(color) {
    color =
      palette[color] ||
      color;

    if (!materials.has(color)) {
      materials.set(
        color,
        new THREE.MeshLambertMaterial({
          color,
          flatShading: true
        })
      );
    }

    return materials.get(color);
  }


  function staticMesh(
    geometry,
    x,
    y,
    z,
    sx,
    sy,
    sz,
    color,
    rx = 0,
    ry = 0,
    rz = 0
  ) {
    scratch.position.set(
      x,
      y,
      z
    );

    scratch.rotation.set(
      rx,
      ry,
      rz
    );

    scratch.scale.set(
      sx,
      sy,
      sz
    );

    scratch.updateMatrix();

    const material =
      typeof color === 'string'
        ? mat(color)
        : color;

    const key =
      geometry.uuid +
      material.uuid;

    let batch =
      batches.get(key);

    if (!batch) {
      batch = {
        geometry,
        material,
        matrices: []
      };

      batches.set(
        key,
        batch
      );
    }

    batch.matrices.push(
      scratch.matrix.clone()
    );
  }


  function box(
    x,
    y,
    z,
    w,
    h,
    d,
    color,
    ry = 0,
    rz = 0
  ) {
    staticMesh(
      unitBox,
      x,
      y,
      z,
      w,
      h,
      d,
      color,
      0,
      ry,
      rz
    );
  }


  function cylinder(
    x,
    y,
    z,
    rt,
    rb,
    h,
    color,
    sides = 10,
    rx = 0,
    rz = 0
  ) {
    const key =
      `${rt},${rb},${h},${sides}`;

    if (!cylinders.has(key)) {
      cylinders.set(
        key,
        new THREE.CylinderGeometry(
          rt,
          rb,
          h,
          sides
        )
      );
    }

    staticMesh(
      cylinders.get(key),
      x,
      y,
      z,
      1,
      1,
      1,
      color,
      rx,
      0,
      rz
    );
  }


  function solid(
    x,
    y,
    z,
    w,
    h,
    d
  ) {
    const b = {
      minX: x - w / 2,
      maxX: x + w / 2,
      minY: y - h / 2,
      maxY: y + h / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2
    };

    solids.push(b);
  }


  let patchHeight =
    .023;


  function patch(
    x,
    z,
    w,
    d,
    color
  ) {
    patchHeight +=
      .001;

    box(
      x,
      patchHeight,
      z,
      w,
      .008,
      d,
      color
    );
  }


  const atlas =
    document.createElement(
      'canvas'
    );

  atlas.width =
    atlas.height =
      1024;

  const ctx =
    atlas.getContext('2d');


  const tiles = [
    [
      'FIELD OS',
      ['Resume', 'About Me', 'Reach Me'],
      '#213b34',
      '#e8dfc7'
    ],

    [
      'SIGN2SIGN',
      [
        'HAND SIGN RECOGNITION',
        'SVR 2024',
        'PAPER / POSTER / DEMO'
      ],
      '#e8dfc7',
      '#3c5750'
    ],

    [
      'FIELD NOTES',
      [
        ['2024', 'Sign2Sign'],
        ['2025', 'WebGPU'],
        ['25–26', 'CSCI 315'],
        ['2026', 'Columbia']
      ],
      '#e9e9d8',
      '#496855'
    ],

    [
      'BUCKNELL',
      [
        'TITUS / 174'
      ],
      '#b6734f',
      '#f5e6ca'
    ],

    [
      'PROJECTS',
      [
        'GAME / WEBGPU / GALLERY',
        'SELECT / EXPLORE'
      ],
      '#47646a',
      '#ebd9ac'
    ],

    [
      'RESEARCH',
      [
        '01    HAND TRACKING',
        '02    TRAINING DATA',
        '03    CLASSIFICATION'
      ],
      '#ece5cf',
      '#6d7660'
    ],

    [
      'SYSTEMS',
      [
        'PID   CPU   MEM',
        '174   03%   64M',
        'PROCESS / UPTIME'
      ],
      '#d8d4bc',
      '#425b50'
    ],

    [
      'FIELD LAB',
      [
        '174 / PERSONAL WORKSPACE'
      ],
      '#b69f7f',
      '#3a5651'
    ],

    [
      '174',
      [
        'FIELD LAB'
      ],
      '#d78452',
      '#fff0ce'
    ],

    [
      'NOTES',
      [
        'bind groups / pipelines',
        'buffer -> compute -> draw',
        '// check orientation'
      ],
      '#eee6ce',
      '#53695b'
    ],

    [
      'BOOKS',
      [
        'GRAPHICS / SYSTEMS'
      ],
      '#758975',
      '#ece8cf'
    ],

    [
      '♪',
      [
        'FINGERSTYLE'
      ],
      '#c6b795',
      '#40584b'
    ]
  ];


  tiles.forEach(
    (
      [
        title,
        lines,
        bg,
        fg
      ],
      i
    ) => {
      const x =
        i % 4 * 256;

      const y =
        Math.floor(
          i / 4
        ) * 256;

      ctx.fillStyle =
        bg;

      ctx.fillRect(
        x,
        y,
        256,
        256
      );

      // Paint the two wall posters once into their existing atlas cells.
      if (title === 'SIGN2SIGN' || title === 'FIELD LAB') {
        ctx.save();
        ctx.translate(x, y);
        const research = title === 'SIGN2SIGN';
        const ink = research ? '#253f38' : '#f7ecd3';
        ctx.fillStyle = research ? '#eee4c9' : '#364b42';
        ctx.fillRect(0, 0, 256, 256);
        ctx.fillStyle = ink;
        ctx.font = 'bold 32px monospace';
        ctx.fillText(title, 18, 42);
        if (research) {
          // A single solid hand stays legible when the poster occupies a few pixels.
          ctx.beginPath();
          ctx.moveTo(97, 181);
          ctx.lineTo(64, 144);
          ctx.quadraticCurveTo(53, 129, 66, 129);
          ctx.lineTo(92, 147);
          for (const [left, top, right] of [[91, 84, 105], [111, 66, 125], [131, 74, 145], [151, 95, 165]]) {
            ctx.lineTo(left, top + 7);
            ctx.quadraticCurveTo(left + 7, top - 7, right, top + 7);
            ctx.lineTo(right + 2, 127);
          }
          ctx.quadraticCurveTo(170, 157, 149, 181);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#ad5b38';
          ctx.fillRect(97, 184, 53, 9);
          ctx.fillStyle = ink;
          ctx.font = 'bold 14px monospace';
          ctx.fillText(translate(lines[0]), 18, 218, 220);
          ctx.fillText(lines[1], 18, 238);
        } else {
          ctx.font = 'bold 118px monospace';
          ctx.fillText('174', 16, 175);
          ctx.fillStyle = '#e9ae77';
          ctx.fillRect(18, 192, 220, 6);
          ctx.fillStyle = ink;
          ctx.font = 'bold 17px monospace';
          ctx.fillText(translate('PERSONAL WORKSPACE'), 18, 232, 220);
        }
        ctx.restore();
        return;
      }

      if (title === 'FIELD OS') {
        // The physical screen previews the three windows on the actual desktop.
        ctx.save();
        ctx.translate(x, y);
        ctx.fillStyle = fg;
        ctx.font = 'bold 37px monospace';
        ctx.fillText(title, 18, 54);
        ctx.fillRect(18, 70, 220, 3);
        ctx.lineWidth = 5;
        ctx.strokeStyle = ctx.fillStyle;
        // Document, portrait, and envelope, in FIELD OS order.
        ctx.strokeRect(24, 103, 44, 61);
        ctx.fillRect(32, 121, 28, 5);
        ctx.fillRect(32, 135, 20, 5);
        ctx.beginPath();
        ctx.arc(126, 118, 13, 0, 2 * Math.PI);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(126, 162, 22, Math.PI, 2 * Math.PI);
        ctx.fill();
        ctx.strokeRect(182, 113, 52, 41);
        ctx.beginPath();
        ctx.moveTo(183, 114);
        ctx.lineTo(208, 137);
        ctx.lineTo(233, 114);
        ctx.stroke();
        ctx.font = 'bold 16px monospace';
        ctx.textAlign = 'center';
        lines.forEach((label, i) => ctx.fillText(translate(label), 46 + i * 81, 198, 69));
        ctx.restore();
        return;
      }

      if (title === 'FIELD NOTES') {
        ctx.save();
        ctx.translate(x, y);
        ctx.fillStyle = '#33493d';
        ctx.font = 'bold 28px monospace';
        ctx.fillText(translate(title), 17, 42, 222);
        ctx.fillRect(18, 57, 220, 3);
        lines.forEach(([year, subject], row) => {
          const baseline = 96 + row * 42;
          ctx.fillStyle = '#8b4931';
          ctx.font = 'bold 17px monospace';
          ctx.fillText(year, 18, baseline);
          ctx.fillStyle = '#283f35';
          ctx.font = 'bold 20px monospace';
          ctx.fillText(translate(subject), 91, baseline, 148);
        });
        ctx.restore();
        return;
      }

      ctx.strokeStyle =
        fg;

      ctx.lineWidth =
        2;

      ctx.strokeRect(
        x + 12,
        y + 12,
        232,
        232
      );

      ctx.fillStyle =
        fg;

      ctx.font =
        'bold 22px monospace';

      ctx.fillText(
        translate(title),
        x + 24,
        y + 50,
        208
      );

      ctx.font =
        '12px monospace';

      lines.forEach(
        (t, j) =>
          ctx.fillText(
            translate(t),
            x + 24,
            y + 88 +
            j * 27,
            208
          )
      );



    }
  );


  // The last atlas row holds a 16-frame turntable. Each frame has a dark gutter
  // so mipmapping the tiny screen never picks up a hard line from its neighbour.
  const frameCountCRT = 16;
  const cellSize = 128;
  const stripY = atlas.height - 2 * cellSize;
  const frameWidth = 120;
  const frameHeight = 78;
  const insetX = (cellSize - frameWidth) / 2;
  const insetY = (cellSize - frameHeight) / 2;
  const screenTitle = translate('PROJECTS');

  for (let frame = 0; frame < frameCountCRT; frame++) {
    const angle = .52 + frame / frameCountCRT * Math.PI * 2;
    ctx.save();
    ctx.translate((frame % 8) * cellSize, stripY + Math.floor(frame / 8) * cellSize);
    ctx.fillStyle = '#273130';
    ctx.fillRect(0, 0, cellSize, cellSize);
    ctx.translate(insetX, insetY);
    ctx.fillStyle = '#f2e7cd';
    ctx.font = 'bold 12px monospace';
    ctx.fillText(screenTitle, 7, 15);

    const top = [[-1,-1], [1,-1], [1,1], [-1,1]].map(([x, z]) => {
      const depth = x * Math.sin(angle) + z * Math.cos(angle);
      return [65 + 17 * (x * Math.cos(angle) - z * Math.sin(angle)), 32 + 8 * depth];
    });
    function face(vertices, color) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(...vertices[0]);
      for (const point of vertices.slice(1)) ctx.lineTo(...point);
      ctx.closePath();
      ctx.fill();
    }
    const sideColors = ['#ca8052', '#8e543d', '#d5a078', '#986047'];
    top.forEach(([x, y], i) => {
      const [right, nextY] = top[(i + 1) % 4];
      if (right < x) face([[x,y], [right,nextY], [right,nextY+24], [x,y+24]], sideColors[i]);
    });
    face(top, '#f0d1a1');
    ctx.restore();
  }

  const texture =
    new THREE.CanvasTexture(
      atlas
    );

  texture.colorSpace =
    THREE.SRGBColorSpace;

  texture.anisotropy =
    1;


  const atlasMaterial =
    new THREE.MeshBasicMaterial({
      map: texture
    });


  function sign(
    tile,
    x,
    y,
    z,
    w,
    h,
    ry = 0,
    rx = 0,
    rz = 0
  ) {
    const geometry =
      plane.clone();

    const uv =
      geometry.attributes.uv;

    for (
      let i = 0;
      i < uv.count;
      i++
    ) {
      uv.setXY(
        i,
        (
          uv.getX(i) +
          tile % 4
        ) / 4,
        (
          uv.getY(i) +
          3 -
          Math.floor(
            tile / 4
          )
        ) / 4
      );
    }

    scratch.position.set(
      x,
      y,
      z
    );

    scratch.rotation.set(
      rx,
      ry,
      rz
    );

    scratch.scale.set(
      w,
      h,
      1
    );

    scratch.updateMatrix();

    geometry.applyMatrix4(
      scratch.matrix
    );

    textured.push(
      geometry.toNonIndexed()
    );
  }


  // Oak floorboards.

  box(
    0,
    -.14,
    0,
    12.3,
    .28,
    10.3,
    'edge'
  );


  for (
    let row = 0;
    row < 20;
    row++
  ) {
    for (
      let col = 0;
      col < 5;
      col++
    ) {
      const x =
        -4.8 +
        col * 2.4;

      box(
        x,
        .001,
        -4.75 +
        row * .5,
        2.38,
        .035,
        .487,
        'floor'
      );
    }
  }


  // Walls.

  box(
    0,
    2.2,
    -5.06,
    12.2,
    4.4,
    .16,
    'wall'
  );

  box(
    -6.06,
    2.2,
    0,
    .16,
    4.4,
    10.2,
    'wall'
  );

  box(
    6.06,
    .65,
    0,
    .16,
    1.3,
    10.2,
    'wall'
  );

  box(
    0,
    .65,
    5.06,
    12.2,
    1.3,
    .16,
    'wall'
  );


  box(
    0,
    .12,
    -4.93,
    12,
    .21,
    .075,
    'cream'
  );

  box(
    -5.93,
    .12,
    0,
    .075,
    .21,
    10,
    'cream'
  );

  box(
    5.93,
    .12,
    0,
    .075,
    .21,
    10,
    'cream'
  );

  box(
    0,
    .12,
    4.93,
    12,
    .21,
    .075,
    'cream'
  );


  box(
    0,
    4.38,
    -5.02,
    12.2,
    .12,
    .26,
    'wood'
  );

  box(
    -6.02,
    4.38,
    0,
    .26,
    .12,
    10.2,
    'wood'
  );


  // Window.

  box(
    -5.94,
    2.72,
    -2.4,
    .08,
    2.5,
    2.9,
    'wood'
  );

  box(
    -5.88,
    2.72,
    -2.4,
    .035,
    2.29,
    2.68,
    '#bdd5ca'
  );

  box(
    -5.84,
    2.72,
    -2.4,
    .05,
    .075,
    2.7,
    'cream'
  );

  box(
    -5.84,
    2.72,
    -2.4,
    .05,
    2.3,
    .075,
    'cream'
  );

  box(
    -5.78,
    1.48,
    -2.4,
    .38,
    .11,
    3.2,
    'cream'
  );


  for (
    const z of [
      -4.05,
      -.77
    ]
  ) {
    box(
      -5.63,
      2.65,
      z,
      .22,
      2.65,
      .47,
      'sage'
    );

    box(
      -5.48,
      2.65,
      z + .08,
      .13,
      2.65,
      .12,
      'green'
    );
  }


  patch(
    -2.1,
    .0,
    3.1,
    2.3,
    '#d6b985'
  );

  patch(
    -.7,
    1.2,
    1.7,
    .55,
    '#d6b985'
  );


  // Bed.

  patch(
    -4.3,
    -2.7,
    2.7,
    4.1,
    '#9e845f'
  );

  box(
    -4.3,
    .35,
    -2.7,
    2.5,
    .6,
    3.85,
    'wood'
  );

  box(
    -4.3,
    .75,
    -2.7,
    2.45,
    .32,
    3.8,
    'cream'
  );

  box(
    -4.3,
    .98,
    -2.1,
    2.48,
    .23,
    2.65,
    'blue'
  );

  box(
    -4.3,
    1.02,
    -.92,
    2.48,
    .24,
    .33,
    'metal'
  );


  for (
    let i = 0;
    i < 5;
    i++
  ) {
    box(
      -5.32 +
      i * .5,
      1.105,
      -2.08,
      .035,
      .02,
      2.55,
      'sage'
    );
  }


  box(
    -4.3,
    1.05,
    -4.15,
    2.5,
    1.35,
    .18,
    'wood'
  );

  box(
    -4.3,
    1.08,
    -3.98,
    1.6,
    .24,
    .68,
    'paper',
    0,
    .04
  );


  solid(
    -4.3,
    .56,
    -2.7,
    2.5,
    1.12,
    3.85
  );


  // Bedside table and lamp.

  box(
    -2.55,
    .45,
    -4.1,
    .72,
    .9,
    .95,
    'wood'
  );

  box(
    -2.55,
    .93,
    -4.1,
    .82,
    .1,
    1.05,
    'cream'
  );

  solid(
    -2.55,
    .5,
    -4.1,
    .82,
    1,
    .95
  );


  cylinder(
    -2.55,
    1.18,
    -4.1,
    .04,
    .07,
    .5,
    'dark'
  );


  const lampMaterial =
    new THREE.MeshLambertMaterial({
      color: '#e5bf73',
      emissive: '#f2bd64',
      emissiveIntensity: .45,
      flatShading: true
    });


  const lampShade =
    new THREE.Mesh(
      new THREE.CylinderGeometry(
        .25,
        .4,
        .38,
        10
      ),
      lampMaterial
    );

  lampShade.position.set(
    -2.55,
    1.47,
    -4.1
  );

  scene.add(
    lampShade
  );


  const lampPool =
    new THREE.Mesh(
      new THREE.CircleGeometry(
        .8,
        20
      ),
      new THREE.MeshBasicMaterial({
        color: '#e7c585'
      })
    );

  lampPool.rotation.x =
    -Math.PI / 2;

  lampPool.position.set(
    -2.55,
    .038,
    -3.35
  );

  scene.add(
    lampPool
  );

  let lampOn =
    true;


  // Desk.

  patch(
    1.55,
    -3.7,
    5.2,
    1.8,
    '#a48b65'
  );

  box(
    1.5,
    1.5,
    -3.75,
    5.4,
    .16,
    1.65,
    'wood'
  );

  box(
    1.5,
    1.59,
    -3.75,
    5.45,
    .045,
    1.69,
    'cream'
  );


  for (
    const x of [
      -1,
      4
    ]
  ) {
    for (
      const z of [
        -4.35,
        -3.15
      ]
    ) {
      box(
        x,
        .73,
        z,
        .12,
        1.4,
        .12,
        'dark'
      );
    }
  }


  box(
    3.58,
    .72,
    -3.82,
    .8,
    1.35,
    1.2,
    'green'
  );


  for (
    let i = 0;
    i < 3;
    i++
  ) {
    box(
      3.58,
      .32 +
      i * .39,
      -3.205,
      .73,
      .31,
      .025,
      'sage'
    );

    box(
      3.58,
      .32 +
      i * .39,
      -3.17,
      .19,
      .025,
      .03,
      'dark'
    );
  }


  solid(
    1.5,
    .85,
    -3.75,
    5.4,
    1.7,
    1.65
  );


  // Main monitor.

  box(
    .5,
    1.68,
    -3.89,
    .68,
    .08,
    .43,
    'dark'
  );

  box(
    .5,
    1.99,
    -3.98,
    .11,
    .65,
    .11,
    'metal'
  );

  box(
    .5,
    2.38,
    -4.01,
    1.86,
    1.1,
    .17,
    'dark'
  );

  sign(
    0,
    .5,
    2.4,
    -3.915,
    1.69,
    .94
  );


  // Keyboard.

  box(
    .4,
    1.68,
    -3.18,
    1.25,
    .065,
    .42,
    'dark'
  );


  for (
    let row = 0;
    row < 3;
    row++
  ) {
    for (
      let col = 0;
      col < 11;
      col++
    ) {
      box(
        -.13 +
        col * .103,
        1.719,
        -3.32 +
        row * .095,
        .07,
        .018,
        .057,
        'cream'
      );
    }
  }


  // Mouse / cup.

  box(
    1.44,
    1.67,
    -3.2,
    .4,
    .025,
    .45,
    'blue'
  );

  box(
    1.45,
    1.73,
    -3.2,
    .14,
    .11,
    .22,
    'cream'
  );

  box(
    -.94,
    1.77,
    -3.88,
    .29,
    .35,
    .29,
    'orange'
  );

  cylinder(
    -.94,
    1.96,
    -3.88,
    .125,
    .125,
    .045,
    'dark'
  );


  // Controller.

  box(
    2.36,
    1.78,
    -3.32,
    .87,
    .18,
    .37,
    'cream',
    -.2
  );

  box(
    2.02,
    1.72,
    -3.14,
    .24,
    .21,
    .4,
    'cream',
    -.28
  );

  box(
    2.72,
    1.72,
    -3.24,
    .24,
    .21,
    .4,
    'cream',
    -.28
  );


  box(
    2.16,
    1.89,
    -3.32,
    .22,
    .035,
    .065,
    'dark'
  );

  box(
    2.16,
    1.89,
    -3.32,
    .065,
    .035,
    .22,
    'dark'
  );


  cylinder(
    2.39,
    1.9,
    -3.21,
    .063,
    .063,
    .075,
    'dark',
    8
  );


  for (
    let i = 0;
    i < 4;
    i++
  ) {
    cylinder(
      2.6 +
      Math.cos(
        i * Math.PI / 2
      ) * .065,
      1.89,
      -3.35 +
      Math.sin(
        i * Math.PI / 2
      ) * .065,
      .027,
      .027,
      .035,
      [
        'orange',
        'blue',
        'green',
        'yellow'
      ][i],
      6
    );
  }


  // Chair.

  cylinder(
    1.45,
    .28,
    -1.87,
    .045,
    .045,
    .5,
    'metal'
  );

  box(
    1.45,
    .65,
    -1.87,
    .75,
    .14,
    .7,
    'blue'
  );

  box(
    1.45,
    1.12,
    -1.51,
    .78,
    .89,
    .13,
    'blue'
  );

  box(
    1.45,
    .11,
    -1.87,
    1,
    .05,
    .1,
    'dark'
  );

  box(
    1.45,
    .11,
    -1.87,
    .1,
    .05,
    .9,
    'dark'
  );

  solid(
    1.45,
    .7,
    -1.87,
    .85,
    1.4,
    .85
  );


  // Workbench.

  box(
    5.2,
    .85,
    -1.1,
    1.22,
    1.7,
    2.8,
    'wood'
  );

  box(
    5.17,
    1.76,
    -1.1,
    1.3,
    .11,
    2.9,
    'cream'
  );

  solid(
    5.2,
    .95,
    -1.1,
    1.3,
    1.9,
    2.9
  );


  box(
    5.13,
    2.35,
    -1.75,
    .71,
    1.08,
    .93,
    'dark'
  );

  box(
    4.76,
    2.35,
    -1.75,
    .024,
    .96,
    .8,
    'metal'
  );


  for (
    let i = 0;
    i < 6;
    i++
  ) {
    box(
      4.742,
      2.13 +
      i * .09,
      -1.75,
      .015,
      .025,
      .59,
      'dark'
    );
  }


  box(
    4.73,
    2.76,
    -1.48,
    .02,
    .045,
    .08,
    'orange'
  );


  box(
    5.05,
    1.86,
    -.17,
    .73,
    .075,
    .81,
    'green'
  );


  for (
    let i = 0;
    i < 4;
    i++
  ) {
    box(
      4.84 +
      i * .14,
      1.97,
      -.17,
      .075,
      .15,
      .23,
      'dark'
    );
  }


  for (
    let i = 0;
    i < 7;
    i++
  ) {
    box(
      4.73,
      1.94,
      -.48 +
      i * .1,
      .12,
      .025,
      .035,
      'yellow'
    );
  }


  cylinder(
    5.42,
    1.98,
    .1,
    .12,
    .12,
    .36,
    'orange',
    8
  );

  box(
    4.93,
    2.09,
    .5,
    .6,
    .6,
    .23,
    'dark'
  );

  sign(
    6,
    4.93,
    2.1,
    .628,
    .51,
    .47
  );


  // Wall shelf.

  box(
    2.15,
    3.45,
    -4.68,
    3.8,
    .13,
    .54,
    'wood'
  );


  for (
    let i = 0;
    i < 12;
    i++
  ) {
    box(
      .4 +
      i * .12,
      3.84,
      -4.65,
      .115,
      .65 +
      (
        i % 3
      ) * .1,
      .32,
      [
        'blue',
        'green',
        'rose',
        'cream'
      ][
        i % 4
      ]
    );
  }


  box(
    2.35,
    3.77,
    -4.66,
    1.2,
    .5,
    .43,
    'sage'
  );

  sign(
    8,
    2.35,
    3.79,
    -4.434,
    .38,
    .32
  );


  cylinder(
    3.58,
    3.72,
    -4.67,
    .21,
    .16,
    .42,
    'rose'
  );


  for (
    let i = 0;
    i < 4;
    i++
  ) {
    const geom =
      new THREE.ConeGeometry(
        .16,
        .75,
        5
      );

    staticMesh(
      geom,
      3.58 +
      (
        i % 2 -
        .5
      ) * .22,
      4.16,
      -4.67,
      1,
      1,
      1,
      'green',
      0,
      i,
      .2 *
      (
        i -
        1.5
      )
    );
  }


  // Backpack.

  box(
    -3.06,
    .48,
    .27,
    .78,
    .94,
    .5,
    'blue',
    -.2
  );

  box(
    -3,
    .3,
    .56,
    .55,
    .35,
    .15,
    'sage',
    -.2
  );

  box(
    -3.06,
    1,
    .26,
    .35,
    .12,
    .1,
    'edge'
  );

  sign(
    3,
    -2.98,
    .65,
    .533,
    .5,
    .24,
    -.2
  );

  solid(
    -3.06,
    .5,
    .27,
    .9,
    1,
    .7
  );


  // Guitar.

  const guitarShape =
    new THREE.Shape();

  guitarShape.moveTo(
    0,
    -.48
  );

  guitarShape.bezierCurveTo(
    -.55,
    -.5,
    -.62,
    -.1,
    -.27,
    .16
  );

  guitarShape.bezierCurveTo(
    -.57,
    .7,
    -.1,
    .75,
    0,
    .55
  );

  guitarShape.bezierCurveTo(
    .1,
    .75,
    .57,
    .7,
    .27,
    .16
  );

  guitarShape.bezierCurveTo(
    .62,
    -.1,
    .55,
    -.5,
    0,
    -.48
  );


  const guitarGeo =
    new THREE.ExtrudeGeometry(
      guitarShape,
      {
        depth: .17,
        bevelEnabled: false,
        curveSegments: 7
      }
    );


  staticMesh(
    guitarGeo,
    -5.37,
    .66,
    .56,
    1,
    1,
    1,
    'wood',
    0,
    .8,
    -.12
  );


  box(
    -5.34,
    1.67,
    .62,
    .12,
    1.24,
    .12,
    'edge',
    .8,
    -.12
  );

  box(
    -5.28,
    2.29,
    .66,
    .2,
    .35,
    .14,
    'wood',
    .8,
    -.12
  );


  cylinder(
    -5.24,
    .87,
    .74,
    .14,
    .14,
    .025,
    'dark',
    16,
    Math.PI / 2
  );


  for (
    let i = 0;
    i < 3;
    i++
  ) {
    box(
      -5.38 +
      i * .035,
      1.65,
      .71,
      .009,
      1.38,
      .009,
      'cream',
      .8,
      -.12
    );
  }


  solid(
    -5.32,
    1,
    .6,
    .85,
    2,
    .7
  );


  // Research table.

  box(
    -4.52,
    1.05,
    3.37,
    2.2,
    .12,
    1.17,
    'wood'
  );


  for (
    const x of [
      -5.4,
      -3.65
    ]
  ) {
    for (
      const z of [
        2.94,
        3.8
      ]
    ) {
      box(
        x,
        .51,
        z,
        .08,
        1,
        .08,
        'dark'
      );
    }
  }


  solid(
    -4.52,
    .65,
    3.37,
    2.2,
    1.3,
    1.17
  );


  sign(
    9,
    -4.28,
    1.125,
    3.32,
    .73,
    .8,
    0,
    -Math.PI / 2,
    -.13
  );


  box(
    -5,
    1.16,
    3.42,
    .48,
    .11,
    .48,
    'dark'
  );


  sign(
    1,
    -5.95,
    2.69,
    3.27,
    1.48,
    1.9,
    Math.PI / 2
  );


  box(
    -5.92,
    3.75,
    3.27,
    .025,
    .08,
    .36,
    'yellow'
  );


  // Pinboard.

  box(
    -1.7,
    2.9,
    -4.9,
    2.25,
    1.74,
    .09,
    'wood'
  );

  sign(
    2,
    -1.7,
    2.9,
    -4.845,
    2.09,
    1.6
  );


  sign(
    7,
    4.75,
    3.2,
    -4.95,
    1.35,
    1.65
  );


  // Projects screen.

  box(
    2.72,
    2.17,
    -4.12,
    1.29,
    .94,
    .48,
    'dark'
  );

  box(
    2.72,
    1.72,
    -4.07,
    .76,
    .15,
    .52,
    'metal'
  );


  // Rug.

  patch(
    -.35,
    1.05,
    3.5,
    3.35,
    'green'
  );

  patch(
    -.35,
    1.05,
    3.16,
    3.01,
    'sage'
  );


  for (
    let i = 0;
    i < 16;
    i++
  ) {
    box(
      -1.88 +
      i * .2,
      .028,
      -.72,
      .05,
      .008,
      .14,
      'cream'
    );

    box(
      -1.88 +
      i * .2,
      .028,
      2.82,
      .05,
      .008,
      .14,
      'cream'
    );
  }


  // Small room objects.

  box(
    -1.6,
    .14,
    3.7,
    .7,
    .24,
    .9,
    'blue',
    .1
  );

  box(
    -1.57,
    .3,
    3.7,
    .72,
    .08,
    .91,
    'cream',
    .1
  );

  box(
    -1.54,
    .43,
    3.67,
    .68,
    .2,
    .85,
    'rose',
    -.12
  );

  box(
    -.64,
    1.65,
    -3.45,
    .45,
    .018,
    .36,
    'paper',
    .1
  );

  box(
    -.64,
    1.68,
    -3.45,
    .025,
    .025,
    .42,
    'orange',
    -.2
  );


  // Flush batches.

  for (
    const {
      geometry,
      material,
      matrices
    }
    of batches.values()
  ) {
    const mesh =
      new THREE.InstancedMesh(
        geometry,
        material,
        matrices.length
      );

    matrices.forEach(
      (
        matrix,
        i
      ) =>
        mesh.setMatrixAt(
          i,
          matrix
        )
    );

    mesh.instanceMatrix.needsUpdate =
      true;

    mesh.computeBoundingSphere();

    scene.add(mesh);
  }


  const merged =
    new THREE.BufferGeometry();


  for (
    const name of [
      'position',
      'normal',
      'uv'
    ]
  ) {
    const arrays =
      textured.map(
        g =>
          g.attributes[name].array
      );

    const array =
      new Float32Array(
        arrays.reduce(
          (
            n,
            a
          ) =>
            n +
            a.length,
          0
        )
      );

    let offset = 0;

    arrays.forEach(
      a => {
        array.set(
          a,
          offset
        );

        offset +=
          a.length;
      }
    );

    merged.setAttribute(
      name,
      new THREE.BufferAttribute(
        array,
        name === 'uv'
          ? 2
          : 3
      )
    );
  }


  scene.add(
    new THREE.Mesh(
      merged,
      atlasMaterial
    )
  );


  textured.forEach(
    g =>
      g.dispose()
  );


  // UNIT 174.

  const robot =
    new THREE.Group();

  scene.add(robot);
  robot.scale.setScalar(.82);


  const torso =
    new THREE.Group();

  robot.add(torso);


  function part(
    parent,
    x,
    y,
    z,
    w,
    h,
    d,
    color
  ) {
    const m =
      new THREE.Mesh(
        unitBox,
        mat(color)
      );

    m.position.set(
      x,
      y,
      z
    );

    m.scale.set(
      w,
      h,
      d
    );

    parent.add(m);

    return m;
  }


  // UNIT 174: a plush-like white seal with a continuous pear-shaped body.
  const sealRound = new THREE.SphereGeometry(1, 16, 10);
  const sealSmall = new THREE.SphereGeometry(1, 10, 6);
  const sealMaterials = new Map();
  // One tiny shared diffuse texture gives the fabric a quiet grain at close range.
  const sealFabricCanvas = document.createElement('canvas');
  sealFabricCanvas.width = sealFabricCanvas.height = 128;
  const sealFabricContext = sealFabricCanvas.getContext('2d');
  const sealFabricPixels = sealFabricContext.createImageData(128, 128);
  let fabricSeed = 174;
  for (let i = 0; i < sealFabricPixels.data.length; i += 4) {
    fabricSeed = (Math.imul(fabricSeed, 1664525) + 1013904223) >>> 0;
    const shade = 246 + (fabricSeed >>> 29);
    sealFabricPixels.data[i] = shade;
    sealFabricPixels.data[i + 1] = shade;
    sealFabricPixels.data[i + 2] = shade;
    sealFabricPixels.data[i + 3] = 255;
  }
  sealFabricContext.putImageData(sealFabricPixels, 0, 0);
  const sealFabricTexture = new THREE.CanvasTexture(sealFabricCanvas);
  sealFabricTexture.wrapS = sealFabricTexture.wrapT = THREE.RepeatWrapping;
  sealFabricTexture.repeat.set(6, 6);
  sealFabricTexture.colorSpace = THREE.SRGBColorSpace;
  function pupMaterial(color) {
    if (!sealMaterials.has(color)) {
      const material = mat(color).clone();
      material.flatShading = false;
      if (['#faf9f1', '#f6f1e5', '#bdbbb3', '#d6d2c7'].includes(color)) {
        material.map = sealFabricTexture;
      }
      sealMaterials.set(color, material);
    }
    return sealMaterials.get(color);
  }
  function sealPart(parent, geometry, x, y, z, sx, sy, sz, color) {
    const mesh = new THREE.Mesh(geometry, pupMaterial(color));
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    parent.add(mesh);
    return mesh;
  }
  const sealWhite = '#faf9f1';
  const sealCream = '#f6f1e5';
  // Smoothly joined implicit volumes are meshed once, at room creation.
  // This produces one closed skin for the head, belly, four fins and tail root.
  const SEAL_HEAD_Y = .47, SEAL_HEAD_Z = .37;
  function makeSealSkin() {
    const ellipsoid = (x, y, z, cx, cy, cz, rx, ry, rz) =>
      (Math.hypot((x - cx) / rx, (y - cy) / ry, (z - cz) / rz) - 1)
      * Math.min(rx, ry, rz);
    const join = (a, b, radius) => {
      const h = Math.max(radius - Math.abs(a - b), 0) / radius;
      return Math.min(a, b) - h * h * radius * .25;
    };
    function field(x, y, z) {
      // Low, full pup silhouette: a plump body, a round head resting just
      // above the shoulders (no visible neck), and a rump that tapers to the tail.
      let d = ellipsoid(x, y, z, 0, .275, -.17, .41, .275, .53);
      d = join(d, ellipsoid(x, y, z, 0, .33, .17, .37, .29, .30), .14);
      d = join(d, ellipsoid(x, y, z, 0, SEAL_HEAD_Y, SEAL_HEAD_Z, .39, .355, .35), .15);
      d = join(d, ellipsoid(x, y, z, 0, .19, -.56, .25, .15, .30), .12);
      for (const side of [-1, 1]) {
        const dx = x - side * .39, dz = z - .19;
        const u = dx * .86 - side * dz * .51;
        const v = side * dx * .51 + dz * .86;
        d = join(d, ellipsoid(u, y, v, 0, .091, 0, .135, .070, .235), .09);
      }
      d = join(d, ellipsoid(x, y, z, 0, .12, -.72, .15, .08, .28), .10);
      for (const side of [-1, 1]) {
        d = join(d, ellipsoid(x, y, z, side * .105, .09, -.97,
          .13, .048, .17), .06);
      }
      return d;
    }
    // Fixed small grid: no runtime remeshing, physics or external model assets.
    const step = .060, nx = 20, ny = 20, nz = 33;
    const origin = [-.60, -.06, -1.20];
    const points = [], values = [];
    const index = (x, y, z) => (z * (ny + 1) + y) * (nx + 1) + x;
    for (let z = 0; z <= nz; z++) for (let y = 0; y <= ny; y++)
      for (let x = 0; x <= nx; x++) {
        const p = [origin[0] + x * step, origin[1] + y * step, origin[2] + z * step];
        points.push(p); values.push(field(...p));
      }
    const vertices = [], normals = [], uvs = [], indices = [], edgeCache = new Map();
    const normal = new THREE.Vector3();
    function edge(a, b) {
      const key = a < b ? a + ':' + b : b + ':' + a;
      if (edgeCache.has(key)) return edgeCache.get(key);
      const t = values[a] / (values[a] - values[b]);
      const p = points[a].map((v, i) => v + (points[b][i] - v) * t);
      const [x, y, z] = p, e = .002;
      normal.set(field(x + e, y, z) - field(x - e, y, z),
        field(x, y + e, z) - field(x, y - e, z),
        field(x, y, z + e) - field(x, y, z - e)).normalize();
      const id = vertices.length / 3;
      vertices.push(...p); normals.push(normal.x, normal.y, normal.z);
      uvs.push(x + .6, (y + z) * .7);
      edgeCache.set(key, id);
      return id;
    }
    function triangle(a, b, c) {
      const ax = vertices[b * 3] - vertices[a * 3];
      const ay = vertices[b * 3 + 1] - vertices[a * 3 + 1];
      const az = vertices[b * 3 + 2] - vertices[a * 3 + 2];
      const bx = vertices[c * 3] - vertices[a * 3];
      const by = vertices[c * 3 + 1] - vertices[a * 3 + 1];
      const bz = vertices[c * 3 + 2] - vertices[a * 3 + 2];
      const facing = (ay * bz - az * by) * normals[a * 3]
        + (az * bx - ax * bz) * normals[a * 3 + 1]
        + (ax * by - ay * bx) * normals[a * 3 + 2];
      if (facing >= 0) indices.push(a, b, c); else indices.push(a, c, b);
    }
    const tetrahedra = [[0,5,1,6], [0,1,2,6], [0,2,3,6],
      [0,3,7,6], [0,7,4,6], [0,4,5,6]];
    for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const cube = [index(x,y,z), index(x+1,y,z), index(x+1,y+1,z), index(x,y+1,z),
          index(x,y,z+1), index(x+1,y,z+1), index(x+1,y+1,z+1), index(x,y+1,z+1)];
        if (cube.every(i => values[i] >= 0) || cube.every(i => values[i] < 0)) continue;
        for (const tetra of tetrahedra) {
          const inside = [], outside = [];
          for (const corner of tetra) {
            const i = cube[corner]; (values[i] < 0 ? inside : outside).push(i);
          }
          if (!inside.length || !outside.length) continue;
          if (inside.length === 1 || outside.length === 1) {
            const single = inside.length === 1 ? inside[0] : outside[0];
            const others = inside.length === 1 ? outside : inside;
            triangle(...others.map(i => edge(single, i)));
          } else {
            const a = edge(inside[0], outside[0]), b = edge(inside[0], outside[1]);
            const c = edge(inside[1], outside[0]), d = edge(inside[1], outside[1]);
            triangle(a, b, c); triangle(b, d, c);
          }
        }
      }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    geometry.boundingSphere.radius += .20;
    return geometry;
  }
  const sealCoatGeometry = makeSealSkin();
  const coatPositions = sealCoatGeometry.attributes.position;
  const coatNormals = sealCoatGeometry.attributes.normal;
  sealPart(torso, sealCoatGeometry, 0, 0, 0, 1, 1, 1, sealWhite);
  const sealHead = new THREE.Group();
  sealHead.position.set(0, SEAL_HEAD_Y - .015, SEAL_HEAD_Z);
  torso.add(sealHead);
  const coatBase = new Float32Array(coatPositions.array);
  const coatBaseNormals = new Float32Array(coatNormals.array);
  const coatVertex = new THREE.Vector3(), coatNormal = new THREE.Vector3();
  function updateSealCoat() {
    let changed = false;
    for (const joint of sealRig) {
      if (1 - Math.abs(joint.last.dot(joint.node.quaternion)) > .00000001) changed = true;

    }
    if (!changed) return;
    for (const joint of sealRig) joint.last.copy(joint.node.quaternion);
    for (let i = 0; i < coatPositions.count; i++) {
      const j = i * 3, x = coatBase[j], y = coatBase[j + 1], z = coatBase[j + 2];
      let px = x, py = y, pz = z;
      let nx = coatBaseNormals[j], ny = coatBaseNormals[j + 1], nz = coatBaseNormals[j + 2];
      for (const joint of sealRig) {
        const w = joint.weights[i];
        if (!w) continue;
        const p = joint.node.position;
        coatVertex.set(x - p.x, y - p.y, z - p.z).applyQuaternion(joint.node.quaternion);
        px += (coatVertex.x + p.x - x) * w;
        py += (coatVertex.y + p.y - y) * w;
        pz += (coatVertex.z + p.z - z) * w;
        coatNormal.set(coatBaseNormals[j], coatBaseNormals[j + 1], coatBaseNormals[j + 2])
          .applyQuaternion(joint.node.quaternion);
        nx += (coatNormal.x - coatBaseNormals[j]) * w;
        ny += (coatNormal.y - coatBaseNormals[j + 1]) * w;
        nz += (coatNormal.z - coatBaseNormals[j + 2]) * w;
      }
      coatPositions.setXYZ(i, px, py, pz);
      coatNormal.set(nx, ny, nz).normalize();
      coatNormals.setXYZ(i, coatNormal.x, coatNormal.y, coatNormal.z);
    }
    coatPositions.needsUpdate = coatNormals.needsUpdate = true;
  }
  // A single padded muzzle, with softly blended grey fabric rather than separate discs.
  const muzzleGeometry = new THREE.SphereGeometry(1, 20, 12);
  const muzzleVertices = muzzleGeometry.attributes.position;
  const muzzleColors = new Float32Array(muzzleVertices.count * 3);
  const muzzleWhite = new THREE.Color(sealWhite);
  const muzzleGrey = new THREE.Color('#85857f');
  const muzzleColor = new THREE.Color();
  for (let i = 0; i < muzzleVertices.count; i++) {
    const x = muzzleVertices.getX(i) * .225;
    const y = muzzleVertices.getY(i) * .135;
    const z = muzzleVertices.getZ(i);
    const left = ((x + .065) / .125) ** 2 + ((y - .005) / .082) ** 2;
    const right = ((x - .065) / .125) ** 2 + ((y - .005) / .082) ** 2;
    const dye = (1 - THREE.MathUtils.smoothstep(Math.min(left, right), .30, 1.35))
      * THREE.MathUtils.smoothstep(z, .15, .65);
    muzzleColor.copy(muzzleWhite).lerp(muzzleGrey, dye);
    muzzleColor.toArray(muzzleColors, i * 3);
  }
  muzzleGeometry.setAttribute('color', new THREE.BufferAttribute(muzzleColors, 3));
  const muzzleMaterial = pupMaterial(sealWhite).clone();
  muzzleMaterial.vertexColors = true;
  muzzleMaterial.color.set('#ffffff');
  const muzzle = new THREE.Mesh(muzzleGeometry, muzzleMaterial);
  muzzle.position.set(0, -.12, .320);
  muzzle.scale.set(.145, .092, .075);
  sealHead.add(muzzle);
  const noseGeometry = sealSmall.clone();
  const noseVertices = noseGeometry.attributes.position;
  for (let i = 0; i < noseVertices.count; i++) {
    // Broad top and tapered lower tip, like the little stitched plush nose.
    noseVertices.setX(i, noseVertices.getX(i) * (.70 + .30 * noseVertices.getY(i)));
  }
  noseGeometry.computeVertexNormals();
  sealPart(sealHead, noseGeometry, 0, -.069, .386, .027, .023, .014, '#494943');
  sealPart(sealHead, sealSmall, -.007, -.060, .399, .004, .003, .002, '#b4b3a8');

  const sealEyes = [];
  const sealEyeMaterial = new THREE.MeshPhongMaterial({ color: '#14191b', specular: '#858d90', shininess: 65 });
  for (const side of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(side * .168, .016, .338);
    eye.rotation.y = side * .48;
    const brow = sealPart(sealHead, sealSmall, side * .137, .143, .330,
      .020, .024, .004, '#a7a8a1');
    brow.rotation.y = side * .55;
    sealHead.add(eye);
    sealEyes.push(eye);
    const eyeMesh = sealPart(eye, sealRound, 0, 0, .004, .054, .055, .034, '#171b19');
    eyeMesh.material = sealEyeMaterial;
    sealPart(eye, sealSmall, -.013, .018, .038, .006, .007, .002, '#ffffff');
  }

  function muzzleSurface(x, y) {
    const q = 1 - (x / .145) ** 2 - ((y + .12) / .092) ** 2;
    return .320 + .075 * Math.sqrt(Math.max(0, q)) + .003;
  }
  const smilePoints = [
    [-.035, -.157], [-.018, -.151], [0, -.133], [.018, -.151], [.035, -.157]
  ].map(([x, y]) => new THREE.Vector3(x, y, muzzleSurface(x, y)));
  const smile = new THREE.Mesh(new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(smilePoints), 12, .0025, 3, false), pupMaterial('#85847a'));
  sealHead.add(smile);
  const noseStem = new THREE.Mesh(new THREE.TubeGeometry(
    new THREE.LineCurve3(new THREE.Vector3(0, -.087, .401),
      new THREE.Vector3(0, -.133, muzzleSurface(0, -.133))),
    2, .0025, 3, false), pupMaterial('#85847a'));
  sealHead.add(noseStem);

  const whiskerVertices = [];
  for (const side of [-1, 1]) {
    for (const row of [-1, 0, 1]) {
      whiskerVertices.push(side * .11, -.13 + row * .016, .365,
        side * .205, -.14 + row * .026, .342);
    }
  }
  const whiskerGeometry = new THREE.BufferGeometry();
  whiskerGeometry.setAttribute('position', new THREE.Float32BufferAttribute(whiskerVertices, 3));
  sealHead.add(new THREE.LineSegments(whiskerGeometry,
    new THREE.LineBasicMaterial({ color: '#b3b5ab' })));

  // Animation handles stay in place; their weights bend the joined skin.
  function sealJoint(x, y, z) {
    const joint = new THREE.Group(); joint.position.set(x, y, z); torso.add(joint); return joint;
  }
  const armL = sealJoint(-.29, .12, .09), armR = sealJoint(.29, .12, .09);
  const legL = sealJoint(-.055, .095, -.82), legR = sealJoint(.055, .095, -.82);
  const sealRig = [sealHead, armL, armR, legL, legR].map((node, jointIndex) => {
    const weights = new Float32Array(coatPositions.count);
    for (let i = 0; i < weights.length; i++) {
      const x = coatBase[i * 3], y = coatBase[i * 3 + 1], z = coatBase[i * 3 + 2];
      if (jointIndex === 0) {
        // Head weight falls off with distance from the head volume, so the
        // chest and flippers stay planted when the head turns.
        const reach = Math.hypot(x / .39, (y - SEAL_HEAD_Y) / .355, (z - SEAL_HEAD_Z) / .35);
        weights[i] = 1 - THREE.MathUtils.smoothstep(reach, .95, 1.3);
      }
      else if (jointIndex < 3) {
        const side = jointIndex === 1 ? -1 : 1;
        weights[i] = THREE.MathUtils.smoothstep(side * x, .27, .47)
          * (1 - THREE.MathUtils.smoothstep(y, .15, .28))
          * THREE.MathUtils.smoothstep(z, -.08, .10);
      } else {
        const side = jointIndex === 3 ? -1 : 1;
        weights[i] = THREE.MathUtils.smoothstep(-z, .74, 1.01)
          * THREE.MathUtils.smoothstep(side * x, -.02, .08);
      }
    }
    return { node, weights, last: new THREE.Quaternion() };
  });
  const sealTag = part(torso, .32, .35, .02, .035, .055, .014, 'orange');
  sealTag.rotation.z = -.12;

  const sealPose = [torso, sealHead, armL, armR, legL, legR, ...sealEyes].map(node => ({
    node, position: node.position.clone(), rotation: node.rotation.clone(), scale: node.scale.clone()
  }));
  function resetSealPose() {
    for (const pose of sealPose) {
      pose.node.position.copy(pose.position);
      pose.node.rotation.copy(pose.rotation);
      pose.node.scale.copy(pose.scale);
    }
  }

  const contact =
    new THREE.Mesh(
      new THREE.CircleGeometry(
        .36,
        16
      ),
      new THREE.MeshBasicMaterial({
        color: '#887f63'
      })
    );

  contact.rotation.x =
    -Math.PI / 2;

  contact.position.y =
    .044;

  scene.add(contact);


  // Sign2Sign hand model.

  const hand =
    new THREE.Group();

  hand.position.set(
    -5,
    1.16,
    3.42
  );

  scene.add(hand);


  part(
    hand,
    0,
    .52,
    0,
    .6,
    .63,
    .21,
    'orange'
  );

  part(
    hand,
    0,
    .12,
    0,
    .27,
    .25,
    .25,
    'cream'
  );


  const fingers = [];


  for (
    let i = 0;
    i < 4;
    i++
  ) {
    const g =
      new THREE.Group();

    g.position.set(
      -.235 +
      i * .155,
      .81,
      0
    );

    hand.add(g);

    part(
      g,
      0,
      .3,
      0,
      .115,
      .6 +
      (
        i % 3
      ) * .06,
      .15,
      'orange'
    );

    part(
      g,
      0,
      .19,
      .09,
      .06,
      .06,
      .06,
      'yellow'
    );

    fingers.push(g);
  }


  const handThumb =
    part(
      hand,
      -.42,
      .48,
      0,
      .14,
      .48,
      .18,
      'orange'
    );

  handThumb.rotation.z =
    .6;


  // Interactions.

  const points = [
    {
      id: 'hub',
      zone: [
        -.4,
        1.05,
        -2.6,
        -1.9
      ],
      radius: .95,
      name: 'TITUS-PC',
      verb: 'USE COMPUTER',
      major: true,
      x: .5,
      z: -2.42,
      look:
        new THREE.Vector3(
          .5,
          2.36,
          -3.9
        ),
      size: [
        1.93,
        1.16,
        .22
      ],
      shot: [
        .5,
        2.43,
        -1.6
      ]
    },

    {
      id: 'graphics',
      zone: [
        2.05,
        3.25,
        -2.6,
        -1.9
      ],
      radius: .95,
      name: 'PROJECTS',
      verb: 'EXPLORE',
      major: true,
      x: 2.8,
      z: -2.25,
      look:
        new THREE.Vector3(
          2.72,
          2.13,
          -3.88
        ),
      size: [
        1.3,
        1.1,
        .65
      ],
      shot: [
        3.4,
        3.1,
        -1.5
      ]
    },

    {
      id: 'about',
      zone: [
        -2.7,
        -2,
        .25,
        .85
      ],
      radius: .9,
      name: 'BACKPACK',
      verb: 'OPEN',
      major: true,
      x: -2.35,
      z: .5,
      look:
        new THREE.Vector3(
          -3.06,
          .54,
          .3
        ),
      size: [
        .86,
        1.04,
        .63
      ],
      shot: [
        -1.1,
        2.1,
        2.2
      ]
    },

    {
      id: 'vision',
      zone: [
        -3.25,
        -2.95,
        2.5,
        3.9
      ],
      radius: 1,
      name: 'SIGN2SIGN',
      verb: 'EXPLORE',
      major: true,
      x: -3.17,
      z: 2.8,
      look:
        new THREE.Vector3(
          -5,
          2.1,
          3.42
        ),
      size: [
        1,
        1.8,
        .7
      ],
      shot: [
        -2.7,
        3.1,
        4.4
      ]
    },

    {
      id: 'hardware',
      zone: [
        3.75,
        4.25,
        -2.1,
        .65
      ],
      radius: .95,
      name: 'WORKBENCH',
      verb: 'INSPECT',
      major: true,
      x: 3.98,
      z: -.32,
      look:
        new THREE.Vector3(
          5.08,
          2.15,
          -.9
        ),
      size: [
        1.35,
        1.28,
        2.8
      ],
      shot: [
        3.2,
        3.3,
        1.3
      ]
    },

    {
      id: 'work',
      zone: [
        -2.25,
        -1.5,
        -3,
        -1.7
      ],
      radius: .75,
      name: 'WHITEBOARD',
      verb: 'READ',
      x: -1.65,
      z: -2.6,
      look:
        new THREE.Vector3(
          -1.7,
          2.9,
          -4.8
        ),
      size: [
        2.25,
        1.74,
        .15
      ],
      shot: [
        -1.7,
        2.95,
        -1.4
      ]
    },

    {
      id: 'guitar',
      zone: [
        -4.9,
        -4.2,
        .15,
        1.35
      ],
      radius: .85,
      name: 'GUITAR',
      verb: 'STRUM',
      x: -4.14,
      z: .87,
      look:
        new THREE.Vector3(
          -5.32,
          1.1,
          .62
        ),
      size: [
        1,
        2.35,
        .5
      ],
      shot: [
        -3,
        2.4,
        2.8
      ]
    },

    {
      id: 'chair',
      zone: [
        1.1,
        1.8,
        -1.15,
        -.55
      ],
      radius: .65,
      name: 'CHAIR',
      verb: 'SIT',
      size: [
        .9,
        1.4,
        1
      ],
      x: 1.45,
      z: -.72,
      look:
        new THREE.Vector3(
          1.45,
          1.1,
          -1.8
        ),
      shot: [
        3.1,
        3.6,
        .5
      ]
    },

    {
      id: 'lamp',
      name: 'DESK LAMP',
      verb: 'TURN OFF',
      zone: [
        -2.3,
        -1.65,
        -4,
        -3.1
      ],
      radius: .85,
      x: -2,
      z: -3.5,
      look:
        new THREE.Vector3(
          -2.55,
          1.35,
          -4.1
        ),
      size: [
        .85,
        1.15,
        .85
      ],
      shot: [
        -.8,
        2.9,
        -1.8
      ]
    },

    {
      id: 'bed',
      zone: [
        -2.85,
        -2.4,
        -3.55,
        -.7
      ],
      radius: .85,
      name: 'BED',
      verb: 'SLEEP',
      size: [
        2.5,
        1.3,
        3.85
      ],
      x: -2.55,
      z: -1.1,
      look:
        new THREE.Vector3(
          -4.3,
          1,
          -2.7
        ),
      shot: [
        -.8,
        4.6,
        .3
      ]
    }
  ];


  const majors =
    points.filter(
      p => p.major
    );


  // Crystals.

  const crystalGeometry =
    new THREE.OctahedronGeometry(
      1
    );

  const faceTones =
    new Float32Array(
      crystalGeometry
        .attributes
        .position
        .count * 3
    );

  const normals =
    crystalGeometry
      .attributes
      .normal;


  for (
    let i = 0;
    i < normals.count;
    i++
  ) {
    const tone =
      .84 +
      normals.getX(i) *
      .12 +
      normals.getZ(i) *
      .10;

    faceTones.set(
      [
        tone,
        tone,
        tone
      ],
      i * 3
    );
  }


  crystalGeometry.setAttribute(
    'color',
    new THREE.BufferAttribute(
      faceTones,
      3
    )
  );


  const crystals =
    new THREE.InstancedMesh(
      crystalGeometry,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: .76,
        depthWrite: false
      }),
      5
    );


  const crystalColors = majors.map(() => new THREE.Color('#49e6ba'));


  majors.forEach(
    (
      p,
      i
    ) => {
      p.crystal =
        i;

      p.marker =
        new THREE.Vector3();

      crystals.setColorAt(
        i,
        crystalColors[i]
      );
    }
  );


  const breathColor =
    new THREE.Color();
  const crystalHighlight = new THREE.Color('#defff1');


  crystals.instanceColor.needsUpdate =
    true;

  crystals.frustumCulled =
    false;

  scene.add(crystals);


  const highlight =
    new THREE.LineSegments(
      new THREE.EdgesGeometry(
        unitBox
      ),
      new THREE.LineBasicMaterial({
        color: '#9ce1c4',
        transparent: true,
        opacity: .8
      })
    );

  highlight.visible =
    false;

  scene.add(highlight);


  // Project monitor live screen.

  const gameScreen = new THREE.Mesh(new THREE.PlaneGeometry(1.13, .73), atlasMaterial);
  const screenUV = gameScreen.geometry.attributes.uv;
  let currentCRTFrame = -1;

  function showCRTFrame(frame) {
    if (frame === currentCRTFrame) return;
    currentCRTFrame = frame;
    const x = (frame % 8) * cellSize + insetX;
    const y = stripY + Math.floor(frame / 8) * cellSize + insetY;
    const left = x / atlas.width;
    const right = (x + frameWidth) / atlas.width;
    const top = 1 - y / atlas.height;
    const bottom = 1 - (y + frameHeight) / atlas.height;
    screenUV.setXY(0, left, top);
    screenUV.setXY(1, right, top);
    screenUV.setXY(2, left, bottom);
    screenUV.setXY(3, right, bottom);
    screenUV.needsUpdate = true;
  }

  showCRTFrame(0);
  gameScreen.position.set(
    2.72,
    2.2,
    -3.871
  );

  scene.add(gameScreen);


  const cursor =
    new THREE.Mesh(
      new THREE.PlaneGeometry(
        .06,
        .035
      ),
      new THREE.MeshBasicMaterial({
        color: '#e7d6a8'
      })
    );

  cursor.position.set(
    1.14,
    2.70,
    -3.913
  );

  scene.add(cursor);


  // Dust particles.

  const dustGeo =
    new THREE.BufferGeometry();

  const dustPositions =
    new Float32Array(
      60
    );


  for (
    let i = 0;
    i < 20;
    i++
  ) {
    dustPositions[
      i * 3
    ] =
      -5 +
      (
        i * 1.71
      ) % 9;

    dustPositions[
      i * 3 + 1
    ] =
      .7 +
      (
        i * .29
      ) % 3;

    dustPositions[
      i * 3 + 2
    ] =
      -4 +
      (
        i * 2.13
      ) % 8;
  }


  dustGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(
      dustPositions,
      3
    )
  );


  const dust =
    new THREE.Points(
      dustGeo,
      new THREE.PointsMaterial({
        color: '#fff4d1',
        size: .022
      })
    );

  dust.visible =
    !handheld &&
    !weak &&
    !reduced;

  scene.add(dust);


  // Box entry.

  const packageGroup =
    new THREE.Group();

  scene.add(
    packageGroup
  );


  function cardboard(
    parent,
    x,
    y,
    z,
    w,
    h,
    d
  ) {
    return part(
      parent,
      x,
      y,
      z,
      w,
      h,
      d,
      'wood'
    );
  }


  cardboard(
    packageGroup,
    -6.25,
    2.25,
    0,
    .12,
    4.5,
    10.6
  );

  cardboard(
    packageGroup,
    6.25,
    2.25,
    0,
    .12,
    4.5,
    10.6
  );

  cardboard(
    packageGroup,
    0,
    2.25,
    -5.25,
    12.6,
    4.5,
    .12
  );

  cardboard(
    packageGroup,
    0,
    2.25,
    5.25,
    12.6,
    4.5,
    .12
  );


  const flapL =
    new THREE.Group();

  const flapR =
    new THREE.Group();


  flapL.position.set(
    -6.3,
    4.52,
    0
  );

  flapR.position.set(
    6.3,
    4.52,
    0
  );


  packageGroup.add(
    flapL,
    flapR
  );


  cardboard(
    flapL,
    3.14,
    0,
    0,
    6.28,
    .1,
    10.6
  );

  cardboard(
    flapR,
    -3.14,
    0,
    0,
    6.28,
    .1,
    10.6
  );


  const sealCanvas =
    document.createElement(
      'canvas'
    );

  sealCanvas.width =
    768;

  sealCanvas.height =
    256;


  const sc =
    sealCanvas.getContext(
      '2d'
    );


  sc.fillStyle =
    '#f1e8cc';

  sc.fillRect(
    0,
    0,
    768,
    256
  );

  sc.strokeStyle =
    '#9b8668';

  sc.strokeRect(
    14,
    14,
    740,
    228
  );

  // The pull tab is printed on the seal itself, so the gesture has a clear target.
  sc.fillStyle = '#c57d4e';
  sc.fillRect(20, 20, 120, 216);
  sc.fillStyle = '#fff7e4';
  sc.textAlign = 'center';
  sc.font = 'bold 52px sans-serif';
  sc.fillText('→', 74, 125);
  sc.font = 'bold 20px monospace';
  sc.fillText(translate('PULL'), 74, 164);
  sc.fillStyle = '#394f45';
  sc.font = 'bold 56px monospace';
  sc.fillText(translate("TITUS'S ROOM"), 443, 110);
  sc.font = '22px monospace';
  sc.fillText('FIELD LAB 174', 443, 157);
  sc.font = 'bold 23px monospace';
  sc.fillText('›  ›  ›', 443, 210);

  const sealTexture =
    new THREE.CanvasTexture(
      sealCanvas
    );

  sealTexture.colorSpace =
    THREE.SRGBColorSpace;


  const sealMaterial =
    new THREE.MeshBasicMaterial({
      map: sealTexture,
      side: THREE.DoubleSide
    });


  const sealGeometry =
    new THREE.PlaneGeometry(
      9.6,
      3.2,
      32,
      1
    );

  const sealBase =
    sealGeometry
      .attributes
      .position
      .array
      .slice();


  const seal =
    new THREE.Mesh(
      sealGeometry,
      sealMaterial
    );

  seal.position.set(
    0,
    4.585,
    .15
  );

  seal.rotation.x =
    -Math.PI / 2;

  seal.frustumCulled =
    false;

  packageGroup.add(seal);


  // A small arrow glides across the sticker itself, without a screen overlay.
  const peelArrowShape = new THREE.Shape();
  peelArrowShape.moveTo(-.48, -.055);
  peelArrowShape.lineTo(.10, -.055);
  peelArrowShape.lineTo(.10, -.19);
  peelArrowShape.lineTo(.48, 0);
  peelArrowShape.lineTo(.10, .19);
  peelArrowShape.lineTo(.10, .055);
  peelArrowShape.lineTo(-.48, .055);
  peelArrowShape.closePath();
  const peelArrow = new THREE.Mesh(
    new THREE.ShapeGeometry(peelArrowShape),
    new THREE.MeshBasicMaterial({color:'#729d8c',transparent:true,opacity:.6,depthWrite:false,side:THREE.DoubleSide})
  );
  peelArrow.rotation.x = -Math.PI / 2;
  peelArrow.scale.setScalar(1.45);
  packageGroup.add(peelArrow);

  const crease =
    new THREE.Mesh(
      new THREE.BoxGeometry(
        .018,
        .012,
        10.6
      ),
      mat('edge')
    );

  crease.position.set(
    0,
    4.57,
    0
  );

  packageGroup.add(
    crease
  );


  let paused = false;
  let focused = null;
  let nearby = null;
  let prompted = null;
  let lastStatus = '';

  let keys =
    new Set();

  let time = 0;
  let last =
    performance.now();

  let raf = 0;
  let frameCount = 0;
  let slowFrames = 0;
  let sampleTime = 0;


  const peelState =
    createPeelState();

  let reportedPeel =
    -1;


  const keyStarted =
    new Map();

  const releasedKeys =
    new Map();


  let stick = {
    x: 0,
    y: 0
  };

  let stickPointer =
    null;

  let stage =
    'sealed';

  let stageTime =
    0;

  let rest =
    null;

  let restPosition =
    null;

  let restProgress =
    0;


  const target =
    new THREE.Vector3(
      0,
      1,
      -.3
    );

  const desiredTarget =
    new THREE.Vector3();

  const desiredCamera =
    new THREE.Vector3();

  const entryCamera =
    new THREE.Vector3(
      0,
      23,
      16
    );


  camera.position.copy(
    entryCamera
  );

  camera.lookAt(
    0,
    2,
    0
  );


  function $(s) {
    return document.querySelector(
      s
    );
  }


  function clearInput() {
    keys.clear();

    keyStarted.clear();

    releasedKeys.clear();

    stick = {
      x: 0,
      y: 0
    };

    stickPointer =
      null;

    $('#joystick-thumb')
      .style
      .transform =
      'translate(-50%,-50%)';
  }


  /*
    Do not interpret typing as movement.
  */
  function textEntryActive() {
    const el =
      document.activeElement;

    return !!el &&
      (
        el.isContentEditable ||
        [
          'INPUT',
          'TEXTAREA',
          'SELECT'
        ].includes(
          el.tagName
        )
      );
  }


  /*
    If any persistent interaction has paused / focused
    the room, ask app.js to close it immediately.

    This runs synchronously before the current movement
    key is registered, allowing one key press to both
    exit and move.
  */
  function exitFocusedInteractionForMovement() {
    if (
      stage !== 'room' ||
      textEntryActive()
    ) {
      return false;
    }

    if (
      paused ||
      focused
    ) {
      onMoveIntent?.();
    }

    return (
      !paused &&
      !focused
    );
  }


  // Start turned toward the default camera so the face reads at first glance.
  const SEAL_START_YAW = 1.25;
  function reset() {
    robot.position.set(
      .1,
      .04,
      .7
    );

    robot.rotation.set(
      0,
      SEAL_START_YAW,
      0
    );

    resetSealPose();

    rest =
      null;

    focused =
      null;

    clearInput();

    onSecondary?.(
      false
    );
  }


  reset();


  function applyQuality(mode) {
    quality =
      mode;

    dpr =
      Math.min(
        devicePixelRatio,
        mode === 'light'
          ? handheld ? 1.25 : 1
          : handheld ? (weak ? 1.25 : 1.75) : weak ? 1.25 : 1.5
      );

    renderer.setPixelRatio(
      dpr
    );

    dust.visible =
      mode !== 'light' &&
      !handheld &&
      !weak &&
      !reduced;

    onQuality?.(
      mode
    );

    resize();
  }


  function resize() {
    const w =
      container.clientWidth;

    const h =
      container.clientHeight;

    if (
      !w ||
      !h
    ) {
      return;
    }

    renderer.setSize(
      w,
      h
    );

    camera.aspect =
      w / h;

    const entryScale =
      Math.max(
        1,
        1 /
        camera.aspect
      );

    entryCamera.set(
      0,
      2 +
      21 *
      entryScale,
      16 *
      entryScale
    );

    if (
      stage === 'sealed' ||
      stage === 'peeling'
    ) {
      camera.fov =
        40;

      camera.position.copy(
        entryCamera
      );

      camera.lookAt(
        0,
        2,
        0
      );
    }

    camera.updateProjectionMatrix();

    wake();
  }


  const resizeObserver =
    new ResizeObserver(
      resize
    );

  resizeObserver.observe(
    container
  );

  resize();


  function pause(value) {
    paused =
      value;

    clearInput();

    last =
      performance.now();

    if (!value) {
      wake();
    }
  }


  function focus(id) {
    focused =
      id
        ? points.find(
            p =>
              p.id === id
          )
        : null;
  }


  function enter() {
    stage =
      'room';

    stageTime =
      0;

    packageGroup.visible =
      false;

    robot.visible =
      true;

    onEntry?.(
      'room'
    );

    clearInput();

    container.focus({
      preventScroll: true
    });

    wake();
  }


  function peel(target) {
    if (
      stage !== 'sealed' &&
      stage !== 'peeling'
    ) {
      return;
    }

    requestPeel(
      peelState,
      target
    );

    if (
      peelState.target > 0 &&
      stage === 'sealed'
    ) {
      stage =
        'peeling';

      stageTime =
        0;

      onEntry?.(
        'peeling'
      );
    }

    wake();
  }


  function assistPeel() {
    if (
      peelState.progress >=
      .03
    ) {
      peel(1);
    }
  }


  function getPeelProgress() {
    return peelState.progress;
  }


  function drawSeal(progress) {
    const position =
      sealGeometry
        .attributes
        .position;

    const front =
      -4.8 +
      progress * 9.6;

    const radius =
      .5;


    for (
      let i = 0;
      i < position.count;
      i++
    ) {
      const x =
        sealBase[
          i * 3
        ];

      const y =
        sealBase[
          i * 3 + 1
        ];

      const distance =
        front - x;

      let bentX =
        x;

      let height =
        0;


      if (distance > 0) {
        const angle =
          Math.min(
            Math.PI,
            distance /
            radius
          );

        bentX =
          front -
          radius *
          Math.sin(angle) +
          Math.max(
            0,
            distance -
            Math.PI *
            radius
          );

        height =
          radius *
          (
            1 -
            Math.cos(angle)
          ) +
          .07 *
          Math.max(
            0,
            distance -
            Math.PI *
            radius
          );
      }


      const corner =
        Math.max(
          0,
          1 -
          (
            x +
            4.8
          ) /
          .45
        ) *
        (
          .5 -
          y / 3.2
        );


      height +=
        corner *
        (
          .48 +
          (
            stage === 'sealed' &&
            !reduced
              ? Math.sin(
                  time * 1.5
                ) * .045
              : 0
          )
        );


      position.setXYZ(
        i,
        bentX,
        y,
        height
      );
    }


    position.needsUpdate =
      true;
  }


  function interact(id) {
    if (id === 'lamp') {
      lampOn =
        !lampOn;

      lampMaterial
        .color
        .set(
          lampOn
            ? '#e5bf73'
            : '#9d9175'
        );

      lampMaterial.emissiveIntensity =
        lampOn
          ? .45
          : 0;

      lampPool.visible =
        lampOn;

      const point =
        points.find(
          p =>
            p.id === 'lamp'
        );

      point.verb =
        lampOn
          ? 'TURN OFF'
          : 'TURN ON';

      prompted =
        null;

      container.dataset.lamp =
        lampOn
          ? 'on'
          : 'off';

      wake();

      return true;
    }


    if (
      id === 'chair' ||
      id === 'bed'
    ) {
      if (rest) {
        robot.position.copy(
          restPosition
        );

        robot.rotation.set(
          0,
          Math.PI,
          0
        );

        rest =
          null;

        resetSealPose();

        onSecondary?.(
          false
        );
      }
      else {
        restPosition =
          robot.position.clone();

        rest =
          id;

        restProgress =
          0;

        clearInput();

        onSecondary?.(
          id === 'chair'
        );
      }

      wake();

      return true;
    }


    return false;
  }


  // Raycast interaction.

  const raycaster =
    new THREE.Raycaster();

  const pointer =
    new THREE.Vector2();

  const hit =
    new THREE.Vector3();

  let pointerStart =
    null;

  let hovered =
    null;


  const clickable =
    points.map(
      p => ({
        ...p,

        bounds:
          new THREE.Box3()
            .setFromCenterAndSize(
              p.look,
              new THREE.Vector3(
                ...p.size
              )
            )
      })
    );


  clickable.push({
    ...points.find(
      p =>
        p.id === 'graphics'
    ),

    bounds:
      new THREE.Box3()
        .setFromCenterAndSize(
          new THREE.Vector3(
            2.36,
            1.8,
            -3.28
          ),

          new THREE.Vector3(
            1.4,
            .6,
            .85
          )
        )
  });


  clickable.push({
    ...points.find(
      p =>
        p.id === 'vision'
    ),

    bounds:
      new THREE.Box3()
        .setFromCenterAndSize(
          new THREE.Vector3(
            -5.9,
            2.7,
            3.27
          ),

          new THREE.Vector3(
            .2,
            2,
            1.6
          )
        )
  });



  const projectedMarker =
    new THREE.Vector3();


  function pick(e) {
    const r =
      renderer
        .domElement
        .getBoundingClientRect();

    pointer.set(
      (
        e.clientX -
        r.left
      ) /
      r.width *
      2 -
      1,

      -(
        e.clientY -
        r.top
      ) /
      r.height *
      2 +
      1
    );

    raycaster.setFromCamera(
      pointer,
      camera
    );


    let selected =
      null;

    let score =
      Infinity;

    const touch =
      coarse ||
      e.pointerType === 'touch' ||
      camera.aspect < .85;

    const halfWidth =
      touch
        ? 24
        : 18;

    const halfHeight =
      touch
        ? 31
        : 27;


    for (
      const p of majors
    ) {
      projectedMarker
        .copy(
          p.marker
        )
        .project(
          camera
        );

      if (
        projectedMarker.z < -1 ||
        projectedMarker.z > 1
      ) {
        continue;
      }

      const x =
        r.left +
        (
          projectedMarker.x +
          1
        ) *
        r.width /
        2;

      const y =
        r.top +
        (
          1 -
          projectedMarker.y
        ) *
        r.height /
        2;

      const dx =
        Math.abs(
          e.clientX -
          x
        );

      const dy =
        Math.abs(
          e.clientY -
          y
        );

      const d =
        (
          dx /
          halfWidth
        ) ** 2 +
        (
          dy /
          halfHeight
        ) ** 2;


      if (
        dx <= halfWidth &&
        dy <= halfHeight &&
        d < score
      ) {
        selected =
          p;

        score =
          d;
      }
    }


    if (selected) {
      return selected;
    }


    let distance =
      Infinity;


    for (
      const p of clickable
    ) {
      if (
        raycaster
          .ray
          .intersectBox(
            p.bounds,
            hit
          )
      ) {
        const d =
          raycaster
            .ray
            .origin
            .distanceTo(
              hit
            );

        if (d < distance) {
          selected =
            p;

          distance =
            d;
        }
      }
    }


    return selected
      ? points.find(
          p =>
            p.id ===
            selected.id
        )
      : null;
  }


  function activate(p) {
    if (
      rest &&
      rest !== p.id
    ) {
      interact(rest);
    }

    container.dataset.lastInteraction =
      p.id;

    if (!interact(p.id)) {
      openExhibit(
        p.id
      );
    }
  }


  renderer.domElement
    .addEventListener(
      'pointerdown',
      e => {
        container.focus({
          preventScroll: true
        });

        pointerStart = {
          x: e.clientX,
          y: e.clientY,
          id: e.pointerId
        };
      }
    );


  renderer.domElement
    .addEventListener(
      'pointerup',
      e => {
        if (
          stage === 'room' &&
          !paused &&
          !focused &&
          pointerStart?.id ===
          e.pointerId &&
          Math.hypot(
            e.clientX -
            pointerStart.x,

            e.clientY -
            pointerStart.y
          ) < 12
        ) {
          const p =
            pick(e);

          if (p) {
            activate(p);
          }
        }

        pointerStart =
          null;
      }
    );


  renderer.domElement
    .addEventListener(
      'pointercancel',
      () =>
        pointerStart = null
    );


  renderer.domElement
    .addEventListener(
      'pointermove',
      e => {
        hovered =
          stage === 'room' &&
          !paused &&
          !focused
            ? pick(e)
            : null;

        container.dataset.hovered =
          hovered?.id ||
          '';

        renderer
          .domElement
          .style
          .cursor =
          hovered
            ? 'pointer'
            : 'default';
      }
    );


  renderer.domElement
    .addEventListener(
      'pointerleave',
      () => {
        hovered =
          null;

        renderer
          .domElement
          .style
          .cursor =
          'default';
      }
    );


  // Mobile joystick.

  const joystick =
    $('#joystick');

  const thumb =
    $('#joystick-thumb');


  function updateStick(e) {
    const r =
      joystick
        .getBoundingClientRect();

    stick =
      normalizeStick(
        e.clientX -
        r.left -
        r.width / 2,

        e.clientY -
        r.top -
        r.height / 2,

        r.width * .32
      );


    thumb.style.transform =
      `translate(
        calc(-50% + ${stick.x * r.width * .32}px),
        calc(-50% + ${stick.y * r.height * .32}px)
      )`;
  }


  joystick.addEventListener(
    'pointerdown',
    e => {
      if (
        stage !== 'room'
      ) {
        return;
      }

      /*
        If a modal / focused interaction is active,
        moving the joystick exits it first.
      */
      if (
        (
          paused ||
          focused
        ) &&
        !exitFocusedInteractionForMovement()
      ) {
        return;
      }

      e.preventDefault();

      stickPointer =
        e.pointerId;

      joystick.setPointerCapture(
        e.pointerId
      );

      updateStick(e);
    }
  );


  joystick.addEventListener(
    'pointermove',
    e => {
      if (
        e.pointerId ===
        stickPointer
      ) {
        updateStick(e);
      }
    }
  );


  for (
    const event of [
      'pointerup',
      'pointercancel',
      'lostpointercapture'
    ]
  ) {
    joystick.addEventListener(
      event,
      e => {
        if (
          e.pointerId ===
          stickPointer
        ) {
          clearInput();
        }
      }
    );
  }


  /*
    Keyboard movement.

    W / A / S / D / arrows:
    - normal room -> move
    - chair / bed -> exit rest and move
    - project / computer / sign2sign / whiteboard /
      workbench / backpack / guitar modal -> close it
      and move using the same key press.
  */
  window.addEventListener(
    'keydown',
    e => {
      if (
        container.closest('[hidden]') ||
        stage !== 'room' ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        textEntryActive()
      ) {
        return;
      }


      const k =
        e.key.toLowerCase();


      const movement =
        [
          'w',
          'a',
          's',
          'd',
          'arrowup',
          'arrowdown',
          'arrowleft',
          'arrowright'
        ].includes(k);


      if (movement) {
        /*
          Persistent interaction panel / camera:
          close it first, then continue handling
          this exact same key press.
        */
        if (
          (
            paused ||
            focused
          ) &&
          !exitFocusedInteractionForMovement()
        ) {
          return;
        }

        e.preventDefault();

        if (!keys.has(k)) {
          keyStarted.set(
            k,
            performance.now()
          );
        }

        keys.add(k);

        releasedKeys.delete(k);
      }


      /*
        If something somehow remains focused / paused,
        do not process E or reset actions.
      */
      if (
        paused ||
        focused
      ) {
        return;
      }


      if (
        k === 'e' &&
        !e.repeat
      ) {
        const point =
          rest
            ? nearby
            : hovered ||
              nearby;

        if (point) {
          activate(point);
        }
      }


      if (
        k === 'r' &&
        !e.repeat
      ) {
        reset();
      }
    }
  );


  window.addEventListener(
    'keyup',
    e => {
      const k =
        e.key.toLowerCase();

      const minimum =
        (
          keyStarted.get(k) ||
          0
        ) +
        70;


      if (
        keys.has(k) &&
        performance.now() <
        minimum
      ) {
        releasedKeys.set(
          k,
          minimum
        );
      }
      else {
        keys.delete(k);

        keyStarted.delete(k);
      }
    }
  );


  window.addEventListener(
    'blur',
    clearInput
  );


  document.addEventListener(
    'visibilitychange',
    () => {
      clearInput();

      last =
        performance.now();

      if (!document.hidden) {
        wake();
      }
    }
  );


  renderer.domElement
    .addEventListener(
      'webglcontextlost',
      e => {
        e.preventDefault();

        paused =
          true;

        cancelAnimationFrame(
          raf
        );

        raf =
          0;

        onFailure();
      }
    );


  function mainShot() {
    const portrait =
      camera.aspect <
      .85;

    // Phone framing follows the character at a closer distance; room geometry stays unchanged.
    const landscapePhone = handheld && camera.aspect >= 1.25;
    const scale = portrait ? .86 : landscapePhone ? .76 : Math.max(1, 1.28 / camera.aspect);
    camera.fov = portrait ? 50 : 43;
    desiredTarget.set(
      robot.position.x * (handheld ? .75 : .1),
      .95,
      -.45 + robot.position.z * (handheld ? .65 : .08)
    );
    desiredCamera.set(
      (portrait ? 5.8 : landscapePhone ? 6.2 : 8.1) * scale,
      (portrait ? 7.6 : landscapePhone ? 9.6 : 10.4) * scale,
      (portrait ? 9.2 : landscapePhone ? 13.2 : 12.8) * scale
    );
    desiredCamera.add(desiredTarget);

  }


  function step(now) {
    raf =
      0;

    const raw =
      (
        now -
        last
      ) /
      1000;

    const dt =
      Math.min(
        raw,
        .045
      );

    last =
      now;


    if (
      document.hidden ||
      paused &&
      !focused
    ) {
      return;
    }


    time +=
      dt;

    stageTime +=
      Math.min(
        raw,
        .25
      );


    // Peeling.

    if (
      stage === 'sealed' ||
      stage === 'peeling'
    ) {
      const progress =
        advancePeel(
          peelState,
          Math.min(
            raw,
            .25
          )
        );

      drawSeal(
        progress
      );
      const cueTime = time % 7;
      const cuePhase = THREE.MathUtils.clamp((cueTime - 1) / 2.2, 0, 1);
      peelArrow.visible = stage === 'sealed' && cueTime > 1 && cueTime < 3.2;
      peelArrow.position.set(-3.8 + cuePhase * 7.4, 4.82 + Math.sin(cuePhase * Math.PI) * .06, 1.26);
      peelArrow.material.opacity = Math.sin(cuePhase * Math.PI) * .65;


      const percent =
        Math.floor(
          progress * 100
        );


      if (
        percent !==
        reportedPeel
      ) {
        reportedPeel =
          percent;

        onPeel?.(
          progress
        );
      }


      flapL.rotation.z =
        flapR.rotation.z =
          0;

      robot.visible =
        false;


      if (
        peelComplete(
          peelState
        )
      ) {
        stage =
          'detaching';

        stageTime =
          0;

        onEntry?.(
          'detaching'
        );
      }
    }


    if (
      stage === 'detaching'
    ) {
      const p =
        Math.min(
          1,
          stageTime /
          .25
        );

      seal.position.x =
        p * 2;

      seal.position.y =
        4.585 +
        p * 1.8;


      if (p === 1) {
        seal.visible =
          false;

        stage =
          'opening';

        stageTime =
          0;

        onEntry?.(
          'opening'
        );
      }
    }


    container.dataset.peelProgress =
      peelState
        .progress
        .toFixed(3);

    container.dataset.flapAngle =
      Math.abs(
        flapL.rotation.z
      ).toFixed(3);


    if (
      stage === 'opening'
    ) {
      const p =
        Math.min(
          1,
          stageTime /
          1.35
        );

      const flap =
        THREE.MathUtils.smoothstep(
          p,
          0,
          1
        );

      flapL.rotation.z =
        flap * 1.85;

      flapR.rotation.z =
        -flap * 1.85;


      if (p === 1) {
        stage =
          'entering';

        stageTime =
          0;

        onEntry?.(
          'entering'
        );
      }
    }


    if (
      stage === 'entering'
    ) {
      const p =
        Math.min(
          1,
          stageTime /
          2.1
        );

      const travel =
        p *
        p *
        p *
        (
          10 +
          p *
          (
            -15 +
            6 * p
          )
        );

      mainShot();


      const roomFov =
        camera.fov;

      const from =
        new THREE.Vector3(
          0,
          2,
          0
        );

      const start =
        new THREE.Spherical()
          .setFromVector3(
            entryCamera
              .clone()
              .sub(from)
          );

      const end =
        new THREE.Spherical()
          .setFromVector3(
            desiredCamera
              .clone()
              .sub(
                desiredTarget
              )
          );


      target.lerpVectors(
        from,
        desiredTarget,
        travel
      );


      const orbit =
        new THREE.Spherical(
          THREE.MathUtils.lerp(
            start.radius,
            end.radius,
            travel
          ),

          THREE.MathUtils.lerp(
            start.phi,
            end.phi,
            travel
          ),

          THREE.MathUtils.lerp(
            start.theta,
            end.theta,
            travel
          )
        );


      camera.position
        .setFromSpherical(
          orbit
        )
        .add(
          target
        );


      camera.fov =
        THREE.MathUtils.lerp(
          40,
          roomFov,
          travel
        );


      camera.updateProjectionMatrix();

      camera.lookAt(
        target
      );

      const boxOpacity = 1 - THREE.MathUtils.smoothstep(p, 0, .42);
      for (const material of packageFadeMaterials) {
        material.opacity = boxOpacity;
        material.depthWrite = boxOpacity > .98;
      }
      packageGroup.visible = boxOpacity > 0;

      robot.visible =
        true;


      if (p === 1) {
        enter();
      }
    }


    if (
      stage === 'room'
    ) {
      for (
        const [
          key,
          until
        ]
        of releasedKeys
      ) {
        if (
          now >=
          until
        ) {
          keys.delete(
            key
          );

          releasedKeys.delete(
            key
          );

          keyStarted.delete(
            key
          );
        }
      }


      const forward =
        (
          keys.has('w') ||
          keys.has('arrowup')
            ? 1
            : 0
        ) -
        (
          keys.has('s') ||
          keys.has('arrowdown')
            ? 1
            : 0
        ) -
        stick.y;


      const sideways =
        (
          keys.has('d') ||
          keys.has('arrowright')
            ? 1
            : 0
        ) -
        (
          keys.has('a') ||
          keys.has('arrowleft')
            ? 1
            : 0
        ) +
        stick.x;


      const length =
        Math.hypot(
          forward,
          sideways
        );


      /*
        Chair / bed also obey movement priority.

        The same movement input exits rest and,
        because interact(rest) clears rest immediately,
        moving is allowed in this same frame.
      */
      if (
        rest &&
        !paused &&
        !focused &&
        shouldLeaveRest(
          forward,
          sideways
        )
      ) {
        interact(rest);
      }


      const moving =
        !paused &&
        !focused &&
        !rest &&
        length > .03;

      const yaw =
        .56;


      if (moving) {
        const f =
          forward /
          length;

        const s =
          sideways /
          length;

        const m =
          Math.min(
            1,
            length
          ) *
          2.6 *
          dt;

        const dx =
          (
            -Math.sin(yaw) *
            f +
            Math.cos(yaw) *
            s
          ) *
          m;

        const dz =
          (
            -Math.cos(yaw) *
            f -
            Math.sin(yaw) *
            s
          ) *
          m;


        moveWithCollisions(
          robot.position,
          dx,
          dz,
          solids
        );


        const a =
          Math.atan2(
            dx,
            dz
          );


        robot.rotation.y +=
          Math.atan2(
            Math.sin(
              a -
              robot.rotation.y
            ),

            Math.cos(
              a -
              robot.rotation.y
            )
          ) *
          Math.min(
            1,
            dt * 16
          );
      }


      resetSealPose();
      if (rest) {
        restProgress = Math.min(1, restProgress + dt / (reduced ? .1 : .5));
        const p = THREE.MathUtils.smoothstep(restProgress, 0, 1);
        const anchor = rest === 'chair'
          ? new THREE.Vector3(1.45, .3, -2.15)
          : new THREE.Vector3(-4.3, 1.15, -2.8);
        robot.position.lerpVectors(restPosition, anchor, p);
        robot.rotation.y = Math.PI;
        robot.rotation.x = 0;
        if (rest === 'chair') {
          torso.position.y = .53 * p;
          torso.scale.z = THREE.MathUtils.lerp(1, .55, p);
          torso.rotation.x = -.08 * p;
          armL.rotation.z = -.25 * p;
          armR.rotation.z = .25 * p;
          armL.rotation.x = -.15 * p;
          armR.rotation.x = -.15 * p;
          sealHead.rotation.x = .05 * p;
        } else {
          torso.position.y = .025 * p;
          torso.rotation.x = .06 * p;
          sealHead.rotation.x = .12 * p;
          armL.rotation.z = -.08 * p;
          armR.rotation.z = .08 * p;
          if (!reduced) torso.scale.y = 1 + Math.sin(time * 1.5) * .009;
        }
      } else if (!reduced) {
        if (moving) {
          const paddle = Math.sin(time * 6);
          armL.rotation.x = paddle * .11;
          armR.rotation.x = -paddle * .11;
          armL.rotation.y = paddle * .12;
          armR.rotation.y = -paddle * .12;
          legL.rotation.y = Math.sin(time * 4) * .09;
          legR.rotation.y = -Math.sin(time * 4) * .09;
          torso.position.y = Math.abs(Math.sin(time * 6)) * .015;
          torso.rotation.z = paddle * .025;
          sealHead.rotation.z = -paddle * .022;
        } else {
          torso.scale.y = 1 + Math.sin(time * 2) * .008;
          torso.rotation.z = Math.sin(time * 1.2) * .008;
          sealHead.rotation.y = Math.sin(time * 1.3) * .028;
          sealHead.rotation.z = Math.sin(time * .85) * .045;
          armL.rotation.y = Math.sin(time * 1.5) * .018;
          armR.rotation.y = -Math.sin(time * 1.5) * .018;
        }
      }
      updateSealCoat();
      const blink = time % 6.2;
      for (const eye of sealEyes) eye.scale.y = reduced || blink > .17
        ? 1 : 1 - Math.sin(blink / .17 * Math.PI) * .88;

      contact.visible =
        !rest;

      contact.position.x =
        robot.position.x;

      contact.position.z =
        robot.position.z;


      const closest =
        rest
          ? {
              ...points.find(
                p =>
                  p.id ===
                  rest
              ),

              verb:
                rest === 'chair'
                  ? 'STAND UP'
                  : 'WAKE UP'
            }
          : nearbyInteraction(
              robot.position,
              points,
              nearby?.id,
              coarse ||
              camera.aspect < .85
            );


      nearby =
        closest;


      const display =
        rest
          ? nearby
          : hovered ||
            nearby;


      if (
        display?.id !==
        prompted?.id ||
        display?.verb !==
        prompted?.verb
      ) {
        prompted =
          display;

        onNearby(
          display?.id ||
          '',

          display?.name ||
          '',

          display?.verb ||
          ''
        );

        container.dataset.nearby =
          nearby?.id ||
          '';
      }


      const highlighted =
        hovered ||
        nearby;


      highlight.visible =
        !!highlighted &&
        !focused &&
        (
          !rest ||
          !!hovered
        );


      if (
        highlighted?.size
      ) {
        highlight.position.copy(
          highlighted.look
        );

        highlight.scale.set(
          ...highlighted.size
        );
      }


      const status = rest
        ? (rest === 'chair' ? 'Sitting' : 'Sleeping')
        : (moving ? 'Moving' : nearby?.name || 'Ready');
      if (status !== lastStatus) {
        lastStatus = status;
        onStatus(status);
      }


      mainShot();


      const shot =
        focused ||
        (
          rest
            ? points.find(
                p =>
                  p.id === rest
              )
            : null
        );


      if (shot) {
        desiredTarget.copy(
          shot.look
        );

        desiredCamera.set(
          ...shot.shot
        );



        camera.fov =
          focused
            ? 49
            : 52;
      }

      else if (
        nearby?.major
      ) {
        desiredTarget.lerp(
          nearby.look,
          .035
        );
      }


      const lerp =
        1 -
        Math.exp(
          -dt * 3.8
        );


      target.lerp(
        desiredTarget,
        lerp
      );

      camera.position.lerp(
        desiredCamera,
        lerp
      );

      camera.updateProjectionMatrix();

      camera.lookAt(
        target
      );
    }


    robot.visible =
      stage === 'room' ||
      stage === 'entering';


    if (!reduced) {
      fingers.forEach(
        (
          f,
          i
        ) => {
          f.rotation.x =
            i < 2
              ? Math.sin(
                  time * .65 +
                  i * .35
                ) *
                .25
              : Math.sin(
                  time * .65
                ) *
                .06;
        }
      );
    }


    // A single transparent pass keeps the five markers inexpensive.
    // Full floating, rotation and breathing animations stay enabled.
    crystals.material.opacity = reduced
      ? .74 + Math.sin(time * 1.0) * .13
      : .72 + Math.sin(time * 1.7) * .17;

    // Crystal markers.

    majors.forEach(
      (
        p,
        i
      ) => {
        const wave =
          Math.sin(
            time *
            (
              reduced
                ? .95
                : 1.55
            ) +
            i * .6
          );


        scratch.position.copy(
          p.look
        );

        scratch.position.y +=
          p.size[1] /
          2 +
          .8 +
          wave *
          (
            reduced
              ? .28
              : .42
          );


        p.marker.copy(
          scratch.position
        );


        const glow = (Math.sin(time * (reduced ? 1.0 : 1.7) + i * .6) + 1) / 2;
        const breath = reduced ? .55 + glow * .70 : .50 + glow * .80;
        breathColor
          .copy(crystalColors[i])
          .lerp(crystalHighlight, reduced ? .04 + glow * .36 : .04 + glow * .46)
          .multiplyScalar(breath);


        crystals.setColorAt(
          i,
          breathColor
        );


        scratch.rotation.set(
          0,
          reduced
            ? .4
            : time * .45,
          0
        );


        const active =
          focused?.id ===
          p.id;


        const scale =
          active
            ? 0
            : (
                hovered?.id ===
                p.id ||
                nearby?.id ===
                p.id ||
                (
                  rest === 'chair' &&
                  p.id === 'hub'
                )
              )
                ? 1.18
                : 1;


        // A golden-ratio silhouette: slightly slender, with equal horizontal axes.
        const crystalWidth = .29;
        scratch.scale.set(
          crystalWidth * scale,
          crystalWidth * 1.618 * scale,
          crystalWidth * scale
        );


        scratch.updateMatrix();


        crystals.setMatrixAt(
          i,
          scratch.matrix
        );
      }
    );


    crystals.instanceMatrix.needsUpdate =
      true;

    crystals.instanceColor.needsUpdate =
      true;


    cursor.visible =
      Math.sin(
        time * 3
      ) > 0;


    roomVisuals.visible = stage === 'opening' || stage === 'entering' || stage === 'room';
    if (roomVisuals.visible) showCRTFrame(Math.floor(time * 6) % frameCountCRT);

    renderer.render(
      scene,
      camera
    );


    frameCount++;

    sampleTime +=
      raw;


    if (
      raw > .026 &&
      raw < .2
    ) {
      slowFrames++;
    }


    if (
      sampleTime >
      4
    ) {
      if (
        quality === 'auto' &&
        frameCount > 30 &&
        slowFrames /
        frameCount >
        .35 &&
        dpr > autoDprFloor
      ) {
        dpr =
          Math.max(
            autoDprFloor,
            dpr - .2
          );

        renderer.setPixelRatio(
          dpr
        );

        dust.visible =
          false;

        resize();

        onQuality?.(
          'auto'
        );
      }

      frameCount =
        0;

      slowFrames =
        0;

      sampleTime =
        0;
    }


    if (
      time % 1 <
      dt
    ) {
      container.dataset.drawCalls =
        String(
          renderer.info.render.calls
        );

      container.dataset.triangles =
        String(
          renderer.info.render.triangles
        );

      container.dataset.dpr =
        dpr.toFixed(2);

      container.dataset.position =
        `${robot.position.x.toFixed(2)},${robot.position.z.toFixed(2)}`;

      container.dataset.stage =
        stage;

      container.dataset.rest =
        rest ||
        '';

      container.dataset.lamp =
        lampOn
          ? 'on'
          : 'off';
    }


    if (
      !paused ||
      (
        focused &&
        (
          target.distanceTo(
            desiredTarget
          ) > .003 ||
          camera.position.distanceTo(
            desiredCamera
          ) > .01
        )
      )
    ) {
      raf =
        requestAnimationFrame(
          step
        );
    }
  }


  function wake() {
    if (
      !raf &&
      !document.hidden
    ) {
      last =
        performance.now();

      raf =
        requestAnimationFrame(
          step
        );
    }
  }


  const packageMaterialClones = new Map();
  packageGroup.traverse(node => {
    if (!node.isMesh) return;
    if (!packageMaterialClones.has(node.material)) {
      const material = node.material.clone();
      material.transparent = true;
      packageMaterialClones.set(node.material, material);
    }
    node.material = packageMaterialClones.get(node.material);
  });
  const packageFadeMaterials = [...packageMaterialClones.values()];

  const roomVisuals = new THREE.Group();

  for (const child of [...scene.children]) {
    if (child !== packageGroup && !child.isLight) roomVisuals.add(child);
  }
  scene.add(roomVisuals);


  onQuality?.(
    quality
  );

  onReady();

  onEntry?.(
    'sealed'
  );

  wake();


  return {
    reset,
    resize,
    peel,
    assistPeel,
    getPeelProgress,
    getSealDragLength() {
      camera.updateMatrixWorld();
      const left = new THREE.Vector3(-4.8, 4.585, .15).project(camera);
      const right = new THREE.Vector3(4.8, 4.585, .15).project(camera);
      return Math.max(100, Math.abs(right.x - left.x) * container.clientWidth * .5 * .92);
    },
    interact,

    setPaused:
      pause,

    setFocus(id) {
      focus(id);

      wake();
    },

    setQuality:
      applyQuality
  };
}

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

  const reduced =
    matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;

  const coarse =
    matchMedia(
      '(pointer: coarse)'
    ).matches;

  const weak =
    coarse ||
    (
      navigator.deviceMemory &&
      navigator.deviceMemory <= 4
    ) ||
    (
      navigator.hardwareConcurrency &&
      navigator.hardwareConcurrency <= 4
    );

  let quality =
    weak
      ? 'light'
      : 'auto';

  let dpr =
    Math.min(
      devicePixelRatio,
      weak
        ? 1
        : 1.5
    );


  const scene =
    new THREE.Scene();

  scene.background =
    new THREE.Color(
      '#dfdacb'
    );


  const renderer =
    new THREE.WebGLRenderer({
      antialias: !weak,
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
    wall: '#e4decb',
    wood: '#b98d5f',
    edge: '#756954',
    cream: '#efe5cb',
    dark: '#344b4a',
    green: '#7e977c',
    sage: '#aebba0',
    orange: '#d68051',
    blue: '#607f8c',
    rose: '#c0907c',
    paper: '#f5efda',
    yellow: '#e5bf73',
    metal: '#7c8e88',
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
      [
        '> welcome_',
        'RESUME.PDF  /  ABOUT ME',
        'REACH ME'
      ],
      '#334b48',
      '#e1e5b9'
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
        '2024    SIGN2SIGN / SVR',
        '2025    WEBGPU / CSCI 379',
        '        OPERATING SYSTEMS',
        '        VIRTUAL ART GALLERY'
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
        title,
        x + 24,
        y + 50
      );

      ctx.font =
        '12px monospace';

      lines.forEach(
        (t, j) =>
          ctx.fillText(
            t,
            x + 24,
            y + 88 +
            j * 27
          )
      );


      if (i === 0) {
        for (
          let j = 0;
          j < 3;
          j++
        ) {
          ctx.fillStyle =
            [
              '#e0bd6f',
              '#c78a67',
              '#a6bea0'
            ][j];

          ctx.fillRect(
            x + 26 +
            j * 68,
            y + 177,
            47,
            32
          );
        }
      }


      if (i === 1) {
        ctx.strokeStyle =
          '#ba7957';

        ctx.beginPath();

        [
          [50, 212],
          [70, 172],
          [90, 200],
          [111, 164],
          [130, 202],
          [150, 177],
          [179, 204]
        ].forEach(
          (
            [a, b],
            j
          ) =>
            j
              ? ctx.lineTo(
                  x + a,
                  y + b
                )
              : ctx.moveTo(
                  x + a,
                  y + b
                )
        );

        ctx.stroke();
      }
    }
  );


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
        [
          '#bf9b70',
          '#c2a078',
          '#c8a67a'
        ][
          (
            row +
            col
          ) % 3
        ]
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
    '#98aca5'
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
      '#a5b7ae'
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
    '#9fa997'
  );

  patch(
    -.35,
    1.05,
    3.16,
    3.01,
    '#b9bea4'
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


  const body =
    new THREE.Mesh(
      new THREE.CylinderGeometry(
        .19,
        .23,
        .48,
        6
      ),
      mat('orange')
    );

  body.position.y =
    .61;

  torso.add(body);


  const helmet =
    new THREE.Mesh(
      new THREE.CylinderGeometry(
        .32,
        .29,
        .39,
        8
      ),
      mat('cream')
    );

  helmet.position.y =
    1.04;

  helmet.scale.z =
    .8;

  torso.add(helmet);


  part(
    torso,
    0,
    1.04,
    .239,
    .44,
    .18,
    .025,
    'dark'
  );

  part(
    torso,
    -.1,
    1.04,
    .26,
    .09,
    .035,
    .012,
    'yellow'
  );

  part(
    torso,
    .1,
    1.04,
    .26,
    .09,
    .035,
    .012,
    'yellow'
  );

  part(
    torso,
    0,
    .64,
    -.22,
    .3,
    .32,
    .15,
    'blue'
  );


  const armL =
    part(
      torso,
      -.28,
      .64,
      0,
      .12,
      .37,
      .15,
      'cream'
    );

  const armR =
    part(
      torso,
      .28,
      .64,
      0,
      .12,
      .37,
      .15,
      'cream'
    );


  function leg(x) {
    const g =
      new THREE.Group();

    g.position.set(
      x,
      .46,
      0
    );

    robot.add(g);

    part(
      g,
      0,
      -.17,
      0,
      .14,
      .34,
      .17,
      'dark'
    );

    part(
      g,
      0,
      -.35,
      .07,
      .19,
      .11,
      .28,
      'cream'
    );

    return g;
  }


  const legL =
    leg(-.125);

  const legR =
    leg(.125);


  part(
    torso,
    .18,
    1.33,
    0,
    .025,
    .27,
    .025,
    'dark'
  );

  part(
    torso,
    .18,
    1.48,
    0,
    .065,
    .065,
    .065,
    'orange'
  );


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
      .72 +
      normals.getX(i) *
      .2 +
      normals.getZ(i) *
      .13;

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
        vertexColors: true
      }),
      5
    );


  const crystalColors = [
    '#81c9dc',
    '#e9b568',
    '#d6ba68',
    '#70c4ad',
    '#93b867'
  ].map(
    c =>
      new THREE.Color(c)
  );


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
        color: '#f9dc9a',
        transparent: true,
        opacity: .8
      })
    );

  highlight.visible =
    false;

  scene.add(highlight);


  // Project monitor live screen.

  const gameCanvas =
    document.createElement(
      'canvas'
    );

  gameCanvas.width =
    256;

  gameCanvas.height =
    160;


  const gc =
    gameCanvas.getContext(
      '2d'
    );


  const gameTexture =
    new THREE.CanvasTexture(
      gameCanvas
    );

  gameTexture.colorSpace =
    THREE.SRGBColorSpace;


  const gameScreen =
    new THREE.Mesh(
      new THREE.PlaneGeometry(
        1.13,
        .73
      ),
      new THREE.MeshBasicMaterial({
        map: gameTexture
      })
    );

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
    .39,
    2.49,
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

  sc.fillStyle =
    '#394f45';

  sc.textAlign =
    'center';

  sc.font =
    'bold 67px monospace';

  sc.fillText(
    "TITUS'S ROOM",
    384,
    119
  );

  sc.font =
    '25px monospace';

  sc.fillText(
    'FIELD LAB 174',
    384,
    176
  );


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


  function reset() {
    robot.position.set(
      .1,
      .04,
      .7
    );

    robot.rotation.set(
      0,
      Math.PI,
      0
    );

    legL.rotation.x =
      legR.rotation.x =
        0;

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
          ? 1
          : weak
            ? 1
            : 1.5
      );

    renderer.setPixelRatio(
      dpr
    );

    dust.visible =
      mode !== 'light' &&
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
          .28 +
          (
            stage === 'sealed' &&
            !reduced
              ? Math.sin(
                  time * 1.5
                ) * .025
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

        legL.rotation.x =
          legR.rotation.x =
            0;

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

    const scale =
      Math.max(
        1,
        1.28 /
        camera.aspect
      );

    camera.fov =
      portrait
        ? 46
        : 43;

    desiredTarget.set(
      robot.position.x *
      .1,

      .95,

      -.45 +
      robot.position.z *
      .08
    );

    desiredCamera.set(
      8.1 * scale,
      10.4 * scale,
      12.8 * scale
    );

    desiredCamera.add(
      desiredTarget
    );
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

      packageGroup.visible =
        p < .25;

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


      if (rest) {
        restProgress =
          Math.min(
            1,
            restProgress /
            1 +
            dt /
            (
              reduced
                ? .1
                : .5
            )
          );


        const p =
          THREE.MathUtils.smoothstep(
            restProgress,
            0,
            1
          );


        const anchor =
          rest === 'chair'
            ? new THREE.Vector3(
                1.45,
                .3,
                -1.87
              )
            : new THREE.Vector3(
                -4.3,
                1.15,
                -2.8
              );


        robot.position
          .lerpVectors(
            restPosition,
            anchor,
            p
          );


        robot.rotation.y =
          rest === 'chair'
            ? Math.PI
            : 0;


        robot.rotation.x =
          rest === 'bed'
            ? -Math.PI /
              2 *
              p
            : 0;


        legL.rotation.x =
          legR.rotation.x =
            rest === 'chair'
              ? -Math.PI /
                2 *
                p
              : 0;
      }

      else if (!reduced) {
        const swing =
          moving
            ? Math.sin(
                time * 15
              ) *
              .42
            : 0;


        legL.rotation.x =
          swing;

        legR.rotation.x =
          -swing;

        armL.rotation.x =
          -swing *
          .7;

        armR.rotation.x =
          swing *
          .7;


        torso.position.y =
          moving
            ? Math.sin(
                time * 30
              ) *
              .015
            : Math.sin(
                time * 2
              ) *
              .009;
      }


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


      onStatus(
        rest ||
        (
          moving
            ? 'Moving'
            : nearby?.name ||
              'Ready'
        )
      );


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
                ? 1.2
                : 1.75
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
              ? .10
              : .16
          );


        p.marker.copy(
          scratch.position
        );


        const breath =
          (
            reduced
              ? .68
              : .55
          ) +
          (
            reduced
              ? .42
              : .55
          ) *
          (
            wave +
            1
          ) /
          2;


        breathColor
          .copy(
            crystalColors[i]
          )
          .multiplyScalar(
            breath
          );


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


        scratch.scale.set(
          .23 * scale,
          .36 * scale,
          .23 * scale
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


    // Projects monitor animation.

    if (
      Math.floor(
        time * 6
      ) !==
      Math.floor(
        (
          time -
          dt
        ) * 6
      )
    ) {
      gc.fillStyle =
        '#293f45';

      gc.fillRect(
        0,
        0,
        256,
        160
      );


      gc.fillStyle =
        '#ebe0bf';

      gc.font =
        '12px monospace';

      gc.fillText(
        'PROJECTS',
        15,
        20
      );


      gc.strokeStyle =
        '#94c4c8';

      gc.lineWidth =
        2;

      gc.beginPath();


      for (
        let i = 0;
        i < 6;
        i++
      ) {
        const angle =
          time * .4 +
          i *
          Math.PI /
          3;

        const x =
          128 +
          Math.cos(
            angle
          ) *
          46;

        const y =
          88 +
          Math.sin(
            angle
          ) *
          36;

        if (i) {
          gc.lineTo(
            x,
            y
          );
        }
        else {
          gc.moveTo(
            x,
            y
          );
        }
      }


      gc.closePath();

      gc.stroke();


      gc.fillStyle =
        '#de8853';


      for (
        let i = 0;
        i < 12;
        i++
      ) {
        const x =
          25 +
          (
            i * 37 +
            time * 13
          ) %
          205;

        const y =
          45 +
          (
            i * 23
          ) %
          92;

        gc.fillRect(
          x,
          y,
          3,
          3
        );
      }


      gc.fillStyle =
        '#b0bb96';

      gc.font =
        '10px monospace';

      gc.fillText(
        'mesh / particles / shader',
        15,
        146
      );


      gameTexture.needsUpdate =
        true;
    }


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
        dpr > .85
      ) {
        dpr =
          Math.max(
            .8,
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
    peel,
    assistPeel,
    getPeelProgress,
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
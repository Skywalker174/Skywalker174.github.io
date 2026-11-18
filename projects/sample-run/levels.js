// Levels are plain text so they are easy to read and edit. Every row is 28 tiles wide.
//   #  wall / floor            S  seal start            D  drone start
//   g  grate  (blocks the seal, the drone flies through)
//   x  static field (blocks the drone, the seal walks through)
//   1  floor plate (only the seal is heavy enough)      !  shutter, open while a plate is held
//   c  crystal sample (collect all of them)             H  hatch (opens when every sample is in)
// A gap in the floor is a pit: the seal must not fall in.
export const LEVELS = [
  {
    name: 'Step Up',
    hint: 'Drone: park beside the ledge and unfold. Seal: climb on it.',
    rows: [
      '############################',
      '#..........................#',
      '#..........................#',
      '#..........................#',
      '#.....ggg..................#',
      '#.....gcg...........c...H..#',
      '#..D..ggg.......############',
      '#...............############',
      '#.S.............############',
      '############################',
      '############################',
      '############################'
    ]
  },
  {
    name: 'Hold the Door',
    hint: 'Seal: stand on the plate. Drone: the shutter is open only while it does.',
    rows: [
      '############################',
      '#............#.............#',
      '#............!.............#',
      '#............!......c......#',
      '#............#.............#',
      '#............#.............#',
      '#..D.........#.............#',
      '#......xxx...#.............#',
      '#S.1...xcx.H.#.............#',
      '############################',
      '############################',
      '############################'
    ]
  },
  {
    name: 'Relay',
    hint: 'Bridge the pit, hold the plate, then one last step up.',
    rows: [
      '############################',
      '#...................#####..#',
      '#...................!.c.#..#',
      '#...................#####..#',
      '#..........................#',
      '#..D.....................H.#',
      '#..........c..........######',
      '#...xxx...............######',
      '#.S.xcx.........1.....######',
      '########......##############',
      '########......##############',
      '############################'
    ]
  }
];

// A landmark vignette for each district, centred on its plaza.
import {
  BRICK,
  CONCRETE,
  GLASS,
  LIMESTONE,
  office,
  waterTower,
  type Walls,
} from './buildings.ts';
import {
  block,
  box,
  dot,
  line,
  NAVY,
  oval,
  poly,
  random,
  ring,
  SAND,
  SHADOW,
  STEEL,
  WHITE,
} from './canvas.ts';
import { flag, letters, tree } from './details.ts';

function midtown() {
  office(-50, -8, 24, 28, 6, BRICK);
  office(45, -14, 32, 26, 8, GLASS, true);
  office(-5, 2, 40, 38, 4, LIMESTONE);

  // The stepped tower and its mast.
  for (const [width, base, h] of [
    [29, -43, 14],
    [21, -65, 44],
    [14, -114, 10],
    [8, -128, 6],
  ]) {
    block(-5, base, width, width, h, '#edd29a', '#957450', WHITE);
    for (const side of [-1, 1])
      for (let j = 2; j < width; j += 4) {
        const x = -5 + side * j;
        const y = base - j / 2 - h;
        box(x, y, 2, h - 1, side < 0 ? '#576376' : '#283859');
        for (let k = 2; k < h - 1; k += 5)
          box(x, y + k, 2, 1, side < 0 ? SAND : '#b28b54');
      }
  }
  box(-8, -148, 6, 12, STEEL);
  box(-8, -148, 3, 12, WHITE);
  box(-6, -155, 2, 9, NAVY);
  box(-6, -155, 1, 9, WHITE);
  box(-7, -156, 3, 2, 'red');

  office(24, 8, 38, 24, 2, BRICK);
  box(-9, -39, 36, 11, NAVY);
  letters(['P', 'R', 'E', 'S', 'S'], -5, -37, WHITE);
}

function park() {
  oval(-20, -3, 59, 16, '#4b902f');
  oval(-21, -4, 55, 14, '#288cad');
  for (let n = 0; n < 20; n++) box(random(72) - 60, random(12) - 10, 5, 1, '#8cdee5');
  for (let j = 0; j < 6; j++) tree(-63 + j * 9, -21, 19 + random(12));

  // A castle above the pond.
  office(37, -7, 40, 26, 2, LIMESTONE);
  block(23, -17, 13, 13, 40, '#efd7a6', '#a37551', SAND);
  poly(
    [
      [8, -62],
      [23, -86],
      [38, -62],
      [23, -55],
    ],
    '#37526a',
  );
  poly(
    [
      [8, -62],
      [23, -86],
      [23, -55],
    ],
    '#648fa0',
  );
  flag(23, -84, 15);
  for (const x of [13, 18, 26, 31]) box(x, -51, 3, 8, NAVY);
  for (let j = 0; j < 7; j++)
    block(37 - j * 6, -28 - j * 3, 4, 4, 6, SAND, '#997345', WHITE);

  // The arched footbridge.
  for (let x = -62; x <= -8; x++) {
    const y = -Math.round(12 * (1 - ((x + 35) / 27) ** 2));
    box(x, y, 1, 4, WHITE);
    dot(x, y + 4, SHADOW);
    if (x % 4 === 0) box(x, y - 5, 1, 5, SAND);
    dot(x, y - 5, WHITE);
  }
  tree(57, -1, 29);
  tree(47, 6, 17);
}

function queens() {
  // Observation towers.
  for (const x of [49, 65]) {
    box(x - 3, -69, 6, 62, STEEL);
    box(x - 3, -69, 2, 62, WHITE);
    for (const y of [-70, -47]) {
      oval(x, y, 12, 5, STEEL);
      oval(x, y - 3, 12, 5, WHITE);
    }
  }

  // The globe in its basin.
  oval(-10, -8, 50, 13, '#277dac');
  ring(-10, -8, 51, 14, WHITE);
  block(-10, -4, 10, 10, 15, STEEL, SHADOW, WHITE);
  const x = -10;
  const y = -58;
  oval(x, y, 34, 34, '#287292');
  for (const r of [10, 23, 31, 34]) {
    ring(x, y, r, 34, '#bddeea');
    ring(x, y, 34, r, '#afccd5');
  }
  for (const [u, v, w, h] of [
    [-15, -14, 12, 6],
    [-9, -8, 7, 5],
    [-4, 1, 7, 5],
    [-1, 8, 5, 8],
    [0, 14, 3, 7],
    [17, -14, 9, 6],
    [19, -2, 9, 9],
    [21, 7, 4, 7],
  ])
    oval(x + u, y + v, w, h, '#d7dfda');
  ring(x, y, 41, 14, WHITE, -18);
  ring(x, y, 40, 16, SAND, 19);
  ring(x, y, 35, 35, WHITE);
}

function waterfrontWorks() {
  for (let i = 0; i < 4; i++) {
    const x = -51 + i * 16;
    box(x, -98, 10, 78, '#863d32');
    box(x, -98, 4, 78, '#d86a42');
    for (let y = -98; y < -68; y += 12) box(x, y, 10, 6, WHITE);
    box(x - 1, -99, 12, 3, SHADOW);
  }
  office(38, -12, 26, 26, 7, GLASS, true);
  office(1, 1, 62, 32, 3, BRICK);
  for (let j = 0; j < 2; j++) box(-42 + j * 32, -59, 2, 20, NAVY);
  letters(['P', 'E', 'P', 'S', 'I'], -40, -58, NAVY);
  letters(['P', 'E', 'P', 'S', 'I'], -41, -59, '#ff3920');
}

function boardwalk() {
  const red = '#c52433';

  // The parachute tower.
  for (let j = 0; j < 4; j++) {
    line(40 + j * 6, -6, 47 + j * 2, -102, red);
    for (let y = -88; y < -10; y += 12) line(42, y, 56, y + 12, red);
  }
  oval(50, -100, 20, 6, red);
  ring(50, -103, 20, 6, WHITE);
  for (let j = -2; j <= 2; j++) line(50, -115, 50 + 9 * j, -103, red);

  // The big wheel.
  for (const x of [-50, -8])
    for (let j = 0; j < 4; j++) line(x + j, 0, -27 + j, -52, NAVY);
  for (let j = 0; j < 16; j++) {
    const a = (j * Math.PI) / 8;
    const x = -26 + 43 * Math.cos(a);
    const y = -54 + 43 * Math.sin(a);
    line(-26, -54, x, y, WHITE);
    box(x - 4, y, 9, 7, NAVY);
    box(x - 3, y, 7, 5, [red, '#ffdb19', '#46c8f5'][j % 3]);
  }
  for (const r of [24, 40, 42, 43]) ring(-26, -54, r, r, r === 42 ? WHITE : red);
  oval(-26, -54, 8, 8, red);
  oval(-26, -54, 4, 4, SAND);

  // Beach huts.
  for (let j = 0; j < 3; j++) {
    const x = 13 + j * 14;
    box(x, -16, 14, 15, WHITE);
    box(x + 2, -11, 10, 7, NAVY);
    poly(
      [
        [x - 2, -15],
        [x + 7, -30],
        [x + 16, -15],
      ],
      j === 1 ? '#2171cc' : red,
    );
  }
}

function soho() {
  const lofts: [x: number, y: number, walls: Walls][] = [
    [-36, -16, BRICK],
    [39, -14, LIMESTONE],
    [1, 5, CONCRETE],
  ];
  for (const [x, y, walls] of lofts) {
    office(x, y, 34, 32, 5, walls);
    // Fire escapes.
    for (let k = 0; k < 4; k++) {
      const v = y - 18 - k * 8;
      line(x - 28, v - 5, x - 10, v + 4, NAVY);
      line(x - 28, v - 6, x - 10, v + 3, NAVY);
      line(x - 25, v - 5, x - 14, v - 8, NAVY);
    }
    // Striped awnings.
    for (let j = 0; j < 33; j++)
      line(
        x - j,
        y - 11 - (j >> 1),
        x - j - 6,
        y - 6 - (j >> 1),
        j % 8 < 4 ? WHITE : '#da3731',
      );
  }
  waterTower(37, -82);
  waterTower(-43, -83);
}

function downtown() {
  office(-43, -10, 27, 26, 7, BRICK);
  office(52, -9, 21, 25, 8, CONCRETE);

  // The tapered glass tower.
  poly(
    [
      [-29, -12],
      [-15, -113],
      [16, -113],
      [32, -12],
      [1, 4],
    ],
    '#28659e',
  );
  poly(
    [
      [-29, -12],
      [-15, -113],
      [1, 4],
    ],
    '#ade7ef',
  );
  poly(
    [
      [1, 4],
      [16, -113],
      [32, -12],
    ],
    '#65c3e2',
  );
  for (let j = 0; j < 24; j++)
    line(-28 + j * 0.6, -13 - j * 4, 31 - j * 0.6, -13 - j * 4, '#c6eef688');
  line(1, 3, 16, -113, WHITE);
  line(-15, -112, 1, 3, WHITE);
  box(-15, -115, 32, 4, WHITE);
  box(-1, -148, 2, 34, WHITE);
  dot(-1, -149, 'red');

  office(-17, 6, 24, 20, 3, LIMESTONE);
  office(38, 3, 21, 18, 4, GLASS);
}

function brownstones() {
  const rust: Walls = ['#bc7148', '#6a3c34', '#efaf72', '#653730'];
  for (let i = 0; i < 4; i++) {
    const x = 39 - i * 25;
    const y = 8 - i * 9;
    office(x, y, 25, 23, 4, i % 2 ? BRICK : rust);
    box(x - 12, y - 19, 8, 13, NAVY);
    box(x - 11, y - 16, 6, 10, '#943a28');
    // The stoop and its railings.
    for (let k = 0; k < 6; k++)
      block(x - 10 - k * 2, y - 3 + k * 2, 9, 3, 2, '#965235', '#603b31', '#e9b58c');
    line(x - 10, y - 13, x - 21, y + 4, NAVY);
    line(x - 19, y - 17, x - 30, y, NAVY);
  }
  tree(57, 0, 30);
  tree(-53, 1, 20);
}

const VIGNETTES = [
  midtown,
  park,
  queens,
  waterfrontWorks,
  boardwalk,
  soho,
  downtown,
  brownstones,
];

export function neighborhood(i: number) {
  VIGNETTES[i]();
}

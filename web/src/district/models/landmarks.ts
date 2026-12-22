// A small version of each neighbourhood on the City Map, centred on the plaza.
import { cistern } from './buildings.ts';
import { NAVY, SAND, SHADOW, STEEL, WHITE } from './palette.ts';
import { Shape, type Tone } from './shape.ts';

const RED: Tone = ['#db3538', '#8e1d27', '#ff8a72'],
  PALE: Tone = [WHITE, '#adc0ce', WHITE],
  DARK: Tone = [NAVY, NAVY, NAVY];
const place: ((s: Shape) => void)[] = [
  midtown,
  park,
  queens,
  waterfrontWorks,
  boardwalk,
  soho,
  downtown,
  brownstones,
];

export function landmark(district: number) {
  const s = new Shape();
  place[district % place.length](s);
  return s;
}

function midtown(s: Shape) {
  s.office(-30, 0.5, 26, 26, 30, 4, 'brick');
  s.office(32, 0.5, -28, 28, 26, 5, 'glass');
  let y = s.office(0, 0.5, 0, 38, 38, 3, 'limestone');
  for (const [w, h] of [
    [26, 22],
    [18, 18],
    [10, 8],
  ]) {
    s.solid(0, y, 0, w, h, w, ['#edd29a', '#957450', WHITE]);
    for (let k = 3; k < w / 2; k += 5)
      for (const side of [-k, k])
        s.box(side, y + 2, 0, 2, h - 3, w + 0.6, ['#576376', '#283859', SAND]).box(
          0,
          y + 2,
          side,
          w + 0.6,
          h - 3,
          2,
          ['#576376', '#283859', SAND],
        );
    y += h;
  }
  s.taper(0, y, 0, 5, 5, 1, 1, 18, [WHITE, STEEL, WHITE]);
}
function park(s: Shape) {
  s.round(-14, 0.5, 14, 34, 34, 0.6, ['#4b902f'], '#4b902f', 16).round(
    -14,
    1.1,
    14,
    30,
    30,
    0.2,
    ['#288cad'],
    '#288cad',
    16,
  );
  for (let j = -2; j <= 2; j++) s.box(-14 + j * 9, 2, 14 + j * 9, 10, 3, 10, PALE);
  s.office(24, 0.5, -24, 34, 28, 2, 'limestone');
  s.solid(12, 0.5, -32, 14, 34, 14, ['#efd7a6', '#a37551', SAND]).taper(
    12,
    34.5,
    -32,
    17,
    17,
    0,
    0,
    18,
    ['#648fa0', '#37526a', WHITE],
  );
}
function queens(s: Shape) {
  s.round(0, 0.5, 0, 34, 34, 1.5, [WHITE, STEEL], '#277dac', 16);
  s.taper(0, 2, 0, 14, 14, 6, 6, 16, [STEEL, SHADOW, WHITE]);
  const water = ['#5aa9c2', '#287292', '#1c5877'],
    r = 24,
    y = 42;
  for (let k = -4; k < 4; k++) {
    const at = (n: number) => ((n / 4) * Math.PI) / 2,
      low = Math.sin(at(k)) * r;
    s.round(
      0,
      y + low,
      0,
      Math.cos(at(k)) * r,
      Math.cos(at(k + 1)) * r,
      Math.sin(at(k + 1)) * r - low,
      k % 2 ? water : ['#d7dfda', '#8fb0a8', '#6d8f88'],
      undefined,
      16,
    );
  }
  for (const h of [-9, 0, 9]) {
    const ring = Math.sqrt(r * r - h * h) + 2;
    s.round(0, y + h, 0, ring, ring, 1.5, [WHITE, '#bddeea', '#7fa9b8'], WHITE, 16);
  }
  s.hit(0, 2, 0, 40, 64, 40);
}
function waterfrontWorks(s: Shape) {
  const roof = s.office(0, 0.5, 8, 60, 34, 3, 'brick');
  for (let k = -1; k <= 2; k++) {
    s.solid(k * 15 - 8, 0.5, -22, 8, 62, 8, ['#d86a42', '#863d32', SHADOW]);
    for (const y of [48, 57]) s.box(k * 15 - 8, y, -22, 8.6, 4, 8.6, PALE);
  }
  for (const x of [-18, 18]) s.box(x, roof, 8, 2, 8, 2, DARK);
  s.box(0, roof + 5, 8, 50, 9, 2, ['#ff3920', '#8e1d27', NAVY]);
}
function boardwalk(s: Shape) {
  const y = 34,
    r = 28,
    z = -8;
  const rim = (k: number): [number, number] => [
    r * Math.cos((k * Math.PI) / 8),
    y + r * Math.sin((k * Math.PI) / 8),
  ];
  // Both sides of the wheel, so it reads the same from either shore.
  for (let k = 0; k < 16; k++) {
    const [a, b] = rim(k),
      [c, d] = rim(k + 1),
      x = (w: number) => w * 0.9,
      h = (v: number) => y + (v - y) * 0.9;
    s.face(
      [
        [a, b, z + 2],
        [c, d, z + 2],
        [x(c), h(d), z + 2],
        [x(a), h(b), z + 2],
      ],
      RED[0],
    );
    s.face(
      [
        [c, d, z - 2],
        [a, b, z - 2],
        [x(a), h(b), z - 2],
        [x(c), h(d), z - 2],
      ],
      RED[0],
    );
    s.face(
      [
        [a, b, z - 2],
        [c, d, z - 2],
        [c, d, z + 2],
        [a, b, z + 2],
      ],
      RED[1],
    );
    s.face(
      [
        [x(a), h(b), z + 2],
        [x(c), h(d), z + 2],
        [x(c), h(d), z - 2],
        [x(a), h(b), z - 2],
      ],
      RED[1],
    );
    s.box(a, b - 3, z, 6, 5, 7, [[RED[0], '#ffdb19', '#46c8f5'][k % 3], SHADOW, WHITE]);
  }
  for (const n of [0, 2, 4, 6]) {
    const [a, b] = rim(n),
      dx = ((b - y) / r) * 0.7,
      dy = (a / r) * 0.7;
    for (const side of [1, -1])
      s.face(
        [
          [a + side * dx, b - side * dy, z + side * 0.5],
          [a - side * dx, b + side * dy, z + side * 0.5],
          [-a - side * dx, 2 * y - b + side * dy, z + side * 0.5],
          [-a + side * dx, 2 * y - b - side * dy, z + side * 0.5],
        ],
        WHITE,
      );
  }
  for (const side of [-5, 5])
    s.taper(0, 0.5, z + side, 16, 2, 3, 2, y, [NAVY, NAVY, SAND]);
  s.hit(0, 0.5, z, 54, 62, 8);
  s.taper(34, 0.5, 34, 14, 14, 5, 5, 66, RED)
    .box(34, 66, 34, 22, 3, 22, RED)
    .box(34, 69, 34, 14, 2, 14, PALE)
    .hit(34, 0.5, 34, 12, 70, 12);
  for (let k = 0; k < 3; k++)
    s.box(-34 + k * 17, 0.5, 36, 14, 12, 14, PALE).taper(
      -34 + k * 17,
      12.5,
      36,
      17,
      17,
      0,
      0,
      9,
      k === 1 ? ['#2171cc', '#174f8f', WHITE] : RED,
    );
}
function soho(s: Shape) {
  for (const [x, z, name] of [
    [-26, -24, 'brick'],
    [28, -18, 'limestone'],
    [0, 24, 'concrete'],
  ] as const) {
    const roof = s.office(x, 0.5, z, 38, 30, 4, name);
    for (let k = 1; k < 4; k++) s.box(x - 8, k * 8 + 1, z, 14, 1, 34, DARK);
    cistern(s, x + 8, roof, z - 4);
  }
}
function downtown(s: Shape) {
  s.office(-30, 0.5, -26, 26, 24, 4, 'brick');
  s.office(32, 0.5, 28, 24, 24, 5, 'concrete');
  s.taper(0, 0.5, 0, 36, 36, 20, 20, 82, ['#ade7ef', '#28659e', WHITE]);
  for (let k = 1; k < 16; k++) {
    const w = 36 - (16 * k) / 16 + 0.4;
    s.box(0, k * 5, 0, w, 0.5, w, ['#65c3e2', '#1f5486', '#65c3e2']);
  }
  s.taper(0, 82.5, 0, 3, 3, 0.6, 0.6, 24, PALE).hit(0, 0.5, 0, 30, 82, 30);
}
function brownstones(s: Shape) {
  for (let k = 0; k < 4; k++) {
    const x = -36 + k * 24;
    s.office(x, 0.5, 0, 22, 30, 3, k % 2 ? 'brick' : 'red');
    for (const side of [-1, 1])
      for (let j = 0; j < 4; j++)
        s.box(x - 5, 0.5 + j * 2, side * (24 - j * 2.4), 8, 2, 2.4, [
          '#e9b58c',
          '#603b31',
          '#e9b58c',
        ]).box(x - 5, 0.5, side * (24 - j * 2.4), 8, j * 2, 2.4, [
          '#965235',
          '#603b31',
          '#965235',
        ]);
    for (const side of [-1, 1])
      s.box(x - 5, 8, side * 15, 7, 10, 1, ['#943a28', '#6a3c34', WHITE]);
  }
}

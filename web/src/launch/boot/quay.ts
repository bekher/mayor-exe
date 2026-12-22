import { between, bitmap, box, ink, smooth, type Surface } from './pixels.ts';
import type { Place } from './skyline.ts';

const LINE = ink('#17122b');
const WHITE = ink('#fbf5e4');
const SHADE = ink('#bfb5cc');
const RED = ink('#d8413f');
const GOLD = ink('#ffd84d');
const CYAN = ink('#8ff5e2');
const TEAL = ink('#17998f');
const TEAL_DARK = ink('#0c7478');
const NAVY = ink('#142039');

/** k outline, w enamel, s shade, v visor, e eye, m moustache, g gold, r sash, h and j hat. */
const COLORS: Record<string, number> = {
  k: LINE,
  w: WHITE,
  s: SHADE,
  v: ink('#241b46'),
  e: CYAN,
  m: ink('#5b4470'),
  g: GOLD,
  r: RED,
  h: ink('#46346c'),
  j: ink('#9a7fc0'),
};

const HAT = [
  '....kkkkkkkkkkk....',
  '....khhhhhhhhjk....',
  '....khhhhhhhhjk....',
  '....khhhhhhhhjk....',
  '....krrrrrrrrrk....',
  '....krrrrrrrrrk....',
  '.kkkkhhhhhhhhjkkkk.',
  '.khhhhhhhhhhhhhhjk.',
  '..kkkkkkkkkkkkkkk..',
];
const HEAD = [
  '..kkkkkkkkkkkkkkk..',
  '.kwwwwwwwwwwwwwssk.',
  '.kwwwwwwwwwwwwwssk.',
  'kkwvvvvvvvvvvvvvskk',
  'gkwvveevvvvveevvskg',
  'gkwvveevvvvveevvskg',
  'gkwvvvvvvvvvvvvvskg',
  'kkwwwwwwwwwwwwwsskk',
  '.kwwmwwmmwmmwwmwsk.',
  '.kwwmmmmmwmmmmmwsk.',
  '.kwwwmmmwwwmmmwssk.',
  '..kkkkkkkkkkkkkkk..',
];
const BODY = [
  '.kkkkkkkkkkkkk.',
  'krrrwwwwwwwwssk',
  'kwrrrrwwwwwwssk',
  'kwwrrrrwwwwwssk',
  'kwwwwrrrrwwwssk',
  'kwwwwwrrgggwssk',
  'kwwwwwwrgggwssk',
  'kwwwwwwwgggrssk',
  'kwwwwwwwwwrrrsk',
  '.kkkkkkkkkkkkk.',
  '...kssk.kssk...',
  '...kssk.kssk...',
  '..kkkkk.kkkkk..',
];

/** The city flag: its own skyline over a line of water. */
const FLAG = [
  'tttttttttttttttttttt',
  'tttttttttttttttttttt',
  'ttttttttgggttttttttt',
  'ttttttttgggttttttttt',
  'tttttggggggttttttttt',
  'tttttgggggggggtttttt',
  'tttttgkgkgkgkgtttttt',
  'tttttgggggggggtttttt',
  'tttttgkgkgkgkgtttttt',
  'wwwwwwwwwwwwwwwwwwww',
  'tttttttttttttttttttt',
  'tttttttttttttttttttt',
];

/** From the middle of the picture. */
const EDGE = -17;
const POLE = -26;
const MAYOR = -54;

/** The quay is this far below the waterline, and the top of the pole this far above. */
const GROUND = 36;
const TOP = 44;

const HOIST = [900, 3000] as const;
const GREETING = [3150, 3450] as const;

export function quay(s: Surface, { middle, horizon }: Place, time: number) {
  const ground = horizon + GROUND;
  const edge = middle + EDGE;

  // Paving, wall, and the shadow of the wall on the water.
  box(s, 0, ground + 14, edge - 1, 3, ink('#142a50'));
  box(s, 0, ground, edge, 14, ink('#5a4c74'));
  for (let j = 0; j < 3; j++) {
    const joint = ground + 4 + j * 4;
    box(s, 0, joint, edge, 1, ink('#443861'));
    for (let x = edge - 6 - (j & 1) * 6; x > 0; x -= 12)
      box(s, x, joint, 1, 4, ink('#443861'));
  }
  box(s, 0, ground, edge + 1, 1, ink('#ffe0ae'));
  box(s, 0, ground + 1, edge + 1, 2, ink('#c69a92'));
  box(s, edge - 1, ground + 3, 1, 11, ink('#8d6f90'));

  // Two bollards, one with a coil of rope.
  for (const x of [edge - 5, middle - 74]) {
    box(s, x, ground - 4, 4, 4, NAVY);
    box(s, x - 1, ground - 5, 6, 2, NAVY);
    box(s, x, ground - 5, 4, 1, ink('#7d86b4'));
  }

  const hoisted = smooth(between(time, ...HOIST));
  const pole = middle + POLE;
  box(s, pole, horizon - TOP, 2, TOP + GROUND, ink('#f1e6d2'));
  box(s, pole + 1, horizon - TOP, 1, TOP + GROUND, ink('#a893a8'));
  box(s, pole - 1, horizon - TOP - 3, 4, 3, GOLD);
  box(s, pole - 2, ground - 3, 6, 3, NAVY);
  box(s, pole - 2, horizon - TOP + 3, 1, TOP + GROUND - 8, ink('#cdb48f'));
  flag(s, pole + 2, ground - 20 - Math.round(hoisted * (GROUND + TOP - 21)), time);
  mayor(s, middle + MAYOR, ground, pole - 3, time);
}

function flag(s: Surface, x: number, y: number, time: number) {
  for (let i = 0; i < FLAG[0].length; i++) {
    // The free end moves most. The cloth is darker where it turns away.
    const phase = i / 3 - time / 270;
    const lift = Math.round(Math.sin(phase) * Math.min(1.4, i / 6));
    const field = Math.cos(phase) < -0.45 && i > 2 ? TEAL_DARK : TEAL;
    const colors: Record<string, number> = { t: field, g: GOLD, k: NAVY, w: WHITE };
    FLAG.forEach((row, j) => box(s, x + i, y + j + lift, 1, 1, colors[row[i]]));
  }
}

function mayor(s: Surface, x: number, ground: number, rope: number, time: number) {
  const hauling = time > HOIST[0] && time < HOIST[1];
  // One long pull after the other, two in a second.
  const pull = hauling ? Math.abs((((time - HOIST[0]) / 500) % 1) * 2 - 1) : 0.5;
  const nod = hauling && pull < 0.4 ? 1 : 0;
  const greeting = smooth(between(time, ...GREETING));

  const body = ground - BODY.length;
  const head = body - HEAD.length + 1 + nod;
  const hat = head - HAT.length + 1 - Math.round(greeting * 7);

  arm(s, x + 15, body + 3, rope, body + 3 - Math.round(pull * 9));
  bitmap(s, BODY, COLORS, x + 2, body);
  const open = time < 1900 || time > 2030;
  bitmap(s, HEAD, open ? COLORS : { ...COLORS, e: COLORS.v }, x, head);
  bitmap(s, HAT, COLORS, x, hat);
  if (greeting > 0) {
    // By way of the elbow, around the head.
    const brim = hat + 7;
    arm(s, x + 1, body + 3, x - 4, body - 2);
    arm(s, x - 4, body - 2, x - 1, brim);
  } else arm(s, x + 1, body + 3, x, body + 7);
}

/** An outlined limb that ends in a white glove. */
function arm(s: Surface, x: number, y: number, a: number, b: number) {
  const steps = Math.max(Math.abs(a - x), Math.abs(b - y), 1);
  const along = (n: number): [number, number] => [
    Math.round(x + ((a - x) * n) / steps),
    Math.round(y + ((b - y) * n) / steps),
  ];
  for (let n = 0; n <= steps; n++) {
    const [i, j] = along(n);
    box(s, i - 1, j - 1, 4, 4, LINE);
  }
  for (let n = 0; n <= steps; n++) {
    const [i, j] = along(n);
    box(s, i, j, 2, 2, n > steps - 3 ? WHITE : SHADE);
  }
}

const BUOYS = 7;
const CROSSING = [600, 3500] as const;

/** The progress of the start: a ferry crosses, and each buoy it reaches lights up. */
export function ferry(s: Surface, { middle, horizon }: Place, time: number) {
  const x = middle - 70 + Math.round(smooth(between(time, ...CROSSING)) * 102);
  const y = horizon + 19 + (Math.sin(time / 480) > 0.3 ? 1 : 0);
  const bow = x + 36;
  const moving = time > CROSSING[0] && time < CROSSING[1] - 200;

  // Smoke, left behind a little
  if (moving)
    [0, 1, 2].forEach((n) => {
      const age = (time / 900 + n / 3) % 1;
      const size = 2 + Math.round(age * 2);
      const left = x + 9 - Math.round(age * 13);
      box(s, left, y - 14 - Math.round(age * 6), size, size, SHADE);
    });

  // Funnel, cabins and hull
  box(s, x + 9, y - 13, 5, 7, TEAL_DARK);
  box(s, x + 9, y - 13, 5, 1, NAVY);
  box(s, x + 9, y - 11, 5, 2, GOLD);
  box(s, x + 19, y - 11, 10, 5, WHITE);
  box(s, x + 18, y - 12, 12, 1, RED);
  box(s, x + 21, y - 10, 7, 2, NAVY);
  box(s, x + 5, y - 6, 26, 6, WHITE);
  box(s, x + 5, y - 6, 26, 1, SHADE);
  for (let i = 0; i < 6; i++)
    box(s, x + 7 + i * 4, y - 4, 2, 2, time > 700 + i * 90 ? GOLD : NAVY);
  box(s, x, y, 36, 1, WHITE);
  box(s, x, y + 1, 35, 2, RED);
  box(s, x + 1, y + 3, 32, 2, ink('#93284a'));
  box(s, x + 2, y + 5, 29, 1, NAVY);

  // Foam
  const foam = ink('#cdeef0');
  if (moving) {
    box(s, bow - 5, y + 5, 7, 1, foam);
    box(s, x - 9, y + 5, 9, 1, foam);
    box(s, x - 18, y + 6, 7, 1, foam);
  }

  for (let n = 0; n < BUOYS; n++) {
    const left = middle - 12 + n * 13;
    const top = horizon + 29;
    // The ferry stops at the last one.
    const lit = bow >= left + 2;
    if (lit) {
      box(s, left - 1, top, 5, 1, ink('#ffb03b'));
      box(s, left, top - 1, 3, 3, ink('#ffb03b'));
    }
    box(s, left + 1, top, 1, 1, lit ? WHITE : NAVY);
    box(s, left + 1, top + 1, 1, 1, lit ? GOLD : ink('#6f7fa8'));
    box(s, left, top + 2, 3, 1, NAVY);
    box(s, left, top + 3, 3, 1, RED);
    box(s, left - 1, top + 4, 5, 1, WHITE);
    box(s, left - 1, top + 5, 5, 1, RED);
    box(s, left - 1, top + 6, 5, 1, NAVY);
  }
}

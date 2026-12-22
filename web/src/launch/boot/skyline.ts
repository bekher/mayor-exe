import {
  between,
  bitmap,
  box,
  chance,
  dither,
  ink,
  mix,
  smooth,
  type Surface,
} from './pixels.ts';

/** Where things stand. Everything is placed from the middle and the waterline. */
export interface Place {
  middle: number;
  horizon: number;
}

/** From the middle of the night to the sun itself. */
const SKY = [
  '#0d1330',
  '#151c48',
  '#232862',
  '#3c3279',
  '#5f3d86',
  '#8c4a8a',
  '#bb5b82',
  '#e07672',
  '#f59a68',
  '#ffc274',
  '#ffe298',
].map(ink);
const WATER = ['#4a93b0', '#2f7ba4', '#226694', '#1b5283', '#16406d', '#112f57'].map(ink);
const NIGHT_WATER = ink('#0d1838');
const GLINT = ink('#8fd0d8');
const STAR = ink('#ccd6f7');
const EMBER = ink('#e8663f');
const SUN = ink('#fff8d8');
const GLITTER = ink('#ffd98a');
const LAMP = ink('#ffe57c');
const LAMP_LOW = ink('#ffbd4a');

/** City hall and the sun behind it stand a little right of the middle. */
const HALL = 16;
/** How high above the water the dawn reaches. */
const DAWN = 92;

/** Wide, flat clouds: from the middle, above the water, and the length of each row. */
const CLOUDS = [
  [-66, 47, 18, 34, 24],
  [44, 53, 14, 30, 20],
  [-128, 60, 20, 42, 26],
  [112, 40, 22, 46, 30],
];

/** Dawn at `time`, from 0 to 1. */
const dawn = (time: number) => smooth(between(time, 200, 3400));

export function sky(s: Surface, { middle, horizon }: Place, time: number) {
  const light = dawn(time);
  const sunX = middle + HALL;
  // It starts below the waterline, where the harbour hides it.
  const sunY = horizon + 18 - Math.round(light * 44);

  function tone(x: number, y: number) {
    const near = 1 - Math.min(1, (horizon - y) / DAWN);
    const glow = Math.max(0, 1 - Math.hypot(x - sunX, y - sunY) / 58) * 2.2 * light;
    return light * 1.1 + near ** 1.3 * (3.2 + 4.2 * light) + glow;
  }
  const shade = (tone: number, x: number, y: number) =>
    SKY[Math.min(SKY.length - 1, dither(tone, x, y))];

  for (let y = 0; y < Math.min(horizon, s.height); y++)
    for (let x = 0; x < s.width; x++) s.data[y * s.width + x] = shade(tone(x, y), x, y);

  // Stars go out one at a time, the lowest ones first.
  const stars = Math.round((s.width * horizon) / 230);
  for (let n = 0; n < stars; n++) {
    const y = Math.floor(chance(n * 3 + 1) * (horizon - 34));
    const low = 1 - Math.min(1, (horizon - y) / 150);
    if (chance(n * 3 + 2) > light * (0.55 + low))
      box(s, Math.floor(chance(n * 3) * s.width), y, 1, 1, STAR);
  }

  CLOUDS.forEach(([x, height, ...rows], n) => {
    const left = middle + x + Math.round(time / 700);
    rows.forEach((length, j) => {
      const from = left + Math.round(chance(n * 5 + j) * 12) - 6;
      const y = horizon - height + j;
      for (let i = Math.max(0, from); i < Math.min(s.width, from + length); i++)
        if (y >= 0) s.data[y * s.width + i] = shade(tone(i, y) + 1.1, i, y);
    });
  });

  const sun = mix(EMBER, SUN, light);
  for (let j = -17; j <= 17; j++) {
    const half = Math.round(Math.sqrt(17.4 ** 2 - j * j));
    box(s, sunX - half, sunY + j, half * 2 + 1, 1, sun);
  }
}

type Roof = 'flat' | 'mast' | 'step' | 'gable' | 'tank';

/** Width, height and roof, from city hall outwards. They repeat on wide screens. */
const WEST: [number, number, Roof][] = [
  [11, 15, 'flat'],
  [12, 22, 'gable'],
  [14, 17, 'tank'],
  [10, 31, 'step'],
  [15, 20, 'flat'],
  [12, 27, 'mast'],
  [17, 14, 'gable'],
  [11, 35, 'step'],
  [14, 23, 'tank'],
  [12, 29, 'flat'],
];
const EAST: [number, number, Roof][] = [
  [11, 21, 'tank'],
  [10, 33, 'step'],
  [15, 17, 'gable'],
  [12, 27, 'flat'],
  [11, 38, 'mast'],
  [16, 19, 'tank'],
  [12, 30, 'step'],
  [14, 23, 'flat'],
  [17, 15, 'gable'],
  [10, 34, 'mast'],
];
const WALLS = ['#182249', '#202c5b', '#1b1f48', '#26305f'].map(ink);
const DARK_PANE = ink('#33406f');
const RIM = ink('#8d5f8f');
const FAR_NIGHT = ink('#1a2154');
const FAR_DAWN = ink('#7d4a80');

/** Draws the city and returns its height above each column of the water. */
export function city(s: Surface, { middle, horizon }: Place, time: number) {
  const heights = new Uint8Array(s.width);
  const light = dawn(time);

  // A hazy row of roofs further away.
  const haze = mix(FAR_NIGHT, FAR_DAWN, light);
  for (let n = -70; n < 70; n++) {
    const height = 9 + Math.floor(chance(n + 900) * 19);
    const up = Math.round(height * smooth(between(time, 0, 450)));
    box(s, middle + n * 7, horizon - up, 7, up, haze);
  }

  const row = (blocks: typeof WEST, side: -1 | 1) => {
    let x = middle + HALL + side * 24;
    for (let n = 0; side < 0 ? x > 0 : x < s.width; n++) {
      const [width, height, roof] = blocks[n % blocks.length];
      if (side < 0) x -= width;
      const start = 60 + Math.min(n, 9) * 45;
      const up = Math.round(height * smooth(between(time, start, start + 420)));
      house(s, x, horizon - up, width, height, roof, side, n + (side + 2) * 40, time);
      for (let i = Math.max(0, x); i < Math.min(s.width, x + width); i++) heights[i] = up;
      if (side > 0) x += width;
    }
  };
  row(WEST, -1);
  row(EAST, 1);
  hall(s, middle + HALL, horizon, time);
  for (let i = -20; i <= 20; i++) {
    const x = middle + HALL + i;
    if (x >= 0 && x < s.width) heights[x] = Math.abs(i) < 7 ? 40 : 16;
  }
  return heights;
}

/** `side` tells where the sun is: the edge that faces it catches the light. */
function house(
  s: Surface,
  x: number,
  y: number,
  w: number,
  h: number,
  roof: Roof,
  side: -1 | 1,
  id: number,
  time: number,
) {
  const wall = WALLS[id % WALLS.length];
  const half = w >> 1;
  if (roof === 'mast') {
    box(s, x + half, y - 8, 1, 8, wall);
    box(s, x + half - 1, y - 5, 3, 1, wall);
  }
  if (roof === 'step') {
    box(s, x + 2, y - 3, w - 4, 3, wall);
    box(s, x + 4, y - 5, w - 8, 2, wall);
  }
  if (roof === 'gable')
    for (let j = 1; j <= half - 1; j += 1)
      box(s, x + j, y - ((j + 1) >> 1), w - 2 * j, 1, wall);
  if (roof === 'tank') {
    box(s, x + 3, y - 2, 1, 2, wall);
    box(s, x + 7, y - 2, 1, 2, wall);
    box(s, x + 2, y - 6, 7, 4, wall);
    box(s, x + 4, y - 7, 3, 1, wall);
  }
  // The walls go on below the water, which is drawn over them.
  box(s, x, y, w, h, wall);
  box(s, side < 0 ? x + w - 1 : x, y, 1, h, mix(wall, RIM, dawn(time)));

  const columns = Math.floor((w - 3) / 3);
  const left = x + ((w - (columns * 3 - 1)) >> 1);
  for (let j = 0; j * 4 + 3 < h - 2; j++)
    for (let i = 0; i < columns; i++) {
      const window = id * 97 + j * 13 + i;
      const asleep = chance(window) < 0.34;
      const wakes = 500 + chance(window + 5000) * 2600;
      const lamp = chance(window + 9000) < 0.7 ? LAMP : LAMP_LOW;
      box(
        s,
        left + i * 3,
        y + 3 + j * 4,
        2,
        2,
        asleep || time < wakes ? DARK_PANE : lamp,
      );
    }
}

const STONE = ink('#9a86b4');
const STONE_LIGHT = ink('#dcc6cf');
const STONE_DARK = ink('#5a4a82');
const COPPER = ink('#2f9f92');
const COPPER_LIGHT = ink('#7fdcc4');
const GOLD = ink('#ffd84d');
const DOOR = ink('#2a2352');
const CLOCK = [
  '..kkkkk..',
  '.kfffffk.',
  'kfffhfffk',
  'kfffhfffk',
  'kfffhhhfk',
  'kfffffffk',
  'kfffffffk',
  '.kfffffk.',
  '..kkkkk..',
];

/** City hall, which wakes up last. Its foot is at `foot`, its middle at `x`. */
function hall(s: Surface, x: number, foot: number, time: number) {
  const y = foot + 48 - Math.round(48 * smooth(between(time, 80, 700)));
  const awake = time > 2700;

  // Tower
  box(s, x - 6, y - 34, 13, 19, STONE);
  box(s, x - 6, y - 34, 2, 19, STONE_LIGHT);
  box(s, x + 5, y - 34, 2, 19, STONE_DARK);
  box(s, x - 8, y - 36, 17, 2, STONE_LIGHT);
  [15, 15, 13, 11, 7].forEach((w, j) => {
    box(s, x - (w >> 1), y - 37 - j, w, 1, COPPER);
    box(s, x - (w >> 1) + 1, y - 37 - j, w >> 2, 1, COPPER_LIGHT);
  });
  box(s, x, y - 46, 1, 5, GOLD);
  box(s, x - 1, y - 44, 3, 1, GOLD);
  const face = awake ? ink('#fff6c9') : STONE_DARK;
  bitmap(s, CLOCK, { k: DOOR, f: face, h: DOOR }, x - 4, y - 32);

  // Roof, columns and steps
  for (let j = 0; j < 6; j++)
    box(s, x - 2 - j * 2, y - 23 + j, 5 + j * 4, 1, STONE_LIGHT);
  for (let j = 2; j < 6; j++) box(s, x - j * 2 + 2, y - 23 + j, j * 4 - 3, 1, STONE);
  box(s, x - 21, y - 17, 43, 2, STONE_LIGHT);
  box(s, x - 19, y - 15, 39, 12, STONE_DARK);
  for (let i = -3; i <= 3; i++) {
    const lit = i !== 0 && time > 1500 + Math.abs(i) * 300;
    box(s, x + i * 6 - 1, y - 12, 3, i ? 6 : 9, lit ? LAMP : DOOR);
  }
  // Six columns between the seven openings, three pixels each.
  for (let i = 0; i < 6; i++) {
    box(s, x - 16 + i * 6, y - 15, 2, 12, STONE_LIGHT);
    box(s, x - 14 + i * 6, y - 15, 1, 12, STONE);
  }
  box(s, x - 21, y - 3, 43, 1, STONE_LIGHT);
  box(s, x - 23, y - 2, 47, 2, STONE);
}

/** The harbour hides the feet of the city, so it is drawn after it. */
export function water(
  s: Surface,
  { middle, horizon }: Place,
  time: number,
  heights: Uint8Array,
) {
  const light = dawn(time);
  const colors = WATER.map((color) => mix(NIGHT_WATER, color, 0.3 + 0.7 * light));
  for (let y = Math.max(0, horizon); y < s.height; y++) {
    const depth = y - horizon;
    for (let x = 0; x < s.width; x++) {
      const mirrored = depth < heights[x] * 0.45 ? 1.4 : 0;
      const tone = Math.min(colors.length - 1, dither(depth / 13 + mirrored, x, y));
      s.data[y * s.width + x] = colors[tone];
    }
  }

  // Short waves that come and go, each less than once in a second.
  const deep = s.height - horizon;
  const glint = mix(NIGHT_WATER, GLINT, 0.25 + 0.45 * light);
  for (let n = 0; n < (s.width * deep) / 190; n++) {
    if ((Math.floor(time / 450 + chance(n + 100) * 4) + n) % 4 === 0) continue;
    const y = horizon + 3 + Math.floor(chance(n + 300) * (deep - 3));
    const length = 2 + Math.floor(chance(n + 400) * 5);
    box(s, Math.floor(chance(n + 200) * s.width), y, length, 1, glint);
  }

  // Lamps of the houses in the water.
  for (let x = 2; x < s.width; x += 7) {
    const reach = heights[x] * 0.45;
    if (time < 900 + chance(x) * 2000 || chance(x + 60) < 0.35) continue;
    for (let j = 2; j < reach; j += 3)
      box(s, x + ((j >> 1) & 1), horizon + j, 2, 1, LAMP_LOW);
  }

  // The path of the sun.
  const path = Math.round(between(time, 1100, 3300) * Math.min(deep, 84));
  for (let j = 1; j < path; j += 2) {
    const sway = Math.round(Math.sin(time / 520 + j * 0.9) * (1 + j / 26));
    const half = 2 + Math.round(chance(j + 700) * (4 + j / 9));
    box(s, middle + HALL + sway - half, horizon + j, half * 2 + 1, 1, GLITTER);
  }
}

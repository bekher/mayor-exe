import {
  block,
  box,
  dot,
  line,
  NAVY,
  oval,
  poly,
  random,
  SAND,
  SHADOW,
  STEEL,
  WHITE,
} from './canvas.ts';

/** Left wall, right wall, highlight and outline. */
export type Walls = [left: string, right: string, light: string, dark: string];

export const BRICK: Walls = ['#e1875c', '#893c37', '#ffcca0', '#542839'];
export const LIMESTONE: Walls = ['#ffe4af', '#ac8168', WHITE, '#865443'];
export const CONCRETE: Walls = ['#ccdae1', '#74849c', WHITE, '#455170'];
export const GLASS: Walls = ['#60b7ce', '#235487', '#d9faff', '#173358'];

const DOME = ['#e2ffff', '#89d7d6', '#3caaad', '#23758d', '#164563'];

const lamplight = () => (random(3) ? '#ffd65a' : '#fffaca');

/** Floors of windows with a parapet and rooftop machinery. */
export function office(
  x: number,
  y: number,
  w: number,
  d: number,
  floors: number,
  walls: Walls = CONCRETE,
  curtainWall = false,
) {
  const [left, right, light, dark] = walls;
  const h = floors * 8 + 4;
  block(x, y, w, d, h, left, right, light);
  for (const side of [-1, 1]) {
    const length = side < 0 ? w : d;
    for (let j = 0; j < floors; j++)
      for (let i = 1; i < length; i++) {
        const u = x + side * i;
        const v = y - (i >> 1) - j * 8;
        const column = i % 6;
        dot(u, v - 1, dark);
        if (curtainWall || column > 1) {
          box(u, v - 7, 1, 5, NAVY);
          if (column !== 2) {
            const unlit = side < 0 ? '#5c8da7' : '#345179';
            box(u, v - 6, 1, 3, random(9) === 0 ? lamplight() : unlit);
          }
          if (column === 5) dot(u, v - 6, '#b5edff');
        } else if (column === 0) box(u, v - 8, 1, 8, side < 0 ? light : left);
        dot(u, v - 2, side < 0 ? light : left);
      }
    line(x, y - h + 3, x + side * length, y - h + 3 - length / 2, dark);
  }
  block(x, y - h + 2, w + 1, d + 1, 3, light, right, light);
  block(x, y - h - 3, w - 5, d - 5, 0, dark, dark, STEEL);
  if (w >= 20 && d >= 18) {
    block(x - 3, y - h - 9, 10, 9, 5, '#bfc7c8', SHADOW, WHITE);
    for (let k = 0; k < 3; k++)
      line(x - 10 + k * 2, y - h - 17 + k, x - 5 + k * 2, y - h - 19 + k, STEEL);
    block(x + 6, y - h - 12, 4, 5, 3, '#adb4c7', SHADOW, WHITE);
  }
}

/** A gabled hall. Roof colours run from light to dark. */
export function cottage(
  x: number,
  y: number,
  w: number,
  d: number,
  h: number,
  roof: [light: string, middle: string, dark: string],
) {
  block(x, y, w, d, h, '#ffe8b4', '#cea477', WHITE);
  for (let j = 2; j < h; j += 3) line(x - w, y - w / 2 - j, x, y - j, '#dcaf77');
  for (let i = 5; i < w - 3; i += 10) {
    const v = y - Math.floor(i / 2) - h + 5;
    box(x - i - 4, v, 8, 12, '#31505a');
    box(x - i - 3, v + 1, 6, 9, WHITE);
    box(x - i - 2, v + 2, 4, 7, '#487cac');
    box(x - i - 2, v + 5, 4, 1, WHITE);
    box(x - i - 5, v + 11, 10, 2, '#b53a23');
  }

  const [light, middle, dark] = roof;
  const mid = x + d / 2;
  const top = y - h - d / 2 - 10;
  poly(
    [
      [x, y - h],
      [mid, top],
      [x + d, y - h - d / 2 + 1],
    ],
    '#edca94',
  );
  for (let i = -w - 3; i <= 2; i++) {
    const up = Math.floor(i / 2);
    const tile = i % 4 === 0 ? dark : i % 4 === 1 ? light : middle;
    line(x + i - 2, y - h + up, mid + i, top + up, tile);
  }
  line(mid - w - 3, top - w / 2 - 2, mid + 2, top, light);
  line(mid + 2, top, x + d + 3, y - h - d / 2, dark);

  box(mid - 4, y - d / 4 - 15, 8, 15, '#69311d');
  box(mid - 3, y - d / 4 - 14, 6, 6, SAND);
  oval(mid, top + 11, 3, 3, NAVY);
  dot(mid - 1, top + 10, WHITE);
  block(x - w / 2, top - w / 4 + 10, 5, 5, 14, BRICK[0], BRICK[1], WHITE);
}

export function dome(x: number, y: number, r: number) {
  for (let j = 0; j <= r; j++) {
    const w = Math.round(Math.sqrt(r * r - j * j));
    for (let i = -w; i <= w; i++) {
      const a = i / (w || 1);
      const shade =
        a < -0.65 ? 1 : a < -0.24 ? 0 : a < 0.18 ? 1 : a < 0.52 ? 2 : a < 0.83 ? 3 : 4;
      const rib = i % 5 === 0 && j === 0;
      dot(
        x + i,
        y - j + Math.floor((1 - a * a) * (r - j) * 0.22),
        rib ? NAVY : DOME[shade],
      );
    }
  }
  for (let i = -r; i <= r; i++) {
    const v = y + Math.round((1 - (i / r) ** 2) * r * 0.22);
    box(x + i, v, 1, 4, NAVY);
    dot(x + i, v + 1, DOME[1]);
  }
}

export function waterTower(x: number, y: number) {
  for (const i of [-6, -1, 5]) box(x + i, y - 10, 2, 11, NAVY);
  line(x - 6, y - 9, x + 5, y, NAVY);
  line(x + 5, y - 9, x - 6, y, NAVY);
  oval(x, y - 9, 8, 3, SHADOW);
  box(x - 8, y - 23, 17, 14, '#703e29');
  box(x - 7, y - 23, 10, 14, '#bb7640');
  for (let i = 0; i < 3; i++) box(x - 5 + 3 * i, y - 23, 1, 14, '#e6a964');
  for (const j of [11, 18, 22]) box(x - 8, y - j, 17, 1, NAVY);
  poly(
    [
      [x - 10, y - 23],
      [x, y - 30],
      [x + 10, y - 23],
    ],
    SHADOW,
  );
  line(x - 10, y - 23, x, y - 30, WHITE);
}

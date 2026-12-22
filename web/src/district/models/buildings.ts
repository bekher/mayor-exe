// The seven styles of `tower` in city/art/tower.ts, each with a robot on its roof.
import type { Provider } from '../../../../shared/contracts.ts';
import { FACADES, NAVY, SHADOW, STEEL, WHITE } from './palette.ts';
import { Shape, type Tone } from './shape.ts';

const PLINTH = 2;
export const ROBOT_HEIGHT = 23;
const VERDIGRIS = ['#e2ffff', '#89d7d6', '#3caaad', '#23758d'];
const VENT: Tone = ['#bfc7c8', SHADOW, WHITE];

function robot(s: Shape, x: number, y: number, z: number, provider: Provider) {
  const blue = provider === 'Codex';
  const body: Tone = blue
    ? ['#15baff', '#1442a9', '#a4e6ff']
    : ['#ff8524', '#ad3115', '#ffd3a1'];
  const ink: Tone = ['#101020', '#101020', '#101020'],
    glow: Tone = ['#b3fffc', '#b3fffc', '#b3fffc'];
  for (const side of [-3, 3]) s.box(x + side, y, z, 4, 3, 6, body);
  s.box(x, y + 3, z, 10, 7, 8, body).box(x, y + 4, z, 5, 4, 8.6, [
    '#b3fffc',
    SHADOW,
    WHITE,
  ]);
  s.box(x, y + 10, z, 13, 9, 12, body).box(x, y + 12, z, 16, 4, 4, body);
  // The visor wraps around the head, so the robot faces every view.
  s.box(x, y + 12, z, 13.6, 5, 12.6, ink);
  for (const side of [-3, 3])
    s.box(x + side, y + 13, z, 2, 3, 13.2, glow).box(
      x,
      y + 13,
      z + side,
      14.2,
      3,
      2,
      glow,
    );
  if (blue) s.box(x, y + 19, z, 6, 2, 6, [NAVY, NAVY, WHITE]);
  else s.box(x, y + 19, z, 1, 2, 1, ink).box(x, y + 21, z, 3, 2, 3, body);
  s.hit(x, y, z, 15, ROBOT_HEIGHT, 13);
}
export function cistern(s: Shape, x: number, y: number, z: number) {
  for (const dx of [-3, 3])
    for (const dz of [-3, 3]) s.box(x + dx, y, z + dz, 1, 5, 1, [NAVY, NAVY, NAVY]);
  s.round(x, y + 5, z, 5.5, 5.5, 8, ['#e6a964', '#bb7640', '#703e29']);
  s.round(x, y + 13, z, 6.5, 0, 4, [WHITE, STEEL, SHADOW]).hit(x, y, z, 11, 15, 11);
}

/** One geometry per style, height and provider. Every building of a kind shares it. */
export function tower(style: number, low: boolean, provider: Provider) {
  const s = new Shape(),
    y = PLINTH;
  s.box(0, 0, 0, 46, y, 46, [STEEL, SHADOW, '#dfd3b6']);
  let roof: number,
    x = 0,
    z = 0;
  switch (style) {
    case 0: // brick loft with a rooftop cistern
      roof = s.office(0, y, 0, 38, 36, 2, 'brick');
      s.shop(0, y, 0, 38, 36, provider);
      cistern(s, -11, roof, 10);
      s.box(-11, roof, -10, 8, 4, 7, VENT);
      x = 8;
      z = -7;
      break;
    case 1: // curtain wall and stepped penthouse
      roof = s.office(0, y, 0, 36, 36, low ? 2 : 4, 'glass');
      s.shop(0, y, 0, 36, 36, provider);
      s.solid(0, roof, 0, 24, 5, 24, ['#93eaff', '#296595', WHITE]).box(
        0,
        roof + 5,
        0,
        16,
        4,
        16,
        ['#93eaff', '#296595', WHITE],
      );
      roof += 9;
      break;
    case 2: // corner hotel
      roof = s.office(0, y, 0, 38, 38, 1, 'limestone');
      s.shop(0, y, 0, 38, 38, provider);
      roof = s.office(0, roof, 0, 26, 26, low ? 1 : 3, 'buff');
      for (const [dx, dz] of [
        [14.5, 14.5],
        [-14.5, -14.5],
      ])
        s.box(dx, y + 13, dz, 3, low ? 8 : 18, 3, ['#de4934', '#96271f', WHITE]);
      break;
    case 3: // pitched-roof market hall
      s.office(0, y, 0, 36, 36, 2, 'timber');
      s.shop(0, y, 0, 36, 36, provider);
      s.gable(
        0,
        y + 20,
        0,
        42,
        40,
        13,
        ['#ffba72', '#c63e32', '#c63e32', '#78323c'],
        '#edca94',
      ).hit(0, y + 20, 0, 21, 13, 40);
      s.box(-12, y + 20, -12, 5, 13, 5, [FACADES.brick[0], FACADES.brick[1], WHITE]);
      roof = y + 32;
      s.box(0, roof - 3, 0, 16, 4, 16, [WHITE, '#cea477', STEEL]);
      roof++;
      break;
    case 4: // art deco with light stone fins
      roof = s.office(0, y, 0, 32, 32, low ? 2 : 4, 'concrete');
      s.shop(0, y, 0, 32, 32, provider);
      for (const k of [-13, -4.5, 4.5, 13]) {
        const fin = roof - y - 6 + (Math.abs(k) < 5 ? 4 : 0);
        s.box(k, y + 8, 0, 2, fin, 35, [WHITE, '#adc0ce', WHITE]).box(
          0,
          y + 8,
          k,
          35,
          fin,
          2,
          [WHITE, '#adc0ce', WHITE],
        );
      }
      s.solid(0, roof, 0, 20, 6, 20, [FACADES.limestone[0], FACADES.limestone[1], WHITE]);
      roof += 6;
      break;
    case 5: // verdigris rotunda
      roof = s.office(0, y, 0, 36, 36, low ? 1 : 2, 'jade');
      s.shop(0, y, 0, 36, 36, provider);
      s.round(0, roof, 0, 17, 17, 5, [WHITE, '#89d7d6', '#23758d'], STEEL, 16).dome(
        0,
        roof + 5,
        0,
        16,
        11,
        VERDIGRIS,
        16,
      );
      s.hit(0, roof, 0, 26, 14, 26);
      s.round(0, roof + 14, 0, 8, 8, 3, VERDIGRIS, WHITE);
      roof += 17;
      break;
    default: // masonry exchange with paired wings
      s.office(0, y, 0, 40, 38, 1, 'buff');
      s.shop(0, y, 0, 40, 38, provider);
      roof = s.office(-13, y, 0, 13, 34, low ? 1 : 3, 'red');
      s.office(13, y, 0, 13, 34, low ? 1 : 3, 'buff');
      roof = s.office(0, y, 0, 16, 28, low ? 2 : 4, 'limestone');
  }
  robot(s, x, roof, z, provider);
  return { shape: s, x, z, top: roof + ROBOT_HEIGHT };
}

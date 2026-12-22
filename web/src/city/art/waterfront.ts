// The ground below the buildings: decorative islands and the street grid.
import { AVENUE, FRONTAGE, QUAY, type DistrictPlan } from '../layout.ts';
import { BRICK, CONCRETE, LIMESTONE, office } from './buildings.ts';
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
  shifted,
  STEEL,
  WHITE,
  type Point,
} from './canvas.ts';
import { car, tree } from './details.ts';
import { neighborhood } from './neighborhoods.ts';

const PAVING = '#c8c1a6';
/** Ground around each landmark. */
const GROUND = [
  PAVING,
  '#8ac547',
  '#9ec956',
  '#b49b81',
  '#ffd280',
  PAVING,
  PAVING,
  '#9ab85a',
];
const COAST: Point[] = [
  [-125, -6],
  [-55, -41],
  [-15, -54],
  [26, -54],
  [115, -10],
  [120, 5],
  [26, 52],
  [-23, 52],
  [-122, 3],
];

/** One layer of the island, scaled around its centre. */
function layer(dy: number, scale: number, color: string) {
  poly(
    COAST.map(([x, y]): Point => [Math.round(scale * x), Math.round(scale * y) + dy]),
    color,
  );
}

/** An island without offices. */
export function island(i: number) {
  // Shallows, seawall and lawn.
  layer(16, 1.09, '#007297');
  layer(13, 1.07, '#19abc3');
  layer(12, 1.04, '#a5ffff');
  for (let j = 12; j >= 0; j--)
    layer(
      j,
      1,
      j === 12 ? NAVY : j === 11 ? SHADOW : j % 4 === 0 ? '#655754' : '#aa9384',
    );
  layer(0, 1, '#f7e0bb');
  layer(-1, 0.97, STEEL);
  layer(-2, 0.94, '#91b63b');
  const grass = ['#65952c', '#c5d553', '#71a72d', '#9ac346'];
  for (let j = 0; j < 1250; j++) {
    const x = random(220) - 110;
    const y = random(92) - 48;
    if (Math.abs(x) + 2 * Math.abs(y) < 104)
      box(x, y, random(3) + 1, 1, grass[random(4)]);
  }

  layer(-1, 0.78, '#718056');
  layer(-2, 0.75, GROUND[i]);
  for (let j = 0; j < 300; j++) {
    const x = random(170) - 85;
    const y = random(72) - 36;
    if (Math.abs(x) + 2 * Math.abs(y) < 79) dot(x, y, j % 2 ? '#ffffff66' : '#50402844');
  }
  for (const side of [-1, 1]) {
    for (let n = 0; n < 11; n++) {
      const x = side * (23 + n * 9);
      const y = 52 - Math.round(n * 4.5);
      box(x, y, 4, 11, SHADOW);
      box(x, y - 1, 3, 10, STEEL);
      box(x, y - 1, 3, 2, WHITE);
    }
    for (let n = 0; n < 9; n++)
      tree(side * (46 + n * 7), -26 + n * 3, 13 + random(13), i === 2 || n % 3 === 0);
  }

  // Two paved walks meet in the foreground.
  for (let n = -4; n <= 4; n++) {
    line(-56, 11 + n, 0, 39 + n, '#e2d7b9');
    line(56, 11 + n, 0, 39 + n, '#e2d7b9');
  }
  for (const side of [-1, 1])
    for (let j = 0; j < 4; j++) {
      const x = (55 + j * 4) * side;
      const y = 18 - j * 2;
      box(x, y, 3, 3, '#2d641e');
      dot(x + 1, y, random(2) ? '#ff3145' : WHITE);
    }
  oval(12, -6, 63, 17, '#54432f55');
  neighborhood(i);

  for (const side of [-1, 1]) {
    for (let n = 0; n < 3; n++)
      tree(side * (99 - 8 * n), 8 + 4 * n, 12 + random(11), i === 7);
    const x = side * 72;
    box(x, 4, 2, 18, NAVY);
    box(x - 2, 2, 6, 5, NAVY);
    box(x - 1, 3, 4, 3, '#fff485');
    box(x - 1, 21, 4, 2, SHADOW);
  }
  if (i === 4 || i === 6)
    for (let j = 0; j < 3; j++) {
      const x = 51 + j * 21;
      const y = 45 - j * 10;
      block(x + 30, y + 12, 32, 9, 3, '#946539', '#695243', '#deb575');
      for (let k = 1; k < 32; k += 4)
        line(x + k, y - 7 + (k >> 1), x + k + 8, y - 11 + (k >> 1), '#8f6145');
      box(x + 29, y + 3, 3, 10, NAVY);
      box(x + 29, y + 2, 3, 2, WHITE);
    }

  for (const side of [-1, 1]) {
    office(side * 89, 9, 11, 11, 2, side < 0 ? LIMESTONE : BRICK);
    office(side * 61, 21, 11, 11, 1, CONCRETE);
  }
}

/** Streets, blocks and parks of a district with offices, around its landmark. */
export function streetGrid(i: number, plan: DistrictPlan) {
  const { radius: r, streets } = plan;
  const point = (u: number, v: number): Point => [u - v, (u + v - r) / 2];
  function slab(u: number, v: number, w: number, h: number, color: string) {
    poly([point(u, v), point(u + w, v), point(u + w, v + h), point(u, v + h)], color);
  }
  const inset = (n: number, color: string) => slab(n, n, r - 2 * n, r - 2 * n, color);

  // Granite seawall and continuous waterfront promenade.
  for (let j = 17; j > 0; j--)
    shifted(0, j, () =>
      inset(j > 13 ? -4 : 0, j > 13 ? '#5bd9de' : j % 4 ? '#9b8378' : SHADOW),
    );
  inset(0, NAVY);
  inset(2, '#efdbad');
  inset(6, '#90ba54');
  for (let j = 14; j < r - 8; j += 22)
    for (const side of [-1, 1]) {
      const x = side * j;
      const y = (r - j) / 2;
      box(x, y, 4, 13, SHADOW);
      box(x, y, 2, 11, STEEL);
      box(x, y - 1, 4, 2, WHITE);
    }

  // Pave whole blocks first. Lots are coordinates, not drawn tiles.
  for (const k of streets) {
    slab(k - 12, QUAY, 24, r - 2 * QUAY, '#343842');
    slab(QUAY, k - 12, r - 2 * QUAY, 24, '#343842');
  }
  /** Start and length of each block along either axis. */
  const blocks = streets
    .slice(1)
    .map((k, j): Point => [streets[j] + 12, k - streets[j] - 24]);
  for (const [u, w] of blocks)
    for (const [v, h] of blocks) {
      slab(u, v, w, h, '#f8e7c6');
      slab(u + 2, v + 2, w - 4, h - 4, '#b9b5a4');
      const urban = (u === 40 && v === 40) || random(4) !== 0;
      const joint = urban ? '#bbae94' : '#7dad49';
      slab(u + 8, v + 8, w - 16, h - 16, urban ? '#d3c5a6' : '#82b64f');
      for (let j = 10; j < w - 5; j += 9) slab(u + j, v + 2, 1, h - 4, joint);
      for (let j = 10; j < h - 5; j += 9) slab(u + 2, v + j, w - 4, 1, joint);
      for (let j = 0; j < 100; j++) {
        const [x, y] = point(u + 9 + random(w - 18), v + 9 + random(h - 18));
        box(x, y, 2, 1, urban ? '#c8b99b' : random(2) ? '#699343' : '#b5ca60');
      }
      for (let j = 12; j < w; j += 30) {
        tree(...point(u + j, v + 4), 10 + random(6));
        tree(...point(u + j, v + h - 4), 9 + random(5));
      }
    }

  for (const k of streets) {
    slab(k - 10, QUAY + 2, 20, r - 2 * QUAY - 4, '#606575');
    slab(QUAY + 2, k - 10, r - 2 * QUAY - 4, 20, '#606575');
  }
  for (const k of streets)
    for (const [u, w] of blocks) {
      for (let j = 12; j < w - 8; j += 16) {
        slab(k, u + j, 1, 8, '#ffed9e');
        slab(u + j, k, 8, 1, '#ffed9e');
      }
      // Crossings.
      for (const edge of [u + 2, u + w - 6])
        for (let j = -8; j <= 8; j += 4) {
          slab(k + j, edge, 2, 4, WHITE);
          slab(edge, k + j, 4, 2, WHITE);
        }
      if (random(3))
        car(
          ...point(k - 5, u + 21 + random(w - 38)),
          [WHITE, '#ffd031', '#eb4d35'][random(3)],
        );
      if (random(3))
        car(
          ...point(u + 22 + random(w - 40), k + 5),
          ['#51caff', '#ffc226', WHITE][random(3)],
        );
    }
  // Street lamps.
  for (const k of streets)
    for (const l of streets) {
      const [x, y] = point(k + 14, l + 14);
      box(x, y - 14, 2, 14, NAVY);
      box(x - 2, y - 15, 6, 5, SHADOW);
      box(x - 1, y - 14, 4, 3, '#ffe985');
    }

  // Access walks, mid-block terraces and small shops occupy the spaces
  // between the larger selectable buildings. Keep the street corners open.
  const edge = r - QUAY - AVENUE;
  for (const { u, v, a, b } of plan.lots) {
    const back = FRONTAGE / 2;
    slab(u - 4, v + (b % 2 ? 0 : -back), 8, back, '#f7e1b2');
    slab(u + (a % 2 ? 0 : -back), v - 4, back, 8, '#f7e1b2');
    const [cx, cy] = point(u, v);
    block(cx, cy + 19, 36, 36, 2, '#80695c', '#6c6261', '#b0aa9a');
    for (const side of [-1, 1]) {
      tree(cx + side * 28, cy + 10, 10 + random(8));
      box(cx + side * 21, cy + 14, 4, 2, side > 0 ? '#de4934' : '#ffe053');
    }
    if (a % 2 === 0 && u + FRONTAGE < edge) terrace(u + back, v, false);
    if (b % 2 === 0 && v + FRONTAGE < edge) terrace(u, v + back, true);
  }

  /** Three small houses, along either axis. */
  function terrace(u: number, v: number, flip: boolean) {
    const style = random(4);
    const [left, right] = [
      ['#df9162', '#903f37'],
      ['#eec489', '#965741'],
      ['#c65844', '#702636'],
      ['#dcd8ad', '#8e8a6a'],
    ][style];
    const height = 9 + random(8);
    for (let j = -1; j <= 1; j++) {
      const [x, y] = point(u + (flip ? j * 13 : 0), v + (flip ? 0 : j * 13));
      const w = flip ? 12 : 15;
      const d = flip ? 15 : 12;
      const roof = style === 2 ? '#d74a30' : '#68585b';
      block(x, y + 7, w, d, height, left, right, '#63393b');
      block(x, y + 7 - height, w + 1, d + 1, 2, '#693935', '#513239', roof);
      for (const side of [-1, 1])
        for (const k of [3, 8])
          for (let h = 4; h < height; h += 5) {
            box(x + side * k, y + 6 - h - (k >> 1), 3, 3, NAVY);
            dot(x + side * k, y + 6 - h - (k >> 1), random(3) ? WHITE : SAND);
          }
      box(x - 2, y + 1, 4, 6, SHADOW);
      box(x + 1, y - height - 3, 3, 4, BRICK[1]);
    }
  }

  for (const { dx, dy, a, b } of plan.gardens) {
    const y = dy - 14;
    if ((a + b) % 3 === 0) {
      block(dx, y + 24, 24, 24, 2, SHADOW, STEEL, '#eee1c1');
      office(dx - 10, y, 12, 13, 2, BRICK);
      office(dx + 10, y + 5, 12, 12, 1, LIMESTONE);
      tree(dx, y + 15, 16);
    } else {
      oval(dx, y, 25, 12, SAND);
      oval(dx, y, 22, 10, '#2787b2');
      oval(dx, y, 14, 6, '#6ee8ea');
      box(dx - 1, y - 15, 3, 16, WHITE);
      for (const side of [-1, 1]) tree(dx + side * 23, y - 10, 18);
    }
  }

  // Mooring piers break up the silhouette of the working waterfront.
  for (let k = 58; k < r - 52; k += 96) {
    const [x, y] = point(r, k);
    block(x + 17, y + 8, 19, 9, 4, '#8e5a3a', '#72482f', '#dca768');
    for (let j = 1; j < 19; j += 4)
      line(x + j, y + j / 2 - 4, x + j + 9, y + j / 2 - 8, '#95633f');
    box(x + 17, y, 3, 8, NAVY);
    box(x + 17, y, 3, 2, WHITE);
  }

  const center = QUAY + AVENUE + FRONTAGE;
  shifted(...point(center, center), () => plaza(i));
}

/** The landmark, a fountain and the buildings that frame them. */
function plaza(i: number) {
  block(0, 52, 104, 104, 3, STEEL, SHADOW, '#decda8');
  for (const side of [-1, 1]) {
    for (let j = 0; j < 7; j++) {
      const x = side * (18 + j * 12);
      tree(x, 48 - Math.abs(x) / 2, 14 + random(8));
    }
    office(side * 93, -9, 17, 17, 3, side < 0 ? BRICK : LIMESTONE);
    office(side * 76, 5, 14, 14, 2, CONCRETE);
  }
  oval(0, 32, 18, 9, STEEL);
  oval(0, 31, 16, 7, '#58caea');
  oval(0, 31, 9, 4, WHITE);
  box(-1, 18, 3, 13, WHITE);
  neighborhood(i);
}

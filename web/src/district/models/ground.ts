// Seawall, streets, blocks and planting. Built once per grid size.
import {
  FRONTAGE,
  PLAZA,
  QUAY,
  lotAt,
  lotsIn,
  type Grid,
  type Lot,
} from '../scene/plan.ts';
import { FACADES, NAVY, SAND, SHADOW, STEEL, WHITE, random } from './palette.ts';
import { Shape, type Tone } from './shape.ts';

/** The pavement is at zero, where buildings stand. */
const ROAD = -1.2,
  QUAYSIDE = -1.4;
export const SEA = -16;
export interface Tree {
  x: number;
  z: number;
  size: number;
}
const BLOCK = 2 * FRONTAGE;
const TERRACES = [
  ['#df9162', '#903f37'],
  ['#eec489', '#965741'],
  ['#c65844', '#702636'],
  ['#dcd8ad', '#8e8a6a'],
];
const CARS = [
  [WHITE, '#a3b0c0'],
  ['#ffd031', '#b5831d'],
  ['#eb4d35', '#8f2c22'],
  ['#51caff', '#2478a8'],
];
/** Seeded by place, so decoration stays put when the district grows. */
const rollAt = (x: number, z: number) => random(421 + x * 7919 + z * 104729);

export function treeShape() {
  const s = new Shape();
  s.box(0, 0, 0, 2, 5, 2, ['#bb733b', '#4a3224', '#4a3224']);
  s.box(0, 4, 0, 9, 4, 9, ['#439231', '#246434', '#87ba34']);
  return s
    .box(0, 8, 0, 7, 4, 7, ['#87ba34', '#2f7a32', '#c7e553'])
    .box(0, 12, 0, 4, 2, 4, ['#c7e553', '#439231', '#c7e553']);
}

export function groundShape({ extent: r, streets, blocks }: Grid) {
  const s = new Shape(),
    trees: Tree[] = [],
    inner = r - 2 * QUAY;
  const tree = (x: number, z: number) =>
    trees.push({ x, z, size: 0.8 + rollAt(x, z)(5) / 10 });
  seawall(s, r);
  s.slab(QUAY, QUAY, inner, inner, ROAD - 0.1, '#343842');
  for (const k of streets) {
    s.slab(k - 10, QUAY + 2, 20, inner - 4, ROAD, '#606575').slab(
      QUAY + 2,
      k - 10,
      inner - 4,
      20,
      ROAD,
      '#606575',
    );
    for (const start of blocks) {
      const roll = rollAt(k, start);
      for (let j = 12; j < BLOCK - 8; j += 16)
        s.slab(k, start + j, 1, 8, ROAD + 0.1, '#ffed9e').slab(
          start + j,
          k,
          8,
          1,
          ROAD + 0.1,
          '#ffed9e',
        );
      for (const edge of [start + 2, start + BLOCK - 6])
        for (let j = -8; j <= 8; j += 4)
          s.slab(k + j, edge, 2, 4, ROAD + 0.1, WHITE).slab(
            edge,
            k + j,
            4,
            2,
            ROAD + 0.1,
            WHITE,
          );
      if (roll(3)) car(s, k - 5, start + 25 + roll(BLOCK - 50), true, CARS[roll(4)]);
      if (roll(3)) car(s, start + 25 + roll(BLOCK - 50), k + 5, false, CARS[roll(4)]);
    }
  }
  for (const x of blocks)
    for (const z of blocks) {
      const plaza = x === blocks[0] && z === blocks[0],
        urban = plaza || rollAt(x, z)(4) !== 0;
      s.box(x + FRONTAGE, ROAD - 0.1, z + FRONTAGE, BLOCK, 0.1 - ROAD, BLOCK, [
        '#fff4d8',
        '#a89b84',
        '#f8e7c6',
      ]);
      s.slab(x + 2, z + 2, BLOCK - 4, BLOCK - 4, 0.1, '#b9b5a4');
      s.slab(x + 8, z + 8, BLOCK - 16, BLOCK - 16, 0.2, urban ? '#d3c5a6' : '#82b64f');
      for (let j = 10; j < BLOCK - 8; j += 9)
        s.slab(x + j, z + 8, 1, BLOCK - 16, 0.3, urban ? '#bbae94' : '#7dad49').slab(
          x + 8,
          z + j,
          BLOCK - 16,
          1,
          0.3,
          urban ? '#bbae94' : '#7dad49',
        );
      for (let j = 16; j < BLOCK; j += 30) {
        tree(x + j, z + 4);
        tree(x + j, z + BLOCK - 4);
      }
      for (const dx of [-3, BLOCK + 3])
        for (const dz of [-3, BLOCK + 3]) {
          s.box(x + dx, ROAD, z + dz, 1, 13, 1, [NAVY, NAVY, NAVY]).box(
            x + dx,
            ROAD + 12,
            z + dz,
            3,
            3,
            3,
            ['#ffe985', '#ffd65a', SHADOW],
          );
        }
    }
  // Every address has its walks and neighbours, whether or not it is occupied.
  const lots = lotsIn({ extent: r, streets, blocks, cells: blocks.length * 2 });
  for (let k = 0; k < lots; k++) {
    const { a, b, x, z } = lotAt(k),
      du = a % 2 ? 1 : -1,
      dv = b % 2 ? 1 : -1;
    s.slab(x - 4, z + (dv < 0 ? -FRONTAGE / 2 : 0), 8, FRONTAGE / 2, 0.4, '#f7e1b2');
    s.slab(x + (du < 0 ? -FRONTAGE / 2 : 0), z - 4, FRONTAGE / 2, 8, 0.5, '#f7e1b2');
    tree(x - 28, z + 28);
    tree(x + 28, z - 28);
    if (a % 2 === 0) terrace(s, x + FRONTAGE / 2, z, false);
    if (b % 2 === 0) terrace(s, x, z + FRONTAGE / 2, true);
  }
  s.slab(PLAZA - 52, PLAZA - 52, 104, 104, 0.5, '#decda8');
  for (let j = -2; j <= 2; j++)
    for (const side of [-60, 60]) {
      tree(PLAZA + side, PLAZA + j * 24);
      tree(PLAZA + j * 24, PLAZA + side);
    }
  return { shape: s, trees };
}

function seawall(s: Shape, r: number) {
  const center = r / 2,
    stone: Tone = ['#b39b8f', '#7d675f', '#efdbad'];
  s.box(center, SEA, center, r + 8, 0.6, r + 8, ['#5bd9de', '#5bd9de', '#5bd9de']);
  s.box(center, SEA, center, r, QUAYSIDE - SEA, r, stone);
  for (let y = SEA + 3; y < QUAYSIDE; y += 4)
    s.box(center, y, center, r + 0.4, 0.7, r + 0.4, [SHADOW, SHADOW, SHADOW]);
  s.slab(6, 6, r - 12, r - 12, QUAYSIDE + 0.1, '#90ba54');
  for (let j = 14; j < r - 8; j += 22)
    for (const edge of [3, r - 3]) {
      const post: Tone = [STEEL, SHADOW, WHITE];
      s.box(j, QUAYSIDE, edge, 2, 8, 2, post).box(edge, QUAYSIDE, j, 2, 8, 2, post);
    }
  // Mooring piers on all four shores, since any of them can be in front.
  for (let k = 58; k < r - 52; k += 96)
    for (const [edge, out] of [
      [r, 1],
      [0, -1],
    ]) {
      const deck: Tone = ['#8e5a3a', '#72482f', '#dca768'];
      s.box(edge + out * 14, SEA + 1, k, 28, 5, 14, deck).box(
        k,
        SEA + 1,
        edge + out * 14,
        14,
        5,
        28,
        deck,
      );
      s.box(edge + out * 26, SEA + 1, k, 2, 11, 2, [NAVY, NAVY, WHITE]).box(
        k,
        SEA + 1,
        edge + out * 26,
        2,
        11,
        2,
        [NAVY, NAVY, WHITE],
      );
    }
}
function car(s: Shape, x: number, z: number, along: boolean, [paint, dark]: string[]) {
  const size = (w: number, d: number): [number, number] => (along ? [d, w] : [w, d]);
  const [w, d] = size(13, 6),
    [cw, cd] = size(7, 5),
    [gw, gd] = size(7.4, 4);
  s.box(x, ROAD + 0.4, z, w + 0.4, 1.6, d + 0.4, [NAVY, NAVY, NAVY]).box(
    x,
    ROAD + 1.5,
    z,
    w,
    2.6,
    d,
    [paint, dark, paint],
  );
  s.box(x, ROAD + 4, z, cw, 2.6, cd, ['#1e4664', '#142f48', paint]).box(
    x,
    ROAD + 4,
    z,
    gw,
    1.6,
    gd,
    ['#1e4664', '#142f48', paint],
  );
}
/** Three small shops between two addresses. */
function terrace(s: Shape, x: number, z: number, flip: boolean) {
  const roll = rollAt(x, z),
    style = roll(4),
    [light, dark] = TERRACES[style],
    h = 8 + roll(7);
  for (let j = -1; j <= 1; j++) {
    const u = x + (flip ? j * 13 : 0),
      v = z + (flip ? 0 : j * 13);
    s.box(u, 0.3, v, 12, h, 12, [light, dark, '#63393b']).box(u, h, v, 13, 2, 13, [
      '#693935',
      '#513239',
      style === 2 ? '#d74a30' : '#68585b',
    ]);
    for (let y = 3; y < h - 3; y += 5) {
      const pane = roll(3) ? WHITE : SAND;
      for (const k of [-3, 3])
        s.box(u + k, y, v, 3, 3, 12.4, [pane, pane, NAVY]).box(u, y, v + k, 12.4, 3, 3, [
          '#9ab0bb',
          '#9ab0bb',
          NAVY,
        ]);
    }
    s.box(u + 3, h + 2, v + 3, 3, 4, 3, [FACADES.brick[0], FACADES.brick[1], SHADOW]);
  }
}

export function gardenShape(lots: Lot[]) {
  const s = new Shape(),
    trees: Tree[] = [];
  for (const { a, b, x, z } of lots) {
    s.slab(x - 24, z - 24, 48, 48, 0.6, SAND).slab(
      x - 22,
      z - 22,
      44,
      44,
      0.7,
      '#82b64f',
    );
    if ((a + b) % 3) {
      s.round(x, 0.7, z, 14, 14, 1, [WHITE, STEEL], SAND).round(
        x,
        1.7,
        z,
        12,
        12,
        0.2,
        ['#2787b2'],
        '#2787b2',
      );
      s.round(x, 1.9, z, 6, 6, 0.2, ['#6ee8ea'], '#6ee8ea').box(x, 2, z, 2, 9, 2, [
        WHITE,
        '#b5edff',
        WHITE,
      ]);
    } else {
      s.slab(x - 3, z - 22, 6, 44, 0.8, '#f7e1b2').slab(
        x - 22,
        z - 3,
        44,
        6,
        0.8,
        '#f7e1b2',
      );
      s.box(x + 10, 0.7, z + 7, 8, 3, 2.5, ['#bb733b', '#703e29', '#dca768']).box(
        x - 10,
        0.7,
        z - 7,
        8,
        3,
        2.5,
        ['#bb733b', '#703e29', '#dca768'],
      );
    }
    for (const [dx, dz] of [
      [-17, -17],
      [17, 17],
      [-17, 17],
      [17, -17],
    ])
      trees.push({ x: x + dx, z: z + dz, size: 1.2 + ((a * 7 + b * 3 + dx) % 4) / 10 });
  }
  return { shape: s, trees };
}

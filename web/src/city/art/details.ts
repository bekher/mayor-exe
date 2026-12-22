// Small things that stand between the buildings, and pixel lettering.
import {
  box,
  dot,
  line,
  NAVY,
  oval,
  poly,
  random,
  SAND,
  STEEL,
  WHITE,
  type Point,
} from './canvas.ts';

const LEAVES = ['#c7e553', '#87ba34', '#439231', '#246434', '#124231'];

export function tree(x: number, y: number, h: number, pine = false) {
  oval(x + 4, y, 8, 3, '#436136');
  box(x - 1, y - h / 2, 3, h / 2, '#4a3224');
  box(x - 1, y - h / 2, 1, h / 2, '#bb733b');
  for (let j = 0; j < h; j++) {
    const r = pine
      ? Math.floor(j * 0.31 * (j % 7 === 0 ? 0.72 : 1))
      : Math.round(Math.sqrt(j * (h - j)) * 0.82);
    for (let i = -r; i <= r; i++) {
      const tone = Math.floor((i / (r + 1) + j / h) * 1.8 + random(3) * 0.7);
      dot(x + i, y - h - 4 + j, LEAVES[Math.max(0, Math.min(4, tone))]);
    }
  }
}

export function flag(x: number, y: number, h: number) {
  box(x, y - h, 2, h, NAVY);
  box(x, y - h, 1, h, WHITE);
  for (let i = 1; i < 14; i++) {
    const wave = (i >> 2) % 2;
    box(x + i, y - h + wave, 1, 6, '#b8262b');
    box(x + i, y - h + wave, 1, 4, i < 8 ? '#ff6742' : '#ed3120');
  }
  dot(x, y - h - 1, '#ffca27');
}

export function car(x: number, y: number, color: string) {
  box(x - 7, y - 3, 15, 5, NAVY);
  box(x - 7, y - 5, 15, 5, color);
  box(x - 4, y - 8, 9, 4, color);
  box(x - 3, y - 7, 7, 3, '#1e4664');
  box(x, y - 7, 1, 3, color);
  box(x - 6, y - 2, 3, 4, NAVY);
  box(x + 4, y - 2, 3, 4, NAVY);
  dot(x - 5, y, STEEL);
  dot(x + 5, y, STEEL);
  box(x + 6, y - 4, 2, 2, WHITE);
}

export function sailboat(x: number, y: number) {
  for (let j = 0; j < 10; j++) box(x - 19 + random(30), y + random(6), 6, 1, '#92e6f6');
  const hull: Point[] = [
    [x - 18, y - 4],
    [x + 19, y - 4],
    [x + 11, y + 3],
    [x - 13, y + 3],
  ];
  const mainsail: Point[] = [
    [x - 16, y - 8],
    [x - 2, y - 33],
    [x - 2, y - 8],
  ];
  const jib: Point[] = [
    [x + 2, y - 27],
    [x + 16, y - 8],
    [x + 2, y - 8],
  ];
  poly(hull, NAVY);
  box(x - 17, y - 5, 35, 3, WHITE);
  box(x, y - 36, 1, 31, NAVY);
  poly(mainsail, WHITE);
  poly(jib, '#ef4126');
  line(x + 3, y - 20, x + 11, y - 10, SAND);
}

/** Rows of a five pixel wide glyph. */
const GLYPHS = {
  P: '11110 10001 10001 11110 10000 10000 10000',
  R: '11110 10001 10001 11110 10100 10010 10001',
  E: '11111 10000 10000 11110 10000 10000 11111',
  S: '01111 10000 10000 01110 00001 00001 11110',
  I: '11111 00100 00100 00100 00100 00100 11111',
  '?': '11110 00011 00011 01110 01100 00000 01100',
  '!': '01110 01110 01110 01110 00100 00000 01110',
  '…': '00000 00000 00000 10101 10101 00000 00000',
  '▶': '10000 11000 11110 11111 11110 11000 10000',
  Ⅱ: '11011 11011 11011 11011 11011 11011 11011',
  '✓': '00000 00001 00011 10110 11100 01000 00000',
};
export type Glyph = keyof typeof GLYPHS;

export function letters(text: Glyph[], x: number, y: number, color: string) {
  text.forEach((glyph, j) =>
    GLYPHS[glyph].split(' ').forEach((row, k) =>
      Array.from(row).forEach((pixel, l) => {
        if (pixel === '1') dot(x + j * 6 + l, y + k, color);
      }),
    ),
  );
}

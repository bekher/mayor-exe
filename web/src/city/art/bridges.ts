import type { Harbor, Site } from '../harbor.ts';
import { box, line, NAVY, STEEL, WHITE, type Point } from './canvas.ts';

/** Pairs of districts with a road between them. */
export const CROSSINGS: [from: number, to: number][] = [
  [1, 2],
  [1, 0],
  [1, 5],
  [5, 0],
  [5, 7],
  [0, 7],
  [0, 2],
  [0, 4],
  [2, 3],
  [3, 4],
  [4, 6],
  [4, 7],
  [7, 6],
];

/** The map position `j` steps along the deck, `w` across it and `h` below it. */
type Along = (j: number, w: number, h: number) => Point;

export function bridge([a, b]: [from: number, to: number], { sites, tall }: Harbor) {
  const { x, y }: Site = sites[a];
  const dx = sites[b].x - x;
  const dy = sites[b].y - y;
  const n = Math.ceil(Math.hypot(dx, dy));
  const across = Math.abs(dx) > Math.abs(dy);
  const along: Along = (j, w, h) => [
    x + (dx * j) / n + (across ? 0 : w),
    y + (dy * j) / n + (across ? w : 0) + h,
  ];
  function stroke(j: number, k: number, w: number, h: number, z: number, color: string) {
    line(...along(j, w, h), ...along(k, w, z), color);
  }

  // Shadow on the water, piers and deck.
  for (let w = -9; w <= 9; w++) stroke(0, n, w, 14, 14, '#064d79');
  for (let j = 0; j < n; j += 36) {
    const [px, py] = along(j, 0, 6);
    box(px - 4, py, 9, 17, NAVY);
    box(px - 4, py, 4, 15, STEEL);
    box(px - 6, py + 14, 14, 3, '#66d6ec');
  }
  for (let w = -10; w <= 10; w++) stroke(0, n, w, 3, 3, NAVY);
  for (let w = -9; w <= 9; w++)
    stroke(0, n, w, 0, 0, Math.abs(w) > 6 ? '#acb2b8' : '#4a5160');
  for (let j = 0; j < n; j += 14) stroke(j, j + 6, 0, 0, 0, '#ffe584');

  if (signatureSpan(a + '-' + b, along, n, tall)) return;
  const paint = (a + b) % 2 ? '#cc4534' : '#447697';
  for (const w of [-9, 9]) {
    for (let j = 0; j < n; j += 24) {
      stroke(j, j + 12, w, -1, -12, NAVY);
      stroke(j + 12, j + 24, w, -12, -1, NAVY);
      stroke(j, j + 12, w, -2, -13, paint);
      stroke(j + 12, j + 24, w, -13, -2, paint);
      stroke(j, j, w, 0, -12, paint);
    }
    stroke(0, n, w, -11, -11, NAVY);
    stroke(0, n, w, -12, -12, paint);
    stroke(0, n, w, -13, -13, WHITE);
  }
}

/** Uses broad east-west crossings for the well-known bridges, on either layout.
 *  Returns false for a crossing that gets a plain truss. */
function signatureSpan(crossing: string, along: Along, n: number, tall: boolean) {
  const stone = crossing === '7-6';
  const arch = crossing === '2-3';
  if (arch && tall) return false;
  if (!stone && !arch && crossing !== '1-2') return false;

  const start = Math.round(n * 0.34);
  const end = n - start;
  const shade = stone ? '#795846' : arch ? '#942a26' : '#113961';
  const light = stone ? '#edc798' : arch ? '#f7643f' : '#7ec8ed';
  const approach = arch ? 0 : 57;

  // Cables or the arch, with hangers down to the deck.
  for (let j = start - approach; j <= end + approach; j++) {
    const t = (j - start) / (end - start);
    const h =
      t < 0 || t > 1
        ? Math.max(0, 57 - Math.min(Math.abs(j - start), Math.abs(j - end)))
        : arch
          ? 12 + 38 * 4 * t * (1 - t)
          : 56 - 43 * 4 * t * (1 - t);
    const [x, y] = along(j, 0, 0);
    if (j % 9 === 0) box(x, y - h, 1, h, shade);
    box(x, y - h, 1, arch ? 8 : 3, shade);
    box(x, y - h, 1, 2, light);
  }

  for (const j of [start, end]) {
    const [u, v] = along(j, 0, 0);
    const x = Math.round(u);
    const y = Math.round(v);
    box(x - 14, y + 4, 29, 16, shade);
    box(x - 12, y + 5, 24, 12, light);
    const h = arch ? 24 : 64;
    for (const k of stone ? [-12, 0, 12] : [-12, 12]) {
      box(x + k - 3, y - h, 7, h + 6, shade);
      box(x + k - 3, y - h, 4, h + 5, light);
      for (let l = 5; l < h; l += 8) box(x + k - 3, y - l, 6, 1, shade);
    }
    box(x - 16, y - h, 33, 10, shade);
    box(x - 16, y - h, 31, 7, light);
    box(x - 16, y - h - 1, 32, 2, WHITE);
    if (stone) {
      // Pointed arches.
      for (const k of [-6, 6])
        for (let l = 0; l < 5; l++) {
          box(x + k - 4, y - 55 + l, 5 - l, 1, light);
          box(x + k + l, y - 55 + l, 5 - l, 1, light);
        }
    } else if (!arch) {
      for (let k = 0; k < 2; k++) {
        line(x - 10, y - 55 + k * 17, x + 10, y - 38 + k * 17, shade);
        line(x + 10, y - 55 + k * 17, x - 10, y - 38 + k * 17, shade);
      }
    }
  }
  return true;
}

/** A picture as packed pixels, in the byte order canvas image data has. */
export interface Surface {
  width: number;
  height: number;
  data: Uint32Array;
}

/** `#rrggbb` as an opaque packed pixel. */
export function ink(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return ((255 << 24) | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0;
}

/** `a` turning into `b` as `share` goes from 0 to 1. */
export function mix(a: number, b: number, share: number) {
  let result = 255 << 24;
  for (const shift of [0, 8, 16]) {
    const from = (a >> shift) & 255;
    result |= Math.round(from + (((b >> shift) & 255) - from) * share) << shift;
  }
  return result >>> 0;
}

export function box(
  s: Surface,
  x: number,
  y: number,
  w: number,
  h: number,
  color: number,
) {
  const left = Math.max(0, x);
  const right = Math.min(s.width, x + w);
  if (left >= right) return;
  for (let j = Math.max(0, y); j < Math.min(s.height, y + h); j++)
    s.data.fill(color, j * s.width + left, j * s.width + right);
}

/** Draws rows of characters. Characters without a colour stay transparent. */
export function bitmap(
  s: Surface,
  rows: string[],
  colors: Record<string, number>,
  x: number,
  y: number,
) {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const color = colors[row[i]];
      if (color !== undefined) box(s, x + i, y + j, 1, 1, color);
    }
  });
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** The ordered dither: rounds `value` up or down depending on the place in the grid. */
export function dither(value: number, x: number, y: number) {
  return Math.floor(value + (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16);
}

/** A number from 0 up to 1 that is always the same for the same `n`. */
export function chance(n: number) {
  let h = Math.imul(n ^ 0x5bd1e995, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** How far `time` is between two moments, from 0 to 1. */
export function between(time: number, from: number, to: number) {
  return Math.min(1, Math.max(0, (time - from) / (to - from)));
}

/** Starts and stops gently. */
export function smooth(share: number) {
  return share * share * (3 - 2 * share);
}

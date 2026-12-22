// Integer-only drawing primitives keep every edge on the sprite grid.
export type Point = [x: number, y: number];

export const NAVY = '#142039';
export const WHITE = '#fffdeb';
export const SAND = '#ffe1a0';
export const STEEL = '#758598';
export const SHADOW = '#37465e';

/** The sprite being drawn, and the random sequence that varies its details. */
let ctx: CanvasRenderingContext2D;
let seed = 0;

/** Starts a repeatable sequence, so the same subject always looks the same. */
export function reseed(value: number) {
  seed = value;
}

/** An integer from 0 up to but not including `n`. */
export function random(n: number) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor((seed / 4294967296) * n);
}

/** Draws on a new canvas with its origin at `ox`, `oy` and returns a data URL. */
export function sprite(w: number, h: number, ox: number, oy: number, draw: () => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const context = canvas.getContext('2d');
  if (!context) throw Error('Canvas drawing is unavailable');
  ctx = context;
  ctx.translate(ox, oy);
  draw();
  return canvas.toDataURL();
}

/** Draws with the origin moved. */
export function shifted(x: number, y: number, draw: () => void) {
  ctx.save();
  ctx.translate(x, y);
  draw();
  ctx.restore();
}

export function box(x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

export function dot(x: number, y: number, color: string) {
  box(x, y, 1, 1, color);
}

export function line(x: number, y: number, a: number, b: number, color: string) {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x - a), Math.abs(y - b))));
  for (let j = 0; j <= n; j++) dot(x + ((a - x) * j) / n, y + ((b - y) * j) / n, color);
}

export function poly(points: Point[], color: string) {
  const ys = points.map((p) => p[1]);
  for (let y = Math.ceil(Math.min(...ys)); y <= Math.max(...ys); y++) {
    const xs: number[] = [];
    points.forEach(([x1, y1], j) => {
      const [x2, y2] = points[(j + 1) % points.length];
      if (y1 > y !== y2 > y) xs.push(Math.round(x1 + ((x2 - x1) * (y - y1)) / (y2 - y1)));
    });
    xs.sort((a, b) => a - b);
    for (let i = 0; i < xs.length; i += 2) box(xs[i], y, xs[i + 1] - xs[i] + 1, 1, color);
  }
}

export function oval(x: number, y: number, w: number, h: number, color: string) {
  for (let j = -h; j <= h; j++) {
    const r = Math.round(w * Math.sqrt(1 - (j * j) / (h * h)));
    box(x - r, y + j, r * 2 + 1, 1, color);
  }
}

/** The outline of an ellipse. `tilt` lowers its right end. */
export function ring(
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  tilt = 0,
) {
  for (let t = 0; t < 6.29; t += 0.015)
    dot(x + w * Math.cos(t), y + h * Math.sin(t) + tilt * Math.cos(t), color);
}

/** A solid standing on its front corner, `w` to the left and `d` to the right. */
export function block(
  x: number,
  y: number,
  w: number,
  d: number,
  h: number,
  left: string,
  right: string,
  top: string,
) {
  for (let i = 0; i <= w; i++) box(x - i, y - (i >> 1) - h, 1, h + 1, left);
  for (let i = 1; i <= d; i++) box(x + i, y - (i >> 1) - h, 1, h + 1, right);
  poly(
    [
      [x - w, y - w / 2 - h],
      [x - w + d, y - (w + d) / 2 - h],
      [x + d, y - d / 2 - h],
      [x, y - h + 1],
    ],
    top,
  );
}

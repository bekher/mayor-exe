import { lettering } from './glyphs.ts';
import { between, box, chance, ink, type Surface } from './pixels.ts';
import { ferry, quay } from './quay.ts';
import { city, sky, water, type Place } from './skyline.ts';

/** From this moment on, in milliseconds, everything has arrived. */
export const FINISHED = 4000;

/** The part of the picture every screen shows. The rest is more sky, city and water. */
const CORE = { width: 150, height: 126 };

/** Pixels as large as fit, in whole pixels of the screen, for a screen of that size. */
export function fit(width: number, height: number) {
  const size = Math.min(width / CORE.width, height / CORE.height);
  const scale = Math.max(1, Math.floor(size));
  return {
    scale,
    columns: Math.max(1, Math.ceil(width / scale)),
    rows: Math.max(1, Math.ceil(height / scale)),
  };
}

/** Draws the whole picture as it is `time` milliseconds after the start. */
export function paint(s: Surface, time: number) {
  const spare = s.height - CORE.height;
  const top = Math.round(spare * (spare > 0 ? 0.55 : 0.3));
  const place: Place = { middle: s.width >> 1, horizon: top + 82 };

  sky(s, place, time);
  const heights = city(s, place, time);
  water(s, place, time, heights);
  ferry(s, place, time);
  quay(s, place, time);
  wordmark(s, place.middle, top + 8, time);
}

const WORD = lettering('mayor.exe');
/** Lit from above, like brass. One colour for each row of a letter. */
const BRASS = [
  ...Array(2).fill('#fffdeb'),
  ...Array(3).fill('#fff1b8'),
  ...Array(3).fill('#ffe07c'),
  ...Array(4).fill('#ffc452'),
  ...Array(4).fill('#f7a644'),
].map(ink);
const LAMP = ink('#8ff5e2');
const SIDE = ink('#a8406c');
const UNDER = ink('#1c0f33');

/** The letters come down as single pixels, from left to right. */
function wordmark(s: Surface, middle: number, top: number, time: number) {
  const left = middle - (WORD.width >> 1);
  const falling = WORD.pixels.map((pixel, n) => {
    const start = 450 + pixel.x * 7 + chance(n + 77) * 260;
    const share = between(time, start, start + 380);
    return { ...pixel, share, y: pixel.y - Math.round((1 - share) ** 2 * 26) };
  });

  // Only letters that have landed cast a shadow, and no shadow lies on a letter.
  const landed = falling.filter((pixel) => pixel.share === 1 && !pixel.lamp);
  for (const { x, y } of landed) box(s, left + x + 1, top + y + 1, 2, 2, UNDER);
  for (const { x, y } of landed) box(s, left + x + 1, top + y + 1, 1, 1, SIDE);
  falling.forEach(({ x, y, lamp, share }, n) => {
    if (share > 0) box(s, left + x, top + y, 1, 1, lamp ? LAMP : BRASS[WORD.pixels[n].y]);
  });
}

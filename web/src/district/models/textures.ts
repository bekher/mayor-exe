// One atlas for every facade, one for the state badges and a water tile, painted
// at one texel per world unit. The layout is plain data, so geometry needs no canvas.
import {
  CanvasTexture,
  NearestFilter,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
} from 'three';
import type { Provider } from '../../../../shared/contracts.ts';
import type { Building } from '../scene/scene.ts';
import {
  ACCENT,
  BADGES,
  FACADES,
  GLYPHS,
  NAVY,
  WHITE,
  random,
  type Facade,
  type Masonry,
} from './palette.ts';

export type UV = readonly [number, number];
type Paint = CanvasRenderingContext2D;

const ATLAS = { width: 512, height: 128 };
/** Cells are painted past their edge, so a filtered silhouette never shows a neighbour. */
const PATCH = 48,
  CELL = 52;
export const FLOOR = 8,
  SHOP_HEIGHT = 8;
const names = Object.keys(FACADES) as Facade[];
const providers = Object.keys(ACCENT) as Provider[];

const uv = (x: number, y: number): UV => [x / ATLAS.width, 1 - y / ATLAS.height];
/** Lower left corner of a facade, at most 48 units wide and five floors high. */
export const facadeUV = (name: Facade, dark: boolean) =>
  uv(names.indexOf(name) * CELL + 2, (dark ? 1 : 0) * CELL + 2 + PATCH);
export const shopUV = (provider: Provider, dark: boolean) =>
  uv(
    (providers.indexOf(provider) * 2 + (dark ? 1 : 0)) * CELL + 2,
    2 * CELL + 2 + SHOP_HEIGHT,
  );
/** A white texel for faces that take their colour from the vertices. */
export const BLANK = uv(ATLAS.width - 4, ATLAS.height - 4);
export const texels = (n: number, axis: 'u' | 'v') =>
  n / (axis === 'u' ? ATLAS.width : ATLAS.height);

function box(ctx: Paint, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}
/** Runs a painter in local coordinates, clipped to its cell. */
function cell(ctx: Paint, x: number, y: number, w: number, h: number, paint: () => void) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.translate(x + 2, y + 2);
  paint();
  ctx.restore();
}

/** The window grid of `office` in pixels.js: a pier, then a window, every six units. */
function facade(
  ctx: Paint,
  [light, shade, trim, line]: Masonry,
  dark: boolean,
  curtain: boolean,
  roll: (n: number) => number,
) {
  box(ctx, -2, -2, CELL, CELL, dark ? shade : light);
  for (let bottom = PATCH; bottom > -FLOOR; bottom -= FLOOR) {
    for (let x = -6; x < PATCH + 6; x += 6) {
      if (!curtain) box(ctx, x, bottom - 8, 1, 8, dark ? light : trim);
      const left = curtain ? x : x + 2,
        width = curtain ? 6 : 4;
      box(ctx, left, bottom - 7, width, 5, NAVY);
      box(
        ctx,
        left + 1,
        bottom - 6,
        width - 1,
        3,
        roll(5) === 0 ? (roll(3) ? '#ffd65a' : '#fffaca') : dark ? '#345179' : '#5c8da7',
      );
      box(ctx, x + 5, bottom - 6, 1, 1, '#b5edff');
    }
    box(ctx, -2, bottom - 2, CELL, 1, dark ? light : trim);
    box(ctx, -2, bottom - 1, CELL, 1, line);
  }
}
function clapboard(ctx: Paint, dark: boolean) {
  const [light, shade, , line] = FACADES.timber;
  box(ctx, -2, -2, CELL, CELL, dark ? shade : light);
  for (let y = 1; y < CELL; y += 3) box(ctx, -2, y, CELL, 1, dark ? line : '#dcaf77');
  for (let y = PATCH - 15; y > -8; y -= 16)
    for (let x = 5; x < PATCH; x += 10) {
      box(ctx, x - 1, y - 1, 7, 11, '#31505a');
      box(ctx, x, y, 5, 8, WHITE);
      box(ctx, x + 1, y + 1, 3, 6, '#487cac');
      box(ctx, x - 1, y + 9, 7, 2, '#b53a23');
    }
}
/** Glazed fronts under awnings in the provider's colour, with a door in the middle. */
function shop(ctx: Paint, accent: string, dark: boolean) {
  box(ctx, -2, -2, CELL, SHOP_HEIGHT + 4, NAVY);
  for (let x = -2; x < PATCH + 2; x++) {
    if ((x + 2) % 5) box(ctx, x, 3, 1, 3, dark ? '#46748f' : '#9ac8dd');
    box(ctx, x, -2, 1, 4, (x + 2) % 5 < 3 ? accent : WHITE);
  }
  // A dark wall keeps the same stripes, one tone down.
  if (dark) box(ctx, -2, -2, CELL, 4, '#14203950');
}

function canvas(width: number, height: number) {
  const el = document.createElement('canvas');
  el.width = width;
  el.height = height;
  const ctx = el.getContext('2d');
  if (!ctx) throw Error('Canvas is unavailable');
  return ctx;
}
function texture(ctx: Paint) {
  const t = new CanvasTexture(ctx.canvas);
  t.colorSpace = SRGBColorSpace;
  t.magFilter = t.minFilter = NearestFilter;
  t.generateMipmaps = false;
  return t;
}

function paintAtlas() {
  const ctx = canvas(ATLAS.width, ATLAS.height);
  for (const [k, name] of names.entries())
    for (const dark of [false, true]) {
      // Light and dark walls share a seed so the same windows are lit.
      const roll = random(982 + k);
      cell(ctx, k * CELL, dark ? CELL : 0, CELL, CELL, () =>
        name === 'timber'
          ? clapboard(ctx, dark)
          : facade(ctx, FACADES[name], dark, name === 'glass', roll),
      );
    }
  for (const [k, provider] of providers.entries())
    for (const dark of [false, true])
      cell(ctx, (k * 2 + (dark ? 1 : 0)) * CELL, 2 * CELL, CELL, SHOP_HEIGHT + 4, () =>
        shop(ctx, ACCENT[provider], dark),
      );
  box(ctx, ATLAS.width - 8, ATLAS.height - 8, 8, 8, '#fff');
  return texture(ctx);
}

const BADGE = { width: 128, height: 64, column: 32, row: 16 };
const states = Object.keys(BADGES) as (keyof typeof BADGES)[];
const taskText = (tasks: number) => '▶' + (tasks > 9 ? '9+' : tasks);
const TASKS = Array.from({ length: 10 }, (_, k) => taskText(k + 1));

/** Size in badge pixels and position in the badge texture. */
export interface Sign {
  width: number;
  height: number;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}
function sign(slot: number, width: number, height: number, left = 0): Sign {
  const x = (slot % 4) * BADGE.column + left,
    y = Math.floor(slot / 4) * BADGE.row;
  return {
    width,
    height,
    u0: x / BADGE.width,
    u1: (x + width) / BADGE.width,
    v0: 1 - (y + height) / BADGE.height,
    v1: 1 - y / BADGE.height,
  };
}
/** The observed state, and above it the number of background tasks. */
export function signsOf(b: Building): Sign[] {
  const signs = b.state === 'done' ? [] : [sign(states.indexOf(b.state), 12, 15)];
  const text = taskText(b.tasks);
  if (b.tasks)
    signs.push(sign(states.length + TASKS.indexOf(text), 2 + 6 * text.length + 1, 11));
  return signs;
}

/** Only the colour of the state, painted next to its badge. */
const DOT = { left: 16, size: 5 };
export const dotOf = (b: Building): Sign[] =>
  b.state === 'done' ? [] : [sign(states.indexOf(b.state), DOT.size, DOT.size, DOT.left)];

function letters(ctx: Paint, text: string, x: number, y: number, color: string) {
  for (const [k, ch] of [...text].entries())
    for (const [j, row] of GLYPHS[ch].split(' ').entries())
      for (let i = 0; i < 5; i++)
        if (row[i] === '1') box(ctx, x + k * 6 + i, y + j, 1, 1, color);
}
function paintBadges() {
  const ctx = canvas(BADGE.width, BADGE.height);
  const at = (slot: number, paint: () => void) => {
    ctx.save();
    ctx.translate((slot % 4) * BADGE.column, Math.floor(slot / 4) * BADGE.row);
    paint();
    ctx.restore();
  };
  for (const [k, state] of states.entries())
    at(k, () => {
      const [glyph, color] = BADGES[state];
      box(ctx, 0, 0, 12, 12, NAVY);
      box(ctx, 1, 1, 10, 10, color);
      box(ctx, 1, 1, 10, 1, WHITE);
      box(ctx, 4, 12, 4, 1, NAVY);
      box(ctx, 5, 13, 2, 2, NAVY);
      letters(ctx, glyph, 4, 3, state === 'failed' ? WHITE : NAVY);
      box(ctx, DOT.left, 0, DOT.size, DOT.size, NAVY);
      box(ctx, DOT.left + 1, 1, DOT.size - 2, DOT.size - 2, color);
    });
  for (const [k, text] of TASKS.entries())
    at(states.length + k, () => {
      const width = 2 + 6 * text.length + 1;
      box(ctx, 0, 0, width, 11, '#bdffbb');
      box(ctx, 1, 1, width - 2, 9, '#075738');
      letters(ctx, text, 2, 2, WHITE);
    });
  return texture(ctx);
}

function paintWater() {
  const ctx = canvas(192, 128),
    roll = random(421);
  box(ctx, 0, 0, 192, 128, '#1368a5');
  for (let j = 0; j < 420; j++) {
    const x = roll(192),
      y = roll(128),
      w = roll(7) + 1;
    box(ctx, x, y, w, 1, ['#176eb1', '#0b609d', '#1875b4', '#1262a0'][roll(4)]);
    if (j % 13 === 0) {
      box(ctx, x, y, w, 1, '#3593c7');
      box(ctx, x + 3, y + 2, 3, 1, '#0a5597');
    }
  }
  const t = texture(ctx);
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

export interface Textures {
  atlas: Texture;
  badges: Texture;
  water: Texture;
}
export const paintTextures = (): Textures => ({
  atlas: paintAtlas(),
  badges: paintBadges(),
  water: paintWater(),
});

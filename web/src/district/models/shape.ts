// Collects flat-shaded faces into one geometry. Faces towards the z avenue are light
// and faces towards the x avenue dark, so every view shows one of each.
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Matrix4,
} from 'three';
import type { Provider } from '../../../../shared/contracts.ts';
import { FACADES, SHADOW, STEEL, WHITE, type Facade } from './palette.ts';
import {
  BLANK,
  FLOOR,
  SHOP_HEIGHT,
  facadeUV,
  shopUV,
  texels,
  type UV,
} from './textures.ts';

type Point = [number, number, number];
/** Light side, dark side, top. */
export type Tone = readonly [light: string, dark: string, top: string];
type Skin = (dark: boolean) => UV;

const colors = new Map<string, Color>();
const color = (hex: string) =>
  colors.get(hex) ?? (colors.set(hex, new Color(hex)), colors.get(hex)!);

export class Shape {
  private position: number[] = [];
  private uv: number[] = [];
  private color: number[] = [];
  private index: number[] = [];
  /** Boxes that stand for the shape when picking. */
  private hits: [Point, Point][] = [];

  /** Corners run anticlockwise from the lower left, seen from outside. */
  face(
    corners: [Point, Point, Point, Point],
    hex: string,
    from: UV = BLANK,
    width = 0,
    height = 0,
  ) {
    const n = this.position.length / 3,
      { r, g, b } = color(hex);
    const u = texels(width, 'u'),
      v = texels(height, 'v');
    this.position.push(...corners.flat());
    this.uv.push(
      from[0],
      from[1],
      from[0] + u,
      from[1],
      from[0] + u,
      from[1] + v,
      from[0],
      from[1] + v,
    );
    for (let k = 0; k < 4; k++) this.color.push(r, g, b);
    this.index.push(n, n + 1, n + 2, n, n + 2, n + 3);
    return this;
  }

  /** x and z are the centre, y is the base. */
  box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    [light, dark, top]: Tone,
    skin?: Skin,
  ) {
    const a = x - w / 2,
      b = x + w / 2,
      t = y + h,
      c = z - d / 2,
      e = z + d / 2;
    const day = skin?.(false),
      shade = skin?.(true);
    this.face(
      [
        [a, y, e],
        [b, y, e],
        [b, t, e],
        [a, t, e],
      ],
      light,
      day,
      day && w,
      day && h,
    );
    this.face(
      [
        [b, y, c],
        [a, y, c],
        [a, t, c],
        [b, t, c],
      ],
      light,
      day,
      day && w,
      day && h,
    );
    this.face(
      [
        [b, y, e],
        [b, y, c],
        [b, t, c],
        [b, t, e],
      ],
      dark,
      shade,
      shade && d,
      shade && h,
    );
    this.face(
      [
        [a, y, c],
        [a, y, e],
        [a, t, e],
        [a, t, c],
      ],
      dark,
      shade,
      shade && d,
      shade && h,
    );
    return this.face(
      [
        [a, t, e],
        [b, t, e],
        [b, t, c],
        [a, t, c],
      ],
      top,
    );
  }
  /** A box that also counts when picking. */
  solid(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tone: Tone,
    skin?: Skin,
  ) {
    return this.box(x, y, z, w, h, d, tone, skin).hit(x, y, z, w, h, d);
  }
  hit(x: number, y: number, z: number, w: number, h: number, d: number) {
    this.hits.push([
      [x, y + h / 2, z],
      [w, h, d],
    ]);
    return this;
  }
  /** Flat on the ground, from its near corner. */
  slab(x: number, z: number, w: number, d: number, y: number, hex: string) {
    return this.face(
      [
        [x, y, z + d],
        [x + w, y, z + d],
        [x + w, y, z],
        [x, y, z],
      ],
      hex,
    );
  }

  /** Walls with windows, a cornice and a flat roof. Returns the roof height. */
  office(
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    floors: number,
    name: Facade,
  ) {
    const h = floors * FLOOR + 4,
      [light, dark, trim, line] = FACADES[name],
      top = y + h;
    this.solid(x, y, z, w, h, d, ['#fff', '#fff', trim], (shade) =>
      facadeUV(name, shade),
    );
    this.box(x, top - 4, z, w + 1, 1, d + 1, [line, line, line]);
    this.box(x, top - 3, z, w + 2, 3, d + 2, [
      trim,
      name === 'glass' ? light : dark,
      trim,
    ]);
    this.box(x, top, z, w - 3, 0.4, d - 3, [line, line, STEEL]);
    return top;
  }
  /** The glazed ground floor. */
  shop(x: number, y: number, z: number, w: number, d: number, provider: Provider) {
    this.box(x, y, z, w + 1.6, SHOP_HEIGHT, d + 1.6, ['#fff', '#fff', WHITE], (shade) =>
      shopUV(provider, shade),
    );
    for (const [dw, dd] of [
      [5, d + 2.4],
      [w + 2.4, 5],
    ])
      this.box(x, y, z, dw, 7, dd, ['#ffe1a0', '#b28b54', SHADOW]);
  }

  /** Tones run from the lit side to the shaded side. Zero as the upper radius makes a cone. */
  round(
    x: number,
    y: number,
    z: number,
    r0: number,
    r1: number,
    h: number,
    tones: readonly string[],
    top?: string,
    sides = 12,
  ) {
    const at = (k: number, r: number, height: number): Point => {
      const angle = ((k + 0.5) / sides) * 2 * Math.PI;
      return [x + r * Math.cos(angle), height, z + r * Math.sin(angle)];
    };
    for (let k = 0; k < sides; k++) {
      const angle = ((k + 1) / sides) * 2 * Math.PI;
      const shade = Math.min(
        tones.length - 1,
        Math.floor(Math.abs(Math.cos(angle)) * tones.length),
      );
      this.face(
        [at(k + 1, r0, y), at(k, r0, y), at(k, r1, y + h), at(k + 1, r1, y + h)],
        tones[shade],
      );
      if (top && r1)
        this.face(
          [[x, y + h, z], at(k + 1, r1, y + h), at(k, r1, y + h), [x, y + h, z]],
          top,
        );
    }
    return this;
  }
  /** Half a sphere, or a flatter cap when h is below r. */
  dome(
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    tones: readonly string[],
    sides = 12,
  ) {
    const rings = 4,
      at = (k: number) => ((k / rings) * Math.PI) / 2;
    for (let k = 0; k < rings; k++) {
      const low = Math.sin(at(k)) * h;
      this.round(
        x,
        y + low,
        z,
        r * Math.cos(at(k)),
        k === rings - 1 ? 0 : r * Math.cos(at(k + 1)),
        Math.sin(at(k + 1)) * h - low,
        tones,
        undefined,
        sides,
      );
    }
    return this;
  }
  /** Four sloping sides. */
  taper(
    x: number,
    y: number,
    z: number,
    w0: number,
    d0: number,
    w1: number,
    d1: number,
    h: number,
    [light, dark, top]: Tone,
  ) {
    const at = (sx: number, sz: number, up: boolean): Point => [
      x + (sx * (up ? w1 : w0)) / 2,
      up ? y + h : y,
      z + (sz * (up ? d1 : d0)) / 2,
    ];
    for (const s of [1, -1]) {
      this.face(
        [at(-s, s, false), at(s, s, false), at(s, s, true), at(-s, s, true)],
        light,
      );
      this.face(
        [at(s, s, false), at(s, -s, false), at(s, -s, true), at(s, s, true)],
        dark,
      );
    }
    return this.face(
      [at(-1, 1, true), at(1, 1, true), at(1, -1, true), at(-1, -1, true)],
      top,
    );
  }
  /** A pitched roof with its ridge along z, tiled in strips. */
  gable(
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    h: number,
    tiles: readonly string[],
    end: string,
  ) {
    const a = x - w / 2,
      b = x + w / 2,
      c = z - d / 2,
      e = z + d / 2,
      t = y + h,
      strips = Math.round(d / 3);
    for (let k = 0; k < strips; k++) {
      const near = c + (k * d) / strips,
        far = c + ((k + 1) * d) / strips,
        tile = tiles[k % tiles.length];
      this.face(
        [
          [b, y, far],
          [b, y, near],
          [x, t, near],
          [x, t, far],
        ],
        tile,
      );
      this.face(
        [
          [a, y, near],
          [a, y, far],
          [x, t, far],
          [x, t, near],
        ],
        tile,
      );
    }
    this.face(
      [
        [a, y, e],
        [b, y, e],
        [x, t, e],
        [x, t, e],
      ],
      end,
    );
    return this.face(
      [
        [b, y, c],
        [a, y, c],
        [x, t, c],
        [x, t, c],
      ],
      end,
    );
  }

  geometry() {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.position, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new Float32BufferAttribute(this.color, 3));
    g.setIndex(this.index);
    g.computeBoundingSphere();
    return g;
  }
  /** The picking boxes as one geometry, never drawn. */
  hitGeometry() {
    const g = new BufferGeometry(),
      position: number[] = [],
      index: number[] = [];
    for (const [center, size] of this.hits) {
      const part = new BoxGeometry(...size).applyMatrix4(
        new Matrix4().makeTranslation(...center),
      );
      const n = position.length / 3;
      position.push(...part.getAttribute('position').array);
      index.push(...Array.from(part.getIndex()!.array, (k) => k + n));
    }
    g.setAttribute('position', new Float32BufferAttribute(position, 3));
    g.setIndex(index);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

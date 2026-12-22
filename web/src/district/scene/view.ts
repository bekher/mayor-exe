// Camera maths for the 2:1 isometric view, in CSS pixels and world units.
export const TILT = Math.PI / 6;
const SIN = Math.sin(TILT),
  COS = Math.cos(TILT);
/** Height of the point the camera looks at, about half a building. */
export const EYE = 30;
const MIN_ZOOM = 0.05,
  MAX_ZOOM = 8;

export interface View {
  /** Point on the ground at the centre of the canvas. Turning keeps it in place. */
  x: number;
  z: number;
  /** CSS pixels per world unit. */
  zoom: number;
  /** Quarter turns. Unbounded, so queued turns add up. */
  yaw: number;
}
export interface Size {
  width: number;
  height: number;
}

/** What lies at the top of the screen in each view. The first is the 2D city's. */
export const COMPASS = ['North', 'West', 'South', 'East'] as const;
export const compass = (yaw: number) => COMPASS[((Math.round(yaw) % 4) + 4) % 4];

function heading(yaw: number): [number, number] {
  const angle = ((yaw + 0.5) * Math.PI) / 2;
  return [Math.sin(angle), Math.cos(angle)];
}
/** Unit vector from the scene towards the camera. */
export function towards(yaw: number): [number, number, number] {
  const [s, c] = heading(yaw);
  return [s * COS, SIN, c * COS];
}
/** World directions of screen right and screen up. */
export function axes(yaw: number): {
  right: [number, number, number];
  up: [number, number, number];
} {
  const [s, c] = heading(yaw);
  return { right: [c, 0, -s], up: [-s * SIN, COS, -c * SIN] };
}

/** Larger depths are closer to the camera. */
export function project(v: View, size: Size, x: number, y: number, z: number) {
  const [s, c] = heading(v.yaw),
    dx = x - v.x,
    dz = z - v.z;
  const near = dx * s + dz * c;
  return {
    x: size.width / 2 + (dx * c - dz * s) * v.zoom,
    y: size.height / 2 + (near * SIN - (y - EYE) * COS) * v.zoom,
    depth: near * COS + (y - EYE) * SIN,
  };
}
/** The ground point under a pixel. */
export function ground(v: View, size: Size, px: number, py: number) {
  const [s, c] = heading(v.yaw);
  const right = (px - size.width / 2) / v.zoom;
  const near = ((py - size.height / 2) / v.zoom - EYE * COS) / SIN;
  return { x: v.x + right * c + near * s, z: v.z - right * s + near * c };
}

/** Move the scene with the pointer. */
export function pan(v: View, dx: number, dy: number): View {
  const [s, c] = heading(v.yaw),
    right = dx / v.zoom,
    near = dy / v.zoom / SIN;
  return { ...v, x: v.x - right * c - near * s, z: v.z + right * s - near * c };
}
/** Keep the ground under the pointer in place. */
export function zoomAt(
  v: View,
  size: Size,
  factor: number,
  px: number,
  py: number,
): View {
  const next = { ...v, zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom * factor)) };
  const from = ground(v, size, px, py),
    to = ground(next, size, px, py);
  return { ...next, x: v.x + from.x - to.x, z: v.z + from.z - to.z };
}
/** Stop the district from being dragged out of reach. */
export function clamp(v: View, extent: number): View {
  const limit = (n: number) => Math.min(extent * 1.2, Math.max(-extent * 0.2, n));
  return { ...v, x: limit(v.x), z: limit(v.z) };
}
/** The whole district. The same zoom fits all four views of a square plan. */
export function overview(size: Size, extent: number, yaw: number): View {
  const zoom = Math.min(
    (size.width - 24) / (extent * Math.SQRT2),
    (size.height - 24) / (extent * Math.SQRT2 * SIN + 90),
    3,
  );
  return { x: extent / 2, z: extent / 2, zoom: Math.max(MIN_ZOOM, zoom), yaw };
}
/** A building and its neighbours. Never zooms out from what is on screen. */
export function closeUp(v: View, size: Size, x: number, z: number): View {
  return {
    ...v,
    x,
    z,
    zoom: Math.max(v.zoom, Math.min(size.width / 220, size.height / 200, 3)),
  };
}

/** Signed quarter turns to one of the four stops. A half turn goes forward. */
export function shortestTurn(from: number, stop: number) {
  const d = (((stop - from) % 4) + 4) % 4;
  return d > 2 ? d - 4 : d;
}
export function mix(from: View, to: View, t: number): View {
  const p = 1 - (1 - t) ** 3,
    at = (k: keyof View) => from[k] + (to[k] - from[k]) * p;
  return t >= 1 ? to : { x: at('x'), z: at('z'), zoom: at('zoom'), yaw: at('yaw') };
}
export const sameView = (a: View, b: View) =>
  a.x === b.x && a.z === b.z && a.zoom === b.zoom && a.yaw === b.yaw;

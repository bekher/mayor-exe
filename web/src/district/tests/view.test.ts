import { OrthographicCamera, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { contains, placeLabels, type Rect, type Tag } from '../renderer/labels.ts';
import { aim } from '../renderer/picking.ts';
import { summary } from '../renderer/stats.ts';
import {
  axes,
  closeUp,
  compass,
  ground,
  mix,
  overview,
  pan,
  project,
  shortestTurn,
  zoomAt,
  type View,
} from '../scene/view.ts';

const size = { width: 1000, height: 700 };
const at = (yaw: number, zoom = 1.3): View => ({ x: 200, z: 310, zoom, yaw });
const points = [
  [0, 0, 0],
  [200, 30, 310],
  [500, 80, 120],
  [-90, 12, 700],
] as const;

test.each([0, 1, 2, 3, 0.37, -5])('projection matches three.js at yaw %d', (yaw) => {
  const camera = new OrthographicCamera(),
    view = at(yaw);
  aim(camera, view, size);
  for (const [x, y, z] of points) {
    const ndc = new Vector3(x, y, z).project(camera),
      p = project(view, size, x, y, z);
    expect(((ndc.x + 1) / 2) * size.width).toBeCloseTo(p.x, 3);
    expect(((1 - ndc.y) / 2) * size.height).toBeCloseTo(p.y, 3);
    expect(Math.abs(ndc.z)).toBeLessThan(1);
  }
  const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0),
    up = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  expect(right.distanceTo(new Vector3(...axes(yaw).right))).toBeLessThan(1e-6);
  expect(up.distanceTo(new Vector3(...axes(yaw).up))).toBeLessThan(1e-6);
});

test('the first view is the 2:1 projection of the 2D city', () => {
  const v = { x: 0, z: 0, zoom: Math.SQRT2, yaw: 0 },
    origin = project(v, size, 0, 0, 0),
    step = project(v, size, 10, 0, 0);
  expect(step.x - origin.x).toBeCloseTo(10);
  expect(step.y - origin.y).toBeCloseTo(5);
  expect([0, 1, 2, 3, 4, -1].map(compass)).toEqual([
    'North',
    'West',
    'South',
    'East',
    'North',
    'East',
  ]);
});

test.each([0, 1, 2, 3])('panning and zooming follow the pointer in view %d', (yaw) => {
  const v = at(yaw),
    before = ground(v, size, 300, 200);
  const shifted = ground(pan(v, 40, -25), size, 340, 175);
  expect(shifted.x).toBeCloseTo(before.x);
  expect(shifted.z).toBeCloseTo(before.z);
  const zoomed = ground(zoomAt(v, size, 1.7, 300, 200), size, 300, 200);
  expect(zoomed.x).toBeCloseTo(before.x);
  expect(zoomed.z).toBeCloseTo(before.z);
  expect(zoomAt(v, size, 1e9, 0, 0).zoom).toBe(8);
});

test.each([0, 1, 2, 3])('the overview fits the district in view %d', (yaw) => {
  const extent = 900,
    v = overview(size, extent, yaw);
  for (const x of [0, extent])
    for (const z of [0, extent])
      for (const y of [0, 60]) {
        const p = project(v, size, x, y, z);
        expect(contains({ left: 0, top: 0, ...size }, p.x, p.y)).toBe(true);
      }
});

test('turns take the short way and queued turns add up', () => {
  expect([0, 1, 2, 3].map((stop) => shortestTurn(0, stop))).toEqual([0, 1, 2, -1]);
  expect(shortestTurn(3, 0)).toBe(1);
  expect(shortestTurn(-6, 3)).toBe(1);
  const from = at(0),
    to = { ...from, yaw: 3 };
  expect(mix(from, to, 0).yaw).toBe(0);
  expect(mix(from, to, 0.5).yaw).toBeGreaterThan(1.5);
  expect(mix(from, to, 1)).toBe(to);
});

test('a close-up centres the building and never zooms out', () => {
  expect(closeUp(at(0, 5), size, 1, 2)).toEqual({ x: 1, z: 2, zoom: 5, yaw: 0 });
  expect(closeUp(at(2, 0.1), size, 1, 2).zoom).toBe(3);
});

const tag = (id: string, left: number, top: number, rank: number): Tag => ({
  id,
  left,
  top,
  width: 60,
  height: 16,
  rank,
});
const placed = (labels: Tag[], badges: Tag[] = []) =>
  placeLabels(labels, badges, size).map((l) => l.id);
test('labels give way by rank, then by ID, and never cover each other', () => {
  const labels = [
    tag('rest', 10, 10, 4),
    tag('working', 40, 12, 3),
    tag('needs', 60, 14, 2),
    tag('far', 300, 10, 4),
    tag('b', 300, 14, 4),
  ];
  expect(placed(labels)).toEqual(['needs', 'b']);
  expect(placed(labels.toReversed())).toEqual(['needs', 'b']);
  expect(placed([...labels, tag('selected', 50, 10, 0)])).toEqual(['selected', 'b']);
});
test('labels do not cover the badge of an equal or more important session', () => {
  const badge = (id: string, rank: number): Tag => ({
    id,
    left: 20,
    top: 10,
    width: 12,
    height: 12,
    rank,
  });
  expect(placed([tag('a', 10, 10, 3)], [badge('b', 3)])).toEqual([]);
  expect(placed([tag('a', 10, 10, 3)], [badge('b', 4)])).toEqual(['a']);
  expect(placed([tag('a', 10, 10, 3)], [badge('a', 3)])).toEqual(['a']);
  expect(placed([tag('a', 10, 10, 0)], [badge('b', 0)])).toEqual(['a']);
  expect(placed([tag('a', -80, 10, 0)])).toEqual([]);
});
test('the hovered label moves clear of the selected label and badge, and both stay on screen', () => {
  const overlap = (a: Rect, b: Rect) =>
    a.left < b.left + b.width &&
    b.left < a.left + a.width &&
    a.top < b.top + b.height &&
    b.top < a.top + a.height;
  for (const [x, y] of [
    [400, 300],
    [-30, 300],
    [970, 300],
    [400, -4],
    [400, 680],
  ])
    for (const [dx, dy] of [
      [0, 0],
      [20, 10],
      [-20, -10],
      [5, 18],
    ]) {
      const selected = tag('z', x, y, 0),
        badge: Tag = { ...tag('z', x + 24, y + 18, 0), width: 12, height: 15 };
      const result = placeLabels([tag('a', x + dx, y + dy, 1), selected], [badge], size);
      expect(result.map((l) => l.id)).toEqual(['z', 'a']);
      expect(overlap(result[0], result[1])).toBe(false);
      expect(overlap(result[1], badge)).toBe(false);
      for (const l of result) {
        expect(contains({ left: 0, top: 0, ...size }, l.left, l.top)).toBe(true);
        expect(l.left + l.width <= size.width && l.top + l.height <= size.height).toBe(
          true,
        );
      }
    }
});
test('a focused label stays when only its badge is on screen', () => {
  const badge = (rank: number): Tag => ({
    ...tag('a', 100, 2, rank),
    width: 12,
    height: 15,
  });
  expect(placeLabels([tag('a', 76, -16, 1)], [badge(1)], size)).toEqual([
    tag('a', 76, 0, 1),
  ]);
  expect(placed([tag('a', 76, -16, 2)], [badge(2)])).toEqual([]);
});
test('routine labels are limited by the size of the view, those that need you are not', () => {
  const grid = (rank: number) =>
    Array.from({ length: 200 }, (_, k) =>
      tag('t' + k, (k % 14) * 70, Math.floor(k / 14) * 20, rank),
    );
  expect(placed(grid(3))).toHaveLength(24);
  expect(placed(grid(2))).toHaveLength(200);
});

test('frame summaries report the average and the 95th percentile', () => {
  expect(summary([])).toBeNull();
  expect(summary([...Array.from({ length: 19 }, () => 10), 110])).toEqual({
    average: 15,
    p95: 10,
    frames: 20,
  });
});

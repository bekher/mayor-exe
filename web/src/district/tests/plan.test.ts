import { expect, test } from 'vitest';
import {
  assignLots,
  AVENUE,
  FRONTAGE,
  gridFor,
  lotAt,
  lotsIn,
  PLAZA,
  QUAY,
  type Assignment,
} from '../scene/plan.ts';
import { describe as describeScene, styleOf, surveyor } from '../scene/scene.ts';
import { crew, session } from './fixtures.ts';

const COUNTS = Array.from({ length: 201 }, (_, k) => k);

test('lots are distinct, stay off the plaza and streets, and face a street on two sides', () => {
  const cells = new Set<string>();
  for (let k = 0; k < 256; k++) {
    const { a, b, x, z } = lotAt(k),
      { streets, extent } = gridFor(k + 1);
    expect(a >= 2 || b >= 2).toBe(true);
    cells.add(a + ',' + b);
    for (const at of [x, z]) {
      // The same distance from the centre line as in blocks.js.
      expect(Math.min(...streets.map((s) => Math.abs(s - at)))).toBe(
        AVENUE / 2 + FRONTAGE / 2,
      );
      expect(at - FRONTAGE / 2).toBeGreaterThanOrEqual(QUAY + AVENUE);
      expect(at + FRONTAGE / 2).toBeLessThanOrEqual(extent - QUAY - AVENUE);
    }
    expect(Math.max(Math.abs(x - PLAZA), Math.abs(z - PLAZA))).toBeGreaterThanOrEqual(
      1.5 * FRONTAGE,
    );
  }
  expect(cells.size).toBe(256);
});

test('the grid holds every lot in whole blocks and only grows outwards', () => {
  let previous = gridFor(0);
  expect(lotsIn(previous)).toBe(0);
  for (const n of COUNTS) {
    const grid = gridFor(n);
    expect(lotsIn(grid)).toBeGreaterThanOrEqual(n);
    expect(grid.streets.slice(0, previous.streets.length)).toEqual(previous.streets);
    expect(grid.extent).toBeGreaterThanOrEqual(previous.extent);
    previous = grid;
  }
});

test('nobody moves while 0 to 200 sessions join and leave', () => {
  let lots: Assignment = new Map();
  const step = (ids: string[]) => {
    const next = assignLots(lots, ids);
    expect([...next.keys()].sort()).toEqual([...ids].sort());
    expect(new Set(next.values()).size).toBe(ids.length);
    for (const [id, lot] of lots) if (next.has(id)) expect(next.get(id)).toBe(lot);
    lots = next;
  };
  const ids = COUNTS.slice(1).map((k) => 's' + k);
  for (const n of COUNTS) step(ids.slice(0, n));
  expect(Math.max(...lots.values())).toBe(199);
  step(ids.filter((_, k) => k % 3));
  const freed = ids.filter((_, k) => k % 3 === 0).length;
  step([...ids.filter((_, k) => k % 3), 'new-a', 'new-b']);
  // The lowest free lots are taken first.
  expect([lots.get('new-a'), lots.get('new-b')]).toEqual([0, 3]);
  expect(freed).toBeGreaterThan(2);
  for (const n of COUNTS.toReversed()) step(ids.slice(0, n));
  expect(lots.size).toBe(0);
});

test('assignment ignores input order and repeats itself', () => {
  const ids = ['c', 'a', 'b'];
  const once = assignLots(new Map(), ids);
  expect(assignLots(new Map(), ids.toReversed())).toEqual(once);
  expect(assignLots(once, ids)).toEqual(once);
});

test('a building keeps its style, provider and address while others come and go', () => {
  const survey = surveyor(),
    all = crew(40);
  const before = new Map(survey(0, all).buildings.map((b) => [b.id, b]));
  const after = survey(0, [...all.filter((_, k) => k % 2), ...crew(90).slice(40)]);
  let kept = 0;
  for (const b of after.buildings) {
    const old = before.get(b.id);
    if (!old) continue;
    kept++;
    expect(b).toEqual(old);
  }
  expect(kept).toBe(20);
  expect(styleOf('019a-00000f')).toBe(15 % 7);
});

test('finished, hidden and foreign sessions have no building, and vacant lots become gardens', () => {
  const { scene } = describeScene(
    0,
    [
      session(1),
      session(2, { state: 'done' }),
      session(3, { hidden: true }),
      session(4, { i: 2 }),
    ],
    new Map(),
  );
  expect(scene.buildings.map((b) => b.label)).toEqual(['Task 1']);
  expect(scene.gardens.length).toBe(lotsIn(scene) - 1);
  expect(scene.gardens.some((g) => g.index === scene.buildings[0].lot)).toBe(false);
  expect(describeScene(0, [], new Map()).scene.gardens).toEqual([]);
});

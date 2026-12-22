// @vitest-environment node
// Three's scene graph without WebGL: what is drawn where, and what a click hits.
import { OrthographicCamera, Vector3, type BufferGeometry } from 'three';
import { afterEach, expect, test } from 'vitest';
import type { SessionView } from '../../../../shared/sessions.ts';
import { tower } from '../models/buildings.ts';
import { groundShape } from '../models/ground.ts';
import { landmark } from '../models/landmarks.ts';
import { Shape } from '../models/shape.ts';
import { arrange, badgeRect } from '../renderer/badges.ts';
import { aim, LANDMARK } from '../renderer/picking.ts';
import { Stage } from '../renderer/stage.ts';
import { gridFor } from '../scene/plan.ts';
import { STYLES, surveyor } from '../scene/scene.ts';
import { overview, project } from '../scene/view.ts';
import { crew, session } from './fixtures.ts';

const size = { width: 1200, height: 800 };
let stage: Stage;
const opened: Stage[] = [];
afterEach(() => opened.splice(0).forEach((s) => s.dispose()));
function open(count: number) {
  opened.push((stage = new Stage()));
  const survey = surveyor(),
    scene = survey(0, crew(count));
  stage.update(scene);
  return { survey, scene };
}
function cameraAt(extent: number, yaw: number) {
  const camera = new OrthographicCamera(),
    view = overview(size, extent, yaw);
  aim(camera, view, size);
  return { camera, view };
}

/** How many buildings a click can reach, sampling points inside each one. */
function reachable(yaw: number, extent: number) {
  const { camera } = cameraAt(extent, yaw),
    found = new Set<string>();
  for (const [id, { building: b, variant: v }] of stage.standing) {
    search: for (const h of [0.95, 0.7, 0.45, 0.2])
      for (const dx of [0, -12, 12])
        for (const dz of [0, -12, 12]) {
          const p = new Vector3(
            b.x + dx + (h > 0.9 ? v.x : 0),
            v.top * h,
            b.z + dz + (h > 0.9 ? v.z : 0),
          ).project(camera);
          if (stage.volumes.pick(camera, p.x, p.y) === id) {
            found.add(id);
            break search;
          }
        }
  }
  return found;
}

test.each([10, 50, 200])(
  '%d agents: every building can be clicked in at least one view',
  (count) => {
    const { scene } = open(count),
      perView = [0, 1, 2, 3].map((yaw) => reachable(yaw, scene.extent));
    expect(new Set(perView.flatMap((v) => [...v])).size).toBe(count);
    // The number per view. Asserted, so a change to the plan or the buildings shows here.
    expect(perView.map((v) => v.size)).toEqual([count, count, count, count]);
  },
);

test.each([10, 50, 200])(
  '%d agents: whatever covers a building is in front of it',
  (count) => {
    const { scene } = open(count);
    let covered = 0;
    for (const yaw of [0, 1, 2, 3]) {
      const { view } = cameraAt(scene.extent, yaw);
      const depth = (id: string) => {
        const { x, z } =
          id === LANDMARK ? { x: 116, z: 116 } : stage.standing.get(id)!.building;
        return project(view, size, x, 0, z).depth;
      };
      for (const id of stage.standing.keys())
        for (const front of stage.volumes.inFrontOf(id, yaw)) {
          covered++;
          expect(depth(front)).toBeGreaterThan(depth(id));
        }
    }
    expect(covered).toBeGreaterThan(0);
  },
);

test('fading swaps covering buildings for translucent copies and restores them', () => {
  const { scene } = open(50);
  const [id, front] = [...stage.standing.keys()]
    .map((id) => [id, stage.volumes.inFrontOf(id, 0)] as const)
    .find(([, f]) => f.size)!;
  const before = stage.scene.children.length;
  stage.fade(front);
  expect(stage.faded).toEqual(new Set([...front].filter((f) => f !== LANDMARK)));
  expect(stage.faded.has(id)).toBe(false);
  // Still solid to the pointer.
  expect(reachable(0, scene.extent).size).toBeGreaterThan(0);
  stage.fade(new Set());
  expect(stage.faded.size).toBe(0);
  expect(stage.scene.children.length).toBe(before);
});

test('a refresh touches only what changed', () => {
  const { survey } = open(80),
    agents = crew(80);
  expect(stage.update(survey(0, agents))).toBe(false);
  const instances = new Map([...stage.standing].map(([id, s]) => [id, s.instance]));
  const left = agents[7],
    vacated = stage.standing.get(left.id)!.building.lot;
  const changed = { ...agents[3], state: 'failed' as const, background: undefined };
  expect(
    stage.update(
      survey(0, [
        ...agents.filter((t) => t !== left && t !== agents[3]),
        changed,
        session(300),
      ]),
    ),
  ).toBe(true);
  expect(stage.standing.has(left.id)).toBe(false);
  expect(stage.standing.get(session(300).id)!.building.lot).toBe(vacated);
  for (const [id, { instance }] of stage.standing)
    if (instances.has(id)) expect(instance).toBe(instances.get(id));
  expect(stage.standing.get(changed.id)!.badge.signs).toHaveLength(1);
});

test('badges sit above their building and keep a readable size from afar', () => {
  const { scene } = open(200),
    { view } = cameraAt(scene.extent, 2);
  for (const { badge, building: b, variant: v } of stage.standing.values()) {
    const r = badgeRect(badge, view, size);
    expect(r.width).toBeGreaterThanOrEqual(13.9);
    expect(r.top + r.height).toBeLessThan(project(view, size, b.x, 0, b.z).y);
    expect(badge.y).toBeGreaterThan(v.top);
  }
  const badges = arrange(stage.badges, view, size);
  stage.billboards.layout(badges, view);
  const signs = badges.reduce((n, b) => n + b.signs.length, 0);
  expect(signs).toBeGreaterThan(200);
  expect(stage.billboards.mesh.geometry.drawRange.count).toBe(signs * 6);
});

/** The canvas beside the session list in a window of 1280 by 720. */
const small = { width: 770, height: 600 };
const working = (count: number) =>
  Array.from({ length: count }, (_, k) =>
    session(k, { state: 'running', background: undefined }),
  );
function crowded(sessions: SessionView[]) {
  opened.push((stage = new Stage()));
  const scene = surveyor()(0, sessions);
  stage.update(scene);
  return overview(small, scene.extent, 0);
}

test.each([
  [10, true],
  [50, true],
  [200, false],
])(
  '%d working offices in the overview: full badges %s, and most of the city stays visible',
  (count, full) => {
    const view = crowded(working(count)),
      badges = arrange(stage.badges, view, small);
    expect(badges.map((b) => b.full)).toEqual(Array(count).fill(full));
    expect(badges.every((b) => b.signs.length === 1)).toBe(true);
    const covered = badges
      .map((b) => badgeRect(b, view, small))
      .reduce((sum, r) => sum + r.width * r.height, 0);
    expect(covered / (small.width * small.height)).toBeLessThan(0.03);
  },
);

test('routine badges are dots or absent from afar and return on zoom, important ones always stay full and on top', () => {
  const sessions = working(200);
  sessions[1] = { ...sessions[1], state: 'failed' };
  sessions[2] = { ...sessions[2], state: 'decide' };
  sessions[3] = { ...sessions[3], background: [{ id: 'c', name: 'child', at: 1000 }] };
  const view = crowded(sessions),
    [selected, hover] = [sessions[4].id, sessions[5].id];
  const important = [3, 2, 1, 5, 4].map((k) => sessions[k].id);
  for (const [zoom, signs] of [
    [view.zoom, 1],
    [view.zoom / 2.5, 0],
  ]) {
    const badges = arrange(stage.badges, { ...view, zoom }, small, selected, hover);
    expect(
      badges
        .filter((b) => b.full)
        .map((b) => b.id)
        .toSorted(),
    ).toEqual(important.toSorted());
    // The topmost come last: background task, then attention, hovered and selected.
    expect(badges.at(-5)!.id).toBe(sessions[3].id);
    expect(badges.slice(-2).map((b) => b.id)).toEqual([hover, selected]);
    expect(badges.filter((b) => !b.full).every((b) => b.signs.length === signs)).toBe(
      true,
    );
    for (const b of badges.filter((b) => b.full))
      expect(badgeRect(b, { ...view, zoom }, small).width).toBeGreaterThanOrEqual(13.9);
  }
  expect(
    arrange(stage.badges, { ...view, zoom: view.zoom * 1.3 ** 2 }, small).every(
      (b) => b.full,
    ),
  ).toBe(true);
});

/** Faces are culled from behind, so each must wind anticlockwise as seen from outside. */
function outward(g: BufferGeometry, center: Vector3) {
  const p = g.getAttribute('position'),
    index = g.getIndex()!;
  const at = (k: number) => new Vector3().fromBufferAttribute(p, index.getX(k));
  for (let k = 0; k < index.count; k += 3) {
    const [a, b, c] = [at(k), at(k + 1), at(k + 2)],
      normal = b.clone().sub(a).cross(c.clone().sub(a));
    if (normal.length() > 1e-6)
      expect(
        normal.dot(a.clone().add(b).add(c).divideScalar(3).sub(center)),
      ).toBeGreaterThan(0);
  }
}
test('every primitive faces outwards', () => {
  const tone = ['#fff', '#888', '#ccc'] as const;
  outward(new Shape().box(0, 0, 0, 4, 4, 4, tone).geometry(), new Vector3(0, 2, 0));
  outward(
    new Shape().round(0, 0, 0, 4, 3, 4, ['#fff', '#888'], '#ccc').geometry(),
    new Vector3(0, 2, 0),
  );
  outward(new Shape().round(0, 0, 0, 4, 0, 4, ['#fff']).geometry(), new Vector3(0, 1, 0));
  outward(new Shape().dome(0, 0, 0, 4, 4, ['#fff']).geometry(), new Vector3(0, 0.5, 0));
  outward(
    new Shape().taper(0, 0, 0, 6, 6, 3, 3, 4, tone).geometry(),
    new Vector3(0, 1, 0),
  );
  outward(
    new Shape().gable(0, 0, 0, 6, 6, 4, ['#fff', '#888'], '#ccc').geometry(),
    new Vector3(0, 1, 0),
  );
  outward(new Shape().slab(0, 0, 2, 2, 0, '#fff').geometry(), new Vector3(1, -1, 1));
});

test('every style fits its lot, and the whole city stays small', () => {
  const triangles = (g: BufferGeometry) => g.getIndex()!.count / 3;
  for (let style = 0; style < STYLES.length; style++)
    for (const low of [false, true]) {
      const { shape, top } = tower(style, low, 'Claude'),
        g = shape.geometry();
      g.computeBoundingBox();
      const { min, max } = g.boundingBox!;
      expect(Math.max(-min.x, -min.z, max.x, max.z)).toBeLessThan(26);
      expect(max.y).toBeCloseTo(top, 0);
      expect(min.y).toBe(0);
      expect(triangles(g)).toBeLessThan(1200);
    }
  for (let district = 0; district < 8; district++) {
    const g = landmark(district).geometry();
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    expect(Math.max(-min.x, -min.z, max.x, max.z)).toBeLessThan(56);
  }
  const { shape, trees } = groundShape(gridFor(200));
  expect(triangles(shape.geometry())).toBeLessThan(100000);
  expect(groundShape(gridFor(200)).trees).toEqual(trees);
});

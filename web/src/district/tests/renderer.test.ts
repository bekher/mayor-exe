// The renderer with a stand-in for WebGL: when it draws, what it reports, how it recovers.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { arrange, badgeRect } from '../renderer/badges.ts';
import { DistrictRenderer } from '../renderer/renderer.ts';
import { Stage } from '../renderer/stage.ts';
import { describe as describeScene } from '../scene/scene.ts';
import { overview } from '../scene/view.ts';
import { crew, session } from './fixtures.ts';

const gl = vi.hoisted(() => ({ renders: 0, disposed: 0 }));
vi.mock('three', async (original) => ({
  ...(await original<typeof import('three')>()),
  WebGLRenderer: class {
    info = { render: { calls: 0, triangles: 0 }, memory: { geometries: 0, textures: 0 } };
    private ratio = 0;
    setClearColor() {}
    setSize() {}
    getPixelRatio() {
      return this.ratio;
    }
    setPixelRatio(n: number) {
      this.ratio = n;
    }
    render() {
      gl.renders++;
    }
    dispose() {
      gl.disposed++;
    }
  },
}));
vi.mock('../models/textures.ts', async (original) => ({
  ...(await original<typeof import('../models/textures.ts')>()),
  paintTextures: () => ({}),
}));

let frames: FrameRequestCallback[] = [],
  clock = 0,
  reduced = false;
const queued = () => frames.filter(Boolean).length;
/** Runs one frame. Returns false when nothing asked for one. */
function tick(ms = 16) {
  clock += ms;
  const due = frames.filter(Boolean);
  frames = [];
  due.forEach((f) => f(clock));
  return due.length > 0;
}
function settle() {
  for (let k = 0; k < 200; k++) if (!tick()) return;
  throw Error('The renderer never became idle');
}
const scene = (sessions = crew(30), district = 0) =>
  describeScene(
    district,
    sessions.map((t) => ({ ...t, i: district })),
    new Map(),
  ).scene;

let renderer: DistrictRenderer | undefined, canvas: HTMLCanvasElement;
const events = { onSelect: vi.fn(), onView: vi.fn(), onError: vi.fn() };
beforeEach(() => {
  frames = [];
  reduced = false;
  gl.renders = gl.disposed = 0;
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
  vi.stubGlobal('cancelAnimationFrame', (k: number) => {
    delete frames[k - 1];
  });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return reduced;
    },
    addEventListener() {},
  }));
  canvas = document.createElement('canvas');
  Object.defineProperties(canvas, {
    clientWidth: { value: 1000, configurable: true },
    clientHeight: { value: 700 },
  });
  document.body.append(canvas);
});
afterEach(() => {
  renderer?.dispose();
  renderer = undefined;
  canvas.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
  Object.values(events).forEach((f) => f.mockReset());
});
function start() {
  renderer = new DistrictRenderer(canvas, events);
  renderer.update(scene());
  settle();
  return renderer;
}
const pointer = (type: string, x: number, y: number, id = 1) =>
  canvas.dispatchEvent(
    new PointerEvent(type, {
      clientX: x,
      clientY: y,
      pointerId: id,
      pointerType: 'touch',
      bubbles: true,
    }),
  );
const views = () => events.onView.mock.calls;

test('draws on demand and stays idle when a refresh changes nothing', () => {
  const r = start(),
    before = gl.renders;
  expect(before).toBeGreaterThan(0);
  r.update(scene());
  expect(queued()).toBe(0);
  r.update(scene([...crew(30), session(31)]));
  expect(queued()).toBe(1);
  settle();
  expect(gl.renders).toBeGreaterThan(before);
});

test('queued quarter turns add up and report once settled', () => {
  const r = start();
  r.rotate(1);
  r.rotate(1);
  r.rotate(1);
  settle();
  expect(views()).toEqual([
    [1, false],
    [2, false],
    [3, false],
    [3, true],
  ]);
  r.face(0);
  settle();
  expect(views().slice(-2)).toEqual([
    [0, false],
    [0, true],
  ]);
  // Turning back before the first frame still settles.
  r.rotate(1);
  r.rotate(-1);
  settle();
  expect(views().at(-1)).toEqual([0, true]);
});

test('a turn takes several frames, or one with reduced motion', () => {
  const r = start();
  r.rotate(1);
  let count = 0;
  while (tick()) count++;
  expect(count).toBeGreaterThan(10);
  reduced = true;
  r.rotate(1);
  expect(tick()).toBe(true);
  expect(queued()).toBe(0);
  expect(views().at(-1)).toEqual([2, true]);
});

test('dragging during a turn does not hold it up', () => {
  const r = start();
  r.rotate(1);
  for (let k = 0; k < 40 && queued(); k++) {
    r.pan(1, 0);
    tick();
  }
  expect(views().at(-1)).toEqual([1, true]);
});

test('a tap selects a building, a drag does not', () => {
  const r = start(),
    { buildings } = scene();
  r.select(buildings[4].id);
  settle();
  // The close-up puts the building at the centre.
  pointer('pointerdown', 500, 350);
  pointer('pointermove', 503, 351);
  pointer('pointerup', 503, 351);
  expect(events.onSelect).toHaveBeenCalledExactlyOnceWith(buildings[4].id);
  pointer('pointerdown', 500, 350);
  pointer('pointermove', 560, 350);
  pointer('pointerup', 560, 350);
  expect(events.onSelect).toHaveBeenCalledTimes(1);
});

test('a crowded overview: every dot is hit exactly where it is drawn, and focus is labelled without overlap', () => {
  const size = { width: 1000, height: 700 },
    labels = document.createElement('div');
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(120);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(18);
  const crowd = scene(
    Array.from({ length: 200 }, (_, k) =>
      session(k, { state: 'running', background: undefined }),
    ),
  );
  const stage = new Stage(),
    view = overview(size, crowd.extent, 0);
  stage.update(crowd);
  const dots = arrange(stage.badges, view, size);
  // Without labels, which are hit before badges.
  const r = (renderer = new DistrictRenderer(canvas, events));
  r.update(crowd);
  settle();
  for (const dot of dots) {
    const { left, top, width, height } = badgeRect(dot, view, size);
    pointer('pointerdown', left + width / 2, top + height / 2);
    pointer('pointerup', left + width / 2, top + height / 2);
    expect(events.onSelect).toHaveBeenLastCalledWith(dot.id);
    // A full badge would reach here.
    pointer('pointerdown', left + width / 2, top - 3);
    pointer('pointerup', left + width / 2, top - 3);
    expect(events.onSelect).not.toHaveBeenLastCalledWith(dot.id);
  }
  r.dispose();

  const s = (renderer = new DistrictRenderer(canvas, events, labels));
  s.update(crowd);
  s.select(dots[100].id);
  s.reset();
  settle();
  const near = arrange(stage.badges, view, size, dots[100].id).find(
    (b) =>
      b.id !== dots[100].id && Math.abs(b.x - dots[100].x) < 80 && b.z === dots[100].z,
  );
  const shown = () =>
    [...labels.children].filter(
      (el) => (el as HTMLElement).style.visibility === 'visible',
    ) as HTMLElement[];
  const focus = () => shown().filter((el) => Number(el.dataset.rank) < 2);
  expect(focus()).toHaveLength(1);
  // Hover it from the building, below any label.
  s['point'](near!.id);
  settle();
  expect(
    focus()
      .map((el) => el.dataset.rank)
      .sort(),
  ).toEqual(['0', '1']);
  const boxes = shown().map((el) =>
    /translate\((-?\d+)px,\s*(-?\d+)px\)/.exec(el.style.transform)!.slice(1).map(Number),
  );
  for (const [i, a] of boxes.entries())
    for (const b of boxes.slice(i + 1))
      expect(Math.abs(a[0] - b[0]) >= 119 || Math.abs(a[1] - b[1]) >= 17).toBe(true);
  // Routine labels are few enough to leave the city visible.
  expect(boxes.length).toBeGreaterThan(5);
  expect(boxes.length).toBeLessThanOrEqual(26);
  stage.dispose();
});

test('two fingers pinch, twist one stop per gesture and never tap', () => {
  start();
  pointer('pointerdown', 400, 350, 1);
  pointer('pointerdown', 600, 350, 2);
  pointer('pointermove', 590, 430, 2);
  pointer('pointermove', 540, 520, 2);
  pointer('pointermove', 450, 560, 2);
  pointer('pointerup', 450, 560, 2);
  pointer('pointerup', 400, 350, 1);
  settle();
  expect(views()).toEqual([
    [1, false],
    [1, true],
  ]);
  expect(events.onSelect).not.toHaveBeenCalled();
});

test('a selection that leaves does not move the camera', () => {
  const r = start(),
    all = crew(30),
    { buildings } = scene(),
    picked = buildings[9].id;
  r.select(picked);
  settle();
  pointer('pointerdown', 500, 350);
  pointer('pointerup', 500, 350);
  expect(events.onSelect).toHaveBeenLastCalledWith(picked);
  // Keep everyone else on their lot, as the page does.
  const lots = new Map(buildings.map((b) => [b.id, b.lot]));
  r.update(
    describeScene(
      0,
      all.filter((t) => t.id !== picked),
      lots,
    ).scene,
  );
  r.select(null);
  settle();
  pointer('pointerdown', 500, 350);
  pointer('pointerup', 500, 350);
  expect(events.onSelect).toHaveBeenLastCalledWith(null);
});

test('a hidden view draws nothing and catches up when it returns', () => {
  const r = start();
  r.rotate(1);
  tick();
  r.setActive(false);
  const before = gl.renders;
  expect(queued()).toBe(0);

  // Without a size, as a browser may report for a skipped canvas.
  Object.defineProperty(canvas, 'clientWidth', { value: 0, configurable: true });
  r.resize();
  r.update(scene([...crew(30), session(31)]));
  r.select(scene().buildings[4].id);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(queued()).toBe(0);
  expect(gl.renders).toBe(before);

  Object.defineProperty(canvas, 'clientWidth', { value: 1000, configurable: true });
  r.setActive(true);
  settle();
  expect(gl.renders).toBeGreaterThan(before);
  expect(views().at(-1)).toEqual([1, true]);
  // The selection made in the meantime is at the centre.
  pointer('pointerdown', 500, 350);
  pointer('pointerup', 500, 350);
  expect(events.onSelect).toHaveBeenLastCalledWith(scene().buildings[4].id);
});

test('recovers from a lost context, and gives up after a while', () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const r = start(),
    before = gl.renders;
  canvas.dispatchEvent(new Event('webglcontextlost'));
  r.rotate(1);
  expect(queued()).toBe(0);
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  settle();
  expect(gl.renders).toBeGreaterThan(before);
  vi.advanceTimersByTime(60000);
  expect(events.onError).not.toHaveBeenCalled();
  canvas.dispatchEvent(new Event('webglcontextlost'));
  vi.advanceTimersByTime(60000);
  expect(events.onError).toHaveBeenCalledTimes(1);
});

test('measures four turns even with reduced motion, and disposes cleanly', async () => {
  const r = start();
  reduced = true;
  const done = r.measure();
  for (let k = 0; k < 400; k++) {
    tick();
    await Promise.resolve();
  }
  const stats = await done;
  expect(stats.buildings).toBe(30);
  expect(stats.frame!.frames).toBeGreaterThan(40);
  expect(stats.frame!.average).toBeCloseTo(16);
  expect(views().filter(([, settled]) => settled)).toHaveLength(4);
  r.dispose();
  renderer = undefined;
  expect(gl.disposed).toBe(1);
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  expect(queued()).toBe(0);
});

test.each([
  [640, 700],
  [1000, 290],
])(
  'the selected office stays pickable at the center of the free %i x %i area',
  (width, height) => {
    const labels = document.createElement('div');
    Object.defineProperties(labels, {
      clientWidth: { value: width },
      clientHeight: { value: height },
    });
    const r = (renderer = new DistrictRenderer(canvas, events, labels));
    const district = scene(),
      id = district.buildings[4].id;
    r.update(district);
    r.select(id);
    for (let turn = 0; turn < 4; turn++) {
      r.rotate(1);
      settle();
      pointer('pointerdown', width / 2, height / 2);
      pointer('pointerup', width / 2, height / 2);
      expect(events.onSelect).toHaveBeenLastCalledWith(id);
    }
  },
);

test('an automatic office close-up refits when the inspector moves below the map', () => {
  const labels = document.createElement('div');
  const r = (renderer = new DistrictRenderer(canvas, events, labels));
  const district = scene();
  r.update(district);
  r.select(district.buildings[2].id);
  settle();
  expect(r['view'].zoom).toBe(3);
  Object.defineProperties(labels, {
    clientWidth: { value: 320 },
    clientHeight: { value: 130 },
  });
  r.resize();
  settle();
  expect(r['view'].zoom).toBeCloseTo(130 / 200);
  r.zoom(4);
  r.focus(true);
  settle();
  expect(r['view'].zoom).toBeCloseTo(130 / 200);
});

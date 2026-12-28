import { districtScene } from '../../district/tests/fixtures.ts';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { SessionView } from '../../../../shared/sessions.ts';
import { terrain } from '../art/terrain.ts';
import { tower } from '../art/tower.ts';
import { createHarbor } from '../harbor.ts';
import { districtPlan } from '../layout.ts';
import { createTraffic } from '../traffic.ts';

/** Everything drawn on each canvas, so a data URL stands for the exact pixels. */
const drawings = new WeakMap<HTMLCanvasElement, unknown[]>();
let frames: FrameRequestCallback[];
const media = { matches: false, onchange: null as (() => void) | null };

beforeEach(() => {
  frames = [];
  media.matches = false;
  vi.stubGlobal('matchMedia', () => media);
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
  vi.stubGlobal('cancelAnimationFrame', () => (frames = []));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    const calls: unknown[] = [];
    drawings.set(this, calls);
    const context = {
      fillStyle: '',
      save: () => calls.push('save'),
      restore: () => calls.push('restore'),
      translate: (...at: number[]) => calls.push(at),
      fillRect(...rect: number[]) {
        calls.push([this.fillStyle, ...rect]);
      },
    };
    return context as unknown as RenderingContext;
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    const text = JSON.stringify(drawings.get(this));
    let hash = text.length;
    for (let i = 0; i < text.length; i++)
      hash = (Math.imul(hash, 31) + text.charCodeAt(i)) >>> 0;
    return 'data:' + hash;
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const scenes = [5, 0, 0, 0, 1, 0, 0, 0].map(districtScene);
const jam = {
  id: 'Codex-1',
  i: 0,
  state: 'decide',
  project: 'Studio',
  label: 'app · 12345',
} as SessionView;

function open(onPlayback = vi.fn()) {
  const harbor = createHarbor(scenes, false);
  const scene = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  scene.innerHTML = terrain(harbor);
  return { harbor, scene, onPlayback, traffic: createTraffic(onPlayback) };
}

test('the same city and session always look the same, without inline styles', () => {
  const map = terrain(createHarbor(scenes, false));
  expect(terrain(createHarbor(scenes, false))).toBe(map);
  expect(terrain(createHarbor(scenes, true))).not.toBe(map);
  expect(map.match(/data-site=/g)).toHaveLength(8);

  const [lot] = districtPlan(districtScene(1)).lots;
  const office = (provider: 'Codex' | 'Claude', thread: string) =>
    tower({ provider, thread, state: 'running' }, lot);
  expect(office('Codex', 'x-00000a')).toBe(office('Codex', 'x-00000a'));
  expect(office('Codex', 'x-00000b')).not.toBe(office('Codex', 'x-00000a'));
  expect(office('Claude', 'x-00000a')).not.toBe(office('Codex', 'x-00000a'));
  expect(map + office('Codex', 'x-00000a')).not.toMatch(/\sstyle=|<style/);
});

test('one bridge queues for a session that needs you, and clears afterwards', () => {
  const { harbor, scene, traffic } = open();
  traffic.update(harbor, scene, [jam]);
  const queues = scene.querySelectorAll<SVGElement>('[data-jam]');
  expect([...queues].map((lane) => lane.dataset.jam)).toEqual(['Codex-1']);
  expect(queues[0].querySelector('title')?.textContent).toBe(
    'Studio · app · 12345 · Possible input',
  );
  traffic.update(harbor, scene, [{ ...jam, state: 'running' }]);
  expect(scene.querySelector('[data-jam]')).toBeNull();
  traffic.dispose();
});

test('traffic stands still while paused, covered or with reduced motion', () => {
  const { harbor, scene, traffic, onPlayback } = open();
  traffic.update(harbor, scene, []);
  expect(onPlayback.mock.calls).toEqual([[false]]);
  expect(frames).toHaveLength(1);
  traffic.setActive(false);
  expect(frames).toHaveLength(0);
  traffic.setActive(true);
  expect(frames).toHaveLength(1);
  traffic.toggle();
  expect(onPlayback).toHaveBeenLastCalledWith(true);
  expect(frames).toHaveLength(0);
  traffic.toggle();
  media.matches = true;
  media.onchange?.();
  expect(onPlayback).toHaveBeenLastCalledWith(true);
  expect(frames).toHaveLength(0);
  traffic.dispose();
  expect(media.onchange).toBeNull();
});

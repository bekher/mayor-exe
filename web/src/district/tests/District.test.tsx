import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  follow,
  installCity,
  load,
  polls,
  press,
  removeCity,
  service,
  session,
  snapshot,
} from '../../launch/testCity.tsx';
import type { RendererEvents } from '../renderer/renderer.ts';

const fake = vi.hoisted(() => {
  const calls = Object.fromEntries(
    [
      'update',
      'select',
      'focus',
      'rotate',
      'face',
      'zoom',
      'pan',
      'reset',
      'resize',
      'setActive',
      'dispose',
    ].map((name) => [name, vi.fn()]),
  );
  return { calls, events: null as unknown as RendererEvents, broken: false, starts: 0 };
});
vi.mock('../renderer/renderer.ts', () => ({
  DistrictRenderer: class {
    constructor(_canvas: unknown, events: RendererEvents) {
      fake.starts++;
      if (fake.broken) throw Error('No WebGL');
      fake.events = events;
      Object.assign(this, fake.calls);
    }
    stats = () => ({
      buildings: 3,
      frame: null,
      work: null,
      calls: 0,
      triangles: 0,
      geometries: 0,
      textures: 0,
      labels: { visible: 0, hidden: 0 },
    });
  },
}));

beforeEach(() => {
  installCity();
  fake.broken = false;
  fake.starts = 0;
});
afterEach(() => {
  removeCity();
  Object.values(fake.calls).forEach((f) => f.mockReset());
});

const key = (name: string, target: Element | Window = document.body) =>
  fireEvent.keyDown(target, { key: name });
const canvas = () => screen.queryByRole('application');
const picker = () =>
  screen.getByRole<HTMLSelectElement>('combobox', { name: 'District' });
const heading = () => document.querySelector('#panel h2')?.textContent;
const ready = () => waitFor(() => expect(fake.calls.update).toHaveBeenCalled());
const choose = (value: string) => fireEvent.change(picker(), { target: { value } });

test('the 2D harbor, district picker, camera and roster share one map and one feed', async () => {
  await load();
  expect(screen.queryByRole('link', { name: /3D/ })).toBeNull();
  expect(picker().value).toBe('');
  expect(canvas()).toBeNull();
  choose('2');
  expect(heading()).toBe('Project 2');
  expect(screen.getByRole('button', { name: /no building/ })).toBeTruthy();
  expect(fake.starts).toBe(0);
  await press('Turn left');
  await ready();
  expect(canvas()?.getAttribute('aria-label')).toBe('3D view of Project 2, 0 buildings');
  expect(fake.calls.rotate).toHaveBeenCalledExactlyOnceWith(-1);
  expect(location.pathname).toBe('/');
  expect(document.querySelector('section[data-minimized]')).toBeNull();
  choose('1');
  expect(heading()).toBe('Project 1');
  expect(
    fake.calls.update.mock.lastCall![0].buildings.map((b: { id: string }) => b.id),
  ).toEqual(['Codex-2']);
  expect(polls()).toBe(1);
  expect(fake.starts).toBe(1);
  choose('');
  expect(canvas()).toBeNull();
  expect(heading()).toBeUndefined();
  expect(fake.calls.setActive).toHaveBeenLastCalledWith(false);
  expect(location.search).toBe('');
});

test('turning from the overview focuses the busiest monitored district and announces the settled compass', async () => {
  await load();
  key('Q');
  await ready();
  expect(picker().value).toBe('0');
  expect(fake.calls.rotate).toHaveBeenCalledExactlyOnceWith(-1);
  const direction = screen.getByRole<HTMLSelectElement>('combobox', {
    name: 'Direction at the top',
  });
  fireEvent.change(direction, { target: { value: '3' } });
  expect(fake.calls.face).toHaveBeenCalledWith(3);
  fake.events.onView(3, false);
  expect(direction.value).toBe('3');
  expect(screen.queryByText('East at the top')).toBeNull();
  fake.events.onView(3, true);
  expect(screen.getByText('East at the top')).toBeTruthy();
  key(']');
  expect(fake.calls.rotate).toHaveBeenLastCalledWith(1);
  key('0');
  expect(canvas()).toBeNull();
  expect(direction.value).toBe('0');
  expect(picker().value).toBe('');
});

test('rotating a selected office preserves the actual reply form, read position and session link', async () => {
  await load('/#Codex-2');
  const draft = screen.getByRole<HTMLTextAreaElement>('textbox');
  const log = screen.getByRole('region', { name: 'Recent messages' });
  log.scrollTop = 56;
  fireEvent.input(draft, { target: { value: 'Unsent' } });
  await press('Turn right');
  await ready();
  expect(fake.calls.select).toHaveBeenLastCalledWith('Codex-2');
  expect(fake.calls.rotate).toHaveBeenCalledExactlyOnceWith(1);
  expect(location.hash).toBe('#Codex-2');
  expect(location.pathname).toBe('/');
  expect(key('ArrowLeft', canvas()!)).toBe(false);
  expect(fake.calls.pan).toHaveBeenCalledWith(70, 0);
  await press('Zoom in');
  expect(fake.calls.zoom).toHaveBeenCalledExactlyOnceWith(1.3);
  key('f');
  expect(fake.calls.focus).toHaveBeenCalledOnce();
  for (const name of ['q', 'E', '0', '-', 'f', 'ArrowLeft', 'n', 'Escape'])
    key(name, draft);
  expect(fake.calls.rotate).toHaveBeenCalledOnce();
  expect(fake.calls.zoom).toHaveBeenCalledOnce();
  expect(fake.calls.focus).toHaveBeenCalledOnce();
  await press('2D');
  expect(canvas()).toBeNull();
  expect(screen.getByRole('textbox')).toBe(draft);
  expect(draft.value).toBe('Unsent');
  expect(log.scrollTop).toBe(56);
  expect(
    screen.getByRole('button', { name: /^Codex · Agent 2/ }).classList.contains('picked'),
  ).toBe(true);
  expect(location.search + location.hash).toBe('#Codex-2');
  expect(service.commands).toEqual([]);
});

test('canvas picking, Next and Escape move through sessions, district and harbor', async () => {
  await load('/?view=3d&district=Project+0');
  await ready();
  act(() => fake.events.onSelect('Codex-3'));
  expect(heading()).toBe('Agent 3');
  expect(location.hash).toBe('#Codex-3');
  act(() => fake.events.onSelect(null));
  expect(heading()).toBe('Project 0');
  await press(/Agent 1/);
  expect(fake.calls.select).toHaveBeenLastCalledWith('Codex-1');
  key('n');
  expect(heading()).toBe('Agent 2');
  expect(picker().value).toBe('1');
  expect(fake.calls.select).toHaveBeenLastCalledWith('Codex-2');
  await press('Dismiss locally');
  expect(heading()).toBe('Project 1');
  expect(fake.calls.select).toHaveBeenLastCalledWith(null);
  expect(location.hash).toBe('');
  choose('0');
  act(() => fake.events.onSelect('Codex-3'));
  key('Escape');
  expect(canvas()).toBeTruthy();
  expect(heading()).toBe('Project 0');
  key('Escape');
  expect(canvas()).toBeNull();
  expect(location.search).toBe('');
});

test('an old bookmark opens inline, and the desk suspends the camera and its shortcuts', async () => {
  await load('/district.html?stats&district=Project+1#Codex-3');
  await ready();
  expect(location.pathname).toBe('/');
  expect(new URLSearchParams(location.search).get('district')).toBe('Project 0');
  expect(heading()).toBe('Agent 3');
  expect(screen.getByRole('button', { name: 'Measure' })).toBeTruthy();
  await follow('Work desk');
  await screen.findByRole('searchbox');
  expect(fake.calls.setActive).toHaveBeenLastCalledWith(false);
  key('q');
  expect(fake.calls.rotate).not.toHaveBeenCalled();
  await press('Minimize Work desk');
  expect(fake.calls.setActive).toHaveBeenLastCalledWith(true);
  expect(fake.starts).toBe(1);
  expect(heading()).toBe('Agent 3');
  expect(location.hash).toBe('#Codex-3');
  expect(location.search).toContain('stats');
  expect(document.querySelectorAll('[data-restore]')).toHaveLength(1);
});

test('a failed WebGL start leaves 2D selection, simulated replies and demo restrictions intact', async () => {
  fake.broken = true;
  service.answer = snapshot({ demo: true });
  await load('/district.html?district=Project+1');
  expect((await screen.findByRole('alert')).textContent).toContain('2D');
  expect(canvas()).toBeNull();
  expect(heading()).toBe('Project 1');
  await press(/Possible input.*Agent 2/);
  expect(
    within(screen.getByRole('complementary')).getByRole('button', { name: 'Simulate' }),
  ).toBeTruthy();
  expect(screen.getByText('DEMO · fictional data')).toBeTruthy();
  expect(document.querySelector('[href^="codex:"],[href*="github.com"]')).toBeNull();
  expect(document.body.textContent).not.toMatch(
    /resume command|Queued|Remote Control|Open in Codex/,
  );
  expect(location.search).not.toContain('view=3d');
});

test('permanent context loss disposes the renderer and leaves the same inspector open', async () => {
  await load('/?view=3d#Codex-2');
  await ready();
  const draft = screen.getByRole('textbox');
  act(() => fake.events.onError('The graphics context was lost.'));
  expect(screen.getByRole('alert').textContent).toContain('graphics context was lost');
  expect(fake.calls.dispose).toHaveBeenCalledOnce();
  expect(screen.getByRole('textbox')).toBe(draft);
  expect(canvas()).toBeNull();
  expect(screen.getByRole('button', { name: '2D' }).getAttribute('aria-pressed')).toBe(
    'true',
  );
});

test('an unreadable source is not an all-clear', async () => {
  service.answer = snapshot({ sessions: [session(1)], warnings: ['Codex unavailable'] });
  await load();
  expect(
    screen.getByRole<HTMLButtonElement>('button', { name: 'Next · unknown' }).disabled,
  ).toBe(true);
});

test('an expired bookmark keeps its district and reports the missing session', async () => {
  await load('/district.html?district=Project+1#Codex-expired');
  await ready();
  expect(picker().value).toBe('1');
  expect(screen.getByText('The linked session is no longer available.').hidden).toBe(
    false,
  );
  expect(location.pathname + location.hash).toBe('/');
  await press(/Possible input.*Agent 2/);
  expect(screen.getByText('The linked session is no longer available.').hidden).toBe(
    true,
  );
});

test('pinching and twisting on a 2D island turns the district without a spurious tap', async () => {
  await load();
  choose('1');
  const site = document.querySelector('[data-site="1"]')!;
  const a = { pointerId: 1, clientX: 200, clientY: 300, pointerType: 'touch' };
  const b = { ...a, pointerId: 2, clientX: 400 };
  fireEvent.pointerDown(site, a);
  fireEvent.pointerDown(site, b);
  fireEvent.pointerMove(site, { ...b, clientY: 440 });
  fireEvent.pointerUp(site, b);
  fireEvent.pointerUp(site, a);
  await ready();
  expect(picker().value).toBe('1');
  expect(fake.calls.rotate).toHaveBeenCalledExactlyOnceWith(1);
  expect(heading()).toBe('Project 1');
});

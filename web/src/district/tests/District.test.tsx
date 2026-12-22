import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Snapshot } from '../../../../shared/contracts.ts';
import { renderInWindow } from '../../ui/testWindow.tsx';
import { District } from '../District.tsx';
import type { RendererEvents } from '../renderer/renderer.ts';
import { session } from './fixtures.ts';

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
      'setActive',
      'dispose',
    ].map((name) => [name, vi.fn()]),
  );
  // Set by the constructor before any test uses it.
  return { calls, events: null as unknown as RendererEvents, broken: false };
});
vi.mock('../renderer/renderer.ts', () => ({
  DistrictRenderer: class {
    constructor(_canvas: unknown, events: RendererEvents) {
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

const sessions = [
  session(0, { text: 'Idle one', state: 'waiting', background: undefined }),
  session(1, { text: 'Broken build', state: 'failed', i: 1 }),
  session(2, { text: 'Which colour?', state: 'decide', i: 1, background: undefined }),
  session(3, { text: 'Shipped', state: 'done', i: 1 }),
  session(5, { text: 'Compiling', state: 'running', i: 1 }),
];
let list = sessions;
const snapshot = (): Snapshot => ({
  version: 1,
  scannedAt: 1000,
  sessions: list,
  warnings: [],
  providers: [],
  demo: true,
  districts: [
    { name: 'Harbor', monitored: true },
    { name: 'Garden', monitored: true },
    { name: 'Elsewhere', monitored: false },
  ],
});

beforeEach(() => {
  list = sessions;
  fake.broken = false;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) =>
      Response.json(
        path.startsWith('/api/history')
          ? {
              entries: [
                { role: 'assistant', at: 1000, html: '<p>Hello from the log</p>' },
              ],
              earlier: false,
            }
          : snapshot(),
      ),
    ),
  );
});
afterEach(() => {
  cleanup();
  history.replaceState(null, '', '/district.html');
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Object.values(fake.calls).forEach((f) => f.mockReset());
});
async function open(address = '/district.html') {
  history.replaceState(null, '', address);
  desktop = renderInWindow(<District />);
  return screen.findByRole('region', { name: /^Sessions in/ });
}
let desktop: ReturnType<typeof renderInWindow>;
const key = (name: string, target: Element | Window = document.body) =>
  fireEvent.keyDown(target, { key: name });
const picked = () => screen.queryByRole('article', { name: 'Selected session' });
/** Wait for the lazily loaded renderer. */
const ready = () => waitFor(() => expect(fake.calls.update).toHaveBeenCalled());

test('opens the busiest monitored district and lists finished sessions without a building', async () => {
  const roster = await open();
  await ready();
  expect(
    screen.getByRole<HTMLSelectElement>('combobox', { name: 'District' }).value,
  ).toBe('1');
  expect(screen.queryByRole('option', { name: /Elsewhere/ })).toBeNull();
  expect(within(roster).getByRole('button', { name: /Shipped/ }).textContent).toContain(
    'no building',
  );
  expect(within(roster).queryByText('Idle one')).toBeNull();
  expect(fake.calls.update.mock.lastCall![0].buildings).toHaveLength(3);
  expect(location.search).toBe('?district=Garden');
});

test('a deep link selects its session and district, and the hash follows the selection', async () => {
  await open('/district.html#' + encodeURIComponent(sessions[0].id));
  await ready();
  expect(within(picked()!).getByRole('heading', { name: 'Idle one' })).toBeTruthy();
  expect(location.search).toBe('?district=Harbor');
  expect(fake.calls.select).toHaveBeenLastCalledWith(sessions[0].id);
  key('n');
  expect(within(picked()!).getByRole('heading', { name: 'Broken build' })).toBeTruthy();
  expect(location.hash).toBe('#' + encodeURIComponent(sessions[1].id));
  key('n');
  expect(within(picked()!).getByRole('heading', { name: 'Which colour?' })).toBeTruthy();
  key('Escape');
  expect(picked()).toBeNull();
  expect(location.hash).toBe('');
  expect(fake.calls.select).toHaveBeenLastCalledWith(null);
});

test('selecting in the scene opens the inspector, and leaving the roster closes it', async () => {
  await open();
  await ready();
  fireEvent.click(screen.getByRole('button', { name: /Compiling/ }));
  expect(await screen.findByText('Hello from the log')).toBeTruthy();
  list = sessions.filter((t) => t.text !== 'Compiling');
  fireEvent(document, new Event('visibilitychange'));
  await waitFor(() => expect(picked()).toBeNull());
  expect(fake.calls.select).toHaveBeenLastCalledWith(null);
  expect(fake.calls.reset).not.toHaveBeenCalled();
});

test('the demo is marked, also over the expanded conversation, and offers only simulated replies', async () => {
  await open();
  const marker = 'DEMO · fictional data';
  expect(within(screen.getByRole('banner')).getByText(marker)).toBeTruthy();
  // One Claude and one Codex session.
  for (const name of [/Broken build/, /Which colour/]) {
    fireEvent.click(
      within(screen.getByRole('region', { name: /^Sessions in/ })).getByRole('button', {
        name,
      }),
    );
    await screen.findByText('Hello from the log');
    expect(within(picked()!).getByRole('button', { name: 'Simulate' })).toBeTruthy();
    expect(document.querySelector('[href^="codex:"],[href*="github.com"]')).toBeNull();
    expect(document.body.textContent).not.toMatch(
      /resume|Queued|Remote Control|Open in Codex/,
    );
  }
  fireEvent.click(screen.getByRole('button', { name: 'Expand ↗' }));
  expect(within(screen.getByRole('dialog')).getByText(marker)).toBeTruthy();
});

test('an unreadable source is not an all-clear', async () => {
  list = [sessions[0]];
  const warnings: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ ...snapshot(), warnings })),
  );
  await open();
  expect(screen.getByRole('button', { name: 'All clear' })).toBeTruthy();
  warnings.push('Codex unavailable');
  fireEvent(document, new Event('visibilitychange'));
  expect(await screen.findByRole('button', { name: 'Next · unknown' })).toBeTruthy();
});

test('shortcuts drive the camera but stay out of the reply box', async () => {
  await open();
  await ready();
  key('q');
  key(']');
  expect(fake.calls.rotate.mock.calls).toEqual([[-1], [1]]);
  key('0');
  expect(fake.calls.reset).toHaveBeenCalledTimes(1);
  const canvas = screen.getByRole('application');
  expect(canvas.getAttribute('aria-label')).toContain('Garden, 3 buildings');
  // fireEvent returns false when the default action was prevented.
  expect(key('ArrowLeft', canvas)).toBe(false);
  expect(fake.calls.pan).toHaveBeenCalledWith(70, 0);
  fireEvent.click(screen.getByRole('button', { name: /Compiling/ }));
  const reply = screen.getByRole('textbox', { name: /^Reply to/ });
  for (const name of ['e', '0', '-', 'ArrowLeft', 'n', 'Escape'])
    expect(key(name, reply)).toBe(true);
  expect(picked()).not.toBeNull();
  expect(fake.calls.rotate).toHaveBeenCalledTimes(2);
  expect(fake.calls.zoom).not.toHaveBeenCalled();
  expect(fake.calls.pan).toHaveBeenCalledTimes(1);
});

test('view buttons follow the renderer and the settled view is announced', async () => {
  await open();
  await ready();
  fireEvent.click(screen.getByRole('button', { name: 'East at the top' }));
  expect(fake.calls.face).toHaveBeenCalledWith(3);
  fake.events.onView(3, false);
  await waitFor(() =>
    expect(
      screen
        .getByRole('button', { name: 'East at the top' })
        .getAttribute('aria-pressed'),
    ).toBe('true'),
  );
  expect(screen.queryByText(/view 2 of 4/)).toBeNull();
  fake.events.onView(3, true);
  expect(await screen.findByText('East at the top, view 2 of 4')).toBeTruthy();
});

test('the stats panel and the compass are above every label', () => {
  // The test runner leaves style sheets out.
  const sheet = readFileSync(join(import.meta.dirname, '../District.module.css'), 'utf8');
  const { container } = render(
    <>
      <style>{sheet}</style>
      <div className="labels">
        <span style={{ zIndex: 5 }} />
      </div>
      <div className="compass" />
      <div className="stats" />
    </>,
  );
  const layer = (name: string) => getComputedStyle(container.querySelector('.' + name)!);
  // A z-index of its own keeps the order of the labels inside their container.
  expect([layer('labels').position, layer('labels').zIndex]).toEqual(['absolute', '0']);
  for (const panel of ['compass', 'stats'])
    expect([layer(panel).position, layer(panel).zIndex]).toEqual(['absolute', '1']);
});

test('without WebGL the roster, conversation and replies still work', async () => {
  fake.broken = true;
  await open();
  const alert = await screen.findByRole('alert');
  expect(
    within(alert).getByRole('link', { name: 'Open the City map' }).getAttribute('href'),
  ).toBe('/');
  expect(
    within(alert).getByRole('link', { name: 'Open the work desk' }).getAttribute('href'),
  ).toBe('/desk.html');
  expect(screen.queryByRole('application')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Shipped/ }));
  expect(await screen.findByText('Hello from the log')).toBeTruthy();
  expect(screen.getByRole('textbox', { name: /^Reply to/ })).toBeTruthy();
  key('e');
  key('Escape');
  expect(picked()).toBeNull();
});

test('the window and its inspector have a title bar with controls', async () => {
  await open('/district.html#' + encodeURIComponent(sessions[0].id));
  const bar = within(screen.getByRole('banner'));
  expect(bar.getByRole('heading', { level: 1 }).textContent).toBe('3D district');
  expect(bar.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
    '/',
    '/desk.html',
  ]);
  fireEvent.click(bar.getByRole('button', { name: 'Minimize 3D district' }));
  expect(desktop.minimize).toHaveBeenCalledOnce();
  fireEvent.click(bar.getByRole('button', { name: 'Close 3D district' }));
  expect(desktop.close).toHaveBeenCalledOnce();

  // Closing the inspector leads back to the row of its session.
  const close = within(picked()!).getByRole('button', {
    name: 'Close session inspector',
  });
  close.focus();
  fireEvent.click(close);
  expect(picked()).toBeNull();
  expect(document.activeElement?.textContent).toContain('Idle one');
});

test('a minimized district pauses drawing, polling and keys, and returns as it was', async () => {
  await open(
    '/district.html?stats&district=Harbor#' + encodeURIComponent(sessions[1].id),
  );
  await ready();
  const address = location.search + location.hash;
  expect(address).toContain('stats');
  await desktop.leave();
  expect(fake.calls.setActive).toHaveBeenLastCalledWith(false);

  vi.mocked(fetch).mockClear();
  fireEvent(document, new Event('visibilitychange'));
  key('q');
  key('Escape');
  location.hash = '#' + encodeURIComponent(sessions[0].id);
  await new Promise((done) => setTimeout(done, 20));
  expect(fetch).not.toHaveBeenCalled();
  expect(fake.calls.rotate).not.toHaveBeenCalled();
  expect(location.pathname + location.search).toBe('/');

  fake.calls.focus.mockClear();
  await desktop.restore('/district.html');
  expect(fetch).toHaveBeenCalled();
  expect(fake.calls.setActive).toHaveBeenLastCalledWith(true);
  expect(within(picked()!).getByRole('heading', { name: 'Broken build' })).toBeTruthy();
  expect(new URLSearchParams(location.search).get('district')).toBe('Garden');
  expect(location.search).toContain('stats');
  expect(location.hash).toBe('#' + encodeURIComponent(sessions[1].id));
  expect(fake.calls.focus).not.toHaveBeenCalled();
});

test('a link followed while minimized picks its session or district', async () => {
  await open('/district.html#' + encodeURIComponent(sessions[1].id));
  await desktop.leave();
  await desktop.restore('/district.html#' + encodeURIComponent(sessions[0].id));
  expect(within(picked()!).getByRole('heading', { name: 'Idle one' })).toBeTruthy();
  expect(location.search).toBe('?district=Harbor');

  await desktop.leave();
  await desktop.restore('/district.html?district=Garden');
  expect(picked()).toBeNull();
  expect(
    screen.getByRole<HTMLSelectElement>('combobox', { name: 'District' }).value,
  ).toBe('1');
  expect(location.search + location.hash).toBe('?district=Garden');

  await desktop.leave();
  await desktop.restore('/district.html#Codex-gone');
  expect(await screen.findByText(/linked session is no longer available/)).toBeTruthy();
});

test('a context lost for good falls back and disposes the renderer', async () => {
  await open();
  await ready();
  fake.events.onError('The graphics context was lost.');
  expect((await screen.findByRole('alert')).textContent).toContain(
    'The graphics context was lost.',
  );
  expect(fake.calls.dispose).toHaveBeenCalledTimes(1);
});

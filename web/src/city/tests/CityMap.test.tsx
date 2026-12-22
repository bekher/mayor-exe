import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { preprocessCSS, resolveConfig } from 'vite';
import { afterEach, beforeEach, expect, onTestFinished, test, vi } from 'vitest';
import type { Session, Snapshot } from '../../../../shared/contracts.ts';
import { PREFERENCES_KEY } from '../../../../shared/sessions.ts';
import { CityMap } from '../CityMap.tsx';

const at = Date.now() - 120000;
const session = (n: number, extra: Partial<Session> = {}): Session => ({
  id: 'Codex-' + n,
  thread: '00000000-0000-4000-8000-00000000000' + n,
  provider: 'Codex',
  i: 0,
  cwd: '/demo/app',
  text: 'Agent ' + n,
  state: 'waiting',
  reason: 'Turn completed',
  event: 'Event ' + n,
  at,
  ...extra,
});
const districts = Array.from({ length: 8 }, (_, i) => ({
  name: 'Project ' + i,
  monitored: i < 2,
}));

let sessions: Session[];
let polls: number;
let view: ReturnType<typeof render>;

const settle = () => act(async () => {});
const activate = async (active: boolean) => {
  view.rerender(<CityMap active={active} taskbar={null} />);
  await settle();
};
async function start(address = '/', active = true) {
  history.replaceState(null, '', address);
  view = render(<CityMap active={active} taskbar={null} />);
  await settle();
}
/** Three seconds later. */
const wait = () => act(() => vi.advanceTimersByTimeAsync(3000));
async function visit(hash: string) {
  history.replaceState(null, '', location.pathname + hash);
  fireEvent(window, new HashChangeEvent('hashchange'));
  await settle();
}

const panel = () => document.querySelector<HTMLElement>('#panel')!;
const heading = () => (panel().hidden ? null : panel().querySelector('h2')?.textContent);
const office = (n: number) =>
  screen.getByRole('button', { name: new RegExp('^Codex · Agent ' + n) });
const press = (key: string) => fireEvent.keyDown(document.body, { key });

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  sessions = [session(1), session(2, { state: 'decide', i: 1 }), session(3)];
  polls = 0;
  vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: true }));
  const context = new Proxy({}, { get: () => () => {}, set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:,');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) => {
      if (path.startsWith('/api/history'))
        return new Response(
          JSON.stringify({
            earlier: false,
            entries: [{ role: 'user', at, html: '<p>Hi</p>' }],
          }),
        );
      polls++;
      const snapshot: Snapshot = {
        version: 1,
        scannedAt: Date.now(),
        sessions,
        warnings: [],
        providers: [],
        demo: false,
        districts,
      };
      return new Response(JSON.stringify(snapshot));
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('a covered map does not poll, react to keys or touch the address', async () => {
  await start('/#Codex-1');
  expect(polls).toBe(1);
  expect(heading()).toBe('Agent 1');
  await wait();
  expect(polls).toBe(2);

  await activate(false);
  history.replaceState(null, '', '/desk.html#Codex-2');
  fireEvent(window, new HashChangeEvent('hashchange'));
  for (let i = 0; i < 4; i++) await wait();
  press('Escape');
  press('n');
  expect(polls).toBe(2);
  expect(heading()).toBe('Agent 1');
  expect(location.pathname + location.hash).toBe('/desk.html#Codex-2');

  // Back at once with current data, where it was left.
  sessions = [session(1, { text: 'Renamed' })];
  history.replaceState(null, '', '/');
  await activate(true);
  expect(polls).toBe(3);
  expect(heading()).toBe('Renamed');
  expect(location.pathname + location.hash).toBe('/#Codex-1');
  await wait();
  expect(polls).toBe(4);
});

test('an answer that arrives after the map was covered is dropped', async () => {
  await start('/', false);
  expect(polls).toBe(0);
  let answer = (_: Response) => {};
  vi.mocked(fetch).mockImplementationOnce(
    () => new Promise((resolve) => (answer = resolve)),
  );
  await activate(true);
  await activate(false);
  answer(new Response('broken'));
  await settle();
  await wait();
  expect(document.querySelector('#clock')!.textContent).toBe('Connecting…');
  expect(polls).toBe(0);
});

test('the address follows the selected session and links select one', async () => {
  await start('/index.html');
  expect(heading()).toBeNull();
  fireEvent.click(office(3));
  expect(heading()).toBe('Agent 3');
  expect(location.pathname + location.hash).toBe('/index.html#Codex-3');

  await visit('#Codex-2');
  expect(heading()).toBe('Agent 2');
  // An address without a session changes nothing.
  await visit('');
  expect(heading()).toBe('Agent 2');
  expect(location.hash).toBe('#Codex-2');

  // Escape goes back to the district, then to the city.
  press('Escape');
  expect(heading()).toBe('Project 1');
  expect(location.hash).toBe('');
  press('Escape');
  expect(heading()).toBeNull();
});

test('a dead link stays in the address until something is chosen', async () => {
  await start('/#Codex-gone');
  await wait();
  expect(heading()).toBeNull();
  expect(location.hash).toBe('#Codex-gone');
  press('n');
  expect(heading()).toBe('Agent 2');
  expect(location.hash).toBe('#Codex-2');
});

test('minimizing keeps the panel through updates and another choice shows it', async () => {
  await start('/#Codex-1');
  fireEvent.click(screen.getByRole('button', { name: 'Minimize inspector' }));
  const restore = screen.getByRole('button', { name: 'Restore inspector · Agent 1' });
  expect(document.activeElement).toBe(restore);
  sessions = [session(1, { text: 'Renamed' }), session(3)];
  await wait();
  expect(restore.textContent).toBe('Renamed');
  expect(panel().hasAttribute('data-minimized')).toBe(true);

  // Returning to the map leaves it there. A link to its session asks to see it.
  await activate(false);
  history.replaceState(null, '', '/');
  await activate(true);
  expect(panel().hasAttribute('data-minimized')).toBe(true);
  await activate(false);
  history.replaceState(null, '', '/#Codex-1');
  await activate(true);
  expect(panel().hasAttribute('data-minimized')).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Minimize inspector' }));

  fireEvent.click(office(3));
  expect(panel().hasAttribute('data-minimized')).toBe(false);
  expect(restore.hidden).toBe(true);
  expect(heading()).toBe('Agent 3');
});

test('shortcuts stay out of the reply form and the expanded conversation', async () => {
  await start('/#Codex-1');
  const input = within(panel()).getByRole('textbox');
  fireEvent.keyDown(input, { key: 'n' });
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(heading()).toBe('Agent 1');

  fireEvent.click(screen.getByRole('button', { name: 'Expand ↗' }));
  const dialog = screen.getByRole('dialog', { name: 'Conversation' });
  const close = within(dialog).getByRole('button', {
    name: 'Close expanded conversation',
  });
  expect(document.activeElement).toBe(close);
  press('n');
  expect(heading()).toBe('Agent 1');
  within(dialog).getByRole('region', { name: 'Recent messages' }).focus();
  fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
  expect(dialog.contains(document.activeElement)).toBe(true);
  expect(document.activeElement?.textContent).toBe('Latest ↓');

  press('Escape');
  expect(screen.queryByRole('dialog', { name: 'Conversation' })).toBeNull();
  // Only the conversation was closed.
  expect(heading()).toBe('Agent 1');
});

test('dismissing falls back to the district and is stored by ID only', async () => {
  await start('/#Codex-1');
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss locally' }));
  expect(heading()).toBe('Project 0');
  expect(location.hash).toBe('');
  expect(JSON.parse(localStorage.getItem(PREFERENCES_KEY)!)).toEqual({
    'Codex-1': { at, until: Number.MAX_SAFE_INTEGER },
  });
});

/** Adds the map's stylesheet, without nesting because jsdom does not read that. There is
 *  still no layout, and rules for a screen size do not apply. */
async function addStyles() {
  const file = join(import.meta.dirname, '../city.css');
  const config = await resolveConfig(
    {
      configFile: false,
      css: {
        transformer: 'lightningcss',
        lightningcss: { targets: { chrome: 100 << 16 } },
      },
    },
    'build',
  );
  const { code } = await preprocessCSS(readFileSync(file, 'utf8'), file, config);
  const style = document.createElement('style');
  style.textContent = code;
  document.body.append(style);
  onTestFinished(() => style.remove());
}

test.each([
  [375, 735],
  [1280, 720],
])(
  'badges of a crowded district are dots until zoomed in or selected at %i × %i',
  async (width, height) => {
    await addStyles();
    vi.stubGlobal('innerWidth', width);
    vi.stubGlobal('innerHeight', height);
    const background = ['a', 'b'].map((id) => ({ id, name: 'Helper', at }));
    sessions = Array.from({ length: 50 }, (_, i) =>
      session(i + 100, { state: 'running', background: i ? undefined : background }),
    );
    await start();
    const badge = (n: number) => office(n).querySelector('b')!;
    const visible = (n: number) =>
      [...badge(n).children]
        .filter((part) => getComputedStyle(part).display !== 'none')
        .map((part) => part.textContent);
    const offices = () => [...document.querySelectorAll('.working-office')];
    const distant = () => offices().filter((o) => o.classList.contains('distant'));

    // A dot for most, the number for the one with background agents.
    expect(offices()).toHaveLength(50);
    expect(distant()).toHaveLength(50);
    expect(visible(100)).toEqual(['2']);
    expect(visible(101)).toEqual([]);
    expect(getComputedStyle(badge(101)).borderRadius).toBe('50%');
    expect(office(100).getAttribute('aria-label')).toContain('2 background agents');
    expect(office(101).getAttribute('aria-label')).toMatch(/ · Working$/);
    expect(office(101).title).toBe(office(101).getAttribute('aria-label'));

    // The selected office has its full badge at any size.
    fireEvent.click(office(101));
    for (let i = 0; i < 12; i++) fireEvent.click(document.querySelector('#out')!);
    expect(distant()).toHaveLength(50);
    expect(visible(101)).toEqual(['▶']);
    expect(visible(102)).toEqual([]);

    // Updates keep the size, and zooming in shows every badge in full.
    await wait();
    expect(distant()).toHaveLength(50);
    for (let i = 0; i < 24; i++) fireEvent.click(document.querySelector('#in')!);
    expect(distant()).toHaveLength(0);
    expect(visible(100)).toEqual(['▶', '2']);
    expect(visible(102)).toEqual(['▶']);
  },
);

test('names of open windows are never cut in the bottom bar', async () => {
  await addStyles();
  await start('/#Codex-1');
  view.rerender(
    <CityMap
      active
      taskbar={
        <>
          <button data-restore="desk">Work desk</button>
          <button data-restore="district">3D district</button>
        </>
      }
    />,
  );
  await settle();
  fireEvent.click(screen.getByRole('button', { name: 'Minimize inspector' }));
  const bar = document.querySelector('.taskbar')!;
  expect(getComputedStyle(bar).flexGrow).toBe('1');
  expect(getComputedStyle(bar).overflowX).toBe('auto');
  for (const name of ['Work desk', '3D district']) {
    const { flexShrink, maxWidth, overflow } = getComputedStyle(
      within(bar as HTMLElement).getByRole('button', { name }),
    );
    expect(flexShrink).toBe('0');
    expect(['', 'none']).toContain(maxWidth);
    expect(overflow).not.toBe('hidden');
  }
  // The title of a session gives way instead, down to a width that can be pressed.
  const restore = getComputedStyle(document.querySelector('#panel-restore')!);
  expect([restore.flexShrink, restore.minWidth]).toEqual(['1', '60px']);
});

test('open windows are listed in the bottom bar and leave the map alone', async () => {
  await start('/#Codex-1');
  const draft = within(panel()).getByRole<HTMLTextAreaElement>('textbox');
  draft.value = 'Half a thought';
  view.rerender(<CityMap active taskbar={<button>Work desk</button>} />);
  await settle();
  const entry = screen.getByRole('button', { name: 'Work desk' });
  expect(entry.closest('footer .taskbar')).toBeTruthy();
  expect(within(panel()).getByRole('textbox')).toBe(draft);
  expect(draft.value).toBe('Half a thought');
});

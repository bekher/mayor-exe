import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { type ReactNode } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Session, Snapshot } from '../../../shared/contracts.ts';
import { Desktop } from './Desktop.tsx';

// The real Desk runs in these tests. The two drawn views have tests of their own.
vi.mock('../city/CityMap.tsx', () => ({
  CityMap: ({ active, taskbar }: { active: boolean; taskbar: ReactNode }) => (
    <div data-testid="map" data-active={active}>
      <a href="/desk.html">Work desk</a>
      <a href="/desk.html#briefing">Briefing</a>
      <a href="https://example.com/desk.html">Elsewhere</a>
      <footer>{taskbar}</footer>
    </div>
  ),
}));
vi.mock('../desk/Desk.tsx', async (original) => {
  const { Desk } = await original<typeof import('../desk/Desk.tsx')>();
  return {
    Desk: () => {
      if (location.search === '?broken') throw Error('No view');
      return <Desk />;
    },
  };
});

const at = Date.now() - 120000;
const session = (n: number): Session => ({
  id: 'Codex-' + n,
  thread: 'thread-' + n,
  provider: 'Codex',
  i: 0,
  cwd: '/demo/app',
  text: 'Agent ' + n,
  state: 'done',
  reason: 'Turn completed',
  event: 'Event ' + n,
  at,
});
const snapshot: Snapshot = {
  version: 1,
  scannedAt: Date.now(),
  sessions: [session(1), session(2)],
  warnings: [],
  providers: [],
  demo: false,
  districts: [{ name: 'Studio', monitored: true }],
};

async function start(address: string) {
  history.replaceState(null, '', address);
  render(<Desktop />);
  await settle();
}
const settle = () => act(async () => {});
const map = () => screen.getByTestId('map');
const windowOf = (name: string) =>
  document.querySelector<HTMLElement>(`section[aria-label="${name}"]`);
const shown = (name: string) => windowOf(name)?.dataset.minimized === 'false';
const entries = () =>
  [...document.querySelectorAll('[data-restore]')].map((b) => b.textContent);

async function press(name: string) {
  fireEvent.click(await screen.findByRole('button', { name }));
  await settle();
}
async function follow(name: string) {
  fireEvent.click(within(map()).getByRole('link', { name }));
  await settle();
}
async function travel(step: () => void) {
  const arrived = new Promise((resolve) =>
    window.addEventListener('popstate', resolve, { once: true }),
  );
  await act(async () => {
    step();
    await arrived;
  });
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) => {
      const body = path.startsWith('/api/sessions')
        ? snapshot
        : path.startsWith('/api/history')
          ? { entries: [], earlier: false }
          : { available: true, checkpoint: null, since: 0, scannedAt: 1, events: [] };
      return new Response(JSON.stringify(body));
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('a window opens over the map and minimizing keeps its state for the taskbar', async () => {
  await start('/');
  expect(map().dataset.active).toBe('true');
  expect(entries()).toEqual([]);

  await follow('Work desk');
  const search = await screen.findByRole('searchbox');
  expect(location.pathname).toBe('/desk.html');
  expect(document.title).toBe('Work desk · mayor.exe');
  expect(shown('Work desk')).toBe(true);
  expect(map().dataset.active).toBe('false');
  expect(map().parentElement!.hasAttribute('inert')).toBe(true);

  await screen.findAllByText('Agent 2');
  act(() => search.focus());
  fireEvent.change(search, { target: { value: 'Agent 2' } });
  await press('Minimize Work desk');
  expect(location.pathname + location.search + location.hash).toBe('/');
  expect(document.title).toBe('City map · mayor.exe');
  expect(shown('Work desk')).toBe(false);
  expect(windowOf('Work desk')!.hasAttribute('inert')).toBe(true);
  expect(entries()).toEqual(['Work desk']);
  expect(document.activeElement).toBe(document.querySelector('[data-restore=desk]'));

  fireEvent.click(document.querySelector('[data-restore=desk]')!);
  await settle();
  expect(shown('Work desk')).toBe(true);
  expect(screen.getByRole('searchbox')).toBe(search);
  expect((search as HTMLInputElement).value).toBe('Agent 2');
  expect(location.pathname + location.hash).toBe('/desk.html#Codex-2');
  expect(document.activeElement).toBe(search);
  // Neither the search nor anything else about a window is written down.
  expect(location.href).not.toContain('Agent');
  expect(localStorage.length + sessionStorage.length).toBe(0);
});

test('closing discards a window and its taskbar entry', async () => {
  await start('/');
  await follow('Work desk');
  const search = await screen.findByRole('searchbox');
  fireEvent.change(search, { target: { value: 'Agent 1' } });
  await press('Close Work desk');
  expect(windowOf('Work desk')).toBeNull();
  expect(entries()).toEqual([]);
  expect(location.pathname).toBe('/');
  expect(document.activeElement?.textContent).toBe('Work desk');

  await follow('Work desk');
  expect((await screen.findByRole<HTMLInputElement>('searchbox')).value).toBe('');
});

test('a direct link starts the map when it is first seen', async () => {
  await start('/desk.html#briefing');
  await screen.findByRole('main', { name: 'Since last check-in' });
  expect(screen.queryByTestId('map')).toBeNull();
  await press('Minimize Work desk');
  expect(entries()).toEqual(['Work desk']);
  expect(map().dataset.active).toBe('true');
});

test('Back and Forward move between the map and the desk', async () => {
  await start('/#Codex-1');
  await follow('Work desk');
  const search = await screen.findByRole('searchbox');
  await travel(() => history.back());
  expect(location.pathname + location.hash).toBe('/#Codex-1');
  expect(shown('Work desk')).toBe(false);
  expect(entries()).toEqual(['Work desk']);
  expect(document.activeElement).toBe(document.querySelector('[data-restore=desk]'));

  await travel(() => history.forward());
  expect(shown('Work desk')).toBe(true);
  expect(screen.getByRole('searchbox')).toBe(search);
});

test('other links and modified clicks are left to the browser', async () => {
  await start('/');
  /** Whether the desktop took the click. The window hears it last. */
  const taken = (name: string, options: MouseEventInit = {}) => {
    const link = within(map()).getByRole('link', { name });
    let result: boolean | undefined;
    const settleClick = (e: Event) => {
      result = e.defaultPrevented;
      // jsdom cannot navigate.
      e.preventDefault();
    };
    window.addEventListener('click', settleClick, { once: true });
    fireEvent.click(link, options);
    return result;
  };
  expect(taken('Elsewhere')).toBe(false);
  expect(taken('Work desk', { metaKey: true })).toBe(false);
  expect(taken('Work desk', { ctrlKey: true })).toBe(false);
  expect(taken('Work desk', { button: 1 })).toBe(false);
  expect(location.pathname).toBe('/');
  expect(taken('Work desk')).toBe(true);
  await settle();
  expect(location.pathname).toBe('/desk.html');
});

test('a view that fails leaves the map and a way back', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await start('/desk.html?broken');
  await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
  await press('Close Work desk');
  expect(map().dataset.active).toBe('true');
  expect(entries()).toEqual([]);
});

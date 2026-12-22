import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { vi } from 'vitest';
import type { Session, Snapshot } from '../../../shared/contracts.ts';
import { Desktop } from '../desktop/Desktop.tsx';

// For tests: the whole desktop with its real views over a made-up service. Each test file
// mocks the boot screen and the 3D renderer itself, since mocks belong to their file.

const at = Date.now() - 120000;
export const session = (n: number, extra: Partial<Session> = {}): Session => ({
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
  replyToken: 'token-' + n,
  ...extra,
});

export const snapshot = (extra: Partial<Snapshot> = {}): Snapshot => ({
  version: 1,
  scannedAt: Date.now(),
  sessions: [
    session(1, { state: 'running' }),
    session(2, { state: 'decide', i: 1 }),
    session(3),
    session(4, { state: 'done', i: 2 }),
  ],
  warnings: [],
  providers: [],
  demo: false,
  districts: Array.from({ length: 8 }, (_, i) => ({
    name: 'Project ' + i,
    monitored: i < 3,
  })),
  pullStatus: { state: 'off', message: '', checkedAt: null, open: null },
  ...extra,
});

export const service: {
  /** Null means that it cannot be reached. */
  answer: Snapshot | null;
  /** Every request that is not a plain read. */
  commands: string[];
} = { answer: snapshot(), commands: [] };

export function installCity() {
  service.answer = snapshot();
  service.commands = [];
  localStorage.clear();
  sessionStorage.clear();
  delete document.documentElement.dataset.launch;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: true }));
  const context = new Proxy({}, { get: () => () => {}, set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:,');
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, options: RequestInit = {}) => {
      if (options.method && options.method !== 'GET') {
        service.commands.push(path);
        return Response.json({ status: 'simulated', checkpoint: Date.now() });
      }
      if (!service.answer) throw Error('offline');
      if (path.startsWith('/api/sessions')) return Response.json(service.answer);
      if (path.startsWith('/api/history'))
        return Response.json({ entries: [], earlier: false });
      return Response.json({
        available: true,
        checkpoint: null,
        since: 0,
        scannedAt: Date.now(),
        events: [],
        gaps: [],
        retentionDays: 14,
      });
    }),
  );
}

export function removeCity() {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
}

/** Loads the page. Calling it again reloads it, in the same tab. */
export async function load(address = '/') {
  cleanup();
  history.replaceState(null, '', address);
  render(<Desktop />);
  await settle();
}
export const settle = () => act(async () => {});
/** Three seconds later. Needs fake timers from before the page was loaded. */
export const poll = () => act(() => vi.advanceTimersByTimeAsync(3000));

/** How often the page has asked for the sessions. */
export const polls = () =>
  vi.mocked(fetch).mock.calls.filter(([path]) => path === '/api/sessions').length;

export const map = () => document.querySelector<HTMLElement>('.city');
export const isInert = () => !!map()?.closest('[inert]');
export const boot = () => screen.queryByRole('region', { name: 'Boot' });
export const welcome = () => screen.queryByRole('dialog', { name: /Mayor\.$/ });
export const card = () => screen.queryByRole('dialog', { name: 'Tour of the city' });

export async function press(name: string | RegExp, scope?: HTMLElement) {
  const button = (scope ? within(scope) : screen).getByRole('button', { name });
  // As in a browser, which `fireEvent` leaves out.
  button.focus();
  fireEvent.click(button);
  await settle();
}
export async function follow(name: string, index = 0) {
  // The windows are loaded when they first open.
  fireEvent.click((await screen.findAllByRole('link', { name }))[index]);
  await settle();
}

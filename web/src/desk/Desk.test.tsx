import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type {
  PullAssociation,
  PullStatus,
  Session,
  Snapshot,
} from '../../../shared/contracts.ts';
import { PREFERENCES_KEY } from '../live/edition.ts';
import { renderInWindow } from '../ui/testWindow.tsx';
import { Desk } from './Desk.tsx';

const at = Date.now() - 120000;
const session = (n: number, extra: Partial<Session> = {}): Session => ({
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
  ...extra,
});
const pull = (n: number, extra: Partial<PullAssociation> = {}): PullAssociation => ({
  url: 'https://github.com/example-org/app/pull/' + n,
  repository: 'example-org/app',
  number: n,
  title: 'Pull title ' + n,
  draft: false,
  review: 'required',
  updatedAt: at,
  evidence: 'mention',
  match: 'Linked in an agent message',
  ...extra,
});
const github = (extra: Partial<PullStatus> = {}): PullStatus => ({
  state: 'ok',
  message: '',
  checkedAt: Date.now() - 120000,
  open: 2,
  ...extra,
});
const snapshot = (sessions: Session[], extra: Partial<Snapshot> = {}): Snapshot => ({
  version: 1,
  scannedAt: Date.now(),
  sessions,
  warnings: [],
  providers: [],
  demo: false,
  districts: [
    { name: 'Studio', monitored: true },
    { name: 'Workshop', monitored: true },
    { name: 'Park', monitored: false },
  ],
  pullStatus: github(),
  ...extra,
});

/** The service's answer. Null means it cannot be reached. */
let served: Snapshot | null;
/** The page polls again as soon as it becomes visible. */
const poll = () =>
  act(async () => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
async function start(next: Snapshot | null, hash = '') {
  served = next;
  window.history.replaceState(null, '', '/desk.html' + hash);
  const desk = renderInWindow(<Desk />);
  await act(async () => {});
  return desk;
}
const filter = (name: string) =>
  screen.getByRole('button', { name: new RegExp('^' + name + ' (\\d+|\\?)$') });
const count = (name: string) => filter(name).textContent!.split(' ').at(-1);
const queue = () => screen.getByRole('region', { name: 'Work queue' });
const rows = () =>
  [...queue().querySelectorAll<HTMLElement>('button[tabindex]')].map(
    (row) => row.querySelector('b')!.textContent,
  );
const detail = () => screen.getByRole('article', { name: 'Selected work' });
const current = () =>
  queue().querySelector('[aria-current]')!.querySelector('b')!.textContent;
/** Stands in for the narrow layout, since jsdom loads no CSS modules. */
function narrowScreen() {
  const style = document.createElement('style');
  style.id = 'narrow';
  style.textContent =
    '[data-pane=queue] article,[data-pane=detail] section{display:none}';
  document.head.append(style);
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) => {
      const body = path.startsWith('/api/sessions')
        ? served
        : path.startsWith('/api/history')
          ? { entries: [], earlier: false }
          : {
              available: true,
              checkpoint: null,
              since: 0,
              scannedAt: 1,
              events: [],
              gaps: [],
              retentionDays: 14,
            };
      if (!body) throw Error('offline');
      return new Response(JSON.stringify(body));
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.getElementById('narrow')?.remove();
});

test('filters, counts and groups come from the searched pool', async () => {
  const child = { id: 'c1', name: 'Count parcels', at };
  await start(
    snapshot([
      session(1),
      session(2, { state: 'running' }),
      session(3, { state: 'decide', background: [child] }),
      session(4, { state: 'waiting', i: 1 }),
      session(5, { state: 'failed', i: 1 }),
    ]),
  );
  expect(
    [
      'Your turn',
      'Working',
      'Idle',
      'Finished',
      'All sessions',
      'Hidden',
      'Open PRs',
    ].map(count),
  ).toEqual(['2', '2', '1', '1', '5', '0', '0']);
  expect(
    within(queue())
      .getAllByRole('heading')
      .map((h) => h.textContent),
  ).toEqual([
    'Error reported',
    'Possible input',
    'Working',
    'Idle or interrupted',
    'Turn finished',
  ]);
  expect(current()).toBe('Agent 5');
  fireEvent.click(filter('Working'));
  expect(rows()).toEqual(['Agent 2', 'Agent 3']);
  expect(filter('Working').getAttribute('aria-pressed')).toBe('true');
  const project = screen.getByRole('combobox', { name: 'Project' });
  expect([...project.children].map((o) => o.textContent)).toEqual([
    'All projects',
    'Studio',
    'Workshop',
  ]);
  fireEvent.change(project, { target: { value: '1' } });
  expect(count('All sessions')).toBe('2');
  expect(screen.getByText('No matches in this view.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Show all sessions' }));
  expect(rows()).toHaveLength(5);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'count PARCELS' } });
  expect(rows()).toEqual(['Agent 3']);
  expect(within(detail()).getByText('Count parcels')).toBeTruthy();
});

test('Open PRs counts each session once and follows a shared PR closing', async () => {
  const shared = pull(1),
    draft = pull(2, { draft: true, evidence: 'branch', match: 'Branch fix/login' });
  await start(
    snapshot([
      session(1, { pulls: [shared] }),
      session(2, { pulls: [shared, draft] }),
      session(3, { pulls: [] }),
    ]),
  );
  expect(count('Open PRs')).toBe('2');
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'pull title 2' } });
  expect(rows()).toEqual(['Agent 2']);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });
  fireEvent.click(filter('Open PRs'));
  expect(screen.getByText('2 open PRs in 2 sessions')).toBeTruthy();
  expect(screen.getByText('1 waiting for review · 1 still a draft')).toBeTruthy();
  fireEvent.click(screen.getByText('Agent 2'));
  const link = within(detail()).getByRole('link', { name: /Pull title 1/ });
  expect([
    link.getAttribute('href'),
    link.getAttribute('target'),
    link.getAttribute('rel'),
  ]).toEqual([shared.url, '_blank', 'noopener noreferrer']);
  expect(detail().textContent).toContain('example-org/app #1 · Review required');
  expect(detail().textContent).toContain('may be incidental');
  expect(detail().textContent).toContain('Branch fix/login · same repository and branch');
  expect(detail().textContent).toContain('GitHub checked 2m ago');
  served = snapshot([
    session(1, { pulls: [] }),
    session(2, { pulls: [draft] }),
    session(3, { pulls: [] }),
  ]);
  await poll();
  expect(count('Open PRs')).toBe('1');
  expect(rows()).toEqual(['Agent 2']);
});

test('a GitHub failure is unknown, never zero, and the queue keeps working', async () => {
  await start(snapshot([session(1, { pulls: [pull(1)] })]));
  fireEvent.click(filter('Open PRs'));
  served = snapshot([session(1)], {
    pullStatus: github({
      state: 'unavailable',
      message: 'PRs unavailable · check gh auth status',
      open: null,
    }),
  });
  await poll();
  expect(count('Open PRs')).toBe('?');
  expect(filter('Open PRs').textContent).not.toContain('0');
  expect(screen.getByText('Open PRs are unknown right now.')).toBeTruthy();
  expect(queue().textContent).toContain('last checked 2m ago');
  expect(screen.queryByText('Nothing here right now.')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Show all sessions' }));
  expect(rows()).toEqual(['Agent 1']);
  expect(filter('Open PRs').hasAttribute('disabled')).toBe(true);
  expect(detail().textContent).toContain('Open PRs unknown');
  served = snapshot([session(1)], {
    pullStatus: github({ state: 'off', checkedAt: null, open: null }),
  });
  await poll();
  expect(screen.getByRole('contentinfo').textContent).toContain('GitHub is off');
  expect(document.body.textContent).not.toContain('CITY_GITHUB');
  fireEvent.click(filter('Open PRs'));
  expect(count('Open PRs')).toBe('?');
  expect(queue().textContent).toContain('GitHub is off, so open PRs are not tracked.');
  expect(queue().textContent).toContain('CITY_GITHUB=on in .env.local');
});

test('the demo is marked in every view and leads to no provider or GitHub page', async () => {
  const sessions = [
    session(1, { pulls: [pull(1)] }),
    session(2, {
      provider: 'Claude',
      state: 'decide',
      pulls: [pull(1), pull(2, { review: 'changes' })],
    }),
  ];
  const clean = () => {
    expect(
      within(screen.getAllByRole('banner')[0]).getByText('DEMO · fictional data'),
    ).toBeTruthy();
    expect(document.querySelector('[href^="codex:"],[href*="github.com"]')).toBeNull();
    expect(document.body.textContent).not.toMatch(/resume|Queued|Open in Codex|to reply/);
  };
  await start(snapshot(sessions, { demo: true }));
  for (const name of ['Agent 1', 'Agent 2']) {
    fireEvent.click(within(queue()).getByText(name));
    expect(within(detail()).getByText('Pull title 1')).toBeTruthy();
    expect(within(detail()).getByRole('link', { name: 'Open in city' })).toBeTruthy();
    expect(within(detail()).getByRole('button', { name: 'Snooze 1h' })).toBeTruthy();
    clean();
  }
  fireEvent.click(screen.getByRole('button', { name: 'Since last check-in' }));
  expect(await screen.findByText('Pull title 2')).toBeTruthy();
  clean();
  served = null;
  await poll();
  clean();
});

test('real data has no demo marker', async () => {
  await start(snapshot([session(1)]));
  expect(screen.queryByText(/DEMO/)).toBeNull();
  expect(
    within(detail())
      .getByRole('link', { name: /Open in Codex/ })
      .getAttribute('href'),
  ).toBe('codex://threads/thread-1');
  expect(
    within(detail()).getByRole('button', { name: 'Copy resume command' }),
  ).toBeTruthy();
});

test('the last snapshot stays when the service stops, and only changes are announced', async () => {
  await start(snapshot([session(1)]));
  const live = within(screen.getByRole('contentinfo')).getByRole('status');
  expect(live.textContent).toBe('Connected');
  served = null;
  await poll();
  expect(rows()).toEqual(['Agent 1']);
  expect(screen.getByRole('contentinfo').textContent).toContain(
    'Disconnected · last seen',
  );
  expect(live.textContent).toBe('Disconnected. Showing the last known sessions.');
});

test('without a first snapshot the queue says why it is empty', async () => {
  await start(null);
  expect(within(queue()).getByText('Offline · run npm start')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Show all sessions' })).toBeNull();
});

test('dismiss, restore and new activity use the shared preferences', async () => {
  await start(snapshot([session(1), session(2)]));
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss locally' }));
  expect(JSON.parse(localStorage.getItem(PREFERENCES_KEY)!)).toEqual({
    'Codex-1': { at, until: Number.MAX_SAFE_INTEGER },
  });
  expect(rows()).toEqual(['Agent 2']);
  expect(count('Hidden')).toBe('1');
  expect(document.activeElement?.textContent).toContain('Agent 2');
  fireEvent.click(filter('Hidden'));
  fireEvent.click(screen.getByRole('button', { name: 'Restore locally' }));
  expect(count('All sessions')).toBe('2');
  fireEvent.click(filter('All sessions'));
  fireEvent.click(screen.getByRole('button', { name: 'Snooze 1h' }));
  expect(count('Hidden')).toBe('1');
  served = snapshot([session(1, { at: at + 1000 }), session(2)]);
  await poll();
  expect(count('Hidden')).toBe('0');
});

test('blocked storage is reported and hides nothing', async () => {
  await start(snapshot([session(1)]));
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw Error('blocked');
  });
  fireEvent.click(screen.getByRole('button', { name: 'Snooze 1h' }));
  expect(screen.getByText('Browser storage unavailable')).toBeTruthy();
  expect(rows()).toEqual(['Agent 1']);
});

test('a deep link waits for the first snapshot and can reach a hidden session', async () => {
  localStorage.setItem(
    PREFERENCES_KEY,
    JSON.stringify({ 'Codex-2': { at, until: Number.MAX_SAFE_INTEGER } }),
  );
  await start(null, '#Codex-2');
  expect(location.hash).toBe('#Codex-2');
  served = snapshot([session(1), session(2), session(3)]);
  await poll();
  expect(filter('Hidden').getAttribute('aria-pressed')).toBe('true');
  expect(current()).toBe('Agent 2');
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: 'nothing like this' },
  });
  act(() => {
    location.hash = '#Codex-3';
  });
  await waitFor(() => expect(current()).toBe('Agent 3'));
  expect(filter('All sessions').getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByRole<HTMLInputElement>('searchbox').value).toBe('');
  fireEvent.click(screen.getByText('Agent 1'));
  expect(location.hash).toBe('#Codex-1');
});

test('a dead link is explained until something else is chosen', async () => {
  await start(snapshot([session(1), session(2)]), '#Codex-9');
  expect(screen.getByText(/linked session is no longer available/)).toBeTruthy();
  expect(location.hash).toBe('#Codex-9');
  fireEvent.click(within(queue()).getByText('Agent 2'));
  expect(screen.queryByText(/linked session is no longer available/)).toBeNull();
  expect(location.hash).toBe('#Codex-2');
});

test('the briefing opens from its link and leads back to a session', async () => {
  await start(snapshot([session(1), session(2, { state: 'decide' })]), '#briefing');
  expect(await screen.findByRole('button', { name: 'Mark as caught up' })).toBeTruthy();
  expect(screen.queryByRole('searchbox')).toBeNull();
  expect(location.hash).toBe('#briefing');
  fireEvent.click(screen.getAllByRole('button', { name: 'Agent 2' })[0]);
  expect(current()).toBe('Agent 2');
  expect(location.hash).toBe('#Codex-2');
  fireEvent.click(screen.getByRole('button', { name: 'Since last check-in' }));
  expect(location.hash).toBe('#briefing');
});

test('arrow keys move one roving selection and slash finds the search box', async () => {
  await start(snapshot([session(1), session(2), session(3)]));
  const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
  fireEvent.keyDown(document.body, { key: '/' });
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('searchbox')));
  expect(press('/')).toBe(true);
  press('ArrowDown');
  expect(document.activeElement?.textContent).toContain('Agent 1');
  press('ArrowDown');
  expect(current()).toBe('Agent 2');
  expect(document.activeElement?.textContent).toContain('Agent 2');
  expect(within(detail()).getByRole('heading', { name: 'Agent 2' })).toBeTruthy();
  press('End');
  press('ArrowDown');
  expect(current()).toBe('Agent 3');
  press('Home');
  expect(current()).toBe('Agent 1');
  expect(queue().querySelectorAll('[tabindex="0"]')).toHaveLength(1);
});

test('narrow screens show one pane and keep the selection both ways', async () => {
  narrowScreen();
  await start(snapshot([session(1), session(2)]));
  const pane = () => document.querySelector('[data-pane]')!.getAttribute('data-pane');
  expect(pane()).toBe('queue');
  fireEvent.click(screen.getByText('Agent 2'));
  expect(pane()).toBe('detail');
  expect(document.activeElement).toBe(detail());
  await poll();
  expect(pane()).toBe('detail');
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  expect(pane()).toBe('queue');
  expect(current()).toBe('Agent 2');
  expect(document.activeElement?.textContent).toContain('Agent 2');
  fireEvent.click(document.activeElement!);
  fireEvent.click(screen.getByRole('button', { name: '‹ Back to queue' }));
  expect(pane()).toBe('queue');
  // The open session leaving the queue must not swap the text being read.
  fireEvent.click(screen.getByRole('button', { name: /Agent 2/ }));
  served = snapshot([session(1)]);
  await poll();
  expect(pane()).toBe('queue');
});

test('polling keeps scroll positions and the selected reply draft', async () => {
  await start(snapshot([session(1), session(2)]));
  const draft = screen.getByRole<HTMLTextAreaElement>('textbox', { name: /Reply to/ });
  fireEvent.change(draft, { target: { value: 'Run tests' } });
  queue().scrollTop = 70;
  detail().scrollTop = 90;
  served = snapshot([session(1, { event: 'More' }), session(2)]);
  await poll();
  expect([queue().scrollTop, detail().scrollTop]).toEqual([70, 90]);
  expect(document.querySelector('textarea')).toBe(draft);
  expect(draft.value).toBe('Run tests');
  fireEvent.click(screen.getByText('Agent 2'));
  expect(detail().scrollTop).toBe(0);
});

test('the title bar names the window, links the other pages and controls the window', async () => {
  const { minimize, close } = await start(snapshot([session(1)]));
  const bar = within(screen.getByRole('banner'));
  expect(bar.getByRole('heading', { level: 1 }).textContent).toBe('Work desk');
  expect(bar.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
    '/',
    '/district.html',
    '/desk.html#briefing',
  ]);
  fireEvent.click(bar.getByRole('button', { name: 'Minimize Work desk' }));
  expect([minimize.mock.calls.length, close.mock.calls.length]).toEqual([1, 0]);
  fireEvent.click(bar.getByRole('button', { name: 'Close Work desk' }));
  expect([minimize.mock.calls.length, close.mock.calls.length]).toEqual([1, 1]);
});

test('a minimized Desk reads nothing, ignores page keys and leaves the address alone', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const desk = await start(snapshot([session(1), session(2)]), '#briefing');
    await desk.leave();
    vi.mocked(fetch).mockClear();
    await act(() => vi.advanceTimersByTimeAsync(65000));
    await poll();
    expect(fetch).not.toHaveBeenCalled();

    expect(fireEvent.keyDown(document.body, { key: '/' })).toBe(true);
    act(() => {
      location.hash = '#Codex-2';
    });
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(location.pathname + location.hash).toBe('/#Codex-2');
    expect(screen.getByRole('heading', { name: 'Since last check-in' })).toBeTruthy();

    await desk.restore('/desk.html');
    expect(vi.mocked(fetch).mock.calls.map(([path]) => path)).toContain(
      '/api/sessions?desk',
    );
    expect(location.pathname + location.hash).toBe('/desk.html#briefing');
  } finally {
    vi.useRealTimers();
  }
});

test('restoring brings back search, filter, selection, pane and scroll position', async () => {
  narrowScreen();
  const desk = await start(
    snapshot(
      [1, 2, 3].map((n) => session(n, { background: [{ id: 'c', name: 'x', at }] })),
    ),
  );
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'agent' } });
  fireEvent.click(filter('Working'));
  fireEvent.click(screen.getByText('Agent 2'));
  fireEvent.click(screen.getByRole('button', { name: '‹ Back to queue' }));
  queue().scrollTop = 40;
  // From the taskbar the address names nothing, and Back names what is already shown.
  for (const address of ['/desk.html', '/desk.html#Codex-2']) {
    await desk.leave();
    await desk.restore(address);
    expect(current()).toBe('Agent 2');
    expect(screen.getByRole<HTMLInputElement>('searchbox').value).toBe('agent');
    expect(filter('Working').getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('[data-pane]')!.getAttribute('data-pane')).toBe(
      'queue',
    );
    expect(queue().scrollTop).toBe(40);
    expect(location.pathname + location.hash).toBe('/desk.html#Codex-2');
  }
  expect(location.href + JSON.stringify({ ...localStorage })).not.toMatch(/agent/);
});

test('a link followed while minimized wins over the earlier selection', async () => {
  const desk = await start(snapshot([session(1), session(2)]));
  await desk.leave();
  await desk.restore('/desk.html#Codex-2');
  expect(current()).toBe('Agent 2');
  expect(location.hash).toBe('#Codex-2');

  await desk.leave();
  await desk.restore('/desk.html#briefing');
  expect(await screen.findByRole('button', { name: 'Mark as caught up' })).toBeTruthy();
  expect(location.hash).toBe('#briefing');
});

test('a link to the queue shows the list, from the briefing and on a narrow screen', async () => {
  narrowScreen();
  const desk = await start(snapshot([session(1), session(2)]), '#queue');
  expect(screen.queryByText(/linked session is no longer available/)).toBeNull();
  expect(location.hash).toBe('#Codex-1');
  fireEvent.click(screen.getByText('Agent 2'));
  const pane = () => document.querySelector('[data-pane]')!.getAttribute('data-pane');
  expect(pane()).toBe('detail');
  act(() => {
    location.hash = '#queue';
  });
  await waitFor(() => expect(pane()).toBe('queue'));
  expect(location.hash).toBe('#Codex-2');

  fireEvent.click(screen.getByRole('button', { name: 'Since last check-in' }));
  await desk.leave();
  await desk.restore('/desk.html#queue');
  expect([pane(), current()]).toEqual(['queue', 'Agent 2']);
  expect(location.hash).toBe('#Codex-2');
});

test('a session newer than the last poll is not declared missing', async () => {
  const desk = await start(snapshot([session(1)]));
  await desk.leave();
  let answer = () => {};
  const next = snapshot([session(1), session(9)]);
  const ready = new Promise<void>((resolve) => (answer = resolve));
  vi.mocked(fetch).mockImplementationOnce(async () => {
    await ready;
    return new Response(JSON.stringify(next));
  });
  await desk.restore('/desk.html#Codex-9');
  expect(screen.queryByText(/linked session is no longer available/)).toBeNull();
  expect(location.hash).toBe('#Codex-9');
  await act(async () => answer());
  expect(current()).toBe('Agent 9');
  expect(location.hash).toBe('#Codex-9');
});

test('dismissals made in the city show up when the Desk returns', async () => {
  const desk = await start(snapshot([session(1), session(2)]));
  await desk.leave();
  localStorage.setItem(
    PREFERENCES_KEY,
    JSON.stringify({ 'Codex-1': { at, until: Number.MAX_SAFE_INTEGER } }),
  );
  await desk.restore('/desk.html');
  expect(rows()).toEqual(['Agent 2']);
});

test('pins survive new activity, a snooze and a reload without storing session text', async () => {
  const decision = session(1, { state: 'decide', event: 'Use the west gate?' });
  await start(snapshot([decision]));
  expect(within(queue()).getByText(decision.event)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Pin for follow-up' }));
  expect(count('Pinned')).toBe('1');
  fireEvent.click(screen.getByRole('button', { name: 'Snooze 1h' }));
  expect(count('Pinned')).toBe('0');
  served = snapshot([{ ...decision, at: at + 1000, state: 'done', event: 'Opened.' }]);
  await poll();
  expect(count('Pinned')).toBe('1');
  expect(localStorage.getItem(PREFERENCES_KEY)).not.toMatch(/west gate|Agent 1|Opened/);
  cleanup();
  await start(served, '#briefing');
  expect(await screen.findByText('Opened.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Agent 1' }));
  fireEvent.click(filter('Pinned'));
  expect(rows()).toEqual(['Agent 1']);
  fireEvent.click(screen.getByRole('button', { name: 'Unpin' }));
  expect(count('Pinned')).toBe('0');
});

test('live output follows both providers independently and opens the chosen session', async () => {
  const one = session(1, { state: 'running', revision: 1 });
  const two = session(2, {
    id: 'Claude-2',
    provider: 'Claude',
    state: 'running',
    revision: 2,
  });
  const three = session(3, { id: 'Claude-3', provider: 'Claude', at: at + 100 });
  const hidden = session(4, { state: 'running', at: at + 200 });
  localStorage.setItem(
    PREFERENCES_KEY,
    JSON.stringify({ [hidden.id]: { at: hidden.at, until: Number.MAX_SAFE_INTEGER } }),
  );
  await start(snapshot([one, two, three, hidden]), '#live');
  const reads = () =>
    vi
      .mocked(fetch)
      .mock.calls.map(([path]) => String(path))
      .filter((p) => p.startsWith('/api/history'));
  expect(reads().sort()).toEqual(['/api/history/Claude-2', '/api/history/Codex-1']);
  expect(screen.getAllByRole('region', { name: 'Recent messages' })).toHaveLength(2);
  expect(screen.getAllByText('Working', { exact: true })).toHaveLength(2);
  served = snapshot([{ ...one, revision: 2 }, two, three]);
  await poll();
  expect(reads().slice(2)).toEqual(['/api/history/Codex-1']);
  fireEvent.change(screen.getByRole('combobox', { name: 'Claude Code session' }), {
    target: { value: three.id },
  });
  served = snapshot([one, { ...two, at: at + 200 }, three]);
  await poll();
  const claude = within(screen.getByRole('region', { name: 'Claude Code' }));
  expect(claude.getByRole('heading', { name: three.text })).toBeTruthy();
  fireEvent.click(claude.getByRole('button', { name: 'Open in queue →' }));
  expect(current()).toBe(three.text);
  fireEvent.click(screen.getByRole('button', { name: 'Live output' }));
  expect(location.hash).toBe('#live');
  expect(screen.getByRole('heading', { name: three.text })).toBeTruthy();
  served = null;
  await poll();
  expect(screen.getByText(/Disconnected · showing last activity/)).toBeTruthy();
});

test('expanding a live session holds it until Auto is selected again', async () => {
  const first = session(1, { state: 'running' });
  const next = session(2, { state: 'running', at: at + 100 });
  await start(snapshot([first]), '#live');
  fireEvent.click(screen.getByRole('button', { name: 'Expand ↗' }));
  served = snapshot([first, next]);
  await poll();
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(screen.getByRole('heading', { name: first.text })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Collapse' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Codex session' }), {
    target: { value: '' },
  });
  expect(screen.getByRole('heading', { name: next.text })).toBeTruthy();
});

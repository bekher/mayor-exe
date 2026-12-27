import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import type { Journal, Session, Snapshot } from '../../../shared/contracts.ts';
import { toViews } from '../../../shared/sessions.ts';
import type { City } from '../live/useCity.ts';
import { Briefing } from './Briefing.tsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const now = Date.UTC(2026, 0, 2, 8);
const pull = {
  url: 'https://github.com/example-org/app/pull/1',
  repository: 'example-org/app',
  number: 1,
  title: 'Shared PR',
  draft: false,
  review: 'required' as const,
  updatedAt: now,
  evidence: 'record' as const,
  match: 'Linked',
};
const session = (n: number): Session => ({
  id: 'Codex-' + n,
  thread: 't' + n,
  provider: 'Codex',
  i: 0,
  cwd: '/demo/app',
  text: 'Agent ' + n,
  state: 'decide',
  reason: 'Approval requested',
  event: '',
  at: now,
  pulls: [pull],
});
const snapshot: Snapshot = {
  version: 1,
  scannedAt: now,
  sessions: [session(1), session(2)],
  warnings: [],
  providers: [],
  demo: false,
  districts: [{ name: 'Studio', monitored: true }],
  pullStatus: { state: 'ok', message: '', checkedAt: now, open: 1 },
};
const city: City = {
  snapshot,
  sessions: toViews(snapshot, {}, now),
  now,
  connected: true,
  status: '',
  hide: () => true,
  restore: () => true,
  pin: () => true,
};
const journal: Journal = {
  available: true,
  checkpoint: null,
  since: now - 864e5,
  scannedAt: now - 5,
  events: [],
  gaps: [],
  retentionDays: 14,
};

function serve(reply: (path: string, init?: RequestInit) => unknown) {
  const fetch = vi.fn(async (path: string, init?: RequestInit) => {
    const body = reply(path, init);
    return new Response(JSON.stringify(body ?? null), { status: body ? 200 : 503 });
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}
const posts = (fetch: ReturnType<typeof serve>) =>
  fetch.mock.calls.filter(([, init]) => init?.method === 'POST');

test('opening is read-only and each item leads to its agents', async () => {
  const fetch = serve(() => journal);
  const open = vi.fn();
  render(<Briefing city={city} onOpen={open} />);
  expect(await screen.findByText(/2 agents may need your input/)).toBeTruthy();
  expect(screen.getByText(/No check-in yet/)).toBeTruthy();
  const link = screen.getAllByRole('link', { name: /Shared PR/ });
  expect(link).toHaveLength(1);
  expect(link[0].getAttribute('rel')).toBe('noopener noreferrer');
  fireEvent.click(screen.getAllByRole('button', { name: 'Agent 2' })[0]);
  expect(open).toHaveBeenCalledWith('Codex-2');
  expect(posts(fetch)).toEqual([]);
});

test('the report is read again when GitHub answers or fails', async () => {
  const at = (pullStatus: Snapshot['pullStatus']): City => ({
    ...city,
    snapshot: { ...snapshot, pullStatus },
  });
  const checking = {
    state: 'checking' as const,
    message: 'Checking GitHub…',
    checkedAt: null,
    open: null,
  };
  let answered = false;
  serve(() => ({
    ...journal,
    events: answered
      ? [
          {
            kind: 'pr-closed',
            at: now - 9,
            title: 'Closed PR',
            reason: 'No longer open',
            url: pull.url,
          },
        ]
      : [],
  }));
  const { rerender } = render(<Briefing city={at(checking)} onOpen={() => {}} />);
  expect(await screen.findByText('Nothing recorded in this period.')).toBeTruthy();
  expect(screen.getByText(/Pull requests unknown/)).toBeTruthy();
  answered = true;
  rerender(<Briefing city={city} onOpen={() => {}} />);
  expect(await screen.findByText(/Closed PR/)).toBeTruthy();
  answered = false;
  rerender(
    <Briefing
      city={at({ ...checking, state: 'unavailable', message: 'PRs unavailable' })}
      onOpen={() => {}}
    />,
  );
  await waitFor(() => expect(screen.queryByText(/Closed PR/)).toBeNull());
});

test('checking in sends the displayed scan time once', async () => {
  let checkpoint: number | null = null;
  const fetch = serve((_, init) => {
    if (init?.method === 'POST') {
      checkpoint = JSON.parse(String(init.body)).at;
      return { checkpoint };
    }
    return { ...journal, checkpoint };
  });
  render(<Briefing city={city} onOpen={() => {}} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Mark as caught up' }));
  await screen.findByText(/Checked in/);
  expect(posts(fetch)).toHaveLength(1);
  expect(checkpoint).toBe(journal.scannedAt);
  await waitFor(() => expect(screen.queryByText(/No check-in yet/)).toBeNull());
});

test('a check-in whose answer was lost counts once the journal has it', async () => {
  let checkpoint: number | null = null;
  const fetch = serve((_, init) => {
    if (init?.method !== 'POST') return { ...journal, checkpoint };
    checkpoint = journal.scannedAt;
    return null;
  });
  render(<Briefing city={city} onOpen={() => {}} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Mark as caught up' }));
  expect(await screen.findByText(/Checked in/)).toBeTruthy();
  expect(screen.queryByText(/could not be confirmed/)).toBeNull();
  expect(posts(fetch)).toHaveLength(1);
});

test('a rejected check-in keeps the earlier one and can be repeated', async () => {
  const checkpoint = now - 2 * 3600000;
  serve((_, init) => (init?.method === 'POST' ? null : { ...journal, checkpoint }));
  render(<Briefing city={city} onOpen={() => {}} />);
  const button = await screen.findByRole('button', { name: 'Mark as caught up' });
  fireEvent.click(button);
  const status = await screen.findByText(/could not be confirmed.*Trying again is safe/);
  expect(status.textContent).not.toMatch(/not saved|nothing changed/i);
  expect(screen.getByText(/ · 2h ago$/)).toBeTruthy();
  expect(button.hasAttribute('disabled')).toBe(false);
});

test('an unreachable journal after a check-in still shows the last known one', async () => {
  let reachable = true;
  const checkpoint = now - 2 * 3600000;
  const fetch = serve((_, init) => {
    if (init?.method === 'POST') reachable = false;
    return reachable ? { ...journal, checkpoint } : null;
  });
  render(<Briefing city={city} onOpen={() => {}} />);
  const button = await screen.findByRole('button', { name: 'Mark as caught up' });
  fireEvent.click(button);
  expect(await screen.findByText(/could not be confirmed/)).toBeTruthy();
  expect(screen.getByText(/history unavailable · last known .* · 2h ago/)).toBeTruthy();
  expect(screen.getByText('Unknown.')).toBeTruthy();
  // Repeating sends the same time, which the service accepts any number of times.
  await waitFor(() => expect(button.hasAttribute('disabled')).toBe(false));
  fireEvent.click(button);
  await waitFor(() => expect(posts(fetch)).toHaveLength(2));
  expect(new Set(posts(fetch).map(([, init]) => init!.body)).size).toBe(1);
});

test('demo PRs are named but never linked', async () => {
  const closed = {
    kind: 'pr-closed' as const,
    at: now,
    title: 'Closed PR',
    reason: 'no longer open',
    url: pull.url + '1',
  };
  serve(() => ({ ...journal, events: [closed] }));
  const { container } = render(
    <Briefing
      city={{ ...city, snapshot: { ...snapshot, demo: true } }}
      onOpen={() => {}}
    />,
  );
  expect(await screen.findByText('Shared PR')).toBeTruthy();
  expect(screen.getByText('Closed PR')).toBeTruthy();
  expect(container.querySelector('a')).toBeNull();
  expect(screen.getByRole('button', { name: 'Mark as caught up' })).toBeTruthy();
});

test('an unreadable journal is unknown, not empty', async () => {
  serve(() => null);
  render(<Briefing city={city} onOpen={() => {}} />);
  expect(await screen.findByText('Unknown.')).toBeTruthy();
  expect(screen.getByText(/Changes unknown/)).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Mark as caught up' }).hasAttribute('disabled'),
  ).toBe(true);
});

test('Dot preview is a frozen, editable selection of visible pins and never sent', async () => {
  const fetch = serve(() => journal);
  const writeText = vi.fn(async (_: string) => {});
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  const sessions = [
    {
      ...city.sessions[0],
      pinned: true,
      event: 'Use <tag> here?',
      replyToken: 'private-token',
    },
    { ...city.sessions[1], pinned: true, hidden: true, event: 'Do not include' },
    { ...city.sessions[1], id: 'other', event: 'Not pinned' },
  ];
  const show = (sessions: City['sessions']) => (
    <Briefing city={{ ...city, sessions }} onOpen={() => {}} />
  );
  const { rerender } = render(show(sessions));
  fireEvent.click(await screen.findByRole('button', { name: 'Prepare for Dot' }));
  expect(writeText).not.toHaveBeenCalled();
  const input = screen.getByRole<HTMLTextAreaElement>('textbox', {
    name: 'Handoff draft',
  });
  const before = input.value;
  expect(before).toContain('Use <tag> here?');
  expect(before).not.toMatch(/Do not include|Not pinned|private-token|demo\/app|Codex-1/);
  rerender(show(city.sessions));
  expect(input.value).toBe(before);
  fireEvent.change(input, { target: { value: 'Reviewed draft' } });
  fireEvent.click(screen.getByRole('button', { name: 'Copy draft' }));
  await screen.findByText(/Copied\. Paste/);
  expect(writeText).toHaveBeenCalledWith('Reviewed draft');
  expect(posts(fetch)).toEqual([]);
});

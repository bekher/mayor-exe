import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { ReplyStatus } from '../../../shared/contracts.ts';
import type { SessionView } from '../../../shared/sessions.ts';
import type { City } from '../live/useCity.ts';
import { Inspector } from './Inspector.tsx';

const city: City = {
  snapshot: null,
  sessions: [],
  now: 120000,
  connected: true,
  status: '',
  hide: () => true,
  restore: () => true,
  pin: () => true,
};
const session = (id: string, extra: Partial<SessionView> = {}): SessionView => ({
  id,
  thread: 'thread-1',
  provider: 'Codex',
  i: 0,
  cwd: "/demo/it's",
  text: 'Survey the harbor',
  state: 'decide',
  reason: 'Approval requested',
  event: '',
  at: 60000,
  replyToken: 'token-' + id,
  project: 'Studio',
  label: "it's · read-1",
  hidden: false,
  ...extra,
});
const show = (t: SessionView) => (
  <Inspector session={t} now={city.now} city={city} replies />
);

let replies: {
  body: { id: string; token: string; message: string };
  answer(status?: ReplyStatus): Promise<void>;
}[];
beforeEach(() => {
  replies = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((path: string, init?: RequestInit) =>
      path !== '/api/reply'
        ? Promise.resolve(new Response('{"entries":[],"earlier":false}'))
        : new Promise<Response>((resolve, reject) => {
            replies.push({
              body: JSON.parse(String(init!.body)),
              answer: (status) =>
                act(async () => {
                  status
                    ? resolve(new Response(JSON.stringify({ status })))
                    : reject(Error('lost'));
                }),
            });
          }),
    ),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const input = () => screen.getByRole<HTMLTextAreaElement>('textbox');
const send = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Send' });
const type = (value: string) => fireEvent.change(input(), { target: { value } });

test('shows active and quiet tasks, evidence and project navigation, read-only by default', async () => {
  const onProject = vi.fn();
  render(
    <Inspector
      session={session('a', {
        background: [{ id: '1', name: 'Count boats', at: 60000, tool: 'Read' }],
        quietTasks: [{ id: '2', name: 'Old survey', at: 0 }],
      })}
      now={city.now}
      city={city}
      onProject={onProject}
    />,
  );
  await act(async () => {});
  expect(screen.getByText('▶ 1 background agent')).toBeTruthy();
  expect(screen.getByText('Last tool · Read · 1m ago')).toBeTruthy();
  expect(
    screen.getByText('1 quiet background task · unfinished, no recent activity'),
  ).toBeTruthy();
  expect(screen.getByText('Approval requested')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '‹ Studio' }));
  expect(onProject).toHaveBeenCalled();
  expect(screen.getByRole('link', { name: /Open in Codex/ }).getAttribute('href')).toBe(
    'codex://threads/thread-1',
  );
  expect(screen.queryByRole('textbox')).toBeNull();
});

test('the resume command is copied, or shown when the clipboard is blocked', async () => {
  const writeText = vi.fn(async (_: string) => {});
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  render(show(session('copy')));
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Copy resume command' }));
  });
  const command = "cd -- '/demo/it'\\''s' && codex resume thread-1";
  expect(writeText).toHaveBeenCalledWith(command);
  writeText.mockRejectedValue(Error('blocked'));
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Copied' }));
  });
  expect(screen.getByText(command)).toBeTruthy();
});

test('Enter writes a line, Cmd or Ctrl+Enter sends once', async () => {
  render(show(session('keys')));
  expect(send().disabled).toBe(true);
  expect(input().maxLength).toBe(8000);
  type('  Go on  ');
  expect(fireEvent.keyDown(input(), { key: 'Enter' })).toBe(true);
  fireEvent.keyDown(input(), { key: 'Enter', metaKey: true, repeat: true });
  fireEvent.keyDown(input(), { key: 'Enter', metaKey: true, isComposing: true });
  expect(replies).toHaveLength(0);
  fireEvent.keyDown(input(), { key: 'Enter', ctrlKey: true });
  fireEvent.keyDown(input(), { key: 'Enter', metaKey: true });
  fireEvent.click(send());
  expect(replies.map((r) => r.body)).toEqual([
    { id: 'keys', token: 'token-keys', message: 'Go on' },
  ]);
  expect(input().readOnly).toBe(true);
  expect(screen.getByText('Sending…')).toBeTruthy();
  await replies[0].answer('queued');
  expect(input().value).toBe('');
  expect(
    screen.getByText('Queued in Codex. Check the thread for progress.'),
  ).toBeTruthy();
});

test('an uncertain delivery keeps the draft and never retries', async () => {
  render(show(session('lost')));
  type('Ship it');
  fireEvent.click(send());
  await replies[0].answer();
  expect(input().value).toBe('Ship it');
  expect(
    screen.getByText('Delivery uncertain. Check the conversation before sending again.'),
  ).toBeTruthy();
  expect(replies).toHaveLength(1);
  type('Ship it now');
  expect(screen.queryByText(/Delivery uncertain/)).toBeNull();
});

test('drafts and a pending send belong to their session', async () => {
  const { rerender, unmount } = render(show(session('one')));
  type('For one');
  fireEvent.click(send());
  rerender(show(session('two')));
  expect(input().value).toBe('');
  type('For two');
  await replies[0].answer('unavailable');
  expect(input().value).toBe('For two');
  unmount();
  render(show(session('one')));
  expect(input().value).toBe('For one');
  expect(input().readOnly).toBe(false);
  expect(
    screen.getByText(
      'Session connection changed. Check the destination before retrying.',
    ),
  ).toBeTruthy();
});

test.each(['simulated', 'queued', undefined] as const)(
  'a demo reply never claims a delivery when the service answers %s',
  async (answer) => {
    const demo: City = {
      ...city,
      snapshot: {
        version: 1,
        scannedAt: 1,
        sessions: [],
        warnings: [],
        districts: [],
        providers: [],
        demo: true,
      },
    };
    // A Claude session without Remote Control, which could not get a real reply.
    const { container } = render(
      <Inspector
        session={session('demo-' + answer, { provider: 'Claude', replyToken: undefined })}
        now={city.now}
        city={demo}
        replies
      />,
    );
    await act(async () => {});
    const clean = () =>
      expect(container.textContent).not.toMatch(
        /Queued|queue and try|Remote Control|accepted|uncertain|resume/,
      );
    expect(
      screen.getByText('Demo · replies are simulated and reach no agent'),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
    clean();
    type('Go on');
    fireEvent.click(screen.getByRole('button', { name: 'Simulate' }));
    clean();
    await replies[0].answer(answer);
    expect(screen.getByText('Simulated. Nothing was sent to an agent.')).toBeTruthy();
    expect(input().value).toBe('');
    clean();
  },
);

test('without a reply token the draft can be written but not sent', () => {
  render(show(session('closed', { provider: 'Claude', replyToken: undefined })));
  type('Later');
  expect(send().disabled).toBe(true);
  fireEvent.keyDown(input(), { key: 'Enter', metaKey: true });
  expect(replies).toHaveLength(0);
  expect(
    screen.getByText('Enable Remote Control in the open Claude session to reply.'),
  ).toBeTruthy();
});

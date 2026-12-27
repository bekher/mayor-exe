import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { History } from '../../../shared/contracts.ts';
import type { SessionView } from '../../../shared/sessions.ts';
import { renderInWindow } from '../ui/testWindow.tsx';
import { Reader } from './Reader.tsx';

const session = (n: number, revision: number): SessionView => ({
  id: 'Claude-' + n,
  thread: 't' + n,
  provider: 'Claude',
  i: 0,
  cwd: '/demo/app',
  text: 'Agent',
  state: 'done',
  reason: '',
  event: 'Latest signal',
  at: 1,
  revision,
  project: 'Studio',
  label: 'app',
  hidden: false,
});
const history = (...html: string[]): History => ({
  earlier: false,
  entries: html.map((text, at) => ({
    role: 'assistant',
    at,
    html: '<p>' + text + '</p>',
  })),
});

/** Unanswered history requests, oldest first. */
let requests: { path: string; answer(history?: History): Promise<void> }[];
beforeEach(() => {
  requests = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(
      (path: string) =>
        new Promise<Response>((resolve, reject) => {
          requests.push({
            path,
            answer: (next) =>
              act(async () => {
                next
                  ? resolve(new Response(JSON.stringify(next)))
                  : reject(Error('offline'));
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
const log = () => screen.getByRole('region', { name: 'Recent messages' });
function size(scrollHeight: number, clientHeight: number) {
  Object.defineProperties(log(), {
    scrollHeight: { value: scrollHeight, configurable: true },
    clientHeight: { value: clientHeight, configurable: true },
  });
}

test('messages, grouped tools and the shortened notice', async () => {
  render(<Reader session={session(1, 1)} />);
  expect(log().textContent).toBe('Loading recent messages…');
  await requests[0].answer({
    earlier: true,
    entries: [
      { role: 'user', at: 1, html: '<p>Hello</p>' },
      { role: 'tool', at: 2, count: 3, names: ['Bash', 'Read'] },
      { role: 'assistant', at: 3, html: '<p><strong>Done</strong></p>' },
    ],
  });
  expect(log().textContent).toContain('Showing the most recent conversation only.');
  expect(log().textContent).toContain('3 tool calls · Bash, Read');
  expect(log().textContent).toContain('You · ');
  expect(log().querySelector('strong')?.textContent).toBe('Done');
});

test('history is read once per revision and a late older answer is ignored', async () => {
  const { rerender } = render(<Reader session={session(1, 1)} />);
  rerender(<Reader session={session(1, 1)} />);
  expect(requests).toHaveLength(1);
  rerender(<Reader session={session(1, 2)} />);
  expect(requests).toHaveLength(2);
  await requests[1].answer(history('new'));
  await requests[0].answer(history('old'));
  expect(log().textContent).toContain('new');
  expect(log().textContent).not.toContain('old');
});

test('an answer for the previous session never appears under the next one', async () => {
  const { rerender } = render(<Reader session={session(1, 1)} />);
  rerender(<Reader session={session(2, 1)} />);
  await requests[0].answer(history('first session'));
  expect(log().textContent).toBe('Loading recent messages…');
});

test('a failure keeps loaded messages and the next poll retries', async () => {
  const { rerender } = render(<Reader session={session(1, 1)} />);
  await requests[0].answer();
  expect(screen.getByRole('status').textContent).toBe(
    'History unavailable. Latest signal',
  );
  rerender(<Reader session={session(1, 1)} />);
  expect(requests).toHaveLength(2);
  await requests[1].answer(history('kept'));
  expect(screen.getByRole('status').textContent).toBe('');
  const node = log().querySelector('p');
  rerender(<Reader session={session(1, 2)} />);
  await requests[2].answer();
  expect(screen.getByRole('status').textContent).toContain('History unavailable');
  expect(log().textContent).toContain('kept');
  // The same node, so a text selection survives.
  expect(log().querySelector('p')).toBe(node);
});

test('new messages follow the bottom only when the reader was there', async () => {
  const { rerender } = render(<Reader session={session(1, 1)} />);
  await requests[0].answer(history('one'));
  size(1000, 200);
  log().scrollTop = 300;
  rerender(<Reader session={session(1, 2)} />);
  await requests[1].answer(history('one', 'two'));
  expect(log().scrollTop).toBe(300);
  expect(screen.getByRole('button', { name: 'New output ↓' })).toBeTruthy();
  log().scrollTop = 790;
  rerender(<Reader session={session(1, 3)} />);
  await requests[2].answer(history('one', 'two', 'three'));
  expect(log().scrollTop).toBe(1000);
  log().scrollTop = 0;
  fireEvent.click(screen.getByRole('button', { name: 'Latest ↓' }));
  expect(log().scrollTop).toBe(1000);
});

test('expanding keeps the message being read in place, and Escape collapses', async () => {
  render(<Reader session={session(1, 1)} />);
  await requests[0].answer(history('one', 'two'));
  size(1000, 200);
  log().scrollTop = 300;
  let shift = 40;
  const rect = (top: number) => ({ top, bottom: top + 100 }) as DOMRect;
  log().getBoundingClientRect = () => rect(0);
  log().children[0].getBoundingClientRect = () => rect(-200);
  // Wrapping changes with the width, which moves the message by 25px here.
  log().children[1].getBoundingClientRect = () =>
    rect(document.querySelector('[data-wide=true]') ? shift + 25 : shift);
  fireEvent.click(screen.getByRole('button', { name: 'Expand ↗' }));
  expect(screen.getByRole('dialog', { name: 'Conversation' })).toBeTruthy();
  expect(log().scrollTop).toBe(325);
  const outside = vi.fn();
  document.body.addEventListener('keydown', outside);
  fireEvent.keyDown(document.body, { key: 'n' });
  fireEvent.keyDown(document.body, { key: 'Escape' });
  document.body.removeEventListener('keydown', outside);
  expect(outside).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(log().scrollTop).toBe(300);
  size(1000, 200);
  log().scrollTop = 800;
  fireEvent.click(screen.getByRole('button', { name: 'Expand ↗' }));
  expect(log().scrollTop).toBe(1000);
});

test('the expanded conversation keeps Tab inside and closes from its title bar', async () => {
  render(<Reader session={session(1, 1)} />);
  await requests[0].answer(history('one'));
  expect(screen.queryByRole('button', { name: /^Close/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Expand ↗' }));

  const latest = screen.getByRole('button', { name: 'Latest ↓' });
  log().focus();
  fireEvent.keyDown(log(), { key: 'Tab' });
  expect(document.activeElement).toBe(latest);
  fireEvent.keyDown(latest, { key: 'Tab', shiftKey: true });
  expect(document.activeElement).toBe(log());

  fireEvent.click(screen.getByRole('button', { name: 'Close expanded conversation' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Expand ↗' }));
});

test('an expanded conversation in a minimized window lets keys through', async () => {
  const { leave, restore } = renderInWindow(<Reader session={session(1, 1)} />);
  await requests[0].answer(history('one'));
  fireEvent.click(screen.getByRole('button', { name: 'Expand ↗' }));
  const outside = vi.fn();
  document.body.addEventListener('keydown', outside);

  await leave();
  fireEvent.keyDown(document.body, { key: 'Escape' });
  expect(outside).toHaveBeenCalledOnce();
  expect(document.querySelector('[data-wide=true]')).toBeTruthy();

  await restore('/');
  fireEvent.keyDown(document.body, { key: 'Escape' });
  document.body.removeEventListener('keydown', outside);
  expect(outside).toHaveBeenCalledOnce();
  expect(document.querySelector('[data-wide=true]')).toBeNull();
});

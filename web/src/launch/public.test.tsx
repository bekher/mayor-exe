import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CityMap } from '../city/CityMap.tsx';
import { REPOSITORY } from './GetLink.tsx';
import { greeting } from './greeting.ts';
import {
  boot,
  card,
  follow,
  installCity,
  isInert,
  load,
  map,
  poll,
  polls,
  press,
  removeCity,
  service,
  session,
  settle,
  snapshot,
  welcome,
} from './testCity.tsx';

// The public demo. Its data comes from the same stand-in service as in the other tests.
vi.mock('../live/edition.ts', () => ({
  PUBLIC_DEMO: true,
  voice: undefined,
  PREFERENCES_KEY: 'mayor-exe-public-demo-snoozes-v1',
}));
vi.mock('./boot/Boot.tsx', () => ({
  Boot: ({ onDone, subtitle }: { onDone(): void; subtitle?: string }) => (
    <section aria-label="Boot">
      {subtitle}
      <button onClick={onDone}>Skip</button>
    </section>
  ),
}));
vi.mock('../district/renderer/renderer.ts', () => ({
  DistrictRenderer: class {
    constructor() {
      throw Error('No WebGL');
    }
  },
}));

beforeEach(() => {
  installCity();
  service.answer = snapshot({ demo: true });
});
afterEach(removeCity);

/** In the view in front. The others stay on the page, but are inert. */
const getLinks = () =>
  screen
    .getAllByRole('link', { name: 'Get mayor.exe' })
    .filter((link) => !link.closest('[inert]'));
const numbers = () =>
  [...welcome()!.querySelectorAll('dd')].map((number) => number.textContent);
const remark = () => within(welcome()!).getByRole('status').textContent;
/** What the map itself says about the open sessions and those that need the mayor. */
const onMap = () =>
  ['#crew', '#next'].map((id) => /\d+/.exec(map()!.querySelector(id)!.textContent)?.[0]);

test('the demo boots once and welcomes with plain words about what it is', async () => {
  await load();
  expect(boot()!.textContent).toContain('fictional');
  expect(isInert()).toBe(true);
  await press('Skip');
  expect(boot()).toBeNull();
  expect(isInert()).toBe(false);
  // The window itself, so that Enter presses nothing.
  expect(document.activeElement).toBe(welcome());
  expect(numbers()).toEqual(['3', '2', '1', '1']);
  expect(remark()).toBe('');
  const text = welcome()!.textContent;
  expect(text).toContain('DEMO · fictional data');
  expect(text).toContain('This city and its agents are fictional');
  expect(text).toContain('nothing you do here leaves your browser');
  expect(text).not.toMatch(/\.env|npm|service/);
  const link = within(welcome()!).getByRole('link', { name: 'Get mayor.exe' });
  expect(['href', 'target', 'rel'].map((name) => link.getAttribute(name))).toEqual([
    REPOSITORY,
    '_blank',
    'noopener noreferrer',
  ]);
  await load();
  expect([boot(), welcome()]).toEqual([null, null]);
});

test('the welcome shows the numbers of the map, from the same poll', async () => {
  vi.useFakeTimers();
  await load();
  await press('Skip');
  const agree = () => expect([numbers()[0], numbers()[3]]).toEqual(onMap());
  expect(onMap()).toEqual(['3', '1']);
  agree();

  service.answer = snapshot({
    demo: true,
    sessions: [
      session(1, { state: 'failed' }),
      session(2, { state: 'quiet', i: 1 }),
      session(3, { state: 'decide', i: 2 }),
      session(4, { state: 'running', i: 2 }),
    ],
  });
  await poll();
  expect(polls()).toBe(2);
  expect(numbers()).toEqual(['4', '3', '1', '3']);
  agree();

  // Dismissing someone on the map counts at once, without another poll.
  fireEvent.click(screen.getByRole('button', { name: /^Codex · Agent 2/ }));
  await press('Dismiss locally');
  expect(polls()).toBe(2);
  expect(numbers()).toEqual(['3', '2', '1', '2']);
  agree();
});

test('the map reports its numbers only when they have changed', async () => {
  vi.useFakeTimers();
  const onCounts = vi.fn();
  render(<CityMap active taskbar={null} onCounts={onCounts} />);
  await settle();
  const first = { open: 3, districts: 2, working: 1, needsYou: 1 };
  expect(onCounts.mock.calls).toEqual([[first]]);

  // Another text redraws the map, and so does opening someone.
  const { sessions } = snapshot();
  service.answer = snapshot({ sessions: sessions.map((t) => ({ ...t, text: 'New' })) });
  await poll();
  expect(screen.getAllByRole('button', { name: /^Codex · New/ })).toHaveLength(3);
  fireEvent.click(document.querySelector('#next')!);
  expect(onCounts).toHaveBeenCalledTimes(1);

  service.answer = snapshot({ sessions: [session(1)] });
  await poll();
  const last = { open: 1, districts: 1, working: 0, needsYou: 0 };
  expect(onCounts.mock.calls).toEqual([[first], [last]]);
});

test('the welcome is honest about what it does not know', async () => {
  vi.useFakeTimers();
  let fail = () => {};
  vi.mocked(fetch).mockImplementationOnce(
    () => new Promise((_, reject) => (fail = () => reject(Error('offline')))),
  );
  await load();
  await press('Skip');
  expect(numbers()).toEqual(['–', '–', '–', '–']);
  expect(remark()).toBe('Opening the city…');

  fail();
  await settle();
  expect(numbers()).toEqual(['–', '–', '–', '–']);
  // No advice about a server.
  expect(remark()).toBe('The demo could not start. Reload the page to try again.');
  expect(document.querySelector('#clock')!.textContent).not.toContain('npm');

  service.answer = snapshot({ demo: true, sessions: [] });
  await poll();
  expect(numbers()).toEqual(['0', '0', '0', '0']);
  expect(remark()).toBe('');

  // The last known numbers stay, as on the map.
  service.answer = null;
  await poll();
  expect(numbers()).toEqual(['0', '0', '0', '0']);
  expect(remark()).toBe('');
});

test('a direct link never boots, also not on the way to the map', async () => {
  await load('/desk.html');
  expect(boot()).toBeNull();
  await follow('City map');
  expect(location.pathname).toBe('/');
  expect([boot(), welcome()]).toEqual([null, null]);
  sessionStorage.clear();
  await load('/#Codex-1');
  expect([boot(), welcome()]).toEqual([null, null]);
});

test('Escape closes only the welcome, and a click in it does not reach the map', async () => {
  await load();
  await press('Skip');
  // The map around the welcome works.
  fireEvent.click(screen.getByRole('button', { name: /^Codex · Agent 3/ }));
  const inspector = document.querySelector<HTMLElement>('#panel')!;
  expect(inspector.hidden).toBe(false);
  fireEvent.click(welcome()!);
  expect(inspector.querySelector('h2')!.textContent).toBe('Agent 3');

  expect(fireEvent.keyDown(document.body, { key: 'Escape' })).toBe(false);
  await settle();
  expect(welcome()).toBeNull();
  expect(inspector.querySelector('h2')!.textContent).toBe('Agent 3');
  // The next one belongs to the map again.
  fireEvent.keyDown(document.body, { key: 'Escape' });
  expect(inspector.querySelector('h2')!.textContent).toBe('Project 0');
});

test('Escape in the reply box or in Help leaves the welcome open', async () => {
  await load();
  await press('Skip');
  fireEvent.click(screen.getByRole('button', { name: /^Codex · Agent 3/ }));
  expect(fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' })).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'City help' }));
  // Prevented, it would no longer close the dialog.
  expect(fireEvent.keyDown(document.body, { key: 'Escape' })).toBe(true);
  expect(welcome()).toBeTruthy();
});

test('opening a window leaves the welcome behind', async () => {
  await load();
  await press('Skip');
  await follow('Work desk');
  expect(welcome()).toBeNull();
  await press('Minimize Work desk');
  expect(welcome()).toBeNull();
});

test('Help replays the boot, which leads to the welcome and the tour again', async () => {
  await load();
  await press('Skip');
  await press('Close welcome');
  expect(welcome()).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'City help' }));
  await press('Replay the boot');
  expect(document.querySelector('dialog')!.open).toBe(false);
  expect([!!boot(), isInert()]).toEqual([true, true]);
  await press('Skip');
  expect(numbers()).toEqual(['3', '2', '1', '1']);
  await press('Show me around');
  expect([welcome(), !!card()]).toEqual([null, true]);
  expect(document.activeElement).toBe(card());
});

test('the greeting follows the clock', () => {
  expect([4, 5, 11, 12, 17, 18, 21, 22].map(greeting)).toEqual([
    'Up late, Mayor.',
    'Good morning, Mayor.',
    'Good morning, Mayor.',
    'Good afternoon, Mayor.',
    'Good afternoon, Mayor.',
    'Good evening, Mayor.',
    'Good evening, Mayor.',
    'Up late, Mayor.',
  ]);
});

test('every view links to the real thing', async () => {
  await load();
  await press('Skip');
  await press('Leave me to it');
  expect(document.activeElement).toBe(map()!.parentElement);
  expect(getLinks().map((link) => !!link.closest('.city header'))).toEqual([true]);
  // The navigation of the map keeps its three links.
  expect(document.querySelectorAll('header nav a')).toHaveLength(3);
  await follow('Work desk');
  await screen.findByRole('searchbox');
  expect(getLinks()).toHaveLength(1);
  await follow('3D district', 1);
  await screen.findByRole('alert');
  expect(getLinks()).toHaveLength(1);
});

test('Help claims no local agents and links the licences', async () => {
  await load();
  await press('Skip');
  const dialog = within(document.querySelector('dialog')!);
  const text = document.querySelector('dialog')!.textContent;
  expect(text).toContain('A city of fictional agents');
  expect(text).not.toMatch(/local|Monitored|Send /i);
  expect(
    dialog
      .getAllByRole('link', { hidden: true })
      .map((link) => link.getAttribute('href')),
  ).toEqual(['/LICENSE.txt', '/THIRD_PARTY_NOTICES.txt']);
  expect(dialog.getByText('Replay the boot')).toBeTruthy();
});

test('the tour recognises a simulated reply and a check-in', async () => {
  await load();
  await press('Skip');
  await press('Show me around');
  const says = (text: string) =>
    waitFor(() => expect(card()!.textContent).toContain(text));
  await press('Next');
  fireEvent.click(document.querySelector('#next')!);
  await says('Step 3 of 9');
  await says('The answer is scripted and stays here.');
  // The tour has pressed nothing so far.
  expect(service.commands).toEqual([]);

  const input = document.querySelector<HTMLTextAreaElement>('#panel textarea')!;
  input.value = 'Take the blue one';
  fireEvent.input(input);
  await press('Simulate');
  await says('✓ Done');

  for (let i = 0; i < 4; i++) await press('Next');
  await says('Step 7 of 9');
  fireEvent.click(await screen.findByRole('button', { name: 'Mark as caught up' }));
  await says('✓ Done');
});

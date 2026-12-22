import { fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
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
  snapshot,
  welcome,
} from './testCity.tsx';

// The local editions: `npm start` without a stamp, `npm run launch` with one.
vi.mock('./boot/Boot.tsx', () => ({
  Boot: ({ onDone, subtitle }: { onDone(): void; subtitle?: string }) => (
    <section aria-label="Boot">
      {subtitle}
      <button onClick={onDone}>Skip</button>
    </section>
  ),
}));

beforeEach(installCity);
afterEach(removeCity);

async function launch(address = '/', stamp = '1') {
  document.documentElement.dataset.launch = stamp;
  await load(address);
}
const crew = () => document.querySelector('#crew')!.textContent;

test('a plain start has no boot screen, no welcome and writes nothing', async () => {
  await load();
  expect([boot(), welcome(), card()]).toEqual([null, null, null]);
  expect(isInert()).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'City help' }));
  expect(screen.queryByRole('button', { name: 'Replay the boot' })).toBeNull();
  await press('Show me around');
  expect(card()).toBeTruthy();
  expect(localStorage.length + sessionStorage.length).toBe(0);
  expect(screen.queryByRole('link', { name: 'Get mayor.exe' })).toBeNull();
});

test('the map loads inert below the boot screen, and Skip goes straight to it', async () => {
  vi.useFakeTimers();
  await launch();
  expect(boot()!.textContent).toBe('Skip');
  expect(isInert()).toBe(true);
  expect(crew()).toBe('3 agents');

  await press('Skip');
  expect([boot(), welcome(), card()]).toEqual([null, null, null]);
  expect(isInert()).toBe(false);
  // The desktop itself, so that Enter presses nothing.
  expect(document.activeElement).toBe(map()!.parentElement);

  // The map is live, and nothing else polls.
  expect(polls()).toBe(1);
  service.answer = snapshot({ sessions: [session(1)] });
  await poll();
  expect(polls()).toBe(2);
  expect(crew()).toBe('1 agents');
  expect(welcome()).toBeNull();

  // Its keys work at once.
  fireEvent.click(screen.getByRole('button', { name: /^Codex · Agent 1/ }));
  expect(document.querySelector('#panel h2')!.textContent).toBe('Agent 1');
  fireEvent.keyDown(document.body, { key: 'Escape' });
  expect(document.querySelector('#panel h2')!.textContent).toBe('Project 0');
});

test('a launch boots once per tab', async () => {
  await launch();
  await press('Skip');
  await launch();
  expect([boot(), welcome()]).toEqual([null, null]);
  await launch('/', '2');
  expect(boot()).toBeTruthy();
});

test('a direct link never boots, also not on the way to the map', async () => {
  await launch('/desk.html');
  expect(boot()).toBeNull();
  await follow('City map');
  expect(location.pathname).toBe('/');
  expect([boot(), welcome()]).toEqual([null, null]);
  await launch('/#Codex-1');
  expect([boot(), welcome()]).toEqual([null, null]);
});

test('Help replays the boot, back to the map, and starts the tour', async () => {
  await launch();
  await press('Skip');
  fireEvent.click(screen.getByRole('button', { name: 'City help' }));
  await press('Replay the boot');
  expect(document.querySelector('dialog')!.open).toBe(false);
  expect([!!boot(), isInert()]).toEqual([true, true]);
  await press('Skip');
  expect([boot(), welcome(), card()]).toEqual([null, null, null]);
  expect(document.activeElement).toBe(map()!.parentElement);

  fireEvent.click(screen.getByRole('button', { name: 'City help' }));
  await press('Show me around');
  expect(document.activeElement).toBe(card());
});

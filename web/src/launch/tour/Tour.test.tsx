import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { RendererEvents } from '../../district/renderer/renderer.ts';
import {
  card,
  follow,
  installCity,
  load,
  press,
  removeCity,
  service,
  settle,
  snapshot,
} from '../testCity.tsx';
import { STEPS } from './steps.ts';

vi.mock('../boot/Boot.tsx', () => ({ Boot: () => null }));
const three = vi.hoisted(() => ({ broken: false }));
vi.mock('../../district/renderer/renderer.ts', () => ({
  DistrictRenderer: class {
    events: RendererEvents;
    constructor(_canvas: unknown, events: RendererEvents) {
      if (three.broken) throw Error('No WebGL');
      this.events = events;
    }
    rotate = () => this.events.onView(1, true);
    update() {}
    select() {}
    focus() {}
    resize() {}
    reset() {}
    setActive() {}
    dispose() {}
  },
}));

beforeEach(() => {
  installCity();
  three.broken = false;
});
afterEach(removeCity);

async function start(address = '/') {
  await load(address);
  fireEvent.click(screen.getByRole('button', { name: 'City help' }));
  await press('Show me around');
}
const heading = () => within(card()!).getByRole('heading').textContent;
const says = (text: string | RegExp) =>
  waitFor(() => expect(within(card()!).getByRole('status').textContent).toMatch(text));
const step = (n: number) => says(`Step ${n} of ${STEPS.length}`);
const isDone = () => says('✓ Done');
const navigate = (name: 'Back' | 'Next') => press(name, card()!);
async function next(times = 1) {
  for (let i = 0; i < times; i++) await navigate('Next');
}
/** The view in front, from what the desktop shows. */
const front = () =>
  document.querySelector('section[data-minimized="false"]')?.getAttribute('aria-label') ??
  'Map';
const lens = () => screen.getByRole('button', { name: /^Working \d/, hidden: true });

test(
  'Next and Back lead through every view, and the tour itself changes nothing',
  { timeout: 15000 },
  async () => {
    await start();
    const seen: string[][] = [];
    const note = () => seen.push([heading()!, front(), location.hash]);
    note();
    while (within(card()!).queryByRole('button', { name: 'Next' })) {
      await next();
      await settle();
      // The keyboard stays on the button that was pressed.
      expect(card()!.contains(document.activeElement)).toBe(true);
      note();
    }
    expect(seen.map(([title]) => title)).toEqual(STEPS.map((s) => s.title));
    expect(seen.map(([, view]) => view)).toEqual([
      ...Array(4).fill('Map'),
      ...Array(3).fill('Work desk'),
      ...Array(2).fill('Map'),
    ]);
    expect(seen[6][2]).toBe('#briefing');

    for (let n = STEPS.length - 1; n > 0; n--) {
      await navigate('Back');
      await step(n);
      await waitFor(() => expect(front()).toBe(seen[n - 1][1]));
      if (n === 7) await waitFor(() => expect(location.hash).toBe('#briefing'));
      if (n === 6) await screen.findByRole('searchbox');
    }
    // There is nothing before the first step, and the button keeps the focus.
    await navigate('Back');
    await step(1);
    expect(document.activeElement!.textContent).toBe('Back');

    expect(service.commands).toEqual([]);
    expect(localStorage.length + sessionStorage.length).toBe(0);
    expect(document.querySelector<HTMLElement>('#panel')!.hidden).toBe(true);
  },
);

test(
  'tasks are recognised from the page, and opening a conversation moves on',
  { timeout: 15000 },
  async () => {
    await start();
    await next();
    fireEvent.click(screen.getByRole('button', { name: /^Next · 1 need/ }));
    await step(3);
    expect(document.querySelector('#panel h2')!.textContent).toBe('Agent 2');
    expect(card()!.textContent).toContain('The tour never types or sends.');
    // Going back does not bounce forward again, although the conversation is still open.
    await navigate('Back');
    await isDone();
    await step(2);

    await next(2);
    fireEvent.click(lens());
    await isDone();

    await next();
    await says('Search for a word');
    fireEvent.input(await screen.findByRole('searchbox'), { target: { value: 'agent' } });
    await isDone();

    await next();
    fireEvent.click(await screen.findByRole('button', { name: 'Snooze 1h' }));
    await isDone();

    await next(2);
    await step(8);
    await waitFor(() =>
      expect(
        screen.getByRole<HTMLButtonElement>('button', { name: 'Turn right' }).disabled,
      ).toBe(false),
    );
    await says('Turn the view');
    await press('Turn right');
    await isDone();

    await next();
    await press('Minimize inspector');
    await isDone();
    await says('Minimized items wait in the bar');
    await press('Finish');
    expect(card()).toBeNull();
    expect(service.commands).toEqual([]);
  },
);

test('whoever opens the next view by hand takes the tour along', async () => {
  await start();
  await next(3);
  await step(4);
  await follow('Work desk');
  // Type as soon as the lazy Desk mounts, before waiting for the highlight.
  fireEvent.input(await screen.findByRole('searchbox'), { target: { value: 'agent' } });
  await step(5);
  await isDone();
  await next();
  await follow('Briefing', 1);
  await step(7);
  await follow('City map');
  await step(8);
});

test('in another view the card offers the way back', async () => {
  await start();
  await next(2);
  await follow('Work desk');
  await says('This part is on the City Map.');
  await step(3);
  await press('Take me there');
  expect(front()).toBe('Map');
  expect(document.activeElement).toBe(card());
});

test('without an open conversation it can show one, by its address alone', async () => {
  await start();
  await next(2);
  await says('No conversation is open yet.');
  await press('Take me there');
  await waitFor(() => expect(location.hash).toBe('#Codex-2'));
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Take me there' })).toBeNull(),
  );
  expect(document.querySelector('#panel h2')!.textContent).toBe('Agent 2');
  expect(service.commands).toEqual([]);

  fireEvent.click(screen.getByRole('button', { name: 'Minimize inspector' }));
  await says('The inspector is minimized.');
});

test('an empty city explains itself instead of pointing at nothing', async () => {
  service.answer = snapshot({ sessions: [] });
  await start();
  await says('No session is open right now');
  await next();
  await says('No session is open right now');
  await next();
  await says('No session is open right now');
  expect(screen.queryByRole('button', { name: 'Take me there' })).toBeNull();
  await next(3);
  await says('nobody to snooze');

  // The map asks again when it is back in front.
  service.answer = snapshot({ sessions: [], warnings: ['Codex unavailable'] });
  for (let i = 0; i < 4; i++) await navigate('Back');
  await says('someone may be missing here');
});

test('without WebGL the 3D step points to what still works', async () => {
  three.broken = true;
  await start();
  await next(7);
  await press('Turn right');
  await says('This browser cannot draw the 3D view.');
});

test('Escape ends the tour before the view in front reacts, and it can start again', async () => {
  await start('/#Codex-1');
  await next(3);
  expect(fireEvent.keyDown(document.activeElement!, { key: 'Escape' })).toBe(false);
  await settle();
  expect(card()).toBeNull();
  expect(document.querySelector('#panel h2')!.textContent).toBe('Agent 1');
  expect(document.activeElement).not.toBe(document.body);

  fireEvent.click(screen.getByRole('button', { name: 'City help' }));
  await press('Show me around');
  await step(1);
  await press('Exit');
  expect(card()).toBeNull();
});

test('the ring lies around the control and follows it', async () => {
  let top = 700;
  const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect');
  rect.mockImplementation(function (this: Element) {
    return this.id === 'next' ? new DOMRect(500, top, 120, 30) : new DOMRect();
  });
  await start();
  const ring = () => document.querySelector<HTMLElement>('[data-tour-ring]')!.style;
  await next();
  await waitFor(() => expect([ring().left, ring().top]).toEqual(['496px', '696px']));
  expect([ring().width, ring().height]).toEqual(['128px', '38px']);
  top = 400;
  act(() => void window.dispatchEvent(new Event('resize')));
  await waitFor(() => expect(ring().top).toBe('396px'));
});

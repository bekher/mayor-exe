import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Boot } from './Boot.tsx';
import { lettering } from './glyphs.ts';
import { FINISHED, fit, paint } from './scene.ts';

const below = vi.fn();
const done = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  // jsdom has no canvas. The drawing is tested on its own at the end.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  window.addEventListener('keydown', below);
  document.addEventListener('click', below);
});

afterEach(() => {
  // Ends the muting of a key that a test left pressed.
  fireEvent.blur(window);
  cleanup();
  window.removeEventListener('keydown', below);
  document.removeEventListener('click', below);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  below.mockReset();
  done.mockReset();
});

const pass = (time: number) => act(() => vi.advanceTimersByTime(time));
const skip = () => screen.getByRole('button', { name: 'Skip' });
const region = () => screen.getByRole('region', { name: 'mayor.exe is starting' });

function expectSkipped() {
  pass(249);
  expect(done).not.toHaveBeenCalled();
  pass(1);
  expect(done).toHaveBeenCalledTimes(1);
  pass(10_000);
  expect(done).toHaveBeenCalledTimes(1);
}

test('finishes once by itself, also in strict mode and with a changing callback', () => {
  const first = vi.fn();
  const view = render(<Boot onDone={first} subtitle="Demo edition" />, {
    wrapper: StrictMode,
  });
  expect(region().textContent).toContain('Raising the drawbridge');
  expect(region().textContent).toContain('Demo edition');
  pass(3000);
  view.rerender(<Boot onDone={done} />);
  pass(999);
  expect(region().textContent).toContain('The mayor will see you now');
  pass(1);
  expectSkipped();
  expect(first).not.toHaveBeenCalled();
});

test('the focused button skips, and more clicks change nothing', () => {
  render(<Boot onDone={done} />);
  expect(document.activeElement).toBe(skip());
  fireEvent.pointerDown(skip());
  pass(300);
  expect(done).not.toHaveBeenCalled();
  fireEvent.click(skip());
  pass(100);
  fireEvent.click(skip());
  pass(149);
  expect(done).not.toHaveBeenCalled();
  pass(1);
  expect(done).toHaveBeenCalledTimes(1);
  expect(below).not.toHaveBeenCalled();
});

test('a click anywhere skips', () => {
  render(<Boot onDone={done} />);
  fireEvent.click(region());
  expectSkipped();
  expect(below).not.toHaveBeenCalled();
});

test.each(['Escape', 'Enter', ' ', 'x'])('the key "%s" skips', (key) => {
  render(<Boot onDone={done} />);
  // False: the default is prevented, so Enter does not press the button as well.
  expect(fireEvent.keyDown(skip(), { key })).toBe(false);
  expectSkipped();
  expect(below).not.toHaveBeenCalled();
});

test.each([
  { key: 'Tab' },
  { key: 'Tab', shiftKey: true },
  { key: 'r', metaKey: true },
  { key: 'r', ctrlKey: true },
  { key: 'Shift', shiftKey: true },
  { key: 'CapsLock' },
  { key: 'F5' },
])('%o keeps its meaning and does not skip', (init) => {
  render(<Boot onDone={done} />);
  expect(fireEvent.keyDown(skip(), init)).toBe(true);
  pass(1000);
  expect(done).not.toHaveBeenCalled();
  // The page below does not hear of it either.
  expect(below).not.toHaveBeenCalled();
});

test('keys and clicks are swallowed while the screen fades', () => {
  render(<Boot onDone={done} />);
  fireEvent.keyDown(window, { key: 'Escape' });
  pass(100);
  expect(fireEvent.keyDown(document.body, { key: 'n' })).toBe(false);
  expect(fireEvent.keyDown(document.body, { key: 'Tab' })).toBe(false);
  fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
  fireEvent.click(region());
  pass(150);
  expect(done).toHaveBeenCalledTimes(1);
  expect(below).not.toHaveBeenCalled();
});

test('a held key reaches the page only after it was released', () => {
  const view = render(<Boot onDone={() => view.unmount()} />);
  // Held since before the start, it does not skip.
  fireEvent.keyDown(document.body, { key: 'Enter', repeat: true });
  pass(500);
  expect(screen.queryByRole('region')).toBeTruthy();

  fireEvent.keyDown(document.body, { key: 'Enter' });
  pass(250);
  expect(screen.queryByRole('region')).toBeNull();
  expect(fireEvent.keyDown(document.body, { key: 'Enter', repeat: true })).toBe(false);
  expect(below).not.toHaveBeenCalled();

  fireEvent.keyUp(document.body, { key: 'Enter' });
  expect(fireEvent.keyDown(document.body, { key: 'Enter' })).toBe(true);
  fireEvent.keyDown(document.body, { key: 'Enter', repeat: true });
  expect(below).toHaveBeenCalledTimes(2);
});

test('reduced motion shows one line for a moment', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  render(<Boot onDone={done} />);
  expect(region().textContent).toContain('The mayor will see you now');
  const look = region().className;
  pass(950);
  // No fade
  expect(region().className).toBe(look);
  expectSkipped();
});

test('reduced motion can be skipped', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  render(<Boot onDone={done} />);
  fireEvent.keyDown(window, { key: 'Escape' });
  expectSkipped();
});

test.each([0, 100])('leaves nothing behind when removed (%i ms after a skip)', (time) => {
  const view = render(<Boot onDone={done} />);
  if (time) fireEvent.click(skip());
  pass(time);
  view.unmount();
  expect(vi.getTimerCount()).toBe(0);
  pass(10_000);
  expect(done).not.toHaveBeenCalled();
  fireEvent.keyDown(window, { key: 'n' });
  expect(below).toHaveBeenCalledTimes(1);
});

test('the wordmark is set without overlaps and fits the narrowest picture', () => {
  const { width, pixels } = lettering('mayor.exe');
  expect(new Set(pixels.map(({ x, y }) => x + ',' + y)).size).toBe(pixels.length);
  expect(Math.max(...pixels.map(({ x }) => x))).toBe(width - 1);
  expect(width).toBeLessThan(fit(320, 480).columns - 20);
  expect(() => lettering('?')).toThrow('No glyph');
});

test.each([
  [1280, 754],
  [390, 798],
  [844, 344],
  [320, 200],
])('every pixel of a %i x %i screen is painted, opaque, from the start', (w, h) => {
  const { scale, columns: width, rows: height } = fit(w, h);
  expect(width * scale).toBeGreaterThanOrEqual(w);
  expect(height * scale).toBeGreaterThanOrEqual(h);
  for (const time of [0, 1200, FINISHED]) {
    const data = new Uint32Array(width * height);
    paint({ width, height, data }, time);
    expect(data.every((pixel) => pixel >>> 24 === 255)).toBe(true);
  }
});

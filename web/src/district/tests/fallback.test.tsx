import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { District } from '../District.tsx';
import { session } from './fixtures.ts';

vi.mock('../renderer/renderer.ts', () => {
  throw Error('The chunk did not load');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('the page works when three.js cannot be loaded', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (path: string) =>
    Response.json(
      path.startsWith('/api/history')
        ? { entries: [], earlier: false }
        : {
            version: 1,
            scannedAt: 1,
            sessions: [session(1)],
            warnings: [],
            providers: [],
            demo: true,
            districts: [{ name: 'Harbor', monitored: true }],
          },
    ),
  );
  render(<District />);
  expect((await screen.findByRole('alert')).textContent).toContain('3D view unavailable');
  fireEvent.click(await screen.findByRole('button', { name: /Task 1/ }));
  expect(screen.getByRole('article', { name: 'Selected session' })).toBeTruthy();
  expect(
    screen.getByRole<HTMLButtonElement>('button', { name: 'Turn left' }).disabled,
  ).toBe(true);
});

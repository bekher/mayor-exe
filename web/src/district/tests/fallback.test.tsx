import { screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { installCity, load, press, removeCity } from '../../launch/testCity.tsx';

vi.mock('../renderer/renderer.ts', () => {
  throw Error('The chunk did not load');
});
beforeEach(installCity);
afterEach(removeCity);

test('a missing 3D bundle leaves the map and session controls usable', async () => {
  await load();
  await press('3D');
  expect((await screen.findByRole('alert')).textContent).toContain('3D is unavailable');
  await press(/^Codex · Agent 1/);
  expect(screen.getByRole('textbox', { name: /Reply to/ })).toBeTruthy();
  await press('Overview');
  expect(screen.getByRole('button', { name: /^Project 1/ })).toBeTruthy();
});

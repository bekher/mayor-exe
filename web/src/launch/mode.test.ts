import { afterEach, beforeEach, expect, test, vi } from 'vitest';

/** Loads the page again, with its modules, as a reload does. */
async function open(address: string, edition: { public?: boolean; stamp?: string } = {}) {
  vi.resetModules();
  vi.doMock('../live/edition.ts', () => ({ PUBLIC_DEMO: !!edition.public }));
  delete document.documentElement.dataset.launch;
  if (edition.stamp) document.documentElement.dataset.launch = edition.stamp;
  history.replaceState(null, '', address);
  const { shouldGreet, canReplay } = await import('./mode.ts');
  return { greets: shouldGreet(), replays: canReplay() };
}

beforeEach(() => sessionStorage.clear());
afterEach(() => {
  vi.doUnmock('../live/edition.ts');
  vi.restoreAllMocks();
  delete document.documentElement.dataset.launch;
});

test('a plain start never greets and writes nothing', async () => {
  expect(await open('/')).toEqual({ greets: false, replays: false });
  expect(sessionStorage.length).toBe(0);
});

test('a launch greets once per tab, and a new launch greets again', async () => {
  expect(await open('/', { stamp: '1' })).toEqual({ greets: true, replays: true });
  expect(await open('/', { stamp: '1' })).toEqual({ greets: false, replays: true });
  expect(sessionStorage.getItem('mayor-exe-greeted-v1')).toBe('1');
  expect((await open('/index.html', { stamp: '2' })).greets).toBe(true);
});

test('the public demo greets once per tab, under a key of its own', async () => {
  expect(await open('/index.html', { public: true })).toEqual({
    greets: true,
    replays: true,
  });
  expect({ ...sessionStorage }).toEqual({ 'mayor-exe-public-demo-greeted-v1': 'public' });
  expect((await open('/', { public: true })).greets).toBe(false);
});

test.each([
  '/desk.html',
  '/district.html',
  '/?view=3d',
  '/?district=Bakery',
  '/#Codex-1',
  '/desk.html#briefing',
])(
  'a direct link to %s does not greet, and neither does the map after it',
  async (address) => {
    for (const edition of [{ public: true }, { stamp: '1' }]) {
      sessionStorage.clear();
      expect((await open(address, edition)).greets).toBe(false);
      expect((await open('/', edition)).greets).toBe(false);
    }
  },
);

test('blocked storage still greets and does not fail', async () => {
  for (const method of ['getItem', 'setItem'] as const)
    vi.spyOn(Storage.prototype, method).mockImplementation(() => {
      throw Error('blocked');
    });
  expect((await open('/', { public: true })).greets).toBe(true);
  expect((await open('/desk.html', { stamp: '1' })).greets).toBe(false);
});

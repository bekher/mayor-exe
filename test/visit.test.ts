// A visit to the built public demo, from plain files and with every request forbidden.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';
import { build } from 'vite';
import { complete, installGlobals, wait } from './page.ts';

let dist: string;
before(async () => {
  dist = mkdtempSync(join(tmpdir(), 'city-visit-'));
  await build({
    configFile: fileURLToPath(new URL('../vite.pages.config.ts', import.meta.url)),
    logLevel: 'error',
    build: { outDir: dist },
  });
});
after(() => rmSync(dist, { recursive: true, force: true }));

async function visit(t: test.TestContext, address: string, base = '/') {
  const url = new URL(base + address.slice(1), 'https://city.example');
  const requests: unknown[] = [];
  const errors: string[] = [];
  const html = readFileSync(
    join(dist, url.pathname.slice(base.length) || 'index.html'),
    'utf8',
  );
  const virtualConsole = new VirtualConsole().on('jsdomError', (error) =>
    errors.push(error.message),
  );
  const { window } = new JSDOM(html, {
    url: url.href,
    pretendToBeVisual: true,
    virtualConsole,
    beforeParse(window) {
      complete(window);
      window.fetch = (...args) => {
        requests.push(args[0]);
        return Promise.reject(Error('No network'));
      };
    },
  });
  const { document } = window;
  // jsdom loads no style sheets, but a lazy view waits for its own.
  new window.MutationObserver((changes) => {
    for (const node of changes.flatMap((change) => [...change.addedNodes]))
      if (node.nodeName === 'LINK') node.dispatchEvent(new window.Event('load'));
  }).observe(document.head, { childList: true });

  // A copy, because Node runs each module file only once.
  const copy = mkdtempSync(join(tmpdir(), 'city-visit-run-'));
  cpSync(dist, copy, { recursive: true });
  writeFileSync(join(copy, 'package.json'), '{"type":"module"}');
  const restoreGlobals = installGlobals(window);
  t.after(async () => {
    await restoreGlobals();
    window.close();
    rmSync(copy, { recursive: true, force: true });
  });
  const entry = document.querySelector('script[type=module]')!.getAttribute('src')!;
  await import(pathToFileURL(join(copy, entry)).href);

  const until = async <T>(check: () => T) => {
    for (let i = 0; i < 500; i++) {
      const value = check();
      if (value) return value;
      await new Promise((resolve) => wait(resolve, 10));
    }
    const shown = document.body.textContent.slice(0, 500);
    assert.fail(['Timed out waiting for ' + check, ...errors, shown].join('\n'));
  };
  const $ = <T extends HTMLElement = HTMLElement>(selector: string) =>
    document.querySelector<T>(selector)!;
  const button = (text: string) =>
    [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === text)!;
  return { window, document, $, button, until, requests, errors };
}

function checkPaths(page: Awaited<ReturnType<typeof visit>>, base: string) {
  for (const link of page.document.querySelectorAll('a[href], script[src], link[href]')) {
    const url = new URL(
      link.getAttribute('href') || link.getAttribute('src')!,
      page.window.location.href,
    );
    if (url.origin === page.window.location.origin)
      assert.ok(url.pathname.startsWith(base), url.pathname);
  }
}

test('a Pages project keeps the boot, navigation and help files under its own path', async (t) => {
  const base = '/mayor-exe/';
  const page = await visit(t, '/', base);
  const { $, button, until, window } = page;
  await until(() => $(boot));
  button('Skip').click();
  await until(() => button('Leave me to it'));
  button('Leave me to it').click();
  checkPaths(page, base);
  assert.ok($('a[href="/mayor-exe/LICENSE.txt"]'));
  $('a[href="/mayor-exe/desk.html"]').click();
  await until(() => $('article'));
  assert.equal(window.location.pathname, base + 'desk.html');
  checkPaths(page, base);
  $('a[href="/mayor-exe/"]').click();
  await until(() => window.location.pathname === base);
  assert.equal($(boot), null);
  assert.deepEqual(page.requests, []);
  assert.deepEqual(page.errors, []);
});

const boot = '[aria-label="mayor.exe is starting"]';

test('a visit boots, welcomes with real counts, answers a reply and never uses the network', async (t) => {
  const page = await visit(t, '/');
  const { window, document, $, button, until } = page;
  await until(() => $(boot));
  window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
  await until(
    () => button('Show me around') && !$(boot) && /\d/.test($('dd').textContent),
  );

  // The same numbers as on the map behind the welcome.
  const counts = Object.fromEntries(
    [...document.querySelectorAll('dl > div')].map((row) => [
      row.querySelector('dt')!.textContent,
      row.querySelector('dd')!.textContent,
    ]),
  );
  await until(() => /^[1-9]/.test($('#crew').textContent));
  assert.equal($('#crew').textContent, counts['Open sessions'] + ' agents');
  assert.match($('#next').textContent, new RegExp('· ' + counts['Need you'] + ' need'));
  assert.equal($('#demo').hidden, false);
  const get = $<HTMLAnchorElement>(
    'header a[href="https://github.com/bekher/mayor-exe"]',
  );
  assert.equal(get.rel, 'noopener noreferrer');

  button('Leave me to it').click();
  await until(() => !button('Leave me to it'));
  $('#next').click();
  const input = await until(() => $<HTMLTextAreaElement>('.composer textarea'));
  input.value = 'Hello <img src=x onerror=alert(1)>';
  input.dispatchEvent(new window.Event('input'));
  $('.composer button').click();
  await until(() => /Hello <img/.test($('.transcript').textContent));
  assert.equal(document.querySelector('.transcript img'), null);
  assert.equal(document.querySelector('a[href^="codex:"]'), null);

  assert.ok(Object.keys(window.localStorage).every((key) => /public-demo/.test(key)));
  assert.ok(Object.keys(window.sessionStorage).every((key) => /public-demo/.test(key)));
  assert.deepEqual(page.requests, []);
  assert.deepEqual(page.errors, []);
});

for (const [address, title, ready] of [
  ['/desk.html', 'Work desk', () => 'article'],
  ['/desk.html#briefing', 'Work desk', () => '[data-tour="check-in"]:not([disabled])'],
  ['/district.html?district=Railway', 'City map', () => '#panel h2'],
] as const)
  test(address + ' opens directly from a file, without a boot screen', async (t) => {
    const page = await visit(t, address, '/mayor-exe/');
    await page.until(() => page.$(ready()));
    checkPaths(page, '/mayor-exe/');
    if (address.startsWith('/district.html')) {
      assert.equal(page.window.location.pathname, '/mayor-exe/');
      assert.equal(page.$('#panel h2').textContent, 'Railway');
      assert.equal(page.$('section[data-minimized]'), null);
      // Even when WebGL is missing, the same inspector and map remain usable.
      await page.until(() => page.$('#camera-error:not([hidden])'));
      assert.equal(page.$('#harbor').hidden, false);
    }
    assert.equal(page.document.title, title + ' · mayor.exe');
    assert.equal(page.$(boot), null);
    assert.equal(page.button('Leave me to it'), undefined);
    assert.ok(page.$('a[href="https://github.com/bekher/mayor-exe"]'));
    assert.match(page.document.body.textContent, /DEMO · fictional data/);
    assert.deepEqual(page.requests, []);
    assert.deepEqual(page.errors, []);
  });

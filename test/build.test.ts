import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { demoCity } from '../server/demo/demo.ts';
import { listen } from '../server/app.ts';

test('the production build is served complete, under its strict policy and without local paths', async (t) => {
  const dist = mkdtempSync(join(tmpdir(), 'city-dist-'));
  t.after(() => rmSync(dist, { recursive: true, force: true }));
  await build({
    configFile: fileURLToPath(new URL('../vite.config.ts', import.meta.url)),
    logLevel: 'error',
    build: { outDir: dist },
  });
  const demo = demoCity({ agents: 50, dist });
  t.after(() => {
    demo.city.close();
    demo.city.closeAllConnections();
    demo.close();
  });
  const origin = 'http://localhost:' + (await listen(demo.city, 0));

  for (const page of ['', 'index.html', 'desk.html', 'district.html']) {
    const response = await fetch(origin + '/' + page);
    assert.equal(response.status, 200);
    assert.doesNotMatch(response.headers.get('content-security-policy')!, /unsafe/);
    const html = await response.text();
    // The policy would block inline code, styles and handlers.
    assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)|<style|\sstyle=|\son\w+=/);
    const files = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(([, url]) => url);
    assert.ok(
      files.some((url) => url.endsWith('.js')) &&
        files.some((url) => url.endsWith('.css')),
    );
    for (const url of files) {
      const asset = await fetch(origin + url);
      assert.equal(asset.status, 200, url);
      assert.match(
        asset.headers.get('content-type')!,
        url.endsWith('.js') ? /javascript/ : /css/,
      );
    }
    // Three.js stays out of the first load.
    assert.ok(!files.some((url) => url.includes('renderer')));
  }
  const names = readdirSync(join(dist, 'assets'));
  assert.ok(names.some((name) => name.startsWith('renderer')));
  for (const name of names) {
    // Another format needs an entry in the server's list first.
    assert.match(name, /\.(js|css)$/);
    assert.equal((await fetch(origin + '/assets/' + name)).status, 200, name);
    const source = readFileSync(join(dist, 'assets', name), 'utf8');
    assert.ok(
      !source.includes(homedir()) &&
        !source.includes(fileURLToPath(new URL('..', import.meta.url))),
      name,
    );
    // The archived prototypes are not part of the product.
    assert.ok(!/concepts\//.test(source), name);
  }
  const { sessions, demo: fictional } = await (
    await fetch(origin + '/api/sessions', { headers: { 'X-Mayor-Exe': '1' } })
  ).json();
  assert.ok(fictional && sessions.length > 50);
});

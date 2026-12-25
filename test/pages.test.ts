// The public demo as a visitor gets it: static files, no service, no network.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const pages = ['index.html', 'desk.html', 'district.html'];
// Private settings that a build must not pick up, whatever its environment holds.
const planted = {
  CITY_DISTRICTS: '[["Planted","/planted/secret-project"]]',
  VITE_PLANTED: 'planted-value',
  GH_TOKEN: 'planted-token',
};
let dist: string;

before(async () => {
  dist = mkdtempSync(join(tmpdir(), 'city-pages-'));
  const saved = Object.fromEntries(
    Object.keys(planted).map((name) => [name, process.env[name]]),
  );
  Object.assign(process.env, planted);
  try {
    await build({
      configFile: join(root, 'vite.pages.config.ts'),
      logLevel: 'error',
      build: { outDir: dist },
      plugins: [
        {
          name: 'check-public-inputs',
          configResolved(config) {
            // A loose file in web/public would otherwise bypass the module checks.
            assert.ok(
              !config.publicDir,
              'The public build must not copy a public directory',
            );
          },
        },
      ],
    });
  } finally {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});
after(() => rmSync(dist, { recursive: true, force: true }));

const files = () =>
  readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter((file) => file.isFile())
    .map((file) => join(file.parentPath, file.name).slice(dist.length + 1))
    .sort();
const read = (name: string) => readFileSync(join(dist, name), 'utf8');

test('the public build holds web files, the license and the notices, and nothing else', () => {
  const names = files();
  assert.deepEqual(
    names.filter((name) => !name.startsWith('assets/')),
    ['LICENSE.txt', 'THIRD_PARTY_NOTICES.txt', ...pages].sort(),
  );
  for (const name of names.filter((name) => name.startsWith('assets/')))
    assert.match(name, /^assets\/[\w.-]+\.(js|css)$/);
  assert.equal(read('LICENSE.txt'), readFileSync(join(root, 'LICENSE'), 'utf8'));
  assert.equal(
    read('THIRD_PARTY_NOTICES.txt'),
    readFileSync(join(root, 'THIRD_PARTY_NOTICES.txt'), 'utf8'),
  );
});

test('its pages use portable asset paths under their own strict policy', () => {
  const names = files();
  for (const page of pages) {
    const html = read(page);
    const policy = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(
      html,
    );
    assert.ok(policy, page);
    // As the browser reads the attribute. Vite escapes the quotes in it.
    const rules = policy[1].replaceAll('&#39;', "'").split('; ');
    assert.deepEqual(rules, [
      "default-src 'none'",
      "script-src 'self'",
      "style-src 'self'",
      "img-src 'self' data:",
      "connect-src 'none'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
    ]);
    // A policy only covers what follows it.
    assert.ok(html.indexOf('<meta http-equiv') < html.search(/<(script|link)/));
    assert.doesNotMatch(
      html,
      /<script(?![^>]*\ssrc=)|<style|\sstyle=|\son\w+=|data-launch/,
    );
    const links = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
      .map(([, url]) => url)
      .filter((url) => !url.startsWith('data:'));
    assert.ok(links.length > 1);
    for (const url of links) {
      assert.match(url, /^\.\/assets\//);
      assert.ok(names.includes(url.slice(2)), url);
    }
    assert.ok(
      !links.some((url) => url.includes('renderer')),
      'three.js waits for the 3D district',
    );
  }
});

test('it contains no service, request, private value or link to a real agent', () => {
  for (const name of files().filter((name) => !name.endsWith('.txt'))) {
    const source = read(name);
    for (const text of [
      homedir(),
      root,
      tmpdir(),
      'planted',
      '.env.local',
      'CITY_DISTRICTS',
      '/api/',
      'X-Mayor-Exe',
      'getUserMedia',
      'city-mic',
      // The Markdown library has a pattern with the bare word localhost.
      '//localhost',
      'localhost:',
      '127.0.0.1',
      'npm start',
      'codex://',
      'claude --resume',
      'codex resume',
      '.claude/',
      '.codex/',
      'gh auth',
      'import.meta.env',
    ])
      assert.ok(!source.includes(text), name + ' contains ' + text);
    assert.doesNotMatch(
      source,
      /\bfetch\(|XMLHttpRequest|new WebSocket|new EventSource|sendBeacon|serviceWorker|["'`]node:/,
      name,
    );
    assert.doesNotMatch(
      source,
      /gh[pousr]_\w{20}|github_pat_|sk-\w{20}|AKIA[0-9A-Z]{16}|BEGIN [A-Z ]*PRIVATE KEY/,
      name,
    );
    const allowed =
      /^https?:\/\/(github\.com\/(bekher\/mayor-exe|example-org\/|$)|www\.w3\.org\/|react\.dev\/errors\/)/;
    for (const [url] of source.matchAll(/https?:\/\/[\w.-]+[\w./-]*/g))
      assert.match(url, allowed, name);
  }
});

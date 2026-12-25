// `node server.ts` in a copy of the project, so a real .env.local is never read.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Snapshot } from '../shared/contracts.ts';
const root = fileURLToPath(new URL('..', import.meta.url));

/** A configured copy of the project with an empty home, and a way to run its command. */
function project(t: test.TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'city-start-'));
  const children: ReturnType<typeof spawn>[] = [];
  t.after(async () => {
    for (const child of children)
      if (child.pid && child.exitCode === null && child.signalCode === null) {
        const stopped = once(child, 'exit');
        child.kill();
        await stopped;
      }
    rmSync(dir, { recursive: true, force: true });
  });
  const copy = join(dir, 'copy'),
    home = join(dir, 'home');
  mkdirSync(home);
  for (const name of ['server.ts', 'server', 'shared', 'package.json'])
    cpSync(join(root, name), join(copy, name), { recursive: true });
  symlinkSync(join(root, 'node_modules'), join(copy, 'node_modules'));
  writeFileSync(
    join(copy, '.env.local'),
    `CITY_DISTRICTS='[["Example","/example/project"]]'\nCITY_PROVIDERS=codex\n`,
  );
  async function start(...args: string[]) {
    const child = spawn(process.execPath, [join(copy, 'server.ts'), ...args], {
      cwd: home,
      env: { PORT: '0', HOME: home, PATH: '' },
    });
    children.push(child);
    const run = {
      errors: '',
      url: '',
      snapshot: async (): Promise<Snapshot> =>
        (
          await fetch(run.url + '/api/sessions', { headers: { 'X-Mayor-Exe': '1' } })
        ).json() as Promise<Snapshot>,
    };
    child.stderr.on('data', (chunk) => (run.errors += chunk));
    run.url = await new Promise((resolve, reject) => {
      child.stdout.on('data', (chunk) =>
        resolve(/http:\S+/.exec(chunk)![0].replace('localhost', '127.0.0.1')),
      );
      child.on('exit', () => reject(Error(run.errors)));
    });

    return run;
  }
  return { copy, start };
}

test('the command reads .env.local and keeps its data next to server.ts, from any directory', async (t) => {
  const { copy, start } = project(t);
  const run = await start();
  const snapshot = await run.snapshot();
  assert.deepEqual(snapshot.districts[0], { name: 'Example', monitored: true });
  assert.deepEqual(
    snapshot.providers.map((p) => p.provider),
    ['Codex'],
  );
  assert.equal(snapshot.demo, false);
  const unbuilt = await fetch(run.url);
  assert.equal(unbuilt.status, 503);
  assert.match(await unbuilt.text(), /npm run build/);
  // The build also belongs next to server.ts, whatever the current directory is.
  mkdirSync(join(copy, 'dist'));
  writeFileSync(join(copy, 'dist/index.html'), '<title>Built city</title>');
  const built = await fetch(run.url);
  assert.deepEqual(
    [built.status, await built.text()],
    [200, '<title>Built city</title>'],
  );
  assert.ok(existsSync(join(copy, '.city/journal.sqlite')));
  assert.equal(run.errors, '');
});

test('--launch greets the same live city, and nothing else changes', async (t) => {
  const { copy, start } = project(t);
  mkdirSync(join(copy, 'dist'));
  const page = '<!doctype html>\n<html lang="en"><title>Built city</title></html>';
  writeFileSync(join(copy, 'dist/index.html'), page);
  const [plain, launched] = [await start(), await start('--launch')];
  const [before, after] = [await fetch(plain.url), await fetch(launched.url)];
  assert.equal(await before.text(), page);
  const html = await after.text();
  const stamp = /<html data-launch="(\d+)" lang="en">/.exec(html);
  assert.ok(stamp, html);
  assert.equal(html.replace(` data-launch="${stamp[1]}"`, ''), page);
  // The stamp names one start of the server, so a reload finds the same one.
  assert.equal(await (await fetch(launched.url)).text(), html);

  const headers = [
    'content-security-policy',
    'x-content-type-options',
    'cross-origin-resource-policy',
    'referrer-policy',
    'cache-control',
  ];
  assert.deepEqual(
    headers.map((name) => after.headers.get(name)),
    headers.map((name) => before.headers.get(name)),
  );
  const content = ({ districts, providers, sessions, warnings, demo }: Snapshot) => ({
    districts,
    providers,
    sessions,
    warnings,
    demo,
  });
  const snapshot = await launched.snapshot();
  assert.deepEqual(content(snapshot), content(await plain.snapshot()));
  assert.equal(snapshot.demo, false);
  for (const options of [
    {},
    { headers: { 'X-Mayor-Exe': '1', 'Sec-Fetch-Site': 'cross-site' } },
    { headers: { 'X-Mayor-Exe': '1', Origin: 'http://example.com' } },
  ] as RequestInit[])
    assert.equal((await fetch(launched.url + '/api/sessions', options)).status, 403);
  assert.equal(launched.errors, '');
});

test('the synthetic demo has no launch mode, and the scripts name the right one', async (t) => {
  const { start } = project(t);
  await assert.rejects(start('--demo', '--launch'), /either --demo or --launch/);
  const { scripts } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  assert.equal(scripts.start, 'node server.ts');
  assert.equal(scripts.demo, 'node server.ts --demo');
  assert.equal(scripts.launch, 'node server.ts --launch');
});

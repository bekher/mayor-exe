import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { demoConfig, writeLogs } from '../server/demo/fixtures.ts';
import { threadId } from '../shared/demo/logs.ts';
import { demoPulls } from '../shared/demo/pulls.ts';
import { openJournal } from '../server/journal.ts';
import { readPage } from '../server/pulls.ts';
import { createCity, listen } from '../server.ts';

import type { CityOptions } from '../server/app.ts';
import type { Snapshot, Journal, History, PullStatus } from '../shared/contracts.ts';
import type { FetchPulls } from '../server/pulls.ts';
import type { IncomingHttpHeaders, OutgoingHttpHeaders } from 'node:http';
interface RequestOptions {
  method?: string;
  headers?: OutgoingHttpHeaders;
  body?: string;
}
interface Result<T> {
  status: number;
  headers: IncomingHttpHeaders;
  text: string;
  json(): T;
}
type Payload<P extends string> = P extends '/api/briefing'
  ? Journal
  : P extends '/api/sessions?desk'
    ? Snapshot & { pullStatus: PullStatus }
    : P extends '/api/sessions'
      ? Snapshot
      : History;
type Client = Awaited<ReturnType<typeof setup>>;
async function setup(t: test.TestContext, options: Partial<CityOptions> = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'city-server-'));
  const calls: string[] = [];
  const logs = writeLogs(join(dir, 'home'), { now: Date.now() });
  const city = createCity({
    config: demoConfig(),
    home: join(dir, 'home'),
    dist: join(dir, 'dist'),
    verify: () => false,
    fetchPulls: async () => {
      calls.push('gh');
      return demoPulls(Date.now());
    },
    readOrigin: async () => {
      calls.push('git');
      return '';
    },
    run: async (program) => {
      calls.push(program);
      return { ok: true, stdout: '', stderr: '' };
    },
    ...options,
  });
  const port = await listen(city, 0);
  t.after(() => {
    city.close();
    city.closeAllConnections();
    rmSync(dir, { recursive: true, force: true });
  });
  const host = 'localhost:' + port;
  /** Raw requests, so that paths and headers arrive exactly as written. */
  const send = <T = unknown>(
    path: string,
    { method = 'GET', headers = {}, body }: RequestOptions = {},
  ) =>
    new Promise<Result<T>>((resolve, reject) => {
      const req = request(
        { host: '127.0.0.1', port, path, method, headers: { host, ...headers } },
        (res) => {
          let text = '';
          res.on('data', (chunk) => (text += chunk));
          res.on('end', () =>
            resolve({
              status: res.statusCode!,
              headers: res.headers,
              text,
              json: () => JSON.parse(text),
            }),
          );
        },
      );
      req.on('error', reject);
      req.end(body);
    });
  const api = { 'x-mayor-exe': '1' };
  const write = {
    ...api,
    origin: 'http://' + host,
    'sec-fetch-site': 'same-origin',
    'content-type': 'application/json',
  };
  const get = <P extends string>(path: P) => send<Payload<P>>(path, { headers: api });
  const post = (path: string, value: unknown, headers: OutgoingHttpHeaders = {}) => {
    const body = typeof value === 'string' ? value : JSON.stringify(value);
    return send(path, {
      method: 'POST',
      body,
      headers: { ...write, 'content-length': Buffer.byteLength(body), ...headers },
    });
  };
  return { dir, host, calls, logs, send, get, post, write };
}

test('snapshots describe the scan, and only Desk snapshots read GitHub', async (t) => {
  const { get, calls } = await setup(t);
  const started = Date.now();
  const plain = (await get('/api/sessions')).json();
  assert.equal(plain.version, 1);
  assert.equal(plain.demo, false);
  assert.ok(plain.scannedAt >= started && plain.scannedAt <= Date.now());
  assert.equal(plain.sessions.length, 12);
  assert.deepEqual(
    plain.providers.map((p) => p.available),
    [true, true],
  );
  assert.ok(!('pullStatus' in plain) && plain.sessions.every((s) => !('pulls' in s)));
  assert.deepEqual(calls, []);
  assert.equal((await get('/api/sessions?desk')).json().pullStatus.state, 'checking');
  const desk = (await get('/api/sessions?desk')).json();
  assert.equal(desk.pullStatus.state, 'ok');
  assert.equal(desk.pullStatus.open, 4);
  assert.equal(calls.filter((call) => call === 'gh').length, 1);
  const history = (await get('/api/history/Claude-' + threadId('Claude', 11))).json();
  const last = history.entries.at(-1);
  assert.ok(last && 'html' in last);
  assert.match(last.html, /<table>/);
  assert.equal((await get('/api/history/other')).status, 404);
});

test('a GitHub failure never looks like an empty list, and GitHub can be off', async (t) => {
  const failing = await setup(t, {
    fetchPulls: async () => {
      throw Error('offline');
    },
  });
  await failing.get('/api/sessions?desk');
  const { pullStatus, sessions } = (await failing.get('/api/sessions?desk')).json();
  assert.deepEqual([pullStatus.state, pullStatus.open], ['unavailable', null]);
  assert.ok(sessions.every((s) => s.pulls === undefined));
  // Off unless the settings say otherwise.
  for (const config of [
    { ...demoConfig(), github: undefined },
    { ...demoConfig(), github: false },
    { ...demoConfig(), roots: [] },
  ]) {
    const off = await setup(t, { config });
    assert.equal((await off.get('/api/sessions?desk')).json().pullStatus.state, 'off');
    assert.deepEqual(off.calls, []);
  }
});

test('the briefing changes nothing until a checkpoint is saved', async (t) => {
  const { get, post, calls } = await setup(t);
  const first = (await get('/api/briefing')).json();
  assert.equal(first.available, true);
  assert.equal(first.checkpoint, null);
  assert.equal(first.since, first.scannedAt - 86400000);
  assert.deepEqual(first.events.map((e) => e.kind).sort(), [
    'asked',
    'asked',
    'failed',
    ...Array(5).fill('finished'),
  ]);
  assert.ok(first.events.every((e) => !('cwd' in e) && Number.isInteger(e.i)));
  assert.equal((await get('/api/briefing')).json().checkpoint, null);
  for (const body of [
    {},
    { at: '1' },
    { at: null },
    { at: Date.now() + 60000 },
    'null',
    '{',
  ])
    assert.equal((await post('/api/checkpoint', body)).status, 400);
  const saved = await post('/api/checkpoint', { at: first.scannedAt });
  assert.deepEqual([saved.status, saved.json()], [200, { checkpoint: first.scannedAt }]);
  const next = (await get('/api/briefing')).json();
  assert.equal(next.checkpoint, first.scannedAt);
  assert.deepEqual(next.events, []);
  assert.deepEqual(calls, [], 'no CLI ran');
});

test('a prompt can label an untitled session on screen but is not stored', async (t) => {
  const journal = openJournal(':memory:');
  const { dir, get } = await setup(t, { journal });
  const id = threadId('Codex', 99);
  writeFileSync(
    join(dir, 'home/.codex/sessions/2026/01/01/untitled.jsonl'),
    [
      { type: 'session_meta', payload: { id, cwd: '/demo/garden' } },
      {
        type: 'event_msg',
        timestamp: new Date().toISOString(),
        payload: { type: 'user_message', message: 'Private prompt' },
      },
      {
        type: 'event_msg',
        timestamp: new Date().toISOString(),
        payload: { type: 'task_complete' },
      },
    ]
      .map((row) => JSON.stringify(row) + '\n')
      .join(''),
  );
  const title = (report: Journal) =>
    report.events.find((e) => e.session === 'Codex-' + id)!.title;
  const report = (await get('/api/briefing')).json();
  assert.equal(title(report), 'Private prompt');
  assert.equal(
    title(journal.read({ scannedAt: report.scannedAt, roots: demoConfig().roots })),
    'Untitled session',
  );
});

test('the server works without a journal', async (t) => {
  const blocked = mkdtempSync(join(tmpdir(), 'city-blocked-'));
  t.after(() => rmSync(blocked, { recursive: true, force: true }));
  writeFileSync(join(blocked, 'data'), '');
  const { get, post } = await setup(t, {
    journal: openJournal(join(blocked, 'data/journal.sqlite')),
  });
  assert.equal((await get('/api/sessions')).json().sessions.length, 12);
  const report = (await get('/api/briefing')).json();
  assert.deepEqual([report.available, report.events], [false, []]);
  assert.equal((await post('/api/checkpoint', { at: report.scannedAt })).status, 503);
});

test('a reply is attempted once and only with its session token', async (t) => {
  const { get, post, calls } = await setup(t);
  const { sessions } = (await get('/api/sessions')).json();
  const codex = sessions.find((s) => s.provider === 'Codex')!;
  assert.ok(sessions.every((s) => !!s.replyToken === (s.provider === 'Codex')));
  assert.deepEqual(
    (await post('/api/reply', { id: codex.id, token: 'wrong', message: 'Hi' })).json(),
    { status: 'unavailable' },
  );
  assert.deepEqual(calls, []);
  assert.deepEqual(
    (
      await post('/api/reply', { id: codex.id, token: codex.replyToken, message: 'Hi' })
    ).json(),
    { status: 'queued' },
  );
  assert.deepEqual(calls, ['codex']);
  const desk = (await get('/api/sessions?desk')).json();
  assert.equal(
    desk.sessions.find((s) => s.id === codex.id)!.replyToken,
    codex.replyToken,
  );
});

test('a demo reply says so and reaches no CLI', async (t) => {
  const { get, post, calls } = await setup(t, { demo: true });
  for (const { id, replyToken } of (await get('/api/sessions')).json().sessions)
    assert.deepEqual(
      (await post('/api/reply', { id, token: replyToken, message: 'Hi' })).json(),
      { status: 'simulated' },
    );
  assert.deepEqual(calls, []);
});

/** A journal with one changed PR of the account `mine`, and what the briefing shows of it. */
function storedPull() {
  const journal = openJournal(':memory:');
  const now = Date.now(),
    scope = { roots: demoConfig().roots };
  const url = 'https://github.com/example-org/bakery/pull/90';
  const answer = (id: string, reviewDecision: string) => ({
    id,
    pageInfo: { hasNextPage: false },
    nodes: [{ url, title: 'Private title', isDraft: false, reviewDecision }],
  });
  const matched = [
    { url, session: 'Codex-x', provider: 'Codex' as const, cwd: '/demo/bakery' },
  ];
  journal.pulls(
    { ...readPage(answer('mine', 'REVIEW_REQUIRED'), now - 2000), matched },
    scope,
  );
  journal.pulls(
    { ...readPage(answer('mine', 'CHANGES_REQUESTED'), now - 1000), matched },
    scope,
  );
  return {
    journal,
    answer: (id: string) => answer(id, 'CHANGES_REQUESTED'),
    titles: async ({ get }: Client) =>
      (await get('/api/briefing'))
        .json()
        .events.filter((e) => e.url)
        .map((e) => e.title),
  };
}
/** The first request starts the GitHub read, the second one uses its answer. */
const poll = async ({ get }: Client) => {
  await get('/api/sessions?desk');
  return (await get('/api/sessions?desk')).json().pullStatus.state;
};

test('stored PR events follow the watched projects and the GitHub setting', async (t) => {
  const { journal, answer, titles } = storedPull();
  for (const [change, expected] of [
    [{}, ['Private title']],
    [{ github: false }, []],
    [{ providers: ['Claude'] }, []],
    [{ roots: [['/demo/garden', 3]] }, []],
    [{ roots: [] }, []],
  ] satisfies [Partial<CityOptions['config']>, string[]][]) {
    const city = await setup(t, {
      journal,
      config: { ...demoConfig(), ...change },
      fetchPulls: async () => answer('mine'),
    });
    await poll(city);
    assert.deepEqual(await titles(city), expected, JSON.stringify(change));
  }
});

test('stored PR events stay back until GitHub confirms their account, and after a failure', async (t) => {
  const { journal, answer, titles } = storedPull();
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  let next: FetchPulls = () => new Promise(() => {});
  const start = () => setup(t, { journal, fetchPulls: () => next() });
  const pending = await start();
  assert.deepEqual(await titles(pending), [], 'before the first read');
  assert.equal(await poll(pending), 'checking');
  assert.deepEqual(await titles(pending), [], 'during the first read');

  next = async () => answer('mine');
  const city = await start();
  assert.equal(await poll(city), 'ok');
  assert.deepEqual(await titles(city), ['Private title']);
  next = async () => {
    throw Error('logged out');
  };
  t.mock.timers.tick(60000);
  assert.equal(await poll(city), 'unavailable');
  assert.deepEqual(await titles(city), [], 'after a failure');
  next = async () => answer('mine');
  t.mock.timers.tick(60000);
  assert.equal(await poll(city), 'ok');
  assert.deepEqual(await titles(city), ['Private title'], 'the same account is back');
  t.mock.timers.tick(90000);
  assert.deepEqual(await titles(city), [], 'when the last read is old');

  next = async () => ({ ...answer('other'), nodes: [] });
  const switched = await start();
  assert.deepEqual(await titles(switched), []);
  await switched.get('/api/sessions?desk');
  assert.deepEqual(
    await titles(switched),
    [],
    'another account has answered, but nothing is stored for it yet',
  );
  assert.equal(await poll(switched), 'ok');
  assert.deepEqual(await titles(switched), [], 'and no PR looks closed');
});

test('requests from other sites and hosts are refused', async (t) => {
  const { host, send, post, write, calls } = await setup(t);
  const api = { 'x-mayor-exe': '1' };
  const status = async (path: string, options: RequestOptions) =>
    (await send(path, options)).status;
  const local = host.replace('localhost', '127.0.0.1');
  assert.equal(await status('/api/sessions', { headers: { ...api, host: local } }), 200);
  for (const headers of [
    {},
    { ...api, host: 'evil.example' },
    { ...api, host: 'localhost:1' },
    { ...api, host: 'localhost' },
    { ...api, origin: 'http://evil.example' },
    { ...api, origin: 'http://' + local },
    { ...api, 'sec-fetch-site': 'cross-site' },
  ])
    for (const path of [
      '/api/sessions',
      '/api/sessions?desk',
      '/api/briefing',
      '/api/history/x',
    ])
      assert.equal(
        await status(path, { headers }),
        403,
        path + ' ' + JSON.stringify(headers),
      );
  for (const path of ['/api/reply', '/api/checkpoint']) {
    for (const headers of [
      { 'sec-fetch-site': 'cross-site' },
      { 'sec-fetch-site': '' },
      { origin: 'http://evil.example' },
      { origin: '' },
      { 'x-mayor-exe': '0' },
      { 'content-type': 'text/plain' },
      { host: 'evil.example' },
    ])
      assert.equal(
        (await post(path, { at: 1 }, headers)).status,
        403,
        path + ' ' + JSON.stringify(headers),
      );
    assert.equal((await post(path, 'x'.repeat(50001))).status, 413);
    // Without a declared length.
    assert.equal(
      await status(path, {
        method: 'POST',
        body: 'x'.repeat(60000),
        headers: { ...write, 'transfer-encoding': 'chunked' },
      }),
      413,
    );
    assert.equal(await status(path, { headers: api }), 404);
  }
  assert.equal(await status('/api/sessions', { method: 'DELETE', headers: write }), 403);
  assert.deepEqual(calls, []);
});

test('only listed files are served', async (t) => {
  const { dir, send } = await setup(t);
  mkdirSync(join(dir, 'dist/assets/nested'), { recursive: true });
  writeFileSync(join(dir, 'dist/assets/desk-a1.js'), 'built()');
  writeFileSync(join(dir, 'dist/assets/nested/x.js'), '');
  writeFileSync(join(dir, 'dist/assets/private.txt'), '');
  writeFileSync(join(dir, 'dist/desk.html'), '<title>Built desk</title>');
  writeFileSync(join(dir, 'dist/secret.js'), '');
  const asset = await send('/assets/desk-a1.js');
  assert.deepEqual(
    [asset.status, asset.text, asset.headers['content-type']],
    [200, 'built()', 'text/javascript'],
  );
  for (const path of [
    '/assets/..%2f..%2fserver.ts',
    '/assets/../../server.ts',
    '/assets/..%2fsecret.js',
    '/assets/../secret.js',
    '/secret.js',
    '/assets/nested/x.js',
    '/assets/private.txt',
    '/assets/%2e%2e/secret.js',
    '/assets/',
    '/assets',
    '/assets/missing.js',
    '/.env.local',
    '/.env.example',
    '/server.js',
    '/observer.js',
    '/server/app.js',
    '/server/sessions/observer.js',
    '/test/server.test.ts',
    '/city/',
    '/city/../server.ts',
    '/package.json',
    '/dist/desk.html',
    '/desk.js',
    '/desk.css',
    '/concepts/../server.ts',
    '/concepts/..%2fserver.ts',
    '//etc/passwd',
    '/.city/journal.sqlite',
  ])
    assert.equal((await send(path)).status, 404, path);
  assert.equal((await send('/desk.html')).status, 200);
  writeFileSync(join(dir, 'dist/assets/desk-a1.css'), 'b{}');
  assert.equal((await send('/assets/desk-a1.css')).headers['content-type'], 'text/css');
  // Only formats the build writes, even when such a file exists.
  for (const name of [
    'x.html',
    'x.png',
    'x.woff2',
    'x.json',
    'x.js.map',
    'x.JS',
    'x.constructor',
    'x.__proto__',
    'x.toString',
    'constructor',
    'js',
  ]) {
    writeFileSync(join(dir, 'dist/assets', name), 'private');
    const { status, text } = await send('/assets/' + name);
    assert.deepEqual([status, text], [404, ''], name);
  }
});

test('built pages have a strict policy and a readable message when missing', async (t) => {
  const { dir, send } = await setup(t);
  const policy =
    "default-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
  const pages = [
    ['/', 'index'],
    ['/index.html', 'index'],
    ['/desk.html', 'desk'],
    ['/district.html', 'district'],
  ];
  for (const [path] of pages) {
    const page = await send(path);
    assert.equal(page.status, 503);
    assert.match(page.headers['content-type']!, /html/);
    assert.match(page.text, /npm run build/);
    assert.doesNotMatch(page.text, /<script|<style|\sstyle=|\son\w+=|works without/);
    assert.equal(page.headers['content-security-policy'], policy);
  }
  mkdirSync(join(dir, 'dist'));
  for (const [, name] of pages)
    writeFileSync(join(dir, 'dist', name + '.html'), '<title>Built ' + name + '</title>');
  for (const [path, name] of pages)
    for (const query of ['', '?filter=x']) {
      const page = await send(path + query);
      assert.deepEqual(
        [page.status, page.text],
        [200, '<title>Built ' + name + '</title>'],
      );
      assert.match(page.headers['content-type']!, /html/);
      assert.equal(page.headers['content-security-policy'], policy);
    }
  // Refusals and data carry it too. No address is exempt.
  for (const path of ['/concepts/index.html', '/api/sessions'])
    assert.equal((await send(path)).headers['content-security-policy'], policy);
});

test('sources, tests and earlier addresses are not served, with or without a build', async (t) => {
  const { dir, send } = await setup(t);
  const refused = async () => {
    for (const path of [
      '/concepts/',
      '/concepts/index.html',
      '/concepts/desk.html',
      '/concepts/desk.js',
      '/concepts/map/pixels.js',
      '/concepts/harbor.js',
      '/concepts/map/harbor.css',
      '/concepts/city.png',
      '/concepts/jersey.woff2',
      '/concepts/FONT-LICENSE.txt',
      '/concepts/README.md',
      '/city/live.js',
      '/city/live.css',
      '/live.js',
      '/live.js?v=1',
      '/harbor.js',
      '/blocks.js',
      '/live.css',
      '/web/index.html',
      '/web/src/desktop/main.tsx',
      '/src/desktop/main.tsx',
      '/shared/contracts.ts',
      '/node_modules/three/package.json',
      '/vite.config.ts',
      '/tsconfig.json',
      '/server.ts',
      '/server/app.ts',
      '/server/config.ts',
      '/server/sessions/observer.ts',
      '/test/server.test.ts',
      '/assets/city-a1.ts',
    ])
      assert.equal((await send(path)).status, 404, path);
  };
  await refused();
  mkdirSync(join(dir, 'dist/assets'), { recursive: true });
  for (const name of ['index.html', 'live.js', 'assets/city-a1.ts'])
    writeFileSync(join(dir, 'dist', name), 'built');
  await refused();
});

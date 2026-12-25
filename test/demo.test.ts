import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crowdSize, demoCity } from '../server/demo/demo.ts';
import { demoConfig, writeLogs } from '../server/demo/fixtures.ts';
import { threadId } from '../shared/demo/logs.ts';
import { CHANGES_PR, CLOSED_PR, DRAFT_PR, LIGHTHOUSE_PR } from '../shared/demo/pulls.ts';
import { observer } from '../server/sessions/observer.ts';
import { listen } from '../server/app.ts';

import type { Session, Snapshot, Journal } from '../shared/contracts.ts';
const count = (list: Session[], key: 'state') =>
  list.reduce<Record<string, number>>(
    (all, item) => ({ ...all, [item[key]]: (all[item[key]] || 0) + 1 }),
    {},
  );

test('fixtures cover every state at a fixed time', (t) => {
  const home = mkdtempSync(join(tmpdir(), 'city-fixtures-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const now = Date.parse('2026-02-03T04:05:06Z');
  const logs = writeLogs(home, { now });
  const scan = observer(demoConfig().roots, home);
  const { sessions, warnings } = scan(now);
  assert.deepEqual(warnings, []);
  assert.deepEqual(count(sessions, 'state'), {
    running: 3,
    decide: 2,
    failed: 1,
    quiet: 1,
    done: 4,
    waiting: 1,
  });
  const greenhouse = sessions.find((s) => s.thread === threadId('Claude', 10));
  assert.deepEqual(
    [greenhouse!.background!.length, greenhouse!.quietTasks!.length],
    [2, 1],
  );
  assert.ok(
    !scan.events().some((e) => e.session === 'Claude-' + threadId('Claude', 2)),
    'its tool error is not an event',
  );
  const later = now + 9.5 * 60000;
  logs.advance(later);
  assert.equal(count(scan(later).sessions, 'state').running, 3);
});

test('the demo answers every endpoint with fictional data only', async (t) => {
  const { city, home, close } = demoCity({ agents: 50 });
  t.after(() => {
    city.close();
    close();
  });
  const port = await listen(city, 0);
  const bodies: string[] = [];
  const get = async (path: string) => {
    const response = await fetch('http://127.0.0.1:' + port + path, {
      headers: { 'X-Mayor-Exe': '1' },
    });
    assert.equal(response.status, 200);
    bodies.push(await response.text());
    return JSON.parse(bodies.at(-1)!);
  };
  // PR events wait for the first GitHub answer.
  await get('/api/sessions?desk');
  const report = await get('/api/briefing');
  const pulls = ({ events }: Journal) =>
    events
      .filter((e) => e.url)
      .map((e) => [e.kind, e.url])
      .sort();
  const expected = [
    ['pr-changed', CHANGES_PR],
    ['pr-closed', CLOSED_PR],
  ];
  assert.equal(report.scannedAt - report.checkpoint > 7.9 * 3600000, true);
  assert.deepEqual(pulls(report), expected);
  assert.deepEqual(report.gaps, []);
  await get('/api/sessions?desk');
  const snapshot: Snapshot & {
    sessions: (Session & { pulls: NonNullable<Session['pulls']> })[];
  } = await get('/api/sessions?desk');
  // Branch matches are recorded one poll later.
  await get('/api/sessions?desk');
  assert.deepEqual(
    pulls(await get('/api/briefing')),
    expected,
    'matching the open PRs adds nothing',
  );
  assert.equal(snapshot.demo, true);
  assert.deepEqual(snapshot.warnings, []);
  assert.equal(snapshot.sessions.length, 62);
  assert.equal(snapshot.pullStatus!.open, 4);
  const linked = snapshot.sessions.filter((s) => s.pulls!.length);
  assert.equal(linked.length, 4);
  const shared = linked.filter((s) => s.pulls!.some((p) => p.url === LIGHTHOUSE_PR));
  assert.deepEqual(
    shared
      .map((s) => s.pulls!.map((p) => [p.number, p.evidence]))
      .sort((a, b) => a.length - b.length),
    [
      [[42, 'branch']],
      [
        [42, 'record'],
        [45, 'mention'],
      ],
    ],
  );
  assert.ok(
    shared[0].pulls!.concat(shared[1].pulls!).find((p) => p.url === DRAFT_PR)!.draft,
  );
  assert.ok(linked.some((s) => s.pulls![0].title.length > 200));
  const { entries } = await get('/api/history/Claude-' + threadId('Claude', 11));
  for (const tag of ['<table>', '<pre>', '<ol>'])
    assert.ok(entries.at(-1).html.includes(tag));
  assert.ok(snapshot.sessions.every((s) => s.cwd.startsWith('/demo/')));
  assert.ok(
    (await get('/api/sessions')).sessions.every(
      (s: Session) => !!s.replyToken === (s.provider === 'Codex'),
    ),
  );
  for (const path of [homedir(), home, tmpdir()])
    assert.ok(!bodies.some((body) => body.includes(path)));
  close();
  assert.equal(existsSync(home), false);
});

test('the demo command starts without a home directory and cleans up when stopped', async (t) => {
  const temporary = mkdtempSync(join(tmpdir(), 'city-demo-'));
  t.after(() => rmSync(temporary, { recursive: true, force: true }));
  const server = fileURLToPath(new URL('../server.ts', import.meta.url));
  // An empty PATH makes git, gh and the provider CLIs unreachable.
  const child = spawn(process.execPath, [server, '--demo', '--agents=3'], {
    env: { PORT: '0', HOME: join(temporary, 'missing'), TMPDIR: temporary, PATH: '' },
  });
  t.after(() => {
    child.kill('SIGKILL');
  });
  let errors = '';
  child.stderr.on('data', (chunk) => (errors += chunk));
  const url = await new Promise<string>((resolve, reject) => {
    child.stdout.on('data', (chunk) => resolve(/http:\S+/.exec(chunk)![0]));
    child.on('exit', () => reject(Error(errors)));
  });
  assert.equal(readdirSync(temporary).length, 1);
  const snapshot = (await (
    await fetch(url.replace('localhost', '127.0.0.1') + '/api/sessions', {
      headers: { 'X-Mayor-Exe': '1' },
    })
  ).json()) as Snapshot;
  assert.equal(snapshot.sessions.length, 15);
  child.kill('SIGTERM');
  await new Promise((resolve) => child.on('exit', resolve));
  assert.deepEqual(readdirSync(temporary), []);
  assert.equal(errors, '');
});

test('the crowd size is limited', () => {
  assert.deepEqual(crowdSize(['--demo']), {});
  assert.deepEqual(crowdSize(['--demo', '--agents=50']), { agents: 50 });
  assert.deepEqual(crowdSize(['--demo', '--active=200']), { active: 200 });
  for (const bad of [
    '--agents',
    '--agents=0',
    '--agents=201',
    '--agents=x',
    '--active',
    '--active=0',
    '--active=201',
  ])
    assert.throws(() => crowdSize([bad]), /--agents.*--active/);
  assert.throws(() => crowdSize(['--agents=5', '--active=5']), /either/);
});

test('--active fills one district with exactly that many working sessions, which stay working', (t) => {
  const now = Date.parse('2026-02-03T04:05:06Z'),
    { roots, districts } = demoConfig();
  const railway = districts.findIndex((d) => d.name === 'Railway');
  const scanned = (options: { active?: number }) => {
    const home = mkdtempSync(join(tmpdir(), 'city-active-'));
    t.after(() => rmSync(home, { recursive: true, force: true }));
    return { logs: writeLogs(home, { now, ...options }), scan: observer(roots, home) };
  };
  const usual = scanned({})
    .scan(now)
    .sessions.map((s) => s.id)
    .sort();
  for (const active of [10, 50, 200]) {
    const { logs, scan } = scanned({ active });
    for (const at of [now, now + 9 * 60000, now + 18 * 60000]) {
      if (at > now) logs.advance(at);
      const { sessions } = scan(at),
        here = sessions.filter((s) => s.i === railway);
      assert.deepEqual(count(here, 'state'), { running: active });
      assert.deepEqual(
        sessions
          .filter((s) => s.i !== railway)
          .map((s) => s.id)
          .sort(),
        usual,
        'the other districts are as before',
      );
    }
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { pullTracker, readPage } from '../server/pulls.ts';
import { matchPulls as match, notePulls, repoName } from '../shared/logs/pulls.ts';

import type { PullPage, PullRead, TrackerOptions } from '../server/pulls.ts';
import type { Signals } from '../shared/logs/pulls.ts';
import type { Session } from '../shared/contracts.ts';
type Row = Partial<Session>;
const pr = {
  url: 'https://github.com/team/app/pull/12',
  headRepository: { nameWithOwner: 'Team/app' },
  isDraft: false,
  headRefName: 'fix',
  reviewDecision: 'REVIEW_REQUIRED',
  title: 'Fix styles',
  createdAt: '2026-01-01T03:04:05Z',
  updatedAt: '2026-01-02T03:04:05Z',
};
const tick = () => new Promise((resolve) => setImmediate(resolve));
const says = (text: string) => ({
  type: 'assistant',
  message: { content: [{ type: 'text', text }] },
});
/** A GitHub answer. */
const page = (nodes: unknown, extra = {}) => ({
  id: 'U_viewer',
  nodes,
  pageInfo: { hasNextPage: false },
  ...extra,
});
const matchPulls = (nodes: unknown, signals: Signals, repo?: string) =>
  match(readPage(page(nodes), 0).open, signals, repo);

test('remotes are reduced to owner/repo on github.com, without credentials', () => {
  for (const remote of [
    'https://github.com/Team/app.git',
    'https://github.com/team/app/',
    'https://user:token@github.com/team/app.git',
    'https://token@github.com:443/team/app',
    'git@github.com:Team/app.git',
    'github.com:team/app',
    'ssh://git@github.com/team/app.git',
    'ssh://git:token@github.com:22/team/app',
    ' https://github.com/team/app\n',
  ])
    assert.equal(repoName(remote), 'team/app', remote);
  for (const remote of [
    'https://github.com@evil.example/a/b',
    'https://github.com:x@evil.example/a/b',
    'https://evil.example/github.com/a/b',
    'https://evil.example/@github.com/a/b',
    'https://evil.example\\@github.com/a/b',
    'https://evil.example#@github.com/a/b',
    'https://evil.example?@github.com/a/b',
    'https://github.com.evil.example/a/b',
    'https://notgithub.com/a/b',
    'https://www.github.com/a/b',
    'git@github.com.evil.example:a/b',
    'git@evil.example:github.com/a/b',
    'git@github.com@evil.example:a/b',
    'https://github.com/a',
    'https://github.com/a/b/c',
    'http://github.com/a/b',
    '/srv/github.com/a/b',
    '',
    null,
    undefined,
    {},
  ])
    assert.equal(repoName(remote), undefined, String(remote));
});

test('same branch requires the right repository and excludes default branches', () => {
  const s: Signals = {};
  notePulls(s, {
    type: 'session_meta',
    payload: { git: { branch: 'fix', repository_url: 'git@github.com:Team/app.git' } },
  });
  assert.deepEqual(matchPulls([pr], s, s.repo), [
    {
      url: pr.url,
      repository: 'team/app',
      number: 12,
      title: 'Fix styles',
      draft: false,
      review: 'required',
      updatedAt: Date.parse(pr.updatedAt),
      evidence: 'branch',
      match: 'Branch fix',
    },
  ]);
  assert.deepEqual(matchPulls([pr], s, 'team/other'), []);
  for (const branch of ['main', 'master', 'HEAD'])
    assert.deepEqual(
      matchPulls([{ ...pr, headRefName: branch }], { branch }, s.repo),
      [],
    );
  const trunk = {
    ...pr,
    headRefName: 'trunk',
    headRepository: { nameWithOwner: 'team/app', defaultBranchRef: { name: 'trunk' } },
  };
  assert.deepEqual(matchPulls([trunk], { branch: 'trunk' }, s.repo), []);
  // A deleted fork has no head repository.
  assert.deepEqual(matchPulls([{ ...pr, headRepository: null }], s, s.repo), []);
});

test('only the known review decisions are passed on', () => {
  const review = (reviewDecision: unknown) =>
    readPage(page([{ ...pr, reviewDecision }]), 0).open[0].review;
  assert.deepEqual(['APPROVED', 'CHANGES_REQUESTED', 'REVIEW_REQUIRED'].map(review), [
    'approved',
    'changes',
    'required',
  ]);
  for (const unknown of [
    null,
    '',
    'approved',
    'OTHER',
    'constructor',
    '__proto__',
    ['APPROVED'],
  ])
    assert.equal(review(unknown), 'none');
});

test('agent references and Claude PR records match exact open URLs only', () => {
  const s: Signals = {};
  notePulls(s, { type: 'user', message: { content: pr.url } });
  notePulls(s, { type: 'event_msg', payload: { type: 'user_message', message: pr.url } });
  assert.deepEqual(matchPulls([pr], s), []);
  for (const [row, evidence] of [
    [{ type: 'pr-link', prUrl: pr.url }, 'record'],
    [says(pr.url), 'mention'],
    [
      {
        type: 'event_msg',
        payload: { type: 'task_complete', last_agent_message: 'See ' + pr.url },
      },
      'mention',
    ],
  ] as const) {
    const info: Signals = {};
    notePulls(info, row);
    const hits = matchPulls(
      [
        { ...pr, isDraft: true },
        { ...pr, url: pr.url + '3' },
      ],
      info,
    );
    assert.deepEqual(
      hits.map((p) => [p.number, p.draft, p.evidence]),
      [[12, true, evidence]],
    );
  }
});

test('a provider record wins over a mention in either order and over the branch', () => {
  for (const rows of [
    [says(pr.url), { type: 'pr-link', prUrl: pr.url }],
    [{ type: 'pr-link', prUrl: pr.url }, says(pr.url)],
  ]) {
    const s = { branch: 'fix' };
    for (const row of rows) notePulls(s, row);
    assert.equal(matchPulls([pr], s, 'team/app')[0].evidence, 'record');
  }
  const s: Signals = {};
  notePulls(s, { type: 'pr-link', prUrl: pr.url });
  for (let i = 100; i < 200; i++)
    notePulls(s, says('https://github.com/team/app/pull/' + i));
  assert.equal(s.links!.size, 32);
  assert.equal(matchPulls([pr], s)[0].evidence, 'record');
});

/** Poll like the Desk does, with a manual clock. */
function setup(
  read: (call: number) => PullPage | Promise<PullPage>,
  options: Partial<TrackerOptions> = {},
) {
  let now = 0,
    calls = 0;
  const reads: PullRead[] = [];
  const attach = pullTracker(
    async () => {
      calls++;
      return read(calls);
    },
    async () => 'https://user:token@github.com/team/app.git',
    { enabled: true, clock: () => now, onMatch: (read) => reads.push(read), ...options },
  );
  return {
    reads,
    get calls() {
      return calls;
    },
    async poll(at: number, rows: Row[], signals: (id: string) => Signals | undefined) {
      now = at;
      const status = attach(rows as Session[], signals);
      await tick();
      return status;
    },
  };
}

test('desk caches open results, drops closed PRs and reports failures', async () => {
  const github = setup((call) => {
    if (call === 3) throw Error();
    return page(call === 1 ? [pr] : []);
  });
  const rows: Row[] = [{ cwd: '/app' }];
  const poll = (at: number) => github.poll(at, rows, () => ({ branch: 'fix' }));
  assert.deepEqual(await poll(0), {
    state: 'checking',
    message: 'Checking GitHub…',
    checkedAt: null,
    open: null,
  });
  assert.equal(rows[0].pulls, undefined);
  await poll(1);
  assert.deepEqual(await poll(2), { state: 'ok', message: '', checkedAt: 0, open: 1 });
  assert.equal(rows[0].pulls!.length, 1);
  assert.equal(github.calls, 1);
  await poll(60000);
  assert.equal(
    rows[0].pulls!.length,
    1,
    'the last answer stays while the next one loads',
  );
  assert.equal((await poll(60001)).open, 0);
  assert.deepEqual(rows[0].pulls, []);
  await poll(120000);
  const status = await poll(120001);
  assert.equal(status.state, 'unavailable');
  assert.match(status.message, /unavailable/);
  assert.equal(status.checkedAt, 60000);
  assert.equal(status.open, null);
  assert.equal(rows[0].pulls, undefined);
});

test('the listener gets each successful read, and again only when its matches change', async () => {
  const other = {
    ...pr,
    url: 'https://github.com/team/app/pull/13',
    headRefName: 'elsewhere',
  };
  const github = setup((call) => {
    if (call === 2) throw Error();
    return page([pr, other]);
  });
  const a: Row = { id: 'Codex-a', provider: 'Codex', cwd: '/app' },
    b: Row = { id: 'Claude-b', provider: 'Claude', cwd: '/app/docs' };
  const signals = (id: string): Signals =>
    id === a.id ? { branch: 'fix' } : { links: new Map([[pr.url, 'record' as const]]) };
  const matches = () =>
    github.reads.map((read) => [read.at, read.matched.map((match) => match.session)]);
  await github.poll(0, [a, b], signals);
  assert.deepEqual(matches(), [], 'nothing while checking');
  await github.poll(1, [a, b], signals);
  await github.poll(2, [a, b], signals);
  await github.poll(3, [b, a], signals);
  // The branch match needs the Git remote, which is read after the first answer.
  assert.deepEqual(matches(), [
    [0, [b.id]],
    [0, [a.id, b.id]],
  ]);
  const [, { open, matched, partial }] = github.reads;
  assert.deepEqual(matched[0], {
    url: pr.url,
    session: a.id,
    provider: 'Codex',
    cwd: '/app',
  });
  assert.deepEqual(
    [partial, open.map((p) => [p.number, p.createdAt])],
    [false, [12, 13].map((n) => [n, Date.parse(pr.createdAt)])],
  );
  assert.deepEqual(
    Object.keys(a.pulls![0]).sort(),
    [
      'draft',
      'evidence',
      'match',
      'number',
      'repository',
      'review',
      'title',
      'updatedAt',
      'url',
    ],
    'internal fields stay off the wire',
  );
  await github.poll(60000, [a, b], signals);
  await github.poll(60001, [a, b], signals);
  assert.equal(github.reads.length, 2, 'nothing after a failure');
  await github.poll(120000, [], signals);
  await github.poll(120001, [], signals);
  assert.deepEqual(matches().slice(2), [[120000, []]]);
  assert.ok(!JSON.stringify([github.reads, a, b]).includes('token'));
});

test('an incomplete answer is a failure, so nothing in it can look closed', async () => {
  const without = (key: keyof typeof pr) => {
    const { [key]: _, ...rest } = pr;
    return rest;
  };
  const bad = [
    {},
    page(null),
    page([], { id: undefined }),
    page([], { id: '' }),
    page([], { pageInfo: undefined }),
    page([], { pageInfo: {} }),
    page([], { errors: [{ type: 'FORBIDDEN' }] }),
    ...[
      null,
      {},
      { ...pr, url: 'https://evil.example/a/b/pull/1' },
      ...(['title', 'isDraft', 'reviewDecision'] as const).map(without),
    ].map((node) => page([pr, node])),
  ];
  for (const answer of bad) {
    const github = setup(() => answer);
    await github.poll(0, [], () => undefined);
    const status = await github.poll(1, [], () => undefined);
    assert.deepEqual(
      [status.state, status.open, github.reads],
      ['unavailable', null, []],
      JSON.stringify(answer),
    );
  }
});

test('the account is only known by a hash', () => {
  const read = (id: string) => readPage(page([pr], { id }), 0);
  assert.ok(!JSON.stringify(read('U_viewer')).includes('U_viewer'));
  assert.ok(Number.isSafeInteger(read('U_viewer').account));
  assert.equal(read('U_viewer').account, read('U_viewer').account);
  assert.notEqual(read('U_viewer').account, read('U_other').account);
});

test('the account is only reported after a current, successful read', async () => {
  let now = 0,
    calls = 0;
  const attach = pullTracker(
    async () => {
      if (++calls === 2) throw Error();
      return page([pr], { id: calls === 1 ? 'U_a' : 'U_b' });
    },
    async () => '',
    { enabled: true, clock: () => now },
  );
  const rows: Row[] = [{ id: 'a', cwd: '/app' }],
    signals = () => ({ links: new Map([[pr.url, 'record' as const]]) });
  const poll = async (at: number) => {
    now = at;
    const { state } = attach(rows as Session[], signals);
    await tick();
    return state;
  };
  assert.equal(attach.account(), undefined);
  await poll(0);
  const first = attach.account();
  assert.ok(first);
  assert.equal(await poll(59999), 'ok');
  await poll(60000);
  assert.equal(attach.account(), undefined, 'after a failure');
  assert.equal(await poll(60001), 'unavailable');
  await poll(120000);
  assert.ok(attach.account() && attach.account() !== first);
  assert.equal(await poll(120001), 'ok');
  // Nobody has asked for a while.
  now = 120000 + 90000;
  assert.equal(attach.account(), undefined);
  assert.equal(attach(rows as Session[], signals).state, 'checking');
  assert.equal(rows[0].pulls, undefined, 'old badges go too');
});

test('a failing listener does not affect badges', async () => {
  const github = setup(() => page([pr]), {
    onMatch() {
      throw Error('disk full');
    },
  });
  const rows: Row[] = [{ id: 'a', cwd: '/app' }];
  const signals = () => ({ links: new Map([[pr.url, 'record' as const]]) });
  await github.poll(0, rows, signals);
  assert.equal((await github.poll(1, rows, signals)).state, 'ok');
  assert.equal(rows[0].pulls!.length, 1);
});

test('one session with two PRs keeps one after the PR it shares closes', async () => {
  const draft = {
    ...pr,
    url: 'https://github.com/team/app/pull/13',
    headRefName: 'next',
    isDraft: true,
  };
  const github = setup((call) => page(call === 1 ? [pr, draft] : [draft]));
  const rows: Row[] = [
    { id: 'a', cwd: '/app' },
    { id: 'b', cwd: '/app' },
  ];
  const [a, b] = [{ branch: 'fix', repo: 'team/app' }, {}];
  notePulls(b, { type: 'pr-link', prUrl: pr.url });
  notePulls(b, says('Draft: ' + draft.url));
  const signals = (id: string) => (id === 'a' ? a : b);
  const matching = () =>
    rows.filter((t) => t.pulls!.length).map((t) => [t.id, t.pulls!.map((p) => p.number)]);
  await github.poll(0, rows, signals);
  await github.poll(1, rows, signals);
  assert.deepEqual(matching(), [
    ['a', [12]],
    ['b', [12, 13]],
  ]);
  await github.poll(60000, rows, signals);
  await github.poll(60001, rows, signals);
  assert.deepEqual(matching(), [['b', [13]]]);
});

test('reads never overlap, a page limit is reported and GitHub is off by default', async () => {
  let finish!: (value: PullPage) => void;
  const slow = setup(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await slow.poll(0, [], () => undefined);
  assert.equal((await slow.poll(200000, [], () => undefined)).state, 'checking');
  assert.equal(slow.calls, 1);
  finish(page([pr], { pageInfo: { hasNextPage: true } }));
  await tick();
  const status = await slow.poll(200001, [], () => undefined);
  assert.deepEqual([status.state, status.open], ['partial', 1]);
  assert.equal(slow.reads[0].partial, true);

  const off = setup(() => assert.fail('GitHub was read'), { enabled: undefined });
  const rows: Row[] = [{ cwd: '/app' }];
  assert.equal((await off.poll(0, rows, () => ({ branch: 'fix' }))).state, 'off');
  assert.equal(rows[0].pulls, undefined);
  assert.deepEqual([off.calls, off.reads], [0, []]);
});

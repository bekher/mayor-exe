import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chmodSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openJournal } from '../server/journal.ts';

const minute = 60000,
  hour = 60 * minute,
  day = 24 * hour;
const now = Date.parse('2026-03-01T12:00:00Z');
import type { Scope } from '../server/journal.ts';
import type { SessionEvent } from '../server/sessions/observer.ts';
import type { OpenPull, PullMatch } from '../shared/logs/pulls.ts';
import type { Journal } from '../shared/contracts.ts';
const roots: Scope['roots'] = [
  ['/work/app', 0],
  ['/work/site', 3],
];
const mark = (at: number, extra: Partial<SessionEvent> = {}): SessionEvent => ({
  kind: 'finished',
  at,
  session: 'Codex-1',
  provider: 'Codex',
  title: 'Build',
  reason: 'Provider reported the end of a turn.',
  cwd: '/work/app',
  ...extra,
});
const pull = (number: number, extra: Partial<OpenPull> = {}): OpenPull => ({
  url: 'https://github.com/team/app/pull/' + number,
  repository: 'team/app',
  number,
  title: 'PR ' + number,
  draft: false,
  review: 'required',
  createdAt: null,
  updatedAt: null,
  ...extra,
});
/** A session that refers to a PR. */
const on = (number: number, extra: Partial<PullMatch> = {}): PullMatch => ({
  url: pull(number).url,
  session: 'Codex-1',
  provider: 'Codex',
  cwd: '/work/app',
  ...extra,
});
const kinds = (report: Journal) => report.events.map((e) => e.kind + ' ' + e.title);

/** A journal with short forms for PR reads and reports. Read times are relative to `now`. */
function follow(file = ':memory:') {
  const journal = openJournal(file);
  return {
    journal,
    read: (
      offset: number,
      open: OpenPull[],
      matched: PullMatch[],
      {
        account = 1,
        partial = false,
        scope = { roots },
      }: { account?: number; partial?: boolean; scope?: Scope } = {},
    ) => journal.pulls({ at: now + offset, account, partial, open, matched }, scope),
    report: (options: Partial<Scope> & { account?: number; scannedAt?: number } = {}) =>
      journal.read({ scannedAt: now + hour, roots, account: 1, ...options }),
  };
}

function directory(t: test.TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'city-journal-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('events survive a restart without duplicates, in a private file', (t) => {
  const file = join(directory(t), 'data/journal.sqlite');
  let journal = openJournal(file);
  const events = [
    mark(now - hour),
    mark(now - hour, { kind: 'asked' }),
    mark(now - 2 * hour, { title: 'Untitled session' }),
  ];
  journal.record(events, now);
  journal.close();
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.equal(statSync(join(file, '..')).mode & 0o777, 0o700);
  journal = openJournal(file);
  t.after(journal.close);
  // Logs are read again from the start, now with a title.
  journal.record([...events, mark(now - 2 * hour)], now + minute);
  const report = journal.read({ scannedAt: now + minute, roots });
  assert.equal(report.available, true);
  assert.deepEqual(kinds(report), ['asked Build', 'finished Build', 'finished Build']);
  assert.deepEqual(report.events[0], {
    kind: 'asked',
    at: now - hour,
    title: 'Build',
    reason: mark(0).reason,
    session: 'Codex-1',
    provider: 'Codex',
    i: 0,
  });
});

test('events follow the projects and providers watched now', () => {
  const journal = openJournal(':memory:');
  journal.record(
    [
      mark(now - 3),
      mark(now - 2, { cwd: '/work/site/docs', provider: 'Claude', session: 'Claude-2' }),
    ],
    now,
  );
  assert.deepEqual(
    journal.read({ scannedAt: now, roots }).events.map((e) => e.i),
    [3, 0],
  );
  assert.deepEqual(
    journal.read({ scannedAt: now, roots: [['/work/site', 1]] }).events.map((e) => e.i),
    [1],
  );
  assert.deepEqual(
    journal
      .read({ scannedAt: now, roots, providers: ['Codex'] })
      .events.map((e) => e.provider),
    ['Codex'],
  );
});

test('matched PRs report their opening, changes and closure', () => {
  const { journal, read, report } = follow();
  read(
    0,
    [
      pull(1),
      pull(2, { createdAt: now - hour }),
      pull(3, { createdAt: now - 15 * day }),
      pull(4, { createdAt: now - hour }),
    ],
    [on(1), on(2), on(3)],
  );
  assert.deepEqual(
    kinds(report()),
    ['pr-opened PR 2'],
    'the first read needs no baseline',
  );
  assert.deepEqual(report().events, [
    {
      kind: 'pr-opened',
      at: now - hour,
      title: 'PR 2',
      reason: 'Pull request opened',
      url: pull(2).url,
    },
  ]);
  read(
    1,
    [pull(1), pull(2, { createdAt: now - hour, title: 'Renamed' }), pull(3)],
    [on(1), on(2), on(3)],
  );
  assert.equal(report().events.length, 1, 'only draft and review changes are events');
  read(
    2,
    [pull(1, { review: 'changes' }), pull(2, { draft: true }), pull(3)],
    [on(1), on(2), on(3)],
  );
  read(3, [pull(1, { review: 'changes' }), pull(2, { draft: true })], [on(1), on(2)]);
  read(4, [pull(1, { review: 'changes' }), pull(2, { draft: true })], [on(1), on(2)]);
  assert.deepEqual(
    report()
      .events.slice(0, 3)
      .map((e) => [e.kind, e.at, e.title, e.reason]),
    [
      ['pr-closed', now + 3, 'PR 3', 'No longer open (merged or closed)'],
      ['pr-changed', now + 2, 'PR 2', 'Converted to draft'],
      ['pr-changed', now + 2, 'PR 1', 'Review required → Changes requested'],
    ],
  );
  assert.equal(report().events.length, 4);
  assert.equal(journal.available, true);
});

test('PR events need their GitHub account and a watched project and provider, and return with them', () => {
  const { journal, read, report } = follow();
  read(0, [pull(1)], [on(1)]);
  read(1, [pull(1, { review: 'approved' })], [on(1)]);
  assert.deepEqual(kinds(report()), ['pr-changed PR 1']);
  for (const scope of [
    { roots: [] },
    { roots: [['/work/site', 3]] },
    { account: undefined },
    { account: 2 },
    { providers: ['Claude'] },
  ] satisfies Parameters<typeof report>[0][])
    assert.deepEqual(report(scope).events, [], JSON.stringify(scope));
  assert.deepEqual(kinds(report()), ['pr-changed PR 1']);
  // While a project is not watched, its PRs are neither updated nor closed.
  read(2, [], [], { scope: { roots: [] } });
  read(3, [], [], { scope: { roots, providers: ['Claude'] } });
  assert.equal(report().events.length, 1);
  read(4, [pull(1, { review: 'changes' })], [], { scope: { roots } });
  assert.equal(report().events[0].reason, 'Approved → Changes requested');
  assert.equal(journal.available, true);
});

test('unrelated PRs never reach the file', (t) => {
  const file = join(directory(t), 'journal.sqlite');
  const { journal, read } = follow(file);
  const secret = pull(77, {
    title: 'Unrelated secret',
    createdAt: now - hour,
    url: 'https://github.com/elsewhere/private/pull/77',
  });
  const elsewhere = { ...on(78), cwd: '/home/private' };
  read(0, [pull(1), secret, pull(78, { title: 'Outside secret' })], [on(1), elsewhere]);
  read(
    1,
    [pull(1, { draft: true }), { ...secret, review: 'approved' }],
    [on(1), elsewhere],
  );
  read(2, [pull(1, { draft: true })], [on(1)]);
  journal.close();
  const bytes = readFileSync(file, 'latin1');
  assert.ok(bytes.includes('PR 1'));
  for (const text of ['secret', 'elsewhere', 'pull/77', 'pull/78', '/home/private'])
    assert.ok(!bytes.includes(text), text);
});

test('a PR outlives its session, and closes once although two sessions share it', () => {
  const { read, report } = follow();
  const other = on(1, { session: 'Claude-2', provider: 'Claude', cwd: '/work/site' });
  read(0, [pull(1)], [on(1), other]);
  read(1, [pull(1)], [other]);
  read(2, [pull(1)], []);
  assert.deepEqual(report().events, [], 'a missing session is not a closed PR');
  read(3, [pull(1, { review: 'approved' })], []);
  assert.deepEqual(kinds(report()), ['pr-changed PR 1'], 'changes are still noticed');
  read(4, [], [], { partial: true });
  assert.equal(report().events.length, 1, 'a partial read never infers closure');
  read(5, [], []);
  read(6, [], []);
  assert.deepEqual(kinds(report()), ['pr-closed PR 1', 'pr-changed PR 1']);
  for (const providers of [['Codex'], ['Claude']] satisfies Scope['providers'][])
    assert.equal(report({ providers }).events.length, 2);
});

test('a check-in neither hides a read handed over later nor repeats an opened PR', () => {
  const { journal, read, report } = follow();
  read(0, [pull(1, { createdAt: now - minute })], [on(1)]);
  assert.equal(report().events.length, 1);
  journal.record([], now + minute);
  journal.checkpoint(now + minute);
  read(
    1000,
    [pull(1, { createdAt: now - minute, draft: true })],
    [on(1), on(1, { session: 'Codex-2' })],
  );
  assert.deepEqual(kinds(report()), ['pr-changed PR 1']);
});

test('a PR without a matching session is forgotten after 14 days, also with GitHub off', () => {
  for (const scan of [true, false]) {
    const { journal, read, report } = follow();
    read(0, [pull(1), pull(2)], [on(1), on(2)]);
    read(5 * day, [pull(1), pull(2)], [on(2)]);
    if (scan) journal.record([], now + 14 * day + 1);
    read(14 * day + 2, [], []);
    assert.deepEqual(kinds(report({ scannedAt: now + 14 * day + 3 })), [
      'pr-closed PR 2',
    ]);
  }
});

test('a PR change is noticed after a restart', (t) => {
  const file = join(directory(t), 'journal.sqlite');
  let { journal, read, report } = follow(file);
  read(0, [pull(1, { createdAt: now - hour }), pull(2)], [on(1), on(2)]);
  journal.close();
  ({ journal, read, report } = follow(file));
  t.after(journal.close);
  read(1, [pull(1, { createdAt: now - hour, draft: true })], [on(1)]);
  assert.deepEqual(kinds(report()).sort(), [
    'pr-changed PR 1',
    'pr-closed PR 2',
    'pr-opened PR 1',
  ]);
});

test('events are kept for 14 days and older log records are not imported again', () => {
  const journal = openJournal(':memory:');
  journal.record([mark(now - 15 * day), mark(now - 13 * day)], now);
  journal.checkpoint(now - 20 * day);
  const at = (scannedAt: number) =>
    journal.read({ scannedAt, roots }).events.map((e) => e.at);
  assert.deepEqual(at(now), [now - 13 * day]);
  journal.record([mark(now - 13 * day)], now + 2 * day);
  assert.deepEqual(at(now + 2 * day), []);
});

test('a pause longer than the log history is reported as a gap', () => {
  const journal = openJournal(':memory:');
  const gaps = (scannedAt: number) => journal.read({ scannedAt, roots }).gaps;
  journal.record([], now);
  journal.checkpoint(now);
  journal.record([], now + 23 * hour);
  assert.deepEqual(gaps(now + 23 * hour), []);
  journal.record([], now + 3 * day);
  assert.deepEqual(gaps(now + 3 * day), [{ from: now + 23 * hour, to: now + 2 * day }]);
  journal.checkpoint(now + 3 * day);
  assert.deepEqual(gaps(now + 3 * day), [], 'gaps before the window are left out');
  // Scans that could not read any provider do not count.
  journal.record([], now + 4 * day, false);
  journal.record([], now + 5 * day);
  assert.deepEqual(gaps(now + 5 * day), [{ from: now + 3 * day, to: now + 4 * day }]);
});

test('the window starts at the checkpoint, at one day, or at the retention limit', () => {
  const journal = openJournal(':memory:');
  journal.record([mark(now - 25 * hour), mark(now - 23 * hour)], now);
  let report = journal.read({ scannedAt: now, roots });
  assert.deepEqual(
    [report.checkpoint, report.since, report.events.length, report.retentionDays],
    [null, now - day, 1, 14],
  );
  journal.checkpoint(now - 16 * day);
  report = journal.read({ scannedAt: now, roots });
  assert.equal(report.since, now - 14 * day);
  assert.deepEqual(report.gaps, [{ from: now - 16 * day, to: now - 14 * day }]);
  assert.equal(report.events.length, 2);
});

test('records that reach the log late are still reported once', () => {
  const journal = openJournal(':memory:');
  journal.record([mark(now - 5 * minute)], now);
  journal.checkpoint(now);
  assert.deepEqual(journal.read({ scannedAt: now, roots }).events, []);
  journal.record(
    [mark(now - 5 * minute), mark(now - 4 * minute), mark(now - 11 * minute)],
    now + minute,
  );
  assert.deepEqual(
    journal.read({ scannedAt: now + minute, roots }).events.map((e) => e.at),
    [now - 4 * minute],
  );
  journal.checkpoint(now + minute);
  assert.deepEqual(journal.read({ scannedAt: now + minute, roots }).events, []);
});

test('checkpoints are finite, never move back and never pass the latest scan', () => {
  const journal = openJournal(':memory:');
  assert.equal(journal.checkpoint(now), null, 'nothing was scanned yet');
  journal.record([], now);
  for (const bad of [NaN, Infinity, -1, '5', null, undefined, now + 1])
    assert.equal(journal.checkpoint(bad), null);
  assert.equal(journal.checkpoint(now - 10), now - 10);
  assert.equal(journal.checkpoint(now - 20), now - 10);
  assert.equal(journal.checkpoint(now), now);
  assert.equal(journal.read({ scannedAt: now, roots }).checkpoint, now);
  assert.equal(journal.available, true);
});

/** Every method of a journal that could not be opened still answers. */
function unusable(file: string) {
  const journal = openJournal(file);
  assert.equal(journal.available, false, file);
  journal.record([mark(now)], now);
  journal.pulls(
    { at: now, account: 1, partial: false, open: [pull(1)], matched: [on(1)] },
    { roots },
  );
  assert.equal(journal.checkpoint(now), null);
  const report = journal.read({ scannedAt: now, roots, account: 1 });
  assert.deepEqual(
    [report.available, report.events, report.checkpoint],
    [false, [], null],
  );
  journal.close();
}

test('another GitHub account drops the stored PRs instead of closing them', (t) => {
  const file = join(directory(t), 'journal.sqlite');
  let { journal, read, report } = follow(file);
  journal.record([mark(now - minute)], now);
  journal.checkpoint(now - hour);
  read(
    0,
    [pull(1, { title: 'Old account' }), pull(2, { title: 'Old account' })],
    [on(1), on(2)],
  );
  read(1, [pull(1, { title: 'Old account', draft: true })], [on(1)]);
  assert.deepEqual(kinds(report()), [
    'pr-closed Old account',
    'pr-changed Old account',
    'finished Build',
  ]);
  journal.close();
  ({ journal, read, report } = follow(file));
  // Also when the first answer for the new account is incomplete.
  read(2, [pull(3)], [on(3)], { account: 2, partial: true });
  assert.deepEqual(kinds(report({ account: 2 })), ['finished Build']);
  assert.equal(report().checkpoint, now - hour);
  read(3, [pull(3, { draft: true })], [on(3)], { account: 2 });
  assert.deepEqual(
    kinds(report({ account: 2 })),
    ['pr-changed PR 3', 'finished Build'],
    'the new account is followed as usual',
  );
  read(4, [pull(1)], [on(1)]);
  assert.deepEqual(kinds(report()), ['finished Build'], 'switching back starts over');
  journal.close();
  assert.ok(!readFileSync(file, 'latin1').includes('Old account'));
});

test('titles of closed PRs are overwritten in the file', (t) => {
  const file = join(directory(t), 'journal.sqlite');
  const { journal, read } = follow(file);
  read(0, [pull(1, { title: 'Forgotten title' })], [on(1)]);
  journal.record([], now + 15 * day);
  journal.close();
  assert.ok(!readFileSync(file, 'latin1').includes('Forgotten title'));
});

test('files that are not a journal are left alone', (t) => {
  const dir = directory(t);
  const files = {
    text: 'this is not a database '.repeat(100),
    empty: '',
    short: 'SQLite format 3\0',
  };
  for (const [name, text] of Object.entries(files))
    writeFileSync(join(dir, name), text, { mode: 0o600 });
  const ours = 'PRAGMA application_id=0x43495459;PRAGMA user_version=';
  const foreign = {
    plain: '',
    unnamed: 'PRAGMA user_version=2',
    other: 'PRAGMA user_version=2;PRAGMA application_id=7',
    older: ours + 1,
    newer: ours + 3,
    wal: 'PRAGMA journal_mode=WAL;' + ours + 2,
  };
  for (const [name, sql] of Object.entries(foreign)) {
    const db = new DatabaseSync(join(dir, name));
    db.exec('CREATE TABLE notes(text);' + sql);
    db.close();
    chmodSync(join(dir, name), 0o600);
  }
  const names = readdirSync(dir);
  assert.equal(names.length, 9);
  for (const name of names) {
    const file = join(dir, name);
    const before = [readFileSync(file), statSync(file).mtimeMs];
    unusable(file);
    assert.deepEqual([readFileSync(file), statSync(file).mtimeMs], before, name);
  }
  assert.deepEqual(readdirSync(dir), names, 'no files were added');
});

test('links, shared files and shared directories are refused and keep their permissions', (t) => {
  const dir = directory(t);
  const real = join(dir, 'journal.sqlite');
  openJournal(real).close();
  const before = readFileSync(real);
  const mode = (path: string) => statSync(path).mode & 0o777;

  symlinkSync(real, join(dir, 'link'));
  symlinkSync(join(dir, 'missing'), join(dir, 'dangling'));
  for (const name of ['link', 'dangling']) unusable(join(dir, name));
  assert.equal(existsSync(join(dir, 'missing')), false);

  linkSync(real, join(dir, 'hard'));
  for (const name of ['hard', 'journal.sqlite']) unusable(join(dir, name));
  rmSync(join(dir, 'hard'));

  for (const loose of [0o640, 0o604, 0o666]) {
    chmodSync(real, loose);
    unusable(real);
    assert.equal(mode(real), loose);
  }
  chmodSync(real, 0o600);

  mkdirSync(join(dir, 'folder'));
  unusable(join(dir, 'folder'));
  // A regular file where the data directory should be.
  unusable(join(real, 'journal.sqlite'));
  symlinkSync(dir, join(dir, 'linked'));
  unusable(join(dir, 'linked/journal.sqlite'));
  mkdirSync(join(dir, 'shared'));
  for (const loose of [0o770, 0o707]) {
    chmodSync(join(dir, 'shared'), loose);
    unusable(join(dir, 'shared/journal.sqlite'));
    assert.equal(mode(join(dir, 'shared')), loose);
  }
  assert.deepEqual(readdirSync(join(dir, 'shared')), []);

  assert.deepEqual(readFileSync(real), before);
  const journal = openJournal(real);
  t.after(journal.close);
  assert.equal(journal.available, true, 'the file itself still works');
});

test('a failed write is reported, and its events are kept for the next attempt', (t) => {
  const file = join(directory(t), 'journal.sqlite');
  const journal = openJournal(file);
  t.after(journal.close);
  journal.record([], now);
  const other = new DatabaseSync(file);
  t.after(() => other.close());
  other.exec('BEGIN IMMEDIATE');
  journal.record([mark(now)], now + 1);
  assert.equal(journal.available, false);
  assert.deepEqual(journal.read({ scannedAt: now + 1, roots }).events, []);
  other.exec('ROLLBACK');
  journal.record([], now + 2);
  assert.equal(journal.available, true);
  assert.equal(journal.read({ scannedAt: now + 2, roots }).events.length, 1);
});

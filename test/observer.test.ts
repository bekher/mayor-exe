import { options, settings } from '../server/config.ts';
import { openJournal } from '../server/journal.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  utimesSync,
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  appendFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { district, observer } from '../server/sessions/observer.ts';
import { claude, codex } from '../shared/logs/progress.ts';

import type { Progress } from '../shared/logs/progress.ts';
import type { Conversation, Entry } from '../shared/logs/conversation.ts';
import type { HistoryEntry } from '../shared/contracts.ts';
function textOf(entry: Entry | undefined) {
  assert.ok(entry && 'text' in entry);
  return entry.text;
}
function htmlOf(entry: HistoryEntry) {
  assert.ok('html' in entry);
  return entry.html;
}
const projects = (home: string) =>
  settings(
    JSON.stringify([
      ['Studio', '~/dev/studio', '~/dev/studio-worktrees'],
      ['Workshop', '~/dev/workshop'],
      ['Park'],
      ['Lab', '~/dev/workshop/security'],
    ]),
    home,
  ).roots;

const id = '10000000-0000-4000-8000-123456789abc';
const timestamp = new Date().toISOString();
const event = (type: string, extra = {}) => ({
  timestamp,
  type: 'event_msg',
  payload: { type, ...extra },
});
const line = (row: unknown) => JSON.stringify(row) + '\n';
function setup(t: import('node:test').TestContext) {
  const home = mkdtempSync(join(tmpdir(), 'city-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const cwd = join(home, 'dev/studio');
  const project = join(home, '.claude/projects', cwd.replace(/[^a-z0-9]/gi, '-'));
  const logs = join(home, '.codex/sessions/2026/01/01');
  for (const dir of [project, logs, join(home, '.claude/sessions')])
    mkdirSync(dir, { recursive: true });
  return {
    home,
    scan: observer(projects(home), home),
    cwd,
    file: join(logs, 'rollout.jsonl'),
    chat: join(project, id + '.jsonl'),
  };
}

test('directory boundaries and security district', () => {
  const map = (path: string) => district(projects('/home/me'), '/home/me/dev/' + path);
  assert.equal(map('studio-worktrees/example'), 0);
  assert.equal(map('studio/repo'), 0);
  assert.equal(map('workshop/research'), 1);
  assert.equal(map('workshop/security/x'), 3);
  assert.equal(map('studio-personal'), undefined);
  assert.equal(map('studio/../private'), undefined);
});

test('Codex append, partial records, quiet threshold and replacement', (t) => {
  const { file, cwd, scan } = setup(t);
  const meta = line({ type: 'session_meta', payload: { cwd, id } });
  writeFileSync(file, meta + line(event('task_started')));
  assert.equal(scan().sessions[0].state, 'running');
  assert.equal(scan(Date.now() + 610000).sessions[0].state, 'quiet');
  const done = line(event('task_complete', { last_agent_message: 'Finished ✓' }));
  appendFileSync(file, done.slice(0, -2));
  assert.equal(scan().sessions[0].state, 'running');
  appendFileSync(file, done.slice(-2) + line(event('thread_settings_applied')));
  const [s] = scan().sessions;
  assert.equal(s.state, 'done');
  assert.equal(s.event, 'Finished ✓');
  writeFileSync(file, meta + line(event('error')));
  assert.equal(scan().sessions[0].state, 'failed');
});

test('Claude ignores metadata and excludes unrelated cwd even inside an allowed folder', (t) => {
  const { chat, cwd, scan } = setup(t);
  const message = {
    content: [{ type: 'text', text: 'Continue?' }],
    stop_reason: 'end_turn',
  };
  const row = { timestamp, cwd, sessionId: id, type: 'assistant', message };
  writeFileSync(chat, line(row) + line({ type: 'system', timestamp }));
  assert.equal(scan().sessions[0].state, 'decide');
  appendFileSync(chat, line({ ...row, cwd: cwd + '-other' }));
  assert.deepEqual(scan().sessions, []);
});

test('Claude tool results clear input and expose no tool output', () => {
  const s: Progress = {};
  claude(s, {
    timestamp,
    type: 'assistant',
    message: { content: [{ type: 'tool_use', name: 'AskUserQuestion' }] },
  });
  assert.equal(s.state, 'decide');
  claude(s, {
    timestamp,
    type: 'user',
    message: { content: [{ type: 'tool_result', content: 'private' }] },
  });
  assert.equal(s.state, 'running');
  assert.ok(!JSON.stringify(s).includes('private'));
});

test('Codex approval resolves with further progress', () => {
  const s: Progress = {};
  codex(s, event('exec_approval_request'));
  assert.equal(s.state, 'decide');
  codex(s, event('agent_message', { message: 'Testing' }));
  assert.equal(s.state, 'running');
  codex(s, event('turn_aborted'));
  assert.equal(s.state, 'waiting');
});

test('selected Codex history keeps multiline replies and groups tool calls outside the roster', (t) => {
  const { file, cwd, scan } = setup(t);
  const reply = '**Done**\n\nRepeated?';
  const call = {
    type: 'response_item',
    timestamp,
    payload: { type: 'function_call', name: 'shell', arguments: 'secret' },
  };
  writeFileSync(
    file,
    [
      { type: 'session_meta', payload: { cwd, id } },
      event('user_message', { message: 'Question' }),
      call,
      call,
      event('agent_message', { message: reply }),
      event('task_complete', { last_agent_message: reply }),
    ]
      .map(line)
      .join(''),
  );
  const [session] = scan().sessions;
  assert.ok(!('entries' in session));
  const history = scan.history(session.id);
  assert.ok(history);
  assert.deepEqual(
    history.entries.map((e) => e.role),
    ['user', 'tool', 'assistant'],
  );
  assert.ok('count' in history.entries[1]);
  assert.equal(history.entries[1].count, 2);
  assert.equal(textOf(history.entries.at(-1)), reply);
  assert.ok(!JSON.stringify(history).includes('secret'));
  appendFileSync(file, line(event('user_message', { message: 'More' })));
  scan();
  assert.equal(textOf(scan.history(session.id)?.entries.at(-1)), 'More');
  assert.equal(scan.history('../other'), undefined);
});

test('Claude selects visible messages and excludes tool results, reasoning and unrelated files', (t) => {
  const { chat, cwd, scan } = setup(t);
  const row = (type: string, content: unknown) =>
    line({ type, timestamp, cwd, sessionId: id, message: { content } });
  writeFileSync(
    chat,
    row('user', 'Hello') +
      row('assistant', [
        { type: 'thinking', thinking: 'private' },
        { type: 'text', text: 'Update' },
        { type: 'tool_use', name: 'Bash', input: 'private' },
      ]) +
      row('user', [{ type: 'tool_result', content: 'private' }]),
  );
  const [session] = scan().sessions;
  const history = scan.history(session.id);
  assert.ok(history);
  assert.deepEqual(
    history.entries.map((e) => e.role),
    ['user', 'assistant', 'tool'],
  );
  assert.ok(!JSON.stringify(history).includes('private'));
  appendFileSync(chat, line({ cwd: cwd + '-elsewhere', sessionId: id }));
  scan();
  assert.equal(scan.history(session.id), undefined);
});

test('Markdown renders tables and safe links without embedded HTML or remote images', async () => {
  const { renderHistory } = await import('../shared/logs/conversation.ts');
  const text =
    '| A | B |\n|---|---|\n| **bold** | [ok](https://example.org) |\n\n<script>bad()</script> ![img](https://example.org) [bad](javascript:alert(1))';
  const html = htmlOf(
    renderHistory({ earlier: false, entries: [{ role: 'assistant', at: 1, text }] })
      .entries[0],
  );
  assert.match(html, /<table>/);
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /rel="noopener noreferrer"/);
  assert.doesNotMatch(html, /<script|<img|href="javascript/i);
  const aligned = htmlOf(
    renderHistory({
      earlier: false,
      entries: [{ role: 'assistant', at: 1, text: '| A |\n|--:|\n| 1 |' }],
    }).entries[0],
  );
  assert.match(aligned, /<td align="right">1/);
  assert.doesNotMatch(aligned, /style=/);
});

test('history stays bounded as messages accumulate', async () => {
  const { remember } = await import('../shared/logs/conversation.ts');
  const s: Conversation = { provider: 'Codex' };
  for (let i = 0; i < 120; i++)
    remember(s, event('user_message', { message: String(i) }));
  assert.equal(s.entries!.length, 100);
  assert.equal(textOf(s.entries![0]), '20');
  assert.equal(s.earlier, true);
});

test('Claude background progress keeps a finished parent visible without importing child content', (t) => {
  const { chat, cwd, scan } = setup(t);
  const dir = join(chat.slice(0, -6), 'subagents');
  mkdirSync(dir, { recursive: true });
  const ended = {
    type: 'assistant',
    timestamp,
    sessionId: id,
    cwd,
    message: {
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: 'Standing by.' }],
    },
  };
  writeFileSync(chat, line(ended));
  const meta = (agent: string, finished = false) =>
    writeFileSync(
      join(dir, 'agent-' + agent + '.meta.json'),
      JSON.stringify({
        description: 'Job ' + agent,
        requestShape: 'background',
        finished,
      }),
    );
  const log = (agent: string) => join(dir, 'agent-' + agent + '.jsonl');
  const child = (agentId: string, extra = {}) =>
    line({
      ...ended,
      agentId,
      isSidechain: true,
      message: {
        stop_reason: 'tool_use',
        content: [{ type: 'tool_use', name: 'Bash', input: 'private child data' }],
      },
      ...extra,
    });
  for (const agent of ['one', 'two', 'foreign', 'wrong', 'complete', 'other']) {
    meta(agent);
    writeFileSync(log(agent), child(agent));
  }
  appendFileSync(log('foreign'), child('foreign', { cwd: cwd + '-other' }));
  appendFileSync(
    log('wrong'),
    child('wrong', { sessionId: '11111111-1111-1111-1111-111111111111' }),
  );
  appendFileSync(log('complete'), line({ ...ended, agentId: 'complete' }));
  meta('other', true);
  const { sessions } = scan();
  assert.equal(sessions.length, 1);
  const [parent] = sessions;
  assert.equal(parent.state, 'running');
  assert.deepEqual(parent.background!.map((b) => b.name).sort(), ['Job one', 'Job two']);
  assert.ok(
    !JSON.stringify([sessions, scan.history(parent.id)]).includes('private child data'),
  );
  assert.equal(scan.history(parent.id)!.entries.length, 1);
  meta('two', true);
  assert.equal(scan().sessions[0].background!.length, 1);
  const later = Date.now() + 610000;
  assert.equal(scan(later).sessions[0].state, 'done');
  appendFileSync(log('one'), child('one', { timestamp: new Date(later).toISOString() }));
  utimesSync(log('one'), later / 1000, later / 1000);
  assert.equal(scan(later).sessions[0].at, later);
  appendFileSync(
    chat,
    line({
      ...ended,
      message: { ...ended.message, content: [{ type: 'text', text: 'Continue?' }] },
    }),
  );
  assert.equal(scan(later).sessions[0].state, 'decide');
  assert.equal(scan(later).sessions[0].background!.length, 1);
  meta('one', true);
  assert.equal(scan().sessions[0].background!.length, 0);
});

test('unfinished background tasks without recent activity are listed but change nothing', (t) => {
  const { chat, cwd, scan } = setup(t);
  const dir = join(chat.slice(0, -6), 'subagents');
  mkdirSync(dir, { recursive: true });
  const now = Date.now();
  const row = (minutes: number, extra: object) =>
    line({
      type: 'assistant',
      timestamp: new Date(now - minutes * 60000).toISOString(),
      sessionId: id,
      cwd,
      ...extra,
    });
  writeFileSync(
    chat,
    row(60, {
      message: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Done.' }] },
    }),
  );
  const alone = scan(now).sessions[0];
  for (const [agent, minutes] of [
    ['slow', 42],
    ['older', 90],
    ['stale', 1500],
  ] as const) {
    const log = join(dir, 'agent-' + agent);
    writeFileSync(
      log + '.meta.json',
      JSON.stringify({ description: 'Job ' + agent, requestShape: 'background' }),
    );
    writeFileSync(
      log + '.jsonl',
      row(minutes, {
        agentId: agent,
        message: { content: [{ type: 'tool_use', name: 'Read' }] },
      }),
    );
    // The file itself was last written when the task went quiet.
    utimesSync(
      log + '.jsonl',
      (now - minutes * 60000) / 1000,
      (now - minutes * 60000) / 1000,
    );
  }
  const [session] = scan(now).sessions;
  assert.deepEqual(session.quietTasks, [
    { id: 'slow', name: 'Job slow', at: now - 42 * 60000, tool: 'Read' },
    { id: 'older', name: 'Job older', at: now - 90 * 60000, tool: 'Read' },
  ]);
  assert.deepEqual({ ...session, quietTasks: [] }, alone);
  // They do not keep an old session on screen either.
  assert.deepEqual(scan(now + 23.5 * 3600000).sessions, []);
});

test('journal marks carry provider times and no message text, and repeat only after a restart', (t) => {
  const { scan, file, chat, cwd, home } = setup(t);
  const at = Date.parse(timestamp);
  writeFileSync(
    file,
    [
      { type: 'session_meta', payload: { cwd, id } },
      event('user_message', { message: 'secret prompt' }),
      event('task_complete', { last_agent_message: 'secret answer' }),
      event('exec_approval_request'),
      event('error', { message: 'secret failure' }),
      event('turn_aborted'),
    ]
      .map(line)
      .join(''),
  );
  const say = (content: unknown, extra = {}) =>
    line({
      type: 'assistant',
      timestamp,
      cwd,
      sessionId: id,
      message: { content, ...extra },
    });
  writeFileSync(
    chat,
    say([{ type: 'text', text: 'secret question?' }], { stop_reason: 'end_turn' }) +
      say([{ type: 'tool_use', name: 'ExitPlanMode', input: 'secret plan' }]) +
      say([{ type: 'thinking', thinking: 'secret' }], { stop_reason: 'end_turn' }) +
      line({
        type: 'assistant',
        timestamp,
        cwd,
        sessionId: id,
        isSidechain: true,
        message: { stop_reason: 'end_turn', content: [] },
      }) +
      line({
        type: 'user',
        timestamp,
        cwd,
        sessionId: id,
        message: {
          content: [{ type: 'tool_result', is_error: true, content: 'secret' }],
        },
      }),
  );
  const sessions = scan().sessions;
  assert.equal(
    sessions.find((s) => s.provider === 'Claude')!.state,
    'failed',
    'a tool error still shows as a state',
  );
  const events = scan.events();
  assert.deepEqual(
    events.map((e) => [e.session, e.kind]),
    [
      ['Codex-' + id, 'finished'],
      ['Codex-' + id, 'asked'],
      ['Codex-' + id, 'failed'],
      ['Claude-' + id, 'asked'],
      ['Claude-' + id, 'asked'],
    ],
  );
  assert.ok(
    events.every((e) => e.at === at && e.cwd === cwd && e.title === 'Untitled session'),
  );
  assert.ok(!JSON.stringify(events).includes('secret'));
  assert.deepEqual(scan.events(), []);
  scan();
  assert.deepEqual(scan.events(), [], 'unchanged logs add nothing');
  appendFileSync(file, line(event('task_complete')));
  scan();
  assert.deepEqual(
    scan.events().map((e) => e.kind),
    ['finished'],
  );
  // A new process reads everything again. The journal removes these duplicates.
  const restarted = observer(projects(home), home);
  restarted();
  const again = restarted.events();
  assert.equal(again.length, 6);
  const journal = openJournal(':memory:');
  journal.record([...events, ...again], Date.now());
  // The two finished and the two asked marks share a timestamp here.
  assert.equal(
    journal.read({ scannedAt: Date.now(), roots: projects(home) }).events.length,
    4,
  );
});

test('credentials in a recorded Git remote are not kept', (t) => {
  const { scan, file, cwd } = setup(t);
  const git = {
    branch: 'fix',
    repository_url: 'https://user:s3cret@github.com/Team/app.git',
  };
  writeFileSync(
    file,
    line({ type: 'session_meta', payload: { cwd, id, git } }) +
      line(event('task_started')),
  );
  const snapshot = scan();
  const signals = scan.signals('Codex-' + id);
  assert.equal(signals!.repo, 'team/app');
  assert.ok(!JSON.stringify([snapshot, signals, scan.events()]).includes('s3cret'));
});

test('sessions outside the configured projects leave no journal marks', (t) => {
  const { chat, file, cwd, scan } = setup(t);
  const end = (dir: string) => ({
    type: 'assistant',
    timestamp,
    cwd: dir,
    sessionId: id,
    message: { stop_reason: 'end_turn', content: [] },
  });
  writeFileSync(chat, line(end(cwd)) + line(end(cwd + '-other')));
  writeFileSync(
    file,
    line({ type: 'session_meta', payload: { cwd: cwd + '-other', id } }) +
      line(event('task_complete')),
  );
  scan();
  assert.deepEqual(scan.events(), []);
});

test('a disabled provider is not read, reported or warned about', (t) => {
  const { scan, home, file, chat, cwd } = setup(t);
  writeFileSync(
    file,
    line({ type: 'session_meta', payload: { cwd, id } }) + line(event('task_started')),
  );
  writeFileSync(
    chat,
    line({ type: 'user', timestamp, cwd, sessionId: id, message: { content: 'Hello' } }),
  );
  const both = scan(5e12);
  assert.equal(both.scannedAt, 5e12);
  assert.deepEqual(
    both.providers.map((p) => [p.provider, p.available, p.capabilities.childTasks]),
    [
      ['Codex', true, false],
      ['Claude', true, true],
    ],
  );
  rmSync(join(home, '.claude'), { recursive: true });
  const codexOnly = observer(projects(home), home, { providers: ['Codex'] })();
  assert.deepEqual(
    codexOnly.sessions.map((s) => s.provider),
    ['Codex'],
  );
  assert.deepEqual(codexOnly.warnings, []);
  assert.deepEqual(
    codexOnly.providers.map((p) => p.provider),
    ['Codex'],
  );
  const missing = scan();
  assert.equal(missing.providers.find((p) => p.provider === 'Claude')!.available, false);
  assert.ok(missing.warnings.includes('Claude logs unavailable'));
});

test('unconfigured dashboard never observes local projects', () => {
  const { roots, districts } = settings();
  assert.equal(districts.length, 8);
  assert.ok(districts.every((d) => !d.monitored));
  const scan = observer(roots);
  assert.deepEqual(scan().sessions, []);
  assert.ok(scan().providers.every((p) => !p.available));
  assert.deepEqual(scan.events(), []);
});

test('optional settings choose providers, GitHub and the data directory', () => {
  assert.deepEqual(options({}, '/home/me').providers, ['Claude', 'Codex']);
  for (const [value, github] of [
    [undefined, false],
    ['', false],
    ['off', false],
    [' On ', true],
  ] as const)
    assert.equal(options({ CITY_GITHUB: value }, '/home/me').github, github);
  assert.equal(options({}, '/home/me').data, join(import.meta.dirname, '../.city'));
  assert.deepEqual(
    options(
      { CITY_PROVIDERS: ' Codex ', CITY_GITHUB: 'on', CITY_DATA_DIR: '~/city' },
      '/home/me',
    ),
    { providers: ['Codex'], github: true, data: '/home/me/city' },
  );
  for (const bad of [
    { CITY_PROVIDERS: 'claude,other' },
    { CITY_GITHUB: 'maybe' },
    { CITY_DATA_DIR: 'relative' },
  ])
    assert.throws(() => options(bad, '/home/me'), /Invalid CITY_/);
  // Names that every object inherits are not providers, alone or next to a valid one.
  for (const name of [
    '__proto__',
    'constructor',
    'toString',
    'hasOwnProperty',
    'valueOf',
    ' ',
    'claude,',
    'claude codex',
  ])
    for (const value of [name, 'claude,' + name])
      assert.throws(
        () => options({ CITY_PROVIDERS: value }, '/home/me'),
        /Invalid CITY_PROVIDERS/,
        value,
      );
  for (const name of ['__proto__', 'constructor'])
    assert.throws(
      () => options({ CITY_GITHUB: name }, '/home/me'),
      /Invalid CITY_GITHUB/,
    );
});

test('settings separate public labels from project roots and reject ambiguous scope', () => {
  const { roots, districts } = settings('[["Books","/library/books"],["Park"]]');
  assert.equal(district(roots, '/library/books/chapter'), 0);
  assert.deepEqual(districts[0], { name: 'Books', monitored: true });
  assert.deepEqual(districts[1], { name: 'Park', monitored: false });
  for (const input of [
    'bad JSON',
    '[["A","/"]]',
    '[["A","relative"]]',
    '[["A","/a"],["B","/a/"]]',
  ])
    assert.throws(() => settings(input), /Invalid CITY_DISTRICTS/);
});

test('long final replies keep the question in the bounded signal, outside journal marks', () => {
  const reply = 'Checked the sample. '.repeat(50) + '\n\nDeploy the demo?  ';
  const a: Progress = {},
    b: Progress = {};
  claude(a, {
    timestamp,
    type: 'assistant',
    message: { stop_reason: 'end_turn', content: [{ type: 'text', text: reply }] },
  });
  codex(b, event('task_complete', { last_agent_message: reply }));
  for (const s of [a, b]) {
    assert.equal(s.state, 'decide');
    assert.equal(s.event?.length, 420);
    assert.match(s.event!, /^….*Deploy the demo\?$/);
    assert.doesNotMatch(JSON.stringify(s.mark), /Deploy/);
  }
});

test('Claude previews exclude sidechains, metadata and hidden content', () => {
  const s: Progress = {};
  const message = (text: string, type = 'text') => ({
    stop_reason: 'end_turn',
    content: [{ type, text }],
  });
  claude(s, { type: 'assistant', timestamp, message: message('Ready?') });
  for (const flags of [
    { isSidechain: true },
    { isMeta: true },
    { isCompactSummary: true },
  ]) {
    claude(s, {
      type: 'assistant',
      timestamp,
      ...flags,
      message: message('Private note?'),
    });
    assert.equal(s.event, 'Ready?');
    assert.equal(s.mark, undefined);
  }
  claude(s, {
    type: 'assistant',
    timestamp,
    message: message('Private note?', 'thinking'),
  });
  assert.doesNotMatch(JSON.stringify(s), /Private/);
});

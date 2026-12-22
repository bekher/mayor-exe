import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { buildBriefing } from '../../../shared/briefing.ts';
import type { HistoryEntry } from '../../../shared/contracts.ts';
import { toViews } from '../../../shared/sessions.ts';
import * as live from '../live/api.ts';
import * as local from '../live/edition.ts';
import { PREFERENCES_KEY } from './edition.ts';
import { MAX_REPLIES, REPLIES_KEY, VISIT_KEY } from './store.ts';

const second = 1000;
const minute = 60 * second;
const hour = 60 * minute;
const start = Date.parse('2026-05-06T07:08:09.123Z');
const request = vi.fn(() => {
  throw Error('The demo made a request');
});

/** A page of its own, like after a reload or in another tab. Browser storage stays. */
async function open(): Promise<typeof live> {
  vi.resetModules();
  return import('./api.ts');
}
/** The text of a message as a reader sees it. */
function shown(entry: HistoryEntry) {
  const box = document.createElement('div');
  if (entry.role !== 'tool') box.innerHTML = entry.html;
  return box.textContent.trim();
}
const later = (time: number) => vi.setSystemTime(Date.now() + time);
const send = (api: typeof live, id: string, message: string) =>
  api.sendReply({ id, token: '', message });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: start });
  vi.stubGlobal('fetch', request);
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  expect(request).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

test('it offers what the local client offers', async () => {
  expect(Object.keys(await open()).sort()).toEqual(Object.keys(live).sort());
});

test('snapshots carry pull requests only for the Desk', async () => {
  const api = await open();
  const map = await api.fetchSnapshot(false);
  expect(map).toMatchObject({ version: 1, demo: true, warnings: [], scannedAt: start });
  expect(map).not.toHaveProperty('pullStatus');
  expect(map.sessions.some((t) => 'pulls' in t || 'replyToken' in t)).toBe(false);
  const desk = await api.fetchSnapshot(true);
  expect(desk.demo).toBe(true);
  expect(desk.sessions.every((t) => Array.isArray(t.pulls))).toBe(true);
  const urls = new Set(desk.sessions.flatMap((t) => t.pulls!.map(({ url }) => url)));
  expect(desk.pullStatus).toEqual({
    state: 'ok',
    message: '',
    checkedAt: start,
    open: urls.size,
  });
  expect(urls.size).toBeGreaterThan(6);
});

test('a reload and another tab show the same city', async () => {
  const first = await open();
  later(5 * minute);
  const before = await first.fetchSnapshot(true);
  const second = await open();
  expect(await second.fetchSnapshot(true)).toEqual(before);
  for (const { id } of before.sessions)
    expect(await second.fetchHistory(id)).toEqual(await first.fetchHistory(id));
});

test('histories of unknown sessions are refused', async () => {
  const api = await open();
  for (const id of ['', 'Codex-1', '__proto__', 'constructor'])
    await expect(api.fetchHistory(id)).rejects.toThrow('No such session');
});

test('a reply appears, is answered honestly, worked on and finished, in every session', async () => {
  const api = await open();
  for (const { id } of (await api.fetchSnapshot(false)).sessions) {
    const find = async () =>
      (await api.fetchSnapshot(false)).sessions.find((t) => t.id === id)!;
    const before = await find();
    expect(await send(api, id, 'Please carry on.')).toBe('simulated');
    const after = await find();
    expect(after.state, after.text).toBe('running');
    expect(after.revision).toBeGreaterThan(before.revision!);
    const said = (await api.fetchHistory(id)).entries.at(-1)!;
    expect([said.role, shown(said)]).toEqual(['user', 'Please carry on.']);

    later(4 * second);
    expect((await api.fetchHistory(id)).entries.at(-1)!.role).toBe('tool');
    later(5 * second);
    const answer = (await api.fetchHistory(id)).entries.at(-1)!;
    expect(answer.role).toBe('assistant');
    expect(shown(answer)).toMatch(/^Scripted demo reply\. \S/);
    later(2 * minute);
    expect((await find()).state).toBe('running');
    later(3 * minute);
    const end = await find();
    if (!end.background?.length) expect(end.state).toBe('done');
    vi.setSystemTime(start);
    sessionStorage.clear();
  }
});

test('one session takes several replies and answers each differently', async () => {
  const api = await open();
  const { id } = (await api.fetchSnapshot(false)).sessions.find(
    (t) => t.state === 'decide',
  )!;
  const mine = async () =>
    (await api.fetchHistory(id)).entries.filter((entry) => entry.at >= start);
  await send(api, id, 'First');
  later(20 * second);
  await send(api, id, 'Second');
  later(1 * second);
  await send(api, id, 'Third, right after');
  later(10 * minute);
  await send(api, id, 'Fourth, after the end');
  later(20 * second);
  const entries = await mine();
  expect(entries.filter(({ role }) => role === 'user').map(shown)).toEqual([
    'First',
    'Second',
    'Third, right after',
    'Fourth, after the end',
  ]);
  const answers = entries.map(shown).filter((text) => text.startsWith('Scripted'));
  expect(answers).toHaveLength(3);
  expect(new Set(answers).size).toBeGreaterThan(1);
  const times = entries.map((entry) => entry.at);
  expect(times).toEqual([...times].sort((a, b) => a - b));
});

test('typed markup is shown as text and never becomes part of the page', async () => {
  const api = await open();
  const attacks = [
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    'Hi <b onclick="alert(1)">there</b>',
    '![x](https://evil.example/x.png)',
    '[x](javascript:alert(1))',
    '# <iframe src="//evil.example"></iframe>',
  ];
  const { sessions } = await api.fetchSnapshot(false);
  for (const provider of ['Codex', 'Claude']) {
    const { id } = sessions.find((t) => t.provider === provider)!;
    for (const text of attacks) {
      later(1);
      await send(api, id, text);
      const entry = (await api.fetchHistory(id)).entries.at(-1)!;
      expect(entry.role, text).toBe('user');
      const box = document.createElement('div');
      if (entry.role !== 'tool') box.innerHTML = entry.html;
      expect(box.querySelector('script,img,iframe,b,[onclick],[onerror]')).toBeNull();
      // An image becomes a plain link, like in the local app. Nothing loads by itself.
      for (const link of box.querySelectorAll('a'))
        expect(link.getAttribute('href')).toMatch(/^https:/);
      if (text.startsWith('<')) expect(shown(entry)).toBe(text);
      const { state } = (await api.fetchSnapshot(false)).sessions.find(
        (t) => t.id === id,
      )!;
      expect(state).toBe('running');
    }
  }
});

test('empty, oversized and misdirected replies are invalid and leave no trace', async () => {
  const api = await open();
  const { id } = (await api.fetchSnapshot(false)).sessions[0];
  for (const text of ['', '  \n', 'x'.repeat(8001), 'a\0b'])
    expect(await send(api, id, text)).toBe('invalid');
  expect(await send(api, 'Codex-unknown', 'Hi')).toBe('invalid');
  expect(sessionStorage.length).toBe(0);
  expect(await send(api, id, 'x'.repeat(8000))).toBe('simulated');
});

test('replies survive a reload, are limited in number and end with the visit', async () => {
  let api = await open();
  const { id } = (await api.fetchSnapshot(false)).sessions[0];
  for (let i = 0; i < MAX_REPLIES + 5; i++) {
    later(1);
    await send(api, id, 'Message ' + i);
  }
  api = await open();
  const stored = JSON.parse(sessionStorage.getItem(REPLIES_KEY)!);
  expect(stored.replies).toHaveLength(MAX_REPLIES);
  expect(shown((await api.fetchHistory(id)).entries.at(-1)!)).toBe(
    'Message ' + (MAX_REPLIES + 4),
  );
  later(3 * hour);
  const next = await api.fetchHistory(id);
  expect(next.entries.some((entry) => shown(entry).startsWith('Message'))).toBe(false);
  expect(JSON.parse(localStorage.getItem(VISIT_KEY)!).epoch).toBe(Date.now());
});

test('damaged or foreign stored values start a new visit instead of failing', async () => {
  const bad = [
    'not json',
    'null',
    '[]',
    '"x"',
    '{"epoch":"1"}',
    '{"epoch":null}',
    JSON.stringify({ epoch: start + hour }),
    JSON.stringify({ epoch: start - 4 * hour }),
    JSON.stringify({ epoch: start - 0.5 }),
  ];
  for (const value of bad) {
    localStorage.setItem(VISIT_KEY, value);
    sessionStorage.setItem(REPLIES_KEY, value);
    const api = await open();
    const report = await api.fetchJournal();
    expect(report.checkpoint, value).toBe(start - 8 * hour);
    expect(JSON.parse(localStorage.getItem(VISIT_KEY)!).epoch).toBe(start);
  }
});

test('single damaged replies are left out, and so is an impossible check-in', async () => {
  let api = await open();
  const { sessions } = await api.fetchSnapshot(false);
  const { id, revision } = sessions[0];
  const good = { session: id, at: start, text: 'Kept' };
  const replies = [
    null,
    7,
    { ...good, session: 'Codex-other' },
    { ...good, at: start + 1 },
    { ...good, at: '1' },
    { ...good, text: 5 },
    { ...good, text: ' ' },
    good,
  ];
  sessionStorage.setItem(REPLIES_KEY, JSON.stringify({ epoch: start, replies }));
  localStorage.setItem(
    VISIT_KEY,
    JSON.stringify({ epoch: start, checkpoint: start + 9 }),
  );
  api = await open();
  const { entries } = await api.fetchHistory(id);
  expect(shown(entries.at(-1)!)).toBe('Kept');
  const after = (await api.fetchSnapshot(false)).sessions.find((t) => t.id === id)!;
  expect(after.revision).toBe(revision! + 1);
  expect((await api.fetchJournal()).checkpoint).toBe(start - 8 * hour);
});

test('without browser storage the city works until the page closes', async () => {
  const denied = () => {
    throw new DOMException('Denied', 'SecurityError');
  };
  for (const methods of [['getItem', 'setItem'], ['setItem']] as const) {
    for (const method of methods)
      vi.spyOn(Storage.prototype, method).mockImplementation(denied);
    vi.setSystemTime(start);
    const api = await open();
    const { sessions } = await api.fetchSnapshot(false);
    later(2 * minute);
    const { id } = sessions[0];
    expect(await send(api, id, 'Hello')).toBe('simulated');
    expect(shown((await api.fetchHistory(id)).entries.at(-1)!)).toBe('Hello');
    await api.saveCheckpoint(start + minute);
    expect((await api.fetchJournal()).checkpoint).toBe(start + minute);
    expect((await api.fetchSnapshot(true)).pullStatus?.checkedAt).toBe(
      start + 2 * minute,
    );
    vi.restoreAllMocks();
  }
});

test('the check-in moves forward only, never past now, and the next report starts there', async () => {
  let api = await open();
  const first = await api.fetchJournal();
  expect(first).toMatchObject({
    available: true,
    since: start - 8 * hour,
    gaps: [],
    retentionDays: 14,
    scannedAt: start,
  });
  expect(new Set(first.events.map(({ kind }) => kind))).toEqual(
    new Set(['finished', 'asked', 'failed', 'pr-opened', 'pr-changed', 'pr-closed']),
  );
  expect(first.events.every(({ at }) => at > first.since && at <= start)).toBe(true);
  expect(await api.saveCheckpoint(first.scannedAt)).toEqual({ checkpoint: start });
  expect(await api.saveCheckpoint(start - hour)).toEqual({ checkpoint: start });
  expect(await api.saveCheckpoint(start + hour)).toEqual({ checkpoint: start });
  for (const at of [NaN, Infinity, -1])
    await expect(api.saveCheckpoint(at)).rejects.toThrow('Invalid');

  api = await open();
  expect((await api.fetchJournal()).events).toEqual([]);
  later(6 * minute);
  const next = await api.fetchJournal();
  expect(next.since).toBe(start);
  expect(next.events.map(({ kind }) => kind)).toEqual(
    expect.arrayContaining(['finished', 'asked', 'pr-changed', 'pr-opened']),
  );
  expect(next.events.every(({ at }) => at > start)).toBe(true);
});

test('the briefing can be complete, and is shorter after a check-in', async () => {
  const api = await open();
  const brief = async () => {
    const snapshot = await api.fetchSnapshot(true);
    const now = Date.now();
    return buildBriefing({
      snapshot,
      sessions: toViews(snapshot, {}, now),
      journal: await api.fetchJournal(),
      connected: true,
      now,
    });
  };
  const before = await brief();
  expect(before.notices).toEqual([]);
  expect(before.sections.every(({ items }) => items.length > 0)).toBe(true);
  await api.saveCheckpoint(start);
  later(minute);
  const changes = (briefing: typeof before) =>
    briefing.sections.find(({ id }) => id === 'changes')!.items;
  const after = await brief();
  expect(changes(after).length).toBeGreaterThan(0);
  expect(changes(after).length).toBeLessThan(changes(before).length);
});

test('it only writes its own two keys', async () => {
  localStorage.setItem(local.PREFERENCES_KEY, 'private');
  const api = await open();
  const { sessions } = await api.fetchSnapshot(true);
  await send(api, sessions[0].id, 'Hi');
  await api.saveCheckpoint(start);
  expect(Object.keys(localStorage).sort()).toEqual(
    [local.PREFERENCES_KEY, VISIT_KEY].sort(),
  );
  expect(Object.keys(sessionStorage)).toEqual([REPLIES_KEY]);
  expect(localStorage.getItem(local.PREFERENCES_KEY)).toBe('private');
  const keys = [local.PREFERENCES_KEY, PREFERENCES_KEY, VISIT_KEY, REPLIES_KEY];
  expect(new Set(keys).size).toBe(4);
});

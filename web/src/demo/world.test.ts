import { expect, test } from 'vitest';
import type { SessionState } from '../../../shared/contracts.ts';
import { matchPulls, repoName } from '../../../shared/logs/pulls.ts';
import { remoteOf } from '../../../shared/demo/logs.ts';
import { pullsAt } from './pulls.ts';
import { LIFETIME } from './role.ts';
import { DISTRICTS, historyOf, observeCity, type Moment, type Reply } from './world.ts';

const second = 1000;
const minute = 60 * second;
const epoch = Date.parse('2026-05-06T07:08:09.123Z');
const at = (time: number, replies: Reply[] = []): Moment => ({
  epoch,
  now: epoch + time,
  replies,
});
const sessions = (time: number, replies?: Reply[]) =>
  observeCity(at(time, replies)).map(({ session }) => session);
const states = (time: number) => new Map(sessions(time).map((t) => [t.id, t.state]));
const whole = Array.from({ length: LIFETIME + 1 }, (_, i) => i * minute);
const ids = sessions(0).map(({ id }) => id);

test('the same moment always gives the same city', () => {
  for (const time of [0, 90 * second, 47 * minute, LIFETIME * minute]) {
    expect(observeCity(at(time))).toEqual(observeCity(at(time)));
    for (const id of ids)
      expect(historyOf(id, at(time))).toEqual(historyOf(id, at(time)));
  }
});

test('about thirty sessions live in all eight districts', () => {
  expect(ids.length).toBeGreaterThanOrEqual(25);
  expect(ids.length).toBeLessThanOrEqual(32);
  expect(new Set(ids).size).toBe(ids.length);
  expect(new Set(sessions(0).map(({ i }) => i))).toEqual(new Set(DISTRICTS.keys()));
  expect(DISTRICTS.every(({ monitored }) => monitored)).toBe(true);
});

test('there is always work, something for the mayor and something finished', () => {
  const seen = new Set<SessionState>();
  for (const time of whole) {
    const now = [...states(time).values()];
    now.forEach((state) => seen.add(state));
    const count = (...wanted: SessionState[]) =>
      now.filter((state) => wanted.includes(state)).length;
    expect(count('running'), 'working after ' + time / minute).toBeGreaterThanOrEqual(6);
    expect(count('decide')).toBeGreaterThanOrEqual(2);
    expect(count('failed')).toBeGreaterThanOrEqual(1);
    expect(count('quiet')).toBeGreaterThanOrEqual(1);
    expect(count('done')).toBeGreaterThanOrEqual(4);
    expect(sessions(time).some((t) => t.background?.length)).toBe(time < 110 * minute);
  }
  expect([...seen].sort()).toEqual(
    ['decide', 'done', 'failed', 'quiet', 'running', 'waiting'].sort(),
  );
});

test('within ten minutes an agent finishes, one asks, one resumes and a task ends', () => {
  const moves = new Map<string, number>();
  let before = states(0);
  let tasks = 0;
  let previous = sessions(0).flatMap((t) => t.background ?? []).length;
  for (let time = 5 * second; time <= 10 * minute; time += 5 * second) {
    const now = states(time);
    for (const [id, state] of now) {
      const move = before.get(id) + ' ' + state;
      if (before.get(id) !== state && !moves.has(move)) moves.set(move, time);
    }
    before = now;
    const running = sessions(time).flatMap((t) => t.background ?? []).length;
    if (running < previous) tasks++;
    previous = running;
  }
  expect(moves.get('running done')).toBeLessThanOrEqual(minute);
  expect(moves.get('quiet running')).toBeLessThanOrEqual(2 * minute);
  expect(moves.get('running decide')).toBeLessThanOrEqual(3 * minute);
  expect(tasks).toBeGreaterThanOrEqual(3);
});

test('something new is logged somewhere at least every few seconds, at any age', () => {
  for (const start of [0, 20 * minute, 100 * minute, 175 * minute]) {
    const total = (time: number) =>
      sessions(time).reduce((sum, t) => sum + (t.revision ?? 0), 0);
    let last = total(start);
    for (let time = start + 9 * second; time < start + 3 * minute; time += 9 * second) {
      const now = total(time);
      expect(now).toBeGreaterThan(last);
      last = now;
    }
  }
});

test('a revision changes exactly when the conversation has new records', () => {
  for (const id of ids) {
    const find = (time: number) => sessions(time).find((t) => t.id === id)!;
    let last = find(0);
    for (let time = 30 * second; time < 12 * minute; time += 30 * second) {
      const next = find(time);
      const same = (a: number) => JSON.stringify(historyOf(id, at(a)));
      if (next.revision === last.revision)
        expect(same(time)).toBe(same(time - 30 * second));
      else expect(next.revision).toBeGreaterThan(last.revision!);
      last = next;
    }
  }
});

test('a session that is not active keeps the time of its evidence', () => {
  const idle = sessions(0).filter((t) => t.state !== 'running');
  const later = new Map(sessions(50 * second).map((t) => [t.id, t]));
  expect(idle.length).toBeGreaterThan(8);
  for (const t of idle) expect(later.get(t.id)?.at, t.text).toBe(t.at);
});

test('the shortened reading for the overview agrees with the whole log', () => {
  for (const time of [0, 3 * minute, 40 * minute, LIFETIME * minute])
    for (const { id, at: seen, background } of sessions(time)) {
      if (background?.length) continue;
      const { entries } = historyOf(id, at(time))!;
      expect(seen).toBeGreaterThanOrEqual(entries.at(-1)!.at);
    }
});

test('several conversations are rich, and none contains a dash used as a pause', () => {
  const html = ids.map((id) =>
    historyOf(id, at(12 * minute))!
      .entries.map((entry) => (entry.role === 'tool' ? '' : entry.html))
      .join('\n'),
  );
  const rich = html.filter(
    (text) =>
      ['<table>', '<h2>', '<h3>', '<pre>', '<ol>'].filter((tag) => text.includes(tag))
        .length >= 2,
  );
  expect(rich.length).toBeGreaterThanOrEqual(6);
  for (const text of [...html, ...sessions(0).map((t) => t.text)])
    expect(text.replace(/<pre>.*?<\/pre>/gs, '')).not.toMatch(
      /[\u2013\u2014]| - |\p{Extended_Pictographic}/u,
    );
});

test('everything stays in /demo/ and at example-org, and every pull request has a session', () => {
  for (const time of [0, 7 * minute, 50 * minute, LIFETIME * minute]) {
    const city = observeCity(at(time));
    const { open } = pullsAt(epoch, epoch + time);
    const linked = new Set(
      city.flatMap(({ session, signals }) => {
        expect(session.cwd).toMatch(/^\/demo\/\w+/);
        const repo = signals.repo ?? repoName(remoteOf(session.cwd));
        return matchPulls(open, signals, repo).map(({ url }) => url);
      }),
    );
    expect([...linked].sort()).toEqual(open.map(({ url }) => url).sort());
    const text = JSON.stringify([city, open, ids.map((id) => historyOf(id, at(time)))]);
    for (const [url] of text.matchAll(/\w+:\/\/[^\s"<)]+/g))
      expect(url).toMatch(/^https:\/\/github\.com\/example-org\//);
  }
});

test('pull requests change, close and open while the mayor watches', () => {
  const news = (time: number) => pullsAt(epoch, epoch + time);
  const review = (time: number, path: string) =>
    news(time).open.find(({ url }) => url.endsWith(path));
  expect(review(0, 'harbor/pull/23')?.review).toBe('required');
  expect(review(3 * minute, 'harbor/pull/23')?.review).toBe('approved');
  expect(review(5 * minute, 'garden/pull/9')).toBeUndefined();
  expect(review(6 * minute, 'garden/pull/9')?.draft).toBe(true);
  const stages = new Set(news(0).open.map((pr) => (pr.draft ? 'draft' : pr.review)));
  expect([...stages].sort()).toEqual(['approved', 'changes', 'draft', 'required']);
  // GitHub is read once a minute.
  expect(news(119 * second).status.checkedAt).toBe(epoch + minute);
});

test('a long visit costs little per poll', () => {
  const started = performance.now();
  for (let i = 0; i < 20; i++) observeCity(at(LIFETIME * minute + i));
  expect((performance.now() - started) / 20).toBeLessThan(25);
  for (const id of ids)
    expect(historyOf(id, at(LIFETIME * minute))!.entries.length).toBeLessThanOrEqual(100);
});

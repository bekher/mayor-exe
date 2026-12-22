import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readSync,
  rmSync,
  type Stats,
} from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  Journal,
  JournalEvent,
  JournalKind,
  Provider,
  Review,
} from '../shared/contracts.ts';
import type { PullMatch, PullRead } from './pulls.ts';
import {
  PROVIDERS,
  UNTITLED,
  district,
  type Roots,
  type SessionEvent,
} from './sessions/observer.ts';

export type JournalStore = ReturnType<typeof openJournal>;
/** The projects and providers watched now. */
export interface Scope {
  roots: Roots;
  providers?: Provider[];
}

// Rows as this version writes them. `claim` accepts no other database.
interface EventRow {
  kind: JournalKind;
  at: number;
  title: string;
  reason: string;
  session: string;
  provider: Provider;
  cwd: string;
  url: string | null;
}
interface PullRow extends PullMatch {
  title: string;
  draft: number;
  review: Review;
}

const day = 86400000;
const minute = 60000;
export const RETENTION_DAYS = 14;
const retention = RETENTION_DAYS * day;
// Records can reach a log a little after their own timestamp. The next report includes any
// that a check-in missed.
const late = 10 * minute;
const reviewText: Record<Review, string> = {
  approved: 'Approved',
  changes: 'Changes requested',
  required: 'Review required',
  none: 'No review decision',
};

// Tells our file apart from any other SQLite database. The bytes read "CITY".
const application = 0x43495459;
const version = 2;
// Events are unique by provider record, or by PR and session.
const identity = "(session,kind,at,coalesce(url,''))";
// events.seen: when the event was first recorded.
// pulls: open PRs matched to a session. pulls.seen: when they last matched.
// meta: checkpoint, last scan and a hash of the GitHub account.
const schema = `
  CREATE TABLE events(kind TEXT NOT NULL,at INTEGER NOT NULL,seen INTEGER NOT NULL,title TEXT NOT NULL,
    reason TEXT NOT NULL,session TEXT,provider TEXT,cwd TEXT,url TEXT);
  CREATE UNIQUE INDEX session_event ON events${identity};
  CREATE INDEX event_time ON events(at);
  CREATE TABLE pulls(url TEXT NOT NULL,session TEXT NOT NULL,provider TEXT NOT NULL,cwd TEXT NOT NULL,
    title TEXT NOT NULL,draft INTEGER NOT NULL,review TEXT NOT NULL,seen INTEGER NOT NULL,PRIMARY KEY(url,session));
  CREATE TABLE gaps(start INTEGER NOT NULL,end INTEGER NOT NULL);
  CREATE TABLE meta(key TEXT PRIMARY KEY,value INTEGER NOT NULL);
  PRAGMA application_id=${application};
  PRAGMA user_version=${version};`;

/**
 * Create the file, or check without changing it that an existing one is our private journal.
 * Windows has neither owners nor these permission bits. Returns whether the file is new.
 */
function claim(file: string) {
  const { O_CREAT, O_EXCL, O_RDWR, O_RDONLY, O_NOFOLLOW } = constants;
  const uid = process.getuid?.();
  const safe = (stat: Stats, forbidden: number) =>
    uid === undefined || (stat.uid === uid && !(stat.mode & forbidden));
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const dir = lstatSync(dirname(file));
  if (!dir.isDirectory() || !safe(dir, 0o022)) throw Error('Unsafe data directory');
  try {
    closeSync(openSync(file, O_CREAT | O_EXCL | O_RDWR | O_NOFOLLOW, 0o600));
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
  // Look first, because opening a pipe would block.
  if (!lstatSync(file).isFile()) throw Error('Not a regular file');
  const header = Buffer.alloc(100);
  const fd = openSync(file, O_RDONLY | O_NOFOLLOW);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1 || !safe(stat, 0o077))
      throw Error('Unsafe journal file');
    readSync(fd, header, 0, 100, 0);
  } finally {
    closeSync(fd);
  }
  // Even reading a database in WAL mode creates files next to it. Ours never uses that mode.
  if (
    header.toString('latin1', 0, 16) !== 'SQLite format 3\0' ||
    header[18] !== 1 ||
    header[19] !== 1 ||
    header.readUInt32BE(60) !== version ||
    header.readUInt32BE(68) !== application
  )
    throw Error('Not a journal');
  return false;
}

/** An unusable file is left exactly as it is. */
function connect(file: string) {
  const memory = file === ':memory:';
  let db: DatabaseSync | undefined,
    fresh = memory;
  try {
    if (!memory) fresh = claim(file);
    db = new DatabaseSync(file);
    db.exec('PRAGMA busy_timeout=1000;PRAGMA secure_delete=ON;PRAGMA temp_store=MEMORY');
    if (fresh) db.exec('BEGIN IMMEDIATE;' + schema + 'COMMIT');
    return db;
  } catch {
    try {
      db?.close();
      // Without a schema, the next start would not recognise our own file.
      if (fresh && !memory) rmSync(file);
    } catch {
      /* Nothing is left to clean up. */
    }
  }
}

/** The project of a stored row, or undefined when its project or provider is not watched now. */
const place = (
  { cwd, provider }: { cwd: string; provider: Provider },
  roots: Roots,
  providers: Provider[],
) => (providers.includes(provider) ? district(roots, cwd) : undefined);

/**
 * Timestamped facts from provider logs and PR reads. No message text is stored. Every
 * method survives a missing or failing database, which only shows up as `available:false`.
 * `file` is a path or ':memory:'.
 */
export function openJournal(file: string) {
  const db = connect(file);
  let broken = !db,
    latest = 0,
    saved = 0;
  let pending: { event: SessionEvent; seen: number }[] = [];

  function write(change: () => void) {
    if (!db) return false;
    try {
      db.exec('BEGIN IMMEDIATE');
      change();
      db.exec('COMMIT');
      broken = false;
    } catch {
      broken = true;
      try {
        db.exec('ROLLBACK');
      } catch {
        /* No transaction was open. */
      }
    }
    return !broken;
  }
  const meta = (key: string) => {
    const value = db?.prepare('SELECT value FROM meta WHERE key=?').get(key)?.value;
    return typeof value === 'number' ? value : null;
  };
  const setMeta = (key: string, value: number) =>
    db?.prepare('INSERT OR REPLACE INTO meta VALUES(?,?)').run(key, value);
  /** Stop following PRs that no session has matched for a while. */
  const forget = (at: number) =>
    db?.prepare('DELETE FROM pulls WHERE seen<?').run(at - retention);

  /**
   * Store what the scan at a given time found. Repeated events are ignored. `observed` is
   * false when no provider could be read, so the time counts towards a gap.
   */
  function record(events: SessionEvent[], at: number, observed = true) {
    latest = at;
    if (!db) return;
    // Events stay queued after a failed write. The limit only matters if the disk never recovers.
    for (const event of events)
      if (event.at >= at - retention) pending.push({ event, seen: at });
    if (pending.length > 10000) pending = pending.slice(-10000);
    if (!pending.length && !broken && (!observed || Math.abs(at - saved) < minute))
      return;
    const done = write(() => {
      const add =
        db.prepare(`INSERT INTO events(kind,at,seen,title,reason,session,provider,cwd) VALUES(?,?,?,?,?,?,?,?)
        ON CONFLICT${identity} DO UPDATE SET title=excluded.title WHERE excluded.title NOT IN (title,?)`);
      for (const { event: e, seen } of pending)
        add.run(
          e.kind,
          e.at,
          seen,
          e.title,
          e.reason,
          e.session ?? null,
          e.provider ?? null,
          e.cwd,
          UNTITLED,
        );
      if (observed) {
        // Logs go back a day, so a shorter pause loses nothing.
        const last = meta('scan');
        if (last !== null && at - last > day)
          db.prepare('INSERT INTO gaps VALUES(?,?)').run(last, at - day);
        setMeta('scan', at);
      }
      db.prepare('DELETE FROM events WHERE at<?').run(at - retention);
      db.prepare('DELETE FROM gaps WHERE end<?').run(at - retention);
      forget(at);
    });
    if (!done) return;
    pending = [];
    if (observed) saved = at;
  }

  /**
   * Follow the PRs matched to watched sessions. Nothing else from the account is stored, and
   * PRs of sessions that are not watched now keep their last known state.
   */
  function pulls(
    { at, account, partial, open, matched }: PullRead,
    { roots, providers = PROVIDERS }: Scope,
  ) {
    write(() => {
      if (!db) return;
      if (meta('account') !== account) {
        // The answer says nothing about another account's PRs, and they are no longer ours to show.
        db.exec('DELETE FROM pulls;DELETE FROM events WHERE url IS NOT NULL');
        setMeta('account', account);
      }
      forget(at);
      const found = new Map(open.map((pr) => [pr.url, pr]));
      // A read can arrive here after a check-in that is newer than the read, but could not include it.
      const noticed = Math.max(at, latest, (meta('checkpoint') ?? 0) + 1);
      // When another session has already reported the same event, it is not new.
      const insert = db.prepare(`INSERT INTO events VALUES(:kind,:at,
        coalesce((SELECT min(seen) FROM events WHERE kind=:kind AND at=:at AND url=:url),:noticed),
        :title,:reason,:session,:provider,:cwd,:url) ON CONFLICT DO NOTHING`);
      const add = (
        kind: JournalKind,
        at: number,
        title: string,
        reason: string,
        { url, session, provider, cwd }: PullMatch,
      ) => insert.run({ kind, at, noticed, title, reason, session, provider, cwd, url });
      const update = db.prepare(
        'UPDATE pulls SET title=?,draft=?,review=? WHERE url=? AND session=?',
      );
      for (const row of db.prepare('SELECT * FROM pulls').all() as unknown as PullRow[]) {
        if (place(row, roots, providers) === undefined) continue;
        const pr = found.get(row.url);
        if (!pr) {
          // After a partial read, the PR may just be missing from the page.
          if (partial) continue;
          add('pr-closed', at, row.title, 'No longer open (merged or closed)', row);
          db.prepare('DELETE FROM pulls WHERE url=? AND session=?').run(
            row.url,
            row.session,
          );
          continue;
        }
        const changes = [];
        if (!!row.draft !== pr.draft)
          changes.push(pr.draft ? 'Converted to draft' : 'Marked ready for review');
        if (row.review !== pr.review)
          changes.push(reviewText[row.review] + ' → ' + reviewText[pr.review]);
        if (changes.length) add('pr-changed', at, pr.title, changes.join(' · '), row);
        update.run(pr.title, Number(pr.draft), pr.review, row.url, row.session);
      }
      const save = db.prepare('INSERT OR REPLACE INTO pulls VALUES(?,?,?,?,?,?,?,?)');
      for (const match of matched) {
        const pr = found.get(match.url);
        if (!pr || place(match, roots, providers) === undefined) continue;
        // GitHub's timestamp needs no earlier read to compare with, and repeats are ignored.
        if (pr.createdAt !== null && pr.createdAt >= at - retention)
          add('pr-opened', pr.createdAt, pr.title, 'Pull request opened', match);
        save.run(
          pr.url,
          match.session,
          match.provider,
          match.cwd,
          pr.title,
          Number(pr.draft),
          pr.review,
          at,
        );
      }
    });
  }

  /**
   * Events since the checkpoint, newest first, for the projects and providers watched now.
   * PR events also need the current GitHub account, which must be the one they were stored for.
   */
  function read({
    scannedAt,
    roots,
    providers = PROVIDERS,
    account,
  }: Scope & { scannedAt: number; account?: number }): Journal {
    const report: Journal = {
      available: false,
      checkpoint: null,
      since: scannedAt - day,
      scannedAt,
      events: [],
      gaps: [],
      retentionDays: RETENTION_DAYS,
    };
    if (!db || broken) return report;
    try {
      const checkpoint = meta('checkpoint');
      const verified = account !== undefined && meta('account') === account;
      const floor = scannedAt - retention;
      const since = Math.max(checkpoint ?? scannedAt - day, floor);
      const rows = db
        .prepare(
          `SELECT * FROM events WHERE at<=:to AND at>=:floor
        AND (at>:since OR (seen>:checkpoint AND at>=:checkpoint-${late})) ORDER BY at DESC,rowid DESC`,
        )
        .all({ to: scannedAt, floor, since, checkpoint }) as unknown as EventRow[];
      const events: JournalEvent[] = [];
      const listed = new Set<string>();
      for (const row of rows) {
        const { kind, at, title, reason, session, provider, url } = row;
        const i = place(row, roots, providers);
        if (i === undefined) continue;
        if (!url) {
          events.push({ kind, at, title, reason, session, provider, i });
          continue;
        }
        // Sessions can share a PR.
        const key = [kind, at, url].join(' ');
        if (!verified || listed.has(key)) continue;
        listed.add(key);
        events.push({ kind, at, title, reason, url });
      }
      const gaps = (
        db
          .prepare('SELECT start,end FROM gaps WHERE end>? AND start<? ORDER BY start')
          .all(since, scannedAt) as unknown as { start: number; end: number }[]
      ).map(({ start, end }) => ({ from: Math.max(start, since), to: end }));
      if (checkpoint !== null && checkpoint < floor)
        gaps.unshift({ from: checkpoint, to: floor });
      return { ...report, available: true, checkpoint, since, events, gaps };
    } catch {
      return report;
    }
  }

  /**
   * Move the check-in forward. Never past the latest scan, which would skip unseen events.
   * Returns the current checkpoint, or null if `at` is invalid.
   */
  function checkpoint(at: unknown): number | null {
    if (typeof at !== 'number' || !Number.isFinite(at) || at < 0) return null;
    let current: number | null = null;
    write(() => {
      const scan = Math.max(latest, meta('scan') ?? 0);
      if (at > scan) return;
      current = Math.max(at, meta('checkpoint') ?? 0);
      setMeta('checkpoint', current);
    });
    return broken ? null : current;
  }

  return {
    get available() {
      return !broken;
    },
    record,
    pulls,
    read,
    checkpoint,
    close() {
      try {
        db?.close();
      } catch {
        /* Already closed. */
      }
      broken = true;
    },
  };
}

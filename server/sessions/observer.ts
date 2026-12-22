import {
  remember,
  type Conversation,
  type Entry,
} from '../../shared/logs/conversation.ts';
import {
  UNTITLED,
  claude,
  codex,
  compact,
  settle,
  splitTasks,
  type Mark,
  type Progress,
} from '../../shared/logs/progress.ts';
import { notePulls, type Signals } from '../../shared/logs/pulls.ts';
import {
  partsOf,
  timeOf,
  type ClaudeProcess,
  type LogRow,
  type TaskMeta,
} from '../../shared/logs/records.ts';
import {
  lstatSync,
  readdirSync,
  readFileSync,
  statSync,
  openSync,
  readSync,
  closeSync,
  type Stats,
} from 'node:fs';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { basename, join, resolve, isAbsolute } from 'node:path';
import type {
  ChildTask,
  JournalEvent,
  Provider,
  ProviderInfo,
  Session,
  Snapshot,
} from '../../shared/contracts.ts';

/** Project directories with their district index, most specific first. */
export type Roots = [string, number][];
/** A journal event with the directory that decides whether it stays in scope. */
export type SessionEvent = JournalEvent & { cwd: string };
export type Observer = ReturnType<typeof observer>;

/** The reduced state of one log file and how far it has been read. */
interface LogState extends Progress, Conversation, Signals {
  ino: number;
  offset: number;
  size?: number;
  mtime?: number;
  /** The log belongs to a directory or session that is not watched. */
  excluded?: boolean;
  malformed?: boolean;
  id?: string;
  i?: number;
  cwd?: string;
  /** Not yet handed to the journal. */
  marks?: Mark[];
  /** Background agents only. */
  ended?: boolean;
  tool?: string;
}

const day = 86400000;
export const PROVIDERS: Provider[] = ['Codex', 'Claude'];
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const isId = (id: unknown): id is string => typeof id === 'string' && uuid.test(id);

export function district(roots: Roots, cwd: unknown) {
  if (typeof cwd !== 'string' || !isAbsolute(cwd)) return;
  const path = resolve(cwd);
  return roots.find(([root]) => path === root || path.startsWith(root + '/'))?.[1];
}

// Keep only the reduced state and byte position. Retry incomplete JSONL lines next scan.
function consume(
  path: string,
  stat: Stats,
  previous: LogState | undefined,
  roots: Roots,
  provider: Provider,
  child?: { parent: string; agent: string },
): LogState {
  const s: LogState =
    previous &&
    previous.ino === stat.ino &&
    stat.size >= (previous.size ?? 0) &&
    (stat.size > (previous.size ?? 0) || previous.mtime === stat.mtimeMs)
      ? { ...previous }
      : { ino: stat.ino, offset: 0, provider };
  if (s.size === stat.size || s.excluded) return s;
  s.size = stat.size;
  s.mtime = stat.mtimeMs;
  const fd = openSync(path, 'r');
  try {
    const buf = Buffer.allocUnsafe(128 * 1024);
    let pos = s.offset,
      pending = '';
    while (pos < stat.size) {
      const n = readSync(fd, buf, 0, Math.min(buf.length, stat.size - pos), pos);
      if (!n) break;
      const lines = (pending + buf.toString('latin1', 0, n)).split('\n');
      pending = lines.pop() || '';
      pos += n;
      for (const line of lines) {
        s.offset += line.length + 1;
        let row: LogRow;
        try {
          row = JSON.parse(Buffer.from(line, 'latin1').toString());
        } catch {
          s.malformed = true;
          continue;
        }
        const meta = row.type === 'session_meta' ? row.payload : null;
        const [cwd, id] =
          provider === 'Codex' ? [meta?.cwd, meta?.id] : [row.cwd, row.sessionId];
        if (cwd) {
          const i = district(roots, cwd);
          if (
            i === undefined ||
            typeof cwd !== 'string' ||
            !isId(id) ||
            (s.id && s.id !== id)
          ) {
            s.excluded = true;
            return s;
          }
          Object.assign(s, { i, id, cwd: resolve(cwd) });
        }
        if (child) {
          if (
            (row.sessionId && row.sessionId !== child.parent) ||
            (row.agentId && row.agentId !== child.agent)
          ) {
            s.excluded = true;
            return s;
          }
          // Child transcripts never enter the conversation or session list.
          const at = timeOf(row);
          if (
            s.id &&
            (row.type === 'assistant' || row.type === 'user') &&
            at >= (s.at || 0)
          ) {
            s.at = at;
            s.ended = row.message?.stop_reason === 'end_turn';
            const tool = partsOf(row.message).find((part) => part.type === 'tool_use');
            if (tool) s.tool = compact(tool.name, 48);
          }
          continue;
        }
        if (!s.id) continue;
        remember(s, row);
        notePulls(s, row);
        (provider === 'Codex' ? codex : claude)(s, row);
        if (s.mark && !row.isSidechain) (s.marks ??= []).push(s.mark);
      }
    }
    return s;
  } finally {
    closeSync(fd);
  }
}

function* logs(dir: string, depth = 0): Generator<string> {
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    if (depth && d.isDirectory()) yield* logs(join(dir, d.name), depth - 1);
    if (d.isFile() && d.name.endsWith('.jsonl')) yield join(dir, d.name);
  }
}

function liveClaude(home: string, roots: Roots) {
  const dir = join(home, '.claude/sessions');
  const sessions: ClaudeProcess[] = [];
  for (const file of readdirSync(dir)) {
    if (!/^\d+\.json$/.test(file)) continue;
    const m: ClaudeProcess = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    if (
      district(roots, m.cwd) !== undefined &&
      isId(m.sessionId) &&
      file === m.pid + '.json'
    )
      sessions.push(m);
  }
  const live = new Map<string, ClaudeProcess>();
  if (!sessions.length) return live;
  const args = ['-p', sessions.map((m) => m.pid).join(','), '-o', 'pid=,comm='];
  let output;
  try {
    output = execFileSync('ps', args, { encoding: 'utf8' });
  } catch (error) {
    // `ps` exits with 1 when none of the processes exist.
    const { status, stderr } = error as { status?: unknown; stderr?: string };
    if (status === 1 && !stderr?.length) return live;
    throw error;
  }
  for (const m of sessions) {
    if (new RegExp('^\\s*' + m.pid + '\\s+(?:.*/)?claude\\s*$', 'm').test(output))
      live.set(m.sessionId, m);
  }
  return live;
}

/** Read-only view of local provider logs. A provider outside `providers` is never read. */
export function observer(
  roots: Roots,
  home = homedir(),
  { providers = PROVIDERS }: { providers?: Provider[] } = {},
) {
  const prefixes = roots.map(([root]) => root.replace(/[^a-z0-9]/gi, '-'));
  let cache = new Map<string, LogState>();
  let signals = new Map<string, Signals>();
  let histories = new Map<string, { entries: Entry[]; earlier: boolean }>();
  let processes = new Map<string, ClaudeProcess>();
  const events: SessionEvent[] = [];
  const info = (available?: Set<Provider>): ProviderInfo[] =>
    PROVIDERS.filter((provider) => providers.includes(provider)).map((provider) => ({
      provider,
      available: !!available?.has(provider),
      capabilities: { history: true, reply: true, childTasks: provider === 'Claude' },
    }));
  function scan(
    now = Date.now(),
  ): Pick<Snapshot, 'scannedAt' | 'sessions' | 'warnings' | 'providers'> {
    if (!roots.length)
      return {
        scannedAt: now,
        sessions: [],
        warnings: ['Configure .env.local to watch projects'],
        providers: info(),
      };
    signals = new Map();
    histories = new Map();
    const next = new Map<string, LogState>(),
      warnings = new Set<string>(),
      titles = new Map<unknown, string>();
    const rows = new Map<string, Session>();
    const available = new Set<Provider>();
    let live = new Map<string, ClaudeProcess>();
    if (providers.includes('Claude')) {
      try {
        live = liveClaude(home, roots);
      } catch {
        warnings.add('Claude process check unavailable');
      }
    }
    processes = new Map([...live].map(([id, proc]) => ['Claude-' + id, proc]));
    if (providers.includes('Codex'))
      try {
        for (const line of readFileSync(join(home, '.codex/session_index.jsonl'), 'utf8')
          .trim()
          .split('\n')) {
          const t: { id?: unknown; thread_name?: unknown } = JSON.parse(line);
          titles.set(t.id, compact(t.thread_name, 100));
        }
      } catch {
        /* Titles are optional. */
      }
    function childTasks(path: string, parent: string) {
      const tasks: ChildTask[] = [];
      const folder = path.slice(0, -6);
      const dir = join(folder, 'subagents');
      try {
        if (
          !lstatSync(folder, { throwIfNoEntry: false })?.isDirectory() ||
          !lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()
        )
          return tasks;
        for (const file of readdirSync(dir, { withFileTypes: true })) {
          const match = /^agent-([a-z0-9_-]+)\.jsonl$/i.exec(file.name);
          if (!match || !file.isFile()) continue;
          try {
            const log = join(dir, file.name);
            const stat = statSync(log);
            if (stat.mtimeMs < now - day) continue;
            const metaPath = log.slice(0, -6) + '.meta.json';
            if (!lstatSync(metaPath, { throwIfNoEntry: false })?.isFile()) continue;
            const meta: TaskMeta = JSON.parse(readFileSync(metaPath, 'utf8'));
            if (meta.finished || meta.requestShape !== 'background') continue;
            const child = consume(log, stat, cache.get(log), roots, 'Claude', {
              parent,
              agent: match[1],
            });
            next.set(log, child);
            if (
              child.excluded ||
              child.id !== parent ||
              child.ended ||
              !child.at ||
              now - child.at > day
            )
              continue;
            tasks.push({
              id: match[1],
              name: compact(meta.description, 120) || 'Background agent',
              at: child.at,
              tool: child.tool,
            });
          } catch {
            warnings.add('Claude child log unavailable');
          }
        }
      } catch {
        warnings.add('Claude subagents unavailable');
      }
      return tasks;
    }
    function collect(provider: Provider, path: string) {
      try {
        const stat = statSync(path);
        const open = provider === 'Claude' && live.has(basename(path, '.jsonl'));
        if (!open && stat.mtimeMs < now - day) return;
        const s = consume(path, stat, cache.get(path), roots, provider);
        next.set(path, s);
        // The three are always set together.
        if (!s.id || s.i === undefined || !s.cwd || s.excluded) return;
        if (s.malformed) warnings.add(provider + ' skipped invalid records');
        const proc = provider === 'Claude' ? live.get(s.id) : undefined;
        const id = provider + '-' + s.id;
        const title = titles.get(s.id) || s.title || compact(proc?.name, 100);
        for (const mark of s.marks || [])
          events.push({
            ...mark,
            session: id,
            provider,
            title: title || UNTITLED,
            cwd: s.cwd,
          });
        s.marks = [];
        const { background, quietTasks } = splitTasks(
          provider === 'Claude' ? childTasks(path, s.id) : [],
          now,
        );
        if (!proc && !background.length && (!s.at || s.at < now - day)) return;
        let { state, reason, at = 0 } = s;
        if (proc) {
          live.delete(s.id);
          if (proc.status === 'busy' && (!at || proc.updatedAt > at)) {
            state = 'running';
            reason = 'Claude process reported busy';
            at = proc.updatedAt;
          } else if (
            (proc.status === 'idle' || proc.status === 'shell') &&
            (!state || state === 'running' || state === 'done')
          ) {
            state = 'waiting';
            reason = 'Open Claude process · ' + proc.status;
          } else if (proc.status === 'waiting') {
            state = 'decide';
            reason = 'Claude process waiting for input';
          }
        }
        const settled = settle({ state, reason, at }, background, now);
        signals.set(id, s);
        histories.set(id, { entries: s.entries || [], earlier: !!s.earlier });
        rows.set(id, {
          background,
          quietTasks,
          revision: s.offset,
          id,
          provider,
          i: s.i,
          cwd: s.cwd,
          thread: s.id,
          text: title || s.prompt || UNTITLED,
          event: s.event || 'No turn recorded',
          state: settled.state,
          reason: settled.reason,
          at: settled.at || proc?.updatedAt || 0,
        });
      } catch {
        warnings.add(provider + ' log unavailable');
      }
    }
    if (providers.includes('Codex'))
      try {
        for (const path of logs(join(home, '.codex/sessions'), 3)) collect('Codex', path);
        available.add('Codex');
      } catch {
        warnings.add('Codex unavailable');
      }
    if (providers.includes('Claude'))
      try {
        const dir = join(home, '.claude/projects');
        for (const d of readdirSync(dir, { withFileTypes: true })) {
          if (
            d.isDirectory() &&
            prefixes.some(
              (prefix) => d.name === prefix || d.name.startsWith(prefix + '-'),
            )
          )
            for (const path of logs(join(dir, d.name))) collect('Claude', path);
        }
        available.add('Claude');
      } catch {
        warnings.add('Claude logs unavailable');
      }
    for (const [thread, m] of live) {
      const id = 'Claude-' + thread;
      rows.set(id, {
        id,
        thread,
        provider: 'Claude',
        cwd: m.cwd,
        i: district(roots, m.cwd) ?? 0,
        at: m.updatedAt,
        text: compact(m.name, 100) || 'Claude session',
        state: 'waiting',
        reason: 'Open process · no matching log',
        event: 'Status unknown',
      });
    }
    cache = next;
    return {
      scannedAt: now,
      sessions: [...rows.values()].sort((a, b) => b.at - a.at),
      warnings: [...warnings],
      providers: info(available),
    };
  }
  return Object.assign(scan, {
    signals: (id: string) => signals.get(id),
    process: (id: string) => processes.get(id),
    history: (id: string) => histories.get(id),
    /** Marks read since the last call. A restart reads the logs again, so expect repeats. */
    events: () => events.splice(0),
  });
}

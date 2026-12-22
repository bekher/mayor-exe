import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import type { PullStatus, Session } from '../shared/contracts.ts';
import {
  matchPulls,
  repoName,
  toPull,
  type OpenPull,
  type PullMatch,
  type Signals,
} from '../shared/logs/pulls.ts';

/** A successful read. `partial` means older open PRs were left out. `open` covers the whole
 * account, so it is only for comparison and must never be stored. `account` is a hash. */
export interface PullRead {
  at: number;
  account: number;
  partial: boolean;
  open: OpenPull[];
  matched: PullMatch[];
}

/** GitHub's answer before `readPage` has checked it. */
export interface PullPage {
  errors?: unknown;
  id?: unknown;
  pageInfo?: { hasNextPage?: unknown } | null;
  nodes?: unknown;
}
export type FetchPulls = () => Promise<PullPage>;
export type ReadOrigin = (cwd: string) => Promise<string>;

const run = promisify(execFile);
const query = `query {
  viewer {
    id
    pullRequests(first:100, states:[OPEN], orderBy:{field:UPDATED_AT,direction:DESC}) {
      pageInfo { hasNextPage }
      nodes { url title isDraft reviewDecision createdAt updatedAt headRefName
        headRepository { nameWithOwner defaultBranchRef { name } } }
    }
  }
}`;

async function fetchPulls(): Promise<PullPage> {
  const { stdout } = await run(
    'gh',
    ['api', '--hostname', 'github.com', 'graphql', '-f', 'query=' + query],
    { timeout: 15000, env: { ...process.env, GH_PROMPT_DISABLED: '1' } },
  );
  const {
    data,
    errors,
  }: { data: { viewer: { id?: unknown; pullRequests: PullPage } }; errors?: unknown } =
    JSON.parse(stdout);
  return { errors, id: data.viewer.id, ...data.viewer.pullRequests };
}

async function origin(cwd: string) {
  const { stdout } = await run('git', ['config', '--get', 'remote.origin.url'], {
    cwd,
    timeout: 2500,
  });
  return stdout.trim();
}

/** Throws unless the whole answer is valid, because a PR left out by mistake would look closed. */
export function readPage(
  { errors, id, pageInfo, nodes }: PullPage,
  at: number,
): Omit<PullRead, 'matched'> {
  if (
    errors ||
    !id ||
    typeof id !== 'string' ||
    typeof pageInfo?.hasNextPage !== 'boolean' ||
    !Array.isArray(nodes)
  )
    throw Error('Incomplete GitHub answer');
  return {
    at,
    partial: pageInfo.hasNextPage,
    open: nodes.map(toPull),
    account: createHash('sha256').update(id).digest().readUIntBE(0, 6),
  };
}

/** How long an answer counts as current: a minute between reads, plus time for the next one. */
const FRESH = 90000;

export interface TrackerOptions {
  enabled?: boolean;
  /** Gets every new successful read, and the same read again when its matches change. */
  onMatch?: (read: PullRead) => void;
  clock?: () => number;
}

/**
 * Never block the local roster on network access. A failed or outdated read clears old badges
 * and leaves `pulls` undefined, so missing data cannot pass for "no open PRs".
 */
export function pullTracker(
  fetch: FetchPulls = fetchPulls,
  readOrigin: ReadOrigin = origin,
  { enabled = false, onMatch, clock = Date.now }: TrackerOptions = {},
) {
  let next = -Infinity,
    busy = false,
    reported = '';
  /** The last answer, unless it failed. */
  let read: ReturnType<typeof readPage> | undefined;
  let status: PullStatus = {
    state: 'off',
    message: 'PR tracking is off',
    checkedAt: null,
    open: null,
  };
  const current = (now = clock()) => (read && now - read.at < FRESH ? read : undefined);
  const remotes = new Map<string, { repo?: string; next: number }>();
  async function refresh() {
    try {
      const page = await fetch();
      read = readPage(page, clock());
      status = {
        state: read.partial ? 'partial' : 'ok',
        message: read.partial ? 'Latest 100 open PRs only' : '',
        checkedAt: read.at,
        open: read.open.length,
      };
    } catch {
      read = undefined;
      status = {
        ...status,
        state: 'unavailable',
        message: 'PRs unavailable · check gh auth status',
        open: null,
      };
    }
    busy = false;
  }
  function attach(
    sessions: Session[],
    signals: (id: string) => Signals | undefined,
    now = clock(),
  ): PullStatus {
    // Nobody may have asked for a while, and the login can have changed since.
    read = current(now);
    if (enabled && !read && status.state !== 'unavailable')
      status = { ...status, state: 'checking', message: 'Checking GitHub…', open: null };
    if (enabled && now >= next && !busy) {
      next = now + 60000;
      busy = true;
      refresh();
    }
    const matched: PullMatch[] = [];
    for (const t of sessions) {
      if (!read) {
        delete t.pulls;
        continue;
      }
      const info = signals(t.id) || {};
      const recorded = 'repo' in info;
      let remote = remotes.get(t.cwd);
      if (
        read.open.length &&
        info.branch &&
        !recorded &&
        (!remote || now >= remote.next)
      ) {
        // The previous answer stays in use while Git is read again.
        const entry = (remote = { repo: remote?.repo, next: now + 60000 });
        remotes.set(t.cwd, entry);
        readOrigin(t.cwd)
          .then((url) => {
            entry.repo = repoName(url);
          })
          .catch(() => {
            entry.repo = undefined;
          });
      }
      t.pulls = matchPulls(read.open, info, recorded ? info.repo : remote?.repo);
      for (const { url } of t.pulls)
        matched.push({ url, session: t.id, provider: t.provider, cwd: t.cwd });
    }
    if (read) {
      // Branch matches can follow one poll later, when Git has answered.
      const key = [read.at, ...matched.map((match) => JSON.stringify(match)).sort()].join(
        '\n',
      );
      if (key !== reported) {
        reported = key;
        try {
          onMatch?.({ ...read, matched });
        } catch {
          /* Badges do not depend on the listener. */
        }
      }
    }
    return { ...status };
  }
  return Object.assign(attach, {
    /** The account behind the last read, or undefined unless that read succeeded and is current. */
    account: () => current()?.account,
  });
}

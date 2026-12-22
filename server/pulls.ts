import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import type {
  Provider,
  PullAssociation,
  PullRequest,
  PullStatus,
  Session,
} from '../shared/contracts.ts';
import { partsOf, type LogRow } from './sessions/records.ts';

/** What a session's records say about its source. `repo` is `owner/repo` on GitHub. */
export interface Signals {
  links?: Map<string, 'record' | 'mention'>;
  branch?: string;
  repo?: string;
}
/** A PR next to a session that refers to it. */
export interface PullMatch {
  url: string;
  session: string;
  provider: Provider;
  cwd: string;
}
/**
 * Not sent to the browser: `source` is the head repository and branch, unless that is a
 * default branch.
 */
export type OpenPull = PullRequest & { createdAt: number | null; source?: string };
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
interface PullNode {
  url?: unknown;
  title?: unknown;
  isDraft?: unknown;
  reviewDecision?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
  headRefName?: string;
  headRepository?: {
    nameWithOwner?: string;
    defaultBranchRef?: { name?: string } | null;
  } | null;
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

/** Remotes can contain credentials, so only `owner/repo` is ever kept. Other hosts give undefined. */
export function repoName(remote: unknown) {
  if (typeof remote !== 'string') return;
  return /^(?:(?:https|ssh):\/\/(?:[^\s/\\?#@]*@)?github\.com(?::\d+)?\/|(?:[^\s/\\:@]+@)?github\.com:\/?)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i
    .exec(remote.trim())?.[1]
    .toLowerCase();
}

// Keep references even after the message drops out of the conversation window.
export function notePulls(s: Signals, row: LogRow) {
  const meta = row.type === 'session_meta' ? row.payload?.git : null;
  const branch = meta?.branch || row.gitBranch;
  if (typeof branch === 'string') s.branch = branch;
  if (meta?.repository_url) s.repo = repoName(meta.repository_url);
  const p = row.payload;
  const evidence = row.type === 'pr-link' ? 'record' : 'mention';
  const messages =
    evidence === 'record'
      ? [row.prUrl]
      : row.type === 'assistant'
        ? partsOf(row.message)
            .filter((part) => part.type === 'text')
            .map((part) => part.text)
        : row.type === 'event_msg' && p?.type === 'agent_message'
          ? [p.message]
          : row.type === 'event_msg' && p?.type === 'task_complete'
            ? [p.last_agent_message]
            : [];
  for (const text of messages) {
    if (typeof text !== 'string') continue;
    for (const [match] of text.matchAll(
      /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+\b/gi,
    )) {
      const links = (s.links ??= new Map());
      const url = match.toLowerCase();
      if (links.get(url) !== 'record') links.set(url, evidence);
      // Records outlast mentions, which can come from long lists of links.
      if (links.size > 32)
        links.delete(
          [...links].find(([, kind]) => kind === 'mention')?.[0] ?? [...links.keys()][0],
        );
    }
  }
}

const reviews = new Map<unknown, PullRequest['review']>([
  ['APPROVED', 'approved'],
  ['CHANGES_REQUESTED', 'changes'],
  ['REVIEW_REQUIRED', 'required'],
]);
const sourceOf = (repo?: string, branch?: string) =>
  repo && branch && !['main', 'master', 'HEAD'].includes(branch)
    ? repo + ' ' + branch
    : undefined;
const timeOf = (value: unknown) => Date.parse(String(value)) || null;

function toPull(node: PullNode | null): OpenPull {
  const url = String(node?.url);
  const [, repository, number] =
    /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)$/.exec(url) || [];
  if (
    !node ||
    !repository ||
    typeof node.title !== 'string' ||
    typeof node.isDraft !== 'boolean' ||
    node.reviewDecision === undefined
  )
    throw Error('Incomplete pull request');
  // A deleted fork has no head repository.
  const head = node.headRepository;
  return {
    url,
    repository,
    number: Number(number),
    title: node.title,
    draft: node.isDraft,
    review: reviews.get(node.reviewDecision) || 'none',
    updatedAt: timeOf(node.updatedAt),
    createdAt: timeOf(node.createdAt),
    source:
      node.headRefName === head?.defaultBranchRef?.name
        ? undefined
        : sourceOf(head?.nameWithOwner?.toLowerCase(), node.headRefName),
  };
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

/**
 * Exact URLs first, then the same source repository and a branch that is not its default.
 * `repo` comes from `repoName`.
 */
export function matchPulls(open: OpenPull[], { links, branch }: Signals, repo?: string) {
  const own = sourceOf(repo, branch);
  const result: PullAssociation[] = [];
  for (const { createdAt, source, ...pull } of open) {
    const linked = links?.get(pull.url.toLowerCase());
    if (!linked && (!own || source !== own)) continue;
    result.push({
      ...pull,
      evidence: linked || 'branch',
      match:
        linked === 'record'
          ? 'PR link recorded by the provider'
          : linked
            ? 'Linked in an agent message'
            : 'Branch ' + branch,
    });
  }
  return result;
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

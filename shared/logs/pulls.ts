// Pull requests as facts next to sessions: what logs say about them, what GitHub answers, and
// which belong together. Nothing here reads anything.
import type { Provider, PullAssociation, PullRequest, Review } from '../contracts.ts';
import { partsOf, type LogRow } from './records.ts';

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

/** One PR in GitHub's answer before `toPull` has checked it. */
export interface PullNode {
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

const reviews = new Map<unknown, Review>([
  ['APPROVED', 'approved'],
  ['CHANGES_REQUESTED', 'changes'],
  ['REVIEW_REQUIRED', 'required'],
]);
const sourceOf = (repo?: string, branch?: string) =>
  repo && branch && !['main', 'master', 'HEAD'].includes(branch)
    ? repo + ' ' + branch
    : undefined;
const timeOf = (value: unknown) => Date.parse(String(value)) || null;

/** Throws unless the PR is complete. */
export function toPull(node: PullNode | null): OpenPull {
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

const reviewText: Record<Review, string> = {
  approved: 'Approved',
  changes: 'Changes requested',
  required: 'Review required',
  none: 'No review decision',
};
/** The fixed reasons of PR events in the journal. */
export const PULL_OPENED = 'Pull request opened';
export const PULL_CLOSED = 'No longer open (merged or closed)';
/** What differs between two reads of a PR, or nothing worth an event. */
export function pullChange(
  before: Pick<PullRequest, 'draft' | 'review'>,
  after: Pick<PullRequest, 'draft' | 'review'>,
) {
  const changes = [];
  if (before.draft !== after.draft)
    changes.push(after.draft ? 'Converted to draft' : 'Marked ready for review');
  if (before.review !== after.review)
    changes.push(reviewText[before.review] + ' → ' + reviewText[after.review]);
  return changes.join(' · ');
}

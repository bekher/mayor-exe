// The pull requests of the public city: how each one stood eight hours before the visit, and
// what happens to it. GitHub is "read" once a minute, like the local service does.
import type { JournalEvent, PullStatus } from '../../../shared/contracts.ts';
import {
  CHANGES_PR,
  CLOSED_PR,
  DRAFT_PR,
  LIGHTHOUSE_PR,
  REVIEW_PR,
  demoPulls,
  earlierPulls,
  node,
} from '../../../shared/demo/pulls.ts';
import {
  PULL_CLOSED,
  PULL_OPENED,
  pullChange,
  toPull,
  type OpenPull,
} from '../../../shared/logs/pulls.ts';

const minute = 60000;
const url = (path: string) => 'https://github.com/example-org/' + path;

/** Whole minutes from the start of the visit, so a change is noticed when it happens. */
type Change = [
  minutes: number,
  change: Partial<Pick<OpenPull, 'draft' | 'review'>> | 'closed',
];
const changes = new Map<string, Change[]>([
  [CHANGES_PR, [[-180, { review: 'changes' }]]],
  [CLOSED_PR, [[-180, 'closed']]],
  [LIGHTHOUSE_PR, [[30, 'closed']]],
  [DRAFT_PR, [[70, { draft: false, review: 'required' }]]],
  [REVIEW_PR, [[62, { review: 'approved' }]]],
  [
    url('harbor/pull/23'),
    [
      [3, { review: 'approved' }],
      [55, 'closed'],
    ],
  ],
  [url('harbor/pull/25'), [[26, { review: 'changes' }]]],
  [
    url('railway/pull/31'),
    [
      [14, { review: 'required' }],
      [48, { review: 'approved' }],
    ],
  ],
  [
    url('library/pull/56'),
    [
      [8, { draft: false, review: 'required' }],
      [84, { review: 'approved' }],
    ],
  ],
  [url('market/pull/64'), [[18, 'closed']]],
  [url('garden/pull/9'), [[46, { draft: false, review: 'required' }]]],
]);

/** Every PR before its first change. */
function answers(epoch: number) {
  const opened = (at: number, pr: ReturnType<typeof node>) => ({
    ...pr,
    createdAt: new Date(epoch + at * minute).toISOString(),
    updatedAt: new Date(epoch + at * minute).toISOString(),
  });
  const latest = new Map(demoPulls(epoch).nodes.map((pr) => [pr.url, pr.updatedAt]));
  return [
    ...earlierPulls(epoch).nodes.map((pr) => ({
      ...pr,
      updatedAt: latest.get(pr.url) ?? pr.updatedAt,
    })),
    opened(
      -620,
      node(
        url('harbor/pull/23'),
        'berths/tide',
        'Show the tide on the berth board',
        'REVIEW_REQUIRED',
        epoch,
      ),
    ),
    opened(
      -50,
      node(
        url('harbor/pull/25'),
        'mooring/untangle',
        'Give every boat a berth of its own',
        'REVIEW_REQUIRED',
        epoch,
      ),
    ),
    opened(
      -900,
      node(
        url('railway/pull/31'),
        'board/delay-first',
        'Print the delay before the platform',
        'CHANGES_REQUESTED',
        epoch,
      ),
    ),
    opened(
      -52,
      node(
        url('library/pull/56'),
        'cards/merge-authors',
        'Merge duplicate author cards',
        null,
        epoch,
        true,
      ),
    ),
    opened(
      -200,
      node(
        url('market/pull/64'),
        'till/round-once',
        'Round prices at the till only',
        'APPROVED',
        epoch,
      ),
    ),
    opened(
      6,
      node(
        url('garden/pull/9'),
        'compost/heat-map',
        'Map the temperature of the compost',
        null,
        epoch,
        true,
      ),
    ),
  ];
}

export interface PullNews {
  open: OpenPull[];
  /** All changes so far, whatever the last check-in was. */
  events: JournalEvent[];
  status: PullStatus;
}

export function pullsAt(epoch: number, now: number): PullNews {
  const checkedAt = now - ((now - epoch) % minute);
  const open: OpenPull[] = [];
  const events: JournalEvent[] = [];
  for (const answer of answers(epoch)) {
    let pull: OpenPull | undefined = toPull(answer);
    const { title, url, createdAt } = pull;
    if (createdAt === null || createdAt > checkedAt) continue;
    events.push({ kind: 'pr-opened', at: createdAt, title, reason: PULL_OPENED, url });
    for (const [minutes, change] of changes.get(url) ?? []) {
      const at = epoch + minutes * minute;
      if (!pull || at > checkedAt) break;
      if (change === 'closed') {
        events.push({ kind: 'pr-closed', at, title, reason: PULL_CLOSED, url });
        pull = undefined;
        continue;
      }
      const next: OpenPull = { ...pull, ...change, updatedAt: at };
      const reason = pullChange(pull, next);
      events.push({ kind: 'pr-changed', at, title, reason, url });
      pull = next;
    }
    if (pull) open.push(pull);
  }
  open.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  return {
    open,
    events,
    status: { state: 'ok', message: '', checkedAt, open: open.length },
  };
}

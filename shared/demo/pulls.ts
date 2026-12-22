// Fictional pull requests, as GitHub would answer.
import type { PullMatch } from '../logs/pulls.ts';
import { sessionId } from './logs.ts';

const minute = 60000;
const org = 'https://github.com/example-org/';
export const LIGHTHOUSE_PR = org + 'lighthouse/pull/42';
export const DRAFT_PR = org + 'lighthouse/pull/45';
export const CHANGES_PR = org + 'bakery/pull/18';
export const REVIEW_PR = org + 'observatory/pull/7';
export const CLOSED_PR = org + 'bakery/pull/11';

export const node = (
  url: string,
  branch: string,
  title: string,
  review: string | null,
  updatedAt: number,
  isDraft = false,
) => ({
  url,
  title,
  isDraft,
  reviewDecision: review,
  // Before every briefing window, so the demo reports no opened PR.
  createdAt: '2026-01-02T09:00:00Z',
  updatedAt: new Date(updatedAt).toISOString(),
  headRefName: branch,
  headRepository: {
    nameWithOwner: url.split('/').slice(3, 5).join('/'),
    defaultBranchRef: { name: 'main' },
  },
});

/** The GitHub answer now: one PR shared by two sessions, and a second draft on one of them. */
export const demoPulls = (now: number) => ({
  id: 'demo',
  pageInfo: { hasNextPage: false },
  nodes: [
    node(
      LIGHTHOUSE_PR,
      'lamp/dawn-dimmer',
      'Dim the lamp gradually at dawn',
      'APPROVED',
      now - 25 * minute,
    ),
    node(
      DRAFT_PR,
      'lamp/fog-schedule',
      'Draft a fog schedule for the horn',
      null,
      now - 70 * minute,
      true,
    ),
    node(
      CHANGES_PR,
      'oven/preheat',
      'Preheat ovens from the weekly plan',
      'CHANGES_REQUESTED',
      now - 180 * minute,
    ),
    node(
      REVIEW_PR,
      'charts/long-exposure',
      'Combine long-exposure frames into one night chart, keep the original timestamps for every frame, ' +
        'explain rejected frames in plain language, and fall back to the previous chart whenever cloud cover hides more than half of the visible sky',
      'REVIEW_REQUIRED',
      now - 300 * minute,
    ),
  ],
});

/** The same account eight hours ago: one PR still open and one not yet reviewed. */
export function earlierPulls(now: number) {
  const page = demoPulls(now - 480 * minute);
  return {
    ...page,
    nodes: [
      ...page.nodes.map((pr) =>
        pr.url === CHANGES_PR ? { ...pr, reviewDecision: 'REVIEW_REQUIRED' } : pr,
      ),
      node(
        CLOSED_PR,
        'recipes/units',
        'Show recipe weights in grams',
        'APPROVED',
        now - 600 * minute,
      ),
    ],
  };
}

/** The bakery sessions those two belong to. */
export const earlierMatches: PullMatch[] = [
  {
    url: CHANGES_PR,
    session: sessionId('Claude', 11),
    provider: 'Claude',
    cwd: '/demo/bakery',
  },
  {
    url: CLOSED_PR,
    session: sessionId('Codex', 5),
    provider: 'Codex',
    cwd: '/demo/bakery',
  },
];

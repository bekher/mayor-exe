import type { Evidence, PullStatus } from '../../../shared/contracts.ts';
import {
  pullFreshness,
  pullsKnown,
  pullState,
  type SessionView,
} from '../../../shared/sessions.ts';
import { PullTitle } from '../ui/PullTitle.tsx';
import css from './Inspector.module.css';

/** Added to the readable match, which already names the source. */
const EVIDENCE: Record<Evidence, string> = {
  record: '',
  mention: ' · the mention may be incidental',
  branch: ' · same repository and branch',
};

export function Pulls({
  session: t,
  status,
  now,
  demo,
}: {
  session: SessionView;
  status?: PullStatus;
  now: number;
  demo?: boolean;
}) {
  // Only Desk snapshots carry a PR status.
  if (!status && !t.pulls?.length) return null;
  if (!t.pulls?.length)
    return (
      <p className={css.freshness}>
        {pullsKnown(status)
          ? 'No open PR matched this session'
          : status?.state === 'off'
            ? 'Open PRs not tracked'
            : 'Open PRs unknown'}{' '}
        · {pullFreshness(status, now)}
      </p>
    );
  return (
    <div className={css.pulls}>
      <ul aria-label="Open pull requests">
        {t.pulls.map((pr) => (
          <li key={pr.url}>
            <small>
              {pr.repository} #{pr.number} · <b>{pullState(pr)}</b>
            </small>
            <PullTitle url={pr.url} title={pr.title} demo={demo} />
            <small>
              {pr.match}
              {EVIDENCE[pr.evidence]}
            </small>
          </li>
        ))}
      </ul>
      <p className={css.freshness}>
        {pullFreshness(status, now)} · A match does not prove the session wrote the PR.
      </p>
    </div>
  );
}

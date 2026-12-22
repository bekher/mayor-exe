import type { PullStatus } from '../../../shared/contracts.ts';
import {
  plural,
  pullFreshness,
  pullsKnown,
  pullStage,
  uniquePulls,
  type SessionView,
} from '../../../shared/sessions.ts';
import { PUBLIC_DEMO } from '../live/edition.ts';
import css from './Desk.module.css';

const STAGES = {
  required: 'waiting for review',
  changes: 'with changes requested',
  approved: 'approved',
  none: 'open without a review decision',
  draft: 'still a draft',
};

interface Props {
  rows: SessionView[];
  status?: PullStatus;
  now: number;
}

/** Answers "what am I waiting on" above the matching sessions. */
export function PullSummary({ rows, status, now }: Props) {
  if (!PUBLIC_DEMO && status?.state === 'off')
    return (
      <div className={css.unknown}>
        <b>GitHub is off, so open PRs are not tracked.</b>
        <p>
          To include them, set <code>CITY_GITHUB=on</code> in <code>.env.local</code> and
          restart the city.
        </p>
      </div>
    );

  const freshness = pullFreshness(status, now);
  if (!pullsKnown(status))
    return (
      <div className={css.unknown}>
        <b>Open PRs are unknown right now.</b>
        <p>{freshness} · This does not mean there are none.</p>
      </div>
    );

  const pulls = uniquePulls(rows);
  const stages = Object.entries(STAGES).flatMap(([stage, label]) => {
    const n = pulls.filter(({ pr }) => pullStage(pr) === stage).length;
    return n ? [n + ' ' + label] : [];
  });
  return (
    <div className={css.summary}>
      {!!pulls.length && (
        <>
          <b>
            {plural(pulls.length, 'open PR')} in {plural(rows.length, 'session')}
          </b>
          <p>{stages.join(' · ')}</p>
        </>
      )}
      <p>
        <small>
          {freshness}
          {status?.state === 'ok' &&
            status.open != null &&
            ' · ' +
              plural(status.open, 'open PR') +
              ' by you on GitHub, matched to sessions where possible'}
        </small>
      </p>
    </div>
  );
}

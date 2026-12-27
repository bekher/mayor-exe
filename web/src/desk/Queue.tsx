import { Fragment, type KeyboardEvent, type Ref } from 'react';
import {
  activityLabel,
  ago,
  group,
  needsYou,
  GROUPS,
  pullLabel,
  pullsKnown,
  working,
  type Filter,
  type SessionView,
} from '../../../shared/sessions.ts';
import type { City } from '../live/useCity.ts';
import ui from '../ui/ui.module.css';
import css from './Desk.module.css';
import { PullSummary } from './PullSummary.tsx';

interface Props {
  ref: Ref<HTMLElement>;
  rows: SessionView[];
  active?: SessionView;
  filter: Filter;
  city: City;
  /** A search or project is narrowing the queue. */
  searching: boolean;
  onOpen(t: SessionView): void;
  onReset(): void;
  onKeyDown(e: KeyboardEvent): void;
}

export function Queue({
  ref,
  rows,
  active,
  filter,
  city,
  searching,
  onOpen,
  onReset,
  onKeyDown,
}: Props) {
  const { snapshot, now } = city;
  const unknown = filter === 'Open PRs' && !pullsKnown(snapshot?.pullStatus);

  return (
    <section ref={ref} aria-label="Work queue" className={ui.sunken + ' ' + css.queue}>
      {filter === 'Open PRs' && snapshot && (
        <PullSummary rows={rows} status={snapshot.pullStatus} now={now} />
      )}

      {!rows.length && (
        <div className={css.empty}>
          {!snapshot ? (
            <p>{city.status}</p>
          ) : (
            <>
              {!unknown && (
                <p>
                  {searching ? 'No matches in this view.' : 'Nothing here right now.'}
                </p>
              )}
              <button type="button" className={ui.button} onClick={onReset}>
                Show all sessions
              </button>
            </>
          )}
        </div>
      )}

      <div onKeyDown={onKeyDown}>
        {rows.map((t, i) => (
          <Fragment key={t.id}>
            {(!i || group(rows[i - 1]) !== group(t)) && (
              <h2 className={css.groupHeading} data-state={group(t)}>
                {GROUPS[group(t)]}
              </h2>
            )}
            <button
              type="button"
              className={css.row}
              tabIndex={t === active ? 0 : -1}
              aria-current={t === active || undefined}
              onClick={() => onOpen(t)}
            >
              <small>
                {t.pinned && <span className={css.pin}>★ Pinned </span>}
                {t.project} · {t.provider} · {ago(t.at, now)}
              </small>
              <b>{t.text}</b>
              {needsYou(t) && (
                <small className={css.preview}>
                  {t.state === 'quiet' ? t.reason : t.event || t.reason}
                </small>
              )}
              {t.pulls?.map((pr) => (
                <small key={pr.url} className={css.pull}>
                  {pullLabel(pr)}
                  {filter === 'Open PRs' && ' · ' + pr.title}
                </small>
              ))}
              {working(t) && (
                <small className={css.activity}>
                  {city.connected && <i className={ui.spinner} aria-hidden="true" />}{' '}
                  {activityLabel(t)}
                </small>
              )}
            </button>
          </Fragment>
        ))}
      </div>
    </section>
  );
}

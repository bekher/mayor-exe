import { APPS } from '../desktop/routes.ts';
import type { Ref } from 'react';
import {
  activityLabel,
  ago,
  GROUPS,
  plural,
  working,
  type SessionView,
} from '../../../shared/sessions.ts';
import ui from '../ui/ui.module.css';
import css from './District.module.css';
import { hasBuilding } from './scene/scene.ts';

interface Props {
  ref: Ref<HTMLElement>;
  project: string;
  sessions: SessionView[];
  selected: string | null;
  now: number;
  onOpen(t: SessionView): void;
}

/** Every session of the district, including finished ones and those a building hides. */
export function Roster({ ref, project, sessions, selected, now, onOpen }: Props) {
  const rows = sessions.filter((t) => !t.hidden);
  const hidden = sessions.length - rows.length;

  return (
    <section
      ref={ref}
      id="roster"
      aria-label={'Sessions in ' + project}
      className={ui.sunken + ' ' + css.roster}
    >
      <h2 className={css.heading}>
        {project} · {plural(rows.length, 'session')}
      </h2>
      <ul>
        {rows.map((t) => (
          <li key={t.id}>
            <button
              type="button"
              className={css.row}
              aria-current={t.id === selected || undefined}
              onClick={() => onOpen(t)}
            >
              <small>
                <b data-state={t.state}>{GROUPS[t.state]}</b> · {t.provider} ·{' '}
                {ago(t.at, now)}
                {!hasBuilding(t) && ' · no building'}
              </small>
              <span>{t.text}</span>
              {working(t) && <small className={css.activity}>▶ {activityLabel(t)}</small>}
            </button>
          </li>
        ))}
      </ul>
      {!rows.length && <p className={css.note}>No sessions in the last 24 hours.</p>}
      {!!hidden && (
        <p className={css.note}>
          {hidden} dismissed or snoozed. <a href={APPS.desk.path}>Restore in the Desk</a>
        </p>
      )}
    </section>
  );
}

import type { ChildTask } from '../../../shared/contracts.ts';
import {
  activityLabel,
  ago,
  GROUPS,
  plural,
  type SessionView,
} from '../../../shared/sessions.ts';
import type { City } from '../live/useCity.ts';
import ui from '../ui/ui.module.css';
import { Actions } from './Actions.tsx';
import { Composer } from './Composer.tsx';
import { Pulls } from './Pulls.tsx';
import { Reader } from './Reader.tsx';
import css from './Inspector.module.css';

interface Props {
  session: SessionView;
  now: number;
  city: City;
  /** Adds the explicit reply form. Without it the inspector is read-only. */
  replies?: boolean;
  fill?: boolean;
  onProject?: () => void;
}

/** Everything known about one session. The host decides size and scrolling. */
export function Inspector({ session: t, now, city, replies, fill, onProject }: Props) {
  const demo = city.snapshot?.demo;
  // The key drops copy and storage feedback that belongs to another session.
  return (
    <div className={css.inspector} key={t.id} data-desk={fill}>
      <div className={css.heading}>
        {onProject ? (
          <button type="button" className={ui.button} onClick={onProject}>
            ‹ {t.project}
          </button>
        ) : (
          <b>{t.project}</b>
        )}
        <span className={css.state} data-state={t.state}>
          {GROUPS[t.state]}
        </span>
        <small>
          {t.provider} · {t.label}
        </small>
        {t.hidden && <span className={css.state}>{GROUPS.hidden}</span>}
      </div>
      <h2 className={css.title}>{t.text}</h2>

      {!!t.background?.length && (
        <Tasks title={'▶ ' + activityLabel(t)} tasks={t.background} now={now} />
      )}
      {!!t.quietTasks?.length && (
        <Tasks
          quiet
          title={
            plural(t.quietTasks.length, 'quiet background task') +
            ' · unfinished, no recent activity'
          }
          tasks={t.quietTasks}
          now={now}
        />
      )}
      <Pulls session={t} status={city.snapshot?.pullStatus} now={now} demo={demo} />
      <Reader session={t} demo={demo} connected={city.connected} fill={fill} />

      <details className={css.meta}>
        <summary>Session info</summary>
        <small>{t.reason}</small>
        <small>
          {new Date(t.at).toLocaleString()} · {t.cwd}
        </small>
        <small>{t.thread}</small>
      </details>
      <div className={replies ? css.footer : undefined}>
        {replies && <Composer session={t} demo={demo} />}
        <Actions session={t} city={city} replies={replies} />
      </div>
    </div>
  );
}

interface TasksProps {
  title: string;
  tasks: ChildTask[];
  now: number;
  quiet?: boolean;
}

function Tasks({ title, tasks, now, quiet }: TasksProps) {
  return (
    <div className={css.tasks} data-quiet={quiet}>
      <b>{title}</b>
      <ul>
        {tasks.map((task) => (
          <li key={task.id}>
            {task.name}
            <small>
              {task.tool && 'Last tool · ' + task.tool + ' · '}
              {ago(task.at, now)}
            </small>
          </li>
        ))}
      </ul>
    </div>
  );
}

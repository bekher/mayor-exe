import type { PullStatus } from '../../../shared/contracts.ts';
import {
  FILTERS,
  matches,
  pullsKnown,
  type Filter,
  type SessionView,
} from '../../../shared/sessions.ts';
import ui from '../ui/ui.module.css';
import css from './Desk.module.css';

interface Props {
  /** Sessions left after search and project, before the filter. */
  pool: SessionView[];
  filter: Filter;
  status?: PullStatus;
  onPick(filter: Filter): void;
}

export function Filters({ pool, filter, status, onPick }: Props) {
  return (
    <nav aria-label="Work filters" className={css.filters}>
      {FILTERS.map((label) => {
        const unknown = label === 'Open PRs' && !pullsKnown(status);
        const pressed = label === filter;
        // While GitHub is off, the view explains how to turn it on.
        return (
          <button
            key={label}
            type="button"
            className={ui.button}
            aria-pressed={pressed}
            disabled={unknown && !pressed && status?.state !== 'off'}
            title={label === 'Open PRs' ? 'Sessions with a matching open PR' : undefined}
            onClick={() => onPick(label)}
          >
            {label} <b>{unknown ? '?' : pool.filter((t) => matches(t, label)).length}</b>
          </button>
        );
      })}
    </nav>
  );
}

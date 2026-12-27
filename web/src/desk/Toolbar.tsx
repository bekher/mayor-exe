import type { Ref } from 'react';
import ui from '../ui/ui.module.css';
import css from './Desk.module.css';

export type View = 'queue' | 'live' | 'briefing';

const VIEWS: Record<View, string> = {
  queue: 'Queue',
  live: 'Live output',
  briefing: 'Since last check-in',
};

export interface Project {
  name: string;
  /** District index, as the value of an option. */
  value: string;
}

interface Props {
  view: View;
  onView(view: View): void;
  projects: Project[];
  project: string;
  onProject(value: string): void;
  search: Ref<HTMLInputElement>;
  query: string;
  onQuery(query: string): void;
  /** Arrow down in the search box. */
  onEnterQueue(): void;
}

/** Switches between queue and briefing. The queue can be narrowed by project and text. */
export function Toolbar({
  view,
  onView,
  projects,
  project,
  onProject,
  search,
  query,
  onQuery,
  onEnterQueue,
}: Props) {
  return (
    <div className={ui.toolbar}>
      <div role="group" aria-label="View" className={css.group}>
        {(Object.keys(VIEWS) as View[]).map((id) => (
          <button
            key={id}
            type="button"
            className={ui.button}
            aria-pressed={view === id}
            onClick={() => onView(id)}
          >
            {VIEWS[id]}
          </button>
        ))}
      </div>

      {view === 'queue' && (
        <div className={css.search}>
          <select
            className={ui.field}
            aria-label="Project"
            value={project}
            onChange={(e) => onProject(e.target.value)}
          >
            <option value="">All projects</option>
            {projects.map((p) => (
              <option key={p.value} value={p.value}>
                {p.name}
              </option>
            ))}
          </select>
          <input
            ref={search}
            className={ui.field}
            type="search"
            aria-label="Search work"
            aria-keyshortcuts="/"
            placeholder="Find a session or PR ( / )"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowDown') return;
              e.preventDefault();
              onEnterQueue();
            }}
          />
        </div>
      )}
    </div>
  );
}

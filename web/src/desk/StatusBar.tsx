import { plural, pullFreshness } from '../../../shared/sessions.ts';
import type { City } from '../live/useCity.ts';
import ui from '../ui/ui.module.css';
import css from './Desk.module.css';

export function StatusBar({ city }: { city: City }) {
  const { snapshot, connected, sessions, status, now } = city;
  // The visible status has a clock. Announce only real changes, not every poll.
  const announced = !snapshot
    ? status
    : !connected
      ? 'Disconnected. Showing the last known sessions.'
      : snapshot.warnings.length
        ? 'Partial. ' + snapshot.warnings.join('. ')
        : 'Connected';
  const hidden = sessions.filter((t) => t.hidden).length;

  return (
    <footer className={ui.statusBar}>
      <span className={ui.spoken} role="status">
        {announced}
      </span>
      <span data-offline={!!snapshot && !connected} className={css.connection}>
        {status}
      </span>
      {snapshot && (
        <span>
          {plural(sessions.length, 'session')}
          {!!hidden && ' · ' + hidden + ' hidden'}
        </span>
      )}
      {snapshot && <span>{pullFreshness(snapshot.pullStatus, now)}</span>}
      <span className={css.note}>
        Last 24 hours plus open Claude sessions. Snoozes and dismissals stay in this
        browser until new activity.
      </span>
    </footer>
  );
}

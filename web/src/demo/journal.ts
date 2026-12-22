import type { Journal, JournalEvent } from '../../../shared/contracts.ts';
import type { PullNews } from './pulls.ts';
import type { Observed } from './world.ts';

/** What the local service keeps in SQLite. Here, every event can be computed again. */
export function journalAt(
  now: number,
  checkpoint: number,
  city: Observed[],
  pulls: PullNews,
): Journal {
  const events = city.flatMap(({ session, marks }) =>
    marks.map((mark): JournalEvent => ({
      ...mark,
      title: session.text,
      session: session.id,
      provider: session.provider,
      i: session.i,
    })),
  );
  return {
    available: true,
    checkpoint,
    since: checkpoint,
    scannedAt: now,
    events: [...events, ...pulls.events]
      .filter(({ at }) => at > checkpoint && at <= now)
      .sort((a, b) => b.at - a.at),
    gaps: [],
    retentionDays: 14,
  };
}

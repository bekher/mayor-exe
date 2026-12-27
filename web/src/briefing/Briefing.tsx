import { useCallback, useEffect, useRef, useState } from 'react';
import { buildBriefing, type BriefingItem } from '../../../shared/briefing.ts';
import type { Journal } from '../../../shared/contracts.ts';
import { ago, plural, shortTime } from '../../../shared/sessions.ts';
import { useWindow } from '../desktop/window.ts';
import { fetchJournal, saveCheckpoint } from '../live/api.ts';
import type { City } from '../live/useCity.ts';
import { PullTitle } from '../ui/PullTitle.tsx';
import ui from '../ui/ui.module.css';
import css from './Briefing.module.css';
import { Handoff } from './Handoff.tsx';

interface Props {
  city: City;
  onOpen(sessionId: string): void;
}

/** Opening this report changes nothing. Only the button moves the checkpoint. */
export function Briefing({ city, onOpen }: Props) {
  const { active } = useWindow();
  // Undefined while loading, null until a read succeeds.
  const [journal, setJournal] = useState<Journal | null>();
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const request = useRef(0);

  const load = useCallback(async () => {
    const id = ++request.current;
    const next = await fetchJournal().catch(() => null);
    // After a failure the events are unknown, but the last known check-in stays.
    if (id === request.current)
      setJournal((old) =>
        next?.available
          ? next
          : old
            ? { ...old, available: false, events: [], gaps: [] }
            : null,
      );
    return next;
  }, []);

  // The journal only includes PR events while GitHub answers.
  const { state, checkedAt } = city.snapshot?.pullStatus ?? {};
  useEffect(() => {
    if (!active) return;
    load();
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, 30000);
    return () => {
      request.current++;
      clearInterval(timer);
    };
  }, [load, active, state, checkedAt]);

  if (!city.snapshot || journal === undefined)
    return (
      <main className={css.report}>
        <p>{city.snapshot ? 'Reading local events…' : city.status}</p>
      </main>
    );

  const { headline, notices, sections, pulls } = buildBriefing({
    ...city,
    snapshot: city.snapshot,
    journal,
  });
  const attention = sections.filter(
    ({ id }) => id !== 'changes' && id !== 'running' && id !== 'pulls',
  );
  const updates = sections.filter((section) => !attention.includes(section));
  const columns = attention.some((section) => section.items.length)
    ? [attention, updates]
    : [updates];
  const last = journal?.checkpoint
    ? shortTime(journal.checkpoint) + ' · ' + ago(journal.checkpoint, city.now)
    : '';

  async function checkIn() {
    if (!journal) return;
    setSaving(true);
    setFeedback('');
    // The displayed scan time, so anything newer stays in the next report.
    const at = journal.scannedAt;
    const saved = await saveCheckpoint(at).catch(() => null);
    if (saved) setJournal((old) => old && { ...old, ...saved });
    // Only the answer may have been lost, so the journal decides.
    const checkpoint = (await load())?.checkpoint ?? 0;
    setFeedback(
      saved || checkpoint >= at
        ? 'Checked in. The next report starts from here.'
        : 'Check-in could not be confirmed. The last known check-in is shown above. Trying again is safe.',
    );
    setSaving(false);
  }

  return (
    <main className={css.report} aria-label="Since last check-in">
      <div className={css.top}>
        <div>
          <h2>Since last check-in</h2>
          <p className={css.meta}>
            {!journal?.available
              ? 'Check-in history unavailable' + (last && ' · last known ' + last)
              : last || 'No check-in yet · showing the last 24 hours'}
          </p>
        </div>
        <Handoff sessions={city.sessions} />
        <button
          className={ui.button}
          data-tour="check-in"
          disabled={!journal || saving}
          onClick={checkIn}
        >
          Mark as caught up
        </button>
      </div>
      <p role="status" className={css.meta} data-tour="checked-in">
        {feedback}
      </p>

      <p className={css.headline}>{headline.join(' ')}</p>
      {!!notices.length && (
        <ul className={css.notices} aria-label="Coverage">
          {notices.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      )}

      <div className={css.columns}>
        {columns.map((column) => (
          <div key={column[0].id}>
            {column.map(
              ({ id, title, items }) =>
                (!!items.length || id === 'changes') && (
                  <section key={id} data-section={id} aria-labelledby={'briefing-' + id}>
                    <h3 id={'briefing-' + id}>
                      {title}{' '}
                      <span>
                        {id === 'changes' && !journal?.available ? '?' : items.length}
                      </span>
                    </h3>
                    {!items.length && (
                      <p className={css.meta}>
                        {journal?.available
                          ? 'Nothing recorded in this period.'
                          : 'Unknown.'}
                      </p>
                    )}
                    <ul>
                      {items.map((item, k) => (
                        <Item
                          key={item.key}
                          item={item}
                          demo={city.snapshot?.demo}
                          onOpen={onOpen}
                          heading={item.project !== items[k - 1]?.project}
                        />
                      ))}
                    </ul>
                  </section>
                ),
            )}
          </div>
        ))}
      </div>
      <p className={css.meta}>
        {pulls !== null &&
          plural(pulls, 'unique open PR') + ' linked to visible sessions. '}
        A finished turn is not finished work. Merges and deployments are not tracked: a PR
        that left the open list may be merged or closed.
      </p>
    </main>
  );
}

interface ItemProps {
  item: BriefingItem;
  /** Starts a project. */
  heading: boolean;
  demo?: boolean;
  onOpen(sessionId: string): void;
}

function Item({ item, heading, demo, onOpen }: ItemProps) {
  const [only] = item.sessions;
  return (
    <li className={css.item}>
      {heading && <h4>{item.project}</h4>}
      <div className={css.title}>
        {item.pinned && <span className={css.pin}>★ Pinned </span>}
        {item.url ? (
          <PullTitle url={item.url} title={item.title} demo={demo} />
        ) : only ? (
          <button onClick={() => onOpen(only.id)}>{item.title}</button>
        ) : (
          <b>{item.title}</b>
        )}
      </div>
      {item.preview && <p className={css.preview}>{item.preview}</p>}
      <p className={item.preview ? css.meta : undefined}>{item.detail}</p>
      <time className={css.meta} dateTime={new Date(item.at).toISOString()}>
        {item.provider && item.provider + ' · '}
        {shortTime(item.at)}
      </time>
      {item.url &&
        item.sessions.map((t) => (
          <button key={t.id} className={css.agent} onClick={() => onOpen(t.id)}>
            {t.text}
          </button>
        ))}
    </li>
  );
}

import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { History, HistoryEntry, Provider } from '../../../shared/contracts.ts';
import {
  activityLabel,
  working,
  plural,
  shortTime,
  type SessionView,
} from '../../../shared/sessions.ts';
import { useWindow } from '../desktop/window.ts';
import { fetchHistory } from '../live/api.ts';
import { TitleBar } from '../ui/TitleBar.tsx';
import ui from '../ui/ui.module.css';
import { useWindowEvent } from '../ui/useWindowEvent.ts';
import css from './Reader.module.css';

interface Props {
  session: SessionView;
  demo?: boolean;
  connected?: boolean;
  fill?: boolean;
  /** Keep a live monitor on this session when the user starts reading. */
  onInspect?(): void;
}

/** The recent conversation. Keyed so one session's messages never show under another. */
export function Reader(props: Props) {
  return <Conversation key={props.session.id} {...props} />;
}

const atBottom = (log: HTMLElement) =>
  log.scrollHeight - log.scrollTop - log.clientHeight < 30;
const topIn = (log: HTMLElement, el: Element) =>
  el.getBoundingClientRect().top - log.getBoundingClientRect().top;

function Conversation({ session: t, demo, connected = true, fill, onInspect }: Props) {
  const { active } = useWindow();
  const [history, setHistory] = useState<History | null>(null);
  const [failed, setFailed] = useState(false);
  const [unread, setUnread] = useState(false);
  const [wide, setWide] = useState(false);

  const box = useRef<HTMLDivElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const expand = useRef<HTMLButtonElement>(null);
  /** Version loaded or in flight. Cleared by a failure so the next poll retries. */
  const requested = useRef<number | null>(null);
  /** Puts the reading position back once new content or a new size is on screen. */
  const restore = useRef<(() => void) | null>(null);

  // Every poll passes a new session object, which is what allows the retry.
  useEffect(() => {
    const version = t.revision ?? t.at;
    if (requested.current === version) return;
    requested.current = version;
    fetchHistory(t.id)
      .then((next) => {
        if (requested.current !== version) return;
        const el = log.current;
        if (el) {
          const pinned = atBottom(el),
            top = el.scrollTop;
          setUnread(!pinned);
          restore.current = () => {
            el.scrollTop = pinned ? el.scrollHeight : top;
          };
        }
        setHistory(next);
        setFailed(false);
      })
      .catch(() => {
        if (requested.current !== version) return;
        requested.current = null;
        setFailed(true);
      });
  }, [t]);

  useLayoutEffect(() => {
    restore.current?.();
    restore.current = null;
  }, [history, wide]);

  function toggle() {
    const el = log.current!;
    const anchor = [...el.children].find(
      (child) => child.getBoundingClientRect().bottom > el.getBoundingClientRect().top,
    );
    const pinned = atBottom(el),
      offset = anchor ? topIn(el, anchor) : 0;
    restore.current = () => {
      if (pinned) el.scrollTop = el.scrollHeight;
      else if (anchor) el.scrollTop += topIn(el, anchor) - offset;
    };
    if (!wide) onInspect?.();
    setWide(!wide);
  }
  function close() {
    toggle();
    // The close control disappears. Expand and Collapse are one button that stays.
    expand.current?.focus();
  }

  /** The first tab stop follows the last one, and the other way round. */
  function trapTab(e: KeyboardEvent) {
    const stops = [
      ...box.current!.querySelectorAll<HTMLElement>('a[href],button,[tabindex="0"]'),
    ];
    const edge = stops.at(e.shiftKey ? 0 : -1);
    const inside = box.current!.contains(document.activeElement);
    if (inside && document.activeElement !== edge) return;
    e.preventDefault();
    stops.at(e.shiftKey ? -1 : 0)?.focus();
  }
  // The expanded reader covers the page, so page shortcuts and Tab stay inside it.
  useWindowEvent(
    'keydown',
    (e) => {
      if (e.key === 'Escape') toggle();
      if (e.key === 'Tab') trapTab(e);
      if (!e.ctrlKey && !e.metaKey) e.stopImmediatePropagation();
    },
    { enabled: wide && active, capture: true },
  );

  return (
    <div
      ref={box}
      className={css.reader}
      data-wide={wide}
      data-fill={fill}
      role={wide ? 'dialog' : undefined}
      aria-modal={wide || undefined}
      aria-label={wide ? 'Conversation' : undefined}
    >
      <TitleBar
        title="Conversation"
        name="expanded conversation"
        demo={wide && demo}
        onClose={wide ? close : undefined}
      >
        <div className={css.tools}>
          <button
            type="button"
            className={ui.button}
            onClick={() => {
              log.current!.scrollTop = log.current!.scrollHeight;
              setUnread(false);
            }}
          >
            {unread ? 'New output ↓' : 'Latest ↓'}
          </button>
          <button ref={expand} type="button" className={ui.button} onClick={toggle}>
            {wide ? 'Collapse' : 'Expand ↗'}
          </button>
        </div>
      </TitleBar>

      <p className={css.notice} role="status">
        {failed &&
          (history
            ? 'History unavailable. Showing the last loaded messages.'
            : 'History unavailable. ' + t.event)}
      </p>

      <div
        ref={log}
        className={css.transcript}
        onScroll={(e) => {
          if (!atBottom(e.currentTarget)) onInspect?.();
          else if (unread) setUnread(false);
        }}
        tabIndex={0}
        role="region"
        aria-label="Recent messages"
      >
        {!history && !failed && <p>Loading recent messages…</p>}
        {history?.earlier && <p>Showing the most recent conversation only.</p>}
        {history && !history.entries.length && <p>{t.event}</p>}
        {history?.entries.map((entry, i) => (
          <Entry key={i} entry={entry} provider={t.provider} />
        ))}
      </div>
      {(t.state === 'failed' ||
        (t.state === 'decide' && t.event && !t.event.endsWith('?'))) && (
        <div className={css.signal} data-state={t.state}>
          {t.event || t.reason}
        </div>
      )}
      {working(t) && (
        <div className={css.activity}>
          {connected ? (
            <>
              <i className={ui.spinner} aria-hidden="true" />
              {activityLabel(t)}
              <span>{t.background?.[0]?.tool ?? t.reason}</span>
            </>
          ) : (
            'Disconnected · showing last activity'
          )}
        </div>
      )}
    </div>
  );
}

function Entry({ entry: e, provider }: { entry: HistoryEntry; provider: Provider }) {
  const who =
    e.role === 'tool'
      ? plural(e.count, 'tool call') + ' · ' + e.names.join(', ')
      : e.role === 'user'
        ? 'You'
        : provider;
  return (
    <div className={css[e.role]}>
      <div className={css.byline}>
        {who} · {shortTime(e.at)}
      </div>
      {e.role !== 'tool' && <Markdown html={e.html} />}
    </div>
  );
}

// The only raw HTML in the client. The service renders it from Markdown with embedded
// HTML, images and non-http links disabled. Memoised by string because React replaces
// the nodes on every render otherwise, which would drop a text selection.
const Markdown = memo(({ html }: { html: string }) => (
  <div dangerouslySetInnerHTML={{ __html: html }} />
));

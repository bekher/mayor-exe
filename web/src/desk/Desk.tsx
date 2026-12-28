import { APPS, HOME, appAt } from '../desktop/routes.ts';
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import type { Snapshot } from '../../../shared/contracts.ts';
import {
  found,
  matches,
  needsYou,
  type Filter,
  type SessionView,
} from '../../../shared/sessions.ts';
import { Briefing } from '../briefing/Briefing.tsx';
import { useWindow } from '../desktop/window.ts';
import { Inspector } from '../inspector/Inspector.tsx';
import { GetLink } from '../launch/GetLink.tsx';
import { useCity } from '../live/useCity.ts';
import { TitleBar } from '../ui/TitleBar.tsx';
import { typing } from '../ui/typing.ts';
import ui from '../ui/ui.module.css';
import { useWindowEvent } from '../ui/useWindowEvent.ts';
import { readAddress, writeAddress } from './address.ts';
import css from './Desk.module.css';
import { Filters } from './Filters.tsx';
import { LiveOutput, type Choices } from './LiveOutput.tsx';
import { Queue } from './Queue.tsx';
import { StatusBar } from './StatusBar.tsx';
import { Toolbar, type View } from './Toolbar.tsx';

/** A linked session that is still to be found. */
interface Request {
  id: string;
  /** Too old to rule the session out, because it is from before the window was minimized. */
  stale?: Snapshot | null;
}

/** `#queue` asks for the list, whatever the window showed before. No session has this ID. */
const QUEUE = 'queue';

/** On narrow screens CSS shows one pane at a time. */
const shown = (el: Element | null) => !!el && getComputedStyle(el).display !== 'none';

/** The row an arrow key leads to, or null for any other key. */
function rowAfter(key: string, at: number, last: number) {
  switch (key) {
    case 'ArrowDown':
      return Math.min(last, at + 1);
    case 'ArrowUp':
      return Math.max(0, at - 1);
    case 'Home':
      return 0;
    case 'End':
      return last;
    default:
      return null;
  }
}

/** Session queue and reply inspector. */
export function Desk() {
  const { active: visible, minimize, close } = useWindow();
  const city = useCity({ pulls: true, active: visible });
  const { snapshot } = city;

  const [asked] = useState(readAddress);
  const [view, setView] = useState<View>(asked.view);
  const [choices, setChoices] = useState<Choices>({});
  const [filter, setFilter] = useState<Filter>('All sessions');
  const [query, setQuery] = useState('');
  const [chosen, setProject] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [pane, setPane] = useState<'queue' | 'detail'>('queue');
  const [request, setRequest] = useState<Request | null>(
    asked.session && asked.session !== QUEUE ? { id: asked.session } : null,
  );
  const [missing, setMissing] = useState(false);
  const [wasVisible, setWasVisible] = useState(visible);

  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLElement>(null);
  const detail = useRef<HTMLElement>(null);
  const focusNext = useRef<'row' | 'detail' | null>(null);

  const projects = (snapshot?.districts ?? []).flatMap((d, i) =>
    d.monitored ? [{ name: d.name, value: String(i) }] : [],
  );
  const project = projects.some((p) => p.value === chosen) ? chosen : '';
  const pool = city.sessions.filter(
    (t) => (!project || t.i === Number(project)) && found(t, query),
  );
  // Put decisions ahead of running jobs without changing the map or district order.
  const rows = pool.filter((t) => matches(t, filter));
  if (filter === 'All sessions')
    rows.sort((a, b) => Number(needsYou(b)) - Number(needsYou(a)));
  const active = rows.find((t) => t.id === selected) ?? rows[0];
  const activeId = active?.id;

  const target = request && city.sessions.find((t) => t.id === request.id);
  if (snapshot && request && (target || snapshot !== request.stale)) {
    setRequest(null);
    setView('queue');
    setMissing(!target);
    if (target) {
      // Drop only what would keep the linked session out of the queue.
      if (!matches(target, filter)) setFilter(target.hidden ? 'Hidden' : 'All sessions');
      if (!found(target, query)) setQuery('');
      if (project && target.i !== Number(project)) setProject('');
      setSelected(target.id);
    }
    setPane(target ? 'detail' : 'queue');
  } else if (snapshot && selected !== (activeId ?? null)) {
    // The selection left the queue. Do not swap the text under a narrow reader.
    setSelected(activeId ?? null);
    if (selected) setPane('queue');
  }

  // Before the effect below, which would replace a new address with the old state.
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) follow(snapshot);
  }

  /** Shows what the address names, unless it is there already or names nothing. */
  function follow(stale?: Snapshot | null) {
    const { view: next, session } = readAddress();
    const there = view === 'queue' && session === activeId && !missing;
    if (next !== 'queue') choose(next);
    else if (session === QUEUE) {
      choose('queue');
      setPane('queue');
    } else if (session && !there) setRequest({ id: session, stale });
  }
  useWindowEvent('hashchange', () => follow(), { enabled: visible });

  useEffect(() => {
    // The desktop changes the path before React deactivates this window.
    if (!visible || appAt(location.pathname) !== 'desk') return;
    // A dead link stays in the address until something else is chosen.
    if (view === 'queue' && (!snapshot || request || missing)) return;
    writeAddress(view, activeId);
  }, [visible, view, pane, activeId, missing, request, !snapshot]);

  const currentRow = () => list.current?.querySelector<HTMLElement>('[aria-current]');
  const previous = useRef(activeId);
  useEffect(() => {
    if (previous.current !== activeId) {
      currentRow()?.scrollIntoView?.({ block: 'nearest' });
      // Dismissing removes the focused button. Keep the keyboard in the queue.
      if (previous.current && document.activeElement === document.body)
        focusNext.current ??= 'row';
    }
    previous.current = activeId;

    if (focusNext.current && !shown(list.current)) detail.current?.focus();
    else if (focusNext.current === 'row') currentRow()?.focus();
    focusNext.current = null;
  });

  function choose(next: View) {
    setRequest(null);
    setView(next);
  }
  function select(t: SessionView) {
    setRequest(null);
    setMissing(false);
    setSelected(t.id);
  }
  function open(t: SessionView) {
    select(t);
    setPane('detail');
    focusNext.current = 'detail';
  }
  function openSession(id: string) {
    setRequest({ id });
    focusNext.current = 'row';
  }
  function back() {
    setPane('queue');
    focusNext.current = 'row';
  }
  /** Every change to the queue starts again at its first row. */
  function narrow(change: () => void) {
    change();
    setRequest(null);
    setMissing(false);
    setSelected(null);
    setPane('queue');
    if (list.current) list.current.scrollTop = 0;
  }
  function reset() {
    setFilter('All sessions');
    setQuery('');
    setProject('');
  }

  function move(e: ReactKeyboardEvent) {
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || !active) return;
    const next = rowAfter(e.key, rows.indexOf(active), rows.length - 1);
    if (next === null) return;
    e.preventDefault();
    select(rows[next]);
    focusNext.current = 'row';
  }
  useWindowEvent(
    'keydown',
    (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      if (e.key === '/' && !typing(e.target) && search.current) {
        e.preventDefault();
        if (!shown(list.current)) setPane('queue');
        // The search box is hidden with the queue until the next frame on narrow screens.
        requestAnimationFrame(() => search.current?.focus());
      }
      if (e.key === 'Escape' && view === 'queue' && !shown(list.current)) back();
    },
    { enabled: visible },
  );

  return (
    <div
      className={ui.window + ' ' + css.desk}
      data-pane={view === 'queue' ? pane : view}
    >
      <TitleBar
        title="Work desk"
        heading="h1"
        demo={snapshot?.demo}
        onMinimize={minimize}
        onClose={close}
      >
        <nav aria-label="Pages">
          <a href={HOME}>City map</a>
          <a href={APPS.desk.path + '#briefing'}>Briefing</a>
        </nav>
        <GetLink />
      </TitleBar>
      <Toolbar
        view={view}
        onView={choose}
        projects={projects}
        project={project}
        onProject={(value) => narrow(() => setProject(value))}
        search={search}
        query={query}
        onQuery={(text) => narrow(() => setQuery(text))}
        onEnterQueue={() => currentRow()?.focus()}
      />

      {view === 'live' ? (
        <LiveOutput
          city={city}
          onOpen={openSession}
          choices={choices}
          onChoose={(provider, id) => setChoices((old) => ({ ...old, [provider]: id }))}
        />
      ) : view === 'briefing' ? (
        <div className={ui.sunken + ' ' + css.briefing}>
          <Briefing city={city} onOpen={openSession} />
        </div>
      ) : (
        <>
          <Filters
            pool={pool}
            filter={filter}
            status={snapshot?.pullStatus}
            onPick={(next) => narrow(() => setFilter(next))}
          />
          <p role="status" className={css.missing}>
            {missing &&
              'The linked session is no longer available. The Desk lists the last 24 hours plus open Claude sessions.'}
          </p>

          <main className={css.layout}>
            <Queue
              ref={list}
              rows={rows}
              active={active}
              filter={filter}
              city={city}
              searching={!!(query || project)}
              onOpen={open}
              onKeyDown={move}
              onReset={() => narrow(reset)}
            />
            {active && (
              <article
                key={active.id}
                ref={detail}
                tabIndex={-1}
                aria-label="Selected work"
                className={ui.sunken + ' ' + css.detail}
              >
                <div className={css.measure}>
                  <button
                    type="button"
                    className={ui.button + ' ' + css.back}
                    onClick={back}
                  >
                    ‹ Back to queue
                  </button>
                  <Inspector
                    fill
                    replies={!city.snapshot?.demo}
                    session={active}
                    now={city.now}
                    city={city}
                  />
                </div>
              </article>
            )}
          </main>
        </>
      )}

      <StatusBar city={city} />
    </div>
  );
}

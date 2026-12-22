import { APPS, HOME } from '../desktop/routes.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Snapshot } from '../../../shared/contracts.ts';
import { needsYou, plural, type SessionView } from '../../../shared/sessions.ts';
import { useWindow } from '../desktop/window.ts';
import { Inspector } from '../inspector/Inspector.tsx';
import { GetLink } from '../launch/GetLink.tsx';
import { useCity } from '../live/useCity.ts';
import { TitleBar } from '../ui/TitleBar.tsx';
import { typing } from '../ui/typing.ts';
import ui from '../ui/ui.module.css';
import { useWindowEvent } from '../ui/useWindowEvent.ts';
import { readAddress, writeAddress } from './address.ts';
import css from './District.module.css';
import { Roster } from './Roster.tsx';
import { hasBuilding, surveyor } from './scene/scene.ts';
import { COMPASS } from './scene/view.ts';
import { StatsPanel } from './StatsPanel.tsx';
import { Toolbar, VIEWS } from './Toolbar.tsx';
import { useRenderer } from './useRenderer.ts';

const STEP = 70;
const PANS: Record<string, [number, number]> = {
  ArrowLeft: [STEP, 0],
  ArrowRight: [-STEP, 0],
  ArrowUp: [0, STEP],
  ArrowDown: [0, -STEP],
};

/** The monitored district with the most open sessions. */
function busiest(sessions: SessionView[], monitored: number[]) {
  const open = (i: number) => sessions.filter((t) => t.i === i && hasBuilding(t)).length;
  return monitored.reduce((a, b) => (open(b) > open(a) ? b : a), monitored[0] ?? 0);
}

/** A linked session that is still to be found. */
interface Request {
  id: string;
  /** Too old to rule the session out, because it is from before the window was minimized. */
  stale?: Snapshot | null;
}

export function District() {
  const { active: visible, minimize, close } = useWindow();
  const city = useCity({ active: visible });
  const { snapshot, sessions, now } = city;

  const [asked] = useState(readAddress);
  const [stats, setStats] = useState(asked.stats);
  const [selectedId, setSelectedId] = useState(asked.session);
  const [chosen, setChosen] = useState<number | null>(null);
  const [request, setRequest] = useState<Request | null>(null);
  const [missing, setMissing] = useState(false);
  const [wasVisible, setWasVisible] = useState(visible);
  const [survey] = useState(surveyor);
  const roster = useRef<HTMLElement>(null);

  const districts = snapshot?.districts ?? [];
  const monitored = districts.flatMap((d, i) => (d.monitored ? [i] : []));
  const named = (name: string | null) =>
    monitored.find((i) => districts[i].name === name);
  const selected = sessions.find((t) => t.id === selectedId && !t.hidden);
  const queue = sessions.filter(needsYou);

  if (snapshot && chosen === null) {
    setChosen(selected?.i ?? named(asked.district) ?? busiest(sessions, monitored));
    setMissing(!!selectedId && !selected);
  }
  // It left the roster or was dismissed. The camera stays where it is.
  if (snapshot && selectedId && !selected) setSelectedId(null);

  const target = request && sessions.find((t) => t.id === request.id && !t.hidden);
  if (snapshot && request && (target || snapshot !== request.stale)) {
    if (target) show(target);
    else {
      setRequest(null);
      setMissing(true);
    }
  }

  // Before the effect below, which would replace a new address with the old state.
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) follow(snapshot);
  }

  const scene = useMemo(
    () => (chosen === null ? null : survey(chosen, sessions)),
    [survey, chosen, sessions],
  );
  const project = chosen === null ? '' : (districts[chosen]?.name ?? '');
  const { canvas, labels, renderer, failure, view } = useRenderer({
    scene,
    selected: selected?.id ?? null,
    active: visible,
    onSelect(id) {
      const picked = sessions.find((t) => t.id === id);
      if (picked) open(picked);
      else back();
    },
  });

  function show(t: SessionView) {
    setRequest(null);
    setMissing(false);
    setChosen(t.i);
    setSelectedId(t.id);
  }
  function open(t: SessionView) {
    show(t);
    if (t.id === selectedId) renderer?.focus();
  }
  function clear() {
    setRequest(null);
    setMissing(false);
    setSelectedId(null);
  }
  function back() {
    // The inspector takes its focused control with it.
    const row = roster.current?.querySelector<HTMLElement>('[aria-current]');
    if (document.activeElement?.closest('#inspector')) row?.focus();
    clear();
  }
  function next() {
    const t = queue[(queue.findIndex((t) => t.id === selectedId) + 1) % queue.length];
    if (t) open(t);
  }

  /** Shows what the address names, unless it is there already or names nothing. */
  function follow(stale?: Snapshot | null) {
    const address = readAddress();
    if (address.stats) setStats(true);

    const district = named(address.district);
    if (address.session) {
      if (address.session !== selectedId || missing)
        setRequest({ id: address.session, stale });
    } else if (district !== undefined && district !== chosen) {
      clear();
      setChosen(district);
    }
  }
  useWindowEvent('hashchange', () => follow(), { enabled: visible });

  useEffect(() => {
    if (visible && snapshot && chosen !== null && !request)
      writeAddress({ district: project, session: selectedId, stats });
  }, [visible, !snapshot, project, selectedId, request, stats]);

  useWindowEvent(
    'keydown',
    (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || typing(e.target))
        return;

      const pan = PANS[e.key];
      if (pan) {
        // Lists and the conversation keep their own arrow scrolling.
        const here = e.target === canvas.current;
        if (here) e.preventDefault();
        if (here || e.target === document.body) renderer?.pan(...pan);
        return;
      }

      switch (e.key.toLowerCase()) {
        case 'q':
        case '[':
          return renderer?.rotate(-1);
        case 'e':
        case ']':
          return renderer?.rotate(1);
        case '+':
        case '=':
          return renderer?.zoom(1.3);
        case '-':
          return renderer?.zoom(1 / 1.3);
        case '0':
          return renderer?.reset();
        case 'n':
          return next();
        case 'escape':
          return selectedId ? back() : renderer?.reset();
      }
    },
    { enabled: visible },
  );

  const facing = COMPASS[view.stop];

  return (
    <div className={ui.window + ' ' + css.page}>
      <TitleBar
        title="3D district"
        heading="h1"
        demo={snapshot?.demo}
        onMinimize={minimize}
        onClose={close}
      >
        <nav aria-label="Pages">
          <a href={HOME}>City map</a>
          <a href={APPS.desk.path}>Work desk</a>
        </nav>
        <GetLink />
      </TitleBar>
      <Toolbar
        choices={monitored.map((i) => ({
          i,
          name: districts[i].name,
          buildings: sessions.filter((t) => t.i === i && hasBuilding(t)).length,
        }))}
        chosen={chosen}
        placeholder={snapshot ? 'No monitored districts' : 'Connecting…'}
        onChoose={(i) => {
          back();
          setChosen(i);
        }}
        renderer={renderer}
        stop={view.stop}
        next={
          queue.length
            ? 'Next · ' + plural(queue.length, 'needs', 'need') + ' you'
            : city.connected && !snapshot?.warnings.length
              ? 'All clear'
              : 'Next · unknown'
        }
        hasNext={!!queue.length}
        onNext={next}
      />

      <main className={css.layout}>
        <div className={ui.sunken + ' ' + css.view}>
          {failure ? (
            <div className={css.failure} role="alert">
              <h2>3D view unavailable</h2>
              <p>{failure} The session list and conversations still work.</p>
              <p>
                <a href={HOME}>Open the City map</a> ·{' '}
                <a href={APPS.desk.path}>Open the work desk</a>
              </p>
            </div>
          ) : (
            <>
              <canvas
                ref={canvas}
                tabIndex={0}
                role="application"
                aria-describedby="district-help"
                aria-label={
                  '3D view of ' +
                  (project || 'the district') +
                  ', ' +
                  plural(scene?.buildings.length ?? 0, 'building')
                }
              />
              <div ref={labels} className={css.labels} aria-hidden="true" />
              <span className={css.compass} aria-hidden="true">
                {facing[0]}
                <i>▲</i>
              </span>
              <p id="district-help" className={ui.spoken}>
                Every session is also in the session list after this view. Use Q and E to
                turn, arrows to pan, plus and minus to zoom, 0 for the overview, N for the
                next session that needs you.
              </p>
              {!renderer && <p className={css.loading}>Loading the 3D view…</p>}
              {renderer && stats && <StatsPanel renderer={renderer} />}
            </>
          )}
        </div>
        <p className={ui.spoken} role="status">
          {view.announce &&
            facing + ' at the top, view ' + (VIEWS.indexOf(view.stop) + 1) + ' of 4'}
        </p>

        <div className={css.panel}>
          {selected && (
            <article
              id="inspector"
              key={selected.id}
              aria-label="Selected session"
              className={css.inspector}
            >
              <TitleBar
                title="Session inspector"
                name="session inspector"
                onClose={back}
              />
              <div className={css.details}>
                <Inspector
                  session={selected}
                  now={now}
                  city={city}
                  replies
                  onProject={back}
                />
              </div>
            </article>
          )}
          <Roster
            ref={roster}
            project={project || 'this district'}
            sessions={sessions.filter((t) => t.i === chosen)}
            selected={selectedId}
            now={now}
            onOpen={open}
          />
        </div>
      </main>

      <footer className={ui.statusBar}>
        <span>
          <span role="status">
            {missing && 'The linked session is no longer available. '}
          </span>
          {city.status}
        </span>
        <span>
          <b className={css.codex}>■</b> Codex　<b className={css.claude}>■</b> Claude
        </span>
        <span>! Error　? Possible input　… Check progress　▶ Working　Ⅱ Idle</span>
      </footer>
    </div>
  );
}

import {
  lazy,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type LazyExoticComponent,
} from 'react';
import { CityMap } from '../city/CityMap.tsx';
import type { CityCounts } from '../city/engine.ts';
import { Launch, type Stage } from '../launch/Launch.tsx';
import { canReplay, shouldGreet } from '../launch/mode.ts';
import { PUBLIC_DEMO } from '../live/edition.ts';
import { APPS, appAt, HOME, type AppId } from './routes.ts';
import { Window } from './Window.tsx';
import css from './Desktop.module.css';

/** Loaded when first opened. The Desk and three.js are not needed for the map. */
const VIEWS: Record<AppId, LazyExoticComponent<ComponentType>> = {
  desk: lazy(async () => ({ default: (await import('../desk/Desk.tsx')).Desk })),
  district: lazy(async () => ({
    default: (await import('../district/District.tsx')).District,
  })),
};

interface Shell {
  /** The window in front, or null for the City Map. */
  front: AppId | null;
  /** Every open window in the order of the taskbar. All but the front one are minimized. */
  open: AppId[];
  /** The map starts when it is first seen and then stays. */
  mapped: boolean;
}

function show(shell: Shell, front: AppId | null): Shell {
  const known = !front || shell.open.includes(front);
  return {
    front,
    open: known ? shell.open : [...shell.open, front],
    mapped: shell.mapped || !front,
  };
}

/** Where the keyboard goes when a window leaves the screen. */
type Landing = { on: 'taskbar' | 'launcher'; app: AppId } | null;

/**
 * The City Map with windows on top. The path decides what is in front, so direct links, Back
 * and Forward work. The rest of the address belongs to the view in front. Window state lives
 * only in the mounted views, never in the address or in browser storage.
 *
 * The boot screen, the welcome of the public demo and the tour lie on top as a layer of their
 * own. Under the boot screen everything else loads, but is inert.
 */
export function Desktop() {
  const [stage, setStage] = useState<Stage | null>(() => (shouldGreet() ? 'boot' : null));
  const booting = stage === 'boot';
  /** From the map, for the welcome. Undefined while the map waits for its first answer. */
  const [counts, setCounts] = useState<CityCounts | null>();
  const [shell, setShell] = useState<Shell>(() =>
    show({ front: null, open: [], mapped: false }, appAt(location.pathname) ?? null),
  );
  const { front, open, mapped } = shell;
  const home = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const windows = useRef(new Map<AppId, HTMLElement>());
  /** The last focused element of each window, for when it is restored. */
  const focused = useRef(new Map<AppId, HTMLElement>());
  const landing = useRef<Landing>(null);

  /** The address changes first. A view reads it when it becomes active. */
  const go = useCallback((app: AppId | null, address: string) => {
    history.pushState(null, '', address);
    setShell((old) => show(old, app));
  }, []);

  const minimize = useCallback(
    (app: AppId) => {
      landing.current = { on: 'taskbar', app };
      go(null, HOME);
    },
    [go],
  );

  const close = useCallback((app: AppId) => {
    landing.current = { on: 'launcher', app };
    focused.current.delete(app);
    history.pushState(null, '', HOME);
    setShell((old) => ({
      ...show(old, null),
      open: old.open.filter((other) => other !== app),
    }));
  }, []);

  const remember = useCallback((app: AppId, element: HTMLElement) => {
    focused.current.set(app, element);
  }, []);

  useEffect(() => {
    function travel() {
      const app = appAt(location.pathname);
      if (app === undefined) return;
      landing.current = !app && front ? { on: 'taskbar', app: front } : null;
      setShell((old) => show(old, app));
    }

    window.addEventListener('popstate', travel);
    return () => window.removeEventListener('popstate', travel);
  }, [front]);

  useEffect(() => {
    /** Links between the views switch windows instead of loading another page. */
    function follow(e: MouseEvent) {
      if (e.defaultPrevented || e.button) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target instanceof Element && e.target.closest('a');
      if (!link || !link.href || link.target || link.hasAttribute('download')) return;

      const url = new URL(link.href);
      const app = url.origin === location.origin ? appAt(url.pathname) : undefined;
      if (app === undefined) return;
      // The browser handles a new fragment on the same page, which the view then follows.
      if (app === front && url.pathname === location.pathname && url.hash) return;

      e.preventDefault();
      landing.current = null;
      go(app, url.pathname + url.search + url.hash);
    }

    document.addEventListener('click', follow);
    return () => document.removeEventListener('click', follow);
  }, [front, go]);

  useEffect(() => {
    document.title = (front ? APPS[front].title : 'City map') + ' · mayor.exe';
  }, [front]);

  const shown = useRef(front);
  useEffect(() => {
    if (shown.current === front) return;
    shown.current = front;

    // The tour changes views from its card, whose buttons are needed again right away.
    if (layer.current?.contains(document.activeElement)) {
      landing.current = null;
      return;
    }
    if (front) {
      focus(focused.current.get(front)) || focus(windows.current.get(front));
      return;
    }
    const target = landing.current;
    const selector =
      target?.on === 'taskbar'
        ? `[data-restore="${target.app}"]`
        : target && `a[href="${APPS[target.app].path}"]`;
    landing.current = null;
    focus(selector ? home.current?.querySelector<HTMLElement>(selector) : null) ||
      focus(home.current);
  }, [front]);

  const layered = useRef(stage);
  useEffect(() => {
    const ended = layered.current && !stage;
    layered.current = stage;
    // The card took the focus with it, unless the keyboard was elsewhere.
    if (ended && document.activeElement === document.body)
      focus(front ? windows.current.get(front) : home.current);
  }, [stage, front]);

  const taskbar = open.length > 0 && (
    <div role="group" aria-label="Open windows" className={css.entries}>
      {open.map((app) => (
        <button
          key={app}
          type="button"
          data-restore={app}
          title={'Restore ' + APPS[app].title}
          onClick={() => go(app, APPS[app].path)}
        >
          {APPS[app].title}
        </button>
      ))}
    </div>
  );

  return (
    <>
      {mapped && (
        <div
          ref={home}
          className={css.home}
          tabIndex={-1}
          inert={front !== null || booting}
        >
          <CityMap
            active={front === null}
            taskbar={taskbar}
            onTour={() => setStage('tour')}
            onReplay={canReplay() ? () => setStage('boot') : undefined}
            onCounts={PUBLIC_DEMO ? setCounts : undefined}
          />
        </div>
      )}
      {open.map((app) => (
        <Window
          key={app}
          ref={(element) => {
            if (element) windows.current.set(app, element);
            else windows.current.delete(app);
          }}
          app={app}
          view={VIEWS[app]}
          active={app === front}
          covered={booting}
          onMinimize={minimize}
          onClose={close}
          onFocus={remember}
        />
      ))}
      {stage && (
        <div ref={layer}>
          <Launch
            stage={stage}
            onStage={setStage}
            counts={counts}
            front={front}
            go={go}
          />
        </div>
      )}
    </>
  );
}

/** False when the element is gone or cannot take the focus now. */
function focus(element?: HTMLElement | null) {
  element?.focus({ preventScroll: true });
  return !!element && document.activeElement === element;
}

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
 */
export function Desktop() {
  const [shell, setShell] = useState<Shell>(() =>
    show({ front: null, open: [], mapped: false }, appAt(location.pathname) ?? null),
  );
  const { front, open, mapped } = shell;
  const home = useRef<HTMLDivElement>(null);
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
        <div ref={home} className={css.home} tabIndex={-1} inert={front !== null}>
          <CityMap active={front === null} taskbar={taskbar} />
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
          onMinimize={minimize}
          onClose={close}
          onFocus={remember}
        />
      ))}
    </>
  );
}

/** False when the element is gone or cannot take the focus now. */
function focus(element?: HTMLElement | null) {
  element?.focus({ preventScroll: true });
  return !!element && document.activeElement === element;
}

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Snapshot } from '../../../shared/contracts.ts';
import {
  setHidden,
  toViews,
  type Preferences,
  type SessionView,
} from '../../../shared/sessions.ts';
import { fetchSnapshot } from './api.ts';
import { PREFERENCES_KEY, PUBLIC_DEMO } from './edition.ts';

export function readPreferences(): Preferences {
  try {
    return JSON.parse(localStorage.getItem(PREFERENCES_KEY)!) || {};
  } catch {
    return {};
  }
}

export interface City {
  snapshot: Snapshot | null;
  sessions: SessionView[];
  /** Time of the last poll, for ages and expiring snoozes. */
  now: number;
  /** False while the last poll failed. The previous snapshot stays on screen. */
  connected: boolean;
  status: string;
  /** Hide until a time, or until the next event. Returns false when storage is blocked. */
  hide(t: SessionView, until: number): boolean;
  restore(t: SessionView): boolean;
  pin(t: SessionView, pinned: boolean): boolean;
}

interface Options {
  /** Also read pull requests. This is what lets the service ask GitHub. */
  pulls?: boolean;
  /** False while the window is minimized. Nothing is requested then. */
  active?: boolean;
}

/** Poll the local service every three seconds while the page and the window are visible. */
export function useCity({ pulls = false, active = true }: Options = {}): City {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [prefs, setPrefs] = useState(readPreferences);
  const [connected, setConnected] = useState(false);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    if (!active) return;
    let stopped = false,
      busy = false,
      timer: ReturnType<typeof setTimeout>;
    async function poll() {
      clearTimeout(timer);
      if (stopped || busy || document.hidden) return;
      busy = true;
      try {
        const next = await fetchSnapshot(pulls);
        if (stopped) return;
        setSnapshot(next);
        setConnected(true);
      } catch {
        if (stopped) return;
        setConnected(false);
        setFailed(true);
      } finally {
        busy = false;
      }
      setNow(Date.now());
      timer = setTimeout(poll, 3000);
    }
    const reload = () => setPrefs(readPreferences());
    // Changes made in another window of this page send no storage event.
    reload();
    poll();
    document.addEventListener('visibilitychange', poll);
    window.addEventListener('storage', reload);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', poll);
      window.removeEventListener('storage', reload);
    };
  }, [pulls, active]);

  const save = useCallback((change: (prefs: Preferences) => void) => {
    // Read again so another open tab's changes are kept.
    const next = readPreferences();
    change(next);
    try {
      localStorage.setItem(PREFERENCES_KEY, JSON.stringify(next));
    } catch {
      return false;
    }
    setPrefs(next);
    return true;
  }, []);
  const hide = useCallback(
    (t: SessionView, until: number) =>
      save((p) => {
        setHidden(p, t, until);
      }),
    [save],
  );
  const restore = useCallback(
    (t: SessionView) =>
      save((p) => {
        setHidden(p, t, null);
      }),
    [save],
  );

  const pin = useCallback(
    (t: SessionView, pinned: boolean) =>
      save((prefs) => {
        const old = prefs[t.id];
        if (pinned) prefs[t.id] = { ...(old ?? { at: 0, until: 0 }), pinned: true };
        else if (old?.until) prefs[t.id] = { at: old.at, until: old.until };
        else delete prefs[t.id];
      }),
    [save],
  );

  const sessions = useMemo(
    () => (snapshot ? toViews(snapshot, prefs, now) : []),
    [snapshot, prefs, now],
  );
  const seen = snapshot && new Date(snapshot.scannedAt).toLocaleTimeString();
  const status = !snapshot
    ? failed
      ? PUBLIC_DEMO
        ? 'Not running · reload the page'
        : 'Offline · run npm start'
      : 'Connecting…'
    : !connected
      ? 'Disconnected · last seen ' + seen
      : snapshot.warnings.length
        ? 'Partial · ' + snapshot.warnings.join(' · ')
        : (snapshot.demo ? 'Demo · ' : 'Live · ') + seen;
  return { snapshot, sessions, now, connected, status, hide, restore, pin };
}

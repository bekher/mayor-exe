import type { District, Snapshot } from '../../../shared/contracts.ts';
import {
  ago,
  toViews,
  type Preferences,
  type SessionView,
} from '../../../shared/sessions.ts';
import { fetchSnapshot } from '../live/api.ts';
import { PREFERENCES_KEY, PUBLIC_DEMO } from '../live/edition.ts';
import { readPreferences } from '../live/useCity.ts';

export interface CityData {
  /** False until the first answer. */
  ready: boolean;
  demo: boolean;
  sessions: SessionView[];
  districts: District[];
}

/** `problem` marks a status that should not be missed. */
export interface FeedStatus {
  text: string;
  title: string;
  problem: boolean;
}

interface FeedEvents {
  /** Something visible has changed, including the age of a session. */
  onData(data: CityData): void;
  onStatus(status: FeedStatus): void;
}

const INTERVAL = 3000;
const SOURCE = PUBLIC_DEMO
  ? 'Fictional sessions'
  : 'Local logs · last 24h and open Claude sessions';
const OFFLINE = PUBLIC_DEMO ? 'Not running · reload the page' : 'Offline · run npm start';

export const NO_DATA: CityData = {
  ready: false,
  demo: false,
  sessions: [],
  districts: Array.from({ length: 8 }, (_, i) => ({
    name: 'District ' + (i + 1),
    monitored: false,
  })),
};

/** Polls the local service, but only while active. */
export function watchSessions({ onData, onStatus }: FeedEvents) {
  let snapshot: Snapshot | null = null;
  let previous = '';
  let seen = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Changes whenever polling starts or stops, so an answer to an earlier run is dropped. */
  let run = 0;
  let active = false;

  function publish() {
    if (!snapshot) return;
    const now = Date.now();
    const { demo, districts } = snapshot;
    const sessions = toViews(snapshot, readPreferences(), now);
    const ages = sessions.map((t) => ago(t.at, now));
    const current = JSON.stringify([demo, districts, sessions, ages]);
    if (current === previous) return;
    previous = current;
    onData({ ready: true, demo, districts, sessions });
  }

  async function poll() {
    const id = run;
    try {
      const next = await fetchSnapshot(false);
      if (id !== run) return;
      snapshot = next;
      publish();
      seen = new Date().toLocaleTimeString();
      const { demo, warnings } = next;
      onStatus({
        text: warnings.length
          ? 'Partial · ' + warnings.join(' · ')
          : (demo ? 'Demo · ' : 'Live · ') + seen,
        title: demo ? 'Fictional sessions' : SOURCE,
        problem: warnings.length > 0,
      });
    } catch (error) {
      if (id !== run) return;
      console.warn(error);
      onStatus({
        text: seen ? 'Disconnected · last seen ' + seen : OFFLINE,
        title: '',
        problem: true,
      });
    }
    timer = setTimeout(poll, INTERVAL);
  }

  /** Another page, or a window on this one, has hidden or restored a session. */
  function onStorage() {
    if (active) publish();
  }
  window.addEventListener('storage', onStorage);

  function setActive(next: boolean) {
    if (next === active) return;
    active = next;
    run++;
    clearTimeout(timer);
    if (!active) return;
    publish();
    void poll();
  }

  return {
    setActive,

    /** Hides a session until a time, or restores it. Returns false when storage is blocked. */
    hide(t: SessionView, until: number | null) {
      const prefs: Preferences = readPreferences();
      if (until === null) delete prefs[t.id];
      else prefs[t.id] = { at: t.at, until };
      try {
        localStorage.setItem(PREFERENCES_KEY, JSON.stringify(prefs));
      } catch {
        return false;
      }
      // The browser only tells other pages. A minimized window needs to know as well.
      window.dispatchEvent(new StorageEvent('storage', { key: PREFERENCES_KEY }));
      return true;
    },

    dispose() {
      setActive(false);
      window.removeEventListener('storage', onStorage);
    },
  };
}

import { appAt, LEGACY_DISTRICT } from '../desktop/routes.ts';
import { PUBLIC_DEMO } from '../live/edition.ts';

/** Holds the launch that this tab has already dealt with. */
export const GREETED_KEY = PUBLIC_DEMO
  ? 'mayor-exe-public-demo-greeted-v1'
  : 'mayor-exe-greeted-v1';

/** Names what there is to greet. Null after a plain `npm start` or `npm run demo`. */
const occasion = () =>
  PUBLIC_DEMO ? 'public' : document.documentElement.dataset.launch || null;

/** Whether Help offers the boot screen again. */
export const canReplay = () => occasion() !== null;

/**
 * Asked once per page load. Only a page opened at the map itself greets. A direct link uses
 * the occasion up as well, so a later reload of the map does not interrupt with a boot screen.
 */
export function shouldGreet(): boolean {
  const name = occasion();
  if (!name || lastGreeted() === name) return false;
  try {
    sessionStorage.setItem(GREETED_KEY, name);
  } catch {
    /* Without storage every page load at the map greets. */
  }
  const query = new URLSearchParams(location.search);
  return (
    appAt(location.pathname) === null &&
    location.pathname !== LEGACY_DISTRICT &&
    !location.hash &&
    !query.has('district') &&
    query.get('view') !== '3d'
  );
}

function lastGreeted() {
  try {
    return sessionStorage.getItem(GREETED_KEY);
  } catch {
    return null;
  }
}

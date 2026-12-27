import type { View } from './Toolbar.tsx';

/** What the address asks for: `#live`, `#briefing`, `#<session id>` or nothing. */
export function readAddress(): { view: View; session: string | null } {
  const hash = location.hash.slice(1);
  if (hash === 'briefing' || hash === 'live') return { view: hash, session: null };
  let session: string | null = hash || null;
  try {
    session = decodeURIComponent(hash) || null;
  } catch {
    /* Keep the raw text. It will not match. */
  }
  return { view: 'queue', session };
}

export function writeAddress(view: View, session?: string) {
  const hash =
    view !== 'queue' ? '#' + view : session ? '#' + encodeURIComponent(session) : '';
  if (location.hash !== hash)
    history.replaceState(null, '', location.pathname + location.search + hash);
}

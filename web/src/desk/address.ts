/** What the address asks for: `#briefing`, `#<session id>` or nothing. */
export function readAddress() {
  const hash = location.hash.slice(1);
  if (hash === 'briefing') return { briefing: true, session: null };
  let session: string | null = hash || null;
  try {
    session = decodeURIComponent(hash) || null;
  } catch {
    /* Keep the raw text. It will not match. */
  }
  return { briefing: false, session };
}

export function writeAddress(briefing: boolean, session?: string) {
  const hash = briefing ? '#briefing' : session ? '#' + encodeURIComponent(session) : '';
  if (location.hash !== hash)
    history.replaceState(null, '', location.pathname + location.search + hash);
}

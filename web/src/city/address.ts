/** The session named in the address, or null. */
export function readLink(): string | null {
  const hash = location.hash.slice(1);
  try {
    return decodeURIComponent(hash) || null;
  } catch {
    // Keep the raw text. It will not match.
    return hash;
  }
}

/** Nothing but the session ID ever goes into the address. */
export function writeLink(id: string | null) {
  const hash = id ? '#' + encodeURIComponent(id) : '';
  if (location.hash === hash) return;
  history.replaceState(history.state, '', location.pathname + location.search + hash);
}

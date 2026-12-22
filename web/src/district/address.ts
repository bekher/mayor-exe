/** What the address asks for: ?district=<name>&stats#<session id>. */
export function readAddress() {
  const query = new URLSearchParams(location.search);
  const hash = location.hash.slice(1);
  let session: string | null = hash || null;
  try {
    session = decodeURIComponent(hash) || null;
  } catch {
    /* Keep the raw text. It will not match. */
  }
  return { session, district: query.get('district'), stats: query.has('stats') };
}

interface Shown {
  district?: string;
  session: string | null;
  stats: boolean;
}

export function writeAddress({ district, session, stats }: Shown) {
  const query = new URLSearchParams(location.search);
  if (stats && !query.has('stats')) query.set('stats', '');
  if (district) query.set('district', district);

  const search = query.size ? '?' + query : '';
  const hash = session ? '#' + encodeURIComponent(session) : '';
  if (location.search !== search || location.hash !== hash)
    history.replaceState(null, '', location.pathname + search + hash);
}

import { HOME, LEGACY_DISTRICT } from '../desktop/routes.ts';

interface Link {
  id: string | null;
  district: string | null;
  depth: boolean;
  stats: boolean;
}

export function readLink(): Link {
  const query = new URLSearchParams(location.search);
  let id = location.hash.slice(1);
  try {
    id = decodeURIComponent(id);
  } catch {
    // Keep the raw text. It will not match.
  }
  return {
    id: id || null,
    district: query.get('district'),
    depth: location.pathname === LEGACY_DISTRICT || query.get('view') === '3d',
    stats: query.has('stats'),
  };
}

/** Retain normal session links and resolve old district bookmarks on the map. */
export function writeLink({ id, district, depth, stats }: Link) {
  const path = location.pathname === LEGACY_DISTRICT ? HOME : location.pathname;
  const query = new URLSearchParams(location.search);
  if (depth) query.set('view', '3d');
  else query.delete('view', '3d');
  if (district && (depth || !id)) query.set('district', district);
  else query.delete('district');
  if (stats && !query.has('stats')) query.set('stats', '');
  const search = query.size ? '?' + query : '';
  const hash = id ? '#' + encodeURIComponent(id) : '';
  if (location.pathname !== path || location.search !== search || location.hash !== hash)
    history.replaceState(history.state, '', path + search + hash);
}

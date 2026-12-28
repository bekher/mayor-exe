/** Views that open as a window over the City Map, which is the desktop itself. */
export type AppId = 'desk';

// The entry pages share a directory. Only the portable build runs below a subpath.
export const HOME =
  import.meta.env.BASE_URL === './'
    ? new URL('.', location.href).pathname.replace(/^\/+/, '/')
    : '/';
export const LEGACY_DISTRICT = HOME + 'district.html';
export const APPS: Record<AppId, { title: string; path: string }> = {
  desk: { title: 'Work desk', path: HOME + 'desk.html' },
};

/** The window at a path, null for the City Map, or undefined for anything else. */
export function appAt(path: string): AppId | null | undefined {
  if (path === HOME || path === HOME + 'index.html' || path === LEGACY_DISTRICT)
    return null;
  if (path === APPS.desk.path) return 'desk';
}

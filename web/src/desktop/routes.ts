/** Views that open as a window over the City Map, which is the desktop itself. */
export type AppId = 'desk' | 'district';

export const HOME = '/';
export const APPS: Record<AppId, { title: string; path: string }> = {
  desk: { title: 'Work desk', path: '/desk.html' },
  district: { title: '3D district', path: '/district.html' },
};
const IDS = Object.keys(APPS) as AppId[];

/** The window at a path, null for the City Map, or undefined for anything else. */
export function appAt(path: string): AppId | null | undefined {
  if (path === HOME || path === '/index.html') return null;
  return IDS.find((id) => APPS[id].path === path);
}

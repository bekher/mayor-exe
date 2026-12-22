// Finds things on the page for the tour. It only looks and never presses anything.
import { APPS, HOME, type AppId } from '../../desktop/routes.ts';
import { overlap, type Box } from './place.ts';

/** What can be in front. The briefing is a view of the Desk with an address of its own. */
export type View = 'map' | 'desk' | 'briefing' | 'district';

export const PLACES: Record<View, { app: AppId | null; address: string; name: string }> =
  {
    map: { app: null, address: HOME, name: 'on the City Map' },
    desk: { app: 'desk', address: APPS.desk.path + '#queue', name: 'at the Work desk' },
    briefing: {
      app: 'desk',
      address: APPS.desk.path + '#briefing',
      name: 'in the briefing',
    },
    district: {
      app: 'district',
      address: APPS.district.path,
      name: 'in the 3D district',
    },
  };

export const DESK = `section[aria-label="${APPS.desk.title}"]`;
export const DISTRICT = `section[aria-label="${APPS.district.title}"]`;

export function viewInFront(front: AppId | null): View {
  if (front !== 'desk') return front ?? 'map';
  // Until the Desk has loaded, its address says what it will show.
  const pane = document.querySelector<HTMLElement>(DESK + ' [data-pane]')?.dataset.pane;
  return (pane ?? location.hash.slice(1)) === 'briefing' ? 'briefing' : 'desk';
}

/** Narrow layouts and minimized panels hide elements without removing them. */
function isShown(element: Element) {
  if (getComputedStyle(element).visibility === 'hidden') return false;
  for (let el: Element | null = element; el; el = el.parentElement)
    if (getComputedStyle(el).display === 'none') return false;
  return true;
}

/** The first match that is on screen or can be scrolled to. */
export const find = (selector: string) =>
  [...document.querySelectorAll<HTMLElement>(selector)].find(isShown) ?? null;

/** The part of an element that its scrolling containers leave visible, if any. */
export function visibleBox(element: Element): Box | null {
  let box: Box = element.getBoundingClientRect();
  for (
    let el = element.parentElement;
    el && el !== document.body;
    el = el.parentElement
  ) {
    if (!/auto|scroll|hidden|clip/.test(getComputedStyle(el).overflow)) continue;
    const frame = el.getBoundingClientRect();
    if (!overlap(box, frame)) return null;
    const left = Math.max(box.left, frame.left);
    const top = Math.max(box.top, frame.top);
    box = {
      left,
      top,
      width: Math.min(box.left + box.width, frame.right) - left,
      height: Math.min(box.top + box.height, frame.bottom) - top,
    };
  }
  return box;
}

/** The map between its two bars. A window has the whole screen. */
export function openArea(view: View): Box | undefined {
  const header = view === 'map' && document.querySelector('.city > header');
  const footer = view === 'map' && document.querySelector('.city > footer');
  if (!header || !footer) return;
  const top = header.getBoundingClientRect().bottom;
  const height = footer.getBoundingClientRect().top - top;
  return { left: 0, top, width: innerWidth, height };
}

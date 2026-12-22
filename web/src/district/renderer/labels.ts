import type { Building } from '../scene/scene.ts';
import type { Size } from '../scene/view.ts';

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}
export interface Tag extends Rect {
  id: string;
  /** From `rankOf`. 0 and 1 are always shown. Higher ranks give way first. */
  rank: number;
}

/** Selected, hovered, needs you, working, anything else. */
export const rankOf = (b: Building, selected: string | null, hover: string | null) =>
  b.id === selected ? 0 : b.id === hover ? 1 : b.needsYou ? 2 : b.working ? 3 : 4;
/** Screen area per label of a routine session. More of them would cover the city. */
const ROOM = 30000;

const apart = (a: Rect, b: Rect) =>
  a.left >= b.left + b.width ||
  b.left >= a.left + a.width ||
  a.top >= b.top + b.height ||
  b.top >= a.top + a.height;
export const contains = (r: Rect, x: number, y: number) =>
  x >= r.left && x < r.left + r.width && y >= r.top && y < r.top + r.height;

/** Keep a focused label on screen, above or below `others` when it would cover them. */
function focused(label: Tag, others: Rect[], size: Size): Tag {
  const fit = (l: Tag): Tag => ({
    ...l,
    left: Math.max(0, Math.min(l.left, size.width - l.width)),
    top: Math.max(0, Math.min(l.top, size.height - l.height)),
  });
  const spot = fit(label);
  if (others.every((other) => apart(spot, other))) return spot;
  const above = Math.min(...others.map((o) => o.top)) - label.height - 2,
    below = Math.max(...others.map((o) => o.top + o.height)) + 2;
  return fit({ ...spot, top: above < 0 ? below : above });
}

/** Choose labels that overlap neither each other nor another building's badge of equal
 *  or higher rank. The hovered label moves clear of the selected one. Ties resolve by ID,
 *  so labels do not flicker between refreshes. Returns the most important first. */
export function placeLabels(labels: Tag[], badges: Tag[], size: Size): Tag[] {
  const screen: Rect = { left: 0, top: 0, ...size };
  const placed: Tag[] = [];
  let room = Math.ceil((size.width * size.height) / ROOM);
  // A focused label also shows when only its badge is on screen.
  const inOrder = labels
    .filter(
      (l) =>
        !apart(l, screen) ||
        (l.rank < 2 && badges.some((b) => b.id === l.id && !apart(b, screen))),
    )
    .sort((a, b) => a.rank - b.rank || (a.id < b.id ? -1 : 1));
  for (const label of inOrder) {
    if (label.rank < 2)
      placed.push(
        focused(
          label,
          placed.length ? [...placed, ...badges.filter((b) => b.rank === 0)] : [],
          size,
        ),
      );
    else if (
      (label.rank === 2 || room > 0) &&
      placed.every((other) => apart(label, other)) &&
      badges.every(
        (badge) =>
          badge.id === label.id || badge.rank > label.rank || apart(label, badge),
      )
    ) {
      placed.push(label);
      if (label.rank > 2) room--;
    }
  }
  return placed;
}

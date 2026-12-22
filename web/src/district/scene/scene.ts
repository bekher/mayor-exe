// A plain description of what stands where. The renderer draws it and knows nothing
// about sessions, polling or React.
import type { Provider, SessionState } from '../../../../shared/contracts.ts';
import { needsYou, working, type SessionView } from '../../../../shared/sessions.ts';
import {
  assignLots,
  gridFor,
  lotAt,
  lotsIn,
  type Assignment,
  type Grid,
  type Lot,
} from './plan.ts';

export const STYLES = [
  'brick loft',
  'glass tower',
  'corner hotel',
  'market hall',
  'art deco',
  'rotunda',
  'exchange',
] as const;

export interface Building {
  id: string;
  lot: number;
  x: number;
  z: number;
  low: boolean;
  /** Index into STYLES, from the thread ID as in the 2D city. */
  style: number;
  accent: Provider;
  state: SessionState;
  working: boolean;
  /** Recent background tasks. */
  tasks: number;
  label: string;
  needsYou: boolean;
}
export interface SceneDescription extends Grid {
  district: number;
  buildings: Building[];
  /** Vacant lots. */
  gardens: Lot[];
}

export function styleOf(thread: string) {
  const code = parseInt(thread.slice(-6), 16);
  return Number.isNaN(code) ? STYLES.length - 1 : code % STYLES.length;
}

/** Finished and hidden sessions have no building, as in the 2D city. */
export const hasBuilding = (t: SessionView) => !t.hidden && t.state !== 'done';

export function describe(
  district: number,
  sessions: SessionView[],
  previous: Assignment,
) {
  const open = sessions.filter((t) => t.i === district && hasBuilding(t));
  const lots = assignLots(
    previous,
    open.map((t) => t.id),
  );
  const buildings = open
    .map((t): Building => {
      const { index, x, z, low } = lotAt(lots.get(t.id)!);
      return {
        id: t.id,
        lot: index,
        x,
        z,
        low,
        style: styleOf(t.thread),
        accent: t.provider,
        state: t.state,
        working: working(t),
        tasks: t.background?.length ?? 0,
        label: t.text,
        needsYou: needsYou(t),
      };
    })
    .sort((a, b) => a.lot - b.lot);
  const grid = gridFor(buildings.length ? buildings.at(-1)!.lot + 1 : 0);
  const taken = new Set(lots.values());
  const gardens = Array.from({ length: lotsIn(grid) }, (_, k) => k)
    .filter((k) => !taken.has(k))
    .map(lotAt);
  const scene: SceneDescription = { district, buildings, gardens, ...grid };
  return { scene, lots };
}

/** Remembers the lots of every district while the page is open. Describing the same
 *  sessions twice gives the same result, so it is safe to call while rendering. */
export function surveyor() {
  const lots = new Map<number, Assignment>();
  return (district: number, sessions: SessionView[]) => {
    const next = describe(district, sessions, lots.get(district) ?? new Map());
    lots.set(district, next.lots);
    return next.scene;
  };
}

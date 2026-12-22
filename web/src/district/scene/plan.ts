// The street grid of city/layout.ts in world units, where x and z run along the two
// avenues. Free of graphics imports. Lots are numbered in square shells around the
// landmark plaza, so growth only adds blocks and an address never moves.
export const FRONTAGE = 76,
  AVENUE = 24,
  QUAY = 16;
const BLOCK = 2 * FRONTAGE,
  PITCH = BLOCK + AVENUE,
  EDGE = QUAY + AVENUE;
/** Centre of the plaza that takes the first block. */
export const PLAZA = EDGE + FRONTAGE;

export interface Lot {
  index: number;
  /** Cell on each avenue. */
  a: number;
  b: number;
  x: number;
  z: number;
  /** Block corners carry lower buildings to keep sightlines open. */
  low: boolean;
}
export interface Grid {
  /** Cells per side. Always whole blocks. */
  cells: number;
  /** Side length of the district, measured from the origin. */
  extent: number;
  /** Centre lines, the same along both avenues. */
  streets: number[];
  /** Near edge of each block. */
  blocks: number[];
}

const position = (cell: number) =>
  EDGE + FRONTAGE / 2 + cell * FRONTAGE + Math.floor(cell / 2) * AVENUE;

/** Shell m holds the 2m+1 cells with max(a,b)=m. Shells 0 and 1 are the plaza. */
export function lotAt(index: number): Lot {
  const m = Math.floor(Math.sqrt(index + 4)),
    r = index + 4 - m * m;
  const [a, b] = r % 2 ? [(r - 1) / 2, m] : [m, r / 2];
  return { index, a, b, x: position(a), z: position(b), low: a % 2 === 1 && b % 2 === 1 };
}

/** The smallest grid of whole blocks that contains this many lots. */
export function gridFor(lots: number): Grid {
  const shell = lots ? Math.floor(Math.sqrt(lots + 3)) : 1;
  const count = Math.floor(shell / 2) + 1;
  const blocks = Array.from({ length: count }, (_, k) => EDGE + k * PITCH);
  const streets = Array.from(
    { length: count + 1 },
    (_, k) => QUAY + AVENUE / 2 + k * PITCH,
  );
  return {
    cells: count * 2,
    extent: streets[count] + AVENUE / 2 + QUAY,
    streets,
    blocks,
  };
}
export const lotsIn = (grid: Grid) => grid.cells ** 2 - 4;

export type Assignment = ReadonlyMap<string, number>;

/** Present sessions keep their lot. New ones take the lowest free lots in ID order. */
export function assignLots(previous: Assignment, ids: Iterable<string>): Assignment {
  const present = [...new Set(ids)].sort();
  const next = new Map<string, number>();
  for (const id of present) {
    const lot = previous.get(id);
    if (lot !== undefined) next.set(id, lot);
  }
  const taken = new Set(next.values());
  let free = 0;
  for (const id of present)
    if (!next.has(id)) {
      while (taken.has(free)) free++;
      next.set(id, free++);
    }
  return next;
}

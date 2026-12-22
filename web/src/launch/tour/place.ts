// Where the tour card goes. Plain geometry in viewport pixels.

export interface Size {
  width: number;
  height: number;
}
export interface Box extends Size {
  left: number;
  top: number;
}
export interface Spot {
  left: number;
  top: number;
}

interface Options {
  /** What the card must leave visible. Null when there is nothing to point at. */
  target: Box | null;
  card: Size;
  screen: Size;
  /** The part of the screen between fixed bars. Defaults to the whole screen. */
  area?: Box;
  /** Better left visible, such as a panel that has just opened. */
  avoid?: Box | null;
  /** A phone: full width, at the top or bottom. */
  sheet?: boolean;
}

/** Between the card and the edge of the screen. */
const EDGE = 8;
/** Between the card and its target, with room for the ring. */
const GAP = 12;

const right = (box: Box) => box.left + box.width;
const bottom = (box: Box) => box.top + box.height;
/** The lower limit wins, so a card that is too large still shows its beginning. */
const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(value, max));

/** The area that two boxes share. */
export function overlap(a: Box, b: Box | null | undefined) {
  if (!b) return 0;
  const width = Math.min(right(a), right(b)) - Math.max(a.left, b.left);
  const height = Math.min(bottom(a), bottom(b)) - Math.max(a.top, b.top);
  return Math.max(0, width) * Math.max(0, height);
}

/** The smallest box around all of them. */
export function union(boxes: Box[]): Box | null {
  if (!boxes.length) return null;
  const left = Math.min(...boxes.map((b) => b.left));
  const top = Math.min(...boxes.map((b) => b.top));
  return {
    left,
    top,
    width: Math.max(...boxes.map(right)) - left,
    height: Math.max(...boxes.map(bottom)) - top,
  };
}

/**
 * Below the target, above, right or left of it, whichever first has room. Otherwise the card
 * docks to the corner away from the target.
 */
export function place(options: Options): Spot {
  const { target, card, screen, avoid } = options;
  const area = options.area ?? { left: 0, top: 0, ...screen };
  const min = { left: area.left + EDGE, top: area.top + EDGE };
  const max = {
    left: right(area) - EDGE - card.width,
    top: bottom(area) - EDGE - card.height,
  };
  /** Prefers the earlier of two equal spots. Covering the target counts before all else. */
  const best = (spots: Spot[]) => {
    const cost = (spot: Spot) => {
      const box = { ...spot, ...card };
      return [overlap(box, target), overlap(box, avoid)];
    };
    return spots.reduce((a, b) => {
      const [first, second] = [cost(a), cost(b)];
      return second[0] < first[0] || (second[0] === first[0] && second[1] < first[1])
        ? b
        : a;
    });
  };

  if (options.sheet)
    return best(
      // Inside the bars if possible. Over a bar is still better than over the target.
      [max.top, min.top, EDGE, screen.height - EDGE - card.height].map((top) => ({
        left: EDGE,
        top: Math.max(EDGE, top),
      })),
    );

  const middle = target
    ? { x: target.left + target.width / 2, y: target.top + target.height / 2 }
    : { x: 0, y: 0 };
  const sides: Spot[] = [];
  if (target) {
    const left = clamp(middle.x - card.width / 2, min.left, max.left);
    const top = clamp(target.top, min.top, max.top);
    const below = Math.max(min.top, bottom(target) + GAP);
    const above = Math.min(max.top, target.top - GAP - card.height);
    const after = Math.max(min.left, right(target) + GAP);
    const before = Math.min(max.left, target.left - GAP - card.width);
    if (below <= max.top) sides.push({ left, top: below });
    if (above >= min.top) sides.push({ left, top: above });
    if (after <= max.left) sides.push({ left: after, top });
    if (before >= min.left) sides.push({ left: before, top });
  }

  const x = [Math.max(min.left, max.left), min.left];
  const y = [Math.max(min.top, max.top), min.top];
  if (middle.x > screen.width / 2) x.reverse();
  if (middle.y > screen.height / 2) y.reverse();
  const corners = [
    { left: x[0], top: y[0] },
    { left: x[0], top: y[1] },
    { left: x[1], top: y[0] },
    { left: x[1], top: y[1] },
  ];
  return best([...sides, ...corners]);
}

// Plan in street coordinates. A step along either avenue projects to a
// 2:1 diagonal. Streets belong to the block, never to a single building.
export const FRONTAGE = 76;
export const AVENUE = 24;
export const QUAY = 16;
/** Water between two districts. */
const GAP = 94;

export interface Lot {
  /** Column and row in the street grid. */
  a: number;
  b: number;
  /** Centre in street coordinates. */
  u: number;
  v: number;
  /** Offset on the map from the centre of the district. */
  dx: number;
  dy: number;
  size: number;
  /** At the front corner of a block, where the next roof is closer. */
  low: boolean;
  height: number;
}

export interface DistrictPlan {
  lots: Lot[];
  gardens: Lot[];
  /** Extent on the map, from the centre. */
  half: number;
  end: number;
  top: number;
  width: number;
  height: number;
  /** Centre lines of the avenues and the length of the shore. Empty and 0 without lots. */
  streets: number[];
  radius: number;
}

export interface CityPlan {
  /** One per district, with its centre. */
  plans: (DistrictPlan & { x: number; y: number })[];
  width: number;
  height: number;
  /** Heights of the open water between the rows of districts. */
  channels: number[];
}

/** An address for each of `count` offices. Without any, a small decorative island. */
export function districtPlan(count: number, i: number): DistrictPlan {
  if (!count) {
    const top = i === 0 || i === 6 ? 166 : 132;
    const height = top + 116;
    return {
      lots: [],
      gardens: [],
      half: 150,
      end: 78,
      top,
      width: 300,
      height,
      streets: [],
      radius: 0,
    };
  }

  const n = Math.ceil(Math.sqrt(count + 4));
  let street = QUAY + AVENUE / 2;
  const streets = [street];
  for (let k = 2; k < n; k += 2) streets.push((street += AVENUE + 2 * FRONTAGE));
  streets.push((street += AVENUE + (n % 2 || 2) * FRONTAGE));

  const radius = street + QUAY + AVENUE / 2;
  const half = radius + 12;
  const end = radius / 2 + 28;
  const top = radius / 2 + 74;
  const positions = Array.from(
    { length: n },
    (_, j) => QUAY + AVENUE + FRONTAGE / 2 + j * FRONTAGE + Math.floor(j / 2) * AVENUE,
  );
  const lots: Lot[] = [];
  for (const [a, u] of positions.entries())
    for (const [b, v] of positions.entries()) {
      // The district landmark and its plaza.
      if (a < 2 && b < 2) continue;
      // Front corners share the shortest sightline with the preceding roof.
      const low = Boolean(a % 2 && b % 2);
      const dx = u - v;
      const dy = (u + v - radius) / 2 + 14;
      lots.push({ a, b, u, v, dx, dy, size: 64, low, height: low ? 74 : 86 });
    }

  // Distribute parks along the promenade, leaving the street fronts intact.
  lots.sort((a, b) => a.u + a.v - b.u - b.v || a.u - b.u);
  const gardens: Lot[] = [];
  for (let k = 0; lots.length > count; k++)
    gardens.push(...lots.splice((k * 7 + 2) % lots.length, 1));

  return {
    lots,
    gardens,
    half,
    end,
    top,
    width: half * 2,
    height: top + end + 38,
    streets,
    radius,
  };
}

/** Rows of districts, sized by their number of offices. */
export function cityPlan(counts: number[], tall: boolean): CityPlan {
  const districts = counts.map(districtPlan);
  const bands = tall
    ? [
        [1, 2],
        [0, 3],
        [5, 4],
        [7, 6],
      ]
    : [
        [1, 2, 3],
        [5, 0, 4],
        [7, 6],
      ];
  const widths = bands.map(
    (band) => band.reduce((w, i) => w + districts[i].width, 0) + GAP * (band.length - 1),
  );
  const width = Math.max(...widths);
  const plans = districts.map((plan) => ({ ...plan, x: 0, y: 0 }));
  const channels: number[] = [];
  let height = 0;
  bands.forEach((band, k) => {
    const h = Math.max(...band.map((i) => plans[i].height));
    let left = k === 2 && !tall ? width - widths[k] : (width - widths[k]) / 2;
    for (const i of band) {
      const p = plans[i];
      p.x = left + p.half;
      p.y = height + (h - p.height) / 2 + p.top;
      left += p.width + GAP;
    }
    height += h;
    if (k < bands.length - 1) {
      channels.push(height + GAP / 2);
      height += GAP;
    }
  });
  return { plans, width, height, channels };
}

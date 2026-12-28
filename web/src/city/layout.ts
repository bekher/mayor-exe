// Plan in street coordinates. A step along either avenue projects to a
// 2:1 diagonal. Streets belong to the block, never to a single building.
import { lotAt, type Lot as Address } from '../district/scene/plan.ts';
import type { SceneDescription } from '../district/scene/scene.ts';
export { FRONTAGE, AVENUE, QUAY } from '../district/scene/plan.ts';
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

// Both cameras use the same lots. Empty districts keep their decorative islands in 2D.
export function districtPlan(scene: SceneDescription): DistrictPlan {
  const { district: i, extent: radius, streets, buildings } = scene;
  if (!buildings.length) {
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

  function project({ a, b, x: u, z: v, low }: Address): Lot {
    return {
      a,
      b,
      u,
      v,
      dx: u - v,
      dy: (u + v - radius) / 2 + 14,
      size: 64,
      low,
      height: low ? 74 : 86,
    };
  }
  const lots = buildings.map((b) => project(lotAt(b.lot)));
  const gardens = scene.gardens.map(project);
  const half = radius + 12;
  const end = radius / 2 + 28;
  const top = radius / 2 + 74;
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
export function cityPlan(scenes: SceneDescription[], tall: boolean): CityPlan {
  const districts = scenes.map(districtPlan);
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

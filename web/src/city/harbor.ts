import type { SceneDescription } from '../district/scene/scene.ts';
// Where the districts of the current city stand on the map.
import type { Point } from './art/canvas.ts';
import { cityPlan, type CityPlan } from './layout.ts';

/** The part of town each district is drawn as. */
export const NEIGHBORHOODS = [
  'Midtown Manhattan',
  'Central Park',
  'Flushing Meadows',
  'Long Island City',
  'Coney Island',
  'SoHo',
  'Financial District',
  'Brooklyn Heights',
];

/** Map units per unit of the plan. */
const SCALE = 1.65;

export interface Site {
  x: number;
  y: number;
  scale: number;
  neighborhood: string;
}

export interface Harbor {
  city: CityPlan;
  sites: Site[];
  /** Arranged for a portrait window. */
  tall: boolean;
  ferryRoutes: Point[][];
  /** Distance from the centre of a district to its shore, along a unit vector. */
  roadExtent(i: number, dx: number, dy: number): number;
}

export function createHarbor(scenes: SceneDescription[], tall: boolean): Harbor {
  const city = cityPlan(scenes, tall);
  return {
    city,
    tall,
    sites: city.plans.map((p, i) => ({
      x: p.x * SCALE,
      y: p.y * SCALE,
      scale: SCALE,
      neighborhood: NEIGHBORHOODS[i],
    })),
    ferryRoutes: city.channels.slice(0, 2).map((y) => [
      [-80, y * SCALE],
      [city.width * SCALE + 80, y * SCALE],
    ]),
    // Stop cabs before the expanded waterfront, even on diagonal approaches.
    roadExtent: (i, dx, dy) =>
      (SCALE * (city.plans[i].radius || 124)) / (Math.abs(dx) + 2 * Math.abs(dy)),
  };
}

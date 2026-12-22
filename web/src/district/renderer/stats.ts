/** Milliseconds, or null before anything was measured. */
export interface Timing {
  average: number;
  p95: number;
  frames: number;
}
export interface Stats {
  buildings: number;
  /** Time between frames while turning. Bounded below by the display's refresh rate. */
  frame: Timing | null;
  /** Time spent in our own code and three.js per frame. Excludes the GPU. */
  work: Timing | null;
  /** Of the last frame. */
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  labels: { visible: number; hidden: number };
}

export function summary(samples: number[]): Timing | null {
  if (!samples.length) return null;
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    average: samples.reduce((n, s) => n + s, 0) / samples.length,
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1],
    frames: samples.length,
  };
}

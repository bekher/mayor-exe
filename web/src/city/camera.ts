/** Screen position of the map's origin, and the scale. */
export interface View {
  x: number;
  y: number;
  z: number;
}

export type Camera = ReturnType<typeof createCamera>;

const DURATION = 440;
const MIN = 0.02;
const MAX = 5;

/** @param paint Draws the map at a view. Called for every change. */
export function createCamera(paint: (view: View) => void) {
  const still = matchMedia('(prefers-reduced-motion:reduce)');
  let view: View | null = null;
  let goal: View | null = null;
  let frame = 0;

  function set(next: View) {
    cancelAnimationFrame(frame);
    goal = null;
    view = next;
    paint(next);
  }

  return {
    get view() {
      return view;
    },
    set,

    moveTo(target: View, animate: boolean) {
      if (!view || !animate || still.matches) return set(target);
      cancelAnimationFrame(frame);
      goal = target;
      const start = performance.now();
      const from = view;

      function step(now: number) {
        const p = 1 - Math.pow(1 - Math.min(1, (now - start) / DURATION), 3);
        const between = (key: keyof View) => from[key] + p * (target[key] - from[key]);
        view = { x: between('x'), y: between('y'), z: between('z') };
        paint(view);
        if (p < 1) frame = requestAnimationFrame(step);
        else goal = null;
      }
      frame = requestAnimationFrame(step);
    },

    /** Keeps the point at x, y in place. */
    zoom(factor: number, x: number, y: number) {
      if (!view) return;
      const ratio = Math.min(MAX, Math.max(MIN, view.z * factor)) / view.z;
      set({
        x: x + (view.x - x) * ratio,
        y: y + (view.y - y) * ratio,
        z: view.z * ratio,
      });
    },

    /** Ends a move where it is. */
    stop() {
      cancelAnimationFrame(frame);
      goal = null;
    },

    /** Ends a move where it was going. */
    settle() {
      if (goal) set(goal);
    },
  };
}

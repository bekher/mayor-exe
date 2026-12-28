// Shared map input in CSS pixels, relative to the drawing surface.
export interface GestureHandlers {
  pan(dx: number, dy: number): void;
  zoom(factor: number, x: number, y: number): void;
  turn(step: 1 | -1): void;
  /** Return false to leave this pointer to a native control. */
  start?(target: EventTarget | null): boolean;
  tap(x: number, y: number): void;
  /** Null when the pointer leaves or a drag starts. */
  hover?(at: { x: number; y: number } | null): void;
}
const DRAG = 5;
const TWIST = Math.PI / 7;

export function watchGestures(
  canvas: HTMLElement,
  on: GestureHandlers,
  signal: AbortSignal,
) {
  const down = new Map<number, { x: number; y: number }>();
  let start = { x: 0, y: 0 },
    dragging = false,
    twist = 0,
    turned = false;
  const at = (e: MouseEvent) => {
    const { left, top } = canvas.getBoundingClientRect();
    return { x: e.clientX - left, y: e.clientY - top };
  };
  const pair = () => {
    const [a, b] = [...down.values()];
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      distance: Math.hypot(b.x - a.x, b.y - a.y),
      angle: Math.atan2(b.y - a.y, b.x - a.x),
    };
  };
  const listen = <K extends keyof HTMLElementEventMap>(
    type: K,
    handler: (e: HTMLElementEventMap[K]) => void,
  ) => canvas.addEventListener(type, handler, { signal, passive: false });

  listen('pointerdown', (e) => {
    if (e.button || down.size === 2 || (!down.size && on.start?.(e.target) === false))
      return;
    canvas.setPointerCapture?.(e.pointerId);
    down.set(e.pointerId, at(e));
    if (down.size === 1) {
      start = at(e);
      dragging = false;
    } else {
      // A second finger is never a tap, even if neither moves.
      dragging = true;
      turned = false;
      twist = 0;
    }
  });
  listen('pointermove', (e) => {
    const last = down.get(e.pointerId);
    if (!last) {
      if (e.pointerType !== 'touch') on.hover?.(at(e));
      return;
    }
    const now = at(e);
    if (down.size === 2) {
      const before = pair();
      down.set(e.pointerId, now);
      const after = pair();
      on.pan(after.x - before.x, after.y - before.y);
      if (before.distance && after.distance)
        on.zoom(after.distance / before.distance, after.x, after.y);
      twist += Math.atan2(
        Math.sin(after.angle - before.angle),
        Math.cos(after.angle - before.angle),
      );
      if (!turned && Math.abs(twist) > TWIST) {
        turned = true;
        on.turn(twist > 0 ? 1 : -1);
      }
      return;
    }
    if (!dragging) {
      if (Math.hypot(now.x - start.x, now.y - start.y) < DRAG) return;
      dragging = true;
      on.hover?.(null);
    }
    down.set(e.pointerId, now);
    on.pan(now.x - last.x, now.y - last.y);
  });
  listen('pointerup', (e) => {
    if (!down.delete(e.pointerId) || dragging) return;
    const now = at(e);
    if (Math.hypot(now.x - start.x, now.y - start.y) < DRAG) on.tap(start.x, start.y);
  });
  const cancel = (e: PointerEvent) => {
    down.delete(e.pointerId);
  };
  listen('pointercancel', cancel);
  listen('lostpointercapture', cancel);
  listen('pointerleave', () => on.hover?.(null));
  listen('wheel', (e) => {
    e.preventDefault();
    // Lines instead of pixels in some browsers. A trackpad pinch arrives as ctrl+wheel in small steps.
    const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY,
      { x, y } = at(e);
    on.zoom(Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.0015)), x, y);
  });
  return () => down.clear();
}

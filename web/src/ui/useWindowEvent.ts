import { useEffect, useRef } from 'react';

/** Listens on the page while `enabled`. The handler always sees the latest render. */
export function useWindowEvent<K extends keyof WindowEventMap>(
  type: K,
  handler: (event: WindowEventMap[K]) => void,
  { enabled = true, capture = false } = {},
) {
  const latest = useRef(handler);
  latest.current = handler;

  useEffect(() => {
    if (!enabled) return;
    const listener = (event: WindowEventMap[K]) => latest.current(event);
    window.addEventListener(type, listener, capture);
    return () => window.removeEventListener(type, listener, capture);
  }, [type, enabled, capture]);
}

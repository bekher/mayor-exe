import { useCallback, useEffect, useRef } from 'react';

/** What the views change when something opens, closes or is chosen. Leaves out `style` and
 *  `transform`, which the traffic on the map changes in every frame. */
const ATTRIBUTES = [
  'aria-current',
  'aria-pressed',
  'class',
  'data-minimized',
  'data-pane',
  'data-problem',
  'disabled',
  'hidden',
  'open',
];

/**
 * Calls back at most once per frame, and only after something on the page may have moved.
 * Returns a function that names the element to follow, since the map moves its buildings by
 * style alone.
 */
export function usePageChanges(onChange: () => void) {
  const latest = useRef(onChange);
  latest.current = onChange;
  const observers = useRef<{ style: MutationObserver; size?: ResizeObserver }>(null);
  const followed = useRef<Element>(null);

  useEffect(() => {
    let frame = 0;
    function changed() {
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        latest.current();
      });
    }

    const page = new MutationObserver(changed);
    page.observe(document.body, {
      attributeFilter: ATTRIBUTES,
      characterData: true,
      childList: true,
      subtree: true,
    });
    const style = new MutationObserver(changed);
    const size =
      typeof ResizeObserver === 'function' ? new ResizeObserver(changed) : undefined;
    observers.current = { style, size };

    const controller = new AbortController();
    const options = { signal: controller.signal, capture: true, passive: true };
    for (const type of ['resize', 'scroll', 'input', 'transitionend', 'hashchange'])
      window.addEventListener(type, changed, options);
    // The first look came before there was anything to follow with.
    changed();

    return () => {
      controller.abort();
      cancelAnimationFrame(frame);
      page.disconnect();
      style.disconnect();
      size?.disconnect();
      observers.current = null;
      followed.current = null;
    };
  }, []);

  return useCallback((element: Element | null) => {
    if (!observers.current || followed.current === element) return;
    const { style, size } = observers.current;
    followed.current = element;
    style.disconnect();
    size?.disconnect();
    if (!element) return;
    style.observe(element, { attributeFilter: ['style'] });
    size?.observe(element);
  }, []);
}

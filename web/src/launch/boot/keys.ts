const MODIFIER = /^(Shift|Control|Alt|AltGraph|Meta|Fn|\w+Lock)$/;
/** Reload, full screen and the like belong to the browser. */
const FUNCTION = /^F\d+$/;

/** A key pressed for its own sake, not a shortcut of the browser or a lone modifier. */
export function isPlain(e: KeyboardEvent) {
  if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return false;
  return e.key !== 'Tab' && !MODIFIER.test(e.key) && !FUNCTION.test(e.key);
}

let muted: AbortController | undefined;

/**
 * Ignores the repeats of a held key until it is released. This outlasts the boot screen on
 * purpose: Enter may still be down when the screen is gone, and would press whatever has
 * the focus by then. It ends with the key and never touches a new press.
 */
export function muteRepeats(pressed: KeyboardEvent) {
  muted?.abort();
  const controller = (muted = new AbortController());
  const options = { capture: true, signal: controller.signal };
  const same = (e: KeyboardEvent) => (e.code || e.key) === (pressed.code || pressed.key);

  window.addEventListener(
    'keydown',
    (e) => {
      if (!e.repeat) return controller.abort();
      if (!same(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    options,
  );
  window.addEventListener('keyup', (e) => same(e) && controller.abort(), options);
  window.addEventListener('blur', () => controller.abort(), options);
}

import { typing } from '../ui/typing.ts';
import { useWindowEvent } from '../ui/useWindowEvent.ts';

/** A modal dialog or an expanded conversation in the view in front. */
const covered = () =>
  [...document.querySelectorAll('dialog[open], [aria-modal="true"]')].some(
    (dialog) => !dialog.closest('[inert]'),
  );

/**
 * Escape closes the card before it does anything on the map or in a window, whose handlers
 * leave a prevented key alone. Form fields and dialogs keep their own Escape.
 */
export function useEscape(onEscape: () => void) {
  useWindowEvent(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || typing(e.target)) return;
      if (covered()) return;
      e.preventDefault();
      onEscape();
    },
    { capture: true },
  );
}

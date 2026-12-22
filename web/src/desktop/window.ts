import { createContext, useContext } from 'react';

/** What the desktop tells the view inside a window. */
export interface WindowControls {
  /** False while minimized. The view stays mounted with its state, but must not poll,
   *  draw, react to page-wide keys or touch the address. */
  active: boolean;
  minimize(): void;
  /** Discards the view and its state. */
  close(): void;
}

// The default lets a view render on its own, as the tests do.
export const WindowContext = createContext<WindowControls>({
  active: true,
  minimize() {},
  close() {},
});
export const useWindow = () => useContext(WindowContext);

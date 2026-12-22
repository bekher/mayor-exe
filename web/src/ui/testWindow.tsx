import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { act } from 'react';
import { vi } from 'vitest';
import { WindowContext } from '../desktop/window.ts';

/** For tests: shows a view in a window that starts in front, and stands in for the desktop. */
export function renderInWindow(view: ReactNode) {
  const minimize = vi.fn();
  const close = vi.fn();
  const inWindow = (active: boolean) => (
    <WindowContext value={{ active, minimize, close }}>{view}</WindowContext>
  );
  const { rerender } = render(inWindow(true));

  /** The address changes before the window does. */
  const change = (active: boolean, address: string) =>
    act(async () => {
      history.pushState(null, '', address);
      rerender(inWindow(active));
    });
  return {
    minimize,
    close,
    leave: () => change(false, '/'),
    restore: (address: string) => change(true, address),
  };
}

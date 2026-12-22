import { Component, Suspense, useMemo, type ComponentType, type ReactNode } from 'react';
import type { Ref } from 'react';
import { TitleBar } from '../ui/TitleBar.tsx';
import ui from '../ui/ui.module.css';
import css from './Desktop.module.css';
import { APPS, type AppId } from './routes.ts';
import { WindowContext } from './window.ts';

interface Props {
  ref: Ref<HTMLElement>;
  app: AppId;
  view: ComponentType;
  active: boolean;
  /** Under the boot screen. */
  covered: boolean;
  onMinimize(app: AppId): void;
  onClose(app: AppId): void;
  onFocus(app: AppId, element: HTMLElement): void;
}

/** A maximized window. A minimized one stays mounted, out of sight and out of reach. */
export function Window({
  ref,
  app,
  view: View,
  active,
  covered,
  onMinimize,
  onClose,
  onFocus,
}: Props) {
  const { title } = APPS[app];
  const controls = useMemo(
    () => ({
      active,
      minimize: () => onMinimize(app),
      close: () => onClose(app),
    }),
    [active, app, onMinimize, onClose],
  );
  /** Stands in for a view that is loading or could not load. */
  const notice = (role: 'status' | 'alert', text: string) => (
    <div className={ui.window + ' ' + css.notice}>
      <TitleBar
        title={title}
        heading="h1"
        onMinimize={controls.minimize}
        onClose={controls.close}
      />
      <p role={role}>{text}</p>
    </div>
  );

  return (
    <section
      ref={ref}
      aria-label={title}
      className={css.window}
      data-minimized={!active}
      inert={!active || covered}
      tabIndex={-1}
      onFocus={(e) => {
        // The title bar's own buttons are not a place to come back to.
        if (!e.target.closest('[data-window-controls]')) onFocus(app, e.target);
      }}
    >
      <WindowContext value={controls}>
        <Boundary
          fallback={notice('alert', 'This window could not be shown. Reload the page.')}
        >
          <Suspense fallback={notice('status', 'Opening…')}>
            <View />
          </Suspense>
        </Boundary>
      </WindowContext>
    </section>
  );
}

/** Keeps the map and the other windows alive when one view fails. */
class Boundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

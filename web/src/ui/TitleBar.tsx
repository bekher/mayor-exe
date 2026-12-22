import type { ReactNode } from 'react';
import { DemoMarker } from './DemoMarker.tsx';
import css from './TitleBar.module.css';

interface Props {
  title: string;
  /** Windows have a level 1 heading. Panels and dialogs inside them do not. */
  heading?: 'h1' | 'h2' | 'span';
  /** Names the window in the button labels. Defaults to the title. */
  name?: string;
  demo?: boolean;
  onMinimize?(): void;
  onClose?(): void;
  /** Links or tools, shown between the title and the controls. */
  children?: ReactNode;
}

/** The bevelled bar on top of every window, panel and dialog. */
export function TitleBar({
  title,
  heading: Heading = 'span',
  name = title,
  demo,
  onMinimize,
  onClose,
  children,
}: Props) {
  const Bar = Heading === 'h1' ? 'header' : 'div';
  return (
    <Bar className={css.bar}>
      <div className={css.caption}>
        <Heading className={css.title}>{title}</Heading>
        <DemoMarker demo={demo} />
      </div>
      {children}
      {(onMinimize || onClose) && (
        <div className={css.controls} data-window-controls>
          {onMinimize && (
            <Control label={'Minimize ' + name} path="M2 9h7v2H2z" onClick={onMinimize} />
          )}
          {onClose && (
            <Control
              label={'Close ' + name}
              path="M2 2h2l2 2 2-2h2v1L7 6l3 3v1H8L6 8l-2 2H2V9l3-3-3-3z"
              onClick={onClose}
            />
          )}
        </div>
      )}
    </Bar>
  );
}

interface ControlProps {
  label: string;
  /** An icon on a 12 pixel grid. */
  path: string;
  onClick(): void;
}

function Control({ label, path, onClick }: ControlProps) {
  return (
    <button
      type="button"
      className={css.control}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
        <path d={path} fill="currentColor" />
      </svg>
    </button>
  );
}

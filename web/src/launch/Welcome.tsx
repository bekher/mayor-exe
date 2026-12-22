import { useEffect, useRef, useState } from 'react';
import type { CityCounts } from '../city/engine.ts';
import { TitleBar } from '../ui/TitleBar.tsx';
import ui from '../ui/ui.module.css';
import { GetLink } from './GetLink.tsx';
import { greeting } from './greeting.ts';
import { useEscape } from './useEscape.ts';
import css from './Welcome.module.css';

interface Props {
  /** As on the map. Undefined before its first answer, null when that failed. */
  counts?: CityCounts | null;
  onTour(): void;
  onClose(): void;
}

/**
 * The welcome of the public demo, a window over the working map. It is not modal, so
 * everything around it can be used.
 */
export function Welcome({ counts, onTour, onClose }: Props) {
  const [hello] = useState(() => greeting(new Date().getHours()));
  const frame = useRef<HTMLDivElement>(null);
  const numbers: [label: string, value?: number][] = [
    ['Open sessions', counts?.open],
    ['Districts in use', counts?.districts],
    ['Working', counts?.working],
    ['Need you', counts?.needsYou],
  ];
  let note = '';
  if (counts === undefined) note = 'Opening the city…';
  if (counts === null) note = 'The demo could not start. Reload the page to try again.';

  // The window and none of its buttons, so an Enter still held from the boot screen is lost.
  useEffect(() => frame.current?.focus({ preventScroll: true }), []);
  useEscape(onClose);

  return (
    <div
      ref={frame}
      role="dialog"
      aria-labelledby="welcome-title"
      tabIndex={-1}
      className={ui.window + ' ' + css.welcome}
    >
      <TitleBar title="Welcome" name="welcome" demo onClose={onClose} />
      <div className={css.body}>
        <h2 id="welcome-title">{hello}</h2>
        <p>
          This city and its agents are fictional, and nothing you do here leaves your
          browser. The real one runs on your computer and shows your own Claude Code and
          Codex sessions.
        </p>

        <dl className={ui.sunken + ' ' + css.counts}>
          {numbers.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              {/* Unknown is not zero. */}
              <dd>{value ?? '–'}</dd>
            </div>
          ))}
        </dl>
        <p role="status" className={css.note}>
          {note}
        </p>

        <div className={css.buttons}>
          <button type="button" className={ui.button + ' ' + css.main} onClick={onTour}>
            Show me around
          </button>
          <button type="button" className={ui.button} onClick={onClose}>
            Leave me to it
          </button>
          <GetLink />
        </div>
      </div>
    </div>
  );
}

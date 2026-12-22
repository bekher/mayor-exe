import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import ui from '../../ui/ui.module.css';
import { isPlain, muteRepeats } from './keys.ts';
import { Picture } from './Picture.tsx';
import css from './Boot.module.css';

/** All in milliseconds. */
const RUN = 4000;
/** With reduced motion: the finished picture, together with FADE about 1.2 seconds. */
const STILL = 950;
const FADE = 250;

/** Purely decorative. Nothing here may sound like a report about this computer. */
const LINES: [from: number, line: string][] = [
  [0, 'Raising the drawbridge'],
  [650, 'Waking the ferry captain'],
  [1300, 'Looking for the good scissors'],
  [1950, 'Ironing the sash'],
  [2600, 'Winding the town hall clock'],
  [3250, 'The mayor will see you now'],
];

interface Props {
  /** Called once, when the screen has faded. The parent then removes it. */
  onDone(): void;
  subtitle?: string;
}

/** The start of mayor.exe: dawn over the harbour. Any plain key or a click skips it. */
export function Boot({ onDone, subtitle }: Props) {
  const [still] = useState(
    () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  );
  const [line, setLine] = useState(still ? LINES.length - 1 : 0);
  /** Still covering the page and catching every event, but on its way out. */
  const [leaving, setLeaving] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const latest = useRef({ onDone, leaving });
  latest.current = { onDone, leaving };

  // Timers and not the end of a CSS animation, which reduced motion switches off.
  useEffect(() => {
    if (leaving) {
      const timer = setTimeout(() => latest.current.onDone(), FADE);
      return () => clearTimeout(timer);
    }
    const timers = [setTimeout(() => setLeaving(true), still ? STILL : RUN)];
    if (!still)
      LINES.forEach(([from], n) => timers.push(setTimeout(() => setLine(n), from)));
    return () => timers.forEach(clearTimeout);
  }, [leaving, still]);

  // A layout effect, to be ahead of the shortcuts that the page below registers.
  useLayoutEffect(() => {
    function keyDown(e: KeyboardEvent) {
      e.stopImmediatePropagation();
      if (isPlain(e)) {
        e.preventDefault();
        muteRepeats(e);
        // A key held since before the start does not skip.
        if (!e.repeat) setLeaving(true);
      } else if (e.key === 'Tab' && latest.current.leaving) e.preventDefault();
    }
    const keyUp = (e: KeyboardEvent) => e.stopPropagation();

    window.addEventListener('keydown', keyDown, true);
    window.addEventListener('keyup', keyUp, true);
    button.current?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener('keydown', keyDown, true);
      window.removeEventListener('keyup', keyUp, true);
    };
  }, []);

  return (
    <section
      className={css.screen + (leaving && !still ? ' ' + css.leaving : '')}
      aria-label="mayor.exe is starting"
      onClick={(e) => {
        e.stopPropagation();
        setLeaving(true);
      }}
    >
      <Picture still={still} />
      <div className={css.bar}>
        {subtitle && <p className={css.subtitle}>{subtitle}</p>}
        <p className={css.status} aria-hidden="true">
          {LINES[line][1]}
        </p>
        <button ref={button} type="button" className={ui.button + ' ' + css.skip}>
          Skip
        </button>
      </div>
    </section>
  );
}

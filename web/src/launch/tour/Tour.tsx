import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { needsYou, toViews } from '../../../../shared/sessions.ts';
import { isOpen } from '../../city/panel.ts';
import type { AppId } from '../../desktop/routes.ts';
import { fetchSnapshot } from '../../live/api.ts';
import { readPreferences } from '../../live/useCity.ts';
import { TitleBar } from '../../ui/TitleBar.tsx';
import ui from '../../ui/ui.module.css';
import { useEscape } from '../useEscape.ts';
import { find, openArea, PLACES, viewInFront, visibleBox, type View } from './page.ts';
import { place, union, type Box, type Spot } from './place.ts';
import { STEPS, type Found } from './steps.ts';
import css from './Tour.module.css';
import { usePageChanges } from './usePageChanges.ts';

interface Props {
  /** The window in front, or null for the City Map. */
  front: AppId | null;
  /** Shows a view and puts its address into the history. */
  go(app: AppId | null, address: string): void;
  onExit(): void;
}

/** What the card says and where everything is, as of the last look at the page. */
interface Scene {
  text: string;
  task?: string;
  note?: string;
  offer?: Found['offer'];
  ring: Box | null;
  spot: Spot;
}

/** How far the current step has come. */
interface Progress {
  at: number;
  /** Its view has been in front. */
  arrived: boolean;
  before: string | null;
  scrolledTo: Element | null;
}

const NOWHERE: Scene = { text: '', ring: null, spot: { left: 0, top: 0 } };
/** From here on the inspector is a sheet as well. */
const NARROW = 650;
const MARGIN = 4;

/**
 * A card next to the real controls. It watches the page for tasks done by hand, and by itself
 * it only changes which view is in front.
 */
export function Tour({ front, go, onExit }: Props) {
  const [at, setAt] = useState(0);
  const [done, setDone] = useState<ReadonlySet<string>>(new Set());
  const [scene, setScene] = useState(NOWHERE);
  const card = useRef<HTMLDivElement>(null);
  const progress = useRef<Progress | null>(null);
  const step = STEPS[at];
  const last = at === STEPS.length - 1;

  function look() {
    if (progress.current?.at !== at)
      progress.current = { at, arrived: false, before: null, scrolledTo: null };
    const now = progress.current;
    const view = viewInFront(front);
    const here = !step.view || view === step.view;

    if (here) now.arrived = true;
    // Whoever opens the next view by hand is already there.
    else if (now.arrived && view === STEPS[at + 1]?.view) return setAt(at + 1);

    const seen = here ? (step.watch?.() ?? null) : null;
    if (seen !== null) {
      now.before ??= seen;
      if (step.done?.(seen, now.before)) {
        if (!done.has(step.id)) setDone(new Set(done).add(step.id));
        if (step.leads && seen !== now.before) return setAt(at + 1);
      }
    }
    const next = arrange(view, here, now);
    setScene((old) => (JSON.stringify(next) === JSON.stringify(old) ? old : next));
  }

  function arrange(view: View, here: boolean, now: Progress): Scene {
    let found: Found = {};
    if (here) found = step.find();
    // The way there takes a moment, which is no reason to offer it.
    else if (step.view && now.arrived)
      found = { note: 'This part is ' + PLACES[step.view].name + '.', offer: step.view };

    const targets = (found.target ?? []).filter((element) => element !== null);
    const first = targets[0] ?? null;
    if (front && first && now.scrolledTo !== first) {
      now.scrolledTo = first;
      first.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
    follow(first);

    const boxes = targets.map(visibleBox).filter((box) => box !== null);
    const target = union(boxes);
    const panel = view === 'map' ? find('#panel') : null;
    return {
      text: step.text(),
      task: step.task?.(),
      note: found.note,
      offer: found.offer,
      ring: target && frame(target),
      spot: place({
        target: found.around ? found.around.getBoundingClientRect() : target,
        card: {
          width: card.current!.offsetWidth,
          height: card.current!.offsetHeight,
        },
        screen: { width: innerWidth, height: innerHeight },
        area: openArea(view),
        avoid: panel?.getBoundingClientRect(),
        sheet: innerWidth <= NARROW,
      }),
    };
  }

  const follow = usePageChanges(look);
  // After every render, since a new text changes the height of the card.
  useLayoutEffect(look);
  useEffect(() => card.current?.focus({ preventScroll: true }), []);
  useEscape(onExit);

  function visit(view: View) {
    const { app, address } = PLACES[view];
    // Inside the same window the view follows the fragment, as it does for a link.
    if (app && app === front) location.hash = address.split('#')[1] ?? '';
    else go(app, address);
  }
  function move(to: number) {
    const { view } = STEPS[to];
    setAt(to);
    if (view && view !== viewInFront(front)) visit(view);
  }
  function take(offer: NonNullable<Found['offer']>) {
    // The button goes away with the reason for it.
    card.current?.focus({ preventScroll: true });
    if (offer === 'session') void openSomeone();
    else visit(offer);
  }

  const { left, top } = scene.spot;
  const isDone = done.has(step.id);
  const hint = scene.note ?? (isDone ? '' : scene.task);
  return (
    <>
      {/* The key lets it pulse again for every step. */}
      {scene.ring && (
        <div key={step.id} className={css.ring} style={scene.ring} data-tour-ring />
      )}
      <div
        ref={card}
        role="dialog"
        aria-label="Tour of the city"
        aria-describedby="tour-text"
        tabIndex={-1}
        className={ui.window + ' ' + css.card}
        style={{ left, top }}
      >
        <TitleBar title="Tour of the city" />
        <div className={css.body}>
          <div id="tour-text" role="status">
            <small>
              Step {at + 1} of {STEPS.length}
            </small>
            <h2>{step.title}</h2>
            <p>{scene.text}</p>
            {isDone && <p className={css.done}>✓ Done</p>}
            {hint && <p className={css.hint}>{hint}</p>}
          </div>
          {scene.offer && (
            <button
              type="button"
              className={ui.button}
              onClick={() => scene.offer && take(scene.offer)}
            >
              Take me there
            </button>
          )}
          <div className={css.buttons}>
            <button type="button" className={ui.button} onClick={onExit}>
              Exit
            </button>
            {/* Not `disabled`, which would drop the focus on the way back to the first step. */}
            <button
              type="button"
              className={ui.button}
              aria-disabled={!at}
              onClick={() => at && move(at - 1)}
            >
              Back
            </button>
            <button
              type="button"
              className={ui.button + ' ' + css.next}
              onClick={() => (last ? onExit() : move(at + 1))}
            >
              {last ? 'Finish' : 'Next'}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

/** Leaves some air around the control and stays on the screen. */
function frame({ left, top, width, height }: Box): Box {
  const x = Math.max(0, left - MARGIN);
  const y = Math.max(0, top - MARGIN);
  return {
    left: x,
    top: y,
    width: Math.min(innerWidth, left + width + MARGIN) - x,
    height: Math.min(innerHeight, top + height + MARGIN) - y,
  };
}

/** Opens a conversation by its address, whoever needs the mayor first. Reads only. */
async function openSomeone() {
  const snapshot = await fetchSnapshot(false).catch(() => null);
  // A window may have come to the front in the meantime.
  if (!snapshot || find('section[data-minimized="false"]')) return;
  const sessions = toViews(snapshot, readPreferences(), Date.now());
  const someone = sessions.find(needsYou) ?? sessions.find(isOpen);
  if (someone) location.hash = encodeURIComponent(someone.id);
}

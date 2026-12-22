import ui from '../ui/ui.module.css';
import css from './District.module.css';
import type { DistrictRenderer } from './renderer/renderer.ts';
import { COMPASS } from './scene/view.ts';

/** View buttons in the order of a compass, with the camera stop each one stands for. */
export const VIEWS = [0, 3, 2, 1];

export interface Choice {
  /** District index. */
  i: number;
  name: string;
  buildings: number;
}

interface Props {
  choices: Choice[];
  chosen: number | null;
  /** Shown while there is nothing to choose. */
  placeholder: string;
  onChoose(i: number): void;
  /** Null until the 3D view has loaded, and after it failed. */
  renderer: DistrictRenderer | null;
  /** The camera stop in view. */
  stop: number;
  /** Text of the button for the next session that needs you. */
  next: string;
  hasNext: boolean;
  onNext(): void;
}

export function Toolbar({
  choices,
  chosen,
  placeholder,
  onChoose,
  renderer,
  stop,
  next,
  hasNext,
  onNext,
}: Props) {
  const button = (text: string, label: string, keys: string, action: () => void) => (
    <button
      type="button"
      className={ui.button}
      aria-label={label}
      title={label + ' (' + keys + ')'}
      disabled={!renderer}
      onClick={action}
    >
      {text}
    </button>
  );

  return (
    <div className={ui.toolbar}>
      <select
        className={ui.field}
        aria-label="District"
        value={chosen ?? ''}
        disabled={!choices.length}
        onChange={(e) => onChoose(Number(e.target.value))}
      >
        {!choices.length && <option value={chosen ?? ''}>{placeholder}</option>}
        {choices.map(({ i, name, buildings }) => (
          <option key={i} value={i}>
            {name} · {buildings}
          </option>
        ))}
      </select>

      <div role="group" aria-label="View" className={css.group}>
        {button('⟲', 'Turn left', 'Q', () => renderer?.rotate(-1))}
        {VIEWS.map((view) => (
          <button
            key={view}
            type="button"
            className={ui.button}
            aria-label={COMPASS[view] + ' at the top'}
            aria-pressed={stop === view}
            disabled={!renderer}
            onClick={() => renderer?.face(view)}
          >
            {COMPASS[view][0]}
          </button>
        ))}
        {button('⟳', 'Turn right', 'E', () => renderer?.rotate(1))}
      </div>

      <div role="group" aria-label="Zoom" className={css.group}>
        {button('−', 'Zoom out', '-', () => renderer?.zoom(1 / 1.3))}
        {button('+', 'Zoom in', '+', () => renderer?.zoom(1.3))}
        {button('Overview', 'Overview', '0', () => renderer?.reset())}
      </div>

      <button
        type="button"
        className={ui.button}
        title="Next session that needs you (N)"
        disabled={!hasNext}
        onClick={onNext}
      >
        {next}
      </button>
    </div>
  );
}

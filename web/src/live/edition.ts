import { createVoice } from '../voice/controller.ts';
import worklet from '../voice/microphone.worklet.ts?worker&url';
import '../voice/voice.css';

/**
 * What sets the local app apart from the public demo. `npm run build:pages` replaces this
 * module with `demo/edition.ts`, and `api.ts` next to it with `demo/api.ts`.
 */

/** Constant in each build, so the bundler drops the branch that does not apply. */
export const PUBLIC_DEMO: boolean = false;

/** Snoozes and dismissals in browser storage. Each edition has a key of its own. */
export const PREFERENCES_KEY = 'mayor-exe-observer-v1';

export const voice =
  typeof document !== 'undefined' && document.documentElement.hasAttribute('data-voice')
    ? createVoice(worklet)
    : undefined;

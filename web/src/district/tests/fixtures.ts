import { describe as describeScene } from '../scene/scene.ts';
// Shared by the tests of this folder. Not imported by the page.
import type { SessionState } from '../../../../shared/contracts.ts';
import type { SessionView } from '../../../../shared/sessions.ts';

const STATES: SessionState[] = ['running', 'waiting', 'quiet', 'decide', 'failed'];
/** Spread over all styles, both providers and every open state. */
export function session(k: number, change: Partial<SessionView> = {}): SessionView {
  const thread =
    '00000000-0000-4000-8000-' + (k * 7919 + 1).toString(16).padStart(12, '0');
  const provider = k % 2 ? 'Claude' : 'Codex';
  return {
    id: provider + ':' + thread,
    thread,
    provider,
    i: 0,
    cwd: '/work/app',
    text: 'Task ' + k,
    state: STATES[k % STATES.length],
    reason: '',
    event: '',
    at: 1000,
    project: 'Harbor',
    label: 'app · ' + thread.slice(-5),
    hidden: false,
    ...(k % 4 === 0 && { background: [{ id: 'c' + k, name: 'child', at: 1000 }] }),
    ...change,
  };
}
export const crew = (count: number) =>
  Array.from({ length: count }, (_, k) => session(k));

export const districtScene = (count: number, i = 0) =>
  describeScene(
    i,
    crew(count).map((t) => ({ ...t, i })),
    new Map(),
  ).scene;

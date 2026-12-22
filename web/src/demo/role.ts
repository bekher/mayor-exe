// How the public city's sessions are written down. The sessions themselves are in `cast/`.
import type { Script, Step, Task } from '../../../shared/demo/logs.ts';

/** One visit to the city, in minutes. After that, the next one starts from the beginning. */
export const LIFETIME = 180;

/** A background agent. It shows activity from `from` until `until`, minutes into the visit. */
export interface Errand extends Task {
  from?: number;
  until?: number;
}

/**
 * A session with a past and a future. `steps` count minutes back from the start of the
 * visit like in every demo, and `beats` count minutes from there on.
 */
export interface Role extends Script {
  beats?: Step[];
  /** When it works: a tool call every few seconds, now and then one of its `notes`. */
  shifts?: [from: number, until: number][];
  /** `{n}` is a number that grows over time. */
  notes?: string[];
  /** What it answers the mayor, in turn. Each one is introduced as scripted. */
  answers?: string[];
  tasks?: Errand[];
}

/** Several tool calls in a row, the first one `ago` minutes back. */
export const tools = (ago: number, ...names: string[]): Step[] =>
  names.map((name, i) => ['tool', ago - i * 0.2, name]);

/** A job that a schedule starts again and again, so that there is always news. */
export function rounds(job: {
  from: number;
  every: number;
  lasts: number;
  ask: string;
  reports: string[];
}): Required<Pick<Role, 'beats' | 'shifts'>> {
  const beats: Step[] = [];
  const shifts: [number, number][] = [];
  for (let at = job.from, i = 0; at < LIFETIME; at += job.every, i++) {
    const end = at + job.lasts;
    beats.push(['user', at, job.ask], ['end', end, job.reports[i % job.reports.length]]);
    shifts.push([at + 0.1, end - 0.1]);
  }
  return { beats, shifts };
}

// What a visit leaves in the browser: when it started, the last check-in, and what the mayor
// typed. Nothing else is stored, and nothing leaves the browser.
import { LIFETIME } from './role.ts';
import { isSession, type Reply } from './world.ts';

/** Shared by all tabs, so they show the same city. */
export const VISIT_KEY = 'mayor-exe-public-demo-v1';
/** Typed text stays in its own tab and is gone when the tab closes. */
export const REPLIES_KEY = 'mayor-exe-public-demo-replies-v1';
export const MAX_REPLIES = 40;
export const MAX_LENGTH = 8000;

const minute = 60000;
/** The mayor last checked in eight hours before the visit. */
const away = 480 * minute;

export interface Visit {
  epoch: number;
  checkpoint: number;
}

/** One stored value. When storage is blocked or full, it lives as long as the page. */
function slot(storage: () => Storage, key: string) {
  let kept: string | null = null;
  return {
    read(): unknown {
      try {
        return JSON.parse(kept ?? storage().getItem(key) ?? 'null');
      } catch {
        return null;
      }
    },
    write(value: unknown) {
      const text = JSON.stringify(value);
      try {
        storage().setItem(key, text);
        kept = null;
      } catch {
        kept = text;
      }
    },
  };
}
const visits = slot(() => localStorage, VISIT_KEY);
const typed = slot(() => sessionStorage, REPLIES_KEY);

/** Stored values can be edited or come from another version, so nothing about them is certain. */
const fields = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? { ...value } : {};
const isTime = (value: unknown, from: number, to: number): value is number =>
  Number.isSafeInteger(value) && Number(value) >= from && Number(value) <= to;

/** The current visit. The first call starts one, and so does the first after three hours. */
export function currentVisit(now: number): Visit {
  const { epoch, checkpoint } = fields(visits.read());
  if (isTime(epoch, now - LIFETIME * minute, now)) {
    const initial = epoch - away;
    return { epoch, checkpoint: isTime(checkpoint, initial, now) ? checkpoint : initial };
  }
  const visit = { epoch: now, checkpoint: now - away };
  visits.write(visit);
  return visit;
}

/** Moves the check-in forward, never back and never past now. Returns where it stands. */
export function moveCheckpoint(at: number, now: number) {
  const { epoch, checkpoint } = currentVisit(now);
  const next = Math.max(checkpoint, Math.min(Math.floor(at), now));
  visits.write({ epoch, checkpoint: next });
  return next;
}

/** The replies of this visit, oldest first. */
export function readReplies(epoch: number, now: number): Reply[] {
  const stored = fields(typed.read());
  if (stored.epoch !== epoch || !Array.isArray(stored.replies)) return [];
  return stored.replies
    .slice(-MAX_REPLIES)
    .flatMap((value: unknown): Reply[] => {
      const { session, at, text } = fields(value);
      return typeof session === 'string' &&
        isSession(session) &&
        isTime(at, epoch, now) &&
        isMessage(text)
        ? [{ session, at, text }]
        : [];
    })
    .sort((a, b) => a.at - b.at);
}

export function addReply(epoch: number, reply: Reply) {
  const replies = [...readReplies(epoch, reply.at), reply].slice(-MAX_REPLIES);
  typed.write({ epoch, replies });
}

export const isMessage = (text: unknown): text is string =>
  typeof text === 'string' &&
  !!text.trim() &&
  text.length <= MAX_LENGTH &&
  !text.includes('\0');

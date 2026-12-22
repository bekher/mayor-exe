/**
 * Stands in for `live/api.ts` in the public demo. Same functions, same answers, but the city
 * behind them is fictional and lives in this page. Nothing is requested or sent.
 */
import type { ProviderInfo, Snapshot } from '../../../shared/contracts.ts';
import { remoteOf } from '../../../shared/demo/logs.ts';
import { matchPulls, repoName } from '../../../shared/logs/pulls.ts';
import { journalAt } from './journal.ts';
import { pullsAt } from './pulls.ts';
import {
  addReply,
  currentVisit,
  isMessage,
  moveCheckpoint,
  readReplies,
} from './store.ts';
import { DISTRICTS, historyOf, isSession, observeCity, type Moment } from './world.ts';

type Live = typeof import('../live/api.ts');

function present(): Moment & { checkpoint: number } {
  const now = Date.now();
  const { epoch, checkpoint } = currentVisit(now);
  return { epoch, now, checkpoint, replies: readReplies(epoch, now) };
}

const providers: ProviderInfo[] = [
  {
    provider: 'Codex',
    available: true,
    capabilities: { history: true, reply: true, childTasks: false },
  },
  {
    provider: 'Claude',
    available: true,
    capabilities: { history: true, reply: true, childTasks: true },
  },
];

export const fetchSnapshot: Live['fetchSnapshot'] = async (pulls) => {
  const moment = present();
  const city = observeCity(moment);
  const snapshot: Snapshot = {
    version: 1,
    scannedAt: moment.now,
    sessions: city.map(({ session }) => session),
    warnings: [],
    districts: DISTRICTS,
    providers,
    demo: true,
  };
  if (!pulls) return snapshot;
  const { open, status } = pullsAt(moment.epoch, moment.now);
  return {
    ...snapshot,
    sessions: city.map(({ session, signals }) => ({
      ...session,
      pulls: matchPulls(open, signals, signals.repo ?? repoName(remoteOf(session.cwd))),
    })),
    pullStatus: status,
  };
};

export const fetchHistory: Live['fetchHistory'] = async (id) => {
  const history = historyOf(id, present());
  if (!history) throw Error('No such session: ' + id);
  return history;
};

export const fetchJournal: Live['fetchJournal'] = async () => {
  const moment = present();
  const pulls = pullsAt(moment.epoch, moment.now);
  return journalAt(moment.now, moment.checkpoint, observeCity(moment), pulls);
};

export const saveCheckpoint: Live['saveCheckpoint'] = async (at) => {
  if (!Number.isFinite(at) || at < 0) throw Error('Invalid check-in time');
  return { checkpoint: moveCheckpoint(at, Date.now()) };
};

/** Nobody receives it. It only appears in the story of that session, in this tab. */
export const sendReply: Live['sendReply'] = async ({ id, message }) => {
  if (!isMessage(message) || !isSession(id)) return 'invalid';
  const { epoch, now } = present();
  addReply(epoch, { session: id, at: now, text: message.trim() });
  return 'simulated';
};

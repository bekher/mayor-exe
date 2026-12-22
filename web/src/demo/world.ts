/**
 * The public city as a pure function of when the visit started, what time it is and what the
 * mayor wrote. There are no timers and no stored progress, so a reload, another tab and a
 * minimized window all see the same city. Fictional records go through the same reducers as
 * the logs of real agents.
 */
import type { ChildTask, District, History, Session } from '../../../shared/contracts.ts';
import { codexMeta, row, sessionId, threadId } from '../../../shared/demo/logs.ts';
import type { Step } from '../../../shared/demo/logs.ts';
import {
  remember,
  renderHistory,
  type Conversation,
} from '../../../shared/logs/conversation.ts';
import {
  UNTITLED,
  claude,
  codex,
  settle,
  splitTasks,
  type Mark,
  type Progress,
} from '../../../shared/logs/progress.ts';
import { notePulls, type Signals } from '../../../shared/logs/pulls.ts';
import type { LogRow } from '../../../shared/logs/records.ts';
import { coast } from './cast/coast.ts';
import { hills } from './cast/hills.ts';
import { town } from './cast/town.ts';
import type { Errand, Role } from './role.ts';

export interface Reply {
  session: string;
  at: number;
  text: string;
}
export interface Moment {
  /** When the visit started. */
  epoch: number;
  now: number;
  replies: Reply[];
}
/** A record of a session. `routine` ones only matter while they are the latest. */
interface Line {
  at: number;
  step: Step;
  routine?: boolean;
}
export interface Observed {
  session: Session;
  signals: Signals;
  marks: Mark[];
}

export const DISTRICTS: District[] = [
  'Lighthouse',
  'Bakery',
  'Observatory',
  'Garden',
  'Railway',
  'Library',
  'Market',
  'Harbor',
].map((name) => ({ name, monitored: true }));

const idOf = ({ provider, n }: Role) => sessionId(provider, n);
const roles = new Map([...hills, ...coast, ...town].map((role) => [idOf(role), role]));
export const isSession = (id: string) => roles.has(id);

const second = 1000;
const minute = 60 * second;
/** Time between two routine records, before the noise. */
const pace = 20 * second;
/** One routine record in this many is a message. */
const talk = 9;

const TOOLS = {
  Codex: ['shell', 'apply_patch', 'shell', 'read_file', 'shell', 'update_plan'],
  Claude: ['Read', 'Edit', 'Bash', 'Grep', 'Edit', 'Bash', 'TodoWrite'],
};
const NOTES = [
  'Still on it. Nothing surprising so far.',
  'The first check passes. Looking at the edge cases.',
  'Cleaning up before I report back.',
];
const ANSWERS = ['No agent has read your message, but the work goes on as if one had.'];
const CLOSINGS = [
  'That part is finished. Write again if you like, the script has a little more to say.',
  'Done, as far as a scripted session can be. Everything is where you left it.',
  'Finished. All checks pass, which is easy without any.',
];

/** The same number between 0 and 1 for the same input. */
function noise(a: number, b: number) {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 1, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32;
}
const pick = <T>(list: T[], i: number) => list[i % list.length];
/** Routine activity follows a grid that starts with the visit, each agent at its own offset. */
const tick = (epoch: number, seed: number, i: number) =>
  epoch +
  Math.floor((i + noise(seed, -1)) * pace) +
  Math.floor(noise(seed, i) * 10 * second);
/** The last tick that can lie before a time. The real one is at most two earlier. */
const slotAt = (epoch: number, time: number) => Math.floor((time - epoch) / pace);

/** Tool calls and short messages between two times. */
function routine(role: Role, from: number, until: number, epoch: number) {
  const lines: Line[] = [];
  const { provider, n } = role;
  const notes = role.notes ?? NOTES;
  for (let i = Math.max(0, slotAt(epoch, from) - 2); ; i++) {
    const at = tick(epoch, n, i);
    if (at >= until) return lines;
    if (at < from) continue;
    const round = Math.floor(i / talk);
    const step: Step =
      i % talk === n % talk
        ? [
            'say',
            0,
            pick(notes, round + n).replace('{n}', String(round * 7 + (n % 40) + 12)),
          ]
        : ['tool', 0, pick(TOOLS[provider], Math.floor(noise(n + 7, i) * 60))];
    lines.push({ at, step, routine: true });
  }
}

/** What follows a message of the mayor: it is noticed, answered, worked on and finished. */
function response(
  role: Role,
  { at, text }: Reply,
  count: number,
  moment: Moment,
): Line[] {
  const answers = role.answers ?? ANSWERS;
  const names = TOOLS[role.provider];
  const end = at + 210 * second + Math.floor(noise(role.n, count) * minute);
  // Logs of Claude Code start its own notes with "<", and the readers skip those. Markdown
  // shows the escaped character as it was typed.
  const message = text.replace(/^</, '\\<');
  return [
    { at, step: ['user', 0, message] },
    { at: at + 3 * second, step: ['tool', 0, names[0]] },
    { at: at + 5 * second, step: ['tool', 0, names[3]] },
    {
      at: at + 8 * second,
      step: ['say', 0, 'Scripted demo reply. ' + pick(answers, count)],
    },
    ...routine(role, at + 12 * second, Math.min(end, moment.now + 1), moment.epoch),
    { at: end, step: ['end', 0, pick(CLOSINGS, role.n + count)] },
  ];
}

/** All records of a session until now, in order. A reply replaces what the script had next. */
function linesOf(role: Role, moment: Moment): Line[] {
  const { epoch, now } = moment;
  const at = (minutes: number) => epoch + Math.round(minutes * minute);
  let lines: Line[] = [
    ...role.steps.map((step): Line => ({ at: at(-step[1]), step })),
    ...[
      ...(role.beats ?? []).map((step): Line => ({ at: at(step[1]), step })),
      ...(role.shifts ?? []).flatMap(([from, until]) =>
        routine(role, at(from), Math.min(at(until), now + 1), epoch),
      ),
    ].sort((a, b) => a.at - b.at),
  ];
  const own = moment.replies.filter((reply) => reply.session === idOf(role));
  for (const [count, reply] of own.entries())
    lines = [
      ...lines.filter((line) => line.at <= reply.at),
      ...response(role, reply, count, moment),
    ];
  return lines.filter((line) => line.at <= now);
}

/** The records as they would stand in the log of a session. */
const rowsOf = (role: Role, lines: Line[]): LogRow[] => [
  ...(role.provider === 'Codex' ? [codexMeta(role)] : []),
  ...lines.map(({ at, step: [kind, , text] }) => row(role, [kind, 0, text], at)),
];

/** Background agents that have not reported their end by now. */
function tasksOf(role: Role, { epoch, now }: Moment): ChildTask[] {
  return (role.tasks ?? []).flatMap((task: Errand, i): ChildTask[] => {
    const { agent, name, ago, tool, active, from = 0, until = Infinity } = task;
    const start = epoch + from * minute;
    if (now < start || now >= epoch + until * minute) return [];
    let at = start - ago * minute;
    let last = tool;
    if (active) {
      const seed = role.n * 10 + i;
      let step = slotAt(epoch, now);
      while (step >= 0 && tick(epoch, seed, step) > now) step--;
      if (step >= 0 && tick(epoch, seed, step) > start) {
        at = tick(epoch, seed, step);
        last = noise(seed, step + 1) < 0.6 ? tool : pick(TOOLS.Claude, step);
      }
    }
    return [{ id: agent, name, at, tool: last }];
  });
}

function observe(role: Role, moment: Moment): Observed {
  const { provider, n, cwd, title } = role;
  const lines = linesOf(role, moment);
  const progress: Progress = {};
  const signals: Signals = {};
  const marks: Mark[] = [];
  // Routine records leave nothing behind except the latest state, so a long visit costs no
  // more than a short one.
  const telling = lines.filter((line, i) => !line.routine || i === lines.length - 1);
  for (const record of rowsOf(role, telling)) {
    notePulls(signals, record);
    (provider === 'Codex' ? codex : claude)(progress, record);
    if (progress.mark) marks.push(progress.mark);
  }
  const { background, quietTasks } = splitTasks(tasksOf(role, moment), moment.now);
  const place = cwd.split('/')[2];
  const session: Session = {
    ...settle(progress, background, moment.now),
    id: idOf(role),
    thread: threadId(provider, n),
    provider,
    i: DISTRICTS.findIndex(({ name }) => name.toLowerCase() === place),
    cwd,
    text: title || UNTITLED,
    event: progress.event || 'No turn recorded',
    revision: lines.length,
    background,
    quietTasks,
  };
  return { session, signals, marks };
}

/** Every session of the city, latest signal first. */
export const observeCity = (moment: Moment): Observed[] =>
  [...roles.values()]
    .map((role) => observe(role, moment))
    .sort((a, b) => b.session.at - a.session.at);

/** The recent conversation of one session, or undefined when there is no such session. */
export function historyOf(id: string, moment: Moment): History | undefined {
  const role = roles.get(id);
  if (!role) return;
  const conversation: Conversation = { provider: role.provider };
  for (const record of rowsOf(role, linesOf(role, moment)))
    remember(conversation, record);
  return renderHistory({
    entries: conversation.entries ?? [],
    earlier: !!conversation.earlier,
  });
}

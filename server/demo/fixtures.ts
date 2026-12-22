// Writes the fictional sessions as provider logs, for the demo and for tests.
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cast } from '../../shared/demo/cast.ts';
import {
  codexMeta,
  row,
  threadId,
  type Script,
  type Step,
} from '../../shared/demo/logs.ts';
import { settings } from '../config.ts';

/**
 * Extra sessions: `agents` in every project, or `active` working ones in the Railway
 * project, which has no others.
 */
export interface Crowd {
  agents?: number;
  active?: number;
}

/** GitHub is on, because these pull requests are fictional too. */
export const demoConfig = () => ({
  ...settings(
    JSON.stringify([
      ['Lighthouse', '/demo/lighthouse'],
      ['Bakery', '/demo/bakery'],
      ['Observatory', '/demo/observatory'],
      ['Garden', '/demo/garden'],
      ['Railway', '/demo/railway'],
      ['Library'],
      ['Market'],
      ['Harbor'],
    ]),
    '/demo',
  ),
  github: true,
});

/** Stands in for `git config --get remote.origin.url`. */
export const demoOrigin = async (cwd: string) =>
  'git@github.com:example-org/' + cwd.split('/')[2] + '.git';

const places = ['lighthouse', 'bakery', 'observatory', 'garden', 'railway'];
const jobs = [
  'Check the timetable',
  'Sort the archive',
  'Redraw the map',
  'Test the signals',
  'Simplify the settings',
  'Translate the signs',
  'Count the visitors',
];
const mix = [
  'working',
  'finished',
  'working',
  'question',
  'working',
  'quiet',
  'working',
  'stopped',
];
/** Extra sessions in a fixed mix of states, half of them working. */
function extra(
  i: number,
  kind = mix[i % mix.length],
  place = places[i % places.length],
): Script {
  const steps: Step[] = [
    [
      'user',
      90 + (i % 30),
      'Please start with ' + jobs[i % jobs.length].toLowerCase() + '.',
    ],
  ];
  if (kind === 'working')
    steps.push(['say', 9, 'Halfway through.'], ['tool', 1 + (i % 5), 'shell']);
  if (kind === 'finished') steps.push(['end', 15 + i, 'Done. The checks pass.']);
  if (kind === 'question')
    steps.push([
      'end',
      5 + (i % 40),
      'There are two ways to do this. Should I continue?',
    ]);
  if (kind === 'quiet') steps.push(['tool', 15 + (i % 60), 'shell']);
  if (kind === 'stopped')
    steps.push(
      ['tool', 80, 'shell'],
      ['error', 70 - (i % 40), 'The provider is over capacity.'],
    );
  return {
    provider: i % 2 ? 'Claude' : 'Codex',
    n: 1000 + i,
    cwd: '/demo/' + place,
    title: jobs[i % jobs.length] + ' ' + (i + 1),
    steps,
    active: kind === 'working',
  };
}

const lines = (rows: unknown[]) =>
  rows.map((value) => JSON.stringify(value) + '\n').join('');

/**
 * Write synthetic provider logs below `home`, an empty temporary directory: twelve
 * sessions, plus the crowd. `advance` adds progress to the working sessions and tasks.
 */
export function writeLogs(
  home: string,
  { now, agents = 0, active: busy = 0 }: Crowd & { now: number },
) {
  const codex = join(home, '.codex/sessions/2026/01/01');
  for (const dir of [
    codex,
    join(home, '.claude/sessions'),
    join(home, '.claude/projects'),
  ])
    mkdirSync(dir, { recursive: true });
  const workers: ((now: number, tool: string) => void)[] = [];
  const titles = [];
  const crowd = busy
    ? Array.from({ length: busy }, (_, i) => extra(i, 'working', 'railway'))
    : Array.from({ length: agents }, (_, i) => extra(i));
  for (const script of [...cast, ...crowd]) {
    const { provider, n, cwd, title, steps, tasks = [], active } = script;
    const id = threadId(provider, n);
    const rows: unknown[] = steps.map((step) => row(script, step, now));
    let file = join(codex, 'rollout-' + id + '.jsonl');
    if (provider === 'Codex') {
      titles.push({ id, thread_name: title });
      rows.unshift(codexMeta(script));
    } else {
      const dir = join(home, '.claude/projects', cwd.replace(/[^a-z0-9]/gi, '-'));
      mkdirSync(dir, { recursive: true });
      file = join(dir, id + '.jsonl');
      rows.push({ type: 'ai-title', sessionId: id, aiTitle: title });
    }
    writeFileSync(file, lines(rows));
    if (active)
      workers.push((at, tool) =>
        appendFileSync(file, lines([row(script, ['tool', 0, tool], at)])),
      );
    for (const task of tasks) {
      const dir = join(file.slice(0, -6), 'subagents');
      const log = join(dir, 'agent-' + task.agent + '.jsonl');
      const progress = (ago: number, at: number) =>
        lines([
          {
            ...row(script, ['tool', ago, task.tool], at),
            agentId: task.agent,
            isSidechain: true,
          },
        ]);
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        join(dir, 'agent-' + task.agent + '.meta.json'),
        JSON.stringify({ description: task.name, requestShape: 'background' }),
      );
      writeFileSync(log, progress(task.ago, now));
      if (task.active) workers.push((at) => appendFileSync(log, progress(0, at)));
    }
  }
  writeFileSync(join(home, '.codex/session_index.jsonl'), lines(titles));
  let turn = 0;
  return {
    advance(at: number) {
      const tool = ['shell', 'apply_patch', 'read_file'][turn++ % 3];
      for (const work of workers) work(at, tool);
    },
  };
}

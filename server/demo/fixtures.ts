// Fictional provider logs and pull requests, for the demo and for tests.
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Provider } from '../../shared/contracts.ts';
import { settings } from '../config.ts';
import type { PullMatch } from '../pulls.ts';

/** One log record: what happened, minutes ago, and its text, tool name or URL. */
type Step = [
  'user' | 'say' | 'end' | 'tool' | 'toolError' | 'approval' | 'error' | 'abort' | 'pr',
  number,
  string?,
];
interface Task {
  agent: string;
  name: string;
  ago: number;
  tool: string;
  active: boolean;
}
interface Script {
  provider: Provider;
  n: number;
  cwd: string;
  title: string;
  branch?: string;
  steps: Step[];
  tasks?: Task[];
  active?: boolean;
}
/**
 * Extra sessions: `agents` in every project, or `active` working ones in the Railway
 * project, which has no others.
 */
export interface Crowd {
  agents?: number;
  active?: number;
}

const minute = 60000;
const org = 'https://github.com/example-org/';
export const LIGHTHOUSE_PR = org + 'lighthouse/pull/42';
export const DRAFT_PR = org + 'lighthouse/pull/45';
export const CHANGES_PR = org + 'bakery/pull/18';
export const REVIEW_PR = org + 'observatory/pull/7';
export const CLOSED_PR = org + 'bakery/pull/11';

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

export const threadId = (provider: Provider, n: number) =>
  (provider === 'Codex' ? 'c0de0000' : 'c1a0de00') +
  '-0000-4000-8000-' +
  n.toString(16).padStart(12, '0');

/** Stands in for `git config --get remote.origin.url`. */
export const demoOrigin = async (cwd: string) =>
  'git@github.com:example-org/' + cwd.split('/')[2] + '.git';

const node = (
  url: string,
  branch: string,
  title: string,
  review: string | null,
  updatedAt: number,
  isDraft = false,
) => ({
  url,
  title,
  isDraft,
  reviewDecision: review,
  // Before every briefing window, so the demo reports no opened PR.
  createdAt: '2026-01-02T09:00:00Z',
  updatedAt: new Date(updatedAt).toISOString(),
  headRefName: branch,
  headRepository: {
    nameWithOwner: url.split('/').slice(3, 5).join('/'),
    defaultBranchRef: { name: 'main' },
  },
});

/** The GitHub answer now: one PR shared by two sessions, and a second draft on one of them. */
export const demoPulls = (now: number) => ({
  id: 'demo',
  pageInfo: { hasNextPage: false },
  nodes: [
    node(
      LIGHTHOUSE_PR,
      'lamp/dawn-dimmer',
      'Dim the lamp gradually at dawn',
      'APPROVED',
      now - 25 * minute,
    ),
    node(
      DRAFT_PR,
      'lamp/fog-schedule',
      'Draft a fog schedule for the horn',
      null,
      now - 70 * minute,
      true,
    ),
    node(
      CHANGES_PR,
      'oven/preheat',
      'Preheat ovens from the weekly plan',
      'CHANGES_REQUESTED',
      now - 180 * minute,
    ),
    node(
      REVIEW_PR,
      'charts/long-exposure',
      'Combine long-exposure frames into one night chart, keep the original timestamps for every frame, ' +
        'explain rejected frames in plain language, and fall back to the previous chart whenever cloud cover hides more than half of the visible sky',
      'REVIEW_REQUIRED',
      now - 300 * minute,
    ),
  ],
});

/** The same account eight hours ago: one PR still open and one not yet reviewed. */
export function earlierPulls(now: number) {
  const page = demoPulls(now - 480 * minute);
  return {
    ...page,
    nodes: [
      ...page.nodes.map((pr) =>
        pr.url === CHANGES_PR ? { ...pr, reviewDecision: 'REVIEW_REQUIRED' } : pr,
      ),
      node(
        CLOSED_PR,
        'recipes/units',
        'Show recipe weights in grams',
        'APPROVED',
        now - 600 * minute,
      ),
    ],
  };
}

/** The bakery sessions those two belong to. */
export const earlierMatches: PullMatch[] = [
  {
    url: CHANGES_PR,
    session: 'Claude-' + threadId('Claude', 11),
    provider: 'Claude',
    cwd: '/demo/bakery',
  },
  {
    url: CLOSED_PR,
    session: 'Codex-' + threadId('Codex', 5),
    provider: 'Codex',
    cwd: '/demo/bakery',
  },
];

const report = `The new schedule preheats **three ovens** instead of five.

| Oven | Before | After |
|:-----|-------:|------:|
| Stone | 55 min | 40 min |
| Deck | 40 min | 30 min |
| Proofing | 25 min | 25 min |

What changed:

1. Ovens start in order of their first batch.
2. An unused oven stays off.
   - The weekly plan decides which one.
3. A late plan keeps the previous times.

\`\`\`js
const start = firstBatch - preheat(oven)
if (start < now) warn(\`\${oven.name} starts late\`)
\`\`\`

The review asked for a test with an empty plan. It is not written yet.`;

const cast: Script[] = [
  {
    provider: 'Codex',
    n: 1,
    cwd: '/demo/lighthouse/worktrees/dimmer',
    title: 'Dim the lamp at dawn',
    branch: 'lamp/dawn-dimmer',
    active: true,
    steps: [
      ['user', 34, 'The lamp should fade out at dawn instead of switching off.'],
      ['tool', 33, 'shell'],
      ['tool', 31, 'shell'],
      [
        'say',
        22,
        'The fade now follows the sunrise table. I am checking cloudy mornings.',
      ],
      ['tool', 4, 'apply_patch'],
      ['tool', 2, 'shell'],
    ],
  },
  {
    provider: 'Claude',
    n: 2,
    cwd: '/demo/lighthouse',
    title: 'Review the dawn dimmer and plan fog signals',
    branch: 'main',
    active: true,
    steps: [
      ['user', 52, 'Check the dimmer PR, then sketch the fog schedule.'],
      ['tool', 50, 'Read'],
      ['pr', 48, LIGHTHOUSE_PR],
      ['toolError', 45],
      [
        'say',
        30,
        'The dimmer looks right. I opened a draft for the fog schedule: ' + DRAFT_PR,
      ],
      ['tool', 3, 'Edit'],
      ['tool', 1, 'Bash'],
    ],
  },
  {
    provider: 'Claude',
    n: 3,
    cwd: '/demo/lighthouse',
    title: 'Choose a colour for the harbor lights',
    branch: 'main',
    steps: [
      ['user', 18, 'Pick accessible colours for the harbor lights.'],
      ['tool', 15, 'Read'],
      [
        'end',
        12,
        'Both palettes pass the contrast check. **Amber** is easier to see in fog, and **white** matches the current lamps.\n\nWhich one should I use?',
      ],
    ],
  },
  {
    provider: 'Codex',
    n: 4,
    cwd: '/demo/observatory',
    title: 'Install the star catalogue',
    steps: [
      ['user', 11, 'Add the bright star catalogue to the charts.'],
      ['say', 8, 'The catalogue needs a download step before the charts can use it.'],
      ['approval', 6],
    ],
  },
  {
    provider: 'Codex',
    n: 5,
    cwd: '/demo/bakery',
    title: 'Import the spring recipes',
    steps: [
      ['user', 40, 'Import the spring recipes.'],
      ['tool', 35, 'shell'],
      ['error', 22, 'The connection closed before the response was complete.'],
    ],
  },
  {
    provider: 'Codex',
    n: 6,
    cwd: '/demo/observatory',
    title: 'Rebuild the dome animation',
    steps: [
      ['user', 45, 'The dome animation stutters. Find out why.'],
      ['say', 30, 'Recording a trace of one full rotation.'],
      ['tool', 24, 'shell'],
    ],
  },
  {
    provider: 'Codex',
    n: 7,
    cwd: '/demo/garden',
    title: 'Label the herb beds',
    steps: [
      ['user', 140, 'Give every herb bed a label.'],
      ['tool', 130, 'apply_patch'],
      [
        'end',
        120,
        'All twelve beds have labels. The two empty beds are marked as resting.',
      ],
    ],
  },
  {
    provider: 'Codex',
    n: 8,
    cwd: '/demo/bakery',
    title: 'Rename the flour bins',
    steps: [
      ['user', 190, 'Rename the flour bins by grain.'],
      ['tool', 185, 'shell'],
      ['abort', 180],
    ],
  },
  {
    provider: 'Codex',
    n: 9,
    cwd: '/demo/observatory/worktrees/charts',
    title: 'Combine long exposures into a night chart',
    branch: 'charts/long-exposure',
    steps: [
      ['user', 360, 'Combine the long exposures into one chart.'],
      ['tool', 330, 'apply_patch'],
      ['end', 300, 'The combined chart is ready for review.'],
    ],
  },
  {
    provider: 'Claude',
    n: 10,
    cwd: '/demo/garden',
    title: 'Plan the greenhouse',
    branch: 'main',
    steps: [
      ['user', 50, 'Plan the greenhouse. Split the research across agents.'],
      ['tool', 48, 'Agent'],
      ['end', 20, 'Three agents are working. I will combine their notes.'],
    ],
    tasks: [
      {
        agent: 'a1b2c3',
        name: 'Compare glazing options',
        ago: 1,
        tool: 'WebSearch',
        active: true,
      },
      {
        agent: 'd4e5f6',
        name: 'Measure winter sunlight',
        ago: 3,
        tool: 'Read',
        active: true,
      },
      {
        agent: '071829',
        name: 'List frost-hardy seedlings',
        ago: 42,
        tool: 'Grep',
        active: false,
      },
    ],
  },
  {
    provider: 'Claude',
    n: 11,
    cwd: '/demo/bakery',
    title: 'Preheat ovens from the weekly plan',
    branch: 'main',
    steps: [
      ['user', 90, 'Can we save energy when preheating? Show me a comparison.'],
      ['tool', 85, 'Read'],
      ['tool', 80, 'Edit'],
      ['pr', 60, CHANGES_PR],
      ['end', 40, report],
    ],
  },
  {
    provider: 'Claude',
    n: 12,
    cwd: '/demo/garden',
    title: 'Schedule the evening watering',
    branch: 'main',
    steps: [
      ['user', 690, 'Water the beds in the evening.'],
      ['tool', 680, 'Edit'],
      ['end', 660, 'Watering now starts at sunset and skips rainy days.'],
    ],
  },
];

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

function row({ provider, n, cwd, branch }: Script, [kind, ago, text]: Step, now: number) {
  const timestamp = new Date(now - ago * minute).toISOString();
  if (provider === 'Codex') {
    if (kind === 'tool')
      return {
        timestamp,
        type: 'response_item',
        payload: { type: 'function_call', name: text, arguments: '{}' },
      };
    const payload = {
      user: { type: 'user_message', message: text },
      say: { type: 'agent_message', message: text },
      end: { type: 'task_complete', last_agent_message: text },
      approval: { type: 'exec_approval_request' },
      error: { type: 'error', message: text },
      abort: { type: 'turn_aborted' },
      toolError: null,
      pr: null,
    }[kind];
    return { timestamp, type: 'event_msg', payload };
  }
  const base = { timestamp, cwd, sessionId: threadId(provider, n), gitBranch: branch };
  if (kind === 'pr') return { ...base, type: 'pr-link', prUrl: text };
  if (kind === 'user')
    return { ...base, type: 'user', message: { role: 'user', content: text } };
  if (kind === 'toolError')
    return {
      ...base,
      type: 'user',
      message: {
        role: 'user',
        content: [{ type: 'tool_result', is_error: true, content: 'exit 1' }],
      },
    };
  if (kind === 'error')
    return {
      ...base,
      type: 'assistant',
      isApiErrorMessage: true,
      message: { content: [{ type: 'text', text }] },
    };
  return {
    ...base,
    type: 'assistant',
    message: {
      role: 'assistant',
      stop_reason: kind === 'tool' ? 'tool_use' : kind === 'end' ? 'end_turn' : null,
      content: [
        kind === 'tool'
          ? { type: 'tool_use', name: text, input: {} }
          : { type: 'text', text },
      ],
    },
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
    const { provider, n, cwd, title, branch, steps, tasks = [], active } = script;
    const id = threadId(provider, n);
    const rows: unknown[] = steps.map((step) => row(script, step, now));
    let file = join(codex, 'rollout-' + id + '.jsonl');
    if (provider === 'Codex') {
      titles.push({ id, thread_name: title });
      rows.unshift({
        type: 'session_meta',
        payload: {
          id,
          cwd,
          ...(branch && {
            git: {
              branch,
              repository_url:
                'https://github.com/example-org/' + cwd.split('/')[2] + '.git',
            },
          }),
        },
      });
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

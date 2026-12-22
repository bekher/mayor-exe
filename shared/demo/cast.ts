// The twelve sessions every demo starts with.
import type { Script } from './logs.ts';
import { CHANGES_PR, DRAFT_PR, LIGHTHOUSE_PR } from './pulls.ts';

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

export const cast: Script[] = [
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

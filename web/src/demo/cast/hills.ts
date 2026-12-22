// Garden and Observatory, and what the shared demo sessions do once a visitor is here.
import { cast } from '../../../../shared/demo/cast.ts';
import { rounds, tools, type Role } from '../role.ts';

const plateReport = `Plate 14 has a smudge that moves. I ruled out the usual suspects:

1. **Dust**: would stay in the same place on every plate.
2. **A comet**: would be on plate 13 as well, a little to the left.
3. **A satellite**: would be a line and not a dot with legs.

The smudge has six legs and no measurable orbit. It is a fly.

Should I mark it as a fly in the catalogue, or leave it to history?`;

const greenhouse = `All notes are in. My suggestion for the greenhouse:

| Part | Choice | Reason |
|:-----|:-------|:-------|
| Roof | Double glazing | Keeps frost out at half the heating |
| South wall | Single glazing | Winter light matters more there |
| Floor | Gravel | Dries on its own |

**Order of work**

1. Foundation before the first frost
2. Frame and roof
3. Benches, once somebody has decided how tall the gardener is

The list of seedlings is still missing. That agent has not reported for a while.`;

const compost = `The heat map is finished, and the pull request has the pictures.

- The middle of the heap reaches **61 °C**.
- The north side stays cold, because it is mostly orange peel.
- The warm spot in the corner is a hedgehog. I left it out of the average.

Should the gardener get a warning when the heap is too cold, or is the map enough?`;

/** By number in the shared cast. */
const futures: Record<number, Partial<Role>> = {
  1: {
    shifts: [[0, Infinity]],
    notes: [
      'The lamp now fades over eleven minutes, on cloudy mornings over fourteen. The gulls have not complained.',
      '{n} sunrises replayed. The lamp was never dark too early.',
      'Cloudy mornings get three extra minutes of light.',
      'The last step from dim to off was visible from the pier. I made it smaller.',
    ],
    answers: [
      'Your message did not leave this page, but the lamp would dim approvingly. The fade follows the sunrise table.',
      'Dawn cannot be moved, only the lamp. That part of the script is firm.',
    ],
  },
  2: {
    shifts: [[0, Infinity]],
    notes: [
      'The schedule covers {n} foggy nights from the old logbook.',
      'Fog has no closing time, so the schedule needs none either.',
      'The horn and the dimmer no longer read the weather twice.',
      'Compared the draft with {n} entries by the last keeper. The handwriting is the hard part.',
    ],
    answers: [
      'No keeper has seen this, but the fog schedule has room for your idea. It goes below the dimmer.',
      'I would try that on a night with little fog first. In a demo, every night qualifies.',
    ],
  },
  3: {
    answers: [
      'Whatever you wrote, this script was always going to paint the harbor lights **amber**. It is the better colour in fog.',
      'Both palettes are still in the file, in case the harbor changes its mind.',
    ],
  },
  4: {
    answers: [
      'Your approval has downloaded nothing, because this page cannot. In the story, 9,110 stars arrive in good order.',
      'All stars accounted for. Two are planets and have been asked to leave.',
    ],
  },
  5: {
    answers: [
      'The connection never existed, so it was easy to restore. The spring recipes are in, including the one with too much rhubarb.',
      'Forty-two recipes imported. One said "flour, until it feels right", and I kept the wording.',
    ],
  },
  6: {
    beats: [
      [
        'say',
        1.2,
        'The trace of the full rotation is complete. The dome waits for the shutter on every frame, although the shutter only moves twice a night.',
      ],
      [
        'end',
        22.4,
        'The dome turns smoothly now. The shutter gets its own clock, and the animation no longer waits for it.',
      ],
    ],
    shifts: [[1.4, 22]],
    notes: [
      'Frame {n} of the rotation arrives on time.',
      'The shutter runs on its own clock now. Checking the other direction.',
    ],
    answers: [
      'The dome cannot hear you, but it has started to turn again. That is scripted too, and still satisfying.',
      'One more rotation, just to be sure. It is the best part of the job.',
    ],
  },
  7: {
    answers: [
      'The labels are in place and nobody has read your note, least of all the parsley. The resting beds may keep resting.',
    ],
  },
  8: {
    answers: [
      'You have picked up where the session was interrupted. Rye, wheat and spelt have their bins, at least on paper.',
    ],
  },
  9: {
    answers: [
      'The sky in this demo is the same every night. Your comment would go into the next version of the chart.',
    ],
  },
  10: {
    tasks: [
      {
        agent: 'a1b2c3',
        name: 'Compare glazing options',
        ago: 1,
        tool: 'WebSearch',
        active: true,
        until: 40,
      },
      {
        agent: 'd4e5f6',
        name: 'Measure winter sunlight',
        ago: 3,
        tool: 'Read',
        active: true,
        until: 4,
      },
      {
        agent: '071829',
        name: 'List frost-hardy seedlings',
        ago: 42,
        tool: 'Grep',
        active: false,
      },
    ],
    beats: [
      [
        'end',
        4.2,
        'The sunlight measurements are in: four useful hours a day in December, if nobody parks in front of the wall. Waiting for the glazing.',
      ],
      ['end', 40.3, greenhouse],
    ],
    answers: [
      'The greenhouse only exists in this script, so your wish costs nothing. I would add it to the order of work.',
      'Noted next to the seedlings. The frost has agreed to wait.',
    ],
  },
  11: {
    answers: [
      'No oven has warmed up for this answer. The test with an empty plan is written in the story, and it passes.',
      'Three ovens remain enough. The fourth would only be there for company.',
    ],
  },
  12: {
    ...rounds({
      from: 32,
      every: 40,
      lasts: 12,
      ask: 'Scheduled run: adjust the evening watering to the forecast.',
      reports: [
        'No rain is expected, so every bed gets its usual share. The tomatoes get a little more, as they always do.',
        'A shower is possible at nine. I shortened the watering by a third and left the greenhouse alone.',
      ],
    }),
    notes: ['Read {n} hours of forecast. Mostly clouds with ambitions.'],
    answers: [
      'The watering has not changed, because it never ran. Your idea would start with the tomatoes, as everything does.',
    ],
  },
};

const compostPull = 'https://github.com/example-org/garden/pull/9';

export const hills: Role[] = [
  ...cast.map((script) => ({ ...script, ...futures[script.n] })),
  {
    provider: 'Codex',
    n: 117,
    cwd: '/demo/garden/worktrees/compost',
    title: 'Map the temperature of the compost',
    branch: 'compost/heat-map',
    steps: [
      [
        'user',
        43,
        'One side of the compost never gets warm. Draw a map from the thermometers so I can see where.',
      ],
      ...tools(42, 'read_file', 'shell', 'shell'),
      [
        'say',
        33,
        'Eight thermometers report, and one of them reports the inside of a shed. I use the other seven.',
      ],
      ...tools(5, 'apply_patch', 'shell', 'view_image'),
    ],
    beats: [
      ['say', 6.2, 'I opened a draft with the first map: ' + compostPull],
      ['end', 45.3, compost],
    ],
    shifts: [[0, 45]],
    notes: [
      '{n} readings are on the map. The north side is the cold one.',
      'The colours now also work for people who cannot tell red from green.',
      'One thermometer jumps by ten degrees when it rains. I am smoothing that out.',
    ],
    answers: [
      'The heap did not notice your message, but it is warm in the middle and content. The map stays as it is.',
      'A warning below 40 °C would be my scripted choice. The hedgehog is exempt.',
    ],
  },
  {
    provider: 'Claude',
    n: 118,
    cwd: '/demo/observatory',
    title: 'Explain the smudge on plate 14',
    branch: 'main',
    steps: [
      [
        'user',
        31,
        'There is a smudge on plate 14. Please find out what it is before we name it after somebody.',
      ],
      ...tools(30, 'Read', 'Read', 'Bash'),
      [
        'say',
        21,
        'It is not on plates 1 to 12. An agent is looking at the older copies while I measure how it moves.',
      ],
      ...tools(19, 'Agent', 'Bash'),
      ...tools(2, 'Read', 'Bash'),
    ],
    tasks: [
      {
        agent: 'b11801',
        name: 'Compare the older copies of the plate',
        ago: 2,
        tool: 'Read',
        active: true,
        until: 6,
      },
    ],
    beats: [
      ['say', 6.2, 'The older copies are clean. Whatever it is, it arrived that night.'],
      ['end', 9.4, plateReport],
    ],
    shifts: [[0, 9.1]],
    notes: [
      'Measured {n} positions. The path does not look like an orbit.',
      'It walks. I am looking at it more closely.',
    ],
    answers: [
      'History has not received your message, but the catalogue in this story now says "fly". It is a small but honest entry.',
      'I checked plate 15 for company. It is only stars.',
    ],
  },
];

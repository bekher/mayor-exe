// Railway and Harbor.
import { rounds, tools, type Role } from '../role.ts';

const winterPlan = `## What the winter plan changes

The plan arrives as one long page. Sorted by what passengers notice:

1. The first train leaves **twelve minutes later**, because the points need time to thaw.
2. The mountain line runs every two hours instead of every hour.
3. The late train on Sundays is gone.
   - It carried four people on an average night.
   - One of them was the driver.

The printed layout can stay. Only the numbers move.`;

const connections = `They do, with one exception. I compared every arrival with the next departure:

| Mountain train | Valley train | Time to change |
|:---------------|:-------------|---------------:|
| 07:12 | 07:21 | 9 min |
| 09:12 | 09:21 | 9 min |
| 11:12 | 11:14 | **2 min** |
| 13:12 | 13:21 | 9 min |

Two minutes are enough for the timetable, but not for a person with a suitcase. I moved the 11:14 to 11:21.`;

const meetCheck = `Yes. The build now refuses a timetable that expects anyone to run:

\`\`\`ts
const MIN_CHANGE = 6

for (const { arrival, departure, station } of connections(timetable)) {
  const change = minutesBetween(arrival, departure)
  if (change < MIN_CHANGE)
    throw Error(\`Only \${change} min to change at \${station}\`)
}
\`\`\`

It found one more case that I had missed: the milk train on Thursdays. The milk does not mind, so I added an exception with a comment.`;

const crossingPlan = `### Plan for the level crossing sign

1. Replace "Do not stop on tracks" with a sentence that also says what to do instead.
2. Test it with drivers who are already late.
3. Keep the old sign in the archive, because the museum has asked for it twice.

The new text would be: **"Wait here until you can leave on the other side."**`;

const tide = `The board now shows the tide next to every berth.

### What a captain sees

| Berth | Depth now | Lowest today | Advice |
|:------|----------:|-------------:|:-------|
| 1 | 4.2 m | 2.1 m | Fine for everyone |
| 2 | 3.8 m | 1.7 m | Leave before 16:00 |
| 3 | 1.9 m | 0.4 m | Rowing boats only |

### What I had to fix on the way

- The tide table counted from noon and the board from midnight.
- Berth 3 was listed twice, once as "3" and once as "the bad one".
- A tide exactly at midnight was shown on both days.

\`\`\`sh
$ ./check-board --day today
24 tides, 3 berths, 0 surprises
\`\`\`

The pull request is open and waits for a review.`;

const mooringRules = `## Why three boats share one rope

The schedule stores a *berth* for each boat, but nothing stores when the boat leaves. So a berth is never free again, and the harbor master solves it by hand every evening.

I would fix it in this order:

1. Give every mooring a start **and** an end.
2. Refuse two boats at one berth at the same time.
3. Move the 14 existing conflicts to the nearest free berth.
4. Only then touch the screen.`;

const mooringOverlap = `The rule is short now. Two stays overlap when each one starts before the other ends:

\`\`\`sql
SELECT a.boat, b.boat, a.berth
FROM stays a JOIN stays b
  ON a.berth = b.berth AND a.id < b.id
WHERE a.arrives < b.leaves AND b.arrives < a.leaves
\`\`\`

It returns 14 rows, the same number the harbor master counted by hand. That was reassuring for both of us.`;

const mooringMoves = `Eleven of the 14 conflicts have a free berth next door. The other three need a decision:

- The *Second Breakfast* is too long for every berth except 1.
- The ferry has had berth 2 since before the schedule existed.
- The third one is not a boat. Somebody booked a berth for a **floating sauna**.

I moved the first eleven and opened the pull request with a list of all moves.`;

const signalLamps = rounds({
  from: 1,
  every: 18,
  lasts: 7,
  ask: 'Scheduled run: test every signal lamp on the coast line.',
  reports: [
    'All 64 lamps answer. Lamp 17 needed two attempts, like yesterday.',
    'All 64 lamps answer. Lamp 17 was quick this time, which I find suspicious.',
    '63 of 64 lamps answer. **Lamp 17** is on the list for the workshop.',
  ],
});

const boardChecks = rounds({
  from: 58,
  every: 30,
  lasts: 24,
  ask: 'Scheduled run: compare the board with the trains that really came.',
  reports: [
    'The board was right about 58 of 60 trains. The other two were right about themselves.',
    'All 60 trains match. One came early and waited, exactly as planned.',
  ],
});

const catches = rounds({
  from: 7,
  every: 26,
  lasts: 9,
  ask: 'Scheduled run: compare the weighed catch with the landing notes.',
  reports: [
    'The scales and the notes agree on 412 crates. One crate was listed as "mostly ice", and I kept it that way.',
    'One note counts a crate twice. I corrected the total to 398 and left the original number in a comment.',
    'Everything matches. The harbor cat has been removed from the inventory again.',
  ],
});

export const coast: Role[] = [
  {
    provider: 'Claude',
    n: 101,
    cwd: '/demo/railway',
    title: 'Rebuild the timetable from the winter plan',
    branch: 'main',
    steps: [
      [
        'user',
        96,
        'The winter plan is in the office inbox. Rebuild the timetable from it, but keep the printed layout. People have it on their fridges.',
      ],
      ...tools(95, 'Glob', 'Read', 'Read', 'Grep', 'TodoWrite'),
      ['say', 91, winterPlan],
      ['user', 72, 'Do the mountain trains still connect at the junction?'],
      ...tools(71, 'Grep', 'Read', 'Bash', 'Bash'),
      ['say', 64, connections],
      ['user', 41, 'Good catch. Can we check that automatically from now on?'],
      ...tools(40, 'Read', 'Edit', 'Edit', 'Bash'),
      ['toolError', 37],
      ...tools(36, 'Edit', 'Bash'),
      ['say', 30, meetCheck],
      ['user', 9, 'Perfect. Finish the mountain line and split up the boring parts.'],
      ...tools(8, 'Agent', 'Agent'),
      ['say', 7, 'Two agents check the junction and the single track. I do the numbers.'],
      ...tools(1, 'Edit', 'Bash'),
    ],
    tasks: [
      {
        agent: 'b10c01',
        name: 'Check the connections at the junction',
        ago: 1,
        tool: 'Read',
        active: true,
        until: 7.5,
      },
      {
        agent: 'b10c02',
        name: 'Look for trains that meet on the single track',
        ago: 2,
        tool: 'Bash',
        active: true,
        until: 28,
      },
      {
        agent: 'b10c03',
        name: 'Proofread the footnotes',
        ago: 0,
        tool: 'Read',
        active: true,
        from: 12,
        until: 64,
      },
    ],
    beats: [
      ['say', 7.7, 'The junction is done: 31 connections, and nobody has to run.'],
      ['tool', 12, 'Agent'],
      [
        'say',
        28.2,
        'No two trains meet on the single track. Two come close at 17:40, so I gave one of them a longer stop.',
      ],
    ],
    shifts: [[0, Infinity]],
    notes: [
      '{n} trains are in the new timetable. The layout still fits on one page.',
      'The footnote for public holidays now has a footnote. I am simplifying both.',
      'Checked {n} stops against the plan. The differences are all intended.',
      'The night train crosses midnight twice in the old file. Once is enough.',
      'Regenerated the printed version. Page breaks are where they were.',
    ],
    answers: [
      'No agent has read your message, but the timetable takes it well. In this story, the change goes into the next printed version.',
      'The winter plan has no opinion on that. I would write it into a footnote, where every railway keeps its hardest decisions.',
    ],
  },
  {
    provider: 'Codex',
    n: 102,
    cwd: '/demo/railway/worktrees/board',
    title: 'Print the delay before the platform',
    branch: 'board/delay-first',
    steps: [
      [
        'user',
        64,
        'People read the platform, run, and only then see that the train is late. Swap the two.',
      ],
      ...tools(63, 'shell', 'read_file', 'apply_patch', 'shell'),
      [
        'end',
        55,
        'The delay comes first now. Trains that are on time show nothing, so the board is calmer on good days.',
      ],
      ['user', 14, 'The review has three comments. Please have a look.'],
      ...tools(13, 'read_file', 'update_plan'),
      [
        'say',
        10,
        'Two comments are about names and one is about a train that is **early**. I had not thought of that case. Neither had the railway.',
      ],
      ...tools(2, 'apply_patch', 'shell'),
    ],
    beats: [
      [
        'end',
        11.5,
        'All three comments are addressed. An early train now waits, so the board never shows a negative delay. Ready for another look.',
      ],
      ...boardChecks.beats,
    ],
    shifts: [[0, 11.2], ...boardChecks.shifts],
    notes: [
      'A train that is early remains the strangest case.',
      'The preview shows {n} departures without a broken line.',
    ],
    answers: [
      'Nobody is behind this board, but the departure you asked about is on time. That is easy when the trains are fictional.',
      'Noted on the imaginary clipboard. The delay stays in front of the platform.',
    ],
  },
  {
    provider: 'Codex',
    n: 103,
    cwd: '/demo/railway',
    title: 'Test the signal lamps',
    steps: [
      ['user', 19, 'Scheduled run: test every signal lamp on the coast line.'],
      ...tools(18, 'shell', 'shell', 'shell'),
      ['end', 12, 'All 64 lamps answer. Lamp 17 took its time.'],
    ],
    ...signalLamps,
    notes: ['{n} lamps tested. All of them blinked back.', 'Waiting for lamp 17.'],
    answers: [
      'The lamps are made of text, so all of them work. Lamp 17 would like it to be known that it is trying.',
    ],
  },
  {
    provider: 'Claude',
    n: 104,
    cwd: '/demo/railway',
    title: 'Reword the level crossing sign',
    branch: 'main',
    steps: [
      [
        'user',
        12,
        'The sign at the level crossing says what not to do. Suggest something better, but show me the plan first.',
      ],
      ...tools(11, 'Read', 'Grep', 'WebSearch', 'Read'),
      ['say', 5, 'I compared nine signs. The short ones are friendlier.'],
      ['tool', 1, 'Read'],
    ],
    beats: [
      ['say', 2.1, crossingPlan],
      ['tool', 2.2, 'ExitPlanMode'],
    ],
    shifts: [[0, 1.9]],
    answers: [
      'Your answer reached no agent, but the plan counts as approved here. The sign gets its new sentence.',
      'A sign that needs a second reply is too long. I would cut it by three words.',
    ],
  },
  {
    provider: 'Codex',
    n: 113,
    cwd: '/demo/harbor/worktrees/berths',
    title: 'Show the tide on the berth board',
    branch: 'berths/tide',
    steps: [
      [
        'user',
        88,
        'Captains keep asking whether they will still float in the evening. Put the tide on the berth board.',
      ],
      ...tools(87, 'shell', 'read_file', 'read_file', 'update_plan'),
      [
        'say',
        80,
        'The tide table and the board disagree about when a day starts. I am fixing that first, otherwise every number is twelve hours off.',
      ],
      ...tools(74, 'apply_patch', 'shell', 'shell', 'apply_patch'),
      ['user', 52, 'Can it also give advice? Not every captain likes numbers.'],
      ...tools(51, 'apply_patch', 'shell', 'view_image'),
      ['end', 26, tide],
    ],
    answers: [
      'This harbor has no water, only pixels, so everybody floats. The berth board stays as described above.',
      'The tide in this demo waits for nobody and is computed from the clock. I would leave the advice column as it is.',
    ],
  },
  {
    provider: 'Claude',
    n: 114,
    cwd: '/demo/harbor/worktrees/moorings',
    title: 'Untangle the mooring schedule',
    branch: 'mooring/untangle',
    steps: [
      [
        'user',
        175,
        'Three boats were tied to the same rope this morning. Find out how the schedule allows that.',
      ],
      ...tools(174, 'Read', 'Grep', 'Grep', 'Read', 'Bash'),
      ['say', 166, mooringRules],
      ['user', 150, 'Agreed. Start with the rule and leave the screen alone.'],
      ...tools(149, 'Edit', 'Bash', 'Edit', 'Bash', 'Read'),
      ['say', 131, mooringOverlap],
      ['user', 90, 'Now move the 14 boats. Ask me about anything unusual.'],
      ...tools(89, 'Agent', 'Bash', 'Read', 'Edit', 'Write'),
      ['pr', 50, 'https://github.com/example-org/harbor/pull/25'],
      ['say', 49, mooringMoves],
      [
        'user',
        21,
        'The sauna can stay. It pays on time. Write the tests, then clean up the old ledger import.',
      ],
      ...tools(20, 'Read', 'Write', 'Bash'),
      [
        'say',
        15,
        'The sauna is now a boat with **zero sails**, which the schedule accepts. Writing the tests.',
      ],
      ...tools(2, 'Write', 'Bash', 'Edit'),
    ],
    tasks: [
      {
        agent: 'b11401',
        name: 'Read the old mooring ledgers',
        ago: 55,
        tool: 'Read',
        active: false,
      },
    ],
    shifts: [[0, Infinity]],
    notes: [
      '{n} test cases pass. One of them is a sauna.',
      'The old import guessed the year from the ink. I replaced that with a date.',
      'Replayed {n} days of arrivals without a shared rope.',
      'Two ledgers spell the same boat differently. I match on the registration instead.',
      'Removed another special case for berth 3. It is a normal berth now, just shallow.',
      'The ferry keeps berth 2. I wrote down why, for the next person who wonders.',
    ],
    answers: [
      'No agent is holding the rope, but the schedule agrees with you in principle. The floating sauna keeps its berth.',
      'I would have asked the harbor master about that. Since this one is fictional too, we go with your version.',
    ],
  },
  {
    provider: 'Codex',
    n: 115,
    cwd: '/demo/harbor',
    title: 'Teach the fog horn to use its indoor voice',
    steps: [
      [
        'user',
        58,
        'The fog horn wakes the whole street. Can it be quieter in light fog?',
      ],
      ...tools(57, 'shell', 'read_file', 'shell'),
      [
        'say',
        44,
        'The horn knows two volumes, *off* and *biblical*. I am adding a middle one and running it against last winter.',
      ],
      ...tools(32, 'apply_patch', 'shell'),
    ],
    answers: [
      'You have woken the session, although nobody was asleep. The middle volume works in the simulation, and the street can rest.',
      'The horn stays at its indoor voice. In thick fog it may still shout.',
    ],
  },
  {
    provider: 'Claude',
    n: 116,
    cwd: '/demo/harbor',
    title: 'Compare the catch with the landing notes',
    branch: 'main',
    steps: [
      ['user', 33, 'Scheduled run: compare the weighed catch with the landing notes.'],
      ...tools(32, 'Read', 'Bash', 'Read', 'Bash'),
      [
        'end',
        24,
        'Two notes were wet and hard to read. I marked them instead of guessing. The other 71 match.',
      ],
    ],
    ...catches,
    notes: [
      '{n} landing notes compared so far.',
      'One note smells of herring. It counts.',
    ],
    answers: [
      'No scale has moved, since this is a demo. The next scheduled run would pick your message up from here.',
    ],
  },
];

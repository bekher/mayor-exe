// Library, Market and Bakery.
import { tools, type Role } from '../role.ts';

const authorCards = `There are 312 author cards that probably describe 140 people. The usual reasons:

- Initials: "M. Finch" and "Mira Finch"
- Order: "Finch, Mira" and "Mira Finch"
- Mood: one card says "Finch (again)"

I group cards by a simple key first and then compare the books on them:

\`\`\`py
def key(name: str) -> str:
    last, _, first = normalise(name).partition(", ")
    return f"{last}:{first[:1]}"
\`\`\`

A shared key alone is **not** enough to merge. Two people may both be called M. Finch, and one of them would be upset.`;

const mergeRules = `### Rules for merging

| Evidence | Merge? |
|:---------|:-------|
| Same name, same book | Yes |
| Same name, same birth year | Yes |
| Same name only | Ask a librarian |
| Same handwriting | Nice try |

With these rules, 118 pairs merge on their own and 23 go on a list for the front desk. Nothing is deleted. A merged card keeps a pointer to the old one.`;

const notice = `The notice is ready. It asks for the same thing as before, in a third of the words:

> **Reading room**
> Please keep your voice down and your sandwiches outside.
> Phones may stay if they behave.

I removed the paragraph about umbrellas, because it was longer than the rest of the notice.`;

const rounding = `The totals were wrong because every step rounded on its own.

### An example with three apples

| Step | Before | After |
|:-----|-------:|------:|
| Price per apple | 0.33 | 0.3333 |
| Three apples | 0.99 | 1.0000 |
| Shown at the till | **0.99** | **1.00** |

### What changed

1. Prices keep four decimals until the end.
2. Only the till rounds, and it does so once.
3. The receipt prints the same number the till shows.

\`\`\`js
const total = items.reduce((sum, item) => sum + item.price * item.count, 0)
return Math.round(total * 100) / 100
\`\`\`

Over a whole market day, the difference is about the price of one cheese.`;

const queueModel = `## How the soup queue behaves

I modelled the stall with one cook, one ladle and customers who change their mind.

- Up to **12 people**, the queue moves faster than anyone can read the menu.
- From 13 on, people join because there is a queue. It must be good soup.
- At 30, the queue reaches the flower stall, and both stalls sell less.

| Ladles | Longest queue | Average wait |
|-------:|--------------:|-------------:|
| 1 | 34 | 11 min |
| 2 | 15 | 4 min |
| 3 | 14 | 4 min |

A second ladle solves most of it. A third one only gets in the way.`;

export const town: Role[] = [
  {
    provider: 'Codex',
    n: 105,
    cwd: '/demo/library/worktrees/cards',
    title: 'Merge duplicate author cards',
    branch: 'cards/merge-authors',
    steps: [
      [
        'user',
        130,
        'The catalogue has too many authors. I mean the same ones, several times. Can you merge them?',
      ],
      ...tools(129, 'shell', 'read_file', 'shell', 'shell'),
      ['say', 121, authorCards],
      ['user', 102, 'Who decides when it is not clear?'],
      ...tools(101, 'update_plan', 'apply_patch', 'shell'),
      ['say', 94, mergeRules],
      ['user', 60, 'Good. Open a draft and work through the list.'],
      ...tools(59, 'apply_patch', 'shell', 'shell'),
      [
        'say',
        48,
        'The draft is open: https://github.com/example-org/library/pull/56\n\nI merge in small batches, so a mistake affects ten cards and not all of them.',
      ],
      ...tools(3, 'shell', 'apply_patch'),
    ],
    beats: [
      [
        'say',
        7.8,
        'The first half is merged and checked. I am marking the pull request as ready for review.',
      ],
    ],
    shifts: [[0, Infinity]],
    notes: [
      '{n} cards merged, none of them by force.',
      'Found an author who reviewed their own book under another name. Both cards stay.',
      'Batch {n} is done. The pointers to the old cards still work.',
      'One card only says "ask Tuesday". I moved it to the list for the front desk.',
      'Two cards were identical down to the coffee stain. Merged.',
    ],
    answers: [
      'No librarian was disturbed by your message. In this story it goes to the front desk, together with the unclear cards.',
      'I would rather keep two cards than merge two people. That rule stays, even in a demo.',
    ],
  },
  {
    provider: 'Claude',
    n: 107,
    cwd: '/demo/library',
    title: 'Sort the returns by shelf',
    branch: 'main',
    steps: [
      ['user', 29, 'Sort the returned books by shelf, so one walk is enough.'],
      ...tools(28, 'Read', 'Bash', 'Edit'),
      [
        'say',
        20,
        'The route now goes around the reading room once. The atlas gets a trip of its own, because it needs both arms.',
      ],
      ['tool', 16, 'Bash'],
      ['error', 14, 'The model is overloaded. Please try again in a moment.'],
    ],
    answers: [
      'The error was scripted, and so is the recovery. The route is saved, and the returns are back in order.',
      'Still sorting, still fictional. The atlas is on its shelf and nobody was hurt.',
    ],
  },
  {
    provider: 'Claude',
    n: 108,
    cwd: '/demo/library',
    title: 'Shorten the reading room notice',
    branch: 'main',
    steps: [
      [
        'user',
        8,
        'The notice in the reading room is so long that people read it out loud. Shorten it.',
      ],
      ...tools(7, 'Read', 'Edit'),
      ['say', 3, 'Three paragraphs are about umbrellas. I think we can do without.'],
      ['tool', 1, 'Edit'],
    ],
    beats: [['end', 0.6, notice]],
    shifts: [[0, 0.5]],
    answers: [
      'Your note was not read aloud, or at all. The short version of the notice stays, sandwiches outside.',
      'I could make it shorter still: **"Shh."** The committee would need three meetings for that.',
    ],
  },
  {
    provider: 'Claude',
    n: 109,
    cwd: '/demo/market',
    title: 'Round prices at the till only',
    branch: 'main',
    steps: [
      [
        'user',
        220,
        'Three apples cost 0.99 at the till and 1.00 on the sign. Customers have started to buy apples in threes.',
      ],
      ...tools(219, 'Grep', 'Read', 'Read', 'Bash'),
      [
        'say',
        212,
        'Every stall rounds each price, then the sum, and then the receipt. I will let only the last step round.',
      ],
      ...tools(208, 'Edit', 'Edit', 'Bash'),
      ['pr', 200, 'https://github.com/example-org/market/pull/64'],
      ['user', 45, 'Can you show an example for the stall owners?'],
      ...tools(44, 'Read', 'Write'),
      ['end', 34, rounding],
    ],
    answers: [
      'No till was opened for this answer. The apples cost 1.00 for three, and the sign finally agrees.',
      'Cash remains a matter of trust. The till rounds once, and I would not add a second place.',
    ],
  },
  {
    provider: 'Codex',
    n: 110,
    cwd: '/demo/market',
    title: 'Count the visitors on Saturday',
    steps: [
      [
        'user',
        37,
        'How many people come on a Saturday? The gate counter says 40,000, and that cannot be right.',
      ],
      ...tools(36, 'shell', 'read_file', 'shell'),
      [
        'say',
        25,
        'The gate also counts dogs, trolleys and one goose. The goose alone accounts for 212 visits.',
      ],
      ...tools(4, 'apply_patch', 'shell', 'shell'),
    ],
    // It stops in the middle of things, and turns quiet ten minutes later.
    shifts: [[0, 15]],
    notes: [
      'Replayed {n} minutes of the gate log. The goose is filtered out now.',
      'People who leave and come back for cheese count once.',
      'Separating trolleys from visitors by their squeak.',
    ],
    answers: [
      'You are visitor number one of this conversation. The rest of the count was written in advance, without the goose.',
      'The corrected number for Saturday is 6,120. It is made up, but carefully.',
    ],
  },
  {
    provider: 'Codex',
    n: 111,
    cwd: '/demo/market',
    title: 'Move the fish stall downwind',
    steps: [
      [
        'user',
        23,
        'The cake stall has complained about the fish stall. Find a better place.',
      ],
      ...tools(22, 'read_file', 'shell', 'view_image'),
      [
        'end',
        9,
        'The corner by the fountain is downwind on most days, and the drain is already there.\n\n- The cake stall would be happy.\n- The cheese stall would then be the strongest smell on the square.\n\nShould I move the cheese as well?',
      ],
    ],
    answers: [
      'The wind did not carry your answer to anyone, but this story moves the fish and leaves the cheese. The cake stall sends its regards.',
      'I have turned the map around once more. The fountain is still the best corner for fish.',
    ],
  },
  {
    provider: 'Claude',
    n: 112,
    cwd: '/demo/market',
    title: 'Simulate the queue at the soup stall',
    branch: 'main',
    steps: [
      ['user', 70, 'The soup queue blocks the flower stall at noon. What would help?'],
      ...tools(69, 'Read', 'Write', 'Bash', 'Bash'),
      ['say', 58, queueModel],
      [
        'user',
        16,
        'A second ladle it is. Check that this also holds on unusual days before we buy one.',
      ],
      ...tools(15, 'Agent', 'Agent', 'Agent'),
      ['say', 14, 'Three agents each simulate one kind of day. I compare the results.'],
      ...tools(1.5, 'Read', 'Bash'),
    ],
    tasks: [
      {
        agent: 'b11201',
        name: 'Simulate a rainy Saturday',
        ago: 1,
        tool: 'Bash',
        active: true,
        until: 1.6,
      },
      {
        agent: 'b11202',
        name: 'Simulate an ordinary Tuesday',
        ago: 2,
        tool: 'Bash',
        active: true,
        until: 33,
      },
      {
        agent: 'b11203',
        name: 'Simulate the day with free bread',
        ago: 1,
        tool: 'Bash',
        active: true,
        until: 110,
      },
    ],
    beats: [
      [
        'say',
        1.8,
        'The rainy Saturday is done. Fewer people come, but every one of them wants soup. Two ladles still hold.',
      ],
      ['say', 33.2, 'Tuesday needs one ladle and half a cook. No surprises there.'],
      [
        'say',
        110.2,
        'Free bread breaks every model. The queue reaches the harbor. I recommend charging a little for it.',
      ],
    ],
    shifts: [[0, Infinity]],
    notes: [
      'Run {n}: the longest queue stays under 16 people.',
      'Customers now also leave when they can smell that the lentil soup is gone.',
      'Compared {n} noon hours. The second ladle pays for itself in a week.',
      'Added a cook who takes a break. The queue noticed immediately.',
      'The simulated customers have stopped joining a queue of zero. Good.',
    ],
    answers: [
      'You have skipped the queue, because nobody else is in it. The second ladle stays on the shopping list.',
      'I could simulate that day too, if anything here were really running. My scripted guess is 15 people and one spill.',
    ],
  },
  {
    provider: 'Codex',
    n: 119,
    cwd: '/demo/bakery',
    title: 'Teach the dough scale about humidity',
    steps: [
      [
        'user',
        26,
        'On rainy days the dough is always too wet. Can the scale correct for the weather?',
      ],
      ...tools(25, 'read_file', 'shell', 'read_file'),
      [
        'say',
        17,
        'Flour takes up water from the air. At 80% humidity, a kilo of flour is about 20 grams of water ahead of the recipe.',
      ],
      ...tools(3, 'apply_patch', 'shell'),
    ],
    beats: [
      [
        'say',
        4.4,
        'The correction works on last month’s batches. To use it, I have to restart the scale. The night shift is on break until four, so this would be a good moment.',
      ],
      ['approval', 4.5],
    ],
    shifts: [[0, 4.2]],
    notes: ['Compared {n} batches. The rainy ones stand out clearly.'],
    answers: [
      'Your approval is ceremonial, since there is no scale. In the story, it restarts and weighs its first honest kilo in weeks.',
      'The dough has no further questions. I would check again on the next rainy day.',
    ],
  },
];

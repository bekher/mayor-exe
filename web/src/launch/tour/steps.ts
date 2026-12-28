// What the tour shows. Each step names a view, finds its real controls there and may
// recognise from the page that its task was done. No step presses, types or sends anything.
import { SIMULATED } from '../../city/composer.ts';
import { PUBLIC_DEMO } from '../../live/edition.ts';
import { readPreferences } from '../../live/useCity.ts';
import { DESK, find, type View } from './page.ts';

export interface Found {
  /** The controls to highlight. */
  target?: (Element | null)[];
  /** What the card keeps clear of, if that is more than the target. */
  around?: Element | null;
  /** Replaces the task while it cannot be done. */
  note?: string;
  /** What "Take me there" opens to go on. */
  offer?: View | 'session';
}

export interface Step {
  id: string;
  title: string;
  /** Null for whatever is in front. */
  view: View | null;
  text(): string;
  /** Something to try. Next works without it. */
  task?(): string;
  find(): Found;
  /** What the task changes, or null until the page shows it. */
  watch?(): string | null;
  /** Compares it with how it was when the step began. */
  done?(now: string, before: string): boolean;
  /** Doing the task opens what the next step is about, so the tour goes along. */
  leads?: boolean;
}

const text = (selector: string) => document.querySelector(selector)?.textContent ?? '';
const conversation = () => find('#panel:not([data-minimized]) .composer');
/** Also true for `npm run demo`, which marks itself on the map. */
const simulated = () => PUBLIC_DEMO || !!document.querySelector('#demo:not([hidden])');
const empty = () => /^0 /.test(text('#crew'));
const pressed = (group: string) => find(group + ' button[aria-pressed="true"]');

/** Why the map has no buildings. What could not be read is unknown, not empty. */
const nobody = () =>
  find('#clock[data-problem]')
    ? 'Not everything could be read, so someone may be missing here.'
    : 'No session is open right now. A building goes up when one opens.';

function findNext(): Found {
  const next = find('#next');
  if (/\d/.test(next?.textContent ?? '')) return { target: [next] };
  if (empty() || find('#clock[data-problem]')) return { target: [next], note: nobody() };
  return {
    target: [next],
    note: 'Nobody needs you right now. Select any building instead.',
  };
}

function findReply(): Found {
  const composer = conversation();
  if (composer) return { target: [composer], around: find('#panel') };
  const restore = find('#panel-restore');
  if (restore)
    return {
      target: [restore],
      note: 'The inspector is minimized. Select its button to bring it back.',
    };
  if (empty()) return { note: nobody() };
  return { note: 'No conversation is open yet.', offer: 'session' };
}

function findSearch(): Found {
  const search = find(DESK + ' [aria-label="Search work"]');
  if (!search && find(DESK + ' article'))
    return { note: 'The list is behind the open session.', offer: 'desk' };
  // Wait for the lazy view to mount before prompting for input.
  if (!search) return { note: 'Opening the Work desk…' };
  return { target: [search, find(DESK + ' [aria-label="Work filters"]')] };
}

function findSnooze(): Found {
  const article = find(DESK + ' article');
  const snooze = [...(article?.querySelectorAll('button') ?? [])].find((b) =>
    b.textContent?.startsWith('Snooze'),
  );
  if (snooze) return { target: [snooze] };
  if (article) return { note: 'This session is hidden already. Pick another one first.' };
  const row = find(DESK + ' [aria-current]');
  return row
    ? { target: [row], note: 'Open this session. Snooze is below its conversation.' }
    : { note: 'The list is empty right now, so there is nobody to snooze.' };
}

function findTurn(): Found {
  if (find('#camera-error:not([hidden])'))
    return {
      note: 'This browser cannot draw the 3D view. The map and conversations still work in 2D.',
    };
  return { target: [find('#map-tools')] };
}

function findBar(): Found {
  const minimize =
    find('section[data-minimized="false"] [data-window-controls] button') ??
    find('#panel:not([hidden],[data-minimized]) #panel-minimize');
  if (minimize) return { target: [minimize] };
  return {
    target: [find('[aria-label="City help"]')],
    note: find('[data-restore], #panel-restore:not([hidden])')
      ? 'Minimized items wait in the bar at the bottom. Help is up here.'
      : 'Help is up here.',
  };
}

export const STEPS: Step[] = [
  {
    id: 'map',
    title: 'Read the map',
    view: 'map',
    text: () =>
      'Every building is an open session with a robot on its roof. Blue is Codex, orange is Claude. A green marker means it is working. Drag to look around, + and − to zoom.',
    find: () =>
      empty()
        ? { note: nobody() }
        : {
            target: [
              find('#district-view:not([hidden]) canvas') ??
                find('#tags .working-office') ??
                find('#tags .actor'),
            ],
          },
  },
  {
    id: 'next',
    title: 'See who needs you',
    view: 'map',
    text: () =>
      'The yellow button opens the next session that may need you. Errors come first, then questions, then long silences.',
    task: () => 'Press it.',
    find: findNext,
    watch: () => (conversation() ? 'open' : ''),
    done: (now) => now === 'open',
    leads: true,
  },
  {
    id: 'reply',
    title: 'Read, then reply',
    view: 'map',
    text: () =>
      simulated()
        ? 'This is the recent conversation, with the reply box below it. Replies are simulated and reach no agent.'
        : 'This is the recent conversation, with the reply box below it. A reply only goes out with Send or ⌘ Enter, and it can start work. The tour never types or sends.',
    task: () =>
      !simulated()
        ? ''
        : PUBLIC_DEMO
          ? 'Write something and press Simulate. The answer is scripted and stays here.'
          : 'Write something and press Simulate.',
    find: findReply,
    watch: () => text('#panel .composer [role="status"]'),
    done: (now) => now === SIMULATED,
  },
  {
    id: 'working',
    title: 'See who is working',
    view: 'map',
    text: () =>
      'Working lists everyone who is busy, with their background agents. Failed, Input and Check light up the matching buildings.',
    task: () => 'Select Working.',
    find: () => ({ target: [find('#lenses button:last-child')] }),
    watch: () => find('#lenses button:last-child')?.getAttribute('aria-pressed') ?? null,
    done: (now) => now === 'true',
  },
  {
    id: 'desk',
    title: 'Look someone up',
    view: 'desk',
    text: () =>
      'The Work desk has the same sessions as a list, including finished turns. Search covers titles, updates and session IDs. The filters narrow it down.',
    task: () => 'Search for a word or pick a filter.',
    find: findSearch,
    watch() {
      const search = document.querySelector<HTMLInputElement>(DESK + ' [type="search"]');
      const project = document.querySelector<HTMLSelectElement>(DESK + ' select');
      const filter = pressed(DESK + ' [aria-label="Work filters"]');
      // The number in a filter changes on its own.
      const name = filter?.textContent?.replace(/[\d?]+$/, '');
      return search && name ? [search.value, project?.value, name].join('\n') : null;
    },
    // A search can already be in progress on the first observed frame.
    done: (now, before) => now !== before || !now.startsWith('\n'),
  },
  {
    id: 'snooze',
    title: 'Snooze what can wait',
    view: 'desk',
    text: () =>
      'Snooze hides a session for an hour, or until something new happens there. Only this browser knows about it. The Hidden filter keeps the list.',
    task: () => 'Snooze this one if you like.',
    find: findSnooze,
    watch: () =>
      String(
        Object.values(readPreferences()).filter(({ until }) => until > Date.now()).length,
      ),
    done: (now, before) => Number(now) > Number(before),
  },
  {
    id: 'briefing',
    title: 'Catch up',
    view: 'briefing',
    text: () =>
      'The briefing says what changed since your last check-in. "Mark as caught up" starts the next report from here.' +
      (PUBLIC_DEMO
        ? ''
        : ' Press it when you have read this one. The tour leaves it alone.'),
    task: () => (PUBLIC_DEMO ? 'Read it, then mark it as caught up.' : ''),
    find: () => ({ target: [find(DESK + ' [data-tour="check-in"]')] }),
    watch: () =>
      /^Checked in/.test(text(DESK + ' [data-tour="checked-in"]')) ? 'saved' : '',
    done: (now, before) => PUBLIC_DEMO && now !== before,
  },
  {
    id: 'district',
    title: 'Walk around a district',
    view: 'map',
    text: () =>
      'Pick a district or turn right from the overview to explore the busiest one. Use 2D to keep your place or Overview to see the whole harbor.',
    task: () => 'Turn the view with the round arrows, or press Q or E.',
    find: findTurn,
    watch: () => text('#bearing'),
    done: (now, before) => now !== before,
  },
  {
    id: 'windows',
    title: 'Put it away',
    view: null,
    text: () =>
      'Minimize keeps the inspector or Work desk in the bottom bar, just as it was. The ? at the top of the map has help and this tour.',
    task: () => 'Minimize the inspector or Work desk.',
    find: findBar,
    watch: () =>
      find('section[data-minimized="false"], #panel:not([hidden],[data-minimized])')
        ? 'window'
        : 'map',
    done: (now, before) => now === 'map' && before === 'window',
  },
];

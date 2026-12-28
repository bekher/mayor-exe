import { HOME } from '../desktop/routes.ts';
import { PUBLIC_DEMO } from '../live/edition.ts';

/** The text of Help. The two editions differ in where sessions come from and what a reply does. */
export function Manual() {
  return (
    <>
      <b>{PUBLIC_DEMO ? 'A city of fictional agents' : 'Local agent dashboard'}</b>
      {PUBLIC_DEMO && (
        <p>
          This demo runs in your browser alone. Its agents are made up, and nothing you
          write is sent anywhere.
        </p>
      )}
      <p>
        {PUBLIC_DEMO ? 'Districts' : 'Monitored districts'} have one robot-topped building
        per open session. Select it for recent conversation history. Select a district for
        its full roster, including finished turns. Open the desk to restore hidden
        sessions.
      </p>
      <p>
        ! Error　 ? Possible input　 … Check progress
        <br />▶ Working　 Ⅱ Idle or interrupted
      </p>
      <p>
        Traffic queues mark errors and possible questions. Silence for ten minutes prompts
        a check.{!PUBLIC_DEMO && ' Status is inferred from local events.'}
      </p>
      <p>
        {PUBLIC_DEMO
          ? 'Use Simulate or ⌘ Enter to try a reply. The answer is scripted.'
          : 'Use Send or ⌘ Enter to reply to a selected agent.'}{' '}
        Enter adds a new line. Select Working to see running sessions and their background
        agents. Green markers show active offices and the number of recent background
        agents. Press N for the next item, drag to pan, scroll to zoom and press 0 for the
        overview.
      </p>
      <p>
        Pick a district or office, then turn in 3D with the curved arrows, Q and E or a
        two-finger twist. From the overview, a turn focuses the busiest district. Press F
        to recenter, choose 2D to keep your selection or press Escape to step back.
      </p>
      <p>Minimize the desk or inspector to keep it in the bottom bar and return later.</p>
      {PUBLIC_DEMO && (
        <p>
          {/* Files that only the public build has. */}
          <a href={HOME + 'LICENSE.txt'} target="_blank" rel="noopener noreferrer">
            License
          </a>{' '}
          <a
            href={HOME + 'THIRD_PARTY_NOTICES.txt'}
            target="_blank"
            rel="noopener noreferrer"
          >
            Third-party notices
          </a>
        </p>
      )}
    </>
  );
}

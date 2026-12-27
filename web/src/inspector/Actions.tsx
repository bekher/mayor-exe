import { HOME } from '../desktop/routes.ts';
import { useState } from 'react';
import { resumeCommand, type SessionView } from '../../../shared/sessions.ts';
import { PUBLIC_DEMO } from '../live/edition.ts';
import type { City } from '../live/useCity.ts';
import ui from '../ui/ui.module.css';
import css from './Inspector.module.css';

interface Props {
  session: SessionView;
  city: City;
  /** The host has a reply form, so there is no link to the city's. */
  replies?: boolean;
}

export function Actions({ session: t, city, replies }: Props) {
  const [copy, setCopy] = useState<'copied' | 'manual' | null>(null);
  const [blocked, setBlocked] = useState(false);
  // Demo sessions exist in no provider.
  const demo = PUBLIC_DEMO || city.snapshot?.demo;
  const command = PUBLIC_DEMO ? '' : resumeCommand(t);

  async function copyCommand() {
    try {
      await navigator.clipboard.writeText(command);
      setCopy('copied');
    } catch {
      setCopy('manual');
    }
  }
  const hide = (until: number) => setBlocked(!city.hide(t, until));

  return (
    <div className={css.actions}>
      {!demo && t.provider === 'Codex' && (
        <a className={ui.button} href={'codex://threads/' + t.thread}>
          Open in Codex ↗
        </a>
      )}
      {!replies && (
        <a className={ui.button} href={HOME + '#' + encodeURIComponent(t.id)}>
          Open in city{!demo && ' to reply'}
        </a>
      )}
      {!demo && (
        <button
          type="button"
          className={ui.button}
          onClick={copyCommand}
          title="Resume manually in a terminal. Check for an existing session first."
        >
          {copy === 'copied' ? 'Copied' : 'Copy resume command'}
        </button>
      )}

      <button
        type="button"
        className={ui.button}
        onClick={() => setBlocked(!city.pin(t, !t.pinned))}
        title="Keep in Pinned while this session is on the desk. Saved in this browser."
      >
        {t.pinned ? 'Unpin' : 'Pin for follow-up'}
      </button>
      {t.hidden ? (
        <button
          type="button"
          className={ui.button}
          onClick={() => setBlocked(!city.restore(t))}
        >
          Restore locally
        </button>
      ) : (
        <>
          <button
            type="button"
            className={ui.button}
            onClick={() => hide(Date.now() + 3600000)}
          >
            Snooze 1h
          </button>
          <button
            type="button"
            className={ui.button}
            onClick={() => hide(Number.MAX_SAFE_INTEGER)}
          >
            Dismiss locally
          </button>
        </>
      )}

      {copy === 'manual' && <code className={css.command}>{command}</code>}
      <span role="status">{blocked && 'Browser storage unavailable'}</span>
    </div>
  );
}

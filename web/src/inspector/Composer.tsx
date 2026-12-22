import { useId, useSyncExternalStore, type KeyboardEvent } from 'react';
import type { ReplyStatus, Session } from '../../../shared/contracts.ts';
import { sendReply } from '../live/api.ts';
import ui from '../ui/ui.module.css';
import css from './Composer.module.css';

const MESSAGES: Record<ReplyStatus, string> = {
  accepted: 'Claude accepted the reply. Check the conversation for receipt.',
  queued: 'Queued in Codex. Check the thread for progress.',
  confirmed: 'Reply confirmed in the conversation.',
  pending: 'Another reply is already being sent.',
  unavailable: 'Session connection changed. Check the destination before retrying.',
  invalid: 'Enter a message of up to 8,000 characters.',
  uncertain: 'Delivery uncertain. Check the conversation before sending again.',
  simulated: 'Simulated. Nothing was sent to an agent.',
};
/** These clear the draft. */
const DONE: ReplyStatus[] = ['queued', 'accepted', 'confirmed', 'simulated'];

interface Draft {
  text: string;
  feedback: string;
  pending: boolean;
}
const EMPTY: Draft = { text: '', feedback: '', pending: false };

// Drafts and delivery feedback live only for this tab, keyed by exact session.
// They sit outside React so a pending send outlives the form that started it.
const drafts = new Map<string, Draft>();
const listeners = new Set<() => void>();
const draftOf = (id: string) => drafts.get(id) ?? EMPTY;
function update(id: string, change: Partial<Draft>) {
  drafts.set(id, { ...draftOf(id), ...change });
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function send({ id, replyToken: token = '' }: Session, demo?: boolean) {
  const { text, pending } = draftOf(id);
  const message = text.trim();
  if (!message || pending || (!token && !demo)) return;
  update(id, { pending: true, feedback: demo ? 'Simulating…' : 'Sending…' });
  const status = await sendReply({ id, token, message });
  // Nothing in the demo can receive a reply, so no answer may claim a delivery.
  const result = demo ? 'simulated' : status;
  update(id, {
    pending: false,
    feedback: MESSAGES[result] ?? MESSAGES.uncertain,
    ...(DONE.includes(result) && { text: '' }),
  });
}

export function Composer({ session: t, demo }: { session: Session; demo?: boolean }) {
  const { text, feedback, pending } = useSyncExternalStore(subscribe, () =>
    draftOf(t.id),
  );
  const statusId = useId();
  const hint = demo
    ? 'Demo · replies are simulated and reach no agent'
    : !t.replyToken
      ? 'Enable Remote Control in the open Claude session to reply.'
      : (t.provider === 'Claude'
          ? 'Claude Remote Control'
          : 'Codex · queue and try to resume') + ' · ⌘ Enter to send';
  function keyDown(e: KeyboardEvent) {
    if (
      e.key !== 'Enter' ||
      !(e.metaKey || e.ctrlKey) ||
      e.repeat ||
      e.nativeEvent.isComposing
    )
      return;
    e.preventDefault();
    send(t, demo);
  }
  return (
    <div className={css.composer}>
      <textarea
        className={ui.field}
        rows={2}
        maxLength={8000}
        value={text}
        readOnly={pending}
        placeholder={demo ? 'Simulate a reply…' : 'Reply to ' + t.provider + '…'}
        aria-label={'Reply to ' + t.provider + ' · ' + t.text}
        aria-describedby={statusId}
        onChange={(e) => update(t.id, { text: e.target.value, feedback: '' })}
        onKeyDown={keyDown}
      />
      <button
        type="button"
        className={ui.button}
        disabled={pending || !text.trim() || (!t.replyToken && !demo)}
        onClick={() => send(t, demo)}
      >
        {demo ? 'Simulate' : 'Send'}
      </button>
      <small id={statusId} role="status">
        {feedback || hint}
      </small>
    </div>
  );
}

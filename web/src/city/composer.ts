import { voice } from '../live/voice.ts';
import type { ReplyStatus } from '../../../shared/contracts.ts';
import type { SessionView } from '../../../shared/sessions.ts';
import { sendReply } from '../live/api.ts';
import { PUBLIC_DEMO } from '../live/edition.ts';
import { button, el } from './dom.ts';

/** The tour recognises a simulated reply by this. */
export const SIMULATED = 'Simulated. Nothing was sent to an agent.';

/** The public demo can only simulate, so it carries no other answer. */
const MESSAGES: Partial<Record<ReplyStatus, string>> = PUBLIC_DEMO
  ? { simulated: SIMULATED }
  : {
      simulated: SIMULATED,
      accepted: 'Claude accepted the reply. Check the conversation for receipt.',
      queued: 'Queued in Codex. Check the thread for progress.',
      confirmed: 'Reply confirmed in the conversation.',
      pending: 'Another reply is already being sent.',
      unavailable: 'Session connection changed. Check the destination before retrying.',
      invalid: 'Enter a message of up to 8,000 characters.',
      uncertain: 'Delivery uncertain. Check the conversation before sending again.',
    };

/** These clear the draft. */
const DONE: ReplyStatus[] = ['queued', 'accepted', 'confirmed', 'simulated'];

interface Composer {
  box: HTMLElement;
  /** Takes over the current reply token. */
  update(token: string | undefined): void;
}

/** Reply forms. Drafts and delivery feedback live only for this tab, keyed by exact session. */
export function createComposers() {
  const composers = new Map<string, Composer>();

  return (t: SessionView, demo: boolean) => {
    let composer = composers.get(t.id);
    if (!composer) {
      composer = createComposer(t, demo);
      composers.set(t.id, composer);
    }
    composer.update(t.replyToken);
    return composer.box;
  };
}

function createComposer({ id, provider, text }: SessionView, demo: boolean): Composer {
  let token: string | undefined;
  let pending = false;
  let feedback = '';

  const input = el('textarea');
  input.rows = 2;
  input.maxLength = 8000;
  input.placeholder = demo ? 'Try a simulated reply…' : 'Reply to ' + provider + '…';
  input.setAttribute('aria-label', 'Reply to ' + provider + ' · ' + text);
  const send = button(demo ? 'Simulate' : 'Send', () => void submit());
  const status = el('small');
  status.setAttribute('role', 'status');

  const box = el('div', 'composer', input, send, status);
  const view =
    !demo && voice
      ? {
          box,
          input,
          send,
          status,
          paint,
          get token() {
            return token;
          },
          get pending() {
            return pending;
          },
          get feedback() {
            return feedback;
          },
          set feedback(value: string) {
            feedback = value;
          },
        }
      : undefined;
  if (view) voice?.attach(view);

  function hint() {
    if (PUBLIC_DEMO || demo) return 'Demo · replies are simulated and reach no agent.';
    if (!token) return 'Enable Remote Control in the open Claude session to reply.';
    const route =
      provider === 'Claude' ? 'Claude Remote Control' : 'Codex · queue and try to resume';
    return route + ' · ⌘ Enter to send';
  }

  function paint() {
    if (view && voice) return voice.paint(view, feedback || hint());
    input.readOnly = pending;
    send.disabled = pending || !input.value.trim() || !(token || demo);
    status.textContent = feedback || hint();
  }

  /** One attempt, never repeated. */
  async function submit() {
    if (voice?.current === view && view) return voice?.cancel();
    const message = input.value.trim();
    if (!message || pending || !(token || demo)) return;
    pending = true;
    feedback = demo ? 'Simulating…' : 'Sending…';
    paint();

    const answer = await sendReply({ id, token: token ?? '', message });
    // Nothing in the demo can receive a reply, so no answer may claim a delivery.
    const result = demo ? 'simulated' : answer;
    feedback = MESSAGES[result] ?? MESSAGES.uncertain ?? '';
    if (DONE.includes(result)) input.value = '';
    pending = false;
    paint();
  }

  input.addEventListener('input', () => {
    feedback = '';
    paint();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey) || e.repeat || e.isComposing)
      return;
    e.preventDefault();
    if (!view || voice?.current !== view) void submit();
  });

  return {
    box,
    update(next) {
      token = next;
      paint();
    },
  };
}

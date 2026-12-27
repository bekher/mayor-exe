// What the records of a session add up to: its state, the evidence and the journal events.
import type {
  ChildTask,
  JournalEvent,
  JournalKind,
  Session,
  SessionState,
} from '../contracts.ts';
import { partsOf, timeOf, type LogRow, type Message, type Payload } from './records.ts';

export type Mark = Pick<JournalEvent, 'kind' | 'at' | 'reason'>;
export interface Progress {
  at?: number;
  state?: SessionState;
  reason?: string;
  event?: string;
  /** The journal event of the latest record. Most have none. */
  mark?: Mark;
  title?: string;
  prompt?: string;
}

const recent = 600000;
const day = 86400000;
export const UNTITLED = 'Untitled session';
export const compact = (text: unknown, max = 420) =>
  typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, max) : '';

const kinds: Partial<Record<SessionState, JournalKind>> = {
  done: 'finished',
  decide: 'asked',
  failed: 'failed',
};
function record(
  s: Progress,
  at: number,
  state: SessionState,
  reason: string,
  message?: unknown,
) {
  if (!Number.isFinite(at)) return;
  s.at = at;
  s.state = state;
  s.reason = reason;
  s.event = compact(message) || reason;
  // Only the fixed reason reaches the journal, never the message.
  const kind = kinds[state];
  s.mark = kind && { kind, at, reason };
}
function finish(s: Progress, at: number, text: unknown) {
  if (typeof text === 'string' && /\?\s*$/.test(text)) {
    // The question is at the end, beyond the normal preview limit.
    const reply = text.trim();
    const end = reply.replace(/\s+/g, ' ');
    record(
      s,
      at,
      'decide',
      'Final reply ends in a question. Check whether a response is needed.',
      end.length > 420 ? '…' + end.slice(-419) : end,
    );
  } else record(s, at, 'done', 'Provider reported the end of a turn.', text);
}

export function codex(s: Progress, row: LogRow) {
  const p: Payload = row.payload || {};
  const at = timeOf(row);
  s.mark = undefined;
  if (row.type === 'response_item') {
    if (p.type === 'function_call' || p.type === 'custom_tool_call') {
      const ask = /request_user_input/.test(String(p.name));
      record(
        s,
        at,
        ask ? 'decide' : 'running',
        ask ? 'Requested user input' : 'Tool call · ' + compact(p.name, 70),
      );
    }
    if (p.type === 'function_call_output' || p.type === 'custom_tool_call_output')
      record(s, at, 'running', 'Tool returned a result');
    return;
  }
  if (row.type !== 'event_msg') return;
  switch (p.type) {
    case 'task_started':
      record(s, at, 'running', 'Turn started');
      break;
    case 'user_message':
      s.prompt = compact(p.message, 100);
      record(s, at, 'running', 'Received a message');
      break;
    case 'agent_message':
      record(s, at, 'running', 'Assistant update', p.message);
      break;
    case 'task_complete':
      finish(s, at, p.last_agent_message);
      break;
    case 'turn_aborted':
      record(s, at, 'waiting', 'Turn interrupted');
      break;
    case 'error':
      record(s, at, 'failed', 'Provider reported an error', p.message);
      break;
    case 'exec_approval_request':
    case 'apply_patch_approval_request':
      record(s, at, 'decide', 'Approval requested');
      break;
  }
}

export function claude(s: Progress, row: LogRow) {
  const at = timeOf(row);
  const m: Message = row.message || {};
  const last = partsOf(m).at(-1);
  s.mark = undefined;
  if (row.isSidechain || row.isMeta || row.isCompactSummary) return;
  const visible = last?.type === 'text' ? last.text : undefined;
  if (row.type === 'ai-title') s.title = compact(row.aiTitle, 100);
  if (row.type === 'user') {
    if (last?.type === 'tool_result') {
      record(
        s,
        at,
        last.is_error ? 'failed' : 'running',
        last.is_error ? 'Tool reported an error' : 'Tool returned a result',
      );
      // Agents usually recover from these on their own.
      s.mark = undefined;
    } else {
      const text = compact(typeof m.content === 'string' ? m.content : visible, 100);
      if (!text || text.startsWith('<')) return;
      s.prompt = text;
      record(s, at, 'running', 'Received a message');
    }
  }
  if (row.type !== 'assistant') return;
  if (row.isApiErrorMessage)
    return record(s, at, 'failed', 'Claude reported an API error');
  if (m.stop_reason === 'end_turn') {
    finish(s, at, visible);
    // The visible reply follows in its own record.
    if (last?.type === 'thinking') s.mark = undefined;
    return;
  }
  if (last?.type === 'tool_use') {
    const ask = last.name === 'AskUserQuestion' || last.name === 'ExitPlanMode';
    record(
      s,
      at,
      ask ? 'decide' : 'running',
      ask ? 'Input or plan approval requested' : 'Tool call · ' + compact(last.name, 70),
    );
  } else record(s, at, 'running', 'Assistant update', visible);
}

/** Unfinished background tasks by whether they still show activity, latest first. */
export function splitTasks(tasks: ChildTask[], now: number) {
  const sorted = [...tasks].sort((a, b) => b.at - a.at);
  return {
    background: sorted.filter((task) => now - task.at <= recent),
    quietTasks: sorted.filter((task) => now - task.at > recent),
  };
}

/**
 * What the records mean by now: old signals lose their weight, and recent background tasks
 * keep a session running. `background` comes from `splitTasks`.
 */
export function settle(
  { state, reason, at = 0 }: Progress,
  background: ChildTask[],
  now: number,
): Pick<Session, 'state' | 'reason' | 'at'> {
  // Without a time of its own, a session counts as current.
  const age = at ? now - at : 0;
  if (state === 'decide' && age > day) {
    state = 'waiting';
    reason = 'Older request · check the open session';
  }
  if (state === 'running' && age > recent) {
    state = 'quiet';
    reason = 'No progress observed for 10+ minutes. Last signal — ' + reason;
  }
  if (background.length) {
    at = Math.max(at, background[0].at);
    if (state !== 'failed' && state !== 'decide') {
      state = 'running';
      reason = 'Recent activity in unfinished Claude background agents';
    }
  }
  return { state: state || 'waiting', reason: reason || 'Unknown status', at };
}

// Fictional sessions as the records a provider would have written.
import type { Provider } from '../contracts.ts';

/** One log record: what happened, minutes ago, and its text, tool name or URL. */
export type Step = [
  'user' | 'say' | 'end' | 'tool' | 'toolError' | 'approval' | 'error' | 'abort' | 'pr',
  number,
  string?,
];
export interface Task {
  agent: string;
  name: string;
  ago: number;
  tool: string;
  active: boolean;
}
export interface Script {
  provider: Provider;
  n: number;
  cwd: string;
  title: string;
  branch?: string;
  steps: Step[];
  tasks?: Task[];
  active?: boolean;
}

const minute = 60000;

export const threadId = (provider: Provider, n: number) =>
  (provider === 'Codex' ? 'c0de0000' : 'c1a0de00') +
  '-0000-4000-8000-' +
  n.toString(16).padStart(12, '0');

export const sessionId = (provider: Provider, n: number) =>
  provider + '-' + threadId(provider, n);

/** What a session's directory has as its Git remote. */
export const remoteOf = (cwd: string) =>
  'https://github.com/example-org/' + cwd.split('/')[2] + '.git';

/** The first record of a Codex log. */
export const codexMeta = ({ provider, n, cwd, branch }: Script) => ({
  type: 'session_meta',
  payload: {
    id: threadId(provider, n),
    cwd,
    ...(branch && { git: { branch, repository_url: remoteOf(cwd) } }),
  },
});

export function row(
  { provider, n, cwd, branch }: Script,
  [kind, ago, text]: Step,
  now: number,
) {
  const timestamp = new Date(now - ago * minute).toISOString();
  if (provider === 'Codex') {
    if (kind === 'tool')
      return {
        timestamp,
        type: 'response_item',
        payload: { type: 'function_call', name: text, arguments: '{}' },
      };
    const payload = {
      user: { type: 'user_message', message: text },
      say: { type: 'agent_message', message: text },
      end: { type: 'task_complete', last_agent_message: text },
      approval: { type: 'exec_approval_request' },
      error: { type: 'error', message: text },
      abort: { type: 'turn_aborted' },
      toolError: null,
      pr: null,
    }[kind];
    return { timestamp, type: 'event_msg', payload };
  }
  const base = { timestamp, cwd, sessionId: threadId(provider, n), gitBranch: branch };
  if (kind === 'pr') return { ...base, type: 'pr-link', prUrl: text };
  if (kind === 'user')
    return { ...base, type: 'user', message: { role: 'user', content: text } };
  if (kind === 'toolError')
    return {
      ...base,
      type: 'user',
      message: {
        role: 'user',
        content: [{ type: 'tool_result', is_error: true, content: 'exit 1' }],
      },
    };
  if (kind === 'error')
    return {
      ...base,
      type: 'assistant',
      isApiErrorMessage: true,
      message: { content: [{ type: 'text', text }] },
    };
  return {
    ...base,
    type: 'assistant',
    message: {
      role: 'assistant',
      stop_reason: kind === 'tool' ? 'tool_use' : kind === 'end' ? 'end_turn' : null,
      content: [
        kind === 'tool'
          ? { type: 'tool_use', name: text, input: {} }
          : { type: 'text', text },
      ],
    },
  };
}

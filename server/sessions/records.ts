// Shapes of the provider files the server reads. They come from other programs and change
// between versions, so every field is optional and anything used as text, a name or an ID
// stays unknown until checked.

export interface Part {
  type?: string;
  text?: unknown;
  name?: unknown;
  is_error?: unknown;
}

/** Claude's `message`. `content` is either text or a list of parts. */
export interface Message {
  content?: unknown;
  stop_reason?: unknown;
}

/** Codex's `payload`. */
export interface Payload {
  type?: string;
  name?: unknown;
  message?: unknown;
  last_agent_message?: unknown;
  id?: unknown;
  cwd?: unknown;
  git?: { branch?: unknown; repository_url?: unknown } | null;
}

/** One line of a Codex or Claude log. */
export interface LogRow {
  type?: string;
  timestamp?: unknown;
  payload?: Payload | null;
  message?: Message | null;
  cwd?: unknown;
  sessionId?: unknown;
  agentId?: unknown;
  gitBranch?: unknown;
  prUrl?: unknown;
  aiTitle?: unknown;
  isMeta?: unknown;
  isCompactSummary?: unknown;
  isSidechain?: unknown;
  isApiErrorMessage?: unknown;
}

/**
 * `~/.claude/sessions/<pid>.json`. Its directory, session ID and process ID are checked
 * before use.
 */
export interface ClaudeProcess {
  pid: number;
  sessionId: string;
  cwd: string;
  updatedAt: number;
  name?: unknown;
  status?: string;
  procStart?: string;
  bridgeSessionId?: string;
}

/** Metadata next to the log of a Claude background agent. */
export interface TaskMeta {
  finished?: unknown;
  requestShape?: unknown;
  description?: unknown;
}

export const partsOf = (message?: Message | null): Part[] =>
  Array.isArray(message?.content) ? message.content : [];
/** Milliseconds, or NaN when the record has no usable time. */
export const timeOf = (row: LogRow) => Date.parse(String(row.timestamp));

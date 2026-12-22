import { execFile, execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import type { ReplyRequest, ReplyStatus } from '../../shared/contracts.ts';
import type { ClaudeProcess } from '../../shared/logs/records.ts';
import type { Observer } from './observer.ts';

export interface RunResult {
  ok: boolean;
  stdout: string;
  stderr: string;
}
export type Run = (program: string, args: string[], input?: string) => Promise<RunResult>;
export type Verify = (proc: ClaudeProcess) => boolean;

// Never accept a CLI, working directory or bridge address from the browser.
export function verifiedClaude(proc: ClaudeProcess | undefined) {
  if (!proc || !Number.isInteger(proc.pid) || proc.pid <= 1) return false;
  // The bridge becomes a CLI argument and comes from an unchecked file.
  if (
    typeof proc.bridgeSessionId !== 'string' ||
    !/^(session_|cse_)[a-zA-Z0-9]+$/.test(proc.bridgeSessionId)
  )
    return false;
  try {
    const result = execFileSync(
      '/bin/ps',
      ['-p', String(proc.pid), '-o', 'lstart=', '-o', 'comm='],
      { env: { LC_ALL: 'C', TZ: 'UTC' }, encoding: 'utf8', timeout: 3000 },
    )
      .trim()
      .split(/\s+/);
    return (
      result.slice(0, 5).join(' ') === proc.procStart?.trim().replace(/\s+/g, ' ') &&
      result.slice(5).join(' ').split('/').at(-1) === 'claude'
    );
  } catch {
    return false;
  }
}

function cli(program: string, args: string[], input?: string): Promise<RunResult> {
  return new Promise((resolve) => {
    const child = execFile(
      program,
      args,
      { timeout: 45000, maxBuffer: 512 * 1024 },
      (error, stdout, stderr) => {
        resolve({ ok: !error, stdout, stderr });
      },
    );
    child.stdin?.on('error', () => {});
    child.stdin?.end(input);
  });
}

export function replies(scan: Observer, run: Run = cli, verify: Verify = verifiedClaude) {
  const tokens = new Map<string, string>(),
    pending = new Set<string>();
  /** A fresh scan, with a token on each session that can receive a reply. */
  function list() {
    const data = scan();
    const keep = new Set<string>();
    for (const session of data.sessions) {
      const proc = scan.process(session.id);
      if (session.provider === 'Claude' && !proc?.bridgeSessionId) continue;
      const identity = JSON.stringify([
        session.id,
        proc?.pid,
        proc?.procStart,
        proc?.bridgeSessionId,
      ]);
      if (!tokens.has(identity)) tokens.set(identity, randomUUID());
      session.replyToken = tokens.get(identity);
      keep.add(identity);
    }
    for (const identity of tokens.keys())
      if (!keep.has(identity)) tokens.delete(identity);
    return data;
  }
  /** One delivery attempt, never repeated. The request comes from the browser unchecked. */
  async function send({
    id,
    token,
    message,
  }: { [K in keyof ReplyRequest]?: unknown }): Promise<{ status: ReplyStatus }> {
    if (
      typeof message !== 'string' ||
      !message.trim() ||
      message.length > 8000 ||
      message.includes('\0')
    )
      return { status: 'invalid' };
    const session = list().sessions.find((s) => s.id === id);
    if (!session || !token || token !== session.replyToken)
      return { status: 'unavailable' };
    if (pending.has(session.id)) return { status: 'pending' };
    pending.add(session.id);
    try {
      const text = message.trim();
      if (session.provider === 'Codex') {
        const result = await run('codex', [
          'queue',
          '--thread',
          session.thread,
          '--message=' + text,
          '--resume',
        ]);
        return { status: result.ok ? 'queued' : 'uncertain' };
      }
      const proc = scan.process(session.id);
      if (!proc?.bridgeSessionId || !verify(proc)) return { status: 'unavailable' };
      const bridge = proc.bridgeSessionId;
      const sentAt = Date.now();
      const result = await run('claude', ['-p', '--cloud', bridge], text);
      list();
      const received = scan
        .history(session.id)
        ?.entries.some(
          (entry) =>
            entry.role === 'user' &&
            entry.at >= sentAt &&
            (entry.text === text ||
              entry.text === 'Another Claude session sent a message:\n' + text),
        );
      if (received) return { status: 'confirmed' };
      if (
        result.ok &&
        result.stdout.includes(bridge) &&
        result.stdout.includes('Sent to cloud session')
      )
        return { status: 'accepted' };
      return { status: 'uncertain' };
    } catch {
      return { status: 'uncertain' };
    } finally {
      pending.delete(session.id);
    }
  }
  return { list, send };
}

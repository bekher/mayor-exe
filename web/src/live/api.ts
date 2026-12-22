import type {
  History,
  Journal,
  ReplyRequest,
  ReplyStatus,
  Snapshot,
} from '../../../shared/contracts.ts';

const headers = { 'X-Mayor-Exe': '1' };

async function read<T>(path: string, timeout = 8000): Promise<T> {
  const response = await fetch(path, { headers, signal: AbortSignal.timeout(timeout) });
  if (!response.ok) throw Error(path + ' returned ' + response.status);
  return response.json();
}

async function command<T>(path: string, body: unknown, timeout: number): Promise<T> {
  const response = await fetch(path, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw Error(path + ' returned ' + response.status);
  return response.json();
}

/** Only Desk snapshots trigger the once-a-minute GitHub read. */
export const fetchSnapshot = (pulls: boolean) =>
  read<Snapshot>(pulls ? '/api/sessions?desk' : '/api/sessions');
export const fetchHistory = (id: string) =>
  read<History>('/api/history/' + encodeURIComponent(id), 10000);
export const fetchJournal = () => read<Journal>('/api/briefing');
export const saveCheckpoint = (at: number) =>
  command<{ checkpoint: number }>('/api/checkpoint', { at }, 8000);

/** Never retried. A lost response is uncertain, since the message may have arrived. */
export async function sendReply(request: ReplyRequest): Promise<ReplyStatus> {
  try {
    return (await command<{ status: ReplyStatus }>('/api/reply', request, 60000)).status;
  } catch {
    return 'uncertain';
  }
}

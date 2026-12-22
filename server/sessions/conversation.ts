import MarkdownIt from 'markdown-it';
import type { RendererRule } from 'markdown-it';
import type { History, Provider } from '../../shared/contracts.ts';
import { partsOf, timeOf, type LogRow } from './records.ts';

/** A visible message before rendering, or a run of tool calls by name. */
export type Entry =
  | { role: 'user' | 'assistant'; at: number; text: string }
  | { role: 'tool'; at: number; count: number; names: string[] };
/** The bounded window kept for one session. */
export interface Conversation {
  provider: Provider;
  entries?: Entry[];
  characters?: number;
  earlier?: boolean;
}

// Local transcripts are untrusted. No embedded HTML, external images or app links.
const markdown = new MarkdownIt({ html: false }).disable('image');
markdown.validateLink = (url) => /^https?:\/\//i.test(url);
markdown.renderer.rules.link_open = (tokens, i, options, env, renderer) => {
  tokens[i].attrSet('target', '_blank');
  tokens[i].attrSet('rel', 'noopener noreferrer');
  return renderer.renderToken(tokens, i, options);
};
// The browser policy blocks inline styles, including column alignment.
const cell: RendererRule = (tokens, i, options, env, renderer) => {
  const align = /^text-align:(\w+)$/.exec(String(tokens[i].attrGet('style') ?? ''))?.[1];
  if (align) tokens[i].attrs = [['align', align]];
  return renderer.renderToken(tokens, i, options);
};
markdown.renderer.rules.th_open = cell;
markdown.renderer.rules.td_open = cell;

const toolName = (name: unknown) =>
  typeof name === 'string' ? name.slice(0, 80) : undefined;

export function remember(s: Conversation, row: LogRow) {
  const at = timeOf(row);
  if (!Number.isFinite(at)) return;
  const entries = (s.entries ??= []);
  function add(role: Entry['role'], raw: unknown) {
    if (typeof raw !== 'string' || !raw.trim()) return;
    const text =
      raw.length > 32000 ? raw.slice(0, 32000) + '\n\n… [message truncated]' : raw.trim();
    const prev = entries.at(-1);
    if (role === 'tool' && prev?.role === 'tool') {
      prev.count++;
      prev.at = at;
      if (!prev.names.includes(text) && prev.names.length < 6) prev.names.push(text);
      return;
    }
    if (role === 'assistant' && prev?.role === 'assistant' && prev.text === text) return;
    entries.push(
      role === 'tool' ? { role, at, count: 1, names: [text] } : { role, at, text },
    );
    let characters = (s.characters || 0) + text.length;
    while (entries.length > 100 || characters > 192000) {
      const first = entries.shift();
      if (!first) break;
      characters -= first.role === 'tool' ? first.names[0].length : first.text.length;
      s.earlier = true;
    }
    s.characters = characters;
  }
  if (s.provider === 'Codex') {
    const p = row.payload || {};
    if (row.type === 'event_msg') {
      if (p.type === 'user_message') add('user', p.message);
      if (p.type === 'agent_message') add('assistant', p.message);
      if (p.type === 'task_complete') add('assistant', p.last_agent_message);
    }
    if (
      row.type === 'response_item' &&
      (p.type === 'function_call' || p.type === 'custom_tool_call')
    )
      add('tool', toolName(p.name));
    return;
  }
  const role = row.type;
  if (
    (role !== 'assistant' && role !== 'user') ||
    row.isMeta ||
    row.isCompactSummary ||
    row.isSidechain
  )
    return;
  const content = row.message?.content;
  if (typeof content === 'string' && !content.startsWith('<')) add(role, content);
  for (const part of partsOf(row.message)) {
    if (part.type === 'text') add(role, part.text);
    if (part.type === 'tool_use' && role === 'assistant')
      add('tool', toolName(part.name));
  }
}

export function renderHistory(history: { entries: Entry[]; earlier: boolean }): History {
  return {
    earlier: history.earlier,
    entries: history.entries.map((entry) => {
      if (entry.role === 'tool') return entry;
      const { text, ...rest } = entry;
      return { ...rest, html: markdown.render(text) };
    }),
  };
}

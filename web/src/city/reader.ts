import type { HistoryEntry } from '../../../shared/contracts.ts';
import { plural, shortTime, type SessionView } from '../../../shared/sessions.ts';
import { fetchHistory } from '../live/api.ts';
import { button, el } from './dom.ts';

interface Conversation {
  id: string;
  box: HTMLElement;
  log: HTMLElement;
  /** Loaded or in flight. Null after a failure, so the next change retries. */
  version: number | null;
  toggle(): void;
}

const atBottom = (log: HTMLElement) =>
  log.scrollHeight - log.scrollTop - log.clientHeight < 30;
const topIn = (log: HTMLElement, element: Element) =>
  element.getBoundingClientRect().top - log.getBoundingClientRect().top;

/**
 * The recent conversation of one session at a time. The same nodes are shown again after
 * the panel around them was rebuilt, which keeps the scroll position and a text selection.
 */
export function createReader(isActive: () => boolean) {
  let current: Conversation | null = null;

  function open(id: string): Conversation {
    const log = el('div', 'transcript', 'Loading recent messages…');
    log.tabIndex = 0;
    log.setAttribute('role', 'region');
    log.setAttribute('aria-label', 'Recent messages');

    const box = el('div', 'reader');
    const latest = button('Latest ↓', () => (log.scrollTop = log.scrollHeight));
    const expand = button('Expand ↗', toggle);
    const close = button('×', toggle, 'control');
    close.title = 'Close expanded conversation';
    close.setAttribute('aria-label', close.title);
    close.hidden = true;

    function toggle() {
      const pinned = atBottom(log);
      const anchor = [...log.children].find((child) => {
        return child.getBoundingClientRect().bottom > log.getBoundingClientRect().top;
      });
      const offset = anchor ? topIn(log, anchor) : 0;

      const wide = box.classList.toggle('wide');
      expand.hidden = wide;
      close.hidden = !wide;
      if (wide) {
        box.setAttribute('role', 'dialog');
        box.setAttribute('aria-modal', 'true');
        box.setAttribute('aria-label', 'Conversation');
      } else
        for (const name of ['role', 'aria-modal', 'aria-label'])
          box.removeAttribute(name);
      (wide ? close : expand).focus({ preventScroll: true });

      if (pinned) log.scrollTop = log.scrollHeight;
      else if (anchor) log.scrollTop += topIn(log, anchor) - offset;
    }

    box.append(
      el('div', 'reader-bar', el('span', '', 'Conversation'), latest, expand, close),
      log,
    );
    return { id, box, log, version: null, toggle };
  }

  async function load(reader: Conversation, t: SessionView) {
    const version = t.revision ?? t.at;
    if (reader.version === version) return;
    reader.version = version;
    const outdated = () => reader !== current || reader.version !== version;
    const { log } = reader;
    try {
      const { entries, earlier } = await fetchHistory(t.id);
      if (outdated()) return;
      const pinned = atBottom(log);
      const { scrollTop } = log;
      log.replaceChildren(
        ...(earlier ? ['Showing the most recent conversation only.'] : []),
        ...(entries.length ? [] : [t.event]),
        ...entries.map((entry) => entryNode(entry, t.provider)),
      );
      log.scrollTop = pinned ? log.scrollHeight : scrollTop;
    } catch {
      if (outdated()) return;
      log.textContent = 'History unavailable. ' + t.event;
      reader.version = null;
    }
  }

  // The expanded reader covers the page, so page shortcuts and Tab stay inside it.
  function keyDown(e: KeyboardEvent) {
    if (!isActive() || !current?.box.isConnected) return;
    const { box, toggle } = current;
    if (!box.classList.contains('wide')) return;
    if (e.key === 'Escape') toggle();
    if (e.key === 'Tab') {
      const stops = [
        ...box.querySelectorAll<HTMLElement>(
          'a[href], button:not([hidden]), [tabindex="0"]',
        ),
      ];
      const edge = stops.at(e.shiftKey ? 0 : -1);
      if (document.activeElement === edge || !box.contains(document.activeElement)) {
        e.preventDefault();
        stops.at(e.shiftKey ? -1 : 0)?.focus();
      }
    }
    if (!e.ctrlKey && !e.metaKey) e.stopImmediatePropagation();
  }
  window.addEventListener('keydown', keyDown, true);

  return {
    show(t: SessionView) {
      if (current?.id !== t.id) current = open(t.id);
      void load(current, t);
      return current.box;
    },

    /** Taking nodes out of the page resets their scroll position. Returns a way to put it back. */
    keepScroll() {
      const reader = current;
      if (!reader?.box.isConnected) return () => {};
      const { scrollTop } = reader.log;
      return () => {
        if (reader === current) reader.log.scrollTop = scrollTop;
      };
    },

    dispose() {
      window.removeEventListener('keydown', keyDown, true);
    },
  };
}

function entryNode(e: HistoryEntry, provider: string) {
  const who =
    e.role === 'tool'
      ? plural(e.count, 'tool call') + ' · ' + e.names.join(', ')
      : e.role === 'user'
        ? 'You'
        : provider;
  const node = el('div', e.role, el('div', 'byline', who + ' · ' + shortTime(e.at)));
  // Rendered by the service from Markdown, with embedded HTML, images and other links disabled.
  if (e.role !== 'tool') node.insertAdjacentHTML('beforeend', e.html);
  return node;
}

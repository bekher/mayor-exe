// HTML labels above the canvas. They never take pointer events: the renderer checks
// their boxes itself, so dragging across a label still pans.
import type { Size } from '../scene/view.ts';
import { placeLabels, type Rect, type Tag } from './labels.ts';

/** Labels may cover a badge that is not `solid`, which is only a dot. */
export interface Caption {
  id: string;
  text: string;
  rank: number;
  badge: Rect;
  solid: boolean;
}
interface Entry {
  el: HTMLElement;
  text: string;
  width: number;
  height: number;
}

export class Overlay {
  private entries = new Map<string, Entry>();
  /** Labels on screen, most important first. */
  shown: Tag[] = [];
  hidden = 0;
  private container: HTMLElement | undefined;
  constructor(container?: HTMLElement) {
    this.container = container;
  }

  layout(captions: Caption[], size: Size) {
    if (!this.container) return;
    this.sync(captions);
    const labels: Tag[] = captions.map(({ id, rank, badge }) => {
      const { width, height } = this.entries.get(id)!;
      return {
        id,
        rank,
        width,
        height,
        left: badge.left + (badge.width - width) / 2,
        top: badge.top - height - 2,
      };
    });
    this.shown = placeLabels(
      labels,
      captions
        .filter((c) => c.solid)
        .map((c) => ({ id: c.id, rank: c.rank, ...c.badge })),
      size,
    );
    this.hidden = labels.length - this.shown.length;
    for (const { el } of this.entries.values()) el.style.visibility = 'hidden';
    for (const { id, left, top, rank } of this.shown) {
      const { style, dataset } = this.entries.get(id)!.el;
      style.visibility = 'visible';
      style.transform = `translate(${Math.round(left)}px,${Math.round(top)}px)`;
      style.zIndex = String(5 - rank);
      dataset.rank = String(rank);
    }
  }
  private sync(captions: Caption[]) {
    const present = new Set(captions.map((c) => c.id)),
      fresh: Entry[] = [];
    for (const [id, { el }] of this.entries)
      if (!present.has(id)) {
        el.remove();
        this.entries.delete(id);
      }
    for (const { id, text } of captions) {
      let entry = this.entries.get(id);
      if (entry?.text === text) continue;
      if (!entry) {
        entry = { el: document.createElement('span'), text, width: 0, height: 0 };
        this.container!.append(entry.el);
        this.entries.set(id, entry);
      }
      entry.text = entry.el.textContent = text;
      fresh.push(entry);
    }
    // Measure once per text, after all writes.
    for (const entry of fresh) {
      entry.width = entry.el.offsetWidth;
      entry.height = entry.el.offsetHeight;
    }
  }
  dispose() {
    for (const { el } of this.entries.values()) el.remove();
    this.entries.clear();
  }
}

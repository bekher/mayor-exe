// Connects the map, its panel and the local service. React only renders the frame around it.
import { needsYou, working, type SessionView } from '../../../shared/sessions.ts';
import { typing } from '../ui/typing.ts';
import { readLink, writeLink } from './address.ts';
import { terrain } from './art/terrain.ts';
import { createCamera } from './camera.ts';
import { button, part } from './dom.ts';
import { NO_DATA, watchSessions, type CityData } from './feed.ts';
import { createHarbor, type Harbor } from './harbor.ts';
import { createMarkers } from './markers.ts';
import { createPanel, isOpen, type Subject } from './panel.ts';
import { createReader } from './reader.ts';
import { createTraffic } from './traffic.ts';

export interface CityEngine {
  /** An inactive map neither polls nor moves, and leaves keys and the address alone. */
  setActive(active: boolean): void;
  dispose(): void;
}

/** The numbers on the map, for the welcome above it. */
export interface CityCounts {
  open: number;
  districts: number;
  working: number;
  needsYou: number;
}

/** Called when the numbers have changed. Null when there is no first answer. */
export type OnCounts = (counts: CityCounts | null) => void;

interface Lens {
  name: string;
  matches(t: SessionView): boolean;
}

/** Highlights on the map. Working opens a list instead. */
const LENSES: Lens[] = [
  { name: 'Failed', matches: (t) => t.state === 'failed' },
  { name: 'Input', matches: (t) => t.state === 'decide' },
  { name: 'Check', matches: (t) => t.state === 'quiet' },
];

/** Height of the bars above and below the map. */
const TOP = 72;
const BARS = 140;

const narrow = () => innerWidth <= 650;

/** @param root The element that contains the chrome of `CityMap`. */
export function startCity(root: HTMLElement, onCounts?: OnCounts): CityEngine {
  const map = part(root, '#map', HTMLElement);
  const scene = part(root, '#scene', SVGElement);
  const inspector = part(root, '#panel', HTMLElement);
  const content = part(root, '#panel-content', HTMLElement);
  const restore = part(root, '#panel-restore', HTMLButtonElement);
  const clock = part(root, '#clock', HTMLElement);
  const next = part(root, '#next', HTMLButtonElement);
  const listeners = new AbortController();
  const { signal } = listeners;

  let active = false;
  let data: CityData = NO_DATA;
  let harbor: Harbor | null = null;
  let layout = '';
  /** Null shows the whole city without a panel. */
  let subject: Subject | null = null;
  let minimized = false;
  /** The open session was already hidden when it was opened, so that is no reason to leave. */
  let openedHidden = false;
  let lens: Lens | null = null;
  /** A session from the address that is not open yet, or that does not exist. */
  let link: string | null = null;
  let resolved = false;
  let drawnFor = '';
  let reported = '';

  const reader = createReader(() => active);
  const panel = createPanel(content, reader, {
    onOpen: open,
    onHide: (t, until) => feed.hide(t, until),
  });
  const markers = createMarkers(part(root, '#tags', HTMLElement), {
    onDistrict: (i) => open({ kind: 'district', i }),
    onSession: openSession,
  });
  const camera = createCamera((view) => {
    scene.setAttribute('transform', `translate(${view.x} ${view.y}) scale(${view.z})`);
    markers.paint(view);
  });
  const feed = watchSessions({
    onData: receive,
    onStatus({ text, title, problem }) {
      clock.textContent = text;
      clock.title = title;
      clock.toggleAttribute('data-problem', problem);
      if (problem && !data.ready) report(null);
    },
  });
  const motion = part(root, '#motion', HTMLButtonElement);
  const traffic = createTraffic((paused) => {
    motion.textContent = paused ? 'Resume' : 'Pause';
    motion.title = motion.textContent + ' harbor traffic';
  });

  const selected = () => (subject?.kind === 'session' ? subject.id : null);
  const district = () => (subject && 'i' in subject ? subject.i : null);
  const openSessions = () => data.sessions.filter(isOpen);
  /** Errors first, then questions, then quiet sessions, which is how they are sorted. */
  const queue = () => data.sessions.filter(needsYou);

  // Camera

  /** The part of the map that the panel leaves free. */
  function bounds() {
    const covered = subject !== null && !minimized;
    const width = innerWidth - (covered && !narrow() ? inspector.offsetWidth + 28 : 0);
    const height =
      innerHeight - (covered && narrow() ? inspector.offsetHeight + 14 : 0) - BARS;
    return { x: width / 2, y: TOP + height / 2, width, height };
  }

  /** Fits the city, the district or the selected office. */
  function focusMap(animate = true) {
    if (!harbor) return;
    const { x, y, width, height } = bounds();
    const { city, sites } = harbor;
    const { scale } = sites[0];
    const i = district();
    const plan = i === null ? null : city.plans[i];
    const area = plan ?? city;
    const cx = plan ? plan.x : city.width / 2;
    const cy = plan ? plan.y - plan.top + plan.height / 2 : city.height / 2;
    const fit =
      Math.min(
        (width - 16) / (area.width + 20),
        Math.max(110, height - 20) / (area.height + 24),
        4,
      ) / scale;

    const id = selected();
    const office = id === null ? undefined : markers.find(id);
    if (!office) {
      camera.moveTo(
        { x: x - cx * scale * fit, y: y - cy * scale * fit, z: fit },
        animate,
      );
      return;
    }
    const z = Math.max(fit, Math.min(width / 240, height / 220, 3) / scale);
    camera.moveTo(
      { x: x - office.x * z, y: y - (office.y - 38 * scale) * z, z },
      animate,
    );
  }

  function zoom(factor: number, at: { x: number; y: number } = bounds()) {
    camera.zoom(factor, at.x, at.y);
  }

  // Drawing

  /** Lays the districts out again when their number of offices or the window's shape changes. */
  function arrange() {
    const tall = innerWidth / innerHeight < 0.85;
    const sessions = openSessions();
    const counts = data.districts.map((_, i) => sessions.filter((t) => t.i === i).length);
    const key = [tall, ...counts].join(',');
    if (harbor && key === layout) return false;
    layout = key;
    harbor = createHarbor(counts, tall);
    scene.innerHTML = terrain(harbor);
    return true;
  }

  /** Returns whether the map was laid out again. */
  function draw() {
    const changed = arrange();
    if (!harbor) return changed;
    const sessions = openSessions();
    traffic.update(harbor, scene, sessions);
    markers.draw({ harbor, data, district: district(), selected: selected() });

    part(root, '#crew', HTMLElement).textContent = sessions.length + ' agents';
    const count = queue().length;
    next.textContent = count ? 'Next · ' + count + ' need you' : 'All clear';
    part(root, '#demo', HTMLElement).hidden = !data.demo;
    drawLenses();
    if (data.ready && onCounts)
      report({
        open: sessions.length,
        districts: new Set(sessions.map((t) => t.i)).size,
        working: sessions.filter(working).length,
        needsYou: count,
      });
    return changed;
  }

  function report(counts: CityCounts | null) {
    const current = JSON.stringify(counts);
    if (current === reported) return;
    reported = current;
    onCounts?.(counts);
  }

  const lensButtons = LENSES.map((entry) =>
    button('', () => {
      lens = lens === entry ? null : entry;
      if (subject) open(null);
      else drawLenses();
    }),
  );
  const workingButton = button('', () =>
    open(subject?.kind === 'working' ? null : { kind: 'working' }),
  );
  part(root, '#lenses', HTMLElement).replaceChildren(...lensButtons, workingButton);

  function drawLenses() {
    const sessions = openSessions();
    LENSES.forEach((entry, k) => {
      const count = sessions.filter(entry.matches).length;
      lensButtons[k].textContent = entry.name + ' ' + count;
      lensButtons[k].setAttribute('aria-pressed', String(lens === entry));
    });
    const count = sessions.filter(working).length;
    workingButton.textContent = 'Working ' + count;
    workingButton.classList.toggle('active-count', count > 0);
    workingButton.setAttribute('aria-pressed', String(subject?.kind === 'working'));
    markers.highlight(lens && lens.matches);
  }

  /** Rebuilds the panel, keeping its scroll positions and focus when it shows the same thing. */
  function drawPanel() {
    inspector.hidden = !subject;
    inspector.toggleAttribute('data-minimized', minimized);
    restore.hidden = !subject || !minimized;
    if (!subject) {
      drawnFor = '';
      panel.clear();
      return;
    }

    const title = panel.title(subject, data);
    restore.textContent = title;
    restore.title = 'Restore inspector · ' + title;
    restore.setAttribute('aria-label', restore.title);

    const same = drawnFor === JSON.stringify(subject);
    drawnFor = JSON.stringify(subject);
    const focused = document.activeElement;
    const keepLog = reader.keepScroll();
    const { scrollTop } = scroller();
    panel.show(subject, data);
    if (same) keepLog();
    scroller().scrollTop = same ? scrollTop : 0;
    // The conversation and the reply form survive as the same elements.
    if (same && focused instanceof HTMLElement && content.contains(focused))
      focused.focus({ preventScroll: true });
  }

  /** Long rosters scroll as a whole, a session only above its reply form. */
  function scroller(): Element {
    return content.querySelector('.inspector-body') ?? inspector;
  }

  // Selection

  /** Shows something in the panel, or the whole city without one. */
  function open(next: Subject | null, animate = true) {
    subject = next;
    minimized = false;
    link = null;
    if (next) lens = null;
    openedHidden = data.sessions.some((t) => t.id === selected() && t.hidden);
    drawPanel();
    draw();
    if (active) writeLink(selected());
    focusMap(animate);
    // The chosen button may be gone. Keep the keyboard next to what it opened.
    const focused = document.activeElement;
    if (active && (focused === document.body || (!next && inspector.contains(focused))))
      (next ? inspector : map).focus({ preventScroll: true });
  }

  function openSession(t: SessionView) {
    open({ kind: 'session', i: t.i, id: t.id });
  }

  function openNext() {
    const waiting = queue();
    const at = waiting.findIndex((t) => t.id === selected());
    if (waiting.length) openSession(waiting[(at + 1) % waiting.length]);
    else open(null);
  }

  function overview() {
    lens = null;
    open(null);
  }

  function minimize() {
    minimized = true;
    drawPanel();
    focusMap();
    restore.focus({ preventScroll: true });
  }

  function restorePanel() {
    minimized = false;
    drawPanel();
    focusMap();
    inspector.focus({ preventScroll: true });
  }

  /** New data. The panel and the camera stay where they are as far as possible. */
  function receive(received: CityData) {
    const first = !data.ready;
    data = received;
    if (link && !resolved && openLink(!first)) return;

    const id = selected();
    if (id !== null) {
      const t = data.sessions.find((t) => t.id === id);
      if (t && !t.hidden) openedHidden = false;
      // It ended or was dismissed. Fall back to its district.
      const i = district();
      if (i !== null && (!t || (t.hidden && !openedHidden)))
        subject = { kind: 'district', i };
    }
    drawPanel();
    const changed = draw();
    if (active && !link) writeLink(selected());
    if (changed) focusMap(false);
    else if (camera.view) markers.paint(camera.view);
  }

  /** Opens the session from the address once. An unknown one stays in the address. */
  function openLink(animate: boolean) {
    resolved = true;
    const target = data.sessions.find((t) => t.id === link);
    if (!target) return false;
    open({ kind: 'session', i: target.i, id: target.id }, animate);
    return true;
  }

  /** The address has changed, or the map is back in front. */
  function follow() {
    const id = readLink();
    if (id === null || id === selected()) {
      link = null;
      writeLink(selected());
      // A link to the session behind a minimized inspector asks to see it.
      if (id !== null && minimized) restorePanel();
      return;
    }
    link = id;
    resolved = false;
    if (data.ready) openLink(true);
  }

  // Input

  function on(selector: string, action: () => void) {
    part(root, selector, HTMLElement).addEventListener('click', action, { signal });
  }
  on('#in', () => zoom(1.3));
  on('#out', () => zoom(1 / 1.3));
  on('#fit', overview);
  on('#home', overview);
  on('#crew', () => open({ kind: 'crews' }));
  on('#next', openNext);
  on('#motion', () => traffic.toggle());
  on('#panel-minimize', minimize);
  on('#panel-close', () => open(null));
  on('#panel-restore', restorePanel);

  interface Drag {
    x: number;
    y: number;
    from: { x: number; y: number; z: number };
    /** What a click here selects: a queue of cabs, or an island. */
    jam?: string;
    site?: string;
  }
  let drag: Drag | null = null;

  map.addEventListener(
    'pointerdown',
    (e) => {
      if (!(e.target instanceof Element) || e.target.closest('button')) return;
      camera.stop();
      if (!camera.view) return;
      const near = (selector: string) =>
        e.target instanceof Element
          ? (e.target.closest<SVGElement>(selector)?.dataset ?? {})
          : {};
      drag = {
        x: e.clientX,
        y: e.clientY,
        from: camera.view,
        jam: near('[data-jam]').jam,
        site: near('[data-site]').site,
      };
      map.setPointerCapture(e.pointerId);
    },
    { signal },
  );
  map.addEventListener(
    'pointermove',
    (e) => {
      if (!drag) return;
      const { from } = drag;
      camera.set({
        x: from.x + e.clientX - drag.x,
        y: from.y + e.clientY - drag.y,
        z: from.z,
      });
    },
    { signal },
  );
  map.addEventListener(
    'pointerup',
    (e) => {
      if (!drag) return;
      const { x, y, jam, site } = drag;
      drag = null;
      if (Math.hypot(e.clientX - x, e.clientY - y) >= 5) return;
      if (jam) {
        const t = openSessions().find((t) => t.id === jam);
        if (t) openSession(t);
      } else if (site !== undefined) open({ kind: 'district', i: Number(site) });
      else if (subject) open(null);
    },
    { signal },
  );
  map.addEventListener('pointercancel', () => (drag = null), { signal });
  map.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      zoom(Math.exp(-e.deltaY * 0.0015), { x: e.clientX, y: e.clientY });
    },
    { signal, passive: false },
  );

  function keyDown(e: KeyboardEvent) {
    if (!active || e.defaultPrevented || typing(e.target)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (part(root, 'dialog', HTMLDialogElement).open) return;
    if (e.target instanceof Element && e.target.closest('.composer')) return;

    switch (e.key) {
      case 'Escape': {
        const i = district();
        return open(selected() !== null && i !== null ? { kind: 'district', i } : null);
      }
      case '0':
        return open(null);
      case 'c':
        return overview();
      case 'n':
        return openNext();
      case '+':
      case '=':
        return zoom(1.3);
      case '-':
        return zoom(0.77);
    }
  }
  window.addEventListener('keydown', keyDown, { signal });
  window.addEventListener('hashchange', () => active && follow(), { signal });

  // The window may change its size while something else is in front.
  const size = () => innerWidth + ' ' + innerHeight;
  let drawnSize = size();
  function resize() {
    if (!active || drawnSize === size()) return;
    drawnSize = size();
    draw();
    focusMap(false);
  }
  window.addEventListener('resize', resize, { signal });

  draw();
  focusMap(false);

  return {
    setActive(value) {
      if (value === active) return;
      active = value;
      if (active) {
        resize();
        follow();
      } else {
        drag = null;
        camera.settle();
      }
      traffic.setActive(active);
      feed.setActive(active);
    },
    dispose() {
      listeners.abort();
      camera.stop();
      feed.dispose();
      traffic.dispose();
      reader.dispose();
    },
  };
}

// Connects the map, its panel and the local service. React only renders the frame around it.
import { needsYou, working, type SessionView } from '../../../shared/sessions.ts';
import { appAt } from '../desktop/routes.ts';
import { watchGestures } from '../district/renderer/gestures.ts';
import { surveyor } from '../district/scene/scene.ts';
import { typing } from '../ui/typing.ts';
import { readLink, writeLink } from './address.ts';
import { terrain } from './art/terrain.ts';
import { createCamera } from './camera.ts';
import { button, part } from './dom.ts';
import { NO_DATA, watchSessions, type CityData } from './feed.ts';
import { createHarbor, type Harbor } from './harbor.ts';
import { createMarkers } from './markers.ts';
import { createPanel, isOpen, type Subject } from './panel.ts';
import { createPerspective, type OnStats } from './perspective.ts';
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

const PANS: Record<string, [number, number]> = {
  ArrowLeft: [70, 0],
  ArrowRight: [-70, 0],
  ArrowUp: [0, 70],
  ArrowDown: [0, -70],
};

const narrow = () => innerWidth <= 650;

/** @param root The element that contains the chrome of `CityMap`. */
export function startCity(
  root: HTMLElement,
  onStats: OnStats,
  onCounts?: OnCounts,
): CityEngine {
  const map = part(root, '#map', HTMLElement);
  const flat = part(root, '#harbor', HTMLElement);
  const header = part(root, 'header', HTMLElement);
  const footer = part(root, 'footer', HTMLElement);
  const scene = part(root, '#scene', SVGElement);
  const inspector = part(root, '#panel', HTMLElement);
  const missing = part(root, '#missing-session', HTMLElement);
  const content = part(root, '#panel-content', HTMLElement);
  const restore = part(root, '#panel-restore', HTMLButtonElement);
  const clock = part(root, '#clock', HTMLElement);
  const next = part(root, '#next', HTMLButtonElement);
  const listeners = new AbortController();
  const { signal } = listeners;

  let active = false;
  let data: CityData = NO_DATA;
  const survey = surveyor();
  const describe = () => data.districts.map((_, i) => survey(i, data.sessions));
  let scenes = describe();
  let depth = false;
  let stats = false;
  let harbor: Harbor | null = null;
  let layout = '';
  /** Null shows the whole city without a panel. */
  let subject: Subject | null = null;
  let minimized = false;
  /** The open session was already hidden when it was opened, so that is no reason to leave. */
  let openedHidden = false;
  let lens: Lens | null = null;
  /** Preserve an unresolved plain session hash until a selection replaces it. */
  let unresolved = false;
  let partial = false;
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
      partial = problem;
      updateNext();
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

  function updateNext() {
    const count = queue().length;
    next.textContent = count
      ? 'Next · ' + count + ' need you'
      : partial || !data.ready
        ? 'Next · unknown'
        : 'All clear';
    next.disabled = !count;
    return count;
  }

  // Camera

  const perspective = createPerspective(root, signal, {
    stats: onStats,
    refresh: syncCamera,
    project(value) {
      if (depth === value) return;
      depth = value;
      if (depth && district() === null) return open({ kind: 'district', i: busiest() });
      syncCamera();
    },
    choose(i) {
      if (i === null) overview();
      else open({ kind: 'district', i });
    },
    pick(id) {
      const i = district();
      if (i === null) return;
      if (id === null) {
        if (selected() || minimized) open({ kind: 'district', i });
        else recenter();
        return;
      }
      const t = openSessions().find((t) => t.id === id && t.i === i);
      if (t) {
        if (id === selected()) recenter();
        openSession(t);
      }
    },
  });

  function busiest() {
    const watched = scenes.filter((s) => data.districts[s.district].monitored);
    return (watched.length ? watched : scenes).reduce((a, b) =>
      b.buildings.length > a.buildings.length ? b : a,
    ).district;
  }

  function syncCamera() {
    const i = district();
    if (i === null) depth = false;
    measure();
    perspective.update({
      data,
      scenes,
      district: i,
      selected: selected(),
      enabled: depth,
      active,
      stats,
    });
    const in3D = !!perspective.current;
    if (in3D) {
      cancelPan();
      camera.settle();
    }
    traffic.setActive(active && !in3D);
    motion.hidden = in3D;
    if (active && data.ready && !unresolved && appAt(location.pathname) === null)
      writeLink({
        id: selected(),
        district: i === null ? null : data.districts[i].name,
        depth,
        stats,
      });
  }

  function recenter() {
    const renderer = perspective.current;
    if (!renderer) return focusMap();
    if (openSessions().some((t) => t.id === selected())) renderer.focus(true);
    else renderer.reset();
  }

  /** The part of the map that the panel leaves free. */
  function measure() {
    const top = header.offsetHeight,
      bottom = footer.offsetHeight;
    root.style.setProperty('--header', top + 'px');
    root.style.setProperty('--footer', bottom + 'px');
    const covered = subject !== null && !minimized;
    const right = covered && !narrow() ? inspector.offsetWidth + 28 : 0;
    const below = covered && narrow() ? inspector.offsetHeight + 14 : 0;
    root.style.setProperty('--covered-right', right + 'px');
    root.style.setProperty('--covered-bottom', below + 'px');
    const width = innerWidth - right;
    const height = Math.max(1, innerHeight - top - bottom - below);
    return { x: width / 2, y: top + height / 2, width, height };
  }

  /** Fits the city, the district or the selected office. */
  function focusMap(animate = true) {
    if (!harbor) return;
    if (perspective.current) animate = false;
    const { x, y, width, height } = measure();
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

  function zoom(factor: number) {
    if (perspective.current) return perspective.current.zoom(factor);
    const { x, y } = measure();
    camera.zoom(factor, x, y);
  }

  // Drawing

  /** Redraw the terrain only when the occupied lots or the layout change. */
  function arrange() {
    const tall = innerWidth / innerHeight < 0.85;
    const key = JSON.stringify([
      tall,
      ...scenes.map((s) => s.buildings.map((b) => b.lot)),
    ]);
    if (harbor && key === layout) return false;
    layout = key;
    harbor = createHarbor(scenes, tall);
    scene.innerHTML = terrain(harbor);
    return true;
  }

  /** Returns whether the map was laid out again. */
  function draw() {
    const changed = arrange();
    if (!harbor) return changed;
    const sessions = openSessions();
    traffic.update(harbor, scene, sessions);
    markers.draw({ harbor, data, scenes, district: district(), selected: selected() });

    part(root, '#crew', HTMLElement).textContent = sessions.length + ' agents';
    const count = updateNext();
    part(root, '#demo', HTMLElement).hidden = !data.demo;
    drawLenses();
    syncCamera();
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
  function open(next: Subject | null, animate = true, missingSession = false) {
    subject = next;
    minimized = false;
    unresolved = false;
    missing.hidden = !missingSession;
    if (next) lens = null;
    openedHidden = data.sessions.some((t) => t.id === selected() && t.hidden);
    drawPanel();
    draw();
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
  }

  function overview() {
    lens = null;
    open(null);
  }

  function minimize() {
    minimized = true;
    drawPanel();
    syncCamera();
    focusMap();
    restore.focus({ preventScroll: true });
  }

  function restorePanel() {
    minimized = false;
    drawPanel();
    syncCamera();
    focusMap();
    inspector.focus({ preventScroll: true });
  }

  /** New data. The panel and the camera stay where they are as far as possible. */
  function receive(received: CityData) {
    const first = !data.ready;
    data = received;
    scenes = describe();
    if (first && follow(false)) return;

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
    if (changed) focusMap(false);
    else if (camera.view) markers.paint(camera.view);
  }

  /** Session links take priority over a named district. An empty address restores the map as it was. */
  function follow(animate = true) {
    if (!data.ready) return false;
    const address = readLink();
    const { id } = address;
    stats ||= address.stats;
    unresolved = false;
    if (address.depth) depth = true;
    if (id && id === selected()) {
      if (minimized) restorePanel();
      return false;
    }
    if (id) {
      const target = data.sessions.find((t) => t.id === id);
      if (target) {
        open({ kind: 'session', i: target.i, id }, animate);
        return true;
      }
      unresolved = true;
    }
    if (address.district || address.depth) {
      const named = data.districts.findIndex((d) => d.name === address.district);
      const i = named < 0 ? busiest() : named;
      if (district() !== i || selected() || unresolved) {
        open({ kind: 'district', i }, animate, unresolved);
        return true;
      }
    }
    return false;
  }

  // Input

  function on(selector: string, action: () => void) {
    part(root, selector, HTMLElement).addEventListener('click', action, { signal });
  }
  on('#in', () => zoom(1.3));
  on('#out', () => zoom(1 / 1.3));
  on('#fit', overview);
  on('#center', recenter);
  on('#home', overview);
  on('#crew', () => open({ kind: 'crews' }));
  on('#next', openNext);
  on('#motion', () => traffic.toggle());
  on('#panel-minimize', minimize);
  on('#panel-close', () => open(null));
  on('#panel-restore', restorePanel);

  // A tap on an island or a queue of cabs selects it. Markers are native buttons.
  let site: string | undefined;
  let jam: string | undefined;
  const cancelPan = watchGestures(
    flat,
    {
      start(target) {
        if (!(target instanceof Element) || target.closest('button')) return false;
        camera.stop();
        site = target.closest<SVGElement>('[data-site]')?.dataset.site;
        jam = target.closest<SVGElement>('[data-jam]')?.dataset.jam;
        return true;
      },
      pan(dx, dy) {
        const view = camera.view;
        if (view) camera.set({ ...view, x: view.x + dx, y: view.y + dy });
      },
      zoom: camera.zoom,
      turn: perspective.turn,
      tap() {
        if (jam) {
          const t = openSessions().find((t) => t.id === jam);
          if (t) openSession(t);
        } else if (site !== undefined) open({ kind: 'district', i: Number(site) });
        else if (subject) open(null);
      },
    },
    signal,
  );

  function keyDown(e: KeyboardEvent) {
    if (!active || e.defaultPrevented || typing(e.target)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (part(root, 'dialog', HTMLDialogElement).open) return;
    if (e.target instanceof Element && e.target.closest('.composer')) return;

    const pan = PANS[e.key];
    if (
      pan &&
      perspective.current &&
      (e.target === document.body || e.target instanceof HTMLCanvasElement)
    ) {
      e.preventDefault();
      return perspective.current.pan(...pan);
    }

    switch (e.key.toLowerCase()) {
      case 'q':
      case '[':
        return perspective.turn(-1);
      case 'e':
      case ']':
        return perspective.turn(1);
      case 'f':
        return recenter();
      case 'escape': {
        const i = district();
        return open(selected() !== null && i !== null ? { kind: 'district', i } : null);
      }
      case '0':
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
  window.addEventListener(
    'hashchange',
    () => {
      if (active && !follow()) syncCamera();
    },
    { signal },
  );

  // The window may change its size while something else is in front.
  const size = () =>
    [innerWidth, innerHeight, header.offsetHeight, footer.offsetHeight].join(' ');
  let drawnSize = size();
  function resize() {
    if (!active || drawnSize === size()) return;
    drawnSize = size();
    draw();
    focusMap(false);
  }
  window.addEventListener('resize', resize, { signal });
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(resize);
    observer.observe(header);
    observer.observe(footer);
    signal.addEventListener('abort', () => observer.disconnect(), { once: true });
  }

  draw();
  focusMap(false);

  return {
    setActive(value) {
      if (value === active) return;
      active = value;
      if (active) {
        follow();
        resize();
      } else {
        cancelPan();
        camera.settle();
      }
      syncCamera();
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

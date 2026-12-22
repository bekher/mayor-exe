// Ferries sail under the bridge decks, cabs drive on them. A district that needs
// attention stops the cabs on one of its bridges.
import { GROUPS, type SessionView } from '../../../shared/sessions.ts';
import { CROSSINGS } from './art/bridges.ts';
import { NAVY, WHITE, type Point } from './art/canvas.ts';
import { ferry, taxi } from './art/vehicles.ts';
import type { Harbor } from './harbor.ts';

const SVG = 'http://www.w3.org/2000/svg';
/** Milliseconds between frames. */
const FRAME = 40;
/** Space each cab takes in a queue. */
const CAB = 24;

/** The bridge that shows the queue for each district, leaving other routes moving. */
const APPROACHES = [
  [4, 0],
  [5, 1],
  [3, 2],
  [4, 3],
  [7, 4],
  [7, 5],
  [7, 6],
  [0, 7],
];
const TALL_APPROACHES = [
  [4, 0],
  [2, 1],
  [0, 2],
  [4, 3],
  [7, 4],
  [0, 5],
  [7, 6],
  [5, 7],
];

interface Cab {
  el: SVGElement;
  brake: SVGElement;
  /** Distance along the lane. */
  d: number;
  speed: number;
}

interface Lane {
  /** The district this lane can queue for. */
  to: number | null;
  group: SVGElement;
  title: SVGElement;
  sign: SVGElement;
  start: number;
  end: number;
  stop: number;
  speed: number;
  cabs: Cab[];
  jam: boolean;
  place(el: SVGElement, d: number): void;
}

type Attributes = Record<string, string | number>;

function node(parent: Element, tag: string, attributes: Attributes = {}) {
  const el = document.createElementNS(SVG, tag) as SVGElement;
  for (const [name, value] of Object.entries(attributes))
    el.setAttribute(name, String(value));
  parent.append(el);
  return el;
}

function move(el: SVGElement, x: number, y: number, extra = '') {
  el.setAttribute('transform', `translate(${Math.round(x)} ${Math.round(y)}) ${extra}`);
}

function createLane(
  parent: Element,
  harbor: Harbor,
  [a, b]: [from: number, to: number],
  index: number,
  image: string,
): Lane {
  const approaches = harbor.tall ? TALL_APPROACHES : APPROACHES;
  const inbound = approaches.find(
    ([from, to]) => (a === from && b === to) || (b === from && a === to),
  );
  const [from, to] = inbound || [a, b];
  const { x, y } = harbor.sites[from];
  const target = harbor.sites[to];
  const length = Math.hypot(target.x - x, target.y - y);
  const dx = (target.x - x) / length;
  const dy = (target.y - y) / length;
  const start = harbor.roadExtent(from, dx, dy) - 36;
  const end = length - harbor.roadExtent(to, -dx, -dy) + 36;
  const stop = Math.max(start + 32, end - 88);

  const group = node(parent, 'g');
  const title = node(group, 'title');
  const sign = node(group, 'g');
  node(sign, 'rect', { x: -1, y: -25, width: 3, height: 25, fill: NAVY });
  node(sign, 'rect', { x: -7, y: -34, width: 15, height: 19, fill: NAVY, stroke: WHITE });
  node(sign, 'rect', { x: -4, y: -31, width: 9, height: 9, fill: '#ff2716' });
  node(sign, 'rect', { x: -2, y: -30, width: 4, height: 3, fill: '#ffb377' });
  const post = stop + 14;
  move(sign, x + dx * post - (Math.abs(dy) > 0.85 ? 15 : 0), y + dy * post);

  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const orientation =
    Math.abs(angle) > 90 ? `rotate(${angle + 180}) scale(-1 1)` : `rotate(${angle})`;
  const speed = 36 + ((index * 17) % 21);
  const count = Math.max(
    2,
    Math.min(5, Math.floor((end - start) / 51), 1 + Math.floor((stop - start) / CAB)),
  );
  const cabs = Array.from({ length: count }, (_, i): Cab => {
    const el = node(group, 'g');
    node(el, 'image', { href: image, x: -11, y: -12, width: 22, height: 15 });
    const brake = node(el, 'rect', {
      x: -10,
      y: -5,
      width: 4,
      height: 5,
      fill: '#ff2411',
      stroke: '#ffb786',
    });
    const d = start + ((i / count + index * 0.319 + 0.22) % 1) * (end - start);
    return { el, brake, d, speed };
  });

  return {
    to: inbound ? to : null,
    group,
    title,
    sign,
    start,
    end,
    stop,
    speed,
    cabs,
    jam: false,
    place: (el, d) => move(el, x + dx * d, y + dy * d, orientation),
  };
}

/** Moves the cabs of a lane by `dt` seconds. `snap` puts a queue in place at once. */
function drive(lane: Lane, dt: number, snap: boolean) {
  const { cabs, speed, start, end, stop, jam } = lane;
  const span = end - start;
  const spacing = span / cabs.length;
  cabs.sort((a, b) => b.d - a.d);
  // The lead cab sees the tail on the next lap. Brake for the light only
  // before the stop line, so cabs already through the junction can leave.
  let ahead = cabs[cabs.length - 1].d + span;
  for (const [i, cab] of cabs.entries()) {
    if (snap && jam) {
      cab.d = stop - i * CAB;
      cab.speed = 0;
    }
    const gap = ahead - cab.d;
    ahead = cab.d;
    if (dt) {
      const room = Math.min(gap - CAB, jam && cab.d <= stop ? stop - cab.d : Infinity);
      const cruise = speed * Math.min(1, Math.max(0, (gap - CAB) / (spacing - CAB)));
      const target = Math.min(cruise, Math.sqrt(160 * Math.max(0, room)));
      cab.speed = Math.min(cab.speed + dt * 43, target);
      cab.d += Math.min(cab.speed * dt, Math.max(0, room));
      if (cab.d >= end) cab.d -= span;
    }
    lane.place(cab.el, cab.d);
    cab.brake.setAttribute('visibility', jam && cab.speed < 5 ? 'visible' : 'hidden');
  }
}

/** Shows which session holds up the lane, or lets it flow. */
function signal(lane: Lane, open: SessionView[]) {
  const local = open.filter((t) => t.i === lane.to);
  const t =
    local.find((t) => t.state === 'failed') ?? local.find((t) => t.state === 'decide');
  lane.jam = !!t;
  lane.sign.setAttribute('visibility', t ? 'visible' : 'hidden');
  if (t) lane.group.dataset.jam = t.id;
  else delete lane.group.dataset.jam;
  lane.title.textContent = t ? t.project + ' · ' + t.label + ' · ' + GROUPS[t.state] : '';
}

/** A boat that goes back and forth along a route. Call the result with the time. */
function launch(parent: Element, points: Point[], index: number, image: string) {
  const group = node(parent, 'g');
  const foam = Array.from({ length: 12 }, (_, i) =>
    node(group, 'rect', {
      width: (i % 3) + 4,
      height: 2,
      fill: i % 3 ? '#84dff5' : WHITE,
    }),
  );
  node(group, 'image', { href: image, width: 76, height: 40, x: -38, y: -32 });

  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i];
    const [a, b] = points[i - 1];
    lengths.push(lengths[i - 1] + Math.hypot(x - a, y - b));
  }
  const length = lengths[lengths.length - 1];

  return (time: number) => {
    const travelled = time * (index ? 24 : 19) + length * (index ? 0.66 : 0.18);
    const cycle = travelled % (length * 2);
    const d = Math.min(cycle, length * 2 - cycle);
    let i = 1;
    while (d > lengths[i]) i++;
    const [x, y] = points[i - 1];
    const [u, v] = points[i];
    const p = (d - lengths[i - 1]) / (lengths[i] - lengths[i - 1]);
    const facing = (cycle < length ? 1 : -1) * Math.sign(u - x || 1);
    move(
      group,
      x + (u - x) * p,
      y + (v - y) * p + Math.sin(time * 3),
      `scale(${facing} 1)`,
    );
    foam.forEach((el, j) => {
      const trail = (time * 25 + j * 8) % 44;
      move(
        el,
        -28 - trail,
        (j % 2 ? 1 : -1) * (1 + trail * 0.18) + Math.sin(j + time * 5),
      );
    });
  };
}

/** Animates the harbor. `onPlayback` hears whether it is paused, first of all now. */
export function createTraffic(onPlayback: (paused: boolean) => void) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const cab = taxi();
  const hulls = [ferry('#ff8217'), ferry('#62bcec')];
  let paused = reduced.matches;
  let active = true;
  let root: Element | null = null;
  let lanes: Lane[] = [];
  let boats: ((time: number) => void)[] = [];
  let frame = 0;
  let last = 0;
  let clock = 0;

  function tick(now: number) {
    if (!last || now - last >= FRAME) {
      const dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
      clock += dt;
      last = now;
      for (const lane of lanes) drive(lane, dt, false);
      for (const sail of boats) sail(clock);
    }
    frame = requestAnimationFrame(tick);
  }

  function play() {
    cancelAnimationFrame(frame);
    last = 0;
    if (root && active && !paused && !document.hidden)
      frame = requestAnimationFrame(tick);
  }

  function pause(value: boolean) {
    paused = value;
    onPlayback(paused);
    play();
  }

  reduced.onchange = () => pause(reduced.matches);
  document.addEventListener('visibilitychange', play);
  onPlayback(paused);

  return {
    /** Follows the open sessions. New terrain in the scene gets new vehicles. */
    update(harbor: Harbor, scene: SVGElement, open: SessionView[]) {
      const traffic = scene.querySelector('#traffic');
      const ferries = scene.querySelector('#ferries');
      if (!traffic || !ferries) return;
      const rebuild = root !== traffic;
      if (rebuild) {
        root = traffic;
        lanes = CROSSINGS.map((crossing, i) =>
          createLane(traffic, harbor, crossing, i, cab),
        );
        boats = harbor.ferryRoutes.map((route, i) => launch(ferries, route, i, hulls[i]));
        for (const sail of boats) sail(clock);
        play();
      }
      for (const lane of lanes) {
        signal(lane, open);
        drive(lane, 0, rebuild || paused);
      }
    },
    /** Pauses or resumes, as the visitor asks. */
    toggle() {
      pause(!paused);
    },
    /** Stands still while a window covers the map. */
    setActive(next: boolean) {
      if (next === active) return;
      active = next;
      play();
    },
    dispose() {
      cancelAnimationFrame(frame);
      active = false;
      reduced.onchange = null;
      document.removeEventListener('visibilitychange', play);
    },
  };
}

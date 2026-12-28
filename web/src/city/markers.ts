import type { SceneDescription } from '../district/scene/scene.ts';
// District names and office buildings. They are buttons over the drawn map.
import {
  activityLabel,
  ago,
  group,
  GROUPS,
  needsYou,
  working,
  type SessionView,
} from '../../../shared/sessions.ts';
import { tower } from './art/tower.ts';
import type { View } from './camera.ts';
import { button, el } from './dom.ts';
import type { CityData } from './feed.ts';
import type { Harbor } from './harbor.ts';
import type { Lot } from './layout.ts';

interface Marker {
  element: HTMLElement;
  x: number;
  y: number;
  /** Set for offices, which grow with the map. District names keep their size. */
  office?: { session: SessionView; width: number; height: number };
}

/** Below this width on screen, badges would cover the offices around them. The 3D view uses
 *  the same limit. */
const DISTANT = 40;

interface MarkerEvents {
  onDistrict(i: number): void;
  onSession(t: SessionView): void;
}

interface Scene {
  harbor: Harbor;
  data: CityData;
  scenes: SceneDescription[];
  /** Show only this district. */
  district: number | null;
  selected: string | null;
}

export function createMarkers(
  layer: HTMLElement,
  { onDistrict, onSession }: MarkerEvents,
) {
  let markers: Marker[] = [];

  function place(i: number, local: SessionView[], { harbor, data }: Scene): Marker {
    const { x, y, scale, neighborhood } = harbor.sites[i];
    const count = local.filter(needsYou).length;
    const { name, monitored } = data.districts[i];
    const text = name + (local.length ? ' · ' + local.length : '');
    const element = button(text, () => onDistrict(i), 'place');
    element.title = [neighborhood, local.length + ' open', count + ' need you'].join(
      ' · ',
    );
    if (count) element.append(el('b', '', '◆ ' + count));
    if (!monitored) element.classList.add('unmonitored');
    return { element, x, y: y + (harbor.city.plans[i].end + 16) * scale };
  }

  function office(t: SessionView, lot: Lot, { harbor, selected }: Scene): Marker {
    const { x, y, scale } = harbor.sites[t.i];
    const busy = working(t);
    const element = button('', () => onSession(t), 'actor');
    element.title = [
      t.provider,
      t.text,
      GROUPS[group(t)],
      ago(t.at, Date.now()),
      ...(busy ? [activityLabel(t)] : []),
    ].join(' · ');
    element.setAttribute('aria-label', element.title);
    element.innerHTML = tower(t, lot);
    element.classList.toggle('picked', t.id === selected);
    if (busy) {
      // The label names the activity. At a distance the badge becomes a dot, or just the
      // number of background agents.
      const tasks = t.background?.length;
      const badge = el('b', '', el('span', '', '▶'));
      if (tasks) badge.append(el('span', 'count', String(tasks)));
      element.classList.add('working-office');
      element.append(badge);
    }
    return {
      element,
      x: x + lot.dx * scale,
      y: y + lot.dy * scale,
      office: { session: t, width: lot.size * scale, height: lot.height * scale },
    };
  }

  return {
    draw(scene: Scene) {
      const sessions = new Map(scene.data.sessions.map((t) => [t.id, t]));
      markers = scene.harbor.sites.flatMap((_, i) => {
        if (scene.district !== null && scene.district !== i) return [];
        const local = scene.scenes[i].buildings.map((b) => sessions.get(b.id)!);
        const { lots } = scene.harbor.city.plans[i];
        const offices = local.map((t, j) => office(t, lots[j], scene));
        return [place(i, local, scene), ...offices];
      });
      layer.replaceChildren(...markers.map((m) => m.element));
    },

    /** Moves everything along with the map. */
    paint({ x, y, z }: View) {
      for (const marker of markers) {
        const { style } = marker.element;
        style.left = x + marker.x * z + 'px';
        style.top = y + marker.y * z + 'px';
        if (!marker.office) continue;
        const { width, height } = marker.office;
        marker.element.classList.toggle('distant', width * z < DISTANT);
        style.width = width * z + 'px';
        style.height = height * z + 'px';
        style.marginTop = (-height * z) / 2 + 'px';
      }
    },

    /** Dims every office that does not match. Null shows all of them alike. */
    highlight(matches: ((t: SessionView) => boolean) | null) {
      for (const { element, office } of markers) {
        if (!office) continue;
        const lit = !!matches && matches(office.session);
        element.classList.toggle('lit', lit);
        element.classList.toggle('dim', !!matches && !lit);
      }
    },

    /** Position of a session's office on the map. */
    find: (id: string) => markers.find((m) => m.office?.session.id === id),
  };
}

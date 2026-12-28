import { plural } from '../../../shared/sessions.ts';
import type { DistrictRenderer } from '../district/renderer/renderer.ts';
import type { SceneDescription } from '../district/scene/scene.ts';
import { COMPASS, shortestTurn } from '../district/scene/view.ts';
import { el, part } from './dom.ts';
import type { CityData } from './feed.ts';

export type OnStats = (renderer: DistrictRenderer | null) => void;

interface CameraState {
  data: CityData;
  scenes: SceneDescription[];
  district: number | null;
  selected: string | null;
  /** The visitor has asked for 3D, even if the renderer is still loading. */
  enabled: boolean;
  active: boolean;
  stats: boolean;
}

interface Events {
  pick(id: string | null): void;
  choose(i: number | null): void;
  project(depth: boolean): void;
  refresh(): void;
  stats: OnStats;
}

/** One camera strip for the harbor and its districts. Three.js loads on the first turn. */
export function createPerspective(
  root: HTMLElement,
  signal: AbortSignal,
  events: Events,
) {
  const picker = part(root, '#district-picker', HTMLSelectElement);
  const flat = part(root, '#flat', HTMLButtonElement);
  const depth = part(root, '#depth', HTMLButtonElement);
  const left = part(root, '#turn-left', HTMLButtonElement);
  const right = part(root, '#turn-right', HTMLButtonElement);
  const direction = part(root, '#direction', HTMLSelectElement);
  const bearing = part(root, '#bearing', HTMLElement);
  const layer = part(root, '#district-view', HTMLElement);
  const canvas = part(layer, 'canvas', HTMLCanvasElement);
  const labels = part(layer, '#labels', HTMLElement);
  const harbor = part(root, '#harbor', HTMLElement);
  const status = part(root, '#camera-status', HTMLElement);
  const error = part(root, '#camera-error', HTMLElement);
  let renderer: DistrictRenderer | null = null;
  let loading = false;
  let pending = 0;
  let choices = '';
  let requested = false;
  let lastOffice: string | null = null;

  function face(stop: number, settled: boolean) {
    const name = COMPASS[stop];
    bearing.textContent = name[0];
    direction.value = String(stop);
    direction.title = name + ' at the top · Choose direction';
    root.style.setProperty('--north', stop * 90 + 'deg');
    if (settled) status.textContent = name + ' at the top';
  }

  function fail(message: string) {
    renderer?.dispose();
    renderer = null;
    loading = false;
    part(error, 'span', HTMLElement).textContent =
      message + ' You can keep exploring in 2D.';
    error.hidden = false;
    events.project(false);
  }

  async function load() {
    loading = true;
    try {
      const { DistrictRenderer } = await import('../district/renderer/renderer.ts');
      if (signal.aborted) return;
      loading = false;
      if (!requested) return;
      renderer = new DistrictRenderer(
        canvas,
        {
          onSelect: events.pick,
          onView: face,
          onError: fail,
        },
        labels,
      );
      events.refresh();
    } catch (cause) {
      loading = false;
      if (signal.aborted || !requested) return;
      console.warn(cause);
      fail('3D is unavailable in this browser.');
    }
  }

  function turn(step: number) {
    if (depth.disabled) return;
    events.project(true);
    if (renderer) renderer.rotate(step);
    else pending += step;
  }

  picker.addEventListener(
    'change',
    () => {
      events.choose(picker.value === '' ? null : Number(picker.value));
    },
    { signal },
  );
  part(error, 'button', HTMLButtonElement).addEventListener(
    'click',
    () => {
      error.hidden = true;
      flat.focus();
    },
    { signal },
  );
  flat.addEventListener(
    'click',
    () => {
      error.hidden = true;
      events.project(false);
    },
    { signal },
  );
  depth.addEventListener('click', () => events.project(true), { signal });
  left.addEventListener('click', () => turn(-1), { signal });
  right.addEventListener('click', () => turn(1), { signal });
  direction.addEventListener(
    'change',
    () => {
      const target = Number(direction.value);
      events.project(true);
      if (renderer) renderer.face(target);
      else pending = shortestTurn(0, target);
    },
    { signal },
  );
  signal.addEventListener('abort', () => renderer?.dispose(), { once: true });

  return {
    turn,
    get current() {
      return layer.hidden ? null : renderer;
    },
    update({ data, scenes, district: i, selected, enabled, active, stats }: CameraState) {
      requested = enabled;
      const names = data.districts.map(
        ({ name }, k) => name + ' · ' + scenes[k].buildings.length,
      );
      const key = JSON.stringify(names);
      if (choices !== key) {
        choices = key;
        picker.replaceChildren(
          ...['All districts', ...names].map((name, k) => {
            const option = el('option', '', name);
            option.value = k ? String(k - 1) : '';
            return option;
          }),
        );
      }
      picker.disabled = !data.ready;
      picker.value = i === null ? '' : String(i);
      for (const control of [depth, left, right, direction])
        control.disabled = !data.ready;
      flat.setAttribute('aria-pressed', String(!enabled));
      depth.setAttribute('aria-pressed', String(enabled));
      const target = i === null ? 'the busiest district' : data.districts[i].name;
      depth.title = 'Explore ' + target + ' in 3D';
      picker.title = i === null ? 'Focus a district' : target;
      const show = enabled && i !== null && !!renderer;
      const entering = show && layer.hidden;
      layer.hidden = !show;
      harbor.hidden = show;
      events.stats(show && stats ? renderer : null);
      if (!enabled || i === null) {
        renderer?.setActive(false);
        pending = 0;
        lastOffice = null;
        face(0, false);
        status.textContent = '';
        status.className = 'spoken';
        return;
      }
      error.hidden = true;
      if (!renderer) {
        status.className = '';
        status.textContent = 'Loading 3D…';
        if (!loading) void load();
        return;
      }
      const scene = scenes[i];
      const name = data.districts[i].name;
      canvas.setAttribute(
        'aria-label',
        '3D view of ' + name + ', ' + plural(scene.buildings.length, 'building'),
      );
      status.className = 'spoken';
      renderer.setActive(active);
      renderer.resize();
      renderer.update(scene);
      const id = scene.buildings.some((b) => b.id === selected) ? selected : null;
      if (entering) {
        renderer.reset(true);
        status.textContent = name + ' in 3D';
      }
      renderer.select(id);
      if (!id && lastOffice) renderer.reset();
      lastOffice = id;
      if (pending) {
        renderer.rotate(pending);
        pending = 0;
      }
    },
  };
}

import { useEffect, useRef, useState } from 'react';
import type { DistrictRenderer } from './renderer/renderer.ts';
import type { SceneDescription } from './scene/scene.ts';

interface Options {
  scene: SceneDescription | null;
  selected: string | null;
  /** False while the window is minimized. Nothing is drawn then. */
  active: boolean;
  onSelect(id: string | null): void;
}

/** Loads three.js after the panels are up and keeps one renderer on the canvas.
 *  `failure` is set when it cannot start or stops for good. */
export function useRenderer({ scene, selected, active, onSelect }: Options) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const [renderer, setRenderer] = useState<DistrictRenderer | null>(null);
  const [failure, setFailure] = useState('');
  const [view, setView] = useState({ stop: 0, announce: false });
  const choose = useRef(onSelect);
  choose.current = onSelect;

  useEffect(() => {
    let current: DistrictRenderer | null = null;
    let stopped = false;
    function fail(message: string) {
      current?.dispose();
      current = null;
      setRenderer(null);
      setFailure(message);
    }

    import('./renderer/renderer.ts')
      .then(({ DistrictRenderer }) => {
        if (stopped) return;
        current = new DistrictRenderer(
          canvas.current!,
          {
            onSelect: (id) => choose.current(id),
            onView: (stop, settled) => setView({ stop, announce: settled }),
            onError: fail,
          },
          labels.current!,
        );
        setRenderer(current);
      })
      .catch((error: unknown) => {
        if (stopped) return;
        console.warn(error);
        fail('This browser could not start the 3D view.');
      });

    return () => {
      stopped = true;
      current?.dispose();
    };
  }, []);

  useEffect(() => renderer?.setActive(active), [renderer, active]);
  // The scene goes first, so a deep link finds its building.
  useEffect(() => {
    if (scene) renderer?.update(scene);
  }, [renderer, scene]);
  useEffect(() => {
    if (scene) renderer?.select(selected);
  }, [renderer, selected, !scene]);

  return { canvas, labels, renderer, failure, view };
}

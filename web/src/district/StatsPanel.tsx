import { useEffect, useState } from 'react';
import { useWindow } from '../desktop/window.ts';
import ui from '../ui/ui.module.css';
import css from './District.module.css';
import type { DistrictRenderer } from './renderer/renderer.ts';
import type { Stats, Timing } from './renderer/stats.ts';

const ms = (t: Timing | null) =>
  t
    ? t.average.toFixed(1) +
      ' ms avg · ' +
      t.p95.toFixed(1) +
      ' ms p95 · ' +
      t.frames +
      ' frames'
    : 'rotate to measure';

/** Shown with ?stats. Reads counters and never asks for a frame itself. */
export function StatsPanel({ renderer }: { renderer: DistrictRenderer }) {
  const [stats, setStats] = useState<Stats>(() => renderer.stats());
  const [run, setRun] = useState<'idle' | 'busy' | 'done'>('idle');
  const { active } = useWindow();

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setStats(renderer.stats()), 500);
    return () => clearInterval(timer);
  }, [renderer, active]);

  async function measure() {
    setRun('busy');
    setStats(await renderer.measure());
    setRun('done');
  }

  const rows: [string, string | number][] = [
    ['Buildings', stats.buildings],
    ['Frame interval', ms(stats.frame)],
    ['Script per frame', ms(stats.work)],
    ['Draw calls', stats.calls],
    ['Triangles', stats.triangles.toLocaleString()],
    ['Geometries · textures', stats.geometries + ' · ' + stats.textures],
    ['Labels', stats.labels.visible + ' visible · ' + stats.labels.hidden + ' hidden'],
  ];

  return (
    <div className={css.stats}>
      <dl>
        {rows.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <button
        type="button"
        className={ui.button}
        disabled={run === 'busy'}
        onClick={measure}
      >
        {run === 'busy' ? 'Measuring…' : run === 'done' ? 'Measure again' : 'Measure'}
      </button>
    </div>
  );
}

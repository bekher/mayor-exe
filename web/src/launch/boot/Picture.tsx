import { useLayoutEffect, useRef } from 'react';
import { FINISHED, fit, paint } from './scene.ts';
import css from './Boot.module.css';

/** The picture moves in steps, like the machines it remembers. */
const STEP = 40;

/** The harbour at dawn, filling its frame. `still` shows the finished picture at once. */
export function Picture({ still }: { still: boolean }) {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  // Before the browser paints, so that the first thing on screen is already the picture.
  useLayoutEffect(() => {
    const context = canvas.current?.getContext('2d');
    // Without a canvas the plain night sky of the stylesheet stays.
    if (!context) return;
    const start = performance.now();
    let image = context.createImageData(1, 1);
    let drawn = -1;
    let request = 0;

    function draw() {
      const elapsed = still ? FINISHED : performance.now() - start;
      const step = Math.floor(elapsed / STEP);
      if (step !== drawn) {
        drawn = step;
        const { width, height, data } = image;
        paint({ width, height, data: new Uint32Array(data.buffer) }, step * STEP);
        context!.putImageData(image, 0, 0);
      }
    }

    function resize() {
      const { width, height } = frame.current!.getBoundingClientRect();
      const ratio = window.devicePixelRatio || 1;
      const { scale, columns, rows } = fit(width * ratio, height * ratio);
      const { style } = context!.canvas;
      context!.canvas.width = columns;
      context!.canvas.height = rows;
      style.width = (columns * scale) / ratio + 'px';
      style.height = (rows * scale) / ratio + 'px';
      image = context!.createImageData(columns, rows);
      drawn = -1;
      draw();
    }

    function tick() {
      draw();
      request = requestAnimationFrame(tick);
    }

    resize();
    if (!still) request = requestAnimationFrame(tick);
    window.addEventListener('resize', resize);
    return () => {
      cancelAnimationFrame(request);
      window.removeEventListener('resize', resize);
    };
  }, [still]);

  return (
    <div ref={frame} className={css.picture} aria-hidden="true">
      <canvas ref={canvas} />
    </div>
  );
}

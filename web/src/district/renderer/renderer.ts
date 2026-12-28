// Owns the camera, the animation loop, picking and visibility. Knows nothing about React.
import { OrthographicCamera, WebGLRenderer } from 'three';
import { paintTextures, type Textures } from '../models/textures.ts';
import type { SceneDescription } from '../scene/scene.ts';
import {
  clamp,
  closeUp,
  mix,
  overview,
  pan,
  sameView,
  shortestTurn,
  zoomAt,
  type Size,
  type View,
} from '../scene/view.ts';
import { arrange, badgeRect, type ArrangedBadge } from './badges.ts';
import { watchGestures } from './gestures.ts';
import { contains } from './labels.ts';
import { Overlay } from './overlay.ts';
import { aim, LANDMARK } from './picking.ts';
import { Stage } from './stage.ts';
import { summary, type Stats } from './stats.ts';

export interface RendererEvents {
  /** A building was chosen, or null for the ground. */
  onSelect(id: string | null): void;
  /** The stop (0 to 3) the camera turns to, and again once it has settled there. */
  onView(stop: number, settled: boolean): void;
  /** Drawing has stopped for good. */
  onError(message: string): void;
}
const DURATION = 380;
/** How long the browser may take to give a lost context back. */
const PATIENCE = 8000;
const stopOf = (yaw: number) => ((yaw % 4) + 4) % 4;
/** Keeps the latest few hundred samples. */
function record(samples: number[], ms: number) {
  if (samples.push(ms) > 600) samples.shift();
}

export class DistrictRenderer {
  private canvas: HTMLCanvasElement;
  private events: RendererEvents;
  private gl: WebGLRenderer;
  private textures: Textures;
  private stage: Stage;
  private overlay: Overlay;
  private camera = new OrthographicCamera();
  private observer: ResizeObserver;
  private listeners = new AbortController();
  private still = matchMedia('(prefers-reduced-motion:reduce)');

  // The label area is the unobscured part of the canvas, measured from the top left.
  private labels?: HTMLElement;
  private surface: Size = { width: 0, height: 0 };
  private size: Size = { width: 0, height: 0 };
  private view: View = { x: 0, z: 0, zoom: 1, yaw: 0 };
  private goal = this.view;
  /** The move under way. It starts with the first frame that shows it. */
  private move: { from: View; start: number | null; turning: boolean } | null = null;
  /** Fit automatic framing to the space left by the inspector. Preserve manual adjustments. */
  private framing: 'district' | 'office' | 'manual' = 'district';
  private cancelPan: () => void;
  private scene: SceneDescription | null = null;
  private selected: string | null = null;
  private hover: string | null = null;
  /** As last drawn, the topmost last. */
  private badges: ArrangedBadge[] = [];

  private raf = 0;
  private active = true;
  private lost = false;
  private patience: ReturnType<typeof setTimeout> | undefined;
  private fadedFor = '';
  private drawnView = '';
  /** While measuring, turns animate even when reduced motion is requested. */
  private measuring = false;
  private settled: (() => void) | null = null;
  private lastFrame: number | null = null;
  private frames: number[] = [];
  private work: number[] = [];

  /** `labels` is an element over the canvas. Without it no labels are drawn. */
  constructor(canvas: HTMLCanvasElement, events: RendererEvents, labels?: HTMLElement) {
    this.canvas = canvas;
    this.events = events;
    // Throws when WebGL is unavailable, before anything else needs cleaning up.
    this.gl = new WebGLRenderer({ canvas, antialias: true });
    this.gl.setClearColor('#1368a5');
    this.textures = paintTextures();
    this.stage = new Stage(this.textures);
    this.labels = labels;
    this.overlay = new Overlay(labels);
    const { signal } = this.listeners;
    this.cancelPan = watchGestures(
      canvas,
      {
        pan: (dx, dy) => this.pan(dx, dy),
        zoom: (f, x, y) => this.zoom(f, x, y),
        turn: (step) => this.rotate(step),
        tap: (x, y) => events.onSelect(this.pick(x, y)),
        hover: (at) => this.point(at && this.pick(at.x, at.y)),
      },
      signal,
    );
    canvas.addEventListener(
      'webglcontextlost',
      () => {
        this.lost = true;
        this.stop();
        this.patience = setTimeout(
          () => events.onError('The graphics context was lost and did not come back.'),
          PATIENCE,
        );
      },
      { signal },
    );
    // Registered after three's own listener, which rebuilds its state first.
    canvas.addEventListener(
      'webglcontextrestored',
      () => {
        this.lost = false;
        clearTimeout(this.patience);
        this.invalidate();
      },
      { signal },
    );
    document.addEventListener(
      'visibilitychange',
      () => (document.hidden ? this.stop() : this.invalidate()),
      { signal },
    );
    this.still.addEventListener('change', () => this.invalidate(), { signal });
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
    if (labels) this.observer.observe(labels);
    this.resize();
  }

  /** Only what differs from the last description is touched. The camera stays put
   *  unless the district is another one or the overview is still showing. */
  update(next: SceneDescription) {
    const moved = next.district !== this.scene?.district;
    const grown = next.extent !== this.scene?.extent;
    this.scene = next;
    if (!this.stage.update(next)) return;
    if (moved) {
      this.framing = 'district';
      this.hover = null;
      this.jump(overview(this.size, next.extent, this.goal.yaw));
    } else if (grown && this.framing === 'district')
      this.travel(overview(this.size, next.extent, this.goal.yaw));
    this.dress();
  }
  /** Highlights a session and moves to its building. Null only clears the highlight. */
  select(id: string | null) {
    if (id === this.selected) return;
    this.selected = id;
    this.dress();
    this.focus();
  }
  /** Move to the selected building again. */
  focus(refit = false) {
    const at = this.selected !== null && this.stage.standing.get(this.selected)?.building;
    if (!at || !this.scene) return;
    this.framing = 'office';
    const from = refit
      ? overview(this.size, this.scene.extent, this.goal.yaw)
      : this.goal;
    this.travel(closeUp(from, this.size, at.x, at.z));
  }
  /** Quarter turns. Repeated calls add up. */
  rotate(step: number) {
    if (!step) return;
    this.travel({ ...this.goal, yaw: this.goal.yaw + step });
    this.events.onView(stopOf(this.goal.yaw), false);
    // Nothing moves until there is a scene to draw, so there is nothing to wait for.
    if (!this.move) this.events.onView(stopOf(this.goal.yaw), true);
  }
  /** The short way round to one of the four stops. */
  face(stop: number) {
    this.rotate(shortestTurn(this.goal.yaw, stop));
  }
  zoom(factor: number, x = this.size.width / 2, y = this.size.height / 2) {
    this.framing = 'manual';
    this.nudge((v) => zoomAt(v, this.size, factor, x, y));
  }
  pan(dx: number, dy: number) {
    this.framing = 'manual';
    this.nudge((v) => pan(v, dx, dy));
  }
  /** Fit the district. Entering from the harbor also resets the bearing and selection. */
  reset(northUp = false) {
    this.framing = 'district';
    if (!this.scene) return;
    if (northUp) {
      this.selected = null;
      this.hover = null;
      this.dress();
      this.jump(overview(this.size, this.scene.extent, 0));
    } else this.travel(overview(this.size, this.scene.extent, this.goal.yaw));
  }
  /** Drawing pauses while the view is out of sight. Its state stays and can still change. */
  setActive(active: boolean) {
    if (active === this.active) return;
    this.active = active;
    if (!active) {
      this.cancelPan();
      return this.stop();
    }
    this.resize();
    this.invalidate();
  }
  resize() {
    // A hidden canvas may report no size. It is measured again when it returns.
    if (!this.active) return;
    const width = this.canvas.clientWidth,
      height = this.canvas.clientHeight;
    const size = {
      width: this.labels?.clientWidth || width,
      height: this.labels?.clientHeight || height,
    };
    const ratio = Math.min(2, devicePixelRatio || 1);
    if (
      !width ||
      !height ||
      (width === this.surface.width &&
        height === this.surface.height &&
        size.width === this.size.width &&
        size.height === this.size.height &&
        ratio === this.gl.getPixelRatio())
    )
      return;
    this.surface = { width, height };
    this.size = size;
    this.gl.setPixelRatio(ratio);
    this.gl.setSize(width, height, false);
    this.drawnView = '';
    if (this.scene && this.framing !== 'manual') {
      const fit = overview(size, this.scene.extent, this.goal.yaw);
      const at =
        this.framing === 'office' &&
        this.selected &&
        this.stage.standing.get(this.selected)?.building;
      this.jump(at ? closeUp(fit, size, at.x, at.z) : fit);
    }
    // Resizing clears the canvas, so draw before the browser paints.
    this.stop();
    this.frame(performance.now());
  }

  stats(): Stats {
    const { render, memory } = this.gl.info;
    return {
      buildings: this.stage.standing.size,
      frame: summary(this.frames),
      work: summary(this.work),
      calls: render.calls,
      triangles: render.triangles,
      geometries: memory.geometries,
      textures: memory.textures,
      labels: { visible: this.overlay.shown.length, hidden: this.overlay.hidden },
    };
  }
  /** Turns through all four stops and reports the frame times. */
  async measure(): Promise<Stats> {
    this.frames = [];
    this.work = [];
    this.measuring = true;
    try {
      for (let k = 0; k < 4 && !this.lost && !this.listeners.signal.aborted; k++)
        await new Promise<void>((done) => {
          this.settled = done;
          this.rotate(1);
          if (!this.move) this.settle();
        });
    } finally {
      this.measuring = false;
    }
    return this.stats();
  }

  dispose() {
    this.listeners.abort();
    this.observer.disconnect();
    clearTimeout(this.patience);
    this.stop();
    this.settle();
    this.overlay.dispose();
    this.stage.dispose();
    for (const texture of Object.values(this.textures)) texture.dispose();
    // The canvas keeps its context. Forcing a loss would break a remount.
    this.gl.dispose();
  }

  private pick(x: number, y: number) {
    // Labels and badges are drawn over every building, so they are hit first.
    const label = this.overlay.shown.find((l) => contains(l, x, y));
    if (label) return label.id;
    const badge = this.badges.findLast((b) =>
      contains(badgeRect(b, this.view, this.size), x, y),
    );
    if (badge) return badge.id;
    const { width, height } = this.surface;
    const id = this.stage.volumes.pick(
      this.camera,
      (x / width) * 2 - 1,
      1 - (y / height) * 2,
    );
    return id === LANDMARK ? null : id;
  }
  private point(id: string | null) {
    if (id === this.hover) return;
    this.hover = id;
    this.canvas.style.cursor = id ? 'pointer' : '';
    this.dress();
  }
  private dress() {
    this.stage.highlight(this.selected, this.hover);
    this.fadedFor = this.drawnView = '';
    this.invalidate();
  }

  private get instant() {
    return this.still.matches && !this.measuring;
  }
  private jump(to: View) {
    this.view = this.goal = to;
    this.finish();
    this.invalidate();
  }
  private travel(to: View) {
    this.goal = to;
    if (sameView(this.view, to) && !this.move) return;
    this.move = {
      from: this.view,
      start: null,
      turning: !!this.move?.turning || this.view.yaw !== to.yaw,
    };
    this.invalidate();
  }
  /** Direct manipulation applies at once. A turn under way carries on. */
  private nudge(change: (v: View) => View) {
    if (!this.scene) return;
    this.view = clamp(change(this.view), this.scene.extent);
    this.goal = { ...this.view, yaw: this.goal.yaw };
    if (this.move?.turning) this.move.from = { ...this.view, yaw: this.move.from.yaw };
    else this.move = null;
    this.invalidate();
  }
  private finish() {
    const turned = this.move?.turning;
    this.move = null;
    if (!turned) return;
    this.events.onView(stopOf(this.goal.yaw), true);
    this.settle();
  }
  private settle() {
    const done = this.settled;
    this.settled = null;
    done?.();
  }

  private invalidate() {
    if (this.raf || !this.active || this.lost || document.hidden) return;
    if (!this.listeners.signal.aborted) this.raf = requestAnimationFrame(this.frame);
  }
  private stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.lastFrame = null;
  }
  private frame = (now: number) => {
    this.raf = 0;
    if (this.lost || !this.scene || !this.size.width) return;
    const { move } = this;
    if (move) {
      if (move.turning && this.lastFrame !== null)
        record(this.frames, now - this.lastFrame);
      const start = (move.start ??= now);
      this.view = this.instant
        ? this.goal
        : mix(move.from, this.goal, Math.min(1, (now - start) / DURATION));
    }
    const began = performance.now();
    this.draw();
    if (move?.turning) record(this.work, performance.now() - began);
    this.lastFrame = move?.turning ? now : null;
    if (this.move && this.view === this.goal) this.finish();
    if (this.move) this.invalidate();
  };
  private draw() {
    const { view, size, stage } = this;
    aim(this.camera, view, size, this.surface);
    const fadeKey = this.selected + ' ' + view.yaw;
    if (fadeKey !== this.fadedFor) {
      stage.fade(
        this.selected === null
          ? new Set()
          : stage.volumes.inFrontOf(this.selected, view.yaw),
      );
      this.fadedFor = fadeKey;
    }
    const viewKey = JSON.stringify(view);
    if (viewKey !== this.drawnView) {
      this.badges = arrange(stage.badges, view, size, this.selected, this.hover);
      stage.billboards.layout(this.badges, view);
      this.overlay.layout(
        this.badges.map((b) => ({
          id: b.id,
          text: b.building.label,
          rank: b.rank,
          solid: b.full,
          badge: badgeRect(b, view, size),
        })),
        size,
      );
      this.drawnView = viewKey;
    }
    this.gl.render(stage.scene, this.camera);
  }
}

// State badges as one geometry of quads turned towards the camera. They ignore depth,
// so a session's state stays visible when another building covers it.
import {
  BufferGeometry,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  type Texture,
} from 'three';
import type { Sign } from '../models/textures.ts';
import { FRONTAGE } from '../scene/plan.ts';
import type { Building } from '../scene/scene.ts';
import { axes, project, type Size, type View } from '../scene/view.ts';
import { rankOf, type Rect } from './labels.ts';

/** `dot` stands in for `signs` when there is little room. */
export interface Badge {
  id: string;
  x: number;
  y: number;
  z: number;
  signs: Sign[];
  dot: Sign[];
  building: Building;
}
export interface ArrangedBadge extends Badge {
  rank: number;
  full: boolean;
}

/** Width of a lot in CSS pixels. Below FULL, neighbouring badges would touch, so routine
 *  ones shrink to dots. Below DOT even those would cover the city. */
const FULL = 40,
  DOT = 16;

/** The badges as this view shows them, the topmost last. Drawing and picking share the
 *  list, so what can be hit is what is visible. Focus, attention and background tasks
 *  keep their full badge at every zoom. */
export function arrange(
  badges: Badge[],
  view: View,
  size: Size,
  selected: string | null = null,
  hover: string | null = null,
): ArrangedBadge[] {
  const lot = FRONTAGE * view.zoom;
  const depth = new Map(
    badges.map((b) => [b.id, project(view, size, b.x, b.y, b.z).depth]),
  );
  return badges
    .map((b) => {
      const rank = rankOf(b.building, selected, hover),
        full = lot >= FULL || rank < 3 || !!b.building.tasks;
      return { ...b, rank, full, signs: full ? b.signs : lot >= DOT ? b.dot : [] };
    })
    .sort(
      (p, q) =>
        Number(p.full) - Number(q.full) ||
        q.rank - p.rank ||
        depth.get(p.id)! - depth.get(q.id)!,
    );
}

const MIN_WIDTH = 14,
  WIDTH = 12;
/** World units per badge pixel. Badges keep a readable size when zoomed out. */
const scaleAt = (zoom: number) => Math.max(1.1, MIN_WIDTH / WIDTH / zoom);

/** Screen area of a badge with everything stacked on it. */
export function badgeRect({ x, y, z, signs }: Badge, view: View, size: Size): Rect {
  const at = project(view, size, x, y, z),
    k = scaleAt(view.zoom) * view.zoom;
  const width = Math.max(0, ...signs.map((s) => s.width)) * k,
    height =
      Math.max(
        0,
        signs.reduce((h, s) => h + s.height + 1, -1),
      ) * k;
  return { left: at.x - width / 2, top: at.y - height, width, height };
}

export class Billboards {
  readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>;
  private capacity = 0;
  constructor(texture: Texture | null) {
    this.mesh = new Mesh(
      new BufferGeometry(),
      new MeshBasicMaterial({
        map: texture,
        transparent: true,
        alphaTest: 0.5,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }
  /** Rewritten whenever the view or the badges change. A few hundred quads at most. */
  layout(badges: ArrangedBadge[], view: View) {
    const count = badges.reduce((n, b) => n + b.signs.length, 0);
    if (count > this.capacity) this.grow(Math.max(64, count * 2));
    const { geometry } = this.mesh;
    geometry.setDrawRange(0, count * 6);
    if (!count) return;
    const position = geometry.getAttribute('position'),
      uv = geometry.getAttribute('uv');
    const { right, up } = axes(view.yaw),
      k = scaleAt(view.zoom);
    let n = 0;
    const corner = (b: Badge, dx: number, dy: number, u: number, v: number) => {
      position.setXYZ(
        n,
        b.x + (right[0] * dx + up[0] * dy) * k,
        b.y + (right[1] * dx + up[1] * dy) * k,
        b.z + (right[2] * dx + up[2] * dy) * k,
      );
      uv.setXY(n++, u, v);
    };
    for (const b of badges) {
      let base = 0;
      for (const { width: w, height: h, u0, v0, u1, v1 } of b.signs) {
        corner(b, -w / 2, base, u0, v0);
        corner(b, w / 2, base, u1, v0);
        corner(b, w / 2, base + h, u1, v1);
        corner(b, -w / 2, base + h, u0, v1);
        base += h + 1;
      }
    }
    position.needsUpdate = uv.needsUpdate = true;
  }
  private grow(capacity: number) {
    this.capacity = capacity;
    this.mesh.geometry.dispose();
    const g = (this.mesh.geometry = new BufferGeometry());
    g.setAttribute(
      'position',
      new Float32BufferAttribute(new Float32Array(capacity * 12), 3).setUsage(
        DynamicDrawUsage,
      ),
    );
    g.setAttribute(
      'uv',
      new Float32BufferAttribute(new Float32Array(capacity * 8), 2).setUsage(
        DynamicDrawUsage,
      ),
    );
    g.setIndex(
      Array.from({ length: capacity }, (_, k) =>
        [0, 1, 2, 0, 2, 3].map((c) => k * 4 + c),
      ).flat(),
    );
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

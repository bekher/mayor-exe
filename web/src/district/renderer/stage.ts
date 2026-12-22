// Turns scene descriptions into three objects. Runs without WebGL, which is how the
// tests exercise picking and fading.
import {
  BatchedMesh,
  Color,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Scene,
  type BufferGeometry,
} from 'three';
import type { Provider } from '../../../../shared/contracts.ts';
import { tower } from '../models/buildings.ts';
import { gardenShape, groundShape, SEA, treeShape, type Tree } from '../models/ground.ts';
import { landmark } from '../models/landmarks.ts';
import { Shape } from '../models/shape.ts';
import { dotOf, signsOf, type Textures } from '../models/textures.ts';
import { PLAZA } from '../scene/plan.ts';
import { STYLES, type Building, type SceneDescription } from '../scene/scene.ts';
import { Billboards, type Badge } from './badges.ts';
import { LANDMARK, Volumes } from './picking.ts';

interface Variant {
  id: number;
  geometry: BufferGeometry;
  hits: BufferGeometry;
  x: number;
  z: number;
  top: number;
}
interface Standing {
  building: Building;
  variant: Variant;
  instance: number;
  badge: Badge;
}

const WATER = 16000;
const variantKey = (style: number, low: boolean, accent: Provider) =>
  style + (low ? 'l' : 'h') + accent;
const badgeOf = (b: Building, v: Variant): Badge => ({
  id: b.id,
  x: b.x + v.x,
  y: v.top + 1,
  z: b.z + v.z,
  signs: signsOf(b),
  dot: dotOf(b),
  building: b,
});

export class Stage {
  readonly scene = new Scene();
  readonly volumes = new Volumes();
  readonly standing = new Map<string, Standing>();
  readonly billboards: Billboards;
  private current = '';
  private district = -1;
  private extent = 0;
  private gardens = '';
  private variants = new Map<string, Variant>();
  private flat: MeshBasicMaterial;
  private ghostly: MeshBasicMaterial;
  private batch: BatchedMesh;
  private ghosts = new Map<string, Mesh>();
  private ring: Mesh;
  private water: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private tree = treeShape().geometry();
  private ground: Mesh[] = [];
  private planting: Mesh[] = [];
  private monument: { mesh: Mesh; hits: BufferGeometry } | null = null;

  constructor(textures?: Textures) {
    const map = textures?.atlas ?? null;
    this.flat = new MeshBasicMaterial({ map, vertexColors: true });
    this.ghostly = new MeshBasicMaterial({
      map,
      vertexColors: true,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    const towers = STYLES.flatMap((_, style) =>
      [false, true].flatMap((low) =>
        (['Codex', 'Claude'] as const).map((accent) => {
          const { shape, ...rest } = tower(style, low, accent);
          return {
            key: variantKey(style, low, accent),
            geometry: shape.geometry(),
            hits: shape.hitGeometry(),
            ...rest,
          };
        }),
      ),
    );
    const total = (count: (g: BufferGeometry) => number) =>
      towers.reduce((n, t) => n + count(t.geometry), 0);
    // One draw call for every building. Only the instance table grows.
    this.batch = new BatchedMesh(
      64,
      total((g) => g.getAttribute('position').count),
      total((g) => g.getIndex()!.count),
      this.flat,
    );
    // The batch computes its bounds once, but buildings keep arriving. It culls each one instead.
    this.batch.frustumCulled = false;
    for (const { key, ...variant } of towers)
      this.variants.set(key, {
        ...variant,
        id: this.batch.addGeometry(variant.geometry),
      });

    const ring = new Shape();
    for (const [size, width, y, color] of [
      [56, 5, 0.9, '#142039'],
      [55, 3, 1, '#ffdd28'],
    ] as const)
      for (const side of [-size / 2, size / 2 - width])
        ring
          .slab(side, -size / 2, width, size, y, color)
          .slab(-size / 2, side, size, width, y, color);
    this.ring = new Mesh(ring.geometry(), this.flat);
    this.ring.visible = false;

    const water = textures?.water;
    water?.repeat.set(WATER / 288, WATER / 192);
    this.water = new Mesh(
      new PlaneGeometry(WATER, WATER).rotateX(-Math.PI / 2),
      new MeshBasicMaterial(water ? { map: water } : { color: '#1368a5' }),
    );
    this.water.position.y = SEA;
    this.billboards = new Billboards(textures?.badges ?? null);
    this.scene.add(this.water, this.batch, this.ring, this.billboards.mesh);
  }

  get badges() {
    return [...this.standing.values()].map((s) => s.badge);
  }

  /** Applies what changed and returns whether anything did. */
  update(next: SceneDescription): boolean {
    const key = JSON.stringify(next);
    if (key === this.current) return false;
    this.current = key;
    if (next.district !== this.district || next.extent !== this.extent)
      this.layGround(next);
    const gardens = next.extent + ':' + next.gardens.map((g) => g.index);
    if (gardens !== this.gardens) {
      this.gardens = gardens;
      this.replace(this.planting, gardenShape(next.gardens));
    }
    const ids = new Set(next.buildings.map((b) => b.id));
    for (const id of this.standing.keys()) if (!ids.has(id)) this.remove(id);
    for (const b of next.buildings) {
      const variant = this.variants.get(variantKey(b.style, b.low, b.accent))!;
      const old = this.standing.get(b.id);
      if (old && old.variant === variant && old.building.lot === b.lot) {
        old.building = b;
        old.badge = badgeOf(b, variant);
        continue;
      }
      this.remove(b.id);
      if (this.batch.instanceCount === this.batch.maxInstanceCount)
        this.batch.setInstanceCount(this.batch.maxInstanceCount * 2);
      const instance = this.batch.addInstance(variant.id);
      this.batch
        .setMatrixAt(instance, new Matrix4().makeTranslation(b.x, 0, b.z))
        .setColorAt(instance, new Color(1, 1, 1));
      this.batch.setVisibleAt(instance, true);
      this.volumes.set(b.id, variant.hits, b.x, b.z);
      this.standing.set(b.id, {
        building: b,
        variant,
        instance,
        badge: badgeOf(b, variant),
      });
    }
    return true;
  }

  highlight(selected: string | null, hover: string | null) {
    for (const [id, { instance }] of this.standing) {
      const glow = id === hover ? 1.2 : id === selected ? 1.1 : 1;
      this.batch.setColorAt(instance, new Color().setRGB(glow, glow, glow));
    }
    const at = selected !== null && this.standing.get(selected);
    this.ring.visible = !!at;
    if (at) this.ring.position.set(at.building.x, 0, at.building.z);
  }

  /** Swap what covers the selection for translucent copies, and back. */
  fade(ids: Set<string>) {
    for (const [id, ghost] of this.ghosts)
      if (!ids.has(id)) {
        ghost.removeFromParent();
        this.ghosts.delete(id);
        const s = this.standing.get(id);
        if (s) this.batch.setVisibleAt(s.instance, true);
      }
    for (const id of ids) {
      const s = this.standing.get(id);
      if (!s || this.ghosts.has(id)) continue;
      const ghost = new Mesh(s.variant.geometry, this.ghostly);
      ghost.position.set(s.building.x, 0, s.building.z);
      this.ghosts.set(id, ghost);
      this.scene.add(ghost);
      this.batch.setVisibleAt(s.instance, false);
    }
    if (this.monument)
      this.monument.mesh.material = ids.has(LANDMARK) ? this.ghostly : this.flat;
  }
  get faded(): ReadonlySet<string> {
    return new Set(this.ghosts.keys());
  }

  private remove(id: string) {
    const s = this.standing.get(id);
    if (!s) return;
    this.ghosts.get(id)?.removeFromParent();
    this.ghosts.delete(id);
    this.batch.deleteInstance(s.instance);
    this.volumes.delete(id);
    this.standing.delete(id);
  }
  private layGround(next: SceneDescription) {
    this.replace(this.ground, groundShape(next));
    this.water.position.set(next.extent / 2, SEA, next.extent / 2);
    if (next.district !== this.district) {
      this.clearMonument();
      const shape = landmark(next.district),
        mesh = new Mesh(shape.geometry(), this.flat),
        hits = shape.hitGeometry();
      mesh.position.set(PLAZA, 0, PLAZA);
      this.scene.add(mesh);
      this.volumes.set(LANDMARK, hits, PLAZA, PLAZA);
      this.monument = { mesh, hits };
    }
    this.district = next.district;
    this.extent = next.extent;
  }
  private replace(slot: Mesh[], { shape, trees }: { shape: Shape; trees: Tree[] }) {
    this.clear(slot);
    const planted = new InstancedMesh(this.tree, this.flat, trees.length);
    for (const [k, { x, z, size }] of trees.entries())
      planted.setMatrixAt(
        k,
        new Matrix4().makeScale(size, size, size).setPosition(x, 0, z),
      );
    slot.push(new Mesh(shape.geometry(), this.flat), planted);
    this.scene.add(...slot);
  }
  private clear(slot: Mesh[]) {
    for (const mesh of slot.splice(0)) {
      mesh.removeFromParent();
      if (mesh instanceof InstancedMesh) mesh.dispose();
      else mesh.geometry.dispose();
    }
  }
  private clearMonument() {
    this.monument?.mesh.removeFromParent();
    this.monument?.mesh.geometry.dispose();
    this.monument?.hits.dispose();
  }

  /** Textures belong to whoever painted them. */
  dispose() {
    this.clear(this.ground);
    this.clear(this.planting);
    this.clearMonument();
    this.volumes.dispose();
    this.billboards.dispose();
    this.batch.dispose();
    for (const v of this.variants.values()) {
      v.geometry.dispose();
      v.hits.dispose();
    }
    for (const mesh of [this.ring, this.water]) mesh.geometry.dispose();
    for (const material of [this.flat, this.ghostly, this.water.material])
      material.dispose();
    this.tree.dispose();
    this.scene.clear();
  }
}

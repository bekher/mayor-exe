// Hit volumes and the camera that sees them. Needs three's scene graph but no WebGL.
import {
  Box3,
  Group,
  Mesh,
  MeshBasicMaterial,
  Raycaster,
  Vector2,
  Vector3,
  type BufferGeometry,
  type Camera,
  type OrthographicCamera,
} from 'three';
import { EYE, TILT, towards, type Size, type View } from '../scene/view.ts';

/** Blocks the view like a building but is not a session. */
export const LANDMARK = '';

/** Same projection as `project` in view.ts. */
export function aim(camera: OrthographicCamera, v: View, size: Size, surface = size) {
  const w = size.width / v.zoom / 2,
    h = size.height / v.zoom / 2;
  // Far enough to hold the ground at the top and bottom of the screen.
  // Extend the water under the inspector, leaving the focal point in the free area.
  const bottom = h + (surface.height - size.height) / v.zoom;
  const reach = bottom / Math.tan(TILT) + 500,
    [x, y, z] = towards(v.yaw);
  camera.left = -w;
  camera.right = w + (surface.width - size.width) / v.zoom;
  camera.top = h;
  camera.bottom = -bottom;
  camera.near = 0;
  camera.far = reach * 2;
  camera.position.set(v.x + x * reach, EYE + y * reach, v.z + z * reach);
  camera.lookAt(v.x, EYE, v.z);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

export class Volumes {
  private group = new Group();
  private meshes = new Map<string, Mesh>();
  private material = new MeshBasicMaterial();
  private ray = new Raycaster();

  set(id: string, geometry: BufferGeometry, x: number, z: number) {
    this.delete(id);
    const mesh = new Mesh(geometry, this.material);
    mesh.name = id;
    mesh.position.set(x, 0, z);
    mesh.updateMatrixWorld();
    this.meshes.set(id, mesh);
    this.group.add(mesh);
  }
  delete(id: string) {
    this.meshes.get(id)?.removeFromParent();
    this.meshes.delete(id);
  }
  /** Nearest volume under a point in device coordinates, or null. */
  pick(camera: Camera, x: number, y: number): string | null {
    this.ray.setFromCamera(new Vector2(x, y), camera);
    return this.ray.intersectObjects(this.group.children, false)[0]?.object.name ?? null;
  }
  /** Everything that covers part of one volume, seen from the camera's direction. */
  inFrontOf(id: string, yaw: number): Set<string> {
    const covering = new Set<string>(),
      target = this.meshes.get(id);
    if (!target) return covering;
    const box = new Box3().setFromObject(target),
      size = box.getSize(new Vector3()),
      toCamera = new Vector3(...towards(yaw));
    for (const u of [0.05, 0.5, 0.95])
      for (const v of [0.08, 0.35, 0.65, 0.95])
        for (const w of [0.05, 0.5, 0.95]) {
          this.ray.set(new Vector3(u, v, w).multiply(size).add(box.min), toCamera);
          for (const hit of this.ray.intersectObjects(this.group.children, false))
            covering.add(hit.object.name);
        }
    covering.delete(id);
    return covering;
  }
  dispose() {
    this.material.dispose();
    this.group.clear();
    this.meshes.clear();
  }
}

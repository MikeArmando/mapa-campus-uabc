import * as THREE from 'three';
import type { Pt2 } from './footprint';

/** Keeps an object out of pointer picking. */
export function unpickable<T extends THREE.Object3D>(object: T): T {
  object.raycast = () => {};
  return object;
}

export function createShape(pts: Pt2[]): THREE.Shape {
  return new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
}

/** Vertical prism with the base at `y0`. Group 0 is the top, group 1 the sides. */
export function createPrismGeometry(
  pts: Pt2[],
  y0: number,
  y1: number,
  holes: Pt2[][] = []
): THREE.BufferGeometry {
  const shape = createShape(pts);
  shape.holes = holes.map(createShape);
  return new THREE.ExtrudeGeometry(shape, {
    depth: y1 - y0,
    bevelEnabled: false,
  })
    .rotateX(-Math.PI / 2)
    .translate(0, y0, 0);
}

/** Flat-shaded geometry from quads whose corners run counterclockwise. */
export function createQuadGeometry(quads: number[][][]): THREE.BufferGeometry {
  const positions: number[] = [];
  for (const [a, b, c, d] of quads)
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Colors the vertices from `start`, all of them unless `count` is given. */
export function paintGeometry(
  geo: THREE.BufferGeometry,
  color: THREE.Color,
  start = 0,
  count = geo.attributes.position.count
): THREE.BufferGeometry {
  if (!geo.attributes.color) {
    const colors = new Float32Array(geo.attributes.position.count * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  for (let i = start; i < start + count; i++) {
    color.toArray(geo.attributes.color.array, i * 3);
  }
  return geo;
}

export function paintPrism(
  geo: THREE.BufferGeometry,
  top: THREE.Color,
  sides: THREE.Color
): THREE.BufferGeometry {
  for (const { start, count, materialIndex } of geo.groups) {
    paintGeometry(geo, materialIndex === 0 ? top : sides, start, count);
  }
  return geo;
}

/**
 * Merges and disposes the parts. Missing normals and UVs become zeros; colors
 * are kept only if every part has them.
 */
export function mergeParts(
  parts: THREE.BufferGeometry[]
): THREE.BufferGeometry {
  const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  const total = flat.reduce((sum, g) => sum + g.attributes.position.count, 0);
  const merged = new THREE.BufferGeometry();
  const mergeAttribute = (name: string, itemSize: number): void => {
    const values = new Float32Array(total * itemSize);
    let offset = 0;
    for (const { attributes } of flat) {
      if (attributes[name]) values.set(attributes[name].array, offset);
      offset += attributes.position.count * itemSize;
    }
    merged.setAttribute(name, new THREE.BufferAttribute(values, itemSize));
  };
  mergeAttribute('position', 3);
  mergeAttribute('normal', 3);
  mergeAttribute('uv', 2);
  if (flat.every((g) => g.attributes.color)) mergeAttribute('color', 3);
  parts.forEach((g) => g.dispose());
  return merged;
}

/** Appends the ink lines of a geometry, moved by (dx, dz), to a shared list. */
export function pushEdgeLines(
  lines: number[],
  geo: THREE.BufferGeometry,
  dx: number,
  dz: number
): void {
  const pos = new THREE.EdgesGeometry(geo, 28).attributes.position;
  for (let i = 0; i < pos.count; i++) {
    lines.push(pos.getX(i) + dx, pos.getY(i), pos.getZ(i) + dz);
  }
}

export function createInkLines(
  lines: number[],
  material: THREE.LineBasicMaterial
): THREE.LineSegments {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  return unpickable(new THREE.LineSegments(geo, material));
}

const dummy = new THREE.Object3D();

/** Matrix of an instance that turns around the vertical axis only. */
export function placeAt(
  x: number,
  y: number,
  z: number,
  yaw = 0,
  scale = 1
): THREE.Matrix4 {
  dummy.position.set(x, y, z);
  dummy.rotation.set(0, yaw, 0);
  dummy.scale.setScalar(scale);
  dummy.updateMatrix();
  return dummy.matrix.clone();
}

export function createInstances(
  geo: THREE.BufferGeometry,
  material: THREE.Material,
  matrices: THREE.Matrix4[],
  shadows: { cast?: boolean; receive?: boolean } = {}
): THREE.InstancedMesh {
  const mesh = unpickable(
    new THREE.InstancedMesh(geo, material, matrices.length)
  );
  matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
  mesh.castShadow = shadows.cast ?? false;
  mesh.receiveShadow = shadows.receive ?? false;
  return mesh;
}

import * as THREE from 'three';
import {
  boundsOf,
  distanceToSegment,
  isInsidePolygon,
  isNearPolygon,
  lerp,
  type Pt2,
} from './footprint';
import { createInstances, mergeParts, placeAt } from './geometry';
import {
  SLAB_HALF_X,
  SLAB_HALF_Z,
  type GroundFeature,
  type GroundLane,
} from './ground';
import type { SceneMaterials } from './materials';

interface Plant {
  x: number;
  z: number;
  scale: number;
  tint: string;
}

interface Tree extends Plant {
  yaw: number;
}

export interface PropLayout {
  trees: Tree[];
  bushes: Plant[];
  lamps: Pt2[];
}

interface LaneSegment {
  start: Pt2;
  end: Pt2;
  length: number;
}

const LAWN_TINTS = ['#5fcb4e', '#86d94a', '#37b562', '#a4de4e', '#2fa777'];
const MIN_TREES = 36;

function segmentsOf({ pts }: GroundLane): LaneSegment[] {
  return pts.slice(1).map((end, i) => {
    const start = pts[i];
    return {
      start,
      end,
      length: Math.hypot(end[0] - start[0], end[1] - start[1]),
    };
  });
}

/** Point at `t` along a segment, moved sideways; a negative offset goes left. */
function besideSegment(
  { start, end, length }: LaneSegment,
  t: number,
  offsetX: number,
  offsetZ = offsetX
): Pt2 {
  const nx = -(end[1] - start[1]) / length;
  const nz = (end[0] - start[0]) / length;
  return [
    lerp(start[0], end[0], t) + nx * offsetX,
    lerp(start[1], end[1], t) + nz * offsetZ,
  ];
}

/** Scatters trees, bushes and lamps where they block no lane or building. */
export function placeProps(
  ground: GroundFeature[],
  buildingFootprints: Pt2[][],
  rand: () => number
): PropLayout {
  const trees: Tree[] = [];
  const bushes: Plant[] = [];
  const lamps: Pt2[] = [];

  const lanes = ground.filter((f): f is GroundLane => f.kind === 'lane');
  const laneSegments = lanes.flatMap((lane) =>
    segmentsOf(lane).map((segment) => ({ ...segment, half: lane.width * 0.5 }))
  );
  const obstacles = [...buildingFootprints];
  for (const feature of ground) {
    if (feature.kind === 'water' || feature.kind === 'pitch') {
      obstacles.push(feature.footprint);
    }
  }

  const isFree = (x: number, z: number, margin: number): boolean =>
    Math.abs(x) <= SLAB_HALF_X - 6 &&
    Math.abs(z) <= SLAB_HALF_Z - 6 &&
    !laneSegments.some(
      ({ start, end, half }) =>
        distanceToSegment(x, z, start, end) < half + margin
    ) &&
    !obstacles.some((poly) => isNearPolygon(x, z, poly, margin));
  const isClose = (
    x: number,
    z: number,
    others: Plant[],
    distance: number
  ): boolean => others.some((o) => Math.hypot(o.x - x, o.z - z) < distance);

  const tryAddTree = (
    x: number,
    z: number,
    scale: number,
    tint: string
  ): void => {
    if (isClose(x, z, trees, 7.5) || !isFree(x, z, 1.7)) return;
    trees.push({ x, z, scale, tint, yaw: rand() * Math.PI * 2 });
  };
  const tryAddBush = (x: number, z: number, tint: string): void => {
    if (isClose(x, z, trees, 2.6) || isClose(x, z, bushes, 4)) return;
    if (!isFree(x, z, 1.3)) return;
    bushes.push({ x, z, scale: 0.8 + rand() * 0.6, tint });
  };
  const tryAddLamp = (x: number, z: number): void => {
    const isLit = lamps.some(([lx, lz]) => Math.hypot(lx - x, lz - z) < 38);
    if (isLit || !isFree(x, z, 0.8)) return;
    lamps.push([x, z]);
  };

  const plantLawn = (outline: Pt2[]): void => {
    const { minX, maxX, minZ, maxZ } = boundsOf(outline);
    const area = Math.max(80, (maxX - minX) * (maxZ - minZ) * 0.6);
    const targetTrees = THREE.MathUtils.clamp(Math.round(area / 200), 3, 18);
    const pickTint = (): string =>
      LAWN_TINTS[Math.floor(rand() * LAWN_TINTS.length)];
    for (let attempt = 0; attempt < targetTrees * 10; attempt++) {
      const x = lerp(minX + 2.5, maxX - 2.5, rand());
      const z = lerp(minZ + 2.5, maxZ - 2.5, rand());
      if (!isInsidePolygon(x, z, outline)) continue;
      if (attempt < targetTrees * 5) {
        tryAddTree(x, z, 1.15 + rand() * 0.6, pickTint());
      } else {
        tryAddBush(x, z, pickTint());
      }
    }
  };
  const lightRoad = (segment: LaneSegment, width: number): void => {
    const count = Math.max(1, Math.floor(segment.length / 44));
    for (let i = 1; i <= count; i++) {
      const side = (i % 2 === 0 ? 1 : -1) * (width * 0.5 + 1.6);
      tryAddLamp(...besideSegment(segment, i / (count + 1), side));
    }
  };
  const plantPath = (segment: LaneSegment, width: number): void => {
    if (segment.length <= 18 || rand() >= 0.45) return;
    const side = (rand() > 0.5 ? -1 : 1) * (width * 0.5 + 3.5);
    const [x, z] = besideSegment(segment, 0.5, side);
    tryAddTree(
      x,
      z,
      1.1 + rand() * 0.45,
      rand() > 0.35 ? '#5fcb4e' : '#a4de4e'
    );
  };

  // The order of the data decides the random sequence, and so every position
  const pathSegments: LaneSegment[] = [];
  for (const feature of ground) {
    if (feature.kind === 'green') plantLawn(feature.outline);
    if (feature.kind !== 'lane') continue;
    for (const segment of segmentsOf(feature)) {
      if (segment.length < 1) continue;
      if (feature.roadClass >= 1) {
        lightRoad(segment, feature.width);
      } else {
        pathSegments.push(segment);
        plantPath(segment, feature.width);
      }
    }
  }

  // Ensure a nice minimum set of trees along walkways if needed
  if (trees.length < MIN_TREES && pathSegments.length > 0) {
    for (let i = 0; i < MIN_TREES; i++) {
      const segment = pathSegments[Math.floor(rand() * pathSegments.length)];
      const t = 0.15 + rand() * 0.7;
      const side = rand() > 0.5 ? 1 : -1;
      const [x, z] = besideSegment(
        segment,
        t,
        side * (4.5 + rand() * 3),
        side * (4.5 + rand() * 3)
      );
      tryAddTree(x, z, 1.05 + rand() * 0.5, '#5fcb4e');
    }
  }

  return { trees, bushes, lamps };
}

/** Overlapping puffs, darker below and lighter on top. */
function createPuffGeometry(
  puffs: [x: number, y: number, z: number, radius: number][],
  widthSegments: number,
  heightSegments: number
): THREE.BufferGeometry {
  const geo = mergeParts(
    puffs.map(([x, y, z, radius]) =>
      new THREE.SphereGeometry(radius, widthSegments, heightSegments).translate(
        x,
        y,
        z
      )
    )
  );
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox!;
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) - min.y) / (max.y - min.y);
    colors[i * 3] = lerp(0.45, 1.12, t);
    colors[i * 3 + 1] = lerp(0.62, 1.06, t);
    colors[i * 3 + 2] = lerp(0.72, 0.9, t);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

function createFoliage(
  geo: THREE.BufferGeometry,
  matrices: THREE.Matrix4[],
  plants: Plant[],
  materials: SceneMaterials
): THREE.InstancedMesh {
  const mesh = createInstances(geo, materials.foliageMat, matrices, {
    cast: true,
    receive: true,
  });
  plants.forEach(({ tint }, i) => mesh.setColorAt(i, new THREE.Color(tint)));
  return mesh;
}

export function createTrees(
  trees: Tree[],
  materials: SceneMaterials
): THREE.Object3D[] {
  const trunkGeo = new THREE.CylinderGeometry(0.32, 0.52, 2.8, 8).translate(
    0,
    1.4,
    0
  );
  const crownGeo = createPuffGeometry(
    [
      [0, 0.85, 0, 1.35],
      [-1.0, -0.1, 0.52, 1.12],
      [0.95, -0.05, -0.5, 1.15],
      [0.2, -0.2, 1.0, 0.98],
    ],
    10,
    8
  );
  const trunks = trees.map((t) => placeAt(t.x, 0, t.z, t.yaw, t.scale));
  const crowns = trees.map((t) =>
    placeAt(t.x, 3.35 * t.scale, t.z, t.yaw, t.scale)
  );
  return [
    createInstances(trunkGeo, materials.trunkMat, trunks, {
      cast: true,
      receive: true,
    }),
    createFoliage(crownGeo, crowns, trees, materials),
    createInstances(crownGeo, materials.inkHullMat, crowns),
  ];
}

export function createBushes(
  bushes: Plant[],
  materials: SceneMaterials
): THREE.InstancedMesh {
  const geo = createPuffGeometry(
    [
      [0, 0.45, 0, 0.95],
      [0.85, 0.25, 0.2, 0.7],
      [-0.7, 0.25, 0.35, 0.65],
    ],
    8,
    5
  );
  const matrices = bushes.map((b, i) => placeAt(b.x, 0, b.z, i * 1.7, b.scale));
  return createFoliage(geo, matrices, bushes, materials);
}

/** Street lamps, with bulbs and ground glow that light up at night. */
export function createLamps(
  lamps: Pt2[],
  materials: SceneMaterials
): THREE.Object3D[] {
  const at = (y: number, scale = 1): THREE.Matrix4[] =>
    lamps.map(([x, z]) => placeAt(x, y, z, 0, scale));
  const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 4.6, 8).translate(
    0,
    2.3,
    0
  );
  const bulbGeo = new THREE.SphereGeometry(0.4, 10, 8);
  const glowGeo = new THREE.PlaneGeometry(20, 20).rotateX(-Math.PI / 2);
  return [
    createInstances(poleGeo, materials.lampPoleMat, at(0), { cast: true }),
    createInstances(bulbGeo, materials.lampBulbMat, at(4.75)),
    createInstances(bulbGeo, materials.inkOutlineMat, at(4.75, 1.15)),
    createInstances(glowGeo, materials.lampPoolMat, at(0.5)),
  ];
}

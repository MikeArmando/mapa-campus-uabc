import * as THREE from 'three';
import type { BuildingProperties } from '../types/campus';
import {
  createAwningGeometry,
  createHullGeometry,
  createRimGeometry,
  createWindowFrameGeometry,
  createWindowGlassGeometry,
} from './buildingGeometry';
import {
  boundsOf,
  isInsidePolygon,
  isNearPolygon,
  offsetPolygon,
  type Pt2,
} from './footprint';
import {
  createInkLines,
  createInstances,
  createPrismGeometry,
  mergeParts,
  paintGeometry,
  paintPrism,
  placeAt,
  pushEdgeLines,
  unpickable,
} from './geometry';
import {
  CATEGORY_PALETTE,
  type MaterialsByState,
  type SceneMaterials,
} from './materials';

/** Roof surface above the building height; figures on a roof stand on it. */
export const ROOF_CORNICE_METERS = 0.25;

const { clamp } = THREE.MathUtils;

const CREAM = new THREE.Color('#fff6e2');
const STONE = new THREE.Color('#d9c3a5');
const VENT = new THREE.Color('#dfe5ec');
const FAN = new THREE.Color('#8f93aa');
const CONTEXT_WALL = new THREE.Color('#dccfdb');
const CONTEXT_ROOFS = ['#f8eeea', '#efe9f3', '#fbf0e2'].map(
  (color) => new THREE.Color(color)
);

export interface BuildingPlan {
  properties: BuildingProperties;
  footprint: Pt2[];
  /** Open courtyards inside the footprint. */
  holes: Pt2[][];
}

export interface BuildingMeshEntry {
  id: string;
  properties: BuildingProperties;
  group: THREE.Group;
  mainMesh: THREE.Mesh;
  materials: MaterialsByState;
  /** Colored contour, visible only while selected, highlighted or the destination. */
  stateHull: THREE.Mesh;
  center: THREE.Vector3;
  labelAnchor: THREE.Vector3;
  radius: number;
}

/** Parts that all buildings contribute to and that are drawn as one mesh each. */
interface SharedParts {
  inkLines: number[];
  hulls: THREE.BufferGeometry[];
  litWindows: THREE.Matrix4[];
  dimWindows: THREE.Matrix4[];
}

function topOf({ height }: BuildingProperties): number {
  return Math.max(0.8, height || 6);
}

/** Where the label of a building, or the card of the people inside, points. */
export function labelAnchorOf({
  properties,
  footprint,
}: BuildingPlan): THREE.Vector3 {
  const { minX, maxX, minZ, maxZ } = boundsOf(footprint);
  return new THREE.Vector3(
    (minX + maxX) * 0.5,
    topOf(properties) + 2.4,
    (minZ + maxZ) * 0.5
  );
}

/** Finds free places inside the parapet, only where the whole box fits. */
function createRoofPlacer(
  rim: Pt2[],
  holes: Pt2[][],
  spanX: number,
  spanZ: number,
  rand: () => number
): (width: number, depth: number) => Pt2 | null {
  const placed: { x: number; z: number; r: number }[] = [];
  return (width, depth) => {
    const r = Math.hypot(width, depth) * 0.5;
    const dx = width * 0.5 + 0.6;
    const dz = depth * 0.5 + 0.6;
    for (let attempt = 0; attempt < 14; attempt++) {
      const x = (rand() - 0.5) * (spanX - width);
      const z = (rand() - 0.5) * (spanZ - depth);
      const corners: Pt2[] = [
        [x - dx, z - dz],
        [x - dx, z + dz],
        [x + dx, z - dz],
        [x + dx, z + dz],
      ];
      if (
        corners.every(([cx, cz]) => isInsidePolygon(cx, cz, rim)) &&
        !holes.some((hole) => isNearPolygon(x, z, hole, r + 0.6)) &&
        placed.every((p) => Math.hypot(p.x - x, p.z - z) > p.r + r + 0.6)
      ) {
        placed.push({ x, z, r });
        return [x, z];
      }
    }
    return null;
  };
}

interface WindowPlace {
  x: number;
  y: number;
  z: number;
  yaw: number;
  column: number;
  floor: number;
}

/** Window places on the outer and courtyard walls, column by column. */
function layOutWindows(
  { properties, footprint, holes }: BuildingPlan,
  topY: number
): WindowPlace[] {
  if (topY < 3.3) return [];
  const floors = Math.max(1, properties.levels || Math.round(topY / 3.5));
  const floorHeight = topY / floors;
  const windows: WindowPlace[] = [];
  const walls = [footprint, ...holes].flatMap((ring) =>
    ring.map((start, i) => [start, ring[(i + 1) % ring.length]])
  );
  for (const [[x1, z1], [x2, z2]] of walls) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const length = Math.hypot(dx, dz);
    if (length < 4) continue;
    const yaw = Math.atan2(dz / length, -dx / length);
    const columns = Math.max(1, Math.floor((length - 1.2) / 3.7));
    for (let column = 0; column < columns; column++) {
      const along = ((column + 0.5) / columns - 0.5) * (length - 1.2);
      const x = (x1 + x2) * 0.5 + (dx / length) * along;
      const z = (z1 + z2) * 0.5 + (dz / length) * along;
      for (let floor = 0; floor < floors; floor++) {
        const y = floor * floorHeight + floorHeight * 0.5;
        windows.push({ x, y, z, yaw, column, floor });
      }
    }
  }
  return windows;
}

function createBuilding(
  plan: BuildingPlan,
  materials: SceneMaterials,
  shared: SharedParts,
  rand: () => number
): BuildingMeshEntry {
  const { properties, footprint } = plan;
  const { minX, maxX, minZ, maxZ } = boundsOf(footprint);
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const spanX = Math.max(2, maxX - minX);
  const spanZ = Math.max(2, maxZ - minZ);
  const topY = topOf(properties);
  const isLowCourt = properties.category === 'deportivo' && topY <= 2.5;
  const roofY = isLowCourt ? topY : topY + ROOF_CORNICE_METERS;

  // From here on, everything is relative to the center of the building
  const toCenter = ([x, z]: Pt2): Pt2 => [x - cx, z - cz];
  const outline = footprint.map(toCenter);
  const holes = plan.holes.map((hole) => hole.map(toCenter));
  const rings = [outline, ...holes];
  const group = new THREE.Group();
  group.position.set(cx, 0, cz);

  const palette =
    CATEGORY_PALETTE[properties.category] ?? CATEGORY_PALETTE.otro;
  const stateMaterials =
    materials.categoryMaterials[properties.category] ??
    materials.categoryMaterials.otro;
  const wallColor = new THREE.Color(
    palette.walls[Math.floor(rand() * palette.walls.length)]
  );
  const roofColor = new THREE.Color(palette.roof).offsetHSL(
    (rand() - 0.5) * 0.025,
    0,
    (rand() - 0.5) * 0.07
  );

  const mainGeo = paintPrism(
    createPrismGeometry(outline, 0, roofY, holes),
    roofColor,
    wallColor
  );
  pushEdgeLines(shared.inkLines, mainGeo, cx, cz);
  const mainMesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material[]>(
    mainGeo,
    stateMaterials.normal
  );
  mainMesh.castShadow = true;
  mainMesh.receiveShadow = true;
  group.add(mainMesh);
  const hulls = rings.map((ring) => createHullGeometry(ring, 0, roofY));

  const addCourt = (): void => {
    const court = new THREE.Mesh(
      createPrismGeometry(
        offsetPolygon(outline, -0.8),
        topY + 0.02,
        topY + 0.14
      ),
      materials.courtSurfaceMat
    );
    court.receiveShadow = true;
    group.add(court);
  };

  /** Plinth, parapet, rooftop units and awnings, in one mesh. */
  const addDetails = (): void => {
    const details: THREE.BufferGeometry[] = [];
    const add = (geo: THREE.BufferGeometry, color: THREE.Color): void => {
      details.push(paintGeometry(geo, color));
    };
    const addInked = (geo: THREE.BufferGeometry, color: THREE.Color): void => {
      pushEdgeLines(shared.inkLines, geo, cx, cz);
      add(geo, color);
    };

    const [plinth, ...plinthHoles] = rings.map((ring) =>
      offsetPolygon(ring, 0.35)
    );
    add(createPrismGeometry(plinth, 0, 0.7, plinthHoles), STONE);

    const rimBottom = topY - 0.55;
    const rimTop = roofY + 0.75;
    for (const ring of rings) {
      const outer = offsetPolygon(ring, 0.5);
      const inner = offsetPolygon(ring, -0.45);
      addInked(
        createRimGeometry(outer, inner, rimBottom, rimTop, roofY),
        CREAM
      );
      hulls.push(createHullGeometry(outer, rimBottom, rimTop));
    }

    const placeOnRoof = createRoofPlacer(
      offsetPolygon(outline, -0.45),
      holes,
      spanX,
      spanZ,
      rand
    );
    if (spanX > 9 && spanZ > 9 && topY >= 5) {
      const w = clamp(spanX * 0.22, 2.2, 6);
      const d = clamp(spanZ * 0.22, 2.2, 6);
      const h = 1.7 + rand() * 0.9;
      const spot = placeOnRoof(w, d);
      if (spot) {
        const [x, z] = spot;
        const lidY = roofY + h + 0.17;
        addInked(
          new THREE.BoxGeometry(w, h, d).translate(x, roofY + h * 0.5, z),
          wallColor
        );
        addInked(
          new THREE.BoxGeometry(w + 0.6, 0.35, d + 0.6).translate(x, lidY, z),
          CREAM
        );
      }
    }
    const ventCount = clamp(Math.round((spanX * spanZ) / 320), 1, 4);
    for (let i = 0; i < ventCount; i++) {
      const spot = placeOnRoof(1.9, 1.5);
      if (!spot) continue;
      const [x, z] = spot;
      add(
        new THREE.BoxGeometry(1.9, 1.1, 1.5).translate(x, roofY + 0.55, z),
        VENT
      );
      add(
        new THREE.CylinderGeometry(0.52, 0.52, 0.12, 8).translate(
          x,
          roofY + 1.16,
          z
        ),
        FAN
      );
    }

    // Stucco facades have awnings over every other ground floor window
    const awning =
      palette.style === 'stucco'
        ? createAwningGeometry(new THREE.Color(palette.roof), CREAM)
        : null;
    for (const { x, y, z, yaw, column, floor } of layOutWindows(plan, topY)) {
      const windows = rand() < 0.72 ? shared.litWindows : shared.dimWindows;
      windows.push(placeAt(x, y, z, yaw));
      if (awning && floor === 0 && column % 2 === 0) {
        details.push(
          awning.clone().applyMatrix4(placeAt(x - cx, y, z - cz, yaw))
        );
      }
    }

    const detailMesh = new THREE.Mesh(mergeParts(details), materials.detailMat);
    detailMesh.castShadow = true;
    detailMesh.receiveShadow = true;
    group.add(detailMesh);
  };

  if (isLowCourt) addCourt();
  else addDetails();

  const hullGeo = mergeParts(hulls);
  shared.hulls.push(hullGeo.clone().translate(cx, 0, cz));
  const stateHull = unpickable(
    new THREE.Mesh(hullGeo, materials.selectedHullMat)
  );
  stateHull.visible = false;
  group.add(stateHull);
  group.traverse((part) => {
    part.userData.building = properties;
  });

  return {
    id: properties.id,
    properties,
    group,
    mainMesh,
    materials: stateMaterials,
    stateHull,
    center: new THREE.Vector3(cx, topY * 0.5, cz),
    labelAnchor: labelAnchorOf(plan),
    radius: Math.hypot(spanX * 0.5, spanZ * 0.5, topY * 0.5),
  };
}

function createWindows(
  { litWindows, dimWindows }: SharedParts,
  materials: SceneMaterials
): THREE.Object3D[] {
  const frameGeo = createWindowFrameGeometry();
  const glassGeo = createWindowGlassGeometry();
  const shadows = { receive: true };
  return [
    createInstances(
      frameGeo,
      materials.windowFrameMat,
      [...litWindows, ...dimWindows],
      shadows
    ),
    createInstances(glassGeo, materials.windowGlassMat, litWindows, shadows),
    createInstances(glassGeo, materials.windowGlassDimMat, dimWindows, shadows),
  ];
}

/** Surrounding buildings: one muted mesh with its ink edges. */
function createContextMesh(
  plans: BuildingPlan[],
  materials: SceneMaterials
): THREE.Mesh {
  const parts = plans.flatMap(({ properties, footprint, holes }, i) => {
    if (!properties.isContext) return [];
    const topY = topOf(properties);
    return paintPrism(
      createPrismGeometry(footprint, 0, topY, holes),
      CONTEXT_ROOFS[i % CONTEXT_ROOFS.length],
      CONTEXT_WALL
    );
  });
  const geo = mergeParts(parts);
  const mesh = unpickable(new THREE.Mesh(geo, materials.contextMat));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.add(
    unpickable(
      new THREE.LineSegments(
        new THREE.EdgesGeometry(geo, 25),
        materials.contextEdgeMat
      )
    )
  );
  return mesh;
}

export function createBuildings(
  plans: BuildingPlan[],
  materials: SceneMaterials,
  rand: () => number
): { objects: THREE.Object3D[]; entries: BuildingMeshEntry[] } {
  const shared: SharedParts = {
    inkLines: [],
    hulls: [],
    litWindows: [],
    dimWindows: [],
  };
  const entries = plans
    .filter(({ properties }) => !properties.isContext)
    .map((plan) => createBuilding(plan, materials, shared, rand));
  const objects = [
    ...entries.map(({ group }) => group),
    createInkLines(shared.inkLines, materials.inkEdgeMat),
    unpickable(new THREE.Mesh(mergeParts(shared.hulls), materials.inkHullMat)),
    createContextMesh(plans, materials),
    ...createWindows(shared, materials),
  ];
  return { objects, entries };
}

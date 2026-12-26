import * as THREE from 'three';
import {
  isBuildingFeature,
  isEnvironmentFeature,
  type CampusGeoJSON,
} from '../types/campus';
import { Bridges } from './bridges';
import {
  createBuildings,
  labelAnchorOf,
  type BuildingMeshEntry,
} from './buildings';
import { polygonToFootprint, polygonToHoles } from './footprint';
import { unpickable } from './geometry';
import {
  SLAB_HALF_X,
  SLAB_HALF_Z,
  createGround,
  readGround,
  type GroundLane,
} from './ground';
import type { SceneMaterials } from './materials';
import { createBushes, createLamps, createTrees, placeProps } from './props';
import { mulberry32 } from './random';

export interface CampusBuildResult {
  root: THREE.Group;
  buildingMap: Map<string, BuildingMeshEntry>;
  /** For every building, also the surrounding ones, which have no entry. */
  labelAnchors: Map<string, THREE.Vector3>;
  /** Extra vegetation that the low-power mode hides. */
  bushes: THREE.Object3D;
  bridges: Bridges;
  dispose: () => void;
}

/** Diorama base: a ground slab over a cream lip, a block of earth and a table. */
function createBase(materials: SceneMaterials): THREE.Group {
  const base = new THREE.Group();
  const width = SLAB_HALF_X * 2;
  const depth = SLAB_HALF_Z * 2;
  const addSlab = (
    margin: number,
    height: number,
    y: number,
    material: THREE.Material,
    shadows: { cast: boolean; receive: boolean }
  ): THREE.Mesh => {
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(width + margin, height, depth + margin),
      material
    );
    slab.position.y = y;
    slab.castShadow = shadows.cast;
    slab.receiveShadow = shadows.receive;
    base.add(slab);
    return slab;
  };

  addSlab(0, 2, -1, materials.sidewalkMat, { cast: false, receive: true });
  const lip = addSlab(5.2, 2.2, -3.1, materials.creamTrimMat, {
    cast: true,
    receive: true,
  });
  const lipEdges = unpickable(
    new THREE.LineSegments(
      new THREE.EdgesGeometry(lip.geometry),
      materials.inkEdgeMat
    )
  );
  lipEdges.position.copy(lip.position);
  base.add(lipEdges);
  addSlab(1.2, 26, -17.2, materials.earthMat, { cast: true, receive: true });
  addSlab(8, 7, -33.7, materials.tabletopMat, { cast: true, receive: false });

  const pinGeo = new THREE.CylinderGeometry(2.2, 2.2, 2.8, 12);
  for (const sz of [-1, 1]) {
    for (const sx of [-1, 1]) {
      const pin = new THREE.Mesh(pinGeo, materials.brassPinMat);
      pin.position.set(sx * (width / 2 + 1.5), -3.05, sz * (depth / 2 + 1.5));
      base.add(pin);
    }
  }
  return base;
}

/**
 * Builds the entire UABC Campus Sauzal 3D miniature diorama from CampusGeoJSON.
 */
export function buildCampusDiorama(
  geojson: CampusGeoJSON,
  materials: SceneMaterials
): CampusBuildResult {
  const rand = mulberry32(318649);
  const ground = readGround(geojson.features.filter(isEnvironmentFeature));
  const plans = geojson.features
    .filter(isBuildingFeature)
    .map(({ properties, geometry }) => ({
      properties,
      footprint: polygonToFootprint(geometry.coordinates),
      holes: polygonToHoles(geometry.coordinates),
    }))
    .filter(({ footprint }) => footprint.length >= 3);

  // Props and buildings share one random sequence, so props come first
  const props = placeProps(
    ground,
    plans.map(({ footprint }) => footprint),
    rand
  );

  const root = new THREE.Group();
  const bridges = new Bridges(
    ground.filter((f): f is GroundLane => f.kind === 'lane' && f.roadClass > 0)
  );
  root.add(
    createBase(materials),
    ...createGround(ground, bridges, materials),
    ...bridges.createObjects(materials)
  );
  const buildings = createBuildings(plans, materials, rand);
  root.add(...buildings.objects, ...createTrees(props.trees, materials));
  const bushes = createBushes(props.bushes, materials);
  root.add(bushes, ...createLamps(props.lamps, materials));

  return {
    root,
    buildingMap: new Map(buildings.entries.map((entry) => [entry.id, entry])),
    labelAnchors: new Map(
      plans.map((plan) => [plan.properties.id, labelAnchorOf(plan)])
    ),
    bushes,
    bridges,
    dispose() {
      root.traverse((object) => {
        if (object instanceof THREE.InstancedMesh) object.dispose();
        if (
          object instanceof THREE.Mesh ||
          object instanceof THREE.LineSegments
        ) {
          object.geometry.dispose();
        }
      });
    },
  };
}

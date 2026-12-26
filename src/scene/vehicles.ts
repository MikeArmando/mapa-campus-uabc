import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { CampusFeature } from '../types/campus';
import { mergeParts, paintGeometry, unpickable } from './geometry';
import type { SceneMaterials } from './materials';
import {
  Traffic,
  VEHICLE_LENGTHS,
  VEHICLE_SCALE,
  type Vehicle,
  type VehicleKind,
} from './traffic';

const PAINTS = [
  '#ff7058',
  '#63b4ff',
  '#ffd447',
  '#fff0c2',
  '#68c79c',
  '#a896ff',
  '#ff85a2',
];
const GLASS = new THREE.Color('#8fdcf7');
const TIRE = new THREE.Color('#2b2538');
const HUBCAP = new THREE.Color('#fff8ea');
const HEADLIGHT = new THREE.Color('#fff3a8');
const TAILLIGHT = new THREE.Color('#ff5266');

const OUTLINE = 0.06;
/** Less than this, and the glass flickers or vanishes in the overview. */
const GLASS_RELIEF = 0.045;
const GROUND_CLEARANCE = 0.38;
const WHEEL_RADIUS = 0.38;
/** Above the asphalt and its paint. */
const ROAD_HEIGHT = 0.42;

/** Shapes from the 3D World diorama. Cabins are a share of the length. */
const SHAPES: Record<
  VehicleKind,
  {
    width: number;
    lower: number;
    cabin: number;
    cabinLength: number;
    cabinZ: number;
  }
> = {
  car: {
    width: 1.72,
    lower: 0.7,
    cabin: 0.64,
    cabinLength: 0.58,
    cabinZ: -0.16,
  },
  van: {
    width: 1.82,
    lower: 0.9,
    cabin: 0.82,
    cabinLength: 0.86,
    cabinZ: -0.12,
  },
  bus: { width: 1.98, lower: 1.1, cabin: 1.02, cabinLength: 0.94, cabinZ: 0 },
};

function createVehicleGeometries(kind: VehicleKind) {
  const { width, lower, cabin, cabinLength, cabinZ } = SHAPES[kind];
  const length = VEHICLE_LENGTHS[kind];
  const cabinY = GROUND_CLEARANCE + lower + cabin / 2 - 0.04;
  const sides = [-1, 1];

  const createBody = (grow: number): THREE.BufferGeometry => {
    const g = grow * 2;
    return mergeParts([
      new RoundedBoxGeometry(
        width + g,
        lower + g,
        length + g,
        2,
        0.16
      ).translate(0, GROUND_CLEARANCE + lower / 2, 0),
      new RoundedBoxGeometry(
        width * 0.9 + g,
        cabin + g,
        length * cabinLength + g,
        2,
        0.14
      ).translate(0, cabinY, cabinZ),
    ]);
  };

  const windows = new THREE.BoxGeometry(
    width * 0.9 + GLASS_RELIEF * 2,
    cabin * 0.56,
    length * cabinLength * 0.8
  ).translate(0, cabinY, cabinZ);
  const windshields = new THREE.BoxGeometry(
    width * 0.74,
    cabin * 0.56,
    length * cabinLength + GLASS_RELIEF * 2
  ).translate(0, cabinY, cabinZ);
  const wheels = sides.flatMap((sx) =>
    sides.flatMap((sz) =>
      [
        { radius: WHEEL_RADIUS, thickness: 0.32, color: TIRE },
        { radius: 0.2, thickness: 0.36, color: HUBCAP },
      ].map(({ radius, thickness, color }) =>
        paintGeometry(
          new THREE.CylinderGeometry(radius, radius, thickness, 12)
            .rotateZ(Math.PI / 2)
            .translate(sx * width * 0.48, WHEEL_RADIUS, sz * length * 0.31),
          color
        )
      )
    )
  );
  const lights = sides.flatMap((sx) =>
    sides.map((sz) =>
      paintGeometry(
        new THREE.BoxGeometry(0.34, 0.24, 0.14).translate(
          sx * width * 0.31,
          GROUND_CLEARANCE + lower * 0.5,
          sz * (length / 2 + 0.01)
        ),
        sz > 0 ? HEADLIGHT : TAILLIGHT
      )
    )
  );

  return {
    body: createBody(0),
    outline: createBody(OUTLINE),
    details: mergeParts([
      paintGeometry(windows, GLASS),
      paintGeometry(windshields, GLASS),
      ...wheels,
    ]),
    lights: mergeParts(lights),
  };
}

/** Draws the decorative traffic with one set of instances per kind. */
export class VehicleRenderer {
  readonly group = new THREE.Group();
  private readonly traffic: Traffic;
  private readonly fleets: {
    vehicles: Vehicle[];
    meshes: THREE.InstancedMesh[];
  }[];
  private readonly bodyMat: THREE.Material;
  private readonly detailMat: THREE.Material;
  private readonly lightMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
  });
  private readonly dummy = new THREE.Object3D();

  constructor(features: CampusFeature[], materials: SceneMaterials) {
    this.traffic = new Traffic(features);
    this.bodyMat = new THREE.MeshToonMaterial({ gradientMap: materials.toon3 });
    // Unlike the shared detail material, it is not pushed behind the cabin
    this.detailMat = new THREE.MeshToonMaterial({
      gradientMap: materials.toon3,
      vertexColors: true,
    });

    const color = new THREE.Color();
    const kinds = Object.keys(SHAPES) as VehicleKind[];
    this.fleets = kinds.map((kind, k) => {
      const vehicles = this.traffic.vehicles.filter((v) => v.kind === kind);
      const { body, outline, details, lights } = createVehicleGeometries(kind);
      const parts: [THREE.BufferGeometry, THREE.Material][] = [
        [body, this.bodyMat],
        [outline, materials.inkOutlineMat],
        [details, this.detailMat],
        [lights, this.lightMat],
      ];
      const meshes = parts.map(([geometry, material]) => {
        const mesh = unpickable(
          new THREE.InstancedMesh(geometry, material, vehicles.length)
        );
        mesh.frustumCulled = false;
        return mesh;
      });
      meshes[0].castShadow = true;
      meshes[0].receiveShadow = true;
      vehicles.forEach((_, i) => {
        meshes[0].setColorAt(i, color.set(PAINTS[(i + k * 2) % PAINTS.length]));
      });
      this.group.add(...meshes);
      return { vehicles, meshes };
    });
    this.update(0);
  }

  update(dt: number): void {
    this.traffic.update(dt);
    for (const { vehicles, meshes } of this.fleets) {
      vehicles.forEach(({ x, z, yaw, size }, i) => {
        this.dummy.position.set(x, ROAD_HEIGHT, z);
        this.dummy.rotation.set(0, yaw, 0);
        this.dummy.scale.setScalar(Math.max(0.001, size * VEHICLE_SCALE));
        this.dummy.updateMatrix();
        for (const mesh of meshes) mesh.setMatrixAt(i, this.dummy.matrix);
      });
      for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const { meshes } of this.fleets) {
      for (const mesh of meshes) {
        mesh.dispose();
        mesh.geometry.dispose();
      }
    }
    this.bodyMat.dispose();
    this.detailMat.dispose();
    this.lightMat.dispose();
  }
}

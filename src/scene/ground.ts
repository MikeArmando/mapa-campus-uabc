import * as THREE from 'three';
import { CAMPUS_HALF_EXTENT_X, CAMPUS_HALF_EXTENT_Z } from '../geo/georef';
import type {
  CampusEnvironmentFeature,
  EnvironmentProperties,
} from '../types/campus';
import {
  clipToRect,
  distanceToSegment,
  isInsidePolygon,
  offsetPolygon,
  polygonToFootprint,
  ringToLocal,
  signedArea,
  subdivide,
  type Pt2,
} from './footprint';
import type { Bridges } from './bridges';
import {
  createInkLines,
  createShape,
  mergeParts,
  unpickable,
} from './geometry';
import type { SceneMaterials } from './materials';

/** The slab extends past the campus data on every side. */
export const SLAB_HALF_X = CAMPUS_HALF_EXTENT_X + 14;
export const SLAB_HALF_Z = CAMPUS_HALF_EXTENT_Z + 14;
const CLIP_X = SLAB_HALF_X - 0.5;
const CLIP_Z = SLAB_HALF_Z - 0.5;

const AREA_KINDS = ['water', 'green', 'pitch', 'parking'] as const;
type AreaKind = (typeof AREA_KINDS)[number];

export interface GroundArea {
  kind: AreaKind;
  footprint: Pt2[];
  /** Footprint as drawn: clipped to the slab, with the sea reaching its border. */
  outline: Pt2[];
}

export interface GroundLane {
  kind: 'lane';
  pts: Pt2[];
  width: number;
  /** 0 is a path; roads go from 1 (service) to 3 (highway). */
  roadClass: number;
  isBridge: boolean;
}

export type GroundFeature = GroundArea | GroundLane;

/** Width of a road or path that has none in the data, by road class. */
const DEFAULT_LANE_WIDTHS = [1.6, 3.4, 5.5, 9];

function roadClassOf({
  kind,
  roadClass,
  width = 0,
}: EnvironmentProperties): number {
  if (roadClass !== undefined) {
    return THREE.MathUtils.clamp(Math.round(roadClass), 0, 3);
  }
  if (kind === 'path' || width < 2.2) return 0;
  if (width < 4.5) return 1;
  return width < 8 ? 2 : 3;
}

const isPastX = (x: number): boolean => Math.abs(x) > CAMPUS_HALF_EXTENT_X - 1;
const isPastZ = (z: number): boolean => Math.abs(z) > CAMPUS_HALF_EXTENT_Z - 1;
const isOnBorder = ([x, z]: Pt2): boolean => isPastX(x) || isPastZ(z);

function readArea(kind: AreaKind, footprint: Pt2[]): GroundArea | null {
  let outline = clipToRect(footprint, SLAB_HALF_X - 1, SLAB_HALF_Z - 1);
  if (outline.length < 3) return null;
  if (kind === 'water') {
    // The ocean data stops at the campus extent; carry it to the slab border
    outline = outline.map(([x, z]) => [
      isPastX(x) ? Math.sign(x) * CLIP_X : x,
      isPastZ(z) ? Math.sign(z) * CLIP_Z : z,
    ]);
  }
  return { kind, footprint, outline };
}

/** Reads the areas, roads and paths, in the order of the data. */
export function readGround(
  features: CampusEnvironmentFeature[]
): GroundFeature[] {
  const ground: GroundFeature[] = [];
  for (const { geometry, properties } of features) {
    if (geometry.type === 'LineString') {
      const roadClass = roadClassOf(properties);
      ground.push({
        kind: 'lane',
        pts: ringToLocal(geometry.coordinates),
        width: properties.width ?? DEFAULT_LANE_WIDTHS[roadClass],
        roadClass,
        isBridge: properties.bridge === 'yes',
      });
      continue;
    }
    const kind = AREA_KINDS.find((k) => k === properties.kind);
    const area =
      kind && readArea(kind, polygonToFootprint(geometry.coordinates));
    if (area) ground.push(area);
  }
  return ground;
}

/** True on the surface of the lane, without the round ends. */
function isAlongLane(
  x: number,
  z: number,
  { pts, width }: GroundLane
): boolean {
  const toLane = Math.min(
    ...pts.slice(1).map((p, i) => distanceToSegment(x, z, pts[i], p))
  );
  const toEnds = Math.min(
    ...[pts[0], pts[pts.length - 1]].map(([ex, ez]) =>
      Math.hypot(x - ex, z - ez)
    )
  );
  return toLane < width * 0.5 && toLane < toEnds - 1e-6;
}

/** A height, or one that depends on the place. */
type Height = number | ((x: number, z: number) => number);
const SLOPE_STEP_METERS = 1.5;

/** Flat polygons on the ground that share one mesh. */
class FlatPolygons {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly indices: number[] = [];

  addPolygon(poly: Pt2[], y: Height): void {
    const clipped = clipToRect(poly, CLIP_X, CLIP_Z);
    if (clipped.length < 3) return;
    const base = this.positions.length / 3;
    for (const [x, z] of clipped) {
      this.positions.push(x, typeof y === 'number' ? y : y(x, z), z);
      this.normals.push(0, 1, 0);
      this.uvs.push(x * 0.08, z * 0.08);
    }
    for (let i = 1; i < clipped.length - 1; i++) {
      this.indices.push(base, base + i, base + i + 1);
    }
  }

  /** Ribbon with mitered bends and round ends. */
  addRibbon(rawPts: Pt2[], width: number, y: Height): void {
    const pts: Pt2[] = [];
    const line =
      typeof y === 'number' ? rawPts : subdivide(rawPts, SLOPE_STEP_METERS);
    for (const p of line) {
      const prev = pts[pts.length - 1];
      if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 0.05)
        pts.push(p);
    }
    if (pts.length < 2) return;

    const half = width * 0.5;
    const last = pts.length - 1;
    const normals = pts.slice(1).map(([x, z], i): Pt2 => {
      const dx = x - pts[i][0];
      const dz = z - pts[i][1];
      const len = Math.hypot(dx, dz) || 1;
      return [-dz / len, dx / len];
    });
    const scaled = ([x, z]: Pt2, by: number): Pt2 => [x * by, z * by];

    // Center to left edge at each point; sharp bends get a round cap instead
    const caps = [0, last];
    const offsets = pts.map((_, i): Pt2 => {
      if (i === 0) return scaled(normals[0], half);
      const before = normals[i - 1];
      if (i === last) return scaled(before, half);
      const sum: Pt2 = [before[0] + normals[i][0], before[1] + normals[i][1]];
      const len = Math.hypot(...sum);
      const bisector: Pt2 = [sum[0] / len, sum[1] / len];
      const dot = bisector[0] * before[0] + bisector[1] * before[1];
      if (len < 0.05 || dot < 0.45) {
        caps.push(i);
        return scaled(before, half);
      }
      return scaled(bisector, Math.min(half * 1.75, half / dot));
    });

    for (let i = 0; i < last; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const [ox, oz] =
        i > 0 && caps.includes(i) ? scaled(normals[i], half) : offsets[i];
      const [px, pz] = offsets[i + 1];
      this.addPolygon(
        [
          [ax + ox, az + oz],
          [bx + px, bz + pz],
          [bx - px, bz - pz],
          [ax - ox, az - oz],
        ],
        y
      );
    }

    for (const [x, z] of caps.map((i) => pts[i])) {
      const circle = Array.from({ length: 16 }, (_, s): Pt2 => {
        const angle = -(s / 16) * Math.PI * 2;
        return [x + Math.cos(angle) * half, z + Math.sin(angle) * half];
      });
      this.addPolygon(circle, y);
    }
  }

  /** Painted dashes spaced along the whole polyline, bends included. */
  addDashes(
    pts: Pt2[],
    dash: number,
    gap: number,
    halfWidth: number,
    y: Height,
    isHidden: (x: number, z: number) => boolean = () => false
  ): void {
    const half = dash * 0.5;
    let next = gap;
    let travelled = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, z1] = pts[i];
      const [x2, z2] = pts[i + 1];
      const len = Math.hypot(x2 - x1, z2 - z1);
      if (len < 1e-6) continue;
      const ux = (x2 - x1) / len;
      const uz = (z2 - z1) / len;
      for (; next < travelled + len; next += dash + gap) {
        const cx = x1 + ux * (next - travelled);
        const cz = z1 + uz * (next - travelled);
        const reachesHidden = [-half, 0, half].some((along) =>
          isHidden(cx + ux * along, cz + uz * along)
        );
        if (reachesHidden) continue;
        this.addPolygon(
          [
            [cx - ux * half + uz * halfWidth, cz - uz * half - ux * halfWidth],
            [cx - ux * half - uz * halfWidth, cz - uz * half + ux * halfWidth],
            [cx + ux * half - uz * halfWidth, cz + uz * half + ux * halfWidth],
            [cx + ux * half + uz * halfWidth, cz + uz * half - ux * halfWidth],
          ],
          y
        );
      }
      travelled += len;
    }
  }

  toGeometry(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(this.positions, 3)
    );
    geo.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(this.normals, 3)
    );
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geo.setIndex(this.indices);
    return geo;
  }
}

export function createGround(
  ground: GroundFeature[],
  bridges: Bridges,
  materials: SceneMaterials
): THREE.Object3D[] {
  const areas = ground.filter((f): f is GroundArea => f.kind !== 'lane');

  const shallows = new FlatPolygons();
  const beach = new FlatPolygons();
  const areaCurbs = new FlatPolygons();
  const roadCurbs = new FlatPolygons();
  const paint = new FlatPolygons();
  const laneLayers = [
    { surface: new FlatPolygons(), y: 0.16, material: materials.pathCreamMat },
    {
      surface: new FlatPolygons(),
      y: 0.26,
      material: materials.roadServiceMat,
    },
    { surface: new FlatPolygons(), y: 0.31, material: materials.roadStreetMat },
    {
      surface: new FlatPolygons(),
      y: 0.36,
      material: materials.roadHighwayMat,
    },
  ];
  const areaLines: number[] = [];

  const addShoreline = (outline: Pt2[]): void => {
    const bands: [FlatPolygons, Pt2[], number, number][] = [
      [beach, offsetPolygon(outline, 3), 7, 0.1],
      [shallows, offsetPolygon(outline, -7), 14, 0.09],
      [paint, outline, 1.5, 0.13],
      [paint, offsetPolygon(outline, -13.5), 0.8, 0.13],
    ];
    for (let i = 0; i < outline.length; i++) {
      const k = (i + 1) % outline.length;
      // The shoreline is every edge that does not run along the slab border
      if (isOnBorder(outline[i]) && isOnBorder(outline[k])) continue;
      for (const [target, line, width, y] of bands) {
        target.addRibbon([line[i], line[k]], width, y);
      }
    }
  };

  const addBorder = (outline: Pt2[]): void => {
    areaCurbs.addRibbon([...outline, outline[0]], 0.9, 0.13);
    outline.forEach(([x1, z1], i) => {
      const [x2, z2] = outline[(i + 1) % outline.length];
      areaLines.push(x1, 0.14, z1, x2, 0.14, z2);
    });
  };

  // A lawn mapped inside another lawn needs no border of its own
  const isInsideLawn = (outline: Pt2[]): boolean =>
    areas.some(
      ({ kind, footprint }) =>
        kind === 'green' &&
        Math.abs(signedArea(footprint)) > Math.abs(signedArea(outline)) &&
        outline.every(([x, z]) => isInsidePolygon(x, z, footprint))
    );

  const roads = ground.filter(
    (f): f is GroundLane => f.kind === 'lane' && f.roadClass >= 2
  );

  const riseOf = (lane: GroundLane, x: number, z: number): number =>
    bridges.isRaised(lane) ? bridges.slopeAt(x, z) : 0;

  const addLane = (lane: GroundLane): void => {
    const { pts, width, roadClass } = lane;
    // Junctions have no paint, except that of the wider road
    const isOnJunction = (x: number, z: number): boolean =>
      roads.some(
        (road) =>
          road !== lane &&
          road.roadClass >= roadClass &&
          isAlongLane(x, z, road) &&
          Math.abs(riseOf(road, x, z) - riseOf(lane, x, z)) < 1
      );
    const heightFrom = (base: number): Height =>
      bridges.isRaised(lane) ? (x, z) => base + bridges.slopeAt(x, z) : base;
    const { surface, y } = laneLayers[roadClass];
    surface.addRibbon(pts, width, heightFrom(y));
    if (roadClass >= 1) {
      // All curbs lie below all asphalt, so junctions stay open
      const curb = roadClass === 1 ? 0.45 : 0.75;
      roadCurbs.addRibbon(pts, width + curb * 2, heightFrom(0.21));
    }
    if (roadClass === 2)
      paint.addDashes(pts, 3, 8, 0.15, heightFrom(0.42), isOnJunction);
    if (roadClass === 3)
      paint.addDashes(pts, 3, 5, 0.24, heightFrom(0.42), isOnJunction);
  };

  for (const feature of ground) {
    if (feature.kind === 'lane') {
      addLane(feature);
    } else if (feature.kind === 'water') {
      addShoreline(feature.outline);
    } else if (!isInsideLawn(feature.outline)) {
      addBorder(feature.outline);
    }
    if (feature.kind === 'pitch') {
      const line = offsetPolygon(feature.outline, -1.6);
      paint.addRibbon([...line, line[0]], 0.35, 0.13);
    }
  }

  const createAreaGeometry = (kind: AreaKind): THREE.BufferGeometry =>
    mergeParts(
      areas
        .filter((area) => area.kind === kind)
        .map(({ outline }) =>
          new THREE.ShapeGeometry(createShape(outline))
            .rotateX(-Math.PI / 2)
            .translate(0, kind === 'water' ? 0.05 : 0.08, 0)
        )
    );
  const layers: [THREE.BufferGeometry, THREE.Material][] = [
    [createAreaGeometry('water'), materials.waterMat],
    [createAreaGeometry('green'), materials.grassMat],
    [createAreaGeometry('pitch'), materials.pitchMat],
    [createAreaGeometry('parking'), materials.parkingMat],
    [shallows.toGeometry(), materials.shallowMat],
    [beach.toGeometry(), materials.shoreMat],
    [areaCurbs.toGeometry(), materials.curbEdgeMat],
    [roadCurbs.toGeometry(), materials.curbEdgeMat],
    ...laneLayers.map(
      ({ surface, material }): [THREE.BufferGeometry, THREE.Material] => [
        surface.toGeometry(),
        material,
      ]
    ),
    [paint.toGeometry(), materials.dashMat],
  ];
  const meshes = layers
    .filter(([geo]) => geo.attributes.position.count > 0)
    .map(([geo, material]) => {
      const mesh = unpickable(new THREE.Mesh(geo, material));
      mesh.receiveShadow = true;
      return mesh;
    });
  return [...meshes, createInkLines(areaLines, materials.inkEdgeMat)];
}

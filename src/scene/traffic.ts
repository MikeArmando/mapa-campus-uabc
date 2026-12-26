import {
  isEnvironmentFeature,
  type CampusEnvironmentFeature,
  type CampusFeature,
} from '../types/campus';
import { distanceToSegment, lerp, ringToLocal, type Pt2 } from './footprint';
import { mulberry32 } from './random';

export type VehicleKind = 'car' | 'van' | 'bus';

/** Vehicles are larger than life, like the figures, so the overview shows them. */
export const VEHICLE_SCALE = 2;
/** Lengths before scaling. */
export const VEHICLE_LENGTHS: Record<VehicleKind, number> = {
  car: 3.25,
  van: 3.8,
  bus: 5.5,
};

/** Speeds in meters per second. */
const HIGHWAY = 15;
const RAMP = 10;
const ACCESS = 7;
const ROUNDABOUT = 5;

type Leg = [laneId: string, speed: number];

const EASTBOUND: Leg[] = [
  ['r-37', HIGHWAY],
  ['r-32', HIGHWAY],
];
const WESTBOUND: Leg[] = [
  ['r-6', HIGHWAY],
  ['r-29', HIGHWAY],
];
/** Leaves the highway, goes around the campus roundabout and returns. */
const CAMPUS_VISIT: Leg[] = [
  ['r-37', HIGHWAY],
  ['r-5', RAMP],
  ['r-2', ACCESS],
  ['r-10', ROUNDABOUT],
  ['r-1', ACCESS],
  ['r-7', RAMP],
  ['r-32', HIGHWAY],
];

/**
 * Each route has a highway lane of its own, so routes never merge. Lanes are
 * meters to the right of the center line.
 */
const ROUTES: { legs: Leg[]; lane: number; vehicles: VehicleKind[] }[] = [
  { legs: EASTBOUND, lane: -2.2, vehicles: ['car', 'van', 'car'] },
  {
    legs: CAMPUS_VISIT,
    lane: 2.2,
    vehicles: ['car', 'bus', 'car', 'van', 'car'],
  },
  { legs: WESTBOUND, lane: -2.2, vehicles: ['car', 'car', 'van'] },
  { legs: WESTBOUND, lane: 2.2, vehicles: ['bus', 'car', 'car'] },
];

const HIGHWAY_NAME = 'Carretera Tijuana–Ensenada';
const HIGHWAY_CLASS = 3;
/** Smoothing radii in meters, for the bends and for changes of lane. */
const BEND_RADIUS = 3;
const LANE_CHANGE_RADIUS = 12;
/** Vehicles grow and shrink over this distance at the ends of the map. */
const FADE_METERS = 12;
const LOOKAHEAD_SECONDS = 1.5;
const ACCELERATION = 3;
const BRAKING = 7;

interface RoutePoint {
  x: number;
  z: number;
  speed: number;
}

export interface Vehicle {
  kind: VehicleKind;
  x: number;
  z: number;
  yaw: number;
  /** From 0 at the ends of the map to 1. */
  size: number;
  meters: number;
  speed: number;
}

/**
 * Tells whether a point is within `margin` meters of the highway, its ramps or
 * another road that vehicles use.
 */
export function createTrafficRoadTest(
  features: CampusFeature[]
): (x: number, z: number, margin: number) => boolean {
  const ids = new Set(ROUTES.flatMap(({ legs }) => legs.map(([id]) => id)));
  const roads = features.filter(isEnvironmentFeature).flatMap((feature) => {
    const { geometry, properties } = feature;
    const { id, name, width = 0 } = properties;
    if (geometry.type !== 'LineString') return [];
    if (name !== HIGHWAY_NAME && !ids.has(id)) return [];
    return [{ pts: ringToLocal(geometry.coordinates), half: width / 2 }];
  });
  return (x, z, margin) =>
    roads.some(({ pts, half }) =>
      pts
        .slice(1)
        .some((p, i) => distanceToSegment(x, z, pts[i], p) < half + margin)
    );
}

function isSamePoint(a: Pt2, b: Pt2): boolean {
  return Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.01;
}

/** The part of a lane between two of its points, around the loop if needed. */
function cutLane(pts: Pt2[], start: Pt2, end: Pt2): Pt2[] {
  const from = pts.findIndex((p) => isSamePoint(p, start));
  const to = pts.findIndex((p) => isSamePoint(p, end));
  if (from <= to) return pts.slice(from, to + 1);
  return [...pts.slice(from), ...pts.slice(1, to + 1)];
}

/** Averages the values within `radius` positions, less near both ends. */
function smooth(values: number[], radius: number): number[] {
  return values.map((_, i) => {
    const reach = Math.min(radius, i, values.length - 1 - i);
    let sum = 0;
    for (let k = i - reach; k <= i + reach; k++) sum += values[k];
    return sum / (reach * 2 + 1);
  });
}

/** Joins the legs where they share a point and samples them every meter. */
function createRoute(
  legs: Leg[],
  lane: number,
  lanes: Map<string, CampusEnvironmentFeature>
): RoutePoint[] {
  const roads = legs.map(([id, speed]) => {
    const feature = lanes.get(id);
    if (feature?.geometry.type !== 'LineString') {
      throw new Error(`Traffic road not found: ${id}`);
    }
    return {
      pts: ringToLocal(feature.geometry.coordinates),
      offset: feature.properties.roadClass === HIGHWAY_CLASS ? lane : 0,
      speed,
    };
  });
  const joints = roads.slice(1).map(({ pts }, i) => {
    const joint = roads[i].pts.find((p) => pts.some((q) => isSamePoint(p, q)));
    if (!joint) throw new Error(`Traffic roads do not meet: ${legs[i + 1][0]}`);
    return joint;
  });

  const xs: number[] = [];
  const zs: number[] = [];
  const offsets: number[] = [];
  const speeds: number[] = [];
  let next = 0;
  roads.forEach(({ pts, offset, speed }, i) => {
    const part = cutLane(
      pts,
      joints[i - 1] ?? pts[0],
      joints[i] ?? pts[pts.length - 1]
    );
    for (let k = 1; k < part.length; k++) {
      const [a, b] = [part[k - 1], part[k]];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (; next < length; next++) {
        xs.push(lerp(a[0], b[0], next / length));
        zs.push(lerp(a[1], b[1], next / length));
        offsets.push(offset);
        speeds.push(speed);
      }
      next -= length;
    }
  });

  const [cx, cz] = [smooth(xs, BEND_RADIUS), smooth(zs, BEND_RADIUS)];
  // Vehicles change lanes on the ramps, away from those that stay on the highway
  const extended = offsets.map(
    (_, i) =>
      offsets
        .slice(Math.max(0, i - LANE_CHANGE_RADIUS), i + LANE_CHANGE_RADIUS + 1)
        .find((offset) => offset !== 0) ?? 0
  );
  const toRight = smooth(extended, LANE_CHANGE_RADIUS);
  return cx.map((x, i) => {
    const before = Math.max(0, i - 1);
    const after = Math.min(cx.length - 1, i + 1);
    const dx = cx[after] - cx[before];
    const dz = cz[after] - cz[before];
    const scale = toRight[i] / Math.hypot(dx, dz);
    return { x: x - dz * scale, z: cz[i] + dx * scale, speed: speeds[i] };
  });
}

function pointAt(route: RoutePoint[], meters: number): RoutePoint {
  const at = Math.max(0, Math.min(route.length - 1.001, meters));
  const a = route[Math.floor(at)];
  const b = route[Math.floor(at) + 1];
  const t = at % 1;
  return { x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), speed: a.speed };
}

/**
 * Decorative vehicles that drive in a line along a few fixed routes. The speed
 * depends only on the place, so they never catch up with each other.
 */
export class Traffic {
  readonly vehicles: Vehicle[] = [];
  private readonly queues: { route: RoutePoint[]; vehicles: Vehicle[] }[];

  constructor(features: CampusFeature[]) {
    const lanes = new Map(
      features.filter(isEnvironmentFeature).map((f) => [f.properties.id, f])
    );
    const rand = mulberry32(2026);
    this.queues = ROUTES.map(({ legs, lane, vehicles: kinds }) => {
      const route = createRoute(legs, lane, lanes);
      const spacing = route.length / kinds.length;
      const vehicles = kinds.map((kind, i) => {
        const meters = (i + rand() * 0.6) * spacing;
        const { speed } = pointAt(route, meters);
        return { kind, x: 0, z: 0, yaw: 0, size: 0, meters, speed };
      });
      this.vehicles.push(...vehicles);
      return { route, vehicles };
    });
    this.update(0);
  }

  update(dt: number): void {
    for (const { route, vehicles } of this.queues) {
      for (const vehicle of vehicles) this.drive(vehicle, route, dt);
    }
  }

  private drive(vehicle: Vehicle, route: RoutePoint[], dt: number): void {
    const { meters, speed } = vehicle;
    const length = VEHICLE_LENGTHS[vehicle.kind] * VEHICLE_SCALE;
    const target = Math.min(
      pointAt(route, meters).speed,
      pointAt(route, meters + speed * LOOKAHEAD_SECONDS).speed
    );
    vehicle.speed += Math.max(
      -BRAKING * dt,
      Math.min(ACCELERATION * dt, target - speed)
    );
    vehicle.meters = (meters + vehicle.speed * dt) % route.length;

    // The line between both axles gives the heading
    const axle = length * 0.31;
    const rear = pointAt(route, vehicle.meters - axle);
    const front = pointAt(route, vehicle.meters + axle);
    vehicle.x = (rear.x + front.x) / 2;
    vehicle.z = (rear.z + front.z) / 2;
    vehicle.yaw = Math.atan2(front.x - rear.x, front.z - rear.z);
    const toEnd = Math.min(vehicle.meters, route.length - vehicle.meters);
    vehicle.size = Math.min(1, toEnd / FADE_METERS);
  }
}

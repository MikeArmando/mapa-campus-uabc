import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  Traffic,
  VEHICLE_LENGTHS,
  VEHICLE_SCALE,
  type Vehicle,
} from '../src/scene/traffic';
import {
  HIGHWAY,
  ROUNDABOUT,
  type Road,
  campus,
  isOnRoad,
  roads,
  trafficRoads,
} from './trafficRoads';

const FRAME_SECONDS = 1 / 30;
const SIMULATED_SECONDS = 180;

/** Calls `check` twice per simulated second. */
function drive(check: (vehicles: Vehicle[]) => void): void {
  const traffic = new Traffic(campus.features);
  const frames = SIMULATED_SECONDS / FRAME_SECONDS;
  for (let frame = 0; frame < frames; frame++) {
    traffic.update(FRAME_SECONDS);
    if (frame % 15 === 0) check(traffic.vehicles);
  }
}

test('vehicles stay on the highway, the roundabout and its access roads', () => {
  drive((vehicles) => {
    for (const vehicle of vehicles) {
      assert.ok(
        trafficRoads.some((road) => isOnRoad(vehicle, road)),
        `a ${vehicle.kind} left the road at ${vehicle.x}, ${vehicle.z}`
      );
    }
  });
});

test('vehicles use both the highway and the roundabout', () => {
  const highway = roads.filter(({ name }) => name === HIGHWAY);
  const roundabout = roads.filter(({ id }) => id === ROUNDABOUT);
  let [onHighway, onRoundabout] = [false, false];
  drive((vehicles) => {
    const isAnyOn = (some: Road[]) =>
      vehicles.some((v) => some.some((road) => isOnRoad(v, road)));
    onHighway ||= isAnyOn(highway);
    onRoundabout ||= isAnyOn(roundabout);
  });
  assert.deepEqual(
    { onHighway, onRoundabout },
    {
      onHighway: true,
      onRoundabout: true,
    }
  );
});

test('vehicles in the same lane keep their distance', () => {
  const LANE_METERS = 4;
  drive((vehicles) => {
    vehicles.forEach((a, i) => {
      for (const b of vehicles.slice(i + 1)) {
        const [dx, dz] = [b.x - a.x, b.z - a.z];
        const [ux, uz] = [Math.sin(a.yaw), Math.cos(a.yaw)];
        const isSameLane = Math.abs(dx * uz - dz * ux) < LANE_METERS;
        const minimum =
          ((VEHICLE_LENGTHS[a.kind] + VEHICLE_LENGTHS[b.kind]) / 2) *
          VEHICLE_SCALE;
        assert.ok(
          !isSameLane || Math.abs(dx * ux + dz * uz) > minimum,
          `a ${a.kind} and a ${b.kind} overlap at ${a.x}, ${a.z}`
        );
      }
    });
  });
});

test('vehicles move forward', () => {
  const traffic = new Traffic(campus.features);
  for (let second = 0; second < SIMULATED_SECONDS; second++) {
    const before = traffic.vehicles.map(({ x, z, yaw }) => ({ x, z, yaw }));
    traffic.update(FRAME_SECONDS);
    traffic.vehicles.forEach(({ kind, x, z }, i) => {
      const [dx, dz] = [x - before[i].x, z - before[i].z];
      if (Math.hypot(dx, dz) > 10) return; // Went back to the start of its route
      const ahead = dx * Math.sin(before[i].yaw) + dz * Math.cos(before[i].yaw);
      assert.ok(ahead > 0, `a ${kind} did not move forward at ${x}, ${z}`);
    });
    for (let frame = 1; frame < 30; frame++) traffic.update(FRAME_SECONDS);
  }
});

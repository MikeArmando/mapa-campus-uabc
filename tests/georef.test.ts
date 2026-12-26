import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import {
  CAMPUS_BOUNDARY_RING,
  isInsideCampus,
  isPointInPolygon,
  latLonToLocal,
  localToLatLon,
} from '../src/geo/georef';

type Ring = [number, number][];

interface OutlinePolygon {
  id: string;
  name?: string;
  isContext: boolean;
  ring: Ring;
}

const MAX_OFFSET_METERS = 0.5;

/** Buildings that OpenStreetMap names otherwise, not at all, or draws as one. */
const OSM_WAYS: Record<string, string> = {
  'b-21': 'way/706517243',
  'b-60': 'way/1032387200',
  'b-102': 'way/1295793624',
  'b-113': 'way/706517242',
  'b-179': 'way/706517243',
};

/**
 * Buildings whose outline comes from the campus sketch, because OpenStreetMap
 * draws them together with the area around them.
 */
const PARTS_OF_OSM_WAYS: Record<string, string> = {
  'b-51': 'way/706517341',
  'b-176': 'way/1530154948',
};

function readFeatures(relativePath: string): any[] {
  const url = new URL(relativePath, import.meta.url);
  return JSON.parse(fs.readFileSync(url, 'utf-8')).features;
}

function toPolygons(features: any[]): OutlinePolygon[] {
  return features
    .filter((f) => f.geometry.type === 'Polygon')
    .map((f) => ({
      id: f.id ?? f.properties.id,
      name: f.properties.name,
      isContext: f.properties.isContext === true,
      ring: f.geometry.coordinates[0],
    }));
}

function boundsCenter(ring: Ring): { lat: number; lon: number } {
  const lons = ring.map(([lon]) => lon);
  const lats = ring.map(([, lat]) => lat);
  return {
    lat: (Math.min(...lats) + Math.max(...lats)) / 2,
    lon: (Math.min(...lons) + Math.max(...lons)) / 2,
  };
}

const campusFeatures = readFeatures('../public/data/campus.geojson');
const campusBuildings = toPolygons(
  campusFeatures.filter((f) => 'category' in f.properties)
);

test('named buildings match their OpenStreetMap position', () => {
  const osmPolygons = toPolygons(readFeatures('../export.geojson'));

  let compared = 0;
  for (const building of campusBuildings) {
    if (building.id in PARTS_OF_OSM_WAYS) continue;
    const way = OSM_WAYS[building.id];
    const matches = osmPolygons.filter((polygon) =>
      way ? polygon.id === way : polygon.name === building.name
    );
    assert.ok(!way || matches.length === 1, `${way} is missing`);
    if (matches.length !== 1) continue;
    const outlines = way
      ? campusBuildings.filter(({ id }) => OSM_WAYS[id] === way)
      : [building];
    const actual = boundsCenter(outlines.flatMap(({ ring }) => ring));
    const expected = boundsCenter(matches[0].ring);
    const { x, z } = latLonToLocal(actual.lat, actual.lon, expected);
    const offset = Math.hypot(x, z);
    assert.ok(
      offset < MAX_OFFSET_METERS,
      `${building.name} is ${offset.toFixed(1)} m away from OpenStreetMap`
    );
    compared++;
  }
  assert.ok(compared >= 40, `only ${compared} buildings were compared`);
});

test('a building drawn as a part stays inside its OpenStreetMap outline', () => {
  const osmPolygons = toPolygons(readFeatures('../export.geojson'));
  for (const [id, way] of Object.entries(PARTS_OF_OSM_WAYS)) {
    const building = campusBuildings.find((polygon) => polygon.id === id);
    const whole = osmPolygons.find((polygon) => polygon.id === way);
    assert.ok(building && whole);
    const outside = building.ring.filter(
      ([lon, lat]) => !isPointInPolygon(lat, lon, whole.ring)
    );
    assert.deepEqual(outside, [], building.name);
  }
});

test('geofence ring matches the campus_boundary feature', () => {
  const boundary = campusFeatures.find(
    (f) => f.properties.kind === 'campus_boundary'
  );
  assert.deepEqual(CAMPUS_BOUNDARY_RING, boundary.geometry.coordinates[0]);
});

test('geofence contains every campus building', () => {
  const outside = campusBuildings
    .filter((b) => !b.isContext)
    .filter((b) => {
      const { lat, lon } = boundsCenter(b.ring);
      return !isInsideCampus(lat, lon);
    })
    .map((b) => b.name);
  assert.deepEqual(outside, []);
});

test('geofence excludes the buildings that do not belong to the campus', () => {
  // Drawn as context, but they stand among the campus buildings
  const onCampus = ['b-54', 'b-55'];
  const inside = campusFeatures
    .filter(
      (f) => f.properties.isContext && !onCampus.includes(f.properties.id)
    )
    .filter((f) =>
      f.geometry.coordinates[0].some(([lon, lat]: [number, number]) =>
        isInsideCampus(lat, lon)
      )
    )
    .map((f) => f.properties.id);
  assert.deepEqual(inside, []);
});

test('geofence accepts the library and rejects downtown Ensenada', () => {
  assert.equal(isInsideCampus(31.86478, -116.66718), true);
  assert.equal(isInsideCampus(31.8667, -116.5964), false);
});

test('geofence follows the campus outline, not its bounding box', () => {
  // About 20 m west of the boundary, level with the library
  assert.equal(isInsideCampus(31.86478, -116.669), false);
  // North-east corner, outside the northern pitches
  assert.equal(isInsideCampus(31.8682, -116.666), false);
});

test('local coordinates are meters with east as +x and south as +z', () => {
  // On the WGS84 ellipsoid at this latitude, 0.001 degrees are 94.6 m of
  // longitude and 110.9 m of latitude
  const origin = { lat: 31.865, lon: -116.667 };
  const { x, z } = latLonToLocal(31.866, -116.666, origin);
  assert.ok(Math.abs(x - 94.6) < 0.5, `x was ${x}`);
  assert.ok(Math.abs(z + 110.9) < 0.5, `z was ${z}`);
});

test('local projection round-trips to WGS84', () => {
  const { x, z } = latLonToLocal(31.8637, -116.6671);
  const { lat, lon } = localToLatLon(x, z);
  assert.ok(Math.abs(lat - 31.8637) < 1e-9);
  assert.ok(Math.abs(lon + 116.6671) < 1e-9);
});

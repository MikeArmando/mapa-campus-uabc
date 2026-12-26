import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { latLonToLocal } from '../src/geo/georef';
import { createBuildings } from '../src/scene/buildings';
import { polygonToFootprint, polygonToHoles } from '../src/scene/footprint';
import type { SceneMaterials } from '../src/scene/materials';
import { isBuildingFeature, type CampusGeoJSON } from '../src/types/campus';

const campus = JSON.parse(
  readFileSync(
    new URL('../public/data/campus.geojson', import.meta.url),
    'utf8'
  )
) as CampusGeoJSON;

/** Everything drawn for E1 that a vertical ray at a coordinate goes through. */
function hitsAt(lat: number, lon: number): THREE.Intersection[] {
  const e1 = campus.features
    .filter(isBuildingFeature)
    .find((f) => f.properties.name === 'E1');
  assert.ok(e1);
  const { coordinates } = e1.geometry;
  const wall = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const states = { normal: [wall, wall] };
  const { entries } = createBuildings(
    [
      {
        properties: e1.properties,
        footprint: polygonToFootprint(coordinates),
        holes: polygonToHoles(coordinates),
      },
    ],
    {
      categoryMaterials: { aulas: states, otro: states },
      detailMat: wall,
    } as unknown as SceneMaterials,
    () => 0.5
  );
  const { group } = entries[0];
  group.updateMatrixWorld(true);
  const { x, z } = latLonToLocal(lat, lon);
  const down = new THREE.Raycaster(
    new THREE.Vector3(x, 100, z),
    new THREE.Vector3(0, -1, 0)
  );
  return down.intersectObject(group, true);
}

test('every wing of a building with a courtyard can be picked', () => {
  const wings: [number, number][] = [
    [31.8659, -116.66844],
    [31.8659, -116.66819],
    [31.866, -116.66831],
    [31.86581, -116.66831],
  ];
  for (const [lat, lon] of wings) {
    const [hit] = hitsAt(lat, lon);
    assert.equal(hit?.object.userData.building.id, 'b-113', `${lat}, ${lon}`);
  }
});

test('nothing covers the courtyard of a building', () => {
  assert.equal(hitsAt(31.8659, -116.66831).length, 0);
});

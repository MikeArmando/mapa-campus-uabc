import {
  isBuildingFeature,
  type CampusBuildingFeature,
  type CampusFeature,
} from '../types/campus';
import { isPointInPolygon } from './georef';

/** The building at a coordinate, the tallest if several overlap. */
export function buildingAt(
  features: CampusFeature[],
  lat: number,
  lon: number
): CampusBuildingFeature | null {
  let tallest: CampusBuildingFeature | null = null;
  for (const feature of features) {
    if (!isBuildingFeature(feature)) continue;
    const [outline, ...holes] = feature.geometry.coordinates;
    if (
      isPointInPolygon(lat, lon, outline) &&
      !holes.some((hole) => isPointInPolygon(lat, lon, hole)) &&
      feature.properties.height > (tallest?.properties.height ?? 0)
    ) {
      tallest = feature;
    }
  }
  return tallest;
}

/** Rooftop height in meters at a coordinate, or 0 on open ground. */
export function rooftopHeightAt(
  features: CampusFeature[],
  lat: number,
  lon: number
): number {
  return buildingAt(features, lat, lon)?.properties.height ?? 0;
}

/**
 * Domain types for UABC Campus Sauzal 3D diorama map
 * and ephemeral real-time presence protocol.
 */

export type BuildingCategory =
  | 'aulas'
  | 'laboratorios'
  | 'administracion'
  | 'biblioteca'
  | 'cafeteria'
  | 'deportivo'
  | 'otro';

export type EnvironmentKind =
  'road' | 'path' | 'green' | 'pitch' | 'water' | 'parking' | 'campus_boundary';

export interface BuildingProperties {
  id: string;
  name: string;
  shortName?: string;
  category: BuildingCategory;
  faculty?: string;
  institute?: string;
  services?: string;
  levels: number;
  height: number;
  isContext?: boolean;
  description?: string;
}

export interface EnvironmentProperties {
  id: string;
  name?: string;
  kind: EnvironmentKind;
  width?: number;
  roadClass?: number;
  bridge?: 'yes';
}

export type LonLat = [number, number];

export interface PolygonGeometry {
  type: 'Polygon';
  coordinates: LonLat[][];
}

export interface LineStringGeometry {
  type: 'LineString';
  coordinates: LonLat[];
}

export type CampusGeometry = PolygonGeometry | LineStringGeometry;

export interface CampusBuildingFeature {
  type: 'Feature';
  geometry: PolygonGeometry;
  properties: BuildingProperties;
}

export interface CampusEnvironmentFeature {
  type: 'Feature';
  geometry: CampusGeometry;
  properties: EnvironmentProperties;
}

export type CampusFeature = CampusBuildingFeature | CampusEnvironmentFeature;

export interface CampusGeoJSON {
  type: 'FeatureCollection';
  name?: string;
  features: CampusFeature[];
}

export function isBuildingFeature(
  feature: CampusFeature
): feature is CampusBuildingFeature {
  return 'category' in feature.properties;
}

export function isEnvironmentFeature(
  feature: CampusFeature
): feature is CampusEnvironmentFeature {
  return 'kind' in feature.properties;
}

export const SESSION_EXPIRED_CLOSE_CODE = 4003;
export const TOO_MANY_MESSAGES_CLOSE_CODE = 4008;

export type PresenceClientMessage =
  | { t: 'pos'; lat: number; lng: number; acc: number; ts: number }
  | { t: 'stop' }
  | { t: 'name'; show: boolean }
  | { t: 'note'; text: string }
  | { t: 'report'; id: string };

export interface SharedNote {
  id: string;
  text: string;
}

export interface PresenceSnapshot {
  t: 'snap';
  ts: number;
  /** How many people are sharing their position. */
  n: number;
  /** Positions as [lat, lng] tuples. */
  p: [number, number][];
  /** Optional parallel array of GPS accuracy radii in meters. */
  acc?: number[];
  /** Parallel to `p`; present only if someone chose to show their name. */
  names?: (string | null)[];
  notes?: (SharedNote | null)[];
  /** Index in `p` of the recipient's own position; absent if they do not share. */
  me?: number;
}

export type PresenceServerMessage = PresenceSnapshot | { t: 'note-removed' };

/** Value of `?sign-in=` when the server returns the person to the map. */
export type SignInResult = 'ok' | 'account' | 'cancelled' | 'failed';

export interface AuthSession {
  name: string;
  expiresAt: number;
}

export interface SceneSettings {
  lowPower: boolean;
  showLabels: boolean;
}

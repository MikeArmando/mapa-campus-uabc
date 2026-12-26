import { isInsideCampus, roundCoord5 } from '../geo/georef';

/** Limits that the browser and both hubs share. */
export const POSITION_LIMITS = {
  /** Maximum accepted GPS horizontal accuracy radius in meters. */
  maxAccuracyMeters: 50,
  /** Minimum interval between accepted positions of one connection. */
  minIntervalMs: 5000,
  /** Time after which a position that is not updated expires. */
  ttlMs: 45_000,
};

export interface PresencePosition {
  lat: number;
  lng: number;
  acc: number;
  expiresAt: number;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Applies the hub rules to a received location: rate limit, accuracy, geofence,
 * rounding and expiration. Returns null if the location must be ignored.
 */
export function acceptPosition(
  received: { lat?: unknown; lng?: unknown; acc?: unknown },
  lastAcceptedAt: number,
  now: number
): PresencePosition | null {
  const { lat, lng, acc } = received;
  if (
    now - lastAcceptedAt < POSITION_LIMITS.minIntervalMs ||
    !isFiniteNumber(lat) ||
    !isFiniteNumber(lng) ||
    !isFiniteNumber(acc) ||
    acc < 0 ||
    acc > POSITION_LIMITS.maxAccuracyMeters ||
    !isInsideCampus(lat, lng)
  ) {
    return null;
  }
  return {
    lat: roundCoord5(lat),
    lng: roundCoord5(lng),
    acc: Math.round(acc),
    expiresAt: now + POSITION_LIMITS.ttlMs,
  };
}

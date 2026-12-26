import { CAMPUS_CENTER, type GeoOrigin } from './georef';

const DEG = Math.PI / 180;
const J2000_MS = Date.UTC(2000, 0, 1, 12);
const FULL_DAY_ELEVATION = 3;
const FULL_NIGHT_ELEVATION = -6;

/** Sun elevation in degrees, from the low-precision solar position formula. */
export function sunElevation(
  date: Date,
  { lat, lon }: GeoOrigin = CAMPUS_CENTER
): number {
  const days = (date.getTime() - J2000_MS) / 86_400_000;
  const anomaly = (357.529 + 0.98560028 * days) * DEG;
  const longitude =
    (280.459 +
      0.98564736 * days +
      1.915 * Math.sin(anomaly) +
      0.02 * Math.sin(2 * anomaly)) *
    DEG;
  const tilt = 23.439 * DEG;
  const declination = Math.asin(Math.sin(tilt) * Math.sin(longitude));
  const rightAscension = Math.atan2(
    Math.cos(tilt) * Math.sin(longitude),
    Math.cos(longitude)
  );
  const siderealDegrees = 280.46061837 + 360.98564736629 * days;
  const hourAngle = (siderealDegrees + lon) * DEG - rightAscension;
  const latitude = lat * DEG;
  return (
    Math.asin(
      Math.sin(latitude) * Math.sin(declination) +
        Math.cos(latitude) * Math.cos(declination) * Math.cos(hourAngle)
    ) / DEG
  );
}

/** 0 in full daylight, 1 at night, in between during twilight. */
export function nightFactor(date: Date): number {
  const factor =
    (FULL_DAY_ELEVATION - sunElevation(date)) /
    (FULL_DAY_ELEVATION - FULL_NIGHT_ELEVATION);
  return Math.min(1, Math.max(0, factor));
}

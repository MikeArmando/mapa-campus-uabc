import {
  CAMPUS_HALF_EXTENT_X,
  CAMPUS_HALF_EXTENT_Z,
  latLonToLocal,
} from '../geo/georef';
import { POSITION_LIMITS } from './presencePosition';

const { maxAccuracyMeters } = POSITION_LIMITS;

export interface DeviceLocation {
  lat: number;
  lng: number;
  acc: number;
}

export interface OwnLocationOptions {
  onActiveChange: (active: boolean) => void;
  /** Null while the person cannot be placed on the map. */
  onLocation: (location: DeviceLocation | null) => void;
  onNotice: (message: string) => void;
}

const FRESH_POSITION_MS = 5000;

const NOTICES = {
  unsupported: 'Tu navegador no permite obtener tu ubicación.',
  denied:
    'Falta el permiso de ubicación. Actívalo en los ajustes de tu navegador e inténtalo de nuevo.',
  unavailable: 'No se pudo obtener tu ubicación. El mapa seguirá intentando.',
  weak: 'La señal del GPS es débil. Acércate a un lugar abierto.',
  outside: 'Estás fuera del mapa. Aparecerás cuando llegues al campus.',
};

type NoticeKind = keyof typeof NOTICES;

function isOnMap(lat: number, lng: number): boolean {
  const { x, z } = latLonToLocal(lat, lng);
  return (
    Math.abs(x) <= CAMPUS_HALF_EXTENT_X && Math.abs(z) <= CAMPUS_HALF_EXTENT_Z
  );
}

/** Reads the location of the device for its own map; it is never sent or stored. */
export class OwnLocation {
  private readonly options: OwnLocationOptions;
  private active = false;
  private watchId: number | null = null;
  private lastNotice: NoticeKind | null = null;

  constructor(options: OwnLocationOptions) {
    this.options = options;
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  isActive(): boolean {
    return this.active;
  }

  /**
   * While another reader keeps the GPS on, the browser gives a new one nothing
   * until the position changes, so the last known position is used.
   * If it is already on, repeats why the person cannot be placed.
   */
  start(isGpsInUse = false): void {
    if (this.active) {
      if (this.lastNotice) this.options.onNotice(NOTICES[this.lastNotice]);
      return;
    }
    this.lastNotice = null;
    if (!('geolocation' in navigator)) {
      this.notify('unsupported');
      return;
    }
    this.active = true;
    this.options.onActiveChange(true);
    this.watch(isGpsInUse ? Infinity : FRESH_POSITION_MS);
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    this.clearWatch();
    this.options.onLocation(null);
    this.options.onActiveChange(false);
  }

  dispose(): void {
    this.stop();
    document.removeEventListener(
      'visibilitychange',
      this.handleVisibilityChange
    );
  }

  private readonly handleVisibilityChange = (): void => {
    if (!this.active) return;
    if (document.visibilityState === 'visible') this.watch();
    else this.clearWatch();
  };

  private watch(maximumAge = FRESH_POSITION_MS): void {
    if (this.watchId !== null) return;
    this.watchId = navigator.geolocation.watchPosition(
      this.handlePosition,
      this.handleError,
      { enableHighAccuracy: true, maximumAge, timeout: 15000 }
    );
  }

  private clearWatch(): void {
    if (this.watchId === null) return;
    navigator.geolocation.clearWatch(this.watchId);
    this.watchId = null;
  }

  private readonly handlePosition = ({ coords }: GeolocationPosition): void => {
    if (!this.active) return;
    const { latitude: lat, longitude: lng, accuracy: acc } = coords;
    if (acc > maxAccuracyMeters) {
      this.notify('weak');
      return;
    }
    if (!isOnMap(lat, lng)) {
      this.notify('outside');
      this.options.onLocation(null);
      return;
    }
    this.lastNotice = null;
    this.options.onLocation({ lat, lng, acc });
  };

  private readonly handleError = (error: GeolocationPositionError): void => {
    if (!this.active) return;
    if (error.code === error.PERMISSION_DENIED) {
      this.stop();
      this.notify('denied');
      return;
    }
    this.notify('unavailable');
  };

  /** The GPS repeats the same problem, but the person reads it once. */
  private notify(kind: NoticeKind): void {
    if (this.lastNotice === kind) return;
    this.lastNotice = kind;
    this.options.onNotice(NOTICES[kind]);
  }
}

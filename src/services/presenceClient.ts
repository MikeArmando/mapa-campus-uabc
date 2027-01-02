import { isInsideCampus, roundCoord5 } from '../geo/georef';
import type {
  PresenceClientMessage,
  PresenceServerMessage,
  PresenceSnapshot,
} from '../types/campus';
import {
  SESSION_EXPIRED_CLOSE_CODE,
  TOO_MANY_MESSAGES_CLOSE_CODE,
} from '../types/campus';
import { POSITION_LIMITS } from './presencePosition';

const { maxAccuracyMeters, minIntervalMs, ttlMs } = POSITION_LIMITS;
const FRESH_POSITION_MS = 5000;
/** Leaves time for a second attempt before the hub forgets the position. */
const RESEND_MS = ttlMs / 3;

export type PresenceConnectionStatus =
  'disconnected' | 'connecting' | 'connected' | 'error';

export type PresenceFeedbackKind =
  | 'sharing_active'
  | 'low_accuracy'
  | 'outside_campus'
  | 'permission_denied'
  | 'unavailable'
  | 'timeout'
  | 'paused_background'
  | 'stopped'
  | 'unsupported';

export interface PresenceFeedback {
  kind: PresenceFeedbackKind;
  message: string;
  accuracy?: number;
}

export interface PresenceClientOptions {
  onSnapshot?: (snapshot: PresenceSnapshot) => void;
  onNoteRemoved?: () => void;
  onSessionExpired?: () => void;
  onStatusChange?: (status: PresenceConnectionStatus, detail?: string) => void;
  onFeedback?: (feedback: PresenceFeedback) => void;
  onSharingChange?: (sharing: boolean) => void;
}

function buildWsUrl(sessionExpiresAt: number): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws?session=${sessionExpiresAt}`;
}

export class PresenceClient {
  private readonly options: PresenceClientOptions;

  private ws: WebSocket | null = null;
  private status: PresenceConnectionStatus = 'disconnected';
  private isSharing = false;
  private showName = false;
  private note = '';
  private snapshot: PresenceSnapshot | null = null;
  private readonly reportedNoteIds = new Set<string>();
  private watchId: number | null = null;
  private resendTimer: number | null = null;
  private resend: (() => void) | null = null;
  private lastSentAt = 0;
  private shouldStayConnected = false;
  private reconnectAttempt = 0;
  private reconnectTimer: number | null = null;
  /** Identifies the session that the page shows. */
  private sessionExpiresAt = 0;
  private disposed = false;

  private readonly handleUnload = (): void => {
    this.sendStop();
    this.clearGeoWatch();
  };

  private readonly handleVisibilityChange = (): void => {
    if (!this.isSharing) return;

    if (document.visibilityState === 'hidden') {
      this.clearGeoWatch();
      this.sendStop();
      this.emitFeedback({
        kind: 'paused_background',
        message: 'Ubicación pausada mientras la pestaña está en segundo plano.',
      });
    } else if (document.visibilityState === 'visible') {
      this.lastSentAt = 0;
      this.sendNote();
      this.startGeoWatch();
    }
  };

  constructor(options: PresenceClientOptions = {}) {
    this.options = options;

    window.addEventListener('beforeunload', this.handleUnload);
    window.addEventListener('pagehide', this.handleUnload);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  getStatus(): PresenceConnectionStatus {
    return this.status;
  }

  /**
   * Requires a session, because its cookie identifies the person. The server
   * rejects the connection if the cookie belongs to another one.
   */
  connect(sessionExpiresAt: number): void {
    if (this.disposed) return;

    this.sessionExpiresAt = sessionExpiresAt;
    this.shouldStayConnected = true;
    this.clearReconnectTimer();

    if (this.ws) {
      if (
        this.ws.readyState === WebSocket.OPEN ||
        this.ws.readyState === WebSocket.CONNECTING
      ) {
        return;
      }
      this.ws = null;
    }

    this.setStatus('connecting');
    const ws = new WebSocket(buildWsUrl(sessionExpiresAt));
    this.ws = ws;

    ws.addEventListener('open', () => {
      if (this.ws !== ws) return;
      this.reconnectAttempt = 0;
      if (this.showName) this.sendMessage({ t: 'name', show: true });
      this.sendNote();
      this.setStatus('connected');
      this.resend?.();
    });

    ws.addEventListener('message', (event) => {
      if (this.ws !== ws || typeof event.data !== 'string') return;
      try {
        const msg = JSON.parse(event.data) as PresenceServerMessage;
        if (msg && msg.t === 'snap' && Array.isArray(msg.p)) {
          this.snapshot = msg;
          this.showSnapshot();
        } else if (msg && msg.t === 'note-removed') {
          this.note = '';
          this.options.onNoteRemoved?.();
        }
      } catch {
        // Ignore malformed server frames
      }
    });

    ws.addEventListener('close', (event) => {
      if (this.ws !== ws) return;
      this.ws = null;

      if (event.code === TOO_MANY_MESSAGES_CLOSE_CODE) {
        this.shouldStayConnected = false;
        this.stopSharing();
        this.setStatus(
          'disconnected',
          'Enviaste demasiados mensajes. Recarga la página en 5 minutos.'
        );
        return;
      }

      if (event.code === SESSION_EXPIRED_CLOSE_CODE) {
        this.disconnect();
        this.options.onSessionExpired?.();
        return;
      }

      // Stop immediately on auth rejection or session replacement.
      if (event.code === 4001 || event.code === 1008) {
        this.shouldStayConnected = false;
        this.stopSharing();
        this.setStatus(
          'disconnected',
          event.code === 4001
            ? 'Sesión reemplazada por otra pestaña.'
            : 'Sesión no autorizada.'
        );
        return;
      }

      if (this.shouldStayConnected && !this.disposed) {
        this.setStatus('error', 'Conexión perdida. Reintentando...');
        this.scheduleReconnect();
      } else {
        this.setStatus('disconnected');
      }
    });

    ws.addEventListener('error', () => {
      if (this.ws !== ws) return;
      this.setStatus('error', 'Error de conexión con el servidor.');
    });
  }

  setShowName(show: boolean): void {
    this.showName = show;
    this.sendMessage({ t: 'name', show });
  }

  setNote(text: string): void {
    this.note = text;
    this.sendMessage({ t: 'note', text });
  }

  reportNote(id: string): boolean {
    const sent = this.sendMessage({ t: 'report', id });
    if (sent) {
      this.reportedNoteIds.add(id);
      this.showSnapshot();
    }
    return sent;
  }

  /** The hub takes seconds to hide a reported note, so it is hidden here too. */
  private showSnapshot(): void {
    if (!this.snapshot) return;
    const notes = this.snapshot.notes?.map((note) =>
      note && this.reportedNoteIds.has(note.id) ? null : note
    );
    this.options.onSnapshot?.({ ...this.snapshot, ...(notes && { notes }) });
  }

  disconnect(): void {
    this.shouldStayConnected = false;
    this.showName = false;
    this.clearReconnectTimer();
    this.stopSharing();
    if (this.ws) {
      const socket = this.ws;
      this.ws = null;
      try {
        socket.close(1000, 'Client disconnected');
      } catch {
        // Ignore close errors
      }
    }
    this.setStatus('disconnected');
  }

  /**
   * Starts foreground-only geolocation tracking inside the UABC Sauzal geofence.
   * With the GPS already in use, it starts from the last known position, because
   * the browser gives a new reader nothing until the position changes.
   */
  startSharing(isGpsInUse = false): void {
    if (this.disposed) return;

    if (!('geolocation' in navigator)) {
      this.emitFeedback({
        kind: 'unsupported',
        message: 'Tu navegador no soporta la API de geolocalización.',
      });
      return;
    }

    if (this.isSharing) return;

    this.isSharing = true;
    this.lastSentAt = 0;
    this.options.onSharingChange?.(true);

    if (document.visibilityState === 'visible') {
      this.startGeoWatch(isGpsInUse ? Infinity : FRESH_POSITION_MS);
    }
  }

  /**
   * Immediately stops geolocation watch and notifies the hub to delete our position.
   */
  stopSharing(): void {
    const wasSharing = this.isSharing;
    this.isSharing = false;
    this.note = '';
    this.clearGeoWatch();
    this.sendStop();
    if (this.showName) this.setShowName(false);
    if (wasSharing) {
      this.options.onSharingChange?.(false);
      this.emitFeedback({
        kind: 'stopped',
        message: 'Dejaste de compartir tu ubicación.',
      });
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('beforeunload', this.handleUnload);
    window.removeEventListener('pagehide', this.handleUnload);
    document.removeEventListener(
      'visibilitychange',
      this.handleVisibilityChange
    );
    this.disconnect();
  }

  private startGeoWatch(maximumAge = FRESH_POSITION_MS): void {
    if (this.watchId !== null || !('geolocation' in navigator)) return;

    this.watchId = navigator.geolocation.watchPosition(
      (position) => this.handleGeoSuccess(position),
      (error) => this.handleGeoError(error),
      {
        enableHighAccuracy: true,
        maximumAge,
        timeout: 15000,
      }
    );
  }

  /** The browser reports nothing while the person stays still. */
  private scheduleResend(position: GeolocationPosition): void {
    const scheduledAt = Date.now();
    this.resend = () => {
      if (Date.now() - scheduledAt < ttlMs) {
        this.handleGeoSuccess(position);
        return;
      }
      // The device was asleep, so the person may be somewhere else
      this.clearGeoWatch();
      this.startGeoWatch();
    };
    this.resendTimer = window.setTimeout(this.resend, RESEND_MS);
  }

  private clearResendTimer(): void {
    if (this.resendTimer === null) return;
    window.clearTimeout(this.resendTimer);
    this.resendTimer = null;
    this.resend = null;
  }

  private clearGeoWatch(): void {
    this.clearResendTimer();
    if (this.watchId !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
  }

  private handleGeoSuccess(position: GeolocationPosition): void {
    this.clearResendTimer();
    if (!this.isSharing) return;

    const { latitude, longitude, accuracy } = position.coords;

    if (!Number.isFinite(accuracy) || accuracy > maxAccuracyMeters) {
      this.emitFeedback({
        kind: 'low_accuracy',
        accuracy: Math.round(accuracy),
        message: `La señal del GPS es débil (±${Math.round(accuracy)} m) y se necesitan ${maxAccuracyMeters} m o menos. Acércate a un lugar abierto para que aparezca tu figura.`,
      });
      return;
    }

    if (!isInsideCampus(latitude, longitude)) {
      this.emitFeedback({
        kind: 'outside_campus',
        accuracy: Math.round(accuracy),
        message: 'Entra al campus para que aparezca tu figura.',
      });
      return;
    }

    this.scheduleResend(position);

    if (this.ws?.readyState !== WebSocket.OPEN) {
      this.emitFeedback({
        kind: 'unavailable',
        message: 'Sin conexión con el servidor. Tu ubicación no se envía.',
      });
      return;
    }

    const acc = Math.round(accuracy);
    const now = Date.now();

    if (now - this.lastSentAt >= minIntervalMs) {
      if (now - this.lastSentAt >= ttlMs / 2) this.sendNote();
      const sent = this.sendMessage({
        t: 'pos',
        lat: roundCoord5(latitude),
        lng: roundCoord5(longitude),
        acc,
        ts: now,
      });
      if (sent) {
        this.lastSentAt = now;
      }
    }

    this.emitFeedback({
      kind: 'sharing_active',
      accuracy: acc,
      message: `Compartiendo ubicación ${
        this.showName ? 'con tu nombre' : 'sin nombre'
      } en el campus (±${acc} m).`,
    });
  }

  private handleGeoError(error: GeolocationPositionError): void {
    this.clearResendTimer();
    if (!this.isSharing) return;

    if (error.code === error.PERMISSION_DENIED) {
      this.stopSharing();
      this.emitFeedback({
        kind: 'permission_denied',
        message: 'Permiso de ubicación denegado o revocado.',
      });
      return;
    }

    if (error.code === error.TIMEOUT) {
      this.emitFeedback({
        kind: 'timeout',
        message: 'Tiempo de espera agotado al obtener ubicación GPS.',
      });
      return;
    }

    this.emitFeedback({
      kind: 'unavailable',
      message: 'Ubicación GPS no disponible temporalmente.',
    });
  }

  private sendNote(): void {
    if (this.note) this.sendMessage({ t: 'note', text: this.note });
  }

  private sendStop(): void {
    this.sendMessage({ t: 'stop' });
  }

  private sendMessage(message: PresenceClientMessage): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.ws.send(JSON.stringify(message));
    return true;
  }

  private scheduleReconnect(): void {
    this.clearReconnectTimer();
    const delayMs = Math.min(15_000, 2000 * Math.pow(2, this.reconnectAttempt));
    this.reconnectAttempt++;
    this.reconnectTimer = window.setTimeout(() => {
      if (this.shouldStayConnected && !this.disposed) {
        this.connect(this.sessionExpiresAt);
      }
    }, delayMs);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private setStatus(status: PresenceConnectionStatus, detail?: string): void {
    this.status = status;
    this.options.onStatusChange?.(status, detail);
  }

  private emitFeedback(feedback: PresenceFeedback): void {
    this.options.onFeedback?.(feedback);
  }
}

const STORAGE_KEY = 'reload-state';

export interface SharingState {
  /** Identifies the session, so that another account does not go on sharing. */
  sessionExpiresAt: number;
  showName: boolean;
  note: string;
}

/** What was on when the page closed. It never holds a location. */
export interface ReloadState {
  isLocating: boolean;
  /** Building of the navigation, or null without one. */
  destinationId: string | null;
  /** Null unless the person was sharing in Presence. */
  sharing: SharingState | null;
}

export function saveForReload(state: ReloadState): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // A browser that blocks the storage opens the map with everything off
  }
}

/**
 * Returns null unless the page was reloaded, so that a tab opened again later
 * turns nothing on by itself.
 */
export function takeAfterReload(): ReloadState | null {
  try {
    const saved = sessionStorage.getItem(STORAGE_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
    const [navigation] = performance.getEntriesByType(
      'navigation'
    ) as PerformanceNavigationTiming[];
    if (navigation?.type !== 'reload') return null;
    return saved ? (JSON.parse(saved) as ReloadState) : null;
  } catch {
    return null;
  }
}

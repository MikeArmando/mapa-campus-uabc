import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/figtree';
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import '@fontsource/nunito/500.css';
import '@fontsource/nunito/600.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import './index.css';
import './style.css';
import { CAMPUS_CENTER } from './geo/georef';
import { CampusScene } from './scene/CampusScene';
import {
  forgetSession,
  getSession,
  loadSession,
  onAuthChange,
} from './services/authClient';
import { INSTITUTIONAL_ACCOUNT_REQUIRED } from './services/institutionalAccount';
import { OwnLocation } from './services/ownLocation';
import { PresenceClient } from './services/presenceClient';
import { PRESENCE_ENABLED } from './services/presenceConfig';
import {
  saveForReload,
  takeAfterReload,
  type SharingState,
} from './services/reloadState';
import type {
  BuildingProperties,
  CampusGeoJSON,
  SceneSettings,
  SignInResult,
} from './types/campus';
import { BuildingCard } from './ui/BuildingCard';
import { createIcon, type IconName } from './ui/icon';
import { NavigationPanel } from './ui/NavigationPanel';
import { openNavigationNotice } from './ui/navigationNotice';
import { PersonCard } from './ui/PersonCard';
import { PresenceControls } from './ui/PresenceControls';
import { SearchPanel } from './ui/SearchPanel';
import { SettingsToolbar } from './ui/SettingsToolbar';

function requireElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Elemento DOM requerido no encontrado: #${id}`);
  }
  return el as T;
}

function updateBuildingUrlParam(buildingId: string | null): void {
  const url = new URL(window.location.href);
  if (buildingId) {
    url.searchParams.set('building', buildingId);
  } else {
    url.searchParams.delete('building');
  }
  window.history.replaceState(null, '', url.toString());
}

const SIGN_IN_ERRORS: Partial<Record<SignInResult, string>> = {
  account: INSTITUTIONAL_ACCOUNT_REQUIRED,
  failed: 'No se pudo iniciar sesión. Inténtalo de nuevo.',
};

/** Reads the result that the server left in the address, and removes it. */
function takeSignInResult(): SignInResult | null {
  const url = new URL(window.location.href);
  const result = url.searchParams.get('sign-in') as SignInResult | null;
  url.searchParams.delete('sign-in');
  if (result) window.history.replaceState(null, '', url.toString());
  return result;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}

interface GuidanceOptions {
  scene: CampusScene;
  showToast: (message: string) => void;
  isSharing: () => boolean;
  onLocatingChange: (active: boolean) => void;
  onNavigationStart: () => void;
}

function setupGuidance({
  scene,
  showToast,
  isSharing,
  onLocatingChange,
  onNavigationStart,
}: GuidanceOptions) {
  const modalRoot = requireElement<HTMLDivElement>('modal-root');
  const panel = new NavigationPanel(
    requireElement<HTMLDivElement>('navigation-root'),
    {
      onCenter: () => scene.focusOwnLocation(),
      onShowDestination: () => scene.focusDestination(),
      onStop: () => ownLocation.stop(),
    }
  );

  let destinationId: string | null = null;
  let needsView = false;

  const ownLocation = new OwnLocation({
    onActiveChange: (active) => {
      onLocatingChange(active);
      if (active) return;
      destinationId = null;
      scene.setDestination(null);
      panel.hide();
    },
    onLocation: (next) => {
      scene.setOwnLocation(next);
      if (next && needsView) {
        needsView = false;
        if (destinationId) {
          scene.focusDestination();
        } else {
          scene.focusOwnLocation();
          showToast(
            isSharing()
              ? 'Este eres tú. Cualquier persona con cuenta de la UABC puede verte en el mapa.'
              : 'Este eres tú. Solo tú lo ves.'
          );
        }
      }
    },
    onNotice: showToast,
  });

  const locate = (): void => {
    if (!ownLocation.isActive()) needsView = true;
    ownLocation.start(isSharing());
  };

  const showDestination = (building: BuildingProperties): void => {
    destinationId = building.id;
    panel.show(building);
    scene.setDestination(building.id);
  };

  return {
    isLocating: () => ownLocation.isActive(),
    getDestinationId: () => destinationId,
    toggleOwnLocation(): void {
      if (ownLocation.isActive()) {
        ownLocation.stop();
        return;
      }
      showToast('Buscando tu ubicación…');
      locate();
    },
    /**
     * Does not center the view, because the person did not ask for it.
     * The destination appears with `restoreDestination`.
     */
    resume(savedDestinationId: string | null): void {
      ownLocation.start();
      if (ownLocation.isActive()) destinationId = savedDestinationId;
    },
    /** Waits for the buildings, which load after the page opens. */
    restoreDestination(buildings: BuildingProperties[]): void {
      const building = buildings.find((b) => b.id === destinationId);
      if (building) showDestination(building);
    },
    navigateTo(building: BuildingProperties): void {
      openNavigationNotice(modalRoot, {
        isSharing: isSharing(),
        onAccept: () => {
          locate();
          if (!ownLocation.isActive()) return;
          onNavigationStart();
          showDestination(building);
          scene.focusDestination();
        },
      });
    },
    foldPanel: () => panel.fold(),
    dispose: () => ownLocation.dispose(),
  };
}

interface PresenceHandle {
  reportNote: (id: string) => void;
  /** Null unless the person is sharing, or is about to share again. */
  getSharing: () => SharingState | null;
  dispose: () => void;
}

function setupPresence(
  scene: CampusScene,
  personCard: PersonCard,
  showToast: (message: string) => void,
  isLocating: () => boolean,
  onSharingChange: (sharing: boolean) => void,
  savedSharing: SharingState | null,
  signInError?: string
): PresenceHandle {
  const presenceRoot = requireElement<HTMLDivElement>('presence-panel-root');
  const bannerRoot = requireElement<HTMLDivElement>('presence-banner-root');
  const modalRoot = requireElement<HTMLDivElement>('modal-root');
  const statPeople = requireElement<HTMLSpanElement>('stat-people');
  const statPeopleSlot = requireElement<HTMLSpanElement>('stat-people-slot');

  for (const el of document.querySelectorAll('[data-presence-ui]')) {
    el.classList.remove('hidden');
  }

  let presenceControls!: PresenceControls;
  /** Waits until the server says whose session it is. */
  let pendingSharing = savedSharing;

  /** Without a connection the count is unknown (`null`), so it is hidden. */
  const showPeopleCount = (count: number | null): void => {
    statPeopleSlot.classList.toggle('hidden', count === null);
    if (count === null) return;
    statPeople.textContent = `${count} ${
      count === 1 ? 'persona compartiendo' : 'personas compartiendo'
    }`;
  };

  const expireSession = (): void => {
    forgetSession();
    showToast('Tu sesión expiró. Inicia sesión de nuevo.');
  };

  /** A rejected connection looks like a lost one, so the server is asked. */
  const checkSession = async (): Promise<void> => {
    try {
      if (getSession()) await loadSession();
    } catch {
      return; // Without a network, the client keeps trying to connect
    }
    if (!getSession()) expireSession();
  };

  const presenceClient = new PresenceClient({
    onSnapshot: (snapshot) => {
      scene.updatePresenceSnapshot(snapshot);
      showPeopleCount(snapshot.n);
    },
    onStatusChange: (status, detail) => {
      presenceControls.setConnectionStatus(status, detail);
      const isConnected = status === 'connected';
      // Without a connection, nobody would remove the people who stop sharing
      if (!isConnected) scene.updatePresenceSnapshot({ p: [] });
      // The hub sends nothing on connecting while nobody shares
      showPeopleCount(isConnected ? 0 : null);
      if (status === 'error') void checkSession();
    },
    onSessionExpired: expireSession,
    onNoteRemoved: () => {
      presenceControls.clearNote();
      showToast('Tu nota se borró porque varias personas la reportaron.');
    },
    onSharingChange: (sharing) => {
      onSharingChange(sharing);
      presenceControls.setSharing(sharing);
    },
    onFeedback: (feedback) => {
      presenceControls.setFeedback(feedback);
      // The panel that explains it can be closed
      if (feedback.kind === 'permission_denied') showToast(feedback.message);
    },
  });

  presenceControls = new PresenceControls(presenceRoot, {
    modalRoot,
    bannerRoot,
    signInError,
    onStartSharing: () => {
      if (!getSession()) {
        expireSession();
        return;
      }
      if (presenceClient.getStatus() === 'disconnected') {
        presenceClient.connect();
      }
      presenceClient.startSharing(isLocating());
    },
    onStopSharing: () => {
      presenceClient.stopSharing();
    },
    onShowNameChange: (show) => {
      presenceClient.setShowName(show);
    },
    onNoteChange: (text) => {
      presenceClient.setNote(text);
    },
    onNotify: showToast,
  });

  onAuthChange((session) => {
    if (!session) {
      presenceClient.disconnect();
      return;
    }
    presenceClient.connect();
    const saved = pendingSharing;
    pendingSharing = null;
    if (saved?.sessionExpiresAt !== session.expiresAt) return;
    presenceControls.resumeSharing(saved);
  });

  loadSession().catch((err: unknown) => {
    console.error('Could not read the session:', err);
  });

  return {
    reportNote: (id) => {
      const sent = presenceClient.reportNote(id);
      if (sent) personCard.close();
      showToast(
        sent
          ? 'Nota reportada. Ya no la verás.'
          : 'Sin conexión: no se pudo reportar la nota.'
      );
    },
    getSharing: () => pendingSharing ?? presenceControls.getSharing(),
    dispose: () => {
      presenceClient.dispose();
      presenceControls.dispose();
    },
  };
}

function fillPageIcons(): void {
  for (const slot of document.querySelectorAll<HTMLElement>('[data-icon]')) {
    slot.replaceWith(createIcon(slot.dataset.icon as IconName));
  }
}

async function bootstrap(): Promise<void> {
  fillPageIcons();
  const canvasContainer = requireElement<HTMLDivElement>('canvas-container');
  const labelsContainer = requireElement<HTMLDivElement>('labels-container');
  const buildingPeopleRoot = requireElement<HTMLDivElement>(
    'building-people-root'
  );
  const searchRoot = requireElement<HTMLDivElement>('search-panel-root');
  const buildingCardRoot = requireElement<HTMLDivElement>('building-card-root');
  const settingsRoot = requireElement<HTMLDivElement>('settings-toolbar-root');
  const toastBox = requireElement<HTMLDivElement>('toast-box');

  const statBuildings = requireElement<HTMLSpanElement>('stat-buildings');
  const coordsBadge = requireElement<HTMLDivElement>('coords-badge');

  const DEFAULT_COORDS_TEXT = `${CAMPUS_CENTER.lat.toFixed(4)}° N, ${Math.abs(CAMPUS_CENTER.lon).toFixed(4)}° O · Haz clic en un edificio para ver detalles`;
  coordsBadge.textContent = DEFAULT_COORDS_TEXT;

  const btnToggleDrawer =
    requireElement<HTMLButtonElement>('btn-toggle-drawer');
  const controlDrawer = requireElement<HTMLDivElement>('control-drawer');
  const mapHeader = requireElement<HTMLElement>('map-header');
  const cardSlot = requireElement<HTMLDivElement>('building-card-slot');
  const tabExplore = requireElement<HTMLButtonElement>('tab-explore');
  const tabPresence = requireElement<HTMLButtonElement>('tab-presence');
  const panelExploreView = requireElement<HTMLDivElement>('panel-explore-view');
  const panelPresenceView = requireElement<HTMLDivElement>(
    'panel-presence-view'
  );

  let toastTimer: number | null = null;
  const showToast = (message: string): void => {
    toastBox.textContent = message;
    toastBox.classList.remove('hidden');
    if (toastTimer !== null) {
      window.clearTimeout(toastTimer);
    }
    toastTimer = window.setTimeout(() => {
      toastBox.classList.add('hidden');
      toastTimer = null;
    }, 3200);
  };

  // Colapsar / expandir panel lateral
  let drawerOpen = true;
  const setDrawerOpen = (open: boolean): void => {
    drawerOpen = open;
    controlDrawer.classList.toggle('hidden', !drawerOpen);
    btnToggleDrawer.classList.toggle('is-collapsed', !drawerOpen);
    btnToggleDrawer.setAttribute('aria-expanded', String(drawerOpen));
  };
  btnToggleDrawer.addEventListener('click', () => setDrawerOpen(!drawerOpen));

  // Tab switching (Explorar and Personas)
  const setActiveTab = (tab: 'explore' | 'presence'): void => {
    const isExplore = tab === 'explore';
    tabExplore.classList.toggle('active', isExplore);
    tabPresence.classList.toggle('active', !isExplore);
    tabExplore.setAttribute('aria-selected', String(isExplore));
    tabPresence.setAttribute('aria-selected', String(!isExplore));
    panelExploreView.classList.toggle('hidden', !isExplore);
    panelPresenceView.classList.toggle('hidden', isExplore);
  };

  tabExplore.addEventListener('click', () => setActiveTab('explore'));
  tabPresence.addEventListener('click', () => setActiveTab('presence'));

  const initialSettings: SceneSettings = {
    lowPower: false,
    showLabels: true,
  };

  let searchPanel!: SearchPanel;
  let buildingCard!: BuildingCard;
  let settingsToolbar!: SettingsToolbar;
  let isSharing = false;

  const isPhone = (): boolean =>
    window.matchMedia('(max-width: 768px)').matches;

  const closeDrawerOnPhone = (): void => {
    if (isPhone()) setDrawerOpen(false);
  };

  /** On a phone the card spans the screen, so the building goes above it. */
  const focusBuilding = (id: string): void => {
    const top = mapHeader.getBoundingClientRect().bottom;
    const bottom = cardSlot.getBoundingClientRect().top;
    scene.focusBuilding(id, isPhone() ? (top + bottom) / 2 : undefined);
  };

  let presence: PresenceHandle | null = null;
  const personCard = new PersonCard(
    requireElement<HTMLDivElement>('person-card-root'),
    {
      getPerson: (look) => scene.getPerson(look),
      portraitOf: (person) => scene.portraitOf(person),
      onReport: (id) => presence?.reportNote(id),
    }
  );

  const handleBuildingSelected = (
    building: BuildingProperties | null
  ): void => {
    personCard.close();
    buildingCard.show(building);
    searchPanel.setSelectedId(building ? building.id : null);
    updateBuildingUrlParam(building ? building.id : null);
    coordsBadge.textContent = building
      ? `Seleccionado: ${building.shortName ?? building.name}`
      : DEFAULT_COORDS_TEXT;
  };

  const scene = new CampusScene(
    canvasContainer,
    labelsContainer,
    buildingPeopleRoot,
    {
      initialSettings,
      onSelectBuilding: (building) => {
        guidance.foldPanel();
        handleBuildingSelected(building);
      },
      onSelectPerson: (look) => personCard.open(look),
      onPeopleChange: () => personCard.refresh(),
    }
  );

  const guidance = setupGuidance({
    scene,
    showToast,
    isSharing: () => isSharing,
    onLocatingChange: (active) => {
      settingsToolbar.setLocating(active);
      if (active) closeDrawerOnPhone();
    },
    onNavigationStart: () => {
      closeDrawerOnPhone();
      scene.selectBuilding(null);
    },
  });

  searchPanel = new SearchPanel(searchRoot, {
    onSelectBuilding: (building) => {
      guidance.foldPanel();
      handleBuildingSelected(building);
      closeDrawerOnPhone();
      focusBuilding(building.id);
    },
    onFilterChange: (matchingIds) => {
      scene.setSearchHighlight(matchingIds);
    },
  });

  buildingCard = new BuildingCard(buildingCardRoot, {
    onClose: () => {
      scene.selectBuilding(null, false);
      handleBuildingSelected(null);
    },
    onFocusBuilding: focusBuilding,
    onNavigate: guidance.navigateTo,
    onCopyLink: (url) => {
      void copyTextToClipboard(url).then((copied) => {
        showToast(
          copied
            ? 'Enlace directo del edificio copiado al portapapeles.'
            : 'No se pudo copiar automáticamente; copia la URL del navegador.'
        );
      });
    },
  });

  settingsToolbar = new SettingsToolbar(settingsRoot, {
    initialSettings,
    onChange: (nextSettings) => {
      scene.applySettings(nextSettings);
    },
    onResetCamera: () => {
      scene.resetCamera();
    },
    onToggleOwnLocation: guidance.toggleOwnLocation,
  });

  const beforeReload = takeAfterReload();
  if (beforeReload?.isLocating) guidance.resume(beforeReload.destinationId);

  const signInResult = takeSignInResult();
  if (PRESENCE_ENABLED) {
    presence = setupPresence(
      scene,
      personCard,
      showToast,
      guidance.isLocating,
      (sharing) => {
        isSharing = sharing;
      },
      beforeReload?.sharing ?? null,
      signInResult ? SIGN_IN_ERRORS[signInResult] : undefined
    );
    if (signInResult) setActiveTab('presence');
  }

  // A persisted page comes back with the Back button, so it stays intact
  window.addEventListener('pagehide', (event) => {
    if (event.persisted) return;
    saveForReload({
      isLocating: guidance.isLocating(),
      destinationId: guidance.getDestinationId(),
      sharing: presence?.getSharing() ?? null,
    });
    presence?.dispose();
    guidance.dispose();
    scene.dispose();
  });

  // Cargar los datos del mapa
  try {
    const response = await fetch('/data/campus.geojson');
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const geojson = (await response.json()) as CampusGeoJSON;
    const buildings = scene.loadCampus(geojson);
    searchPanel.setBuildings(buildings);
    guidance.restoreDestination(buildings);
    statBuildings.textContent = `${buildings.length} edificios`;

    // Enlace profundo ?building=<id>
    const initialBuildingId = new URLSearchParams(window.location.search).get(
      'building'
    );
    if (initialBuildingId) {
      const target = buildings.find((b) => b.id === initialBuildingId);
      if (target) {
        guidance.foldPanel();
        handleBuildingSelected(target);
        closeDrawerOnPhone();
        focusBuilding(target.id);
      } else {
        showToast(`Edificio "${initialBuildingId}" no encontrado en el mapa.`);
      }
    }
  } catch (err) {
    console.error('Error al cargar campus.geojson:', err);
    showToast('No se pudieron cargar los datos de /data/campus.geojson.');
  }
}

void bootstrap();

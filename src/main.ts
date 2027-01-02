import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/figtree';
import './index.css';
import { CampusScene, type CoveredEdges } from './scene/CampusScene';
import {
  fetchSession,
  forgetOtherSession,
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
  AuthSession,
  BuildingProperties,
  CampusGeoJSON,
  SceneSettings,
  SignInResult,
} from './types/campus';
import { BuildingCard } from './ui/BuildingCard';
import { ConsentStep } from './ui/ConsentStep';
import { createIcon, type IconName } from './ui/icon';
import { NavigationNotice } from './ui/NavigationNotice';
import { NavigationPanel } from './ui/NavigationPanel';
import { PersonCard } from './ui/PersonCard';
import { PresenceControls } from './ui/PresenceControls';
import { renderPrivacyNotice } from './ui/privacyNotice';
import { SearchPanel } from './ui/SearchPanel';
import { SettingsToolbar } from './ui/SettingsToolbar';
import { StepPanel, type ShowStepOptions, type Step } from './ui/StepPanel';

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

function isTextField(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    target.matches('textarea, input:not([type="checkbox"])')
  );
}

/** The last ones go back to the first one. */
const PEOPLE_STEPS: Step[] = ['people', 'consent', 'privacy'];

const SIGN_IN_ERRORS: Partial<Record<SignInResult, string>> = {
  account: INSTITUTIONAL_ACCOUNT_REQUIRED,
  failed: 'Inténtalo de nuevo.',
};

const LOADING_ERROR = 'No se pudieron cargar los edificios. Recarga la página.';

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
  onNavigationEnd: (destinationId: string) => void;
  onSearch: () => void;
}

function setupGuidance({
  scene,
  showToast,
  isSharing,
  onLocatingChange,
  onNavigationStart,
  onNavigationEnd,
  onSearch,
}: GuidanceOptions) {
  const panel = new NavigationPanel(
    requireElement<HTMLDivElement>('navigation-root'),
    {
      onShowDestination: () => {
        if (!isPlaced) pendingView = 'destination';
        scene.focusDestination();
      },
      onSearch,
      onStop: () => {
        ownLocation.stop();
        showToast('Navegación terminada.');
      },
    }
  );

  let destinationId: string | null = null;
  /** Null until the buildings load. */
  let destination: BuildingProperties | null = null;
  let isPlaced = false;
  /** A reload has a destination to show when the buildings load. */
  let isRestoring = false;
  /** What the view centers on once the map can place the person. */
  let pendingView: 'person' | 'destination' | null = null;

  const ownLocation = new OwnLocation({
    onActiveChange: (active) => {
      onLocatingChange(active);
      if (active) return;
      pendingView = null;
      const endedId = destinationId;
      destinationId = null;
      destination = null;
      isRestoring = false;
      scene.setDestination(null);
      if (endedId) onNavigationEnd(endedId);
    },
    onLocation: (next) => {
      scene.setOwnLocation(next);
      isPlaced = next !== null;
      if (!isPlaced || !pendingView) return;
      if (pendingView === 'destination') {
        scene.focusDestination();
      } else {
        scene.focusOwnLocation();
        showToast(
          isSharing()
            ? 'Este eres tú. Cualquier persona con cuenta de la UABC puede verte en el mapa.'
            : 'Este eres tú. Solo tú lo ves.'
        );
      }
      pendingView = null;
    },
    onNotice: showToast,
  });

  const locate = (view: 'person' | 'destination'): void => {
    pendingView = isPlaced ? null : view;
    ownLocation.start(isSharing());
  };

  const showDestination = (building: BuildingProperties): void => {
    destinationId = building.id;
    destination = building;
    panel.show(building);
    scene.setDestination(building.id);
  };

  return {
    isLocating: () => ownLocation.isActive(),
    getDestinationId: () => destinationId,
    getDestination: () => destination,
    /** During the navigation it only centers the view on the person. */
    toggleOwnLocation(): void {
      if (ownLocation.isActive() && !destination && !isRestoring) {
        ownLocation.stop();
        return;
      }
      if (isPlaced) {
        scene.focusOwnLocation();
        return;
      }
      showToast('Buscando tu ubicación…');
      locate('person');
    },
    /**
     * Does not center the view, because the person did not ask for it.
     * The destination appears with `restoreDestination`.
     */
    resume(savedDestinationId: string | null): void {
      ownLocation.start();
      if (!ownLocation.isActive()) return;
      destinationId = savedDestinationId;
      isRestoring = savedDestinationId !== null;
    },
    /**
     * Waits for the buildings, which load after the page opens. If they could
     * not load (`null`), it keeps the destination for the next reload.
     */
    restoreDestination(buildings: BuildingProperties[] | null): void {
      isRestoring = false;
      if (!buildings) return;
      const building = buildings.find((b) => b.id === destinationId);
      if (building) showDestination(building);
      else destinationId = null;
    },
    /** Uses the location, so the person accepts the notice before. */
    navigateTo(building: BuildingProperties): void {
      locate('destination');
      if (!ownLocation.isActive()) return;
      showDestination(building);
      onNavigationStart();
      scene.focusDestination();
    },
    /** The person chose to see something else, so finding them moves nothing. */
    cancelPendingView(): void {
      pendingView = null;
    },
    foldPanel: () => panel.fold(),
    unfoldPanel: () => panel.unfold(),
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
  goToStart: () => void,
  showStep: (step: Step) => void,
  showToast: (message: string) => void,
  isLocating: () => boolean,
  onSharingChange: (sharing: boolean) => void,
  savedSharing: SharingState | null,
  signInError?: string
): PresenceHandle {
  const presenceRoot = requireElement<HTMLElement>('presence-panel-root');
  const bannerRoot = requireElement<HTMLDivElement>('presence-banner-root');
  const peopleText = requireElement<HTMLSpanElement>('btn-people-text');

  for (const el of document.querySelectorAll('[data-presence-ui]')) {
    el.classList.remove('hidden');
  }

  let presenceControls!: PresenceControls;
  /** Waits until the server says whose session it is. */
  let pendingSharing = savedSharing;

  /** Without a connection the count is unknown (`null`), so it is hidden. */
  const showPeopleCount = (count: number | null): void => {
    peopleText.textContent =
      count === null ? 'Personas' : `Personas · ${count}`;
    presenceControls.setPeopleCount(count);
  };

  const expireSession = (): void => {
    forgetSession();
    showToast('Tu sesión expiró. Inicia sesión de nuevo.');
  };

  /** A rejected connection looks like a lost one, so the server is asked. */
  const checkSession = async (): Promise<void> => {
    const shown = getSession();
    let stored: AuthSession | null = null;
    try {
      if (shown) stored = await fetchSession();
    } catch {
      return; // Without a network, the client keeps trying to connect
    }
    if (!shown || !stored) expireSession();
    else forgetOtherSession(stored);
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

  const showPeople = (): void => showStep('people');
  const consent = new ConsentStep(
    requireElement<HTMLDivElement>('consent-root'),
    {
      onBack: showPeople,
      onAccept: (showName) => {
        presenceControls.acceptConsent(showName);
        showPeople();
      },
    }
  );
  renderPrivacyNotice(
    requireElement<HTMLDivElement>('privacy-notice-root'),
    showPeople
  );

  presenceControls = new PresenceControls(presenceRoot, {
    bannerRoot,
    signInError,
    onClose: goToStart,
    onAskConsent: (hasName) => {
      consent.show(hasName);
      showStep('consent');
    },
    onShowPrivacyNotice: () => showStep('privacy'),
    onStartSharing: () => {
      const session = getSession();
      if (!session) {
        expireSession();
        return;
      }
      if (presenceClient.getStatus() === 'disconnected') {
        presenceClient.connect(session.expiresAt);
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
    presenceClient.connect(session.expiresAt);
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
      if (sent) goToStart();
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
  const settingsRoot = requireElement<HTMLDivElement>('settings-toolbar-root');
  const topStack = requireElement<HTMLDivElement>('top-stack');
  const toastBox = requireElement<HTMLDivElement>('toast-box');

  const panelRoot = requireElement<HTMLElement>('panel');
  const strip = requireElement<HTMLButtonElement>('navigation-strip');
  const stripText = requireElement<HTMLSpanElement>('navigation-strip-text');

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

  const initialSettings: SceneSettings = {
    lowPower: false,
    showLabels: true,
  };

  const panel = new StepPanel(panelRoot);
  let searchPanel!: SearchPanel;
  let buildingCard!: BuildingCard;
  let settingsToolbar!: SettingsToolbar;
  let isSharing = false;
  let selected: BuildingProperties | null = null;
  let cameFromResults = false;

  /** The same limits that `index.css` uses to put the panel at the bottom. */
  const phoneLayout = window.matchMedia(
    '(max-width: 568px), (max-width: 768px) and (min-height: 501px)'
  );

  let messagesBottom = 0;
  const keepSearchBelowMessages = (): void => {
    const isSearching = panelRoot.classList.contains('is-searching');
    const { height, bottom } = topStack.getBoundingClientRect();
    if (!isSearching) messagesBottom = 0;
    else if (height) messagesBottom = Math.max(messagesBottom, bottom);
    panelRoot.style.setProperty('--messages-bottom', `${messagesBottom}px`);
  };
  new ResizeObserver(keepSearchBelowMessages).observe(topStack);

  const updateSearching = (): void => {
    panelRoot.classList.toggle(
      'is-searching',
      panel.current === 'search' && searchPanel.isListOpen
    );
    keepSearchBelowMessages();
  };

  const getCoveredEdges = (): CoveredEdges => {
    const { right, height } = panelRoot.getBoundingClientRect();
    if (!phoneLayout.matches) return { left: right, bottom: 0 };
    const isSearching = panelRoot.classList.contains('is-searching');
    return { left: 0, bottom: isSearching ? 0 : height };
  };

  const setSelected = (building: BuildingProperties | null): void => {
    selected = building;
    updateBuildingUrlParam(building ? building.id : null);
  };

  const updateStrip = (): void => {
    const destination = guidance.getDestination();
    const isAway =
      panel.current === 'building' && selected?.id !== destination?.id;
    strip.classList.toggle('hidden', !destination || !isAway);
    if (destination) {
      stripText.textContent = `Navegando a ${destination.name}`;
    }
  };

  const showStep = (step: Step, options?: ShowStepOptions): void => {
    if (step !== 'building' && step !== 'notice' && selected) {
      scene.selectBuilding(null, false);
      setSelected(null);
    }
    if (step !== 'person') personCard.close();
    if (step === 'navigation') guidance.unfoldPanel();
    panel.show(step, options);
    updateSearching();
    updateStrip();
  };

  /** The start is the navigation while there is one. */
  const goToStart = (options?: ShowStepOptions): void => {
    showStep(guidance.getDestination() ? 'navigation' : 'search', options);
    searchPanel.reset();
  };

  /** The list keeps the query and the filter. */
  const showResults = (): void => showStep('search');

  const showBuilding = (
    building: BuildingProperties,
    fromResults = false,
    options?: ShowStepOptions
  ): void => {
    cameFromResults = fromResults;
    setSelected(building);
    buildingCard.show(building, {
      hasBackButton: fromResults,
      isDestination: building.id === guidance.getDestination()?.id,
    });
    showStep('building', options);
  };

  const returnToCard = (options?: ShowStepOptions): void => {
    if (selected) showBuilding(selected, cameFromResults, options);
  };

  const askForDirections = (building: BuildingProperties): void => {
    if (guidance.getDestination()) {
      guidance.navigateTo(building);
      return;
    }
    notice.show(building);
    showStep('notice');
  };

  const isInPeople = (): boolean => PEOPLE_STEPS.includes(panel.current);

  const goBack = (): void => {
    const step = panel.current;
    if (step === 'navigation') return;
    if (step === 'search' && !searchPanel.isListOpen) return;
    if (step === 'notice') returnToCard();
    else if (step !== 'people' && isInPeople()) showStep('people');
    else if (step === 'building' && cameFromResults) showResults();
    else goToStart();
  };

  let presence: PresenceHandle | null = null;
  const personCard = new PersonCard(
    requireElement<HTMLDivElement>('person-card-root'),
    {
      getPerson: (look) => scene.getPerson(look),
      portraitOf: (person) => scene.portraitOf(person),
      onReport: (id) => presence?.reportNote(id),
      onClose: goToStart,
      onLeave: () => goToStart({ keepFocusOutside: true }),
    }
  );

  const scene = new CampusScene(
    canvasContainer,
    labelsContainer,
    buildingPeopleRoot,
    {
      initialSettings,
      getCoveredEdges,
      onSelectBuilding: (building) => {
        if (building) showBuilding(building);
        else if (panel.current === 'navigation') guidance.foldPanel();
        else if (panel.current !== 'search' && !isInPeople()) {
          goToStart();
        }
      },
      onSelectPerson: (look) => {
        personCard.open(look);
        showStep('person');
      },
      onPeopleChange: () => personCard.refresh(),
    }
  );

  // A touch sends it after the step changes, and it would take the focus away
  canvasContainer.addEventListener('mousedown', (event) => {
    if (panel.hasTitleFocus()) event.preventDefault();
  });

  const guidance = setupGuidance({
    scene,
    showToast,
    isSharing: () => isSharing,
    onLocatingChange: (active) => {
      settingsToolbar.setLocating(active);
      // Uncovers the map, where the person will appear
      if (active && phoneLayout.matches && isInPeople()) {
        goToStart({ keepFocusOutside: true });
      }
    },
    onNavigationStart: goToStart,
    onNavigationEnd: (destinationId) => {
      const options = { keepFocusOutside: true };
      if (panel.current === 'navigation') goToStart(options);
      // The card of the destination offers the navigation again
      else if (selected?.id === destinationId) returnToCard(options);
      else updateStrip();
    },
    onSearch: () => {
      showResults();
      searchPanel.openList();
    },
  });

  const focusBuilding = (id: string): void => {
    guidance.cancelPendingView();
    scene.focusBuilding(id);
  };

  const notice = new NavigationNotice(
    requireElement<HTMLDivElement>('navigation-notice-root'),
    {
      onBack: returnToCard,
      onAccept: () => {
        if (selected) guidance.navigateTo(selected);
      },
    }
  );

  searchPanel = new SearchPanel(searchRoot, {
    onSelectBuilding: (building) => {
      showBuilding(building, searchPanel.isListOpen);
      focusBuilding(building.id);
    },
    onFilterChange: (matchingIds) => {
      scene.setSearchHighlight(matchingIds);
    },
    onListToggle: updateSearching,
    onBack: goToStart,
  });

  buildingCard = new BuildingCard(requireElement('building-card-root'), {
    onBack: showResults,
    onClose: goToStart,
    onFocusBuilding: focusBuilding,
    onNavigate: askForDirections,
    onCopyLink: (url) => {
      void copyTextToClipboard(url).then((copied) => {
        showToast(
          copied
            ? 'Enlace copiado.'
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
      guidance.cancelPendingView();
      scene.resetCamera();
    },
    onToggleOwnLocation: guidance.toggleOwnLocation,
  });

  strip.addEventListener('click', () => goToStart());
  requireElement('btn-people').addEventListener('click', () =>
    showStep('people')
  );
  // After the toolbar, whose menu closes first
  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented) return;
    if (event.key === 'Escape') goBack();
    const hasModifier = event.ctrlKey || event.altKey || event.metaKey;
    if (event.key === '/' && !hasModifier && !isTextField(event.target)) {
      event.preventDefault();
      showStep('search');
      searchPanel.focusField();
    }
  });

  const beforeReload = takeAfterReload();
  if (beforeReload?.isLocating) guidance.resume(beforeReload.destinationId);

  const signInResult = takeSignInResult();
  if (PRESENCE_ENABLED) {
    presence = setupPresence(
      scene,
      goToStart,
      showStep,
      showToast,
      guidance.isLocating,
      (sharing) => {
        isSharing = sharing;
        notice.setSharing(sharing);
      },
      beforeReload?.sharing ?? null,
      signInResult ? SIGN_IN_ERRORS[signInResult] : undefined
    );
    if (signInResult) showStep('people');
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
  const loadingText = requireElement('map-loading');
  try {
    const response = await fetch('/data/campus.geojson');
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const geojson = (await response.json()) as CampusGeoJSON;
    const buildings = scene.loadCampus(geojson);
    searchPanel.setBuildings(buildings);
    guidance.restoreDestination(buildings);
    if (guidance.getDestination() && panel.current === 'search') {
      goToStart({ keepFocusOutside: true });
    }

    // Enlace profundo ?building=<id>
    const initialBuildingId = new URLSearchParams(window.location.search).get(
      'building'
    );
    if (initialBuildingId) {
      const target = buildings.find((b) => b.id === initialBuildingId);
      if (target) {
        showBuilding(target);
        scene.focusBuilding(target.id);
      } else {
        showToast(`Edificio "${initialBuildingId}" no encontrado en el mapa.`);
      }
    }
    loadingText.remove();
  } catch (err) {
    console.error('Error al cargar campus.geojson:', err);
    guidance.restoreDestination(null);
    loadingText.textContent = LOADING_ERROR;
    const isTextCovered =
      phoneLayout.matches && panelRoot.classList.contains('is-searching');
    if (isTextCovered) showToast(LOADING_ERROR);
  }
}

bootstrap().catch((err: unknown) => {
  console.error(err);
  requireElement('map-loading').textContent = 'No se pudo mostrar el mapa.';
});

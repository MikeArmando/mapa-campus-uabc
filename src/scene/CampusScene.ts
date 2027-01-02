import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { nightFactor } from '../geo/daylight';
import { latLonToLocal, localToLatLon } from '../geo/georef';
import { buildingAt } from '../geo/rooftops';
import type { DeviceLocation } from '../services/ownLocation';
import type {
  BuildingProperties,
  CampusGeoJSON,
  SceneSettings,
} from '../types/campus';
import { prefersReducedMotion } from '../ui/dom';
import { BuildingPeople } from './buildingPeople';
import { ROOF_CORNICE_METERS, type BuildingMeshEntry } from './buildings';
import { FigurePortraits } from './figurePortraits';
import { buildCampusDiorama, type CampusBuildResult } from './campusBuilder';
import { CampusLabelManager } from './labels';
import { createSceneMaterials, type SceneMaterials } from './materials';
import { withOwnLocation, type PeopleView } from './peopleView';
import type { Person } from './person';
import { PresenceLabels } from './presenceLabels';
import { PresenceRenderer } from './presenceRenderer';
import { VehicleRenderer } from './vehicles';

const DAYLIGHT_REFRESH_MS = 60_000;
const OWN_LOCATION_VIEW_METERS = 90;
const OVERVIEW_DIRECTION = new THREE.Vector3(0, 0.8, 0.6);
/** Almost from above, so nearby buildings do not hide the person. */
const OWN_LOCATION_DIRECTION = new THREE.Vector3(0, 0.95, 0.31);
const FIGURE_DEPTH_MARGIN = 12;

export interface CampusSceneOptions {
  onSelectBuilding: (building: BuildingProperties | null) => void;
  onSelectPerson: (look: number) => void;
  onPeopleChange: () => void;
  /** Read before each frame, so it can change at any time. */
  getCoveredEdges: () => CoveredEdges;
  initialSettings: SceneSettings;
}

/** Pixels of the map that the panel covers. The view is centered in the rest. */
export interface CoveredEdges {
  left: number;
  bottom: number;
}

interface CameraGoal {
  pos: THREE.Vector3;
  target: THREE.Vector3;
}

interface CloudEntry {
  group: THREE.Group;
  speed: number;
  baseY: number;
  phase: number;
}

const DEFAULT_CAMERA_POS = new THREE.Vector3(340, 580, 740);
/** From the south, because the campus is long from north to south. */
const NARROW_CAMERA_POS = new THREE.Vector3(110, 1180, 830);
/** Width over height below which the map is narrow. */
const NARROW_ASPECT = 0.9;
const DEFAULT_CAMERA_TARGET = new THREE.Vector3(0, 6, 0);
/** Southwest, so the default view sees one lit and one shaded side. */
const SUN_POSITION = new THREE.Vector3(-260, 430, 300);

const DAY_SKY = new THREE.Color('#c9ecff');
const NIGHT_SKY = new THREE.Color('#2b3270');
const DAY_SKY_TOP = new THREE.Color('#6fc0f5');
const NIGHT_SKY_TOP = new THREE.Color('#12143a');
const DAY_CLOUD = new THREE.Color('#fffdf7');
const NIGHT_CLOUD = new THREE.Color('#495185');
const DAY_SUN = new THREE.Color('#fff0d2');
const NIGHT_SUN = new THREE.Color('#a4b0ff');
const DAY_HEMI_SKY = new THREE.Color('#dcecff');
const NIGHT_HEMI_SKY = new THREE.Color('#5566bd');
const NIGHT_GROUND_TINT = new THREE.Color('#a3b4ea');
const DAY_HEMI_GROUND = new THREE.Color('#c9a98a');
const NIGHT_HEMI_GROUND = new THREE.Color('#241f3d');

/**
 * Modular Three.js diorama scene engine for UABC Campus Sauzal.
 */
export class CampusScene {
  private container: HTMLElement;
  private onSelectBuilding: (building: BuildingProperties | null) => void;
  private onSelectPerson: (look: number) => void;
  private onPeopleChange: () => void;
  private getCoveredEdges: () => CoveredEdges;

  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private ambientLight: THREE.AmbientLight;

  private materials: SceneMaterials;
  private labelManager: CampusLabelManager;
  private presenceRenderer: PresenceRenderer;
  private presenceLabels: PresenceLabels;
  private portraits: FigurePortraits;
  private buildingPeople: BuildingPeople;
  private presenceView: PeopleView = { p: [] };
  private ownLocation: DeviceLocation | null = null;
  /** The view follows the person until they or a button move it. */
  private isFollowing = false;

  /** Two pixels, bottom and top, stretched into a vertical gradient. */
  private skyTexture = new THREE.DataTexture(new Uint8Array(8), 1, 2);
  private campusRootGroup = new THREE.Group();
  private cloudGroup = new THREE.Group();
  private clouds: CloudEntry[] = [];
  private cloudGeo = new THREE.SphereGeometry(1, 10, 8);

  private buildResult: CampusBuildResult | null = null;
  private vehicles: VehicleRenderer | null = null;
  private buildingMap = new Map<string, BuildingMeshEntry>();
  private hoverTargets: THREE.Object3D[] = [];

  private settings: SceneSettings;
  private nightMix = 0;
  private nightTarget = 0;
  private daylightTimer = 0;

  private selectedId: string | null = null;
  private destinationId: string | null = null;
  private highlightedIds: Set<string> | null = null;
  private cameraGoal: CameraGoal | null = null;
  /** Pixels from the center of the screen to the center of the view. */
  private viewOffset = new THREE.Vector2();
  /** The view takes its place at once until the campus appears. */
  private isViewPlaced = false;

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private pointerDownInfo: { x: number; y: number; time: number } | null = null;
  private hoverRafPending = false;

  private rafId = 0;
  private disposed = false;
  private prevTime = performance.now();
  private simTime = 0;
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    container: HTMLElement,
    labelContainer: HTMLElement,
    peopleContainer: HTMLElement,
    options: CampusSceneOptions
  ) {
    this.container = container;
    this.onSelectBuilding = options.onSelectBuilding;
    this.onSelectPerson = options.onSelectPerson;
    this.onPeopleChange = options.onPeopleChange;
    this.getCoveredEdges = options.getCoveredEdges;
    this.settings = { ...options.initialSettings };
    this.syncDaylight();
    this.nightMix = this.nightTarget;
    this.daylightTimer = window.setInterval(
      this.syncDaylight,
      DAYLIGHT_REFRESH_MS
    );

    const { width, height } = this.getMapSize();

    this.scene = new THREE.Scene();
    this.skyTexture.colorSpace = THREE.SRGBColorSpace;
    this.skyTexture.magFilter = THREE.LinearFilter;
    this.scene.background = this.skyTexture;
    this.scene.fog = new THREE.FogExp2(DAY_SKY.getHex(), 0.00022);

    this.camera = new THREE.PerspectiveCamera(40, width / height, 2, 3500);
    this.camera.position.copy(this.getOverviewPosition());

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.settings.lowPower,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Linear keeps the flat cartoon colors as saturated as the palette
    this.renderer.toneMapping = THREE.LinearToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.minDistance = 28;
    this.controls.maxDistance = 1500;
    this.controls.target.copy(DEFAULT_CAMERA_TARGET);
    this.controls.addEventListener('start', () => {
      this.cameraGoal = null;
      this.isFollowing = false;
    });

    // Soft, warm Baja coastal daylight rig
    this.hemiLight = new THREE.HemisphereLight('#d6ecff', '#9c8570', 0.62);
    this.scene.add(this.hemiLight);

    this.ambientLight = new THREE.AmbientLight('#ede7f3', 0.15);
    this.scene.add(this.ambientLight);

    this.sunLight = new THREE.DirectionalLight('#ffe9cf', 0.95);
    this.sunLight.position.copy(SUN_POSITION);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.camera.near = 60;
    this.sunLight.shadow.camera.far = 1500;
    // Align the shadow map with the long side of the campus slab
    this.sunLight.shadow.camera.up.set(0, 0, -1);
    this.sunLight.shadow.camera.left = -290;
    this.sunLight.shadow.camera.right = 290;
    this.sunLight.shadow.camera.top = 510;
    this.sunLight.shadow.camera.bottom = -510;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.radius = 2.5;
    this.scene.add(this.sunLight);

    const maxAnisotropy = Math.min(
      8,
      this.renderer.capabilities.getMaxAnisotropy()
    );
    this.materials = createSceneMaterials(maxAnisotropy);
    this.labelManager = new CampusLabelManager(labelContainer);
    this.presenceLabels = new PresenceLabels(labelContainer);

    this.presenceRenderer = new PresenceRenderer(this.materials);
    this.portraits = new FigurePortraits(this.renderer, this.materials);
    this.buildingPeople = new BuildingPeople(peopleContainer, {
      anchorOf: (id) => this.buildResult?.labelAnchors.get(id),
      portraitOf: this.portraitOf,
      onSelect: this.selectPerson,
    });

    this.scene.add(this.campusRootGroup);
    this.scene.add(this.presenceRenderer.group);
    this.scene.add(this.cloudGroup);

    this.buildCartoonClouds();
    this.applySettings(this.settings);
    this.applyAtmosphere(this.nightMix);
    this.bindEvents();

    this.prevTime = performance.now();
    this.rafId = requestAnimationFrame(this.animate);
  }

  private readonly syncDaylight = (): void => {
    this.nightTarget = nightFactor(new Date());
    document.body.classList.toggle('night-ui', this.nightTarget > 0.5);
  };

  private buildCartoonClouds(): void {
    const puffs: [number, number, number, number][] = [
      [0, 0, 0, 14],
      [-11, -2, 1.5, 10.5],
      [11.5, -1.5, -1, 11],
      [-5, 5, -2, 9.5],
      [5.5, 4.2, 2.5, 9],
    ];

    for (let i = 0; i < 12; i++) {
      const g = new THREE.Group();
      for (const [px, py, pz, ps] of puffs) {
        const m = new THREE.Mesh(this.cloudGeo, this.materials.cloudMat);
        m.position.set(px, py, pz);
        m.scale.set(ps * 1.15, ps * 0.82, ps);
        g.add(m);
      }
      const cx = -460 + (i / 11) * 920;
      const cy = 175 + (i % 3) * 26;
      const cz = -460 + ((i * 193) % 920);
      g.position.set(cx, cy, cz);
      g.scale.setScalar(0.8 + (i % 4) * 0.18);
      this.cloudGroup.add(g);
      this.clouds.push({
        group: g,
        speed: 3.4 + (i % 3) * 1.4,
        baseY: cy,
        phase: i * 0.9,
      });
    }
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('resize', this.handleResize);
    window.visualViewport?.addEventListener('resize', this.handlePageZoom);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    }
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const { width, height } = this.getMapSize();
    this.camera.aspect = width / height;
    this.applyViewOffset();
    this.renderer.setSize(width, height);
  };

  /**
   * A pinch zooms the map. On a page that is already zoomed it zooms the page,
   * because the map can cover the whole screen and leave no other way back.
   */
  private handlePageZoom = (): void => {
    const isZoomed = (window.visualViewport?.scale ?? 1) > 1.01;
    for (const element of [this.container, this.renderer.domElement]) {
      element.style.touchAction = isZoomed ? 'pinch-zoom' : 'none';
    }
  };

  private getMapSize(): { width: number; height: number } {
    const { clientWidth, clientHeight } = this.container;
    return {
      width: Math.max(1, clientWidth || window.innerWidth),
      height: Math.max(1, clientHeight || window.innerHeight),
    };
  }

  /** Moves the image and not the camera, which keeps orbiting its target. */
  private applyViewOffset(): void {
    const { width, height } = this.getMapSize();
    const { x, y } = this.viewOffset;
    this.camera.setViewOffset(width, height, -x, -y, width, height);
  }

  private updateViewOffset(dt: number): void {
    const { left, bottom } = this.getCoveredEdges();
    const goal = new THREE.Vector2(left / 2, -bottom / 2);
    if (this.viewOffset.equals(goal)) return;
    this.viewOffset.lerp(goal, this.isViewPlaced ? Math.min(1, dt * 5) : 1);
    if (this.viewOffset.distanceTo(goal) < 0.5) this.viewOffset.copy(goal);
    this.applyViewOffset();
  }

  /** Size of the part of the map that the panel leaves free. */
  private getFreeSize(): { width: number; height: number } {
    const { width, height } = this.getMapSize();
    const { left, bottom } = this.getCoveredEdges();
    return {
      width: Math.max(1, width - left),
      height: Math.max(1, height - bottom),
    };
  }

  /** The height of the panel does not count, because it changes often. */
  private getOverviewPosition(): THREE.Vector3 {
    const aspect = this.getFreeSize().width / this.getMapSize().height;
    return aspect < NARROW_ASPECT ? NARROW_CAMERA_POS : DEFAULT_CAMERA_POS;
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.pointerDownInfo = {
      x: e.clientX,
      y: e.clientY,
      time: performance.now(),
    };
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (!this.pointerDownInfo) return;
    const dist = Math.hypot(
      e.clientX - this.pointerDownInfo.x,
      e.clientY - this.pointerDownInfo.y
    );
    const dt = performance.now() - this.pointerDownInfo.time;
    this.pointerDownInfo = null;
    if (dist > 7 || dt > 360) return;

    const { building, look } = this.pickAt(e.clientX, e.clientY);
    if (look !== null) this.selectPerson(look);
    else this.selectBuilding(building ? building.id : null, true);
  };

  private selectPerson = (look: number): void => {
    this.selectBuilding(null, true);
    if (!prefersReducedMotion()) this.presenceRenderer.jump(look);
    this.onSelectPerson(look);
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.hoverRafPending) return;
    this.hoverRafPending = true;
    const cx = e.clientX;
    const cy = e.clientY;
    requestAnimationFrame(() => {
      this.hoverRafPending = false;
      if (this.disposed) return;
      const { building, look } = this.pickAt(cx, cy);
      this.renderer.domElement.style.cursor =
        building || look !== null ? 'pointer' : '';
    });
  };

  private pickAt(
    clientX: number,
    clientY: number
  ): { building: BuildingProperties | null; look: number | null } {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return { building: null, look: null };
    }

    const figure = this.presenceRenderer.pickFigure(
      this.pointer.set(clientX - rect.left, clientY - rect.top),
      this.camera,
      rect.width,
      rect.height
    );

    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera);
    const [hit] = this.raycaster.intersectObjects(this.hoverTargets, true);
    if (
      figure &&
      (!hit || figure.distance <= hit.distance + FIGURE_DEPTH_MARGIN)
    ) {
      return { building: null, look: figure.look };
    }
    return { building: hit?.object.userData.building ?? null, look: null };
  }

  /**
   * Loads a CampusGeoJSON dataset into the 3D diorama.
   */
  loadCampus(geojson: CampusGeoJSON): BuildingProperties[] {
    if (this.buildResult) {
      this.campusRootGroup.remove(this.buildResult.root);
      this.buildResult.dispose();
      this.buildResult = null;
    }
    this.disposeVehicles();

    this.selectedId = null;
    this.destinationId = null;
    this.highlightedIds = null;
    this.buildingMap.clear();
    this.hoverTargets = [];

    const result = buildCampusDiorama(geojson, this.materials);
    this.buildResult = result;
    this.syncBushes();
    this.buildingMap = result.buildingMap;
    this.campusRootGroup.add(result.root);
    this.vehicles = new VehicleRenderer(geojson.features, this.materials);
    this.vehicles.group.visible = !this.settings.lowPower;
    this.scene.add(this.vehicles.group);
    this.presenceRenderer.setSurface((x, z) => {
      const { lat, lon } = localToLatLon(x, z);
      const building = buildingAt(geojson.features, lat, lon)?.properties;
      return {
        height: building
          ? building.height + ROOF_CORNICE_METERS
          : result.bridges.heightAt(x, z),
        buildingId: building?.id ?? null,
      };
    });
    // The people who were placed before now stand on the buildings
    this.renderPeople();

    const entries = [...this.buildingMap.values()];
    this.hoverTargets = entries.map((entry) => entry.group);
    this.labelManager.setBuildings(entries);
    this.refreshBuildingMaterialStates();

    return entries.map((entry) => entry.properties);
  }

  private disposeVehicles(): void {
    if (!this.vehicles) return;
    this.scene.remove(this.vehicles.group);
    this.vehicles.dispose();
    this.vehicles = null;
  }

  /**
   * Applies the settings chosen in the toolbar.
   */
  applySettings(settings: SceneSettings): void {
    this.settings = { ...settings };

    // DPR & Low-Power Mode
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, this.settings.lowPower ? 1.25 : 2)
    );
    this.cloudGroup.visible = !this.settings.lowPower;
    if (this.vehicles) this.vehicles.group.visible = !this.settings.lowPower;
    this.syncBushes();
    const shadowRes = this.settings.lowPower ? 1024 : 2048;
    if (this.sunLight.shadow.mapSize.x !== shadowRes) {
      this.sunLight.shadow.mapSize.set(shadowRes, shadowRes);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }

    this.labelManager.setVisible(this.settings.showLabels);
  }

  private syncBushes(): void {
    if (this.buildResult) {
      this.buildResult.bushes.visible = !this.settings.lowPower;
    }
  }

  /**
   * Smoothly flies the OrbitControls camera to frame a building by ID and selects it.
   * The narrower the free part of the map is, the farther the camera stops.
   */
  focusBuilding(id: string): void {
    const entry = this.buildingMap.get(id);
    if (!entry) return;

    this.selectBuilding(id, false);

    const { width, height } = this.getFreeSize();
    const farther = THREE.MathUtils.clamp(1.5 / (width / height), 1.25, 2.4);
    const dist = Math.max(68, Math.min(145, entry.radius * 3.4)) * farther;
    const offset = new THREE.Vector3(dist * 0.72, dist * 0.65, dist * 0.85);
    this.moveCamera({
      target: entry.center.clone(),
      pos: entry.center.clone().add(offset),
    });
  }

  /**
   * Selects or deselects a building by ID.
   */
  selectBuilding(id: string | null, notify = true): void {
    const entry = id ? (this.buildingMap.get(id) ?? null) : null;
    this.selectedId = entry ? entry.id : null;

    this.labelManager.setSelectedId(this.selectedId);
    this.refreshBuildingMaterialStates();

    if (notify) {
      this.onSelectBuilding(entry ? entry.properties : null);
    }
  }

  /**
   * Smoothly resets the camera back to the view of the whole campus.
   */
  resetCamera(): void {
    this.moveCamera({
      pos: this.getOverviewPosition().clone(),
      target: DEFAULT_CAMERA_TARGET.clone(),
    });
  }

  /**
   * Highlights matching building IDs from the search/category filter.
   */
  setSearchHighlight(ids: Set<string> | null): void {
    this.highlightedIds = ids;
    this.labelManager.setHighlightedIds(ids);
    this.refreshBuildingMaterialStates();
  }

  /**
   * Updates the real-time presence layer from a server snapshot.
   */
  updatePresenceSnapshot(snapshot: PeopleView): void {
    this.presenceView = snapshot;
    this.renderPeople();
  }

  setOwnLocation(location: DeviceLocation | null): void {
    this.ownLocation = location;
    this.renderPeople();
    if (this.isFollowing) this.focusOwnLocation();
  }

  focusOwnLocation(): void {
    if (!this.ownLocation) return;
    const me = this.presenceRenderer.getPeopleIndoors().find((p) => p.isMe);
    const anchor = me && this.buildResult?.labelAnchors.get(me.buildingId);
    const { x, z } = latLonToLocal(this.ownLocation.lat, this.ownLocation.lng);
    const target = anchor ?? new THREE.Vector3(x, 0, z);
    this.flyTo(target, OWN_LOCATION_VIEW_METERS, OWN_LOCATION_DIRECTION);
    this.isFollowing = true;
  }

  /** Marks the building a person is going to, apart from the selected one. */
  setDestination(id: string | null): void {
    this.destinationId = id;
    this.labelManager.setDestinationId(id);
    this.refreshBuildingMaterialStates();
  }

  /** Shows the destination together with the person, once they are located. */
  focusDestination(): void {
    const entry =
      this.destinationId && this.buildingMap.get(this.destinationId);
    if (!entry) return;
    const { center, radius } = entry;
    const person = this.ownLocation
      ? latLonToLocal(this.ownLocation.lat, this.ownLocation.lng)
      : center;
    const west = Math.min(person.x, center.x - radius);
    const east = Math.max(person.x, center.x + radius);
    const north = Math.min(person.z, center.z - radius);
    const south = Math.max(person.z, center.z + radius);
    const span = Math.hypot(east - west, south - north);
    const free = this.getFreeSize();
    const halfView =
      Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) *
      (Math.min(free.width, free.height) / this.getMapSize().height);
    this.flyTo(
      new THREE.Vector3((west + east) / 2, 0, (north + south) / 2),
      THREE.MathUtils.clamp(
        (span / 2 / halfView) * 1.6,
        OWN_LOCATION_VIEW_METERS,
        this.controls.maxDistance
      )
    );
  }

  private moveCamera(goal: CameraGoal): void {
    this.cameraGoal = goal;
    this.isFollowing = false;
  }

  private flyTo(
    target: THREE.Vector3,
    meters: number,
    direction = OVERVIEW_DIRECTION
  ): void {
    const offset = direction.clone().multiplyScalar(meters);
    this.moveCamera({ target, pos: target.clone().add(offset) });
  }

  getPerson(look: number): Person | null {
    return this.presenceRenderer.getPerson(look);
  }

  portraitOf = ({ look, isMe }: Person): string =>
    this.portraits.get(look, isMe);

  private renderPeople(): void {
    this.presenceRenderer.updateSnapshot(
      withOwnLocation(this.presenceView, this.ownLocation)
    );
    this.onPeopleChange();
  }

  private refreshBuildingMaterialStates(): void {
    for (const entry of this.buildingMap.values()) {
      const isDestination = entry.id === this.destinationId;
      const isSelected = entry.id === this.selectedId;
      const isHighlighted = this.highlightedIds?.has(entry.id) ?? false;

      entry.mainMesh.material = isDestination
        ? entry.materials.destination
        : isSelected
          ? entry.materials.selected
          : isHighlighted
            ? entry.materials.highlighted
            : entry.materials.normal;
      entry.stateHull.visible = isDestination || isSelected || isHighlighted;
      entry.stateHull.material = isDestination
        ? this.materials.destinationHullMat
        : isSelected
          ? this.materials.selectedHullMat
          : this.materials.highlightedHullMat;
    }
  }

  private applyAtmosphere(night: number): void {
    const sky = DAY_SKY.clone().lerp(NIGHT_SKY, night);
    const skyTop = DAY_SKY_TOP.clone().lerp(NIGHT_SKY_TOP, night);
    [sky, skyTop].forEach((color, i) => {
      const hex = color.getHex();
      this.skyTexture.image.data.set(
        [hex >> 16, (hex >> 8) & 255, hex & 255, 255],
        i * 4
      );
    });
    this.skyTexture.needsUpdate = true;
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(sky);
    }

    this.materials.cloudMat.color.copy(DAY_CLOUD).lerp(NIGHT_CLOUD, night);
    this.sunLight.color.copy(DAY_SUN).lerp(NIGHT_SUN, night);
    this.sunLight.intensity = THREE.MathUtils.lerp(2.15, 0.9, night);

    this.hemiLight.color.copy(DAY_HEMI_SKY).lerp(NIGHT_HEMI_SKY, night);
    this.hemiLight.groundColor
      .copy(DAY_HEMI_GROUND)
      .lerp(NIGHT_HEMI_GROUND, night);
    this.hemiLight.intensity = THREE.MathUtils.lerp(1.15, 0.8, night);
    this.ambientLight.intensity = THREE.MathUtils.lerp(0.25, 0.06, night);

    // The ground and the surroundings darken more than the campus buildings
    for (const mat of [this.materials.sidewalkMat, this.materials.contextMat]) {
      mat.color.set('#ffffff').lerp(NIGHT_GROUND_TINT, night);
    }

    this.materials.windowGlassMat.emissiveIntensity =
      Math.pow(night, 1.15) * 1.9;
    this.materials.lampBulbMat.emissiveIntensity = 0.25 + night * 2.2;
    this.materials.lampPoolMat.opacity = Math.pow(night, 1.15) * 0.9;
  }

  private animate = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const dt = Math.min(0.05, Math.max(0.001, (now - this.prevTime) / 1000));
    this.prevTime = now;
    this.simTime += dt;

    // Smooth day/night transition
    if (Math.abs(this.nightMix - this.nightTarget) > 0.002) {
      const step = Math.min(1, dt * 3.5);
      this.nightMix += (this.nightTarget - this.nightMix) * step;
      this.applyAtmosphere(this.nightMix);
    } else if (this.nightMix !== this.nightTarget) {
      this.nightMix = this.nightTarget;
      this.applyAtmosphere(this.nightMix);
    }

    // Animated coastal Pacific Ocean wave squiggles
    this.materials.waterTex.offset.x = (this.simTime * 0.03) % 1;
    this.materials.waterTex.offset.y = Math.sin(this.simTime * 0.45) * 0.02;

    // Gentle drifting sky clouds (skipped in lowPower)
    if (!this.settings.lowPower) {
      for (const cl of this.clouds) {
        cl.group.position.x += cl.speed * dt;
        cl.group.position.y =
          cl.baseY + Math.sin(this.simTime * 0.5 + cl.phase) * 1.4;
        if (cl.group.position.x > 520) cl.group.position.x = -520;
      }
    }

    if (!this.settings.lowPower) this.vehicles?.update(dt);

    // Smooth real-time presence interpolation
    this.presenceRenderer.setCameraDistance(this.controls.getDistance());
    this.presenceRenderer.update(dt, this.simTime);

    // Smooth camera fly-to goal
    if (this.cameraGoal) {
      const posStep = Math.min(1, dt * 4.5);
      const tgtStep = Math.min(1, dt * 5.0);
      this.camera.position.lerp(this.cameraGoal.pos, posStep);
      this.controls.target.lerp(this.cameraGoal.target, tgtStep);
      if (this.camera.position.distanceTo(this.cameraGoal.pos) < 0.8) {
        this.cameraGoal = null;
      }
    }
    this.updateViewOffset(dt);
    this.isViewPlaced = this.buildResult !== null;

    this.controls.update();

    const width = this.renderer.domElement.clientWidth || window.innerWidth;
    const height = this.renderer.domElement.clientHeight || window.innerHeight;
    this.labelManager.update(this.camera, width, height);
    this.presenceLabels.update(
      this.presenceRenderer.getLabels(),
      this.camera,
      width,
      height
    );
    this.buildingPeople.update(
      this.presenceRenderer.getPeopleIndoors(),
      this.camera,
      width,
      height
    );

    this.renderer.render(this.scene, this.camera);
  };

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.rafId);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('resize', this.handleResize);
    window.visualViewport?.removeEventListener('resize', this.handlePageZoom);
    this.resizeObserver?.disconnect();

    this.controls.dispose();
    this.labelManager.dispose();
    window.clearInterval(this.daylightTimer);
    this.presenceLabels.dispose();
    this.buildingPeople.dispose();
    this.portraits.dispose();
    this.presenceRenderer.dispose();
    this.disposeVehicles();

    if (this.buildResult) {
      this.buildResult.dispose();
      this.buildResult = null;
    }

    this.cloudGeo.dispose();
    this.skyTexture.dispose();
    this.materials.dispose();
    this.renderer.dispose();
    dom.remove();
  }
}

import * as THREE from 'three';
import { createIcon } from '../ui/icon';
import type { BuildingMeshEntry } from './buildings';

interface LabelItem {
  id: string;
  entry: BuildingMeshEntry;
  el: HTMLDivElement;
  halfW: number;
  halfH: number;
  hasKnownName: boolean;
}

const MAX_LABEL_DISTANCE = 2100;
const PADDING_PX = 6;

const labelText = ({ properties }: BuildingMeshEntry): string =>
  properties.shortName || properties.name;

/** People look for the name in "E40 (DIB)", so it must not yield to a key alone. */
const hasKnownName = (entry: BuildingMeshEntry): boolean =>
  /^E\d+ \(/.test(labelText(entry));

/**
 * Projects 3D building anchors into crisp 2D floating pill labels inside
 * the overlay container, culling distant or overlapping labels cleanly.
 */
export class CampusLabelManager {
  private container: HTMLElement;
  private items: LabelItem[] = [];
  private visible = true;
  private selectedId: string | null = null;
  private destinationId: string | null = null;
  private highlightedIds: Set<string> | null = null;
  private projVec = new THREE.Vector3();

  constructor(container: HTMLElement) {
    this.container = container;
    document.fonts.addEventListener('loadingdone', this.measureAll);
  }

  /** Also after a font loads, because the names change their width. */
  private readonly measureAll = (): void => this.measure(this.items);

  /** A hidden label has no size, so all of them show while it reads them. */
  private measure(items: LabelItem[]): void {
    const displays = items.map(({ el }) => el.style.display);
    for (const { el } of items) el.style.display = '';
    for (const item of items) {
      item.halfW = item.el.offsetWidth * 0.5;
      item.halfH = item.el.offsetHeight * 0.5;
    }
    items.forEach(({ el }, i) => {
      el.style.display = displays[i];
    });
  }

  setBuildings(entries: Iterable<BuildingMeshEntry>): void {
    this.clear();

    for (const entry of entries) {
      const el = document.createElement('div');
      el.className = 'campus-label-pill absolute top-0 left-0';
      el.textContent = labelText(entry);
      el.style.display = 'none';
      this.container.appendChild(el);
      this.items.push({
        id: entry.id,
        entry,
        el,
        halfW: 0,
        halfH: 0,
        hasKnownName: hasKnownName(entry),
      });
    }

    this.syncClasses();
    this.measureAll();
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    if (!visible) {
      for (const item of this.items) {
        item.el.style.display = 'none';
      }
    }
  }

  setSelectedId(id: string | null): void {
    this.selectedId = id;
    this.syncClasses();
  }

  setDestinationId(id: string | null): void {
    const previousId = this.destinationId;
    this.destinationId = id;
    this.syncClasses();
    const changed = this.items.filter(
      (item) => item.id === previousId || item.id === id
    );
    // The destination has an icon and a larger text, so its size changes
    for (const item of changed) {
      const icon = item.id === id ? [createIcon('destination')] : [];
      item.el.replaceChildren(...icon, labelText(item.entry));
    }
    this.measure(changed);
  }

  setHighlightedIds(ids: Set<string> | null): void {
    this.highlightedIds = ids;
    this.syncClasses();
  }

  private syncClasses(): void {
    for (const item of this.items) {
      const isDestination = item.id === this.destinationId;
      const isSelected = item.id === this.selectedId && !isDestination;
      const isHighlighted =
        (this.highlightedIds?.has(item.id) ?? false) &&
        !isSelected &&
        !isDestination;
      item.el.classList.toggle('is-destination', isDestination);
      item.el.classList.toggle('is-selected', isSelected);
      item.el.classList.toggle('is-highlighted', isHighlighted);
    }
  }

  update(
    camera: THREE.Camera,
    viewportWidth: number,
    viewportHeight: number
  ): void {
    if (!this.visible || this.items.length === 0) return;

    const candidates: {
      item: LabelItem;
      sx: number;
      sy: number;
      dist: number;
      priority: number;
    }[] = [];

    for (const item of this.items) {
      this.projVec.copy(item.entry.labelAnchor);
      const dist = camera.position.distanceTo(this.projVec);

      const isDestination = item.id === this.destinationId;
      const isSelected = item.id === this.selectedId;
      const isHighlighted = this.highlightedIds?.has(item.id) ?? false;
      const priority = isDestination
        ? 4
        : isSelected
          ? 3
          : isHighlighted
            ? 2
            : 1;

      if (priority === 1 && dist > MAX_LABEL_DISTANCE) {
        item.el.style.display = 'none';
        continue;
      }

      this.projVec.project(camera);
      if (this.projVec.z < -1 || this.projVec.z > 1) {
        item.el.style.display = 'none';
        continue;
      }

      const sx = (this.projVec.x * 0.5 + 0.5) * viewportWidth;
      const sy = (-this.projVec.y * 0.5 + 0.5) * viewportHeight;

      if (
        sx < -40 ||
        sx > viewportWidth + 40 ||
        sy < 20 ||
        sy > viewportHeight + 20
      ) {
        item.el.style.display = 'none';
        continue;
      }

      candidates.push({ item, sx, sy, dist, priority });
    }

    // Highest priority first, then known names, then closest to camera
    candidates.sort((a, b) => {
      if (a.priority !== b.priority) return b.priority - a.priority;
      if (a.item.hasKnownName !== b.item.hasKnownName) {
        return a.item.hasKnownName ? -1 : 1;
      }
      return a.dist - b.dist;
    });

    const placedBoxes: { l: number; r: number; t: number; b: number }[] = [];

    for (const cand of candidates) {
      const { item, sx, sy, dist, priority } = cand;
      const l = sx - item.halfW - PADDING_PX;
      const r = sx + item.halfW + PADDING_PX;
      // CSS transform is translate(-50%, -100%)
      const t = sy - item.halfH * 2 - PADDING_PX;
      const b = sy + PADDING_PX;

      let overlaps = false;
      if (priority < 3) {
        for (const box of placedBoxes) {
          if (l < box.r && r > box.l && t < box.b && b > box.t) {
            overlaps = true;
            break;
          }
        }
      }

      if (overlaps) {
        item.el.style.display = 'none';
        continue;
      }

      placedBoxes.push({ l, r, t, b });
      item.el.style.display = '';
      item.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;

      // Gentle distance fade when very far
      if (priority === 1 && dist > MAX_LABEL_DISTANCE * 0.72) {
        const fade =
          1 - (dist - MAX_LABEL_DISTANCE * 0.72) / (MAX_LABEL_DISTANCE * 0.28);
        item.el.style.opacity = String(Math.max(0.25, Math.min(1, fade)));
      } else {
        item.el.style.opacity = '1';
      }
    }
  }

  clear(): void {
    for (const item of this.items) {
      item.el.remove();
    }
    this.items = [];
  }

  dispose(): void {
    document.fonts.removeEventListener('loadingdone', this.measureAll);
    this.clear();
  }
}

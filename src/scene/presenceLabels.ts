import * as THREE from 'three';
import { el } from '../ui/dom';
import { createNoteBubble } from './noteBubble';

export interface PresenceLabel {
  look: number;
  name: string;
  isMe: boolean;
  hasNote: boolean;
  anchor: THREE.Vector3;
}

interface Item {
  element: HTMLElement;
  content: string;
}

/** The names and note bubbles over the figures. */
export class PresenceLabels {
  private readonly container: HTMLElement;
  private readonly items = new Map<number, Item>();
  private readonly projected = new THREE.Vector3();

  constructor(container: HTMLElement) {
    this.container = container;
  }

  update(
    labels: PresenceLabel[],
    camera: THREE.Camera,
    width: number,
    height: number
  ): void {
    const looks = new Set(labels.map(({ look }) => look));
    for (const [look, { element }] of this.items) {
      if (looks.has(look)) continue;
      element.remove();
      this.items.delete(look);
    }
    for (const label of labels) {
      const { element } = this.syncItem(label);
      const { x, y, z } = this.projected.copy(label.anchor).project(camera);
      element.style.display = Math.abs(z) > 1 ? 'none' : '';
      element.style.transform = `translate3d(${((x * 0.5 + 0.5) * width).toFixed(1)}px, ${((-y * 0.5 + 0.5) * height).toFixed(1)}px, 0) translate(-50%, -100%)`;
    }
  }

  private syncItem({ look, name, isMe, hasNote }: PresenceLabel): Item {
    let item = this.items.get(look);
    if (!item) {
      item = {
        element: el('div', { className: 'presence-label' }),
        content: '',
      };
      this.items.set(look, item);
      this.container.append(item.element);
    }
    const content = JSON.stringify([name, isMe, hasNote]);
    if (content !== item.content) {
      item.content = content;
      item.element.classList.toggle('is-me', isMe);
      item.element.replaceChildren(
        ...(hasNote ? [createNoteBubble(look)] : []),
        ...(name ? [el('div', { className: 'campus-label-pill' }, name)] : [])
      );
    }
    return item;
  }

  dispose(): void {
    this.items.forEach(({ element }) => element.remove());
    this.items.clear();
  }
}

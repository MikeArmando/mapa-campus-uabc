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

/** The names and note clouds over the figures. */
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
        element: el('div', {
          className: 'presence-label absolute top-0 left-0 z-7 pb-[6px]',
        }),
        content: '',
      };
      this.items.set(look, item);
      this.container.append(item.element);
    }
    const content = JSON.stringify([name, isMe, hasNote]);
    if (content !== item.content) {
      item.content = content;
      item.element.replaceChildren(
        ...(hasNote
          ? [
              createNoteBubble(
                name ? 'bottom-[calc(100%+1px)]' : '-bottom-[3px]'
              ),
            ]
          : []),
        ...(name
          ? [
              el(
                'div',
                { className: `campus-label-pill ${isMe ? 'is-me' : ''}` },
                name
              ),
            ]
          : [])
      );
    }
    return item;
  }

  dispose(): void {
    this.items.forEach(({ element }) => element.remove());
    this.items.clear();
  }
}

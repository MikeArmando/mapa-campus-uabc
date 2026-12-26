import * as THREE from 'three';
import type { SceneMaterials } from './materials';
import { DISTINCT_LOOKS, PresenceRenderer } from './presenceRenderer';

const SIZE_PX = 256;
const BACKGROUND = '#bfe3ff';

/** Pictures of the head and shoulders of each figure, drawn only once. */
export class FigurePortraits {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly figure: PresenceRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  private readonly pictures = new Map<string, string>();

  constructor(renderer: THREE.WebGLRenderer, materials: SceneMaterials) {
    this.renderer = renderer;
    this.figure = new PresenceRenderer(materials);
    const light = new THREE.DirectionalLight('#ffffff', 2);
    light.position.set(2, 4, 5);
    this.scene.background = new THREE.Color(BACKGROUND);
    this.scene.add(
      this.figure.group,
      light,
      new THREE.HemisphereLight('#ffffff', '#d8c8b8', 1.3)
    );
    this.camera.position.set(0, 2.9, 6.4);
    this.camera.lookAt(0, 2.35, 0);
  }

  /** Uses the canvas of the map, so call it before the map draws its frame. */
  get(look: number, isMe: boolean): string {
    const key = `${look % DISTINCT_LOOKS}${isMe ? '-me' : ''}`;
    let picture = this.pictures.get(key);
    if (!picture) {
      picture = this.draw(look, isMe);
      this.pictures.set(key, picture);
    }
    return picture;
  }

  private draw(look: number, isMe: boolean): string {
    const { renderer } = this;
    const viewport = renderer.getViewport(new THREE.Vector4());
    const size = SIZE_PX / renderer.getPixelRatio();
    this.figure.drawAlone(look, isMe);
    renderer.setViewport(0, 0, size, size);
    renderer.render(this.scene, this.camera);
    renderer.setViewport(viewport);

    const canvas = document.createElement('canvas');
    canvas.width = SIZE_PX;
    canvas.height = SIZE_PX;
    const source = renderer.domElement;
    canvas
      .getContext('2d')
      ?.drawImage(
        source,
        0,
        source.height - SIZE_PX,
        SIZE_PX,
        SIZE_PX,
        0,
        0,
        SIZE_PX,
        SIZE_PX
      );
    return canvas.toDataURL();
  }

  dispose(): void {
    this.figure.dispose();
  }
}

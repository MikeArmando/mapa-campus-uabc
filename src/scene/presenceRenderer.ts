import * as THREE from 'three';
import { latLonToLocal } from '../geo/georef';
import { MAX_INDIVIDUAL_FIGURES } from '../services/presenceSnapshot';
import type { PresenceSnapshot } from '../types/campus';
import { unpickable } from './geometry';
import { createGreeting, updateGreetings, type Greeting } from './greetings';
import { INK_HEX, type SceneMaterials } from './materials';
import {
  createArmGeometry,
  createBackpackGeometry,
  createHandGeometry,
  createHatGeometries,
  type OutlinedGeometry,
} from './presenceFigure';
import { personLabel, type Person } from './person';
import type { PresenceLabel } from './presenceLabels';

const MAX_CLUSTERS = 256;
/** Phones send a position every 5 s, so a shorter glide would stop each time. */
const LERP_DURATION_SEC = 5;
const MIN_FIGURE_SCALE = 1.45;
const MAX_FIGURE_SCALE = 8;
const CAMERA_METERS_PER_SCALE_UNIT = 120;
const CLUSTER_CELL_METERS = 28;
/** A figure farther than this from its last place counts as another person. */
const MAX_MATCH_METERS = 45;
/** Shorter moves are GPS noise: the figure does not turn or hop. */
const MIN_MOVE_METERS = 0.25;

const PERSON_COLORS = [
  '#ff7b63',
  '#ffd166',
  '#63c79e',
  '#66b8ff',
  '#ff8fab',
  '#b399ff',
  '#45b7b8',
  '#ff9f68',
  '#89d479',
  '#8da8ff',
];

const MY_COLOR = '#e6007e';
const CREAM = '#fff3d6';
const HAT_COLORS = [
  '#e8553f',
  '#3d6fd1',
  '#f2a81d',
  '#2f9e77',
  '#7a4fc9',
  '#ff8fab',
];
const PACK_COLORS = ['#3d6fd1', '#e8553f', '#f2a81d', '#2f9e77', '#7a4fc9'];
/** One of every so many people carries no backpack. */
const NO_PACK_EVERY = 6;
/** The colors, hats and backpacks of the figures repeat after this many looks. */
export const DISTINCT_LOOKS = 90;

/** Heights in figure units, above the feet. */
const LABEL_HEIGHT = 2.65;
/** How far above the head the name and the note bubble reach. */
const LABEL_REACH_PX = 50;
const MIN_PICK_RADIUS_PX = 22;
const SCARF_HEIGHT = 1.17;
const HEAD_HEIGHT = 1.72;
const SHOULDER = { x: 0.3, y: 1, z: 0.02 };

/** Hop angle in radians per second: each half turn is one hop to a side. */
const HOP_RATE = 9.5;
const HOP_RATE_VARIATION = 3;
const HOP_HEIGHT = 0.3;
const HOP_TILT = 0.16;
const HOP_STRETCH = 0.08;
const HEAD_NOD = 0.06;
const GAIT_BLEND_RATE = 9;

/** The jump of a person who is tapped, with one full turn. */
const JUMP_SPEED = 9.2;
const JUMP_GRAVITY = 26;
const JUMP_SECONDS = (2 * JUMP_SPEED) / JUMP_GRAVITY;

const HEAD_OUTLINE = new THREE.Matrix4().makeScale(1.12, 1.12, 1.12);

export interface Surface {
  height: number;
  /** Null outdoors. */
  buildingId: string | null;
}

export interface PersonIndoors extends Person {
  buildingId: string;
}

interface TrackedPerson extends Person {
  buildingId: string | null;
  /** The figure glides from `from` to `to`; `position` is where it is now. */
  from: THREE.Vector3;
  position: THREE.Vector3;
  to: THREE.Vector3;
  yaw: number;
  lerpT: number;
  phase: number;
  /** How much of the hop shows, from 0 (standing) to 1 (walking). */
  gait: number;
  jumpedAt: number;
  greeting: Greeting;
}

interface DensityCluster {
  x: number;
  z: number;
  count: number;
}

function createNeutralCuteFaceMaterial(
  toon3: THREE.DataTexture
): THREE.MeshToonMaterial {
  const W = 256;
  const H = 128;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#fff6e8';
  ctx.fillRect(0, 0, W, H);

  // On SphereGeometry, u=0.25 faces +Z forward
  const fx = W * 0.25;
  const fy = H * 0.52;

  ctx.fillStyle = '#ff9ebb';
  ctx.beginPath();
  ctx.ellipse(fx - 21, fy + 8, 8.5, 5.2, 0, 0, Math.PI * 2);
  ctx.ellipse(fx + 21, fy + 8, 8.5, 5.2, 0, 0, Math.PI * 2);
  ctx.fill();

  [-13, 13].forEach((ox) => {
    ctx.fillStyle = INK_HEX;
    ctx.beginPath();
    ctx.arc(fx + ox, fy - 1, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(fx + ox - 2, fy - 3, 2.3, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.strokeStyle = INK_HEX;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(fx, fy + 6, 5.2, 0.18 * Math.PI, 0.82 * Math.PI);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshToonMaterial({ map: tex, gradientMap: toon3 });
}

function toPerson({ look, isMe, name, note }: TrackedPerson): Person {
  return { look, isMe, name, note };
}

function pick(options: string[], index: number): string {
  return options[index % options.length];
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/** Averages the people of each grid cell, the most crowded cells first. */
function clusterByCell(points: THREE.Vector3[]): DensityCluster[] {
  const cells = new Map<string, DensityCluster>();
  for (const { x, z } of points) {
    const gx = Math.round(x / CLUSTER_CELL_METERS);
    const gz = Math.round(z / CLUSTER_CELL_METERS);
    const key = `${gx},${gz}`;
    const sum = cells.get(key) ?? { x: 0, z: 0, count: 0 };
    sum.x += x;
    sum.z += z;
    sum.count += 1;
    cells.set(key, sum);
  }
  return [...cells.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, MAX_CLUSTERS)
    .map(({ x, z, count }) => ({ x: x / count, z: z / count, count }));
}

/**
 * Renders real-time campus presence using InstancedMesh TinyWorld
 * non-humanoid figures with smooth
 * linear interpolation between snapshots, and automatic aggregated hex-pillar
 * fallback above 125 people.
 */
export class PresenceRenderer {
  public readonly group = new THREE.Group();

  private people: TrackedPerson[] = [];
  /** Random on each visit, and kept until the page is left. */
  private readonly myLook = Math.floor(Math.random() * DISTINCT_LOOKS);
  /** Starts after every value of `myLook`, because a look also identifies a person. */
  private nextLook = DISTINCT_LOOKS;
  private elapsed = 0;
  private surfaceAt: (x: number, z: number) => Surface = () => ({
    height: 0,
    buildingId: null,
  });
  private figureScale = MIN_FIGURE_SCALE;

  private readonly bodyMesh: THREE.InstancedMesh;
  private readonly scarfMesh: THREE.InstancedMesh;
  private readonly headMesh: THREE.InstancedMesh;
  private readonly shadowMesh: THREE.InstancedMesh;
  private readonly outlineBodyMesh: THREE.InstancedMesh;
  private readonly outlineHeadMesh: THREE.InstancedMesh;
  /** Each part is a fill mesh followed by its outline. */
  private readonly hats: THREE.InstancedMesh[][];
  private readonly backpack: THREE.InstancedMesh[];
  private readonly arm: THREE.InstancedMesh[];
  private readonly hand: THREE.InstancedMesh[];
  private readonly densityMesh: THREE.InstancedMesh;
  private readonly densityOutlineMesh: THREE.InstancedMesh;

  private readonly meshes: THREE.InstancedMesh[] = [];
  private readonly ownedMaterials: THREE.Material[];
  private readonly faceTexture: THREE.Texture;

  private readonly dummy = new THREE.Object3D();
  private readonly figure = new THREE.Matrix4();
  private readonly part = new THREE.Matrix4();
  private readonly color = new THREE.Color();

  constructor(materials: SceneMaterials) {
    // Non-humanoid marshmallow-drop lathe body
    const pts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.34, 0.0),
      new THREE.Vector2(0.45, 0.16),
      new THREE.Vector2(0.46, 0.48),
      new THREE.Vector2(0.39, 0.88),
      new THREE.Vector2(0.26, 1.18),
      new THREE.Vector2(0.14, 1.3),
      new THREE.Vector2(0.0, 1.33),
    ];
    const bodyGeo = new THREE.LatheGeometry(pts, 16);
    const scarfGeo = new THREE.TorusGeometry(0.25, 0.085, 8, 16);
    scarfGeo.rotateX(Math.PI / 2);
    const headGeo = new THREE.SphereGeometry(0.36, 16, 14);
    const shadowGeo = new THREE.PlaneGeometry(1.3, 1.3);
    shadowGeo.rotateX(-Math.PI / 2);
    const hexGeo = new THREE.CylinderGeometry(1, 1.12, 1, 6);
    hexGeo.translate(0, 0.5, 0);

    const { toon3, shadowMat, inkOutlineMat } = materials;
    const bodyMat = new THREE.MeshToonMaterial({
      color: '#ffffff',
      gradientMap: toon3,
    });
    const scarfMat = new THREE.MeshToonMaterial({
      color: CREAM,
      gradientMap: toon3,
    });
    const shadedMat = new THREE.MeshToonMaterial({
      vertexColors: true,
      gradientMap: toon3,
    });
    const faceMat = createNeutralCuteFaceMaterial(toon3);
    const densityMat = new THREE.MeshToonMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.9,
      gradientMap: toon3,
    });
    this.ownedMaterials = [bodyMat, scarfMat, shadedMat, faceMat, densityMat];
    this.faceTexture = faceMat.map!;

    const addMesh = (
      geo: THREE.BufferGeometry,
      material: THREE.Material,
      capacity = MAX_INDIVIDUAL_FIGURES
    ): THREE.InstancedMesh => {
      const mesh = unpickable(new THREE.InstancedMesh(geo, material, capacity));
      mesh.count = 0;
      mesh.frustumCulled = false;
      this.meshes.push(mesh);
      return mesh;
    };
    this.bodyMesh = addMesh(bodyGeo, bodyMat);
    this.bodyMesh.castShadow = true;
    this.bodyMesh.receiveShadow = true;
    this.scarfMesh = addMesh(scarfGeo, scarfMat);
    this.scarfMesh.castShadow = true;
    this.headMesh = addMesh(headGeo, faceMat);
    this.headMesh.castShadow = true;
    this.shadowMesh = addMesh(shadowGeo, shadowMat);
    this.outlineBodyMesh = addMesh(bodyGeo, inkOutlineMat);
    this.outlineHeadMesh = addMesh(headGeo, inkOutlineMat);
    const addPart = (
      { fill, outline }: OutlinedGeometry,
      material: THREE.Material,
      capacity?: number
    ): THREE.InstancedMesh[] => {
      const mesh = addMesh(fill, material, capacity);
      mesh.castShadow = true;
      return [mesh, addMesh(outline, inkOutlineMat, capacity)];
    };
    const bothArms = MAX_INDIVIDUAL_FIGURES * 2;
    this.hats = createHatGeometries().map((hat) => addPart(hat, shadedMat));
    this.backpack = addPart(createBackpackGeometry(), shadedMat);
    this.arm = addPart(createArmGeometry(), bodyMat, bothArms);
    this.hand = addPart(createHandGeometry(), scarfMat, bothArms);
    this.densityMesh = addMesh(hexGeo, densityMat, MAX_CLUSTERS);
    this.densityMesh.castShadow = true;
    this.densityMesh.receiveShadow = true;
    this.densityOutlineMesh = addMesh(hexGeo, inkOutlineMat, MAX_CLUSTERS);
    this.group.add(...this.meshes);
  }

  /** Sets what stands at local coordinates. */
  setSurface(surfaceAt: (x: number, z: number) => Surface): void {
    this.surfaceAt = surfaceAt;
  }

  /**
   * Ingests a server snapshot and sets up smooth linear interpolation targets for the animation loop.
   */
  updateSnapshot({
    p: points,
    names,
    notes,
    me,
  }: Pick<PresenceSnapshot, 'p' | 'names' | 'notes' | 'me'>): void {
    const people = points.map(([lat, lng], idx) => {
      const { x, z } = latLonToLocal(lat, lng);
      const { height, buildingId } = this.surfaceAt(x, z);
      return {
        to: new THREE.Vector3(x, buildingId ? 0 : height, z),
        buildingId,
        isMe: idx === me,
        name: names?.[idx] ?? null,
        note: notes?.[idx] ?? null,
      };
    });

    this.clear();
    if (people.length > MAX_INDIVIDUAL_FIGURES) {
      this.people = [];
      this.renderDensityClusters(clusterByCell(people.map(({ to }) => to)));
      return;
    }

    // Nearest-neighbor matching to preserve identity/color and glide smoothly
    const unmatched = new Set(this.people);
    const noteIds = new Set(people.map(({ note }) => note?.id));
    this.people = people.map((person) => {
      const { to, isMe, name, note } = person;
      let match: TrackedPerson | null = null;
      let bestDist = MAX_MATCH_METERS;
      for (const prev of unmatched) {
        if (prev.isMe !== isMe || prev.name !== name) continue;
        // A note that is still shown tells its author from the people nearby.
        if (prev.note && prev.note.id !== note?.id && noteIds.has(prev.note.id))
          continue;
        const dist = Math.hypot(prev.position.x - to.x, prev.position.z - to.z);
        if (dist < bestDist) {
          bestDist = dist;
          match = prev;
        }
      }
      if (!match) {
        return {
          ...person,
          from: to,
          position: to.clone(),
          lerpT: 1,
          look: isMe ? this.myLook : this.nextLook++,
          yaw: Math.random() * Math.PI * 2,
          phase: Math.random() * Math.PI * 2,
          gait: 0,
          jumpedAt: -Infinity,
          greeting: createGreeting(this.elapsed),
        };
      }
      unmatched.delete(match);
      // The same target arrives again until the phone sends another position.
      if (match.to.equals(to)) return { ...match, ...person };
      return { ...match, ...person, from: match.position.clone(), lerpT: 0 };
    });
    this.update(0, this.elapsed);
  }

  private clear(): void {
    for (const mesh of this.meshes) mesh.count = 0;
  }

  private addInstance(
    mesh: THREE.InstancedMesh,
    matrix: THREE.Matrix4,
    color?: string
  ): void {
    const index = mesh.count++;
    mesh.setMatrixAt(index, matrix);
    mesh.instanceMatrix.needsUpdate = true;
    if (color) {
      mesh.setColorAt(index, this.color.set(color));
      mesh.instanceColor!.needsUpdate = true;
    }
  }

  private addPart(
    [fill, outline]: THREE.InstancedMesh[],
    matrix: THREE.Matrix4,
    color?: string
  ): void {
    this.addInstance(fill, matrix, color);
    this.addInstance(outline, matrix);
  }

  /** Adds an upright instance at a point of the map. */
  private addUpright(
    mesh: THREE.InstancedMesh,
    { x, y, z }: { x: number; y: number; z: number },
    width: number,
    height = width,
    color?: string
  ): void {
    this.dummy.position.set(x, y, z);
    this.dummy.rotation.set(0, 0, 0);
    this.dummy.scale.set(width, height, width);
    this.dummy.updateMatrix();
    this.addInstance(mesh, this.dummy.matrix, color);
  }

  private renderDensityClusters(clusters: DensityCluster[]): void {
    for (const { x, z, count } of clusters) {
      const radius = 5.5 + Math.min(7.5, count * 0.45);
      const height = 2.8 + Math.sqrt(count) * 2.4;
      const at = { x, y: this.surfaceAt(x, z).height + 0.12, z };
      let color = '#53d1b0';
      if (count >= 12) color = '#ff7058';
      else if (count >= 5) color = '#ffd166';
      this.addUpright(this.densityMesh, at, radius, height, color);
      this.addUpright(
        this.densityOutlineMesh,
        at,
        radius * 1.05,
        height * 1.03
      );
    }
  }

  getLabels(): PresenceLabel[] {
    return this.people
      .filter((p) => !p.buildingId && (p.isMe || p.name || p.note))
      .map((p) => ({
        look: p.look,
        name: personLabel(p),
        hasNote: p.note !== null,
        isMe: p.isMe,
        anchor: new THREE.Vector3(
          p.position.x,
          p.position.y + LABEL_HEIGHT * this.figureScale,
          p.position.z
        ),
      }));
  }

  getPeopleIndoors(): PersonIndoors[] {
    return this.people.flatMap((person) =>
      person.buildingId
        ? [{ ...toPerson(person), buildingId: person.buildingId }]
        : []
    );
  }

  getPerson(look: number): Person | null {
    const person = this.people.find((p) => p.look === look);
    return person ? toPerson(person) : null;
  }

  jump(look: number): void {
    const person = this.people.find((p) => p.look === look);
    if (person) person.jumpedAt = this.elapsed;
  }

  pickFigure(
    pointer: THREE.Vector2,
    camera: THREE.Camera,
    width: number,
    height: number
  ): { look: number; distance: number } | null {
    let nearest: { look: number; distance: number } | null = null;
    let nearestPx = Infinity;
    const toPixels = (point: THREE.Vector3): THREE.Vector3 => {
      point.project(camera);
      return point.set(
        (point.x * 0.5 + 0.5) * width,
        (-point.y * 0.5 + 0.5) * height,
        point.z
      );
    };
    for (const { look, note, name, isMe, position, buildingId } of this
      .people) {
      if (buildingId) continue;
      const feet = toPixels(position.clone());
      if (Math.abs(feet.z) > 1) continue;
      const top = position.clone();
      top.y += LABEL_HEIGHT * this.figureScale;
      const labelPx = note || name || isMe ? LABEL_REACH_PX : 0;
      toPixels(top).y -= labelPx;
      const body = new THREE.Line3(feet.setZ(0), top.setZ(0));
      const at = new THREE.Vector3(pointer.x, pointer.y, 0);
      const px = body
        .closestPointToPoint(at, true, new THREE.Vector3())
        .distanceTo(at);
      const radius = Math.max(
        MIN_PICK_RADIUS_PX,
        (body.distance() - labelPx) * 0.25
      );
      if (px > radius || px >= nearestPx) continue;
      nearestPx = px;
      nearest = { look, distance: camera.position.distanceTo(position) };
    }
    return nearest;
  }

  /** Enlarges the figures as the camera moves away so they stay visible. */
  setCameraDistance(meters: number): void {
    this.figureScale = Math.min(
      MAX_FIGURE_SCALE,
      Math.max(MIN_FIGURE_SCALE, meters / CAMERA_METERS_PER_SCALE_UNIT)
    );
  }

  /** Advances the glide, the cartoon hop and the greetings each frame. */
  update(dt: number, elapsedTime: number): void {
    this.elapsed = elapsedTime;
    if (this.people.length === 0) return;

    this.clear();
    updateGreetings(
      this.people.filter((p) => !p.buildingId),
      elapsedTime
    );
    for (const person of this.people) {
      const isMoving = this.advance(person, dt);
      if (!person.buildingId) this.drawFigure(person, isMoving, elapsedTime);
    }
  }

  /** Draws one still figure at the origin, facing +Z. */
  drawAlone(look: number, isMe: boolean): void {
    const origin = new THREE.Vector3();
    this.clear();
    this.drawFigure(
      {
        look,
        isMe,
        name: null,
        note: null,
        buildingId: null,
        from: origin,
        position: origin,
        to: origin,
        yaw: 0,
        lerpT: 1,
        phase: 0,
        gait: 0,
        jumpedAt: -Infinity,
        greeting: createGreeting(0),
      },
      false,
      0
    );
  }

  /** Moves and turns a person; returns whether they are walking. */
  private advance(p: TrackedPerson, dt: number): boolean {
    const { from, to, position, greeting } = p;
    const isMoving =
      p.lerpT < 1 && Math.hypot(to.x - from.x, to.z - from.z) > MIN_MOVE_METERS;
    if (p.lerpT < 1) {
      p.lerpT = Math.min(1, p.lerpT + dt / LERP_DURATION_SEC);
      position.lerpVectors(from, to, p.lerpT);
    }

    const facing = isMoving ? to : greeting.toward;
    if (facing) {
      const start = isMoving ? from : position;
      const yaw = Math.atan2(facing.x - start.x, facing.z - start.z);
      p.yaw += shortestAngleDiff(p.yaw, yaw) * Math.min(1, dt * 8);
    }
    p.gait += ((isMoving ? 1 : 0) - p.gait) * Math.min(1, dt * GAIT_BLEND_RATE);
    return isMoving;
  }

  private drawFigure(p: TrackedPerson, isMoving: boolean, time: number): void {
    const { figure, part, dummy, figureScale: scale } = this;
    const { look, gait, phase, position } = p;
    const breath = Math.sin(time * 2.4 + phase);
    const hopRate = HOP_RATE + (phase / (Math.PI * 2)) * HOP_RATE_VARIATION;
    const hopAngle = time * hopRate + phase;
    const sway = Math.sin(hopAngle) * gait;
    const hop = Math.abs(sway) * HOP_HEIGHT + (1 + breath) * 0.015 * (1 - gait);
    const stretch = 1 + Math.sin(hopAngle * 2) * HOP_STRETCH * gait;
    const width = scale / Math.sqrt(stretch);
    const airTime = Math.min(time - p.jumpedAt, JUMP_SECONDS);
    const jump = (JUMP_SPEED - (JUMP_GRAVITY / 2) * airTime) * airTime;
    const spin = Math.PI * 2 * (1 - (1 - airTime / JUMP_SECONDS) ** 2);

    // Every part hangs from this matrix, so the figure tilts as one piece.
    dummy.position.set(
      position.x,
      position.y + 0.08 + (hop + jump) * scale,
      position.z
    );
    dummy.rotation.set(0, p.yaw + spin, sway * HOP_TILT);
    dummy.scale.set(width, scale * stretch, width);
    dummy.updateMatrix();
    figure.copy(dummy.matrix);

    const color = p.isMe ? MY_COLOR : pick(PERSON_COLORS, look);
    this.addInstance(this.bodyMesh, figure, color);
    part.makeScale(1.12, 1.05, 1.12).premultiply(figure);
    this.addInstance(this.outlineBodyMesh, part);
    part.makeTranslation(0, SCARF_HEIGHT, 0).premultiply(figure);
    this.addInstance(this.scarfMesh, part);

    const nod = Math.sin(hopAngle - 0.45) * HEAD_NOD * gait;
    part.makeTranslation(0, HEAD_HEIGHT + nod, 0).premultiply(figure);
    this.addHead(part, look);

    if (look % NO_PACK_EVERY !== NO_PACK_EVERY - 1) {
      this.addPart(this.backpack, figure, pick(PACK_COLORS, look * 3));
    }

    for (const side of [1, -1]) {
      const isWaving = p.greeting.toward !== null && side === -1;
      let swing = isMoving ? sway * 0.7 * side : breath * 0.06;
      let raise = 0.32;
      if (isWaving) {
        swing = 0;
        raise = 2.5 + Math.sin(time * 11) * 0.32;
      }
      dummy.position.set(SHOULDER.x * side, SHOULDER.y, SHOULDER.z);
      dummy.rotation.set(swing, 0, raise * side);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      part.multiplyMatrices(figure, dummy.matrix);
      this.addPart(this.arm, part, color);
      this.addPart(this.hand, part);
    }

    const { x, y, z } = position;
    this.addUpright(this.shadowMesh, { x, y: y + 0.1, z }, scale);
  }

  /** Adds the head and its hat; the matrix is left at the head outline. */
  private addHead(matrix: THREE.Matrix4, look: number): void {
    this.addInstance(this.headMesh, matrix);
    const hatColor = pick(
      HAT_COLORS,
      look + Math.floor(look / this.hats.length)
    );
    this.addPart(this.hats[look % this.hats.length], matrix, hatColor);
    matrix.multiply(HEAD_OUTLINE);
    this.addInstance(this.outlineHeadMesh, matrix);
  }

  dispose(): void {
    for (const mesh of this.meshes) {
      mesh.dispose();
      mesh.geometry.dispose();
    }
    for (const material of this.ownedMaterials) material.dispose();
    this.faceTexture.dispose();
  }
}

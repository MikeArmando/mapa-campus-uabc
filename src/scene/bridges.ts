import * as THREE from 'three';
import { distanceToSegment, subdivide, type Pt2 } from './footprint';
import {
  createInkLines,
  createQuadGeometry,
  mergeParts,
  unpickable,
} from './geometry';
import type { GroundLane } from './ground';
import type { SceneMaterials } from './materials';

/** A bus, the tallest vehicle, passes below the deck. */
const DECK_HEIGHT = 6.6;
const DECK_THICKNESS = 0.9;
/** Distance from a bridge at which its approaches reach the ground. */
const APPROACH_METERS = 42;
/** Distance to the center line within which a deck stays level. */
const LEVEL_METERS = 4;
/** Curb beyond the asphalt, on each side. */
const EDGE_METERS = 0.75;
const PARAPET_HEIGHT = 0.9;
const PARAPET_WIDTH = 0.45;
const PILLAR_RADIUS = 0.8;
const PILLAR_CLEARANCE = 0.4;
const STEP_METERS = 1.5;

/** A bridge with the roads that continue from both of its ends. */
interface Span {
  lanes: GroundLane[];
  pts: Pt2[];
  /** Whether the bridge, not an approach, goes from each point to the next. */
  isDeck: boolean[];
  half: number;
}

const isSamePoint = (a: Pt2, b: Pt2): boolean =>
  Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.01;

function distanceToLine(x: number, z: number, pts: Pt2[]): number {
  return Math.min(
    ...pts.slice(1).map((p, i) => distanceToSegment(x, z, pts[i], p))
  );
}

function headingChange(a: Pt2, b: Pt2, c: Pt2): number {
  const turn =
    Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
  return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
}

/** The straightest road that starts or ends where the line ends. */
function findNext(pts: Pt2[], lanes: GroundLane[]) {
  const [before, end] = pts.slice(-2);
  return lanes
    .flatMap((lane) => [
      { lane, pts: lane.pts },
      { lane, pts: [...lane.pts].reverse() },
    ])
    .filter((next) => isSamePoint(next.pts[0], end))
    .map((next) => ({ ...next, turn: headingChange(before, end, next.pts[1]) }))
    .filter(({ turn }) => turn < Math.PI / 2)
    .sort((a, b) => a.turn - b.turn)[0];
}

/** Roads that rise over others: bridges, and their approaches down to the ground. */
export class Bridges {
  private readonly decks: GroundLane[];
  private readonly spans: Span[];

  constructor(private readonly lanes: GroundLane[]) {
    this.decks = lanes.filter(({ isBridge }) => isBridge);
    this.spans = this.decks.map((deck) => this.createSpan(deck));
  }

  isRaised(lane: GroundLane): boolean {
    return this.spans.some(({ lanes }) => lanes.includes(lane));
  }

  /** Height of the raised road at a point, or 0 on the ground. */
  heightAt(x: number, z: number): number {
    const isOnSpan = this.spans.some(
      ({ pts, half }) => distanceToLine(x, z, pts) <= half + EDGE_METERS
    );
    return isOnSpan ? this.slopeAt(x, z) : 0;
  }

  /** Same as `heightAt`, for points known to be on a raised road. */
  slopeAt(x: number, z: number): number {
    const distance = Math.min(
      ...this.decks.map(({ pts }) => distanceToLine(x, z, pts))
    );
    const descent = (distance - LEVEL_METERS) / APPROACH_METERS;
    return DECK_HEIGHT * (1 - THREE.MathUtils.smoothstep(descent, 0, 1));
  }

  createObjects(materials: SceneMaterials): THREE.Object3D[] {
    if (this.spans.length === 0) return [];
    const quads: number[][][] = [];
    const lines: number[] = [];
    for (const span of this.spans) this.addWalls(span, quads, lines);
    const pillars = this.spans.flatMap((span) => this.createPillars(span));
    const mesh = unpickable(
      new THREE.Mesh(
        mergeParts([createQuadGeometry(quads), ...pillars]),
        materials.bridgeMat
      )
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return [mesh, createInkLines(lines, materials.inkEdgeMat)];
  }

  private createSpan(deck: GroundLane): Span {
    const lanes = [deck];
    const extend = (start: Pt2[]): Pt2[] => {
      let pts = start;
      while (this.slopeAt(...pts[pts.length - 1]) > 0) {
        const next = findNext(pts, this.lanes);
        if (!next || lanes.includes(next.lane)) break;
        lanes.push(next.lane);
        pts = [...pts, ...next.pts.slice(1)];
      }
      return subdivide(pts.slice(start.length - 1), STEP_METERS);
    };
    const after = extend(deck.pts);
    const before = extend([...deck.pts].reverse()).reverse();
    const middle = subdivide(deck.pts, STEP_METERS);
    const pts = [...before.slice(0, -1), ...middle, ...after.slice(1)];
    const first = before.length - 1;
    const last = first + middle.length - 1;
    return {
      lanes,
      pts,
      isDeck: pts.map((_, i) => i >= first && i < last),
      half: deck.width / 2,
    };
  }

  /** Walls down to the ground, or to the underside of the deck, with parapets. */
  private addWalls(span: Span, quads: number[][][], lines: number[]): void {
    const { pts, isDeck, half } = span;
    const reach = half + EDGE_METERS;
    const others = this.spans.filter((other) => other !== span);
    const section = pts.map(([x, z], i) => {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const normal: Pt2 = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
      return [-1, 1].map((side) => {
        const at = (offset: number): Pt2 => [
          x + normal[0] * side * offset,
          z + normal[1] * side * offset,
        ];
        const outer = at(reach);
        const y = this.slopeAt(...outer);
        return {
          outer,
          inner: at(reach - PARAPET_WIDTH),
          y,
          top: y + Math.min(1, y) * PARAPET_HEIGHT,
          isInside: others.some(
            (other) =>
              distanceToLine(...outer, other.pts) <
              other.half + EDGE_METERS - 0.05
          ),
        };
      });
    });
    const point = ([x, z]: Pt2, y: number): number[] => [x, y, z];

    for (let i = 0; i < pts.length - 1; i++) {
      const [from, to] = [section[i], section[i + 1]];
      if (from[0].y <= 0 && to[0].y <= 0) continue;
      const bottom = (y: number): number =>
        isDeck[i] ? y - DECK_THICKNESS : 0;
      if (isDeck[i]) {
        quads.push([
          point(from[0].outer, bottom(from[0].y)),
          point(from[1].outer, bottom(from[1].y)),
          point(to[1].outer, bottom(to[1].y)),
          point(to[0].outer, bottom(to[0].y)),
        ]);
      }
      if (i > 0 && isDeck[i] !== isDeck[i - 1]) {
        const [left, right] = from;
        quads.push([
          point(left.outer, 0),
          point(right.outer, 0),
          point(right.outer, right.y),
          point(left.outer, left.y),
        ]);
      }
      for (const side of [0, 1]) {
        const [a, b] = [from[side], to[side]];
        if (a.isInside && b.isInside) continue;
        quads.push(
          [
            point(a.outer, bottom(a.y)),
            point(b.outer, bottom(b.y)),
            point(b.outer, b.top),
            point(a.outer, a.top),
          ],
          [
            point(a.outer, a.top),
            point(b.outer, b.top),
            point(b.inner, b.top),
            point(a.inner, a.top),
          ],
          [
            point(a.inner, a.top),
            point(b.inner, b.top),
            point(b.inner, b.y),
            point(a.inner, a.y),
          ]
        );
        lines.push(...point(a.outer, a.top), ...point(b.outer, b.top));
        lines.push(...point(a.inner, a.top), ...point(b.inner, b.top));
        if (isDeck[i]) {
          lines.push(
            ...point(a.outer, bottom(a.y)),
            ...point(b.outer, bottom(b.y))
          );
        }
      }
    }
  }

  /** One pillar in the middle of each gap between the roads below. */
  private createPillars({ pts, isDeck }: Span): THREE.BufferGeometry[] {
    const below = this.lanes.filter((lane) => !this.isRaised(lane));
    const isClear = ([x, z]: Pt2): boolean =>
      below.every(
        (lane) =>
          distanceToLine(x, z, lane.pts) >
          lane.width / 2 + PILLAR_RADIUS + PILLAR_CLEARANCE
      );
    const deck = subdivide(
      pts.filter((_, i) => isDeck[i]),
      0.5
    );
    const gaps: Pt2[][] = [[]];
    for (const p of deck) {
      if (isClear(p)) gaps[gaps.length - 1].push(p);
      else if (gaps[gaps.length - 1].length > 0) gaps.push([]);
    }
    // The first and the last gap end at the approaches, which hold the deck
    return gaps.slice(1, -1).map((gap) => {
      const [x, z] = gap[Math.floor(gap.length / 2)];
      const height = this.slopeAt(x, z) - DECK_THICKNESS;
      return new THREE.CylinderGeometry(
        PILLAR_RADIUS,
        PILLAR_RADIUS,
        height,
        12
      ).translate(x, height / 2, z);
    });
  }
}

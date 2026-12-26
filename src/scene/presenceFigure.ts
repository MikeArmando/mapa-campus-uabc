import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeParts, paintGeometry } from './geometry';

/** How much the parts grow to draw the ink outline around them. */
const OUTLINE = 0.035;
const ARM_LENGTH = 0.5;
/** Hats lean back so that they do not hide the face. */
const HAT_TILT = 0.26;

/** Builds a part, `grow` units thicker on every side. */
type Part = (grow: number) => THREE.BufferGeometry;

export interface OutlinedGeometry {
  fill: THREE.BufferGeometry;
  outline: THREE.BufferGeometry;
}

function outlined(part: Part): OutlinedGeometry {
  return { fill: part(0), outline: part(OUTLINE) };
}

/** Darkens a part, so that one color per figure still gives it contrast. */
function shaded(
  geo: THREE.BufferGeometry,
  shade: number
): THREE.BufferGeometry {
  return paintGeometry(geo, new THREE.Color().setScalar(shade));
}

function dome(radius: number, angle: number): THREE.BufferGeometry {
  return new THREE.SphereGeometry(radius, 20, 10, 0, Math.PI * 2, 0, angle);
}

const beanie: Part = (grow) =>
  mergeParts([
    shaded(dome(0.41 + grow, 1.2).scale(1, 1.12, 1), 0.85),
    shaded(
      new THREE.TorusGeometry(0.37, 0.065 + grow, 8, 20)
        .rotateX(Math.PI / 2)
        .translate(0, 0.17, 0),
      1
    ),
    shaded(
      new THREE.SphereGeometry(0.11 + grow, 12, 10).translate(0, 0.53, 0),
      1
    ),
  ]);

const cap: Part = (grow) =>
  mergeParts([
    shaded(dome(0.395 + grow, 1.25), 1),
    shaded(
      new THREE.CylinderGeometry(0.27 + grow, 0.27 + grow, 0.05 + grow * 2, 20)
        .scale(1, 1, 1.15)
        .rotateX(0.12)
        .translate(0, 0.15, 0.34),
      0.75
    ),
    shaded(
      new THREE.SphereGeometry(0.045 + grow, 12, 10).translate(0, 0.4, 0),
      0.75
    ),
  ]);

const bucketHat: Part = (grow) =>
  mergeParts([
    shaded(
      new THREE.CylinderGeometry(
        0.29 + grow,
        0.375 + grow,
        0.3 + grow * 2,
        20
      ).translate(0, 0.31, 0),
      1
    ),
    shaded(
      new THREE.CylinderGeometry(
        0.375 + grow,
        0.53 + grow,
        0.09 + grow * 2,
        20
      ).translate(0, 0.16, 0),
      0.8
    ),
  ]);

/** Hats relative to the center of the head. */
export function createHatGeometries(): OutlinedGeometry[] {
  return [beanie, cap, bucketHat].map((hat) =>
    outlined((grow) => hat(grow).rotateX(-HAT_TILT))
  );
}

function strap(side: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(
    [
      [0.17, 1.02, -0.36],
      [0.19, 1.19, -0.12],
      [0.2, 1.13, 0.16],
      [0.22, 0.88, 0.35],
      [0.27, 0.6, 0.39],
      [0.41, 0.42, 0.24],
      [0.45, 0.4, -0.1],
      [0.27, 0.46, -0.42],
    ].map(([x, y, z]) => new THREE.Vector3(x * side, y, z))
  );
  return new THREE.TubeGeometry(curve, 24, 0.04, 6);
}

function bagParts(grow: number): THREE.BufferGeometry[] {
  const g = grow * 2;
  return [
    shaded(
      new RoundedBoxGeometry(0.62 + g, 0.72 + g, 0.3 + g, 3, 0.13).translate(
        0,
        0.76,
        -0.54
      ),
      0.9
    ),
    shaded(
      new RoundedBoxGeometry(0.44 + g, 0.3 + g, 0.14 + g, 3, 0.06).translate(
        0,
        0.6,
        -0.72
      ),
      1
    ),
  ];
}

/** Backpack relative to the feet of the figure. The straps have no outline. */
export function createBackpackGeometry(): OutlinedGeometry {
  return {
    fill: mergeParts([
      ...bagParts(0),
      shaded(strap(1), 0.6),
      shaded(strap(-1), 0.6),
    ]),
    outline: mergeParts(bagParts(OUTLINE)),
  };
}

/** Arm hanging from the shoulder. */
export function createArmGeometry(): OutlinedGeometry {
  return outlined((grow) =>
    new THREE.CapsuleGeometry(0.095 + grow, ARM_LENGTH, 4, 10).translate(
      0,
      -ARM_LENGTH / 2,
      0
    )
  );
}

/** Hand at the end of the arm, relative to the shoulder. */
export function createHandGeometry(): OutlinedGeometry {
  return outlined((grow) =>
    new THREE.SphereGeometry(0.115 + grow, 12, 10).translate(
      0,
      -ARM_LENGTH - 0.08,
      0
    )
  );
}

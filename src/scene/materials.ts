import * as THREE from 'three';
import type { BuildingCategory } from '../types/campus';
import {
  createDioramaEarthTexture,
  createFacadeTexture,
  createFoliageTexture,
  createGrassTexture,
  createParkingTexture,
  createPathPaverTexture,
  createPitchTexture,
  createRoofTexture,
  createSidewalkTexture,
  createSoftCircleTexture,
  createWaterTexture,
  createWindowGlassTexture,
  type FacadeStyle,
} from './textures';

export const INK_HEX = '#261e35';

export interface CategoryStyleSpec {
  /** Wall colors; each building takes one, so a category is a family of hues. */
  walls: string[];
  roof: string;
  style: FacadeStyle;
}

/**
 * Distinct storybook color palette per UABC building category. Roofs carry the
 * category color because they are what the default view shows.
 */
export const CATEGORY_PALETTE: Record<BuildingCategory, CategoryStyleSpec> = {
  aulas: {
    walls: ['#ffc58f', '#ffd9ac', '#ffb38a', '#ffe3c2'],
    roof: '#f4703f',
    style: 'stucco',
  },
  laboratorios: {
    walls: ['#a9dcf5', '#bfe6f7', '#98cff0'],
    roof: '#3f97d6',
    style: 'panel',
  },
  administracion: {
    walls: ['#e98a78'],
    roof: '#a83c55',
    style: 'brick',
  },
  biblioteca: {
    walls: ['#ffe08a', '#ffe9a8'],
    roof: '#ffb81f',
    style: 'stucco',
  },
  cafeteria: {
    walls: ['#ffc2d3'],
    roof: '#f7709b',
    style: 'stucco',
  },
  deportivo: {
    walls: ['#a5ecc4'],
    roof: '#2fbf8a',
    style: 'panel',
  },
  otro: {
    walls: ['#d8c9ff', '#e4d9ff'],
    roof: '#9a7cf0',
    style: 'panel',
  },
};

/** Moves a surface in depth only; negative values draw it above its neighbors. */
function depthOffset(units: number, slopeFactor = units) {
  return {
    polygonOffset: true,
    polygonOffsetFactor: slopeFactor,
    polygonOffsetUnits: units,
  };
}

/** Pushes surfaces back so the ink lines on their edges stay whole. */
const BEHIND_INK_LINES = depthOffset(1);

/**
 * From far away, the depth buffer cannot tell the ground from the sea just above
 * it. With a slope factor of 1, the lip below covers the ground in a tilted view.
 */
const BEHIND_SEA = depthOffset(4, 0.25);

/**
 * Creates a crisp 1D NearestFilter DataTexture for Three.js MeshToonMaterial cel-shading.
 */
function createToonGradientMap(steps: number[]): THREE.DataTexture {
  const data = new Uint8Array(steps.length * 4);
  for (let i = 0; i < steps.length; i++) {
    const v = steps[i];
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, steps.length, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Contour whose thickness grows with the camera distance, so it keeps a similar
 * width on screen in the overview and up close. The geometry must provide the
 * outward direction as its normal.
 */
function createHullMaterial(
  color: string,
  widthPerMeter: number,
  maxWidth: number
): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  mat.customProgramCacheKey = () => `hull-${widthPerMeter}-${maxWidth}`;
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `vec4 inkWorld = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        inkWorld = instanceMatrix * inkWorld;
      #endif
      float inkDist = distance((modelMatrix * inkWorld).xyz, cameraPosition);
      vec3 transformed = position + normal * clamp(
        inkDist * ${widthPerMeter.toFixed(5)}, 0.1, ${maxWidth.toFixed(2)}
      );`
    );
  };
  return mat;
}

/** Roof and wall, in the group order of the building geometry. */
type BuildingMaterialPair = [THREE.MeshToonMaterial, THREE.MeshToonMaterial];

export interface MaterialsByState {
  normal: BuildingMaterialPair;
  selected: BuildingMaterialPair;
  destination: BuildingMaterialPair;
  highlighted: BuildingMaterialPair;
}

export type SceneMaterials = ReturnType<typeof createSceneMaterials>;

/** Creates the textures and materials that one CampusScene shares. */
export function createSceneMaterials(maxAnisotropy: number) {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(resource: T): T => {
    disposables.push(resource);
    return resource;
  };

  const toon3 = track(createToonGradientMap([120, 178, 232]));
  const toon4 = track(createToonGradientMap([112, 158, 202, 238]));
  const toon = (
    params: THREE.MeshToonMaterialParameters
  ): THREE.MeshToonMaterial =>
    track(new THREE.MeshToonMaterial({ gradientMap: toon3, ...params }));

  const pitchTex = track(createPitchTexture(maxAnisotropy));
  const waterTex = track(createWaterTexture(maxAnisotropy));
  const windowTex = track(createWindowGlassTexture(maxAnisotropy));

  // Buildings carry their colors in the vertices, so facades of the same style
  // share one texture and one material per state.
  const createStateMaterials = (texture: THREE.Texture) => {
    const map = track(texture);
    const create = (emissive: string, emissiveIntensity: number) =>
      toon({
        map,
        vertexColors: true,
        gradientMap: toon4,
        emissive,
        emissiveIntensity,
        ...BEHIND_INK_LINES,
      });
    return {
      normal: create('#000000', 0),
      selected: create('#ff4030', 0.32),
      // One flat color, so the category color does not tint it
      destination: toon({
        map,
        color: '#3f97d6',
        gradientMap: toon4,
        emissive: '#2f6fa8',
        emissiveIntensity: 0.35,
        ...BEHIND_INK_LINES,
      }),
      highlighted: create('#ffcf33', 0.12),
    };
  };
  const createCategoryMaterials = () => {
    const tileRoof = createStateMaterials(
      createRoofTexture('tile', maxAnisotropy)
    );
    const slabRoof = createStateMaterials(
      createRoofTexture('slab', maxAnisotropy)
    );
    const createStyle = (
      style: FacadeStyle,
      seed: number,
      roof: typeof tileRoof
    ): MaterialsByState => {
      const wall = createStateMaterials(
        createFacadeTexture(style, seed, maxAnisotropy)
      );
      return {
        normal: [roof.normal, wall.normal],
        selected: [roof.selected, wall.selected],
        destination: [roof.destination, wall.destination],
        highlighted: [roof.highlighted, wall.highlighted],
      };
    };
    const byStyle = {
      stucco: createStyle('stucco', 101, tileRoof),
      brick: createStyle('brick', 175, slabRoof),
      panel: createStyle('panel', 138, slabRoof),
    };
    const byCategory = {} as Record<BuildingCategory, MaterialsByState>;
    for (const cat of Object.keys(CATEGORY_PALETTE) as BuildingCategory[]) {
      byCategory[cat] = byStyle[CATEGORY_PALETTE[cat].style];
    }
    return byCategory;
  };

  return {
    toon3,
    inkOutlineMat: track(
      new THREE.MeshBasicMaterial({ color: INK_HEX, side: THREE.BackSide })
    ),
    inkEdgeMat: track(
      new THREE.LineBasicMaterial({
        color: INK_HEX,
        transparent: true,
        opacity: 0.78,
      })
    ),
    inkHullMat: track(createHullMaterial(INK_HEX, 0.001, 0.7)),
    selectedHullMat: track(createHullMaterial('#ff2e4d', 0.0048, 5)),
    destinationHullMat: track(createHullMaterial('#2f6fa8', 0.0075, 8)),
    highlightedHullMat: track(createHullMaterial('#ffe11a', 0.0036, 4)),
    // Softer ink lets surrounding buildings recede behind the campus
    contextEdgeMat: track(
      new THREE.LineBasicMaterial({
        color: '#7a6b86',
        transparent: true,
        opacity: 0.6,
      })
    ),

    sidewalkMat: toon({
      map: track(createSidewalkTexture(maxAnisotropy)),
      ...BEHIND_SEA,
    }),
    pathCreamMat: toon({
      map: track(createPathPaverTexture(maxAnisotropy)),
      ...depthOffset(-1),
    }),
    roadServiceMat: toon({ color: '#8d86a0', ...depthOffset(-3) }),
    roadStreetMat: toon({ color: '#655d7e', ...depthOffset(-4) }),
    roadHighwayMat: toon({ color: '#4b4466', ...depthOffset(-5) }),
    parkingMat: toon({ map: track(createParkingTexture(maxAnisotropy)) }),
    grassMat: toon({ map: track(createGrassTexture(maxAnisotropy)) }),
    pitchMat: toon({ map: pitchTex }),
    waterTex,
    waterMat: toon({ map: waterTex }),
    shoreMat: toon({ color: '#ffd98a' }),
    shallowMat: toon({
      color: '#7be6ea',
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      ...depthOffset(-1),
    }),
    earthMat: toon({ map: track(createDioramaEarthTexture(maxAnisotropy)) }),
    creamTrimMat: toon({ color: '#fff3db' }),
    tabletopMat: toon({ color: '#463854' }),
    brassPinMat: toon({ color: '#ffd166' }),
    bridgeMat: toon({
      color: '#e6d8c3',
      side: THREE.DoubleSide,
      ...BEHIND_INK_LINES,
    }),
    curbEdgeMat: toon({ color: '#fffaf0', ...depthOffset(-1) }),
    dashMat: toon({ color: '#fffaf0', ...depthOffset(-6) }),
    courtSurfaceMat: toon({ map: pitchTex }),
    contextMat: toon({ vertexColors: true, ...BEHIND_INK_LINES }),
    detailMat: toon({ vertexColors: true, ...BEHIND_INK_LINES }),
    windowGlassMat: toon({
      map: windowTex,
      emissive: '#ffb340',
      emissiveIntensity: 0,
    }),
    windowGlassDimMat: toon({ map: windowTex }),
    windowFrameMat: toon({ color: '#fff5e4' }),
    trunkMat: toon({ color: '#9c6849' }),
    foliageMat: toon({
      map: track(createFoliageTexture(maxAnisotropy)),
      vertexColors: true,
      gradientMap: toon4,
    }),
    lampPoleMat: toon({ color: '#3b3552' }),
    lampBulbMat: toon({
      color: '#fff6d1',
      emissive: '#ffbe55',
      emissiveIntensity: 0.25,
    }),
    lampPoolMat: track(
      new THREE.MeshBasicMaterial({
        map: track(
          createSoftCircleTexture(
            'rgba(255, 176, 72, 0.9)',
            'rgba(255, 140, 50, 0.0)',
            maxAnisotropy
          )
        ),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.0,
      })
    ),
    cloudMat: toon({ color: '#fffdf7' }),
    shadowMat: track(
      new THREE.MeshBasicMaterial({
        map: track(
          createSoftCircleTexture(
            'rgba(38, 30, 53, 0.36)',
            'rgba(38, 30, 53, 0.0)',
            maxAnisotropy
          )
        ),
        transparent: true,
        depthWrite: false,
      })
    ),
    categoryMaterials: createCategoryMaterials(),
    dispose() {
      disposables.forEach((resource) => resource.dispose());
    },
  };
}

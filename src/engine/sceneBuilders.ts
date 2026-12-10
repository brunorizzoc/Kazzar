import * as THREE from 'three';
import { ENEMY_DEFS } from '../data/enemies';
import { WEAPONS } from '../data/weapons';
import type { EnemyInstance, EnemyKind } from '../types/enemies';
import type { WeaponId } from '../types/weapons';
import type { EquipmentState } from '../types/inventory';
import type { BaseStationNode } from '../types/baseMode';
import type {
  BarrelObstacle,
  BuildingObstacle,
  CrateObstacle,
  FaunaInstance,
  FenceObstacle,
  FireSource,
  MissionObjectiveNode,
  Pickup,
  PoleObstacle,
  RockObstacle,
  SiloObstacle,
  TreeObstacle,
  VehicleObstacle,
  WorldData,
} from '../types/game';
import { createRng, getBuildingWalls } from './math';
import { getGroundWorldZ, getTerrainHeight } from './terrain';
import { buildOrganicTerrainMaps, type TextureLibrary } from './textures';
import { clearOccludableAssets, spawnAsset } from './assetSpawner';

export const WORLD_SCALE = 0.05; // 1 meter = 20 gameplay units

export interface BuildingRig {
  data: BuildingObstacle;
  roofGroup: THREE.Group;
  roofMaterials: THREE.MeshStandardMaterial[];
  frontMaterials: THREE.MeshStandardMaterial[];
}

export interface VehicleRig {
  data: VehicleObstacle;
  intactGroup: THREE.Group;
  wreckGroup: THREE.Group;
  emberMesh: THREE.Mesh;
}

export interface BarrelRig {
  data: BarrelObstacle;
  intactGroup: THREE.Group;
  wreckGroup: THREE.Mesh;
}

export interface FireRig {
  data: FireSource;
  light: THREE.PointLight;
  flames: THREE.Mesh[];
}

export interface TreeRig {
  group: THREE.Group;
  canopyGroup: THREE.Group;
  seed: number;
}

export interface CharacterRig {
  root: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  torso: THREE.Group;
  scale?: number;
  animState?: {
    crouch: number;
    fDot: number;
    sDot: number;
    moveBlend: number;
  };
  weaponPivot?: THREE.Group;
  weaponGroups?: Record<WeaponId, THREE.Group>;
  activeWeaponId?: WeaponId;
  muzzleFlash?: THREE.Mesh;
  muzzleLight?: THREE.PointLight;
  hitMaterials: THREE.MeshStandardMaterial[];
  baseEmissives: THREE.Color[];
  hpBarBg?: THREE.Mesh;
  hpBarFill?: THREE.Mesh;
  equipmentGroup?: THREE.Group;
  equippedGearSig?: string;
}

export interface WaterUniforms {
  uTime: { value: number };
  uRainIntensity: { value: number };
  uSnowAmount: { value: number };
}

export interface FaunaLegBone {
  bone: THREE.Object3D;
  baseQuat: THREE.Quaternion;
  localAxis: THREE.Vector3;
  phaseOffset: number;
  amp: number;
}

export interface FaunaRig {
  root: THREE.Group;
  modelGroup: THREE.Group;
  hitMaterials: THREE.MeshStandardMaterial[];
  baseEmissives: THREE.Color[];
  hpBarBg: THREE.Mesh;
  hpBarFill: THREE.Mesh;
  mixer?: THREE.AnimationMixer;
  idleAction?: THREE.AnimationAction;
  walkAction?: THREE.AnimationAction;
  runAction?: THREE.AnimationAction;
  activeClip?: 'idle' | 'walk' | 'run';
  legBones?: FaunaLegBone[];
  lastAnimTime?: number;
}

export interface FloatingProp {
  group: THREE.Group;
  baseY: number;
  seed: number;
}

export interface ObjectiveRig {
  data: MissionObjectiveNode;
  group: THREE.Group;
  meshGroup: THREE.Group;
  ringMat: THREE.MeshStandardMaterial;
  beaconMat: THREE.MeshStandardMaterial;
  pulseMesh?: THREE.Object3D;
  spinMesh?: THREE.Object3D;
  sacMaterials?: THREE.MeshStandardMaterial[];
  baseSacEmissives?: THREE.Color[];
}

export interface BaseStationRig {
  data: BaseStationNode;
  group: THREE.Group;
  ringMat: THREE.MeshStandardMaterial;
  beaconMat: THREE.MeshStandardMaterial;
  upgradePips: THREE.Mesh[];
  upgradeTierProps: THREE.Group[];
  spinMesh?: THREE.Object3D;
}

export interface BuiltWorldScene {
  root: THREE.Group;
  buildings: BuildingRig[];
  vehicles: VehicleRig[];
  barrels: BarrelRig[];
  fires: FireRig[];
  trees: TreeRig[];
  floatingProps: FloatingProp[];
  poleLights: Array<{ light: THREE.PointLight; seed: number }>;
  pickupMeshes: Map<number, THREE.Group>;
  enemyRigs: Map<number, CharacterRig>;
  faunaRigs: Map<number, FaunaRig>;
  objectiveRigs: Map<string, ObjectiveRig>;
  baseStationRigs: Map<string, BaseStationRig>;
  extractionBeacons: THREE.MeshStandardMaterial[];
  extractionRingMat: THREE.MeshStandardMaterial;
  extractionProgressRing: THREE.Mesh;
  terrainMat: THREE.MeshStandardMaterial;
  tufts: THREE.InstancedMesh;
  fenceDebugGroup: THREE.Group;
  waterUniforms: WaterUniforms;
  registerDisposable: <T extends { dispose: () => void }>(item: T) => T;
  dispose: () => void;
}

function makeDisplacedGeo(
  baseGeo: THREE.BufferGeometry,
  seed: number,
  amp: number,
): THREE.BufferGeometry {
  const pos = baseGeo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n =
      Math.sin(v.x * 3.7 + seed) *
      Math.cos(v.y * 4.3 + seed * 1.3) *
      Math.sin(v.z * 3.1 + seed * 0.7);
    const scale = 1 + n * amp;
    v.multiplyScalar(scale);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  baseGeo.computeVertexNormals();
  return baseGeo;
}

function createCorrugatedRoofGeometry(width: number, depth: number, thickness: number): THREE.BufferGeometry {
  const segX = 28;
  const geo = new THREE.BoxGeometry(width, thickness, depth, segX, 1, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const rib = Math.sin(x * 16) * 0.045;
    pos.setY(i, y + rib);
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildWeaponMesh(
  weaponId: WeaponId,
  scale = 1,
  castShadow = true,
): THREE.Group {
  const s = scale;
  const group = new THREE.Group();

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x3b4149,
    roughness: 0.32,
    metalness: 0.84,
    envMapIntensity: 0.95,
  });
  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x20242a,
    roughness: 0.4,
    metalness: 0.78,
    envMapIntensity: 0.75,
  });
  const polymerMat = new THREE.MeshStandardMaterial({
    color: 0x2a2d27,
    roughness: 0.78,
    metalness: 0.1,
    envMapIntensity: 0.35,
  });
  const woodPumpMat = new THREE.MeshStandardMaterial({
    color: 0x62432c,
    roughness: 0.7,
    metalness: 0.06,
    envMapIntensity: 0.35,
  });
  const brassAccentMat = new THREE.MeshStandardMaterial({
    color: 0xc8a44b,
    roughness: 0.34,
    metalness: 0.85,
    envMapIntensity: 0.85,
  });
  const opticLensMat = new THREE.MeshStandardMaterial({
    color: 0x326a78,
    emissive: 0x348292,
    emissiveIntensity: 0.65,
    roughness: 0.16,
    metalness: 0.55,
  });

  const addPart = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x * s, y * s, z * s);
    m.rotation.set(rx, ry, rz);
    m.castShadow = castShadow;
    group.add(m);
    return m;
  };

  if (weaponId === 'pistola_k9') {
    // 1. Pistola K-9 (compact 9mm service pistol)
    addPart(new THREE.BoxGeometry(0.11 * s, 0.165 * s, 0.056 * s), polymerMat, 0.04, -0.055, 0, 0, 0, 0.24);
    addPart(new THREE.BoxGeometry(0.08 * s, 0.025 * s, 0.06 * s), brassAccentMat, 0.02, -0.132, 0, 0, 0, 0.24);
    addPart(new THREE.BoxGeometry(0.31 * s, 0.072 * s, 0.062 * s), steelMat, 0.145, 0.032, 0);
    addPart(new THREE.BoxGeometry(0.19 * s, 0.032 * s, 0.048 * s), darkSteelMat, 0.175, -0.014, 0);
    addPart(new THREE.BoxGeometry(0.07 * s, 0.042 * s, 0.022 * s), darkSteelMat, 0.11, -0.04, 0);
    addPart(new THREE.CylinderGeometry(0.018 * s, 0.018 * s, 0.065 * s, 10), darkSteelMat, 0.315, 0.032, 0, 0, 0, Math.PI / 2);
    addPart(new THREE.BoxGeometry(0.025 * s, 0.022 * s, 0.02 * s), brassAccentMat, 0.27, 0.074, 0);
    addPart(new THREE.BoxGeometry(0.022 * s, 0.02 * s, 0.038 * s), darkSteelMat, 0.01, 0.074, 0);
  } else if (weaponId === 'escopeta_tatica') {
    // 2. Escopeta M-4 (heavy pump tactical 12g shotgun)
    addPart(new THREE.BoxGeometry(0.29 * s, 0.112 * s, 0.068 * s), polymerMat, -0.145, -0.016, 0, 0, 0, 0.08);
    addPart(new THREE.BoxGeometry(0.03 * s, 0.125 * s, 0.072 * s), darkSteelMat, -0.285, -0.028, 0, 0, 0, 0.08);
    addPart(new THREE.BoxGeometry(0.092 * s, 0.145 * s, 0.056 * s), polymerMat, 0.0, -0.055, 0, 0, 0, 0.25);
    addPart(new THREE.BoxGeometry(0.27 * s, 0.106 * s, 0.084 * s), darkSteelMat, 0.11, 0.022, 0);
    addPart(new THREE.BoxGeometry(0.08 * s, 0.045 * s, 0.088 * s), steelMat, 0.14, 0.036, 0);
    addPart(new THREE.CylinderGeometry(0.026 * s, 0.026 * s, 0.57 * s, 12), steelMat, 0.495, 0.048, 0, 0, 0, Math.PI / 2);
    addPart(new THREE.CylinderGeometry(0.021 * s, 0.021 * s, 0.47 * s, 10), darkSteelMat, 0.445, 0.004, 0, 0, 0, Math.PI / 2);
    addPart(new THREE.BoxGeometry(0.22 * s, 0.068 * s, 0.08 * s), woodPumpMat, 0.4, 0.002, 0);
    addPart(new THREE.BoxGeometry(0.05 * s, 0.028 * s, 0.036 * s), steelMat, 0.18, 0.082, 0);
    addPart(new THREE.BoxGeometry(0.02 * s, 0.022 * s, 0.02 * s), brassAccentMat, 0.75, 0.078, 0);
  } else if (weaponId === 'rifle_assalto') {
    // 3. Carabina VX (modular automatic 5.56 assault carbine)
    addPart(new THREE.BoxGeometry(0.25 * s, 0.118 * s, 0.062 * s), polymerMat, -0.135, 0.002, 0);
    addPart(new THREE.BoxGeometry(0.03 * s, 0.13 * s, 0.068 * s), darkSteelMat, -0.255, 0.0, 0);
    addPart(new THREE.BoxGeometry(0.086 * s, 0.145 * s, 0.056 * s), polymerMat, 0.03, -0.06, 0, 0, 0, 0.24);
    addPart(new THREE.BoxGeometry(0.275 * s, 0.112 * s, 0.08 * s), darkSteelMat, 0.1, 0.022, 0);
    addPart(new THREE.BoxGeometry(0.32 * s, 0.018 * s, 0.048 * s), steelMat, 0.22, 0.082, 0);
    addPart(new THREE.BoxGeometry(0.094 * s, 0.23 * s, 0.052 * s), darkSteelMat, 0.175, -0.11, 0, 0, 0, -0.17);
    addPart(new THREE.BoxGeometry(0.29 * s, 0.086 * s, 0.076 * s), polymerMat, 0.365, 0.026, 0);
    addPart(new THREE.CylinderGeometry(0.021 * s, 0.023 * s, 0.27 * s, 10), steelMat, 0.605, 0.028, 0, 0, 0, Math.PI / 2);
    addPart(new THREE.CylinderGeometry(0.028 * s, 0.026 * s, 0.065 * s, 10), darkSteelMat, 0.755, 0.028, 0, 0, 0, Math.PI / 2);
    addPart(new THREE.BoxGeometry(0.115 * s, 0.064 * s, 0.062 * s), darkSteelMat, 0.13, 0.114, 0);
    addPart(new THREE.BoxGeometry(0.026 * s, 0.042 * s, 0.044 * s), opticLensMat, 0.185, 0.116, 0);
    addPart(new THREE.BoxGeometry(0.026 * s, 0.042 * s, 0.044 * s), opticLensMat, 0.075, 0.116, 0);
  } else {
    // 4. Sniper SR-7 (long-barrel precision 7.62 bolt-action rifle)
    addPart(new THREE.BoxGeometry(0.32 * s, 0.115 * s, 0.062 * s), polymerMat, -0.175, -0.004, 0);
    addPart(new THREE.BoxGeometry(0.08 * s, 0.036 * s, 0.064 * s), darkSteelMat, -0.16, 0.066, 0);
    addPart(new THREE.BoxGeometry(0.03 * s, 0.132 * s, 0.068 * s), darkSteelMat, -0.335, -0.008, 0);
    addPart(new THREE.BoxGeometry(0.086 * s, 0.145 * s, 0.054 * s), polymerMat, 0.03, -0.062, 0, 0, 0, 0.24);
    addPart(new THREE.BoxGeometry(0.32 * s, 0.098 * s, 0.076 * s), darkSteelMat, 0.13, 0.022, 0);
    addPart(new THREE.BoxGeometry(0.11 * s, 0.145 * s, 0.048 * s), darkSteelMat, 0.19, -0.082, 0, 0, 0, -0.08);
    addPart(new THREE.BoxGeometry(0.36 * s, 0.072 * s, 0.072 * s), polymerMat, 0.44, 0.016, 0);
    addPart(new THREE.CylinderGeometry(0.022 * s, 0.025 * s, 0.56 * s, 10), steelMat, 0.72, 0.028, 0, 0, 0, Math.PI / 2);
    addPart(new THREE.CylinderGeometry(0.032 * s, 0.028 * s, 0.095 * s, 10), darkSteelMat, 1.01, 0.028, 0, 0, 0, Math.PI / 2);
    addPart(new THREE.CylinderGeometry(0.012 * s, 0.012 * s, 0.22 * s, 6), darkSteelMat, 0.52, -0.032, -0.042, 0, 0, Math.PI / 2);
    addPart(new THREE.CylinderGeometry(0.012 * s, 0.012 * s, 0.22 * s, 6), darkSteelMat, 0.52, -0.032, 0.042, 0, 0, Math.PI / 2);
    addPart(new THREE.BoxGeometry(0.032 * s, 0.044 * s, 0.044 * s), darkSteelMat, 0.09, 0.09, 0);
    addPart(new THREE.BoxGeometry(0.032 * s, 0.044 * s, 0.044 * s), darkSteelMat, 0.23, 0.09, 0);
    addPart(new THREE.CylinderGeometry(0.034 * s, 0.032 * s, 0.32 * s, 10), darkSteelMat, 0.16, 0.125, 0, 0, 0, Math.PI / 2);
    addPart(new THREE.CylinderGeometry(0.042 * s, 0.034 * s, 0.075 * s, 10), darkSteelMat, 0.34, 0.125, 0, 0, 0, Math.PI / 2);
    addPart(new THREE.CylinderGeometry(0.038 * s, 0.038 * s, 0.012 * s, 10), opticLensMat, 0.38, 0.125, 0, 0, 0, Math.PI / 2);
    addPart(new THREE.CylinderGeometry(0.03 * s, 0.03 * s, 0.012 * s, 10), opticLensMat, 0.0, 0.125, 0, 0, 0, Math.PI / 2);
  }

  return group;
}

export function buildCharacterRig(
  opts: {
    scale: number;
    palette: {
      skin: [number, number, number];
      top: [number, number, number];
      legs: [number, number, number];
      hat?: [number, number, number];
      accent?: [number, number, number];
    };
    hasWeapon: boolean;
    isPlayer: boolean;
    isTank: boolean;
    enemyKind?: EnemyKind;
    variantSeed?: number;
  },
): CharacterRig {
  const root = new THREE.Group();
  const s = opts.scale;
  const kind = opts.enemyKind;
  const hitMaterials: THREE.MeshStandardMaterial[] = [];
  const baseEmissives: THREE.Color[] = [];

  const vRng =
    !opts.isPlayer && opts.variantSeed !== undefined
      ? createRng(opts.variantSeed * 7919 + 17)
      : null;
  const varyRgb = (rgb: [number, number, number], spread = 32): [number, number, number] => {
    if (!vRng) return rgb;
    const shift = Math.round((vRng() - 0.5) * spread);
    const tint = Math.round((vRng() - 0.5) * (spread * 0.55));
    return [
      Math.max(12, Math.min(245, rgb[0] + shift + tint)),
      Math.max(12, Math.min(245, rgb[1] + shift)),
      Math.max(12, Math.min(245, rgb[2] + shift - tint)),
    ];
  };

  const mkMat = (
    rgb: [number, number, number],
    roughness = 0.88,
    metalness = 0.04,
    emissiveHex = 0x000000,
    emissiveIntensity = 0,
  ) => {
    const c = new THREE.Color().setRGB(
      rgb[0] / 255,
      rgb[1] / 255,
      rgb[2] / 255,
      THREE.SRGBColorSpace,
    );
    c.multiplyScalar(0.78);
    const m = new THREE.MeshStandardMaterial({
      color: c,
      roughness: Math.max(0.84, roughness),
      metalness,
      envMapIntensity: 0.25,
      emissive: new THREE.Color(emissiveHex),
      emissiveIntensity,
    });
    hitMaterials.push(m);
    baseEmissives.push(m.emissive.clone());
    return m;
  };

  const legMat = mkMat(varyRgb(opts.palette.legs, 36), 0.9, 0.02);
  const bootMat = mkMat([34, 32, 30], 0.86, 0.08);
  const topMat = mkMat(varyRgb(opts.palette.top, 44), 0.9, 0.03);
  const skinMat = mkMat(varyRgb(opts.palette.skin, 28), 0.86, 0.01);

  // Soft contact shadow decal under feet
  const shadowDecal = new THREE.Mesh(
    new THREE.CircleGeometry(0.55 * s, 16),
    new THREE.MeshBasicMaterial({
      color: 0x050704,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  shadowDecal.rotation.x = -Math.PI / 2;
  shadowDecal.position.y = 0.02;
  root.add(shadowDecal);

  // Articulated hip + knee legs so walking, backpedaling and crouching bend naturally
  const makeLeg = (offsetZ: number) => {
    const hip = new THREE.Group();
    hip.position.set(0, 0.62 * s, offsetZ * s);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.125 * s, 0.22 * s, 4, 8), legMat);
    thigh.position.y = -0.15 * s;
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.name = 'knee_pivot';
    knee.position.set(0, -0.30 * s, 0);
    hip.add(knee);

    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.19 * s, 0.24 * s, 0.19 * s), legMat);
    shin.position.y = -0.12 * s;
    shin.castShadow = true;
    knee.add(shin);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.27 * s, 0.14 * s, 0.20 * s), bootMat);
    boot.position.set(0.05 * s, -0.25 * s, 0);
    boot.castShadow = true;
    knee.add(boot);

    root.add(hip);
    return { hip, knee };
  };
  const leftLegBuilt = makeLeg(-0.18);
  const rightLegBuilt = makeLeg(0.18);
  const leftLeg = leftLegBuilt.hip;
  const rightLeg = rightLegBuilt.hip;
  const leftKnee = leftLegBuilt.knee;
  const rightKnee = rightLegBuilt.knee;

  // Upper body group (faces +X when ang === 0)
  const torso = new THREE.Group();
  torso.position.y = 0.64 * s;
  root.add(torso);

  const chestWScale = vRng ? 0.94 + vRng() * 0.14 : 1;
  const chestHScale = vRng ? 0.96 + vRng() * 0.10 : 1;
  const chest = new THREE.Mesh(
    new THREE.BoxGeometry(0.42 * s * chestWScale, 0.62 * s * chestHScale, 0.64 * s * chestWScale),
    topMat,
  );
  chest.position.y = 0.32 * s;
  chest.castShadow = true;
  chest.receiveShadow = true;
  torso.add(chest);

  if (opts.isPlayer) {
    const vestMat = mkMat([68, 86, 76], 0.72, 0.14);
    const vest = new THREE.Mesh(
      new THREE.BoxGeometry(0.47 * s, 0.44 * s, 0.66 * s),
      vestMat,
    );
    vest.position.set(0.02 * s, 0.34 * s, 0);
    vest.castShadow = true;
    torso.add(vest);

    const pack = new THREE.Mesh(
      new THREE.BoxGeometry(0.24 * s, 0.46 * s, 0.46 * s),
      mkMat([76, 68, 52], 0.88, 0.04),
    );
    pack.position.set(-0.28 * s, 0.34 * s, 0);
    pack.castShadow = true;
    torso.add(pack);
  } else {
    const vIdx = opts.variantSeed !== undefined ? Math.abs(opts.variantSeed) : 0;

    if (kind === 'runner') {
      chest.rotation.z = -0.34;
      const spineMat = mkMat(opts.palette.accent ?? [176, 48, 36], 0.48, 0.06, 0x8a1c14, 0.35);
      const spine = new THREE.Mesh(new THREE.BoxGeometry(0.16 * s, 0.48 * s, 0.14 * s), spineMat);
      spine.position.set(-0.22 * s, 0.36 * s, 0);
      spine.rotation.z = -0.34;
      spine.castShadow = true;
      torso.add(spine);
    } else if (kind === 'bloater') {
      chest.visible = false;
      const bellyMat = mkMat(opts.palette.top, 0.62, 0.04);
      const belly = new THREE.Mesh(new THREE.SphereGeometry(0.46 * s, 10, 8), bellyMat);
      belly.scale.set(1.22, 1.02, 1.24);
      belly.position.set(0.05 * s, 0.34 * s, 0);
      belly.castShadow = true;
      belly.receiveShadow = true;
      torso.add(belly);

      const pustuleMat = new THREE.MeshStandardMaterial({
        color: 0x8cf03c,
        emissive: 0x56c828,
        emissiveIntensity: 1.3,
        roughness: 0.35,
      });
      hitMaterials.push(pustuleMat);
      baseEmissives.push(pustuleMat.emissive.clone());
      const spots: Array<[number, number, number, number]> = [
        [0.42, 0.42, 0.2, 0.12],
        [0.44, 0.25, -0.22, 0.14],
        [-0.36, 0.44, 0.24, 0.15],
        [0.12, 0.52, -0.42, 0.12],
      ];
      for (const [px, py, pz, pr] of spots) {
        const sac = new THREE.Mesh(new THREE.SphereGeometry(pr * s, 7, 6), pustuleMat);
        sac.position.set(px * s, py * s, pz * s);
        torso.add(sac);
      }
    } else if (kind === 'shield') {
      const armorVest = new THREE.Mesh(
        new THREE.BoxGeometry(0.48 * s, 0.56 * s, 0.68 * s),
        mkMat([56, 62, 68], 0.65, 0.42),
      );
      armorVest.position.set(0.02 * s, 0.34 * s, 0);
      armorVest.castShadow = true;
      torso.add(armorVest);

      const shieldSteelMat = new THREE.MeshStandardMaterial({
        color: 0x2c333b,
        roughness: 0.45,
        metalness: 0.72,
      });
      hitMaterials.push(shieldSteelMat);
      baseEmissives.push(shieldSteelMat.emissive.clone());
      const shield = new THREE.Mesh(
        new THREE.BoxGeometry(0.14 * s, 1.15 * s, 0.88 * s),
        shieldSteelMat,
      );
      shield.position.set(0.44 * s, 0.36 * s, 0);
      shield.castShadow = true;
      shield.receiveShadow = true;
      torso.add(shield);

      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(0.16 * s, 0.14 * s, 0.86 * s),
        mkMat([220, 168, 46], 0.7, 0.12),
      );
      stripe.position.set(0.44 * s, 0.14 * s, 0);
      torso.add(stripe);

      const slit = new THREE.Mesh(
        new THREE.BoxGeometry(0.16 * s, 0.1 * s, 0.42 * s),
        new THREE.MeshBasicMaterial({ color: 0x0f1418 }),
      );
      slit.position.set(0.44 * s, 0.68 * s, 0);
      torso.add(slit);
    } else if (kind === 'sniper') {
      const cloakMat = mkMat([42, 48, 42], 0.92, 0.04);
      const cloak = new THREE.Mesh(
        new THREE.BoxGeometry(0.48 * s, 0.66 * s, 0.68 * s),
        cloakMat,
      );
      cloak.position.set(-0.04 * s, 0.32 * s, 0);
      cloak.castShadow = true;
      torso.add(cloak);
    } else if (kind === 'boss_alfa' || kind === 'boss_beta' || kind === 'boss_omega' || kind === 'boss_nemesis') {
      const bossColor =
        kind === 'boss_beta'
          ? 0x5ee6ff
          : kind === 'boss_omega'
            ? 0xf0a030
            : kind === 'boss_nemesis'
              ? 0x9c46ff
              : 0xd8362a;
      const coreMat = new THREE.MeshStandardMaterial({
        color: bossColor,
        emissive: bossColor,
        emissiveIntensity: 1.4,
        roughness: 0.35,
      });
      hitMaterials.push(coreMat);
      baseEmissives.push(coreMat.emissive.clone());

      for (const sz of [-0.38, 0.38]) {
        const pauldron = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.24 * s, 0),
          mkMat(opts.palette.accent ?? [140, 50, 40], 0.5, 0.25),
        );
        pauldron.position.set(0, 0.58 * s, sz * s);
        pauldron.castShadow = true;
        torso.add(pauldron);
      }
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.16 * s, 0), coreMat);
      core.position.set(0.22 * s, 0.42 * s, 0);
      torso.add(core);
    } else if (opts.isTank && opts.palette.accent) {
      const growthMat = mkMat(varyRgb(opts.palette.accent, 34), 0.45, 0.08);
      const hump = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28 * s, 1), growthMat);
      hump.position.set(-0.08 * s, 0.54 * s, (vIdx % 2 === 0 ? -0.22 : 0.22) * s);
      hump.castShadow = true;
      torso.add(hump);
    } else if (vRng) {
      const gearMat = mkMat(varyRgb([62, 58, 50], 26), 0.82, 0.1);
      if (vIdx % 3 === 0) {
        const pack = new THREE.Mesh(new THREE.BoxGeometry(0.2 * s, 0.38 * s, 0.38 * s), gearMat);
        pack.position.set(-0.26 * s, 0.34 * s, 0);
        pack.castShadow = true;
        torso.add(pack);
      } else if (vIdx % 3 === 1) {
        const chestRig = new THREE.Mesh(new THREE.BoxGeometry(0.46 * s, 0.28 * s, 0.66 * s), gearMat);
        chestRig.position.set(0.02 * s, 0.36 * s, 0);
        chestRig.castShadow = true;
        torso.add(chestRig);
      } else {
        const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.28 * s, 0.22 * s, 0.26 * s), gearMat);
        pauldron.position.set(0, 0.56 * s, (vIdx % 2 === 0 ? -0.34 : 0.34) * s);
        pauldron.castShadow = true;
        torso.add(pauldron);
      }
    }
  }

  // Head + Helmet/Cap
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22 * s, 10, 8), skinMat);
  head.position.set(kind === 'runner' ? 0.14 * s : 0.03 * s, kind === 'runner' ? 0.76 * s : 0.82 * s, 0);
  head.castShadow = true;
  torso.add(head);

  const headVariant = !opts.isPlayer && opts.variantSeed !== undefined ? Math.abs(opts.variantSeed) % 4 : -1;
  if (kind === 'sniper') {
    const hoodMat = mkMat(opts.palette.hat ?? [44, 52, 42], 0.9, 0.05);
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.255 * s, 10, 8), hoodMat);
    hood.position.set(0.01 * s, 0.84 * s, 0);
    hood.castShadow = true;
    torso.add(hood);
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.1 * s, 0.065 * s, 0.2 * s),
      new THREE.MeshStandardMaterial({
        color: 0xff2238,
        emissive: 0xff2238,
        emissiveIntensity: 1.9,
        roughness: 0.2,
      }),
    );
    visor.position.set(0.23 * s, 0.83 * s, 0);
    torso.add(visor);
  } else if (opts.palette.hat || headVariant === 1 || headVariant === 2) {
    const hatBase: [number, number, number] = opts.palette.hat ?? [68, 72, 62];
    const hatMat = mkMat(varyRgb(hatBase, 34), 0.62, 0.18);
    if (headVariant === 2) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * s, 0.23 * s, 0.14 * s, 10), hatMat);
      cap.position.set(0.02 * s, 0.94 * s, 0);
      cap.castShadow = true;
      torso.add(cap);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.18 * s, 0.03 * s, 0.26 * s), hatMat);
      visor.position.set(0.2 * s, 0.88 * s, 0);
      torso.add(visor);
    } else if (headVariant !== 3) {
      const helmet = new THREE.Mesh(
        new THREE.SphereGeometry(0.245 * s, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.58),
        hatMat,
      );
      helmet.position.set(0.02 * s, 0.85 * s, 0);
      helmet.castShadow = true;
      torso.add(helmet);
    }
  }
  if (headVariant === 3 && kind !== 'sniper') {
    const collarMat = mkMat(varyRgb([96, 62, 52], 30), 0.88, 0.04);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.22 * s, 0.07 * s, 6, 10), collarMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0.01 * s, 0.64 * s, 0);
    torso.add(collar);
  }

  if (!opts.isPlayer && kind !== 'sniper') {
    const eyeCol =
      kind === 'boss_beta'
        ? 0x5ee6ff
        : kind === 'boss_nemesis'
          ? 0xc05aff
          : kind === 'bloater'
            ? 0x8ef038
            : opts.isTank || kind === 'runner'
              ? 0xff4b2b
              : 0xdcb448;
    const eyeMat = new THREE.MeshStandardMaterial({
      color: eyeCol,
      emissive: eyeCol,
      emissiveIntensity: 1.8,
      roughness: 0.2,
    });
    for (const ez of [-0.075, 0.075]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032 * s, 6, 6), eyeMat);
      eye.position.set((kind === 'runner' ? 0.32 : 0.22) * s, (kind === 'runner' ? 0.77 : 0.83) * s, ez * s);
      torso.add(eye);
    }
  }

  // Arms & Weapon
  let weaponPivot: THREE.Group | undefined;
  let weaponGroups: Record<WeaponId, THREE.Group> | undefined;
  let muzzleFlash: THREE.Mesh | undefined;
  let muzzleLight: THREE.PointLight | undefined;

  if (opts.hasWeapon) {
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.46 * s, 0.16 * s, 0.16 * s), skinMat);
    armL.position.set(0.28 * s, 0.44 * s, -0.34 * s);
    armL.rotation.y = -0.32;
    armL.castShadow = true;
    torso.add(armL);

    const armR = new THREE.Mesh(new THREE.BoxGeometry(0.46 * s, 0.16 * s, 0.16 * s), skinMat);
    armR.position.set(0.3 * s, 0.42 * s, 0.32 * s);
    armR.rotation.y = 0.28;
    armR.castShadow = true;
    torso.add(armR);

    weaponPivot = new THREE.Group();
    weaponPivot.position.set(0.34 * s, 0.43 * s, 0.04 * s);
    torso.add(weaponPivot);

    const pistolGroup = buildWeaponMesh('pistola_k9', s, true);
    const shotgunGroup = buildWeaponMesh('escopeta_tatica', s, true);
    const rifleGroup = buildWeaponMesh('rifle_assalto', s, true);
    const sniperGroup = buildWeaponMesh('sniper_tatica', s, true);

    if (opts.isPlayer) {
      weaponGroups = {
        pistola_k9: pistolGroup,
        escopeta_tatica: shotgunGroup,
        rifle_assalto: rifleGroup,
        sniper_tatica: sniperGroup,
      };
      pistolGroup.visible = true;
      shotgunGroup.visible = false;
      rifleGroup.visible = false;
      sniperGroup.visible = false;
      weaponPivot.add(pistolGroup, shotgunGroup, rifleGroup, sniperGroup);

      const flashMat = new THREE.MeshBasicMaterial({
        color: 0xffe48a,
        transparent: true,
        opacity: 0.95,
      });
      muzzleFlash = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), flashMat);
      muzzleFlash.scale.set(1.55, 0.85, 0.85);
      muzzleFlash.position.set(WEAPONS.pistola_k9.muzzleOffsetX, 0.45, 0.04);
      muzzleFlash.visible = false;
      torso.add(muzzleFlash);

      muzzleLight = new THREE.PointLight(0xffb84d, 0, 12, 2);
      muzzleLight.position.set(WEAPONS.pistola_k9.muzzleOffsetX + 0.06, 0.55, 0.04);
      torso.add(muzzleLight);
    } else if (kind === 'sniper') {
      weaponPivot.add(sniperGroup);
    } else {
      // Armed enemies carry a visible carbine/shotgun scaled to their body
      weaponPivot.add(opts.isTank ? shotgunGroup : rifleGroup);
    }
  } else {
    // Outstretched infected arms (+ bloodstained claws on runners)
    const clawMat =
      kind === 'runner'
        ? new THREE.MeshStandardMaterial({
            color: 0xb0281e,
            emissive: 0x6a140c,
            emissiveIntensity: 0.65,
            roughness: 0.4,
          })
        : null;
    for (const az of [-0.34, 0.34]) {
      const arm = new THREE.Mesh(
        new THREE.BoxGeometry((kind === 'runner' ? 0.64 : 0.54) * s, 0.16 * s, 0.16 * s),
        skinMat,
      );
      arm.position.set((kind === 'runner' ? 0.44 : 0.36) * s, 0.46 * s, az * s);
      arm.castShadow = true;
      torso.add(arm);
      if (clawMat) {
        const claw = new THREE.Mesh(new THREE.ConeGeometry(0.08 * s, 0.24 * s, 4), clawMat);
        claw.rotation.z = -Math.PI / 2;
        claw.position.set(0.8 * s, 0.45 * s, az * s);
        torso.add(claw);
      }
    }
  }

  // World-space HP bar for damaged enemies (shared primitives across enemies)
  let hpBarBg: THREE.Mesh | undefined;
  let hpBarFill: THREE.Mesh | undefined;
  if (!opts.isPlayer) {
    hpBarBg = new THREE.Mesh(SHARED_ENEMY_HP_BG_GEO, SHARED_HP_BG_MAT);
    hpBarBg.position.set(0, 2.05 * s, 0);
    hpBarBg.visible = false;
    root.add(hpBarBg);

    hpBarFill = new THREE.Mesh(SHARED_ENEMY_HP_FILL_GEO, SHARED_HOSTILE_HP_FILL_MAT);
    hpBarFill.position.set(0, 2.05 * s, 0.01);
    hpBarFill.visible = false;
    root.add(hpBarFill);
  }

  return {
    root,
    leftLeg,
    rightLeg,
    leftKnee,
    rightKnee,
    torso,
    scale: s,
    animState: { crouch: 0, fDot: 1, sDot: 0, moveBlend: 0 },
    weaponPivot,
    weaponGroups,
    activeWeaponId: opts.isPlayer ? 'pistola_k9' : undefined,
    muzzleFlash,
    muzzleLight,
    hitMaterials,
    baseEmissives,
    hpBarBg,
    hpBarFill,
  };
}

export function syncRigEquipment(
  rig: CharacterRig,
  equipment: EquipmentState,
  weaponId?: WeaponId,
): void {
  // 1. Sync weapon visibility and muzzle placement
  if (weaponId && rig.weaponGroups && rig.activeWeaponId !== weaponId) {
    for (const [wid, grp] of Object.entries(rig.weaponGroups)) {
      grp.visible = wid === weaponId;
    }
    rig.activeWeaponId = weaponId;
    const wDef = WEAPONS[weaponId];
    if (wDef && rig.muzzleFlash) {
      rig.muzzleFlash.position.x = wDef.muzzleOffsetX;
    }
    if (wDef && rig.muzzleLight) {
      rig.muzzleLight.position.x = wDef.muzzleOffsetX + 0.06;
    }
  }

  // 2. Sync visual equipment
  const sig = `${equipment.helmet ?? ''}|${equipment.vest ?? ''}|${equipment.gloves ?? ''}|${equipment.boots ?? ''}`;
  if (rig.equippedGearSig === sig) return;
  rig.equippedGearSig = sig;

  if (!rig.equipmentGroup) {
    rig.equipmentGroup = new THREE.Group();
    rig.torso.add(rig.equipmentGroup);
  }

  while (rig.equipmentGroup.children.length > 0) {
    const child = rig.equipmentGroup.children[0];
    rig.equipmentGroup.remove(child);
    child.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material?.dispose();
        }
      }
    });
  }

  const s = 1.0;

  // Helmet
  if (equipment.helmet) {
    const isHeavy = equipment.helmet === 'capacete_pesado';
    const helmetMat = new THREE.MeshStandardMaterial({
      color: isHeavy ? 0x242824 : 0x3b4438,
      roughness: isHeavy ? 0.4 : 0.65,
      metalness: isHeavy ? 0.75 : 0.35,
      envMapIntensity: 0.85,
    });
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.26 * s, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62),
      helmetMat,
    );
    dome.position.set(0.02 * s, 0.85 * s, 0);
    dome.castShadow = true;
    rig.equipmentGroup.add(dome);

    if (isHeavy) {
      const visorMat = new THREE.MeshStandardMaterial({
        color: 0x16221c,
        emissive: 0x224434,
        emissiveIntensity: 0.8,
        roughness: 0.15,
        metalness: 0.9,
      });
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.12 * s, 0.11 * s, 0.32 * s), visorMat);
      visor.position.set(0.2 * s, 0.83 * s, 0);
      rig.equipmentGroup.add(visor);

      const chinMat = new THREE.MeshStandardMaterial({
        color: 0x282e26,
        roughness: 0.6,
        metalness: 0.4,
      });
      const chinGuard = new THREE.Mesh(new THREE.BoxGeometry(0.18 * s, 0.14 * s, 0.28 * s), chinMat);
      chinGuard.position.set(0.16 * s, 0.72 * s, 0);
      rig.equipmentGroup.add(chinGuard);
    } else {
      const mountMat = new THREE.MeshStandardMaterial({ color: 0x181c18, roughness: 0.3, metalness: 0.8 });
      const mount = new THREE.Mesh(new THREE.BoxGeometry(0.06 * s, 0.08 * s, 0.08 * s), mountMat);
      mount.position.set(0.24 * s, 0.94 * s, 0);
      rig.equipmentGroup.add(mount);
    }
  }

  // Vest
  if (equipment.vest) {
    const isHeavy = equipment.vest === 'colete_balistico';
    const vestMat = new THREE.MeshStandardMaterial({
      color: isHeavy ? 0x262a24 : 0x4a5846,
      roughness: 0.7,
      metalness: isHeavy ? 0.45 : 0.18,
      envMapIntensity: 0.5,
    });
    const vestMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.48 * s, isHeavy ? 0.52 * s : 0.46 * s, 0.68 * s),
      vestMat,
    );
    vestMesh.position.set(0.02 * s, 0.34 * s, 0);
    vestMesh.castShadow = true;
    rig.equipmentGroup.add(vestMesh);

    const pouchMat = new THREE.MeshStandardMaterial({ color: 0x363c30, roughness: 0.8, metalness: 0.1 });
    for (const pz of [-0.18, 0, 0.18]) {
      const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.1 * s, 0.14 * s, 0.12 * s), pouchMat);
      pouch.position.set(0.28 * s, 0.28 * s, pz * s);
      rig.equipmentGroup.add(pouch);
    }

    if (isHeavy) {
      const padMat = new THREE.MeshStandardMaterial({ color: 0x20241e, roughness: 0.5, metalness: 0.6 });
      for (const sz of [-0.38, 0.38]) {
        const pad = new THREE.Mesh(new THREE.BoxGeometry(0.2 * s, 0.14 * s, 0.18 * s), padMat);
        pad.position.set(0.02 * s, 0.56 * s, sz * s);
        rig.equipmentGroup.add(pad);
      }
    }
  }

  // Gloves
  if (equipment.gloves) {
    const isAssault = equipment.gloves === 'luvas_assalto';
    const gloveMat = new THREE.MeshStandardMaterial({
      color: isAssault ? 0x1c201a : 0x30382c,
      roughness: isAssault ? 0.45 : 0.75,
      metalness: isAssault ? 0.65 : 0.2,
    });
    for (const az of [-0.34, 0.34]) {
      const gMesh = new THREE.Mesh(new THREE.BoxGeometry(0.18 * s, 0.18 * s, 0.18 * s), gloveMat);
      gMesh.position.set(0.44 * s, 0.43 * s, az * s);
      rig.equipmentGroup.add(gMesh);
    }
  }

  // Boots (always clean up previous shin meshes before re-adding if equipped)
  for (const legPivot of [rig.leftLeg, rig.rightLeg]) {
    const kneePivot = legPivot.getObjectByName('knee_pivot') ?? legPivot;
    for (const container of [legPivot, kneePivot]) {
      const existingShin = container.getObjectByName('gear_shin');
      if (existingShin) {
        container.remove(existingShin);
        existingShin.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.geometry?.dispose();
            if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
            else o.material?.dispose();
          }
        });
      }
    }
  }
  if (equipment.boots) {
    const isCombat = equipment.boots === 'botas_combate';
    const bootMat = new THREE.MeshStandardMaterial({
      color: isCombat ? 0x1a1e18 : 0x382e24,
      roughness: isCombat ? 0.4 : 0.7,
      metalness: isCombat ? 0.6 : 0.25,
    });
    for (const legPivot of [rig.leftLeg, rig.rightLeg]) {
      const kneePivot = legPivot.getObjectByName('knee_pivot') ?? legPivot;
      const shin = new THREE.Mesh(new THREE.BoxGeometry(0.23 * s, 0.24 * s, 0.22 * s), bootMat);
      shin.name = 'gear_shin';
      shin.position.set(0.02 * s, -0.14 * s, 0);
      shin.castShadow = true;
      kneePivot.add(shin);
    }
  }
}

export function buildWorldScene(
  world: WorldData,
  libs: TextureLibrary,
  anisotropy: number,
  isSoftwareGl: boolean,
  isMobile = false,
): BuiltWorldScene {
  clearOccludableAssets();
  const root = new THREE.Group();
  const S = WORLD_SCALE;
  const ww = world.config.worldSize;
  const worldMeters = ww * S; // 120m - 140m+
  const extentMeters = Math.max(260, worldMeters + 120); // extends well beyond playable sector into fog
  const layout = world.config.layoutType ?? 'perimeter';
  const isSnow = world.weather === 'snow' || layout === 'hydro_plant';
  const isWet = world.weather === 'drizzle' || world.weather === 'heavy_rain';

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const groundY = (x: number, y: number): number => getTerrainHeight(world, x, y) * S;

  // 1. Continuous Organic Terrain (Zero Checkerboard + Full 3D Relief on relief maps)
  const terrainMaps = buildOrganicTerrainMaps(world, anisotropy, extentMeters, worldMeters);
  disposables.push(terrainMaps.map, terrainMaps.bumpMap, terrainMaps.roughnessMap);

  const terrainSegs = world.hasRelief ? 120 : 96;
  const terrainGeo = track(new THREE.PlaneGeometry(extentMeters, extentMeters, terrainSegs, terrainSegs));
  terrainGeo.rotateX(-Math.PI / 2);

  const hasStream = world.streamHalfW > 0;
  const streamZ = world.streamY * S;
  const streamHalfZM = world.streamHalfW * S;
  const posAttr = terrainGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i) + worldMeters * 0.5;
    const vz = posAttr.getZ(i) + worldMeters * 0.5;
    let vy = 0;
    if (world.hasRelief) {
      vy = getTerrainHeight(world, vx / S, vz / S) * S;
    } else {
      const distStream = hasStream ? Math.abs(vz - streamZ) : 9999;
      if (hasStream && distStream < streamHalfZM + 1.2) {
        const t = Math.max(0, 1 - distStream / (streamHalfZM + 1.2));
        vy = -0.38 * (t * t);
      } else {
        vy = Math.sin(vx * 0.14) * Math.cos(vz * 0.14) * 0.06;
      }
    }
    posAttr.setY(i, vy);
  }
  terrainGeo.computeVertexNormals();

  const terrainMat = track(
    new THREE.MeshStandardMaterial({
      map: terrainMaps.map,
      bumpMap: terrainMaps.bumpMap,
      bumpScale: 0.12,
      roughnessMap: terrainMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.04,
      envMapIntensity: isWet ? 1.15 : 0.75,
    }),
  );
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.position.set(worldMeters * 0.5, 0, worldMeters * 0.5);
  terrainMesh.receiveShadow = true;
  root.add(terrainMesh);

  // 2. Outdoor Murky Creek Water Channel (animated dual-wave normals, shoreline depth fade, raindrop micro-ripples)
  const waterUniforms: WaterUniforms = {
    uTime: { value: 0 },
    uRainIntensity: {
      value: world.weather === 'heavy_rain' ? 1 : world.weather === 'drizzle' ? 0.48 : 0,
    },
    uSnowAmount: { value: isSnow ? 1 : 0 },
  };

  const applyOutdoorWaterShader = (mat: THREE.MeshStandardMaterial, isPuddle: boolean) => {
    mat.customProgramCacheKey = () => (isPuddle ? 'kazzar-puddle-water-v1' : 'kazzar-creek-water-v1');
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = waterUniforms.uTime;
      shader.uniforms.uRainIntensity = waterUniforms.uRainIntensity;
      shader.uniforms.uSnowAmount = waterUniforms.uSnowAmount;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uTime;
uniform float uRainIntensity;
varying vec2 vWaterUv;
varying vec3 vWaterWorldPos;
varying vec3 vWaterTangentX;
varying vec3 vWaterTangentZ;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
vWaterUv = uv;
vec4 wPosTmp = modelMatrix * vec4(transformed, 1.0);
vWaterWorldPos = wPosTmp.xyz;
vWaterTangentX = normalize(normalMatrix * vec3(1.0, 0.0, 0.0));
vWaterTangentZ = normalize(normalMatrix * vec3(0.0, 0.0, 1.0));
${
  isPuddle
    ? ''
    : `float bankFadeV = smoothstep(0.0, 0.30, min(uv.y, 1.0 - uv.y));
transformed.y += (sin(wPosTmp.x * 1.15 + uTime * 1.9 + wPosTmp.z * 0.4) * 0.015
  + cos(wPosTmp.z * 2.2 - uTime * 1.45 + wPosTmp.x * 0.5) * 0.010)
  * bankFadeV * (1.0 + uRainIntensity * 0.65);`
}`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uTime;
uniform float uRainIntensity;
uniform float uSnowAmount;
varying vec2 vWaterUv;
varying vec3 vWaterWorldPos;
varying vec3 vWaterTangentX;
varying vec3 vWaterTangentZ;

float kWaterHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec2 kRainRippleGrad(vec2 wp, float t) {
  vec2 grad = vec2(0.0);
  for (int k = 0; k < 2; k++) {
    float fk = float(k);
    vec2 ruv = wp * (2.5 + fk * 1.8) + vec2(fk * 17.3, fk * 9.1);
    vec2 id = floor(ruv);
    vec2 f = fract(ruv) - 0.5;
    float rnd = kWaterHash(id + fk * 31.0);
    float phase = fract(t * (1.35 + rnd * 0.7) + rnd * 6.283);
    vec2 center = (vec2(kWaterHash(id + 3.1), kWaterHash(id + 7.7)) - 0.5) * 0.55;
    vec2 dvec = f - center;
    float dist = length(dvec) + 0.0001;
    float radius = phase * 0.46;
    float ring = exp(-pow((dist - radius) * 18.0, 2.0)) * (1.0 - phase);
    grad += (dvec / dist) * sin((dist - radius) * 32.0) * ring;
  }
  return grad;
}`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
${
  isPuddle
    ? `float radialDist = length(vWaterUv - 0.5) * 2.0;
float waterDepth = clamp(1.0 - smoothstep(0.28, 1.0, radialDist), 0.0, 1.0);
vec3 shallowCol = mix(vec3(0.085, 0.078, 0.052), vec3(0.28, 0.34, 0.37), uSnowAmount);
vec3 deepCol = mix(vec3(0.026, 0.044, 0.046), vec3(0.14, 0.20, 0.23), uSnowAmount);
diffuseColor.rgb = mix(shallowCol, deepCol, waterDepth);
diffuseColor.a *= mix(0.28, 0.92, smoothstep(0.02, 0.55, waterDepth));`
    : `float bankDist = min(vWaterUv.y, 1.0 - vWaterUv.y);
float waterDepth = smoothstep(0.0, 0.32, bankDist);
float siltSwirl = 0.5 + 0.5 * sin(vWaterWorldPos.x * 0.8 - uTime * 0.5 + sin(vWaterWorldPos.z * 1.4));
vec3 shallowCol = mix(vec3(0.095, 0.086, 0.052), vec3(0.32, 0.37, 0.40), uSnowAmount);
vec3 deepCol = mix(vec3(0.022, 0.052, 0.055), vec3(0.11, 0.17, 0.20), uSnowAmount);
deepCol = mix(deepCol, vec3(0.045, 0.068, 0.052), siltSwirl * 0.32);
diffuseColor.rgb = mix(shallowCol, deepCol, waterDepth);
diffuseColor.a *= mix(0.32, 0.96, smoothstep(0.0, 0.24, bankDist));`
}`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
float waveRoughSwirl = sin(vWaterWorldPos.x * 1.4 - uTime * 1.15) * cos(vWaterWorldPos.z * 2.1 + uTime * 0.85);
float foamEdge = (1.0 - waterDepth) * 0.26;
float windRough = 0.16 * (0.5 + 0.5 * waveRoughSwirl) + uRainIntensity * 0.10;
roughnessFactor = clamp(roughnessFactor * (0.85 + windRough) + foamEdge + uSnowAmount * 0.18, 0.30, 0.92);`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
float w1 = cos(vWaterWorldPos.x * 2.6 - uTime * 2.3 + vWaterWorldPos.z * 1.2);
float w2 = sin(vWaterWorldPos.z * 3.7 + uTime * 1.8 - vWaterWorldPos.x * 1.5);
vec2 waveSlope = vec2(w1 * 0.14 + w2 * 0.08, w2 * 0.16 - w1 * 0.09)
  * (${isPuddle ? '0.45' : '1.0'} + uRainIntensity * 0.45);
vec2 rGrad = kRainRippleGrad(vWaterWorldPos.xz, uTime)
  * (0.045 + uRainIntensity * 0.40) * (1.0 - uSnowAmount * 0.85);
vec2 totalSlope = (waveSlope + rGrad) * mix(0.42, 1.0, waterDepth);
normal = normalize(normal + vWaterTangentX * totalSlope.x + vWaterTangentZ * totalSlope.y);`,
        );
    };
  };

  if (hasStream) {
    const waterGeo = track(new THREE.PlaneGeometry(extentMeters, streamHalfZM * 2.05, 64, 16));
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = track(
      new THREE.MeshStandardMaterial({
        color: isSnow ? 0x3b4d54 : 0x243638,
        roughness: 0.72,
        metalness: 0.08,
        normalMap: libs.waterNormal,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: libs.waterRoughness,
        envMapIntensity: 0.54,
        transparent: true,
        opacity: 0.94,
      }),
    );
    applyOutdoorWaterShader(waterMat, false);
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.set(worldMeters * 0.5, world.hasRelief ? -10 * S : -0.09, streamZ);
    waterMesh.receiveShadow = true;
    root.add(waterMesh);
  }

  // 3. Muddy Rain Puddles (roughness variation, edge transparency fade & raindrop micro-ripples)
  const puddleMat = track(
    new THREE.MeshStandardMaterial({
      color: isSnow ? 0x6f8794 : 0x263536,
      roughness: isSnow ? 0.56 : 0.62,
      metalness: 0.06,
      normalMap: libs.waterNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: libs.waterRoughness,
      envMapIntensity: 0.48,
      transparent: true,
      opacity: isSnow ? 0.78 : 0.88,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  applyOutdoorWaterShader(puddleMat, true);
  const puddleGeo = track(new THREE.CircleGeometry(1, 16));
  puddleGeo.rotateX(-Math.PI / 2);
  for (const pd of world.puddles) {
    const m = new THREE.Mesh(puddleGeo, puddleMat);
    m.position.set(pd.x * S, groundY(pd.x, pd.y) + 0.026, pd.y * S);
    m.scale.set(pd.rx * S, 1, pd.ry * S);
    m.rotation.y = -pd.rot;
    m.receiveShadow = true;
    root.add(m);
  }

  // 4. Shared Structural Materials + Cracked Asphalt Street + Curbs + Markings
  const dummy = new THREE.Object3D();
  const concreteMat = track(
    new THREE.MeshStandardMaterial({
      color: isSnow ? 0x9aa2a6 : 0x8a877e,
      map: libs.concrete.map,
      bumpMap: libs.concrete.bumpMap,
      bumpScale: 0.06,
      roughnessMap: libs.concrete.roughnessMap,
      roughness: 0.92,
      metalness: 0.04,
    }),
  );
  const woodMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x8e7254,
      map: libs.wood.map,
      bumpMap: libs.wood.bumpMap,
      bumpScale: 0.06,
      roughnessMap: libs.wood.roughnessMap,
      roughness: 0.88,
      metalness: 0.04,
    }),
  );
  const steelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x8b9296,
      map: libs.rustMetal.map,
      roughnessMap: libs.rustMetal.roughnessMap,
      roughness: 0.42,
      metalness: 0.78,
    }),
  );

  const hasRoad = world.roadHalfW > 0;
  const roadZ = world.roadY * S;
  const roadW = world.roadHalfW * 2 * S;
  if (hasRoad) {
    const asphaltColor = isSnow ? 0x9aa4ac : isWet ? 0x848c8e : 0xb2b4ae;
    libs.asphalt.map.repeat.set(16, 1.5);
    libs.asphalt.bumpMap.repeat.set(16, 1.5);
    libs.asphalt.roughnessMap.repeat.set(16, 1.5);
    const asphaltMat = track(
      new THREE.MeshStandardMaterial({
        color: asphaltColor,
        map: libs.asphalt.map,
        bumpMap: libs.asphalt.bumpMap,
        bumpScale: 0.08,
        roughnessMap: libs.asphalt.roughnessMap,
        roughness: isWet ? 0.48 : 0.9,
        metalness: 0.04,
        envMapIntensity: isWet ? 0.85 : 0.4,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    );
    const roadGeo = track(new THREE.PlaneGeometry(extentMeters, roadW));
    roadGeo.rotateX(-Math.PI / 2);
    const roadMesh = new THREE.Mesh(roadGeo, asphaltMat);
    roadMesh.position.set(worldMeters * 0.5, 0.022, roadZ);
    roadMesh.receiveShadow = true;
    root.add(roadMesh);

    const curbGeo = track(new THREE.BoxGeometry(extentMeters, 0.14, 0.34));
    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(curbGeo, concreteMat);
      curb.position.set(worldMeters * 0.5, 0.05, roadZ + side * (roadW * 0.5 + 0.17));
      curb.castShadow = true;
      curb.receiveShadow = true;
      root.add(curb);
    }

    const stripeGeo = track(new THREE.BoxGeometry(1.7, 0.015, 0.14));
    const stripeMat = track(new THREE.MeshStandardMaterial({ color: 0xb69642, roughness: 0.88 }));
    const stripeCount = Math.floor(worldMeters / 4);
    const stripes = new THREE.InstancedMesh(stripeGeo, stripeMat, stripeCount);
    for (let i = 0; i < stripeCount; i++) {
      dummy.position.set(2 + i * 4, 0.032, roadZ);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      stripes.setMatrixAt(i, dummy.matrix);
    }
    stripes.receiveShadow = true;
    stripes.computeBoundingSphere();
    root.add(stripes);
  }

  // 5. Railway Line (gravel ballast + instanced wood sleepers + twin steel rails)
  const hasRail = world.railHalfW > 0;
  const railX = world.railX * S;
  const railHalfXM = world.railHalfW * S;
  if (hasRail) {
    const ballastGeo = track(new THREE.BoxGeometry(world.railHalfW * 2 * S, 0.09, worldMeters));
    const ballastMat = track(
      new THREE.MeshStandardMaterial({
        color: isSnow ? 0x7e8284 : 0x5c574e,
        map: libs.groundDetail.map,
        bumpMap: libs.groundDetail.bumpMap,
        bumpScale: 0.09,
        roughness: 0.95,
      }),
    );
    const ballast = new THREE.Mesh(ballastGeo, ballastMat);
    ballast.position.set(railX, 0.02, worldMeters * 0.5);
    ballast.receiveShadow = true;
    root.add(ballast);

    const sleeperGeo = track(new THREE.BoxGeometry(2.1, 0.1, 0.34));
    const sleeperCount = Math.floor(worldMeters / 1.1);
    const sleepers = new THREE.InstancedMesh(sleeperGeo, woodMat, sleeperCount);
    for (let i = 0; i < sleeperCount; i++) {
      const sz = 0.6 + i * 1.1;
      const onStream = hasStream && Math.abs(sz - streamZ) < streamHalfZM + 0.6;
      dummy.position.set(railX, onStream ? 0.19 : 0.08, sz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      sleepers.setMatrixAt(i, dummy.matrix);
    }
    sleepers.castShadow = true;
    sleepers.receiveShadow = true;
    sleepers.computeBoundingSphere();
    root.add(sleepers);

    const railGeo = track(new THREE.BoxGeometry(0.11, 0.14, extentMeters));
    for (const off of [-0.66, 0.66]) {
      const rail = new THREE.Mesh(railGeo, steelMat);
      rail.position.set(railX + off, 0.16, worldMeters * 0.5);
      rail.castShadow = true;
      root.add(rail);
    }
  }

  // 6. Bridges over the Creek / Canyon Gorge
  for (const br of world.bridges) {
    const brGroup = new THREE.Group();
    const brY = world.hasRelief
      ? Math.max(groundY(br.x, br.y - br.hd - 10), groundY(br.x, br.y + br.hd + 10))
      : 0;
    brGroup.position.set(br.x * S, brY, br.y * S);
    const bDeckMat = br.kind === 'rail' ? woodMat : concreteMat;
    const deck = new THREE.Mesh(
      track(new THREE.BoxGeometry(br.hw * 2 * S, 0.24, br.hd * 2 * S)),
      bDeckMat,
    );
    deck.position.y = 0.06;
    deck.castShadow = true;
    deck.receiveShadow = true;
    brGroup.add(deck);

    // Side guardrails + canyon bridge piers into water
    const railSideGeo = track(new THREE.BoxGeometry(0.18, 0.68, br.hd * 2 * S));
    for (const sx of [-1, 1]) {
      const sideBeam = new THREE.Mesh(railSideGeo, concreteMat);
      sideBeam.position.set(sx * (br.hw * S - 0.14), 0.46, 0);
      sideBeam.castShadow = true;
      sideBeam.receiveShadow = true;
      brGroup.add(sideBeam);
    }
    if (world.hasRelief) {
      const pierGeo = track(new THREE.BoxGeometry(0.65, 1.8, 0.65));
      for (const sx of [-1, 1]) {
        for (const sz of [-0.55, 0, 0.55]) {
          const pier = new THREE.Mesh(pierGeo, concreteMat);
          pier.position.set(sx * (br.hw * S - 0.45), -0.85, sz * br.hd * S);
          pier.castShadow = true;
          brGroup.add(pier);
        }
      }
    }
    root.add(brGroup);
  }

  // 7. Enterable Detailed Buildings (corrugated zinc roofs, relief pilasters, interior props)
  const buildings: BuildingRig[] = [];
  const roofTintMap: Record<BuildingObstacle['style'], number> = {
    cabin: 0x7b4e3e,
    brick: 0x5c5852,
    shelter: 0x626b5c,
    warehouse: 0x566268,
  };

  for (const b of world.buildings) {
    const bGroup = new THREE.Group();
    bGroup.position.y = groundY(b.x, b.y);
    const roofGroup = new THREE.Group();
    const roofMaterials: THREE.MeshStandardMaterial[] = [];
    const frontMaterials: THREE.MeshStandardMaterial[] = [];

    const hw = b.hw * S;
    const hd = b.hd * S;
    const bh = b.h * S;

    // Concrete foundation & interior floor
    const foundMesh = new THREE.Mesh(
      track(new THREE.BoxGeometry(hw * 2 + 0.35, 0.18, hd * 2 + 0.35)),
      concreteMat,
    );
    foundMesh.position.set(b.x * S, 0.05, b.y * S);
    foundMesh.receiveShadow = true;
    bGroup.add(foundMesh);

    const floorMaterial =
      b.style === 'cabin'
        ? woodMat
        : b.style === 'warehouse'
          ? track(
              new THREE.MeshStandardMaterial({
                color: 0x929996,
                map: libs.concrete.map,
                bumpMap: libs.concrete.bumpMap,
                bumpScale: 0.035,
                roughnessMap: libs.concrete.roughnessMap,
                roughness: 0.9,
              }),
            )
          : concreteMat;
    const floorMesh = new THREE.Mesh(
      track(new THREE.BoxGeometry(hw * 2 - 0.2, 0.06, hd * 2 - 0.2)),
      floorMaterial,
    );
    floorMesh.position.set(b.x * S, 0.15, b.y * S);
    floorMesh.receiveShadow = true;
    bGroup.add(floorMesh);

    if (b.style === 'cabin') {
      const porch = new THREE.Mesh(
        track(new THREE.BoxGeometry(b.doorHalfW * 2 * S + 0.9, 0.16, 0.85)),
        woodMat,
      );
      porch.position.set(b.doorX * S, 0.08, (b.y + b.hd) * S + 0.45);
      porch.castShadow = true;
      porch.receiveShadow = true;
      bGroup.add(porch);
    }

    const wallCol = new THREE.Color().setRGB(
      Math.min(1, (b.wallColor[0] / 255) * 1.12),
      Math.min(1, (b.wallColor[1] / 255) * 1.12),
      Math.min(1, (b.wallColor[2] / 255) * 1.12),
      THREE.SRGBColorSpace,
    );
    const makeWallMat = (isFront: boolean) => {
      const isWarehouse = b.style === 'warehouse';
      const tex = b.style === 'cabin' ? libs.wood : isWarehouse ? libs.corrugated : libs.concrete;
      const m = track(
        new THREE.MeshStandardMaterial({
          color: wallCol,
          map: tex.map,
          bumpMap: tex.bumpMap,
          bumpScale: isWarehouse ? 0.12 : 0.08,
          roughnessMap: tex.roughnessMap,
          roughness: isWarehouse ? 0.72 : 0.9,
          metalness: isWarehouse ? 0.5 : 0.04,
          transparent: isFront,
          opacity: 1,
        }),
      );
      if (isFront) frontMaterials.push(m);
      return m;
    };

    const wallMatBack = makeWallMat(false);
    const wallMatFront = makeWallMat(true);

    for (const w of getBuildingWalls(b)) {
      const isFront = w.side === 'east' || w.side === 'south-left' || w.side === 'south-right';
      const mat = isFront ? wallMatFront : wallMatBack;
      const mesh = new THREE.Mesh(
        track(new THREE.BoxGeometry(w.hw * 2 * S, bh, w.hd * 2 * S)),
        mat,
      );
      mesh.position.set(w.x * S, 0.14 + bh * 0.5, w.y * S);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      bGroup.add(mesh);

      // Exterior recessed window trim on south-left / east walls
      if (
        b.style !== 'shelter' &&
        b.style !== 'warehouse' &&
        ((w.side === 'south-left' && w.hw * S > 0.9) ||
          (w.side === 'east' && w.hd * S > 0.9))
      ) {
        const winGlass = new THREE.Mesh(
          track(
            new THREE.BoxGeometry(
              w.side === 'south-left' ? 0.95 : w.hw * 2 * S + 0.08,
              0.9,
              w.side === 'east' ? 0.95 : w.hd * 2 * S + 0.08,
            ),
          ),
          track(
            new THREE.MeshStandardMaterial({
              color: 0x182226,
              roughness: 0.14,
              metalness: 0.35,
            }),
          ),
        );
        winGlass.position.set(w.x * S, 0.14 + bh * 0.52, w.y * S);
        bGroup.add(winGlass);
      }
    }

    // Architectural corner relief pilasters + grime base plinth
    const pilasterGeo = track(new THREE.BoxGeometry(0.42, bh + 0.12, 0.42));
    for (const cx of [-1, 1]) {
      for (const cz of [-1, 1]) {
        const pil = new THREE.Mesh(pilasterGeo, concreteMat);
        pil.position.set(b.x * S + cx * hw, 0.12 + bh * 0.5, b.y * S + cz * hd);
        pil.castShadow = true;
        pil.receiveShadow = true;
        bGroup.add(pil);
      }
    }

    // Doorway lintel beam
    const lintelH = Math.max(0.5, bh - 2.1);
    const lintel = new THREE.Mesh(
      track(new THREE.BoxGeometry((b.doorHalfW * 2 + 4) * S, lintelH, b.wallThickness * S)),
      wallMatFront,
    );
    lintel.position.set(
      b.doorX * S,
      0.14 + 2.1 + lintelH * 0.5,
      (b.y + b.hd - b.wallThickness * 0.5) * S,
    );
    lintel.castShadow = true;
    bGroup.add(lintel);

    // Interior furniture prop (counter / workbench)
    const bench = new THREE.Mesh(track(new THREE.BoxGeometry(1.4, 0.8, 0.65)), woodMat);
    bench.position.set(b.x * S + hw * 0.32, 0.55, b.y * S - hd * 0.42);
    bench.castShadow = true;
    bench.receiveShadow = true;
    bGroup.add(bench);

    // Corrugated zinc roof / tarp roof (transparent cutout when player enters)
    const roofBaseColor = isSnow ? 0xadb8c2 : roofTintMap[b.style];
    const roofTex =
      b.style === 'cabin' || b.style === 'warehouse'
        ? libs.corrugated
        : b.style === 'shelter'
          ? libs.groundDetail
          : libs.concrete;
    const roofMat = track(
      new THREE.MeshStandardMaterial({
        color: roofBaseColor,
        map: roofTex.map,
        bumpMap: roofTex.bumpMap,
        bumpScale: b.style === 'cabin' || b.style === 'warehouse' ? 0.14 : 0.08,
        roughnessMap: roofTex.roughnessMap,
        roughness: b.style === 'cabin' ? 0.62 : b.style === 'warehouse' ? 0.72 : 0.88,
        metalness: b.style === 'cabin' || b.style === 'warehouse' ? 0.48 : 0.08,
        transparent: true,
        opacity: 1,
      }),
    );
    roofMaterials.push(roofMat);

    const rW = hw * 2 + 0.75;
    const rD = hd * 2 + 0.75;
    if (b.style === 'cabin') {
      const corrGeo = track(createCorrugatedRoofGeometry(rW, rD, 0.18));
      const roof = new THREE.Mesh(corrGeo, roofMat);
      roof.position.set(b.x * S, 0.14 + bh + 0.12, b.y * S);
      roof.rotation.z = 0.06;
      roof.castShadow = true;
      roof.receiveShadow = true;
      roofGroup.add(roof);

      const patchMat = track(
        new THREE.MeshStandardMaterial({
          color: 0x6d422d,
          map: libs.rustMetal.map,
          bumpMap: libs.rustMetal.bumpMap,
          bumpScale: 0.08,
          roughness: 0.78,
          metalness: 0.45,
          transparent: true,
          opacity: 1,
        }),
      );
      roofMaterials.push(patchMat);
      const patch = new THREE.Mesh(
        track(createCorrugatedRoofGeometry(rW * 0.38, rD * 0.44, 0.12)),
        patchMat,
      );
      patch.position.set(b.x * S - hw * 0.35, 0.14 + bh + 0.24, b.y * S + hd * 0.2);
      patch.castShadow = true;
      roofGroup.add(patch);
    } else if (b.style === 'warehouse') {
      const roofRise = Math.min(2.2, rD * 0.08);
      const roofAngle = Math.atan2(roofRise, rD * 0.5);
      const roofPanelGeo = track(new THREE.BoxGeometry(rW, 0.14, rD * 0.58));
      for (const side of [-1, 1]) {
        const roofPanel = new THREE.Mesh(roofPanelGeo, roofMat);
        roofPanel.position.set(
          b.x * S,
          0.14 + bh + roofRise * 0.45,
          b.y * S + side * rD * 0.25,
        );
        roofPanel.rotation.x = side * roofAngle;
        roofPanel.castShadow = true;
        roofPanel.receiveShadow = true;
        roofGroup.add(roofPanel);
      }

      const gableShape = new THREE.Shape();
      gableShape.moveTo(-hw, 0);
      gableShape.lineTo(0, roofRise);
      gableShape.lineTo(hw, 0);
      gableShape.closePath();
      const gableGeo = track(new THREE.ShapeGeometry(gableShape));
      const frontGable = new THREE.Mesh(gableGeo, wallMatFront);
      frontGable.position.set(b.x * S, 0.14 + bh, (b.y + b.hd) * S);
      frontGable.castShadow = true;
      bGroup.add(frontGable);
      const backGable = new THREE.Mesh(gableGeo, wallMatBack);
      backGable.position.set(b.x * S, 0.14 + bh, (b.y - b.hd) * S);
      backGable.rotation.y = Math.PI;
      backGable.castShadow = true;
      bGroup.add(backGable);

      const lampMat = track(
        new THREE.MeshStandardMaterial({
          color: 0xdce9e7,
          emissive: 0xb8dbd5,
          emissiveIntensity: 1.8,
          roughness: 0.4,
        }),
      );
      const lampGeo = track(new THREE.BoxGeometry(2.2, 0.08, 0.38));
      for (const xOffset of [-8, 8]) {
        for (const zOffset of [-8, 8]) {
          const lamp = new THREE.Mesh(lampGeo, lampMat);
          lamp.position.set(
            b.x * S + xOffset,
            0.14 + bh - 0.52,
            b.y * S + zOffset,
          );
          bGroup.add(lamp);

          const light = new THREE.PointLight(0xc9e1df, 38, 34, 2);
          light.position.copy(lamp.position);
          bGroup.add(light);
        }
      }

      const safetyStripeMat = track(
        new THREE.MeshBasicMaterial({ color: 0xb48c36, side: THREE.DoubleSide }),
      );
      const safetyStripeGeo = track(new THREE.BoxGeometry(0.08, 0.02, 13));
      for (const xOffset of [-3.8, 3.8]) {
        const stripe = new THREE.Mesh(safetyStripeGeo, safetyStripeMat);
        stripe.position.set(
          b.x * S + xOffset,
          0.2,
          (b.y + b.hd) * S - 6.5,
        );
        bGroup.add(stripe);
      }

      const ridgeMat = track(
        new THREE.MeshStandardMaterial({
          color: 0x455158,
          map: libs.rustMetal.map,
          roughness: 0.72,
          metalness: 0.58,
          transparent: true,
        }),
      );
      roofMaterials.push(ridgeMat);
      const ridge = new THREE.Mesh(
        track(new THREE.BoxGeometry(rW + 0.2, 0.2, 0.28)),
        ridgeMat,
      );
      ridge.position.set(b.x * S, 0.14 + bh + roofRise, b.y * S);
      ridge.castShadow = true;
      roofGroup.add(ridge);
    } else if (b.style === 'shelter') {
      const tarp = new THREE.Mesh(track(new THREE.BoxGeometry(rW, 0.14, rD)), roofMat);
      tarp.position.set(b.x * S, 0.14 + bh + 0.08, b.y * S);
      tarp.castShadow = true;
      tarp.receiveShadow = true;
      roofGroup.add(tarp);
      const ridgeMat = track(
        new THREE.MeshStandardMaterial({
          color: 0x6e543b,
          map: libs.wood.map,
          roughness: 0.9,
          transparent: true,
          opacity: 1,
        }),
      );
      roofMaterials.push(ridgeMat);
      const ridge = new THREE.Mesh(track(new THREE.BoxGeometry(rW + 0.3, 0.18, 0.22)), ridgeMat);
      ridge.position.set(b.x * S, 0.14 + bh + 0.2, b.y * S);
      roofGroup.add(ridge);
    } else {
      const slab = new THREE.Mesh(track(new THREE.BoxGeometry(rW, 0.26, rD)), roofMat);
      slab.position.set(b.x * S, 0.14 + bh + 0.12, b.y * S);
      slab.castShadow = true;
      slab.receiveShadow = true;
      roofGroup.add(slab);

      const acMat = track(
        new THREE.MeshStandardMaterial({
          color: 0x5c6264,
          map: libs.rustMetal.map,
          roughness: 0.68,
          metalness: 0.55,
          transparent: true,
          opacity: 1,
        }),
      );
      roofMaterials.push(acMat);
      const acBox = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, 0.52, 0.85)), acMat);
      acBox.position.set(b.x * S - hw * 0.28, 0.14 + bh + 0.48, b.y * S - hd * 0.2);
      acBox.castShadow = true;
      roofGroup.add(acBox);
    }

    bGroup.add(roofGroup);
    root.add(bGroup);
    buildings.push({ data: b, roofGroup, roofMaterials, frontMaterials });
  }

  // 8. Biome-appropriate GLB Trees (zero tropical palm trees on snow/industrial yards)
  const trees: TreeRig[] = [];
  let treeIdx = 0;
  for (const o of world.obstacles) {
    if (o.type !== 'tree') continue;
    const t = o as TreeObstacle;
    const tGroup = new THREE.Group();
    const elev = getTerrainHeight(world, t.x, t.y);
    tGroup.position.set(t.x * S, elev * S, t.y * S);
    root.add(tGroup);

    const mixSeed = treeIdx++ + Math.floor(t.seed);
    const treeCategory =
      layout === 'industrial'
        ? 'arvoremorta'
        : layout === 'hydro_plant'
          ? treeIdx % 3 === 0
            ? 'arvore'
            : 'arvoremorta'
          : layout === 'canyon_coast'
            ? elev < 32 && treeIdx % 2 === 0
              ? 'coqueiro'
              : treeIdx % 2 === 0
                ? 'arvoremorta'
                : 'arvore'
            : layout === 'urban_harbor'
              ? treeIdx % 2 === 0
                ? 'arvoremorta'
                : 'arvore'
              : treeIdx % 6 === 0
                ? 'arvoremorta'
                : 'arvore';

    spawnAsset(
      tGroup,
      null,
      treeCategory,
      { x: 0, y: 0, z: 0 },
      {
        scale: t.scale,
        rot: t.seed * 0.1,
        seed: mixSeed,
        gameplayCoords: false,
        castShadow: !isMobile && !isSoftwareGl,
      },
    ).then((res) => {
      if (res) {
        t.r = 0.45 / WORLD_SCALE;
      }
    });

    trees.push({ group: tGroup, canopyGroup: tGroup, seed: t.seed });
  }

  // 9. Crates, Silos, Rocks, Vehicles, Barrels, Utility Poles
  const vehicles: VehicleRig[] = [];
  const barrels: BarrelRig[] = [];
  const poleLights: Array<{ light: THREE.PointLight; seed: number }> = [];

  const crateMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x9b7952,
      map: libs.wood.map,
      bumpMap: libs.wood.bumpMap,
      bumpScale: 0.08,
      roughness: 0.88,
    }),
  );

  const rubberMat = track(new THREE.MeshStandardMaterial({ color: 0x1d1e1e, roughness: 0.92, metalness: 0.05 }));
  const glassMat = track(new THREE.MeshStandardMaterial({ color: 0x1e2c32, roughness: 0.12, metalness: 0.4 }));
  const charredMat = track(new THREE.MeshStandardMaterial({ color: 0x262220, map: libs.rustMetal.map, roughness: 0.94, metalness: 0.25 }));

  const rockMat = track(
    new THREE.MeshStandardMaterial({
      color: isSnow ? 0x9aa2a8 : layout === 'canyon_coast' ? 0x9c6042 : layout === 'urban_harbor' ? 0x525d62 : 0x727067,
      map: libs.concrete.map,
      bumpMap: libs.concrete.bumpMap,
      bumpScale: 0.14,
      roughness: 0.94,
    }),
  );
  const yellowRimMat = track(new THREE.MeshStandardMaterial({ color: 0xc29e3c, roughness: 0.7 }));

  // Shared destructible barrel & wreck materials/geometries per world
  const barrelRedMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x9b3128,
      map: libs.rustMetal.map,
      bumpMap: libs.rustMetal.bumpMap,
      bumpScale: 0.06,
      roughnessMap: libs.rustMetal.roughnessMap,
      roughness: 0.64,
      metalness: 0.52,
    }),
  );
  const barrelBlueMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x45677a,
      map: libs.rustMetal.map,
      bumpMap: libs.rustMetal.bumpMap,
      bumpScale: 0.06,
      roughnessMap: libs.rustMetal.roughnessMap,
      roughness: 0.64,
      metalness: 0.52,
    }),
  );
  const barrelWreckMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x0c0a08,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  const barrelWreckGeo = track(new THREE.CircleGeometry(1.1, 14));
  const barrelDrumGeoCache = new Map<string, THREE.CylinderGeometry>();
  const barrelRimGeoCache = new Map<number, THREE.TorusGeometry>();
  const vehicleScorchMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x0d0a08,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  const vehicleEmberGeo = track(new THREE.SphereGeometry(0.22, 8, 6));

  let siloIdx = 0;
  for (const o of world.obstacles) {
    if (o.type === 'crate') {
      const c = o as CrateObstacle;
      const g = new THREE.Group();
      g.position.set(c.x * S, groundY(c.x, c.y), c.y * S);
      if (c.useGlb) {
        const rot = c.rot ?? 0;
        spawnAsset(
          g,
          null,
          'caixa',
          { x: 0, y: 0, z: 0 },
          {
            rot: -rot,
            seed: c.seed ?? 0,
            gameplayCoords: false,
          },
        ).then((res) => {
          if (res) {
            c.hw = (res.localSize.x * 0.46) / S;
            c.hd = (res.localSize.z * 0.46) / S;
            c.h = res.localSize.y / S;
          }
        });
      } else {
        const box = new THREE.Mesh(
          track(new THREE.BoxGeometry(c.hw * 2 * S, c.h * S, c.hd * 2 * S)),
          crateMat,
        );
        box.position.y = (c.h * S) * 0.5;
        box.castShadow = true;
        box.receiveShadow = true;
        g.add(box);
        const brace = new THREE.Mesh(
          track(new THREE.BoxGeometry(c.hw * 2 * S + 0.04, 0.14, c.hd * 2 * S + 0.04)),
          c.isLootCrate ? yellowRimMat : steelMat,
        );
        brace.position.y = c.h * S - 0.1;
        g.add(brace);
      }
      root.add(g);
    } else if (o.type === 'silo') {
      const silo = o as SiloObstacle;
      const g = new THREE.Group();
      g.position.set(silo.x * S, groundY(silo.x, silo.y), silo.y * S);
      const currentSiloSeed = siloIdx++;
      spawnAsset(
        g,
        null,
        'silo',
        { x: 0, y: 0, z: 0 },
        {
          rot: (currentSiloSeed % 4) * 0.5,
          seed: currentSiloSeed,
          gameplayCoords: false,
        },
      ).then((res) => {
        if (res) {
          silo.r = (Math.max(res.localSize.x, res.localSize.z) * 0.46) / S;
          silo.h = res.localSize.y / S;
        }
      });
      root.add(g);
    } else if (o.type === 'rock') {
      const r = o as RockObstacle;
      const g = new THREE.Group();
      const count = r.variant === 'cluster' ? 3 : 1;
      for (let i = 0; i < count; i++) {
        const rr = (r.variant === 'cluster' ? r.r * (0.55 + (i === 0 ? 0.25 : 0)) : r.r) * S;
        const stoneGeo = track(
          makeDisplacedGeo(new THREE.DodecahedronGeometry(rr, 1), r.seed + i * 13, 0.28),
        );
        const stone = new THREE.Mesh(stoneGeo, rockMat);
        const sy = r.variant === 'slate' ? 1.25 : 0.68;
        stone.scale.set(1.15, sy, 0.95);
        stone.position.set(
          count > 1 ? Math.cos(i * 2.2) * rr * 0.7 : 0,
          rr * sy * 0.48,
          count > 1 ? Math.sin(i * 2.2) * rr * 0.7 : 0,
        );
        stone.rotation.y = r.rot + i;
        stone.castShadow = true;
        stone.receiveShadow = true;
        g.add(stone);
      }
      g.position.set(r.x * S, groundY(r.x, r.y), r.y * S);
      root.add(g);
    } else if (o.type === 'vehicle') {
      const v = o as VehicleObstacle;
      const vGroup = new THREE.Group();
      vGroup.position.set(v.x * S, groundY(v.x, v.y), v.y * S);

      const intactGroup = new THREE.Group();
      const wreckGroup = new THREE.Group();
      wreckGroup.visible = false;

      const vhw = v.hw * S;
      const vhd = v.hd * S;
      const vh = v.h * S;

      const paintCol = new THREE.Color().setRGB(
        Math.min(1, (v.color[0] / 255) * 1.15),
        Math.min(1, (v.color[1] / 255) * 1.15),
        Math.min(1, (v.color[2] / 255) * 1.15),
        THREE.SRGBColorSpace,
      );
      const bodyMat = track(
        new THREE.MeshStandardMaterial({
          color: paintCol,
          map: libs.rustMetal.map,
          bumpMap: libs.rustMetal.bumpMap,
          bumpScale: 0.05,
          roughnessMap: libs.rustMetal.roughnessMap,
          roughness: 0.56,
          metalness: 0.48,
        }),
      );

      const buildCarBody = (targetGroup: THREE.Group, mat: THREE.Material, wrecked: boolean) => {
        const chassis = new THREE.Mesh(
          track(new THREE.BoxGeometry(vhw * 2, vh * 0.52, vhd * 2)),
          mat,
        );
        chassis.position.y = 0.24 + vh * 0.26;
        chassis.castShadow = true;
        chassis.receiveShadow = true;
        targetGroup.add(chassis);

        const alongX = v.facingX !== 0;
        const cabW = alongX ? vhw * 1.05 : vhw * 1.72;
        const cabD = alongX ? vhd * 1.72 : vhd * 1.05;
        const cabOffX = v.variant === 'truck' ? v.facingX * vhw * 0.34 : -v.facingX * vhw * 0.08;
        const cabOffZ = v.variant === 'truck' ? v.facingY * vhd * 0.34 : -v.facingY * vhd * 0.08;

        const cab = new THREE.Mesh(
          track(new THREE.BoxGeometry(cabW, vh * 0.46, cabD)),
          mat,
        );
        cab.position.set(cabOffX, 0.24 + vh * 0.72, cabOffZ);
        if (wrecked) cab.rotation.z = 0.07;
        cab.castShadow = true;
        cab.receiveShadow = true;
        targetGroup.add(cab);

        if (!wrecked) {
          const ws = new THREE.Mesh(
            track(new THREE.BoxGeometry(cabW + 0.04, vh * 0.26, cabD + 0.04)),
            glassMat,
          );
          ws.position.set(cabOffX, 0.24 + vh * 0.74, cabOffZ);
          targetGroup.add(ws);
        }

        // 4 wheels
        const wheelGeo = track(new THREE.CylinderGeometry(0.28, 0.28, 0.22, 10));
        for (const wx of [-1, 1]) {
          for (const wz of [-1, 1]) {
            const wheel = new THREE.Mesh(wheelGeo, rubberMat);
            if (alongX) wheel.rotation.x = Math.PI / 2;
            else wheel.rotation.z = Math.PI / 2;
            wheel.position.set(wx * vhw * 0.62, 0.28, wz * vhd * 0.88);
            wheel.castShadow = true;
            targetGroup.add(wheel);
          }
        }
      };

      if (v.variant === 'jeep' || v.variant === 'tank') {
        spawnAsset(
          intactGroup,
          null,
          v.variant,
          { x: 0, y: 0, z: 0 },
          { gameplayCoords: false },
        ).then((res) => {
          if (!res) return;
          const alongX = v.facingX !== 0;
          const zIsLength = res.localSize.z > res.localSize.x;
          if (alongX) {
            res.group.rotation.y = zIsLength
              ? (v.facingX > 0 ? Math.PI / 2 : -Math.PI / 2)
              : (v.facingX > 0 ? 0 : Math.PI);
          } else {
            res.group.rotation.y = !zIsLength
              ? (v.facingY > 0 ? -Math.PI / 2 : Math.PI / 2)
              : (v.facingY > 0 ? 0 : Math.PI);
          }
          res.group.updateMatrixWorld(true);
          const rotBox = new THREE.Box3().setFromObject(res.group);
          const rotSize = new THREE.Vector3();
          rotBox.getSize(rotSize);
          v.hw = (rotSize.x * 0.48) / S;
          v.hd = (rotSize.z * 0.48) / S;
          v.h = rotSize.y / S;
        });
      } else {
        buildCarBody(intactGroup, bodyMat, false);
      }
      buildCarBody(wreckGroup, charredMat, true);

      const scorch = new THREE.Mesh(
        track(new THREE.CircleGeometry(Math.max(vhw, vhd) * 1.35, 16)),
        vehicleScorchMat,
      );
      scorch.rotation.x = -Math.PI / 2;
      scorch.position.y = 0.03;
      wreckGroup.add(scorch);

      const emberMesh = new THREE.Mesh(
        vehicleEmberGeo,
        track(
          new THREE.MeshStandardMaterial({
            color: 0xff6b24,
            emissive: 0xff5512,
            emissiveIntensity: 2.4,
            roughness: 0.4,
          }),
        ),
      );
      emberMesh.position.set(0, 0.62, 0);
      wreckGroup.add(emberMesh);

      vGroup.add(intactGroup, wreckGroup);
      root.add(vGroup);
      vehicles.push({ data: v, intactGroup, wreckGroup, emberMesh });
    } else if (o.type === 'barrel') {
      const br = o as BarrelObstacle;
      const bGroup = new THREE.Group();
      bGroup.position.set(br.x * S, groundY(br.x, br.y), br.y * S);

      const intactGroup = new THREE.Group();
      const bRad = br.r * S;
      const bH = br.h * S;
      const bMat = br.explosive ? barrelRedMat : barrelBlueMat;
      const drumKey = `${bRad.toFixed(3)}_${bH.toFixed(3)}`;
      let drumGeo = barrelDrumGeoCache.get(drumKey);
      if (!drumGeo) {
        drumGeo = track(new THREE.CylinderGeometry(bRad, bRad, bH, 12));
        barrelDrumGeoCache.set(drumKey, drumGeo);
      }
      const drum = new THREE.Mesh(drumGeo, bMat);
      drum.position.y = bH * 0.5;
      drum.castShadow = true;
      drum.receiveShadow = true;
      intactGroup.add(drum);

      const rimKey = Math.round(bRad * 1000);
      let rimGeo = barrelRimGeoCache.get(rimKey);
      if (!rimGeo) {
        rimGeo = track(new THREE.TorusGeometry(bRad + 0.02, 0.03, 6, 12));
        barrelRimGeoCache.set(rimKey, rimGeo);
      }
      for (const ry of [0.12, bH * 0.5, bH - 0.05]) {
        const rim = new THREE.Mesh(rimGeo, br.explosive && Math.abs(ry - bH * 0.5) < 0.1 ? yellowRimMat : charredMat);
        rim.rotation.x = Math.PI / 2;
        rim.position.y = ry;
        intactGroup.add(rim);
      }

      const wreckGroup = new THREE.Mesh(barrelWreckGeo, barrelWreckMat);
      wreckGroup.rotation.x = -Math.PI / 2;
      wreckGroup.position.y = 0.03;
      wreckGroup.visible = false;

      bGroup.add(intactGroup, wreckGroup);
      root.add(bGroup);
      barrels.push({ data: br, intactGroup, wreckGroup });
    } else if (o.type === 'pole') {
      const p = o as PoleObstacle;
      const pg = new THREE.Group();
      pg.position.set(p.x * S, groundY(p.x, p.y), p.y * S);
      const ph = p.h * S;

      const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.15, ph, 7)), woodMat);
      post.position.y = ph * 0.5;
      post.castShadow = true;
      pg.add(post);

      if (p.hasLight) {
        const armDir = p.facingRight ? 0.75 : -0.75;
        const arm = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.08, 0.85)), steelMat);
        arm.position.set(0, ph - 0.15, armDir * 0.5);
        pg.add(arm);

        const bulb = new THREE.Mesh(
          track(new THREE.SphereGeometry(0.14, 8, 6)),
          track(
            new THREE.MeshStandardMaterial({
              color: 0xffdf9a,
              emissive: 0xffc864,
              emissiveIntensity: 2.2,
            }),
          ),
        );
        bulb.position.set(0, ph - 0.24, armDir);
        pg.add(bulb);

        // Add selective warm sodium PointLights on key streetlamps (desktop GPU budget)
        if (!isSoftwareGl && !isMobile && poleLights.length < 4) {
          const light = new THREE.PointLight(0xffbe6b, 6.5, 16, 1.8);
          light.position.set(0, ph - 0.35, armDir);
          pg.add(light);
          poleLights.push({ light, seed: p.x });
        }
      }
      root.add(pg);
    }
  }

  // 10. Fires (fogueira.glb base + animated Flames + PointLight)
  const fires: FireRig[] = [];
  for (const f of world.fires) {
    const fg = new THREE.Group();
    fg.position.set(f.x * S, groundY(f.x, f.y), f.y * S);

    spawnAsset(
      fg,
      null,
      'fogueira',
      { x: 0, y: 0, z: 0 },
      { rot: f.seed * 0.7, seed: f.seed, gameplayCoords: false },
    );

    const flameMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xffaa33,
        emissive: 0xff5a12,
        emissiveIntensity: 3.0,
        roughness: 0.3,
      }),
    );
    const flames: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const fl = new THREE.Mesh(
        track(new THREE.ConeGeometry(0.24 - i * 0.04, 0.85 - i * 0.16, 6)),
        flameMat,
      );
      fl.position.set((i - 1) * 0.16, 0.48, (i % 2 === 0 ? 1 : -1) * 0.1);
      fg.add(fl);
      flames.push(fl);
    }

    const light = new THREE.PointLight(0xff7d2a, 10, 18, 1.7);
    light.position.set(0, 1.15, 0);
    fg.add(light);

    root.add(fg);
    fires.push({ data: f, light, flames });
  }

  // 11. Scattered Clutter (Rubble, Trash, Tires + GLB troncogrande & troncos) + Extra GLB Props + Boat
  for (const cl of world.clutter) {
    if (cl.kind === 'troncogrande' || cl.kind === 'troncos') {
      spawnAsset(
        root,
        world.obstacles,
        cl.kind,
        { x: cl.x, y: cl.y, z: groundY(cl.x, cl.y) },
        { rot: -cl.rot, seed: cl.seed },
      );
      continue;
    }
    const cg = new THREE.Group();
    cg.position.set(cl.x * S, groundY(cl.x, cl.y), cl.y * S);
    cg.rotation.y = -cl.rot;
    if (cl.kind === 'rubble') {
      for (let i = 0; i < 3; i++) {
        const chunk = new THREE.Mesh(
          track(new THREE.BoxGeometry(0.55, 0.24, 0.38)),
          concreteMat,
        );
        chunk.position.set((i - 1) * 0.42, 0.12, ((i % 2) - 0.5) * 0.35);
        chunk.rotation.set(i * 0.2, i * 0.9, 0.12);
        chunk.castShadow = true;
        chunk.receiveShadow = true;
        cg.add(chunk);
      }
    } else if (cl.kind === 'trash') {
      const bag = new THREE.Mesh(
        track(makeDisplacedGeo(new THREE.DodecahedronGeometry(0.36, 0), cl.seed, 0.22)),
        track(new THREE.MeshStandardMaterial({ color: 0x30363b, roughness: 0.72 })),
      );
      bag.position.set(0, 0.24, 0);
      bag.scale.set(1.2, 0.75, 1);
      bag.castShadow = true;
      cg.add(bag);
    } else {
      const tireGeo = track(new THREE.TorusGeometry(0.32, 0.12, 6, 12));
      for (let i = 0; i < 2; i++) {
        const tire = new THREE.Mesh(tireGeo, rubberMat);
        tire.rotation.x = Math.PI / 2;
        tire.position.set(i * 0.35, 0.12 + i * 0.14, 0);
        tire.castShadow = true;
        cg.add(tire);
      }
    }
    root.add(cg);
  }

  // Extra Biome-Exclusive GLB Landmarks & Props
  const isPropSpotClear = (px: number, py: number, margin: number): boolean => {
    if (
      !world.config.isBaseHub &&
      (Math.hypot(px - world.config.spawn.x, py - world.config.spawn.y) < 160 ||
        Math.hypot(px - world.config.extraction.x, py - world.config.extraction.y) < 160)
    ) {
      return false;
    }
    if (world.streamHalfW > 0 && Math.abs(py - world.streamY) < world.streamHalfW + margin + 12) {
      return false;
    }
    for (const br of world.bridges) {
      if (Math.abs(px - br.x) < br.hw + margin + 16 && Math.abs(py - br.y) < br.hd + margin + 22) {
        return false;
      }
    }
    if (!world.config.isBaseHub) {
      for (const b of world.buildings) {
        if (Math.abs(px - b.x) < b.hw + margin && Math.abs(py - b.y) < b.hd + margin) return false;
      }
    }
    for (const o of world.obstacles) {
      if (o.type === 'building') continue;
      const or = 'r' in o ? o.r : Math.max(o.hw, o.hd);
      if (Math.hypot(px - o.x, py - o.y) < or + margin) return false;
    }
    for (const f of world.fires) {
      if (Math.hypot(px - f.x, py - f.y) < f.radius + margin + 18) return false;
    }
    for (const obj of world.objectives) {
      if (Math.hypot(px - obj.x, py - obj.y) < obj.r + margin + 24) return false;
    }
    for (const pk of world.pickups) {
      if (Math.hypot(px - pk.x, py - pk.y) < margin + 18) return false;
    }
    for (const e of world.enemies) {
      if (Math.hypot(px - e.x, py - e.y) < e.r + margin + 20) return false;
    }
    for (const f of world.fauna) {
      if (Math.hypot(px - f.x, py - f.y) < f.r + margin + 24) return false;
    }
    return true;
  };

  const floatingProps: FloatingProp[] = [];

  if (layout === 'perimeter') {
    // Sector 01 — Rural Quarantine & Farmlands (barns, windmill, well, cornfields, tomato patches, wooden carts, creek rowboat)
    const ruralStructures: Array<{ kind: string; x: number; y: number; rot: number; seed?: number }> = [
      { kind: 'celeiro', x: 1120, y: 1080, rot: 0 },
      { kind: 'celeirofechado', x: 1680, y: 1180, rot: Math.PI / 2 },
      { kind: 'casafechada', x: 620, y: 1220, rot: -0.2 },
      { kind: 'casafechada', x: 1760, y: 520, rot: Math.PI },
      { kind: 'moinho', x: 1240, y: 480, rot: 0.35 },
      { kind: 'poco', x: 960, y: 1420, rot: 0.15 },
    ];
    for (const rs of ruralStructures) {
      spawnAsset(root, world.obstacles, rs.kind, { x: rs.x, y: rs.y }, { rot: rs.rot, seed: rs.seed });
    }

    // Pass-through cornfields (milharal1-5) & tomato garden rows (tomateiro)
    const cornCenters = [
      { cx: 560, cy: 2040 },
      { cx: 1420, cy: 2040 },
      { cx: 1260, cy: 910 },
    ];
    cornCenters.forEach((cc, cIdx) => {
      for (let gx = -1; gx <= 1; gx++) {
        for (let gy = -1; gy <= 1; gy++) {
          spawnAsset(
            root,
            null,
            'milharal',
            { x: cc.cx + gx * 46, y: cc.cy + gy * 46 },
            { rot: (gx + gy + cIdx) * 0.6, seed: cIdx * 11 + gx * 3 + gy },
          );
        }
      }
    });

    const tomatoPatches = [
      { x: 890, y: 1400 },
      { x: 930, y: 1460 },
      { x: 1180, y: 1180 },
      { x: 1230, y: 1220 },
    ];
    tomatoPatches.forEach((tp, idx) => {
      spawnAsset(root, null, 'tomateiro', tp, { rot: idx * 0.8 });
    });

    const ruralProps: Array<{ kind: string; x: number; y: number; rot: number; margin: number; seed?: number }> = [
      { kind: 'carroca', x: 560, y: 660, rot: 0.65, margin: 36, seed: 0 },
      { kind: 'carroca', x: 1190, y: 1200, rot: -0.4, margin: 36, seed: 1 },
      { kind: 'carroca', x: 1860, y: 670, rot: 1.05, margin: 36, seed: 2 },
      { kind: 'bike', x: 670, y: 1265, rot: 0.9, margin: 22 },
      { kind: 'bike', x: 1710, y: 565, rot: -0.6, margin: 22 },
      { kind: 'banco', x: 900, y: 1370, rot: 0.2, margin: 20, seed: 0 },
      { kind: 'banco', x: 1240, y: 540, rot: 1.4, margin: 20, seed: 1 },
      { kind: 'bau', x: 1065, y: 1125, rot: 0.1, margin: 20, seed: 0 },
      { kind: 'bau', x: 1625, y: 1215, rot: -0.3, margin: 20, seed: 1 },
      { kind: 'cerca', x: 640, y: world.roadY - world.roadHalfW - 26, rot: 0, margin: 30 },
      { kind: 'cerca', x: 1480, y: world.roadY + world.roadHalfW + 26, rot: 0, margin: 30 },
      { kind: 'cerca', x: 610, y: 1640, rot: 0.25, margin: 30 },
      { kind: 'placaatencao', x: 740, y: world.roadY + world.roadHalfW + 14, rot: 0, margin: 18 },
      { kind: 'placapare', x: 1660, y: world.roadY - world.roadHalfW - 14, rot: Math.PI, margin: 18 },
    ];
    for (const rp of ruralProps) {
      if (isPropSpotClear(rp.x, rp.y, rp.margin)) {
        spawnAsset(root, world.obstacles, rp.kind, { x: rp.x, y: rp.y }, { rot: rp.rot, seed: rp.seed });
      }
    }

    if (hasStream) {
      spawnAsset(
        root,
        null,
        'bote',
        { x: 1180, y: world.streamY, z: -0.14 },
        { rot: 0.38 },
      ).then((res) => {
        if (res) {
          floatingProps.push({
            group: res.group,
            baseY: res.group.position.y,
            seed: 1.7,
          });
        }
      });
    }
  } else if (layout === 'industrial') {
    // Sector 02 — Industrial Complex & Central Freight Yard (locomotive + train cars, urban blocks, sidewalks, semaphores, water tower)
    const trainFormation: Array<{ kind: string; y: number; seed?: number }> = [
      { kind: 'locomotiva', y: 680 },
      { kind: 'vagao', y: 890, seed: 0 },
      { kind: 'vagao', y: 1090, seed: 1 },
      { kind: 'trem', y: 1460 },
      { kind: 'vagao', y: 1990, seed: 2 },
      { kind: 'vagao', y: 2190, seed: 4 },
    ];
    for (const tc of trainFormation) {
      spawnAsset(root, world.obstacles, tc.kind, { x: world.railX, y: tc.y }, { rot: Math.PI / 2, seed: tc.seed });
    }

    const industrialBlocks = [
      { x: 680, y: 560, rot: 0, seed: 0 },
      { x: 1960, y: 660, rot: Math.PI / 2, seed: 1 },
      { x: 640, y: 1220, rot: -Math.PI / 2, seed: 2 },
      { x: 1960, y: 1340, rot: Math.PI, seed: 3 },
      { x: 720, y: 2140, rot: 0, seed: 1 },
      { x: 1880, y: 2140, rot: Math.PI / 2, seed: 2 },
    ];
    for (const ib of industrialBlocks) {
      spawnAsset(root, world.obstacles, 'prediofechado', { x: ib.x, y: ib.y }, { rot: ib.rot, seed: ib.seed });
    }

    spawnAsset(root, world.obstacles, 'caixadagua', { x: world.railX - 150, y: 1420 }, { rot: 0.4 });

    // Sidewalks lining the wide southern industrial avenue (pass-through)
    const sidewalkXs = [440, 680, 920, 1520, 1760, 2000, 2240];
    sidewalkXs.forEach((sx, idx) => {
      spawnAsset(
        root,
        null,
        'calcada',
        { x: sx, y: world.roadY - world.roadHalfW - 22 },
        { rot: 0, seed: idx },
      );
      spawnAsset(
        root,
        null,
        'calcada',
        { x: sx, y: world.roadY + world.roadHalfW + 22 },
        { rot: Math.PI, seed: idx + 1 },
      );
    });

    const industrialProps: Array<{ kind: string; x: number; y: number; rot: number; margin: number; seed?: number }> = [
      { kind: 'semaforo', x: world.railX - 64, y: world.roadY + world.roadHalfW + 18, rot: 0, margin: 16 },
      { kind: 'semaforo', x: world.railX + 64, y: world.roadY - world.roadHalfW - 18, rot: Math.PI, margin: 16 },
      { kind: 'semaforo', x: 760, y: world.roadY + world.roadHalfW + 18, rot: 0, margin: 16 },
      { kind: 'semaforo', x: 1880, y: world.roadY - world.roadHalfW - 18, rot: Math.PI, margin: 16 },
      { kind: 'placapare', x: world.railX - 88, y: world.roadY - world.roadHalfW - 14, rot: -Math.PI / 2, margin: 16 },
      { kind: 'placapare', x: world.railX + 88, y: world.roadY + world.roadHalfW + 14, rot: Math.PI / 2, margin: 16 },
      { kind: 'placaatencao', x: 1120, y: world.roadY + world.roadHalfW + 14, rot: 0, margin: 16 },
      { kind: 'placaatencao', x: 1500, y: world.roadY - world.roadHalfW - 14, rot: Math.PI, margin: 16 },
      { kind: 'bau', x: 640, y: 1140, rot: 0.2, margin: 20, seed: 0 },
      { kind: 'bau', x: 1920, y: 1260, rot: -0.4, margin: 20, seed: 1 },
      { kind: 'banco', x: 720, y: world.roadY - world.roadHalfW - 26, rot: 0, margin: 18, seed: 0 },
      { kind: 'banco', x: 1820, y: world.roadY + world.roadHalfW + 26, rot: Math.PI, margin: 18, seed: 1 },
      { kind: 'cerca', x: world.railX + 110, y: 640, rot: Math.PI / 2, margin: 30 },
    ];
    for (const ip of industrialProps) {
      if (isPropSpotClear(ip.x, ip.y, ip.margin)) {
        spawnAsset(root, world.obstacles, ip.kind, { x: ip.x, y: ip.y }, { rot: ip.rot, seed: ip.seed });
      }
    }
  } else if (layout === 'hydro_plant') {
    // Sector 03 — Hydroelectric Plant & Frozen Dam (surge towers, turbine halls, guardhouses, 4 canal vessels + lifeboats)
    const hydroTowers = [
      { x: 660, y: 1140, rot: 0.25 },
      { x: 1420, y: 1140, rot: -0.4 },
      { x: 2120, y: 1140, rot: 0.7 },
      { x: 1380, y: 1680, rot: 0.1 },
    ];
    for (const ht of hydroTowers) {
      spawnAsset(root, world.obstacles, 'caixadagua', { x: ht.x, y: ht.y }, { rot: ht.rot });
    }

    const turbineHalls = [
      { x: 820, y: 760, rot: 0, seed: 0 },
      { x: 1960, y: 760, rot: Math.PI / 2, seed: 1 },
      { x: 620, y: 2020, rot: -Math.PI / 2, seed: 2 },
      { x: 1320, y: 2120, rot: Math.PI, seed: 3 },
      { x: 2140, y: 2060, rot: 0, seed: 1 },
    ];
    for (const th of turbineHalls) {
      spawnAsset(root, world.obstacles, 'prediofechado', { x: th.x, y: th.y }, { rot: th.rot, seed: th.seed });
    }

    spawnAsset(root, world.obstacles, 'casafechada', { x: 980, y: 1680 }, { rot: Math.PI / 2 });
    spawnAsset(root, world.obstacles, 'casafechada', { x: 1820, y: 1680 }, { rot: -Math.PI / 2 });

    const hydroProps: Array<{ kind: string; x: number; y: number; rot: number; margin: number; seed?: number }> = [
      { kind: 'poco', x: 1540, y: 1120, rot: 0.2, margin: 30 },
      { kind: 'bau', x: 540, y: 1185, rot: 0.1, margin: 20, seed: 0 },
      { kind: 'bau', x: 1140, y: 1640, rot: -0.2, margin: 20, seed: 1 },
      { kind: 'bau', x: 1740, y: 1185, rot: 0.4, margin: 20, seed: 0 },
      { kind: 'bau', x: 2340, y: 1640, rot: -0.3, margin: 20, seed: 1 },
      { kind: 'banco', x: 820, y: world.roadY + world.roadHalfW + 22, rot: 0, margin: 20, seed: 0 },
      { kind: 'banco', x: 1960, y: world.roadY + world.roadHalfW + 22, rot: 0, margin: 20, seed: 1 },
      { kind: 'placaatencao', x: 430, y: 1210, rot: 0, margin: 16 },
      { kind: 'placaatencao', x: 1630, y: 1210, rot: 0, margin: 16 },
      { kind: 'placapare', x: 1125, y: 1615, rot: Math.PI, margin: 16 },
      { kind: 'cerca', x: 920, y: 1190, rot: 0, margin: 28 },
      { kind: 'cerca', x: 1860, y: 1190, rot: 0, margin: 28 },
    ];
    for (const hp of hydroProps) {
      if (isPropSpotClear(hp.x, hp.y, hp.margin)) {
        spawnAsset(root, world.obstacles, hp.kind, { x: hp.x, y: hp.y }, { rot: hp.rot, seed: hp.seed });
      }
    }

    // Vessels anchored cleanly between the 4 dam bridges (bridges at x = 480, 1080, 1680, 2280)
    if (hasStream) {
      const fleet: Array<{ kind: 'barco' | 'bote'; x: number; y: number; rot: number; seed: number }> = [
        { kind: 'barco', x: 220, y: world.streamY + 12, rot: 0.2, seed: 1 },
        { kind: 'barco', x: 780, y: world.streamY - 14, rot: -0.25, seed: 2 },
        { kind: 'barco', x: 1380, y: world.streamY + 18, rot: 0.18, seed: 3 },
        { kind: 'barco', x: 1980, y: world.streamY - 12, rot: -0.22, seed: 4 },
        { kind: 'bote', x: 2540, y: world.streamY + 10, rot: 0.42, seed: 5 },
        { kind: 'bote', x: 840, y: world.streamY + 48, rot: -0.35, seed: 6 },
      ];
      for (const ship of fleet) {
        spawnAsset(
          root,
          null,
          ship.kind,
          { x: ship.x, y: ship.y, z: -0.14 },
          { rot: ship.rot, seed: ship.seed },
        ).then((res) => {
          if (res) {
            floatingProps.push({
              group: res.group,
              baseY: res.group.position.y,
              seed: ship.seed * 0.9,
            });
          }
        });
      }
    }
  } else if (layout === 'canyon_coast') {
    // Sector 04 — Serra do Cânion (elevated plateau strongholds, windmill bluff, oasis palm groves, sunken gorge fleet)
    const canyonLandmarks: Array<{ kind: string; x: number; y: number; rot: number; seed?: number }> = [
      { kind: 'prediofechado', x: 1410, y: 960, rot: 0.15, seed: 0 },
      { kind: 'caixadagua', x: 1760, y: 960, rot: -0.4, seed: 0 },
      { kind: 'moinho', x: 720, y: 2240, rot: 0.35, seed: 0 },
      { kind: 'casafechada', x: 870, y: 2140, rot: -0.3, seed: 0 },
      { kind: 'celeirofechado', x: 2460, y: 2480, rot: Math.PI / 2, seed: 0 },
      { kind: 'poco', x: 2280, y: 2460, rot: 0.2, seed: 0 },
      { kind: 'prediofechado', x: 2500, y: 1080, rot: -Math.PI / 2, seed: 2 },
      { kind: 'caixadagua', x: 2660, y: 1080, rot: 0.5, seed: 0 },
      { kind: 'casafechada', x: 1120, y: 1450, rot: 0, seed: 0 },
      { kind: 'casafechada', x: 2080, y: 1890, rot: Math.PI, seed: 0 },
      { kind: 'prediofechado', x: 2710, y: 490, rot: Math.PI * 0.75, seed: 3 },
    ];
    for (const clm of canyonLandmarks) {
      spawnAsset(
        root,
        world.obstacles,
        clm.kind,
        { x: clm.x, y: clm.y, z: groundY(clm.x, clm.y) },
        { rot: clm.rot, seed: clm.seed },
      );
    }

    // Lush palm tree groves (coqueiro1-2) along both banks of the sunken oasis river
    const palmSpots: Array<{ x: number; y: number; seed: number }> = [
      { x: 280, y: world.streamY - 125, seed: 1 },
      { x: 430, y: world.streamY + 130, seed: 2 },
      { x: 860, y: world.streamY - 132, seed: 3 },
      { x: 960, y: world.streamY + 128, seed: 4 },
      { x: 1260, y: world.streamY + 134, seed: 5 },
      { x: 1380, y: world.streamY - 135, seed: 6 },
      { x: 1840, y: world.streamY - 132, seed: 7 },
      { x: 1940, y: world.streamY + 128, seed: 8 },
      { x: 2280, y: world.streamY - 130, seed: 9 },
      { x: 2360, y: world.streamY + 132, seed: 10 },
      { x: 2790, y: world.streamY - 128, seed: 11 },
      { x: 2920, y: world.streamY + 130, seed: 12 },
    ];
    for (const ps of palmSpots) {
      if (isPropSpotClear(ps.x, ps.y, 26)) {
        spawnAsset(
          root,
          world.obstacles,
          'coqueiro',
          { x: ps.x, y: ps.y, z: groundY(ps.x, ps.y) },
          { rot: ps.seed * 0.85, seed: ps.seed, castShadow: !isMobile && !isSoftwareGl },
        );
      }
    }

    // Pass-through dry desert brush terraces (milharal1-5) around oasis banks & valley landing
    const terraceCenters = [
      { cx: 520, cy: 2560 },
      { cx: 1280, cy: 1980 },
      { cx: 2140, cy: 2180 },
    ];
    terraceCenters.forEach((tc, cIdx) => {
      for (let gx = -1; gx <= 1; gx++) {
        for (let gy = -1; gy <= 1; gy++) {
          const mx = tc.cx + gx * 48;
          const my = tc.cy + gy * 48;
          spawnAsset(
            root,
            null,
            'milharal',
            { x: mx, y: my, z: groundY(mx, my) },
            { rot: (gx + gy + cIdx) * 0.7, seed: cIdx * 13 + gx * 3 + gy },
          );
        }
      }
    });

    const canyonProps: Array<{ kind: string; x: number; y: number; rot: number; margin: number; seed?: number }> = [
      { kind: 'carroca', x: 380, y: 2790, rot: 0.45, margin: 34, seed: 0 },
      { kind: 'carroca', x: 960, y: 2240, rot: -0.6, margin: 34, seed: 1 },
      { kind: 'carroca', x: 2360, y: 2540, rot: 1.1, margin: 34, seed: 2 },
      { kind: 'bau', x: 640, y: 1810, rot: 0.2, margin: 20, seed: 0 },
      { kind: 'bau', x: 1520, y: 1040, rot: -0.3, margin: 20, seed: 1 },
      { kind: 'bau', x: 2580, y: 1030, rot: 0.5, margin: 20, seed: 0 },
      { kind: 'bau', x: 2780, y: 420, rot: -0.2, margin: 20, seed: 1 },
      { kind: 'banco', x: 790, y: 2210, rot: 0.2, margin: 20, seed: 0 },
      { kind: 'banco', x: 1580, y: 1120, rot: Math.PI / 2, margin: 20, seed: 1 },
      { kind: 'cerca', x: 1040, y: 1480, rot: 0, margin: 28 },
      { kind: 'cerca', x: 2140, y: 1840, rot: 0, margin: 28 },
      { kind: 'placaatencao', x: 580, y: 1850, rot: 0, margin: 18 },
      { kind: 'placaatencao', x: 1540, y: 1470, rot: Math.PI, margin: 18 },
      { kind: 'placapare', x: 2510, y: 1840, rot: 0, margin: 18 },
    ];
    for (const cp of canyonProps) {
      if (isPropSpotClear(cp.x, cp.y, cp.margin)) {
        spawnAsset(
          root,
          world.obstacles,
          cp.kind,
          { x: cp.x, y: cp.y, z: groundY(cp.x, cp.y) },
          { rot: cp.rot, seed: cp.seed },
        );
      }
    }

    // Boats & skiffs anchored in the sunken oasis gorge between bridges (bridges at x = 640, 1600, 2560)
    if (hasStream) {
      const oasisFleet: Array<{ kind: 'barco' | 'bote'; x: number; y: number; rot: number; seed: number }> = [
        { kind: 'barco', x: 320, y: world.streamY + 8, rot: 0.16, seed: 1 },
        { kind: 'barco', x: 1120, y: world.streamY - 12, rot: -0.22, seed: 2 },
        { kind: 'barco', x: 2080, y: world.streamY + 14, rot: 0.24, seed: 3 },
        { kind: 'bote', x: 1040, y: world.streamY + 40, rot: -0.32, seed: 4 },
        { kind: 'bote', x: 2880, y: world.streamY - 10, rot: 0.4, seed: 5 },
      ];
      for (const ship of oasisFleet) {
        spawnAsset(
          root,
          null,
          ship.kind,
          { x: ship.x, y: ship.y, z: -10 * S - 0.10 },
          { rot: ship.rot, seed: ship.seed },
        ).then((res) => {
          if (res) {
            floatingProps.push({
              group: res.group,
              baseY: res.group.position.y,
              seed: ship.seed * 0.9,
            });
          }
        });
      }
    }
  } else if (layout === 'urban_harbor') {
    // Sector 05 — Distrito Portuário (dense apartment blocks, sidewalks, traffic lights, harbor dockyard crates & moored fleet)
    const cityBlocks = [
      { x: 520, y: 2120, rot: 0, seed: 0 },
      { x: 1180, y: 2240, rot: Math.PI / 2, seed: 1 },
      { x: 2120, y: 2280, rot: Math.PI, seed: 2 },
      { x: 2760, y: 2140, rot: -Math.PI / 2, seed: 3 },
      { x: 480, y: 1200, rot: Math.PI / 2, seed: 1 },
      { x: 1120, y: 1080, rot: 0, seed: 2 },
      { x: 2080, y: 1100, rot: Math.PI, seed: 3 },
      { x: 2720, y: 1220, rot: -Math.PI / 2, seed: 0 },
      { x: 1140, y: 240, rot: 0, seed: 2 },
      { x: 2040, y: 240, rot: Math.PI, seed: 0 },
    ];
    for (const cb of cityBlocks) {
      spawnAsset(root, world.obstacles, 'prediofechado', { x: cb.x, y: cb.y }, { rot: cb.rot, seed: cb.seed });
    }

    const urbanHouses = [
      { x: 360, y: 240, rot: 0.15 },
      { x: 2280, y: 240, rot: -0.2 },
      { x: 1600, y: 2560, rot: Math.PI },
    ];
    for (const uh of urbanHouses) {
      spawnAsset(root, world.obstacles, 'casafechada', { x: uh.x, y: uh.y }, { rot: uh.rot });
    }

    const waterTowers = [
      { x: 860, y: 2540, rot: 0.2 },
      { x: 1600, y: 1980, rot: -0.5 },
      { x: 2420, y: 1900, rot: 0.8 },
      { x: 880, y: 840, rot: -0.3 },
      { x: 2320, y: 840, rot: 0.45 },
    ];
    for (const wt of waterTowers) {
      spawnAsset(root, world.obstacles, 'caixadagua', { x: wt.x, y: wt.y }, { rot: wt.rot });
    }

    // Continuous urban sidewalks lining both edges of the coastal boulevard (pass-through)
    const boulevardSidewalkXs = [260, 540, 820, 1100, 1380, 1660, 1940, 2220, 2500, 2780];
    boulevardSidewalkXs.forEach((sx, idx) => {
      spawnAsset(
        root,
        null,
        'calcada',
        { x: sx, y: world.roadY - world.roadHalfW - 22 },
        { rot: 0, seed: idx },
      );
      spawnAsset(
        root,
        null,
        'calcada',
        { x: sx, y: world.roadY + world.roadHalfW + 22 },
        { rot: Math.PI, seed: idx + 1 },
      );
    });

    // Small survivor rooftop/courtyard planter row beside southern residential house
    const urbanPlanters = [
      { x: 1520, y: 2630 },
      { x: 1560, y: 2645 },
      { x: 1640, y: 2645 },
      { x: 1680, y: 2630 },
    ];
    urbanPlanters.forEach((up, idx) => {
      spawnAsset(root, null, 'tomateiro', up, { rot: idx * 0.7 });
    });

    const harborProps: Array<{ kind: string; x: number; y: number; rot: number; margin: number; seed?: number }> = [
      { kind: 'semaforo', x: 680, y: world.roadY + world.roadHalfW + 18, rot: 0, margin: 16 },
      { kind: 'semaforo', x: 1600, y: world.roadY - world.roadHalfW - 18, rot: Math.PI, margin: 16 },
      { kind: 'semaforo', x: 2520, y: world.roadY + world.roadHalfW + 18, rot: 0, margin: 16 },
      { kind: 'placapare', x: 620, y: world.roadY - world.roadHalfW - 14, rot: -Math.PI / 2, margin: 16 },
      { kind: 'placapare', x: 1660, y: world.roadY + world.roadHalfW + 14, rot: Math.PI / 2, margin: 16 },
      { kind: 'placaatencao', x: 580, y: 740, rot: 0, margin: 16 },
      { kind: 'placaatencao', x: 1500, y: 740, rot: 0, margin: 16 },
      { kind: 'placaatencao', x: 2420, y: 740, rot: 0, margin: 16 },
      { kind: 'bike', x: 480, y: world.roadY + world.roadHalfW + 30, rot: 0.85, margin: 18 },
      { kind: 'bike', x: 1660, y: 2500, rot: -0.5, margin: 18 },
      { kind: 'bike', x: 2220, y: 295, rot: 1.1, margin: 18 },
      { kind: 'banco', x: 920, y: world.roadY - world.roadHalfW - 28, rot: 0, margin: 18, seed: 0 },
      { kind: 'banco', x: 1880, y: world.roadY + world.roadHalfW + 28, rot: Math.PI, margin: 18, seed: 1 },
      { kind: 'banco', x: 1470, y: 1020, rot: 0.2, margin: 18, seed: 0 },
      { kind: 'bau', x: 980, y: 740, rot: 0.15, margin: 20, seed: 0 },
      { kind: 'bau', x: 2180, y: 740, rot: -0.25, margin: 20, seed: 1 },
      { kind: 'bau', x: 1520, y: 1210, rot: 0.3, margin: 20, seed: 0 },
      { kind: 'bau', x: 2660, y: 310, rot: -0.15, margin: 20, seed: 1 },
      { kind: 'caixa', x: 1030, y: 745, rot: 0.2, margin: 20, seed: 0 },
      { kind: 'caixa', x: 1065, y: 745, rot: -0.1, margin: 20, seed: 1 },
      { kind: 'caixa', x: 2120, y: 745, rot: 0.4, margin: 20, seed: 0 },
      { kind: 'caixa', x: 2610, y: 315, rot: 0.1, margin: 20, seed: 1 },
    ];
    for (const hp of harborProps) {
      if (isPropSpotClear(hp.x, hp.y, hp.margin)) {
        spawnAsset(root, world.obstacles, hp.kind, { x: hp.x, y: hp.y }, { rot: hp.rot, seed: hp.seed });
      }
    }

    // Boats & patrol skiffs moored cleanly in the Harbor Canal between the 3 bridges (bridges at x = 680, 1600, 2520)
    if (hasStream) {
      const harborFleet: Array<{ kind: 'barco' | 'bote'; x: number; y: number; rot: number; seed: number }> = [
        { kind: 'barco', x: 290, y: world.streamY + 10, rot: 0.18, seed: 1 },
        { kind: 'barco', x: 1140, y: world.streamY - 12, rot: -0.22, seed: 2 },
        { kind: 'barco', x: 2060, y: world.streamY + 14, rot: 0.2, seed: 3 },
        { kind: 'barco', x: 2890, y: world.streamY - 8, rot: -0.16, seed: 4 },
        { kind: 'bote', x: 1060, y: world.streamY + 48, rot: -0.35, seed: 5 },
        { kind: 'bote', x: 2140, y: world.streamY - 46, rot: 0.32, seed: 6 },
      ];
      for (const ship of harborFleet) {
        spawnAsset(
          root,
          null,
          ship.kind,
          { x: ship.x, y: ship.y, z: -0.14 },
          { rot: ship.rot, seed: ship.seed },
        ).then((res) => {
          if (res) {
            floatingProps.push({
              group: res.group,
              baseY: res.group.position.y,
              seed: ship.seed * 0.9,
            });
          }
        });
      }
    }
  } else if (layout === 'base_outpost') {
    // Secure warehouse props: storage, staging benches, and a vehicle by the exit.
    const baseProps: Array<{ kind: string; x: number; y: number; rot: number; margin: number; seed?: number }> = [
      { kind: 'bau', x: 250, y: 455, rot: Math.PI / 2, margin: 14, seed: 0 },
      { kind: 'bau', x: 250, y: 490, rot: Math.PI / 2, margin: 14, seed: 1 },
      { kind: 'banco', x: 405, y: 420, rot: 0.4, margin: 16, seed: 0 },
      { kind: 'banco', x: 515, y: 420, rot: -0.4, margin: 16, seed: 1 },
      { kind: 'caixa', x: 610, y: 555, rot: 0.2, margin: 16, seed: 0 },
      { kind: 'caixa', x: 640, y: 555, rot: -0.1, margin: 16, seed: 1 },
      { kind: 'jeep', x: 790, y: 760, rot: Math.PI * 0.85, margin: 28 },
      { kind: 'placaatencao', x: 525, y: 745, rot: 0, margin: 14 },
      { kind: 'placapare', x: 395, y: 745, rot: 0, margin: 14 },
    ];
    for (const bp of baseProps) {
      if (isPropSpotClear(bp.x, bp.y, bp.margin)) {
        spawnAsset(root, world.obstacles, bp.kind, { x: bp.x, y: bp.y }, {
          rot: bp.rot,
          seed: bp.seed,
        });
      }
    }
  }

  // Roadside & center-map weathered wooden fences (InstancedMesh built directly from FenceObstacle colliders for 1:1 parity)
  const fenceObstacles = world.obstacles.filter((o): o is FenceObstacle => o.type === 'fence');
  const fenceDebugGroup = new THREE.Group();
  fenceDebugGroup.visible = false;
  root.add(fenceDebugGroup);

  const totalFencePosts = fenceObstacles.reduce((acc, f) => acc + f.panels + 1, 0);
  const totalFenceRails = fenceObstacles.reduce((acc, f) => acc + f.panels * 2, 0);

  if (totalFencePosts > 0 && totalFenceRails > 0) {
    const fPostGeo = track(new THREE.BoxGeometry(0.14, 1.15, 0.14));
    const fRailGeo = track(new THREE.BoxGeometry(2.6, 0.1, 0.08));
    const fencePostInst = new THREE.InstancedMesh(fPostGeo, woodMat, totalFencePosts);
    const fenceRailInst = new THREE.InstancedMesh(fRailGeo, woodMat, totalFenceRails);
    fencePostInst.castShadow = true;
    fencePostInst.receiveShadow = true;
    fenceRailInst.castShadow = true;
    fenceRailInst.receiveShadow = true;

    const debugLineMat = track(
      new THREE.LineBasicMaterial({ color: 0x39ff88, transparent: true, opacity: 0.92 }),
    );
    const fenceBaseMat4 = new THREE.Matrix4();
    const localMat4 = new THREE.Matrix4();
    const combinedMat4 = new THREE.Matrix4();
    let postIdx = 0;
    let railIdx = 0;

    for (const f of fenceObstacles) {
      const fx = f.x * S;
      const fy = groundY(f.x, f.y);
      const fz = f.y * S;
      const fyRot = -f.rot;
      const panelSpanM = (f.hw * 2 * S) / Math.max(1, f.panels);
      const startLocalX = -f.hw * S;

      fenceBaseMat4.makeRotationY(fyRot);
      fenceBaseMat4.setPosition(fx, fy, fz);

      for (let i = 0; i <= f.panels; i++) {
        localMat4.makeTranslation(startLocalX + i * panelSpanM, 0.55, 0);
        combinedMat4.multiplyMatrices(fenceBaseMat4, localMat4);
        fencePostInst.setMatrixAt(postIdx++, combinedMat4);

        if (i < f.panels) {
          for (const ry of [0.42, 0.84]) {
            localMat4.makeTranslation(startLocalX + (i + 0.5) * panelSpanM, ry, 0);
            combinedMat4.multiplyMatrices(fenceBaseMat4, localMat4);
            fenceRailInst.setMatrixAt(railIdx++, combinedMat4);
          }
        }
      }

      const dbgBoxGeo = track(new THREE.BoxGeometry(f.hw * 2 * S, f.h * S, f.hd * 2 * S));
      const dbgEdgeGeo = track(new THREE.EdgesGeometry(dbgBoxGeo));
      const dbgLines = new THREE.LineSegments(dbgEdgeGeo, debugLineMat);
      dbgLines.position.set(fx, fy + (f.h * S) * 0.5, fz);
      dbgLines.rotation.y = fyRot;
      fenceDebugGroup.add(dbgLines);
    }

    fencePostInst.count = postIdx;
    fenceRailInst.count = railIdx;
    fencePostInst.computeBoundingSphere();
    fenceRailInst.computeBoundingSphere();
    root.add(fencePostInst, fenceRailInst);
  }

  // Instanced undergrowth / low scrub grass tufts (biome-specific density & color)
  const tuftGeo = track(new THREE.ConeGeometry(0.24, 0.55, 4));
  tuftGeo.translate(0, 0.25, 0);
  const tuftMat = track(
    new THREE.MeshStandardMaterial({
      color: isSnow
        ? 0x9aa8b0
        : layout === 'industrial'
          ? 0x3e4236
          : layout === 'urban_harbor'
            ? 0x384b44
            : layout === 'canyon_coast'
              ? 0x7d7444
              : 0x5c683d,
      roughness: 0.92,
    }),
  );
  const tuftRng = createRng(9123);
  const tuftCount =
    layout === 'base_outpost'
      ? 0
      : layout === 'industrial'
        ? 120
        : layout === 'urban_harbor'
          ? 135
          : layout === 'hydro_plant'
            ? 200
            : layout === 'canyon_coast'
              ? 220
              : 240;
  const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftCount);
  const cTmp = new THREE.Color();
  let placedTufts = 0;
  for (let i = 0; i < 950 && placedTufts < tuftCount; i++) {
    const wx = 4 + tuftRng() * (worldMeters - 8);
    const wz = 4 + tuftRng() * (worldMeters - 8);
    if (
      (hasRoad && Math.abs(wz - roadZ) < roadW * 0.6) ||
      (hasStream && Math.abs(wz - streamZ) < streamHalfZM + 1.5) ||
      (hasRail && Math.abs(wx - railX) < railHalfXM + 1.2)
    ) {
      continue;
    }
    dummy.position.set(wx, groundY(wx / S, wz / S), wz);
    dummy.rotation.set(tuftRng() * 0.25 - 0.12, tuftRng() * Math.PI * 2, tuftRng() * 0.25 - 0.12);
    const sc = 0.65 + tuftRng() * 0.85;
    dummy.scale.set(sc, sc * (0.7 + tuftRng() * 0.6), sc);
    dummy.updateMatrix();
    tufts.setMatrixAt(placedTufts, dummy.matrix);
    if (isSnow) {
      cTmp.setHSL(0.55 + tuftRng() * 0.04, 0.10, 0.56 + tuftRng() * 0.14);
    } else if (layout === 'industrial') {
      cTmp.setHSL(0.14 + tuftRng() * 0.05, 0.18, 0.20 + tuftRng() * 0.10);
    } else if (layout === 'urban_harbor') {
      cTmp.setHSL(0.42 + tuftRng() * 0.06, 0.20, 0.20 + tuftRng() * 0.10);
    } else if (layout === 'canyon_coast') {
      cTmp.setHSL(0.11 + tuftRng() * 0.06, 0.34, 0.32 + tuftRng() * 0.14);
    } else {
      cTmp.setHSL(0.22 + tuftRng() * 0.06, 0.30, 0.28 + tuftRng() * 0.14);
    }
    tufts.setColorAt(placedTufts, cTmp);
    placedTufts++;
  }
  tufts.count = placedTufts;
  tufts.receiveShadow = true;
  tufts.computeBoundingSphere();
  root.add(tufts);

  // 12. Extraction Zone Pad + Beacons (omitted visually inside Safe Base Hub)
  const ex = world.config.extraction.x * S;
  const ez = world.config.extraction.y * S;
  const extBaseY = groundY(world.config.extraction.x, world.config.extraction.y);
  const er = world.config.extractionRadius * S;
  const extractionRingMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x7a8072,
      emissive: 0x2a3828,
      emissiveIntensity: 0.5,
      roughness: 0.72,
    }),
  );
  const padRing = new THREE.Mesh(
    track(new THREE.RingGeometry(er * 0.86, er, 32)),
    extractionRingMat,
  );
  padRing.rotation.x = -Math.PI / 2;
  padRing.position.set(ex, extBaseY + 0.04, ez);
  padRing.visible = !world.config.isBaseHub;
  root.add(padRing);

  const extractionProgressRing = new THREE.Mesh(
    track(new THREE.RingGeometry(er * 0.62, er * 0.78, 32)),
    track(
      new THREE.MeshBasicMaterial({
        color: 0x8ef086,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      }),
    ),
  );
  extractionProgressRing.rotation.x = -Math.PI / 2;
  extractionProgressRing.position.set(ex, extBaseY + 0.048, ez);
  extractionProgressRing.visible = false;
  root.add(extractionProgressRing);

  const extractionBeacons: THREE.MeshStandardMaterial[] = [];
  if (!world.config.isBaseHub) {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
      const bMat = track(
        new THREE.MeshStandardMaterial({
          color: 0xc29e3c,
          emissive: 0x705820,
          emissiveIntensity: 1.4,
          roughness: 0.4,
        }),
      );
      extractionBeacons.push(bMat);
      const beacon = new THREE.Mesh(track(new THREE.CylinderGeometry(0.14, 0.18, 0.35, 8)), bMat);
      beacon.position.set(ex + Math.cos(a) * er, extBaseY + 0.18, ez + Math.sin(a) * er);
      beacon.castShadow = true;
      root.add(beacon);
    }
  }

  // 13. Pickups & Enemies
  const pickupMeshes = new Map<number, THREE.Group>();
  const ammoBoxGeo = track(new THREE.BoxGeometry(0.62, 0.38, 0.42));
  const ammoMat = track(
    new THREE.MeshStandardMaterial({ color: 0x5c6d42, roughness: 0.72, metalness: 0.25, envMapIntensity: 0.4 }),
  );
  const medGeo = track(new THREE.BoxGeometry(0.56, 0.36, 0.56));
  const medMat = track(
    new THREE.MeshStandardMaterial({ color: 0x8e9288, roughness: 0.82, metalness: 0.05, envMapIntensity: 0.35 }),
  );
  const crossMat = track(new THREE.MeshStandardMaterial({ color: 0x9b2e26, roughness: 0.65 }));

  const createPickupGroup = (k: Pickup) => {
    const pg = new THREE.Group();
    if (k.kind === 'ammo') {
      const box = new THREE.Mesh(ammoBoxGeo, ammoMat);
      box.castShadow = true;
      pg.add(box);
    } else {
      const box = new THREE.Mesh(medGeo, medMat);
      box.castShadow = true;
      pg.add(box);
      const c1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.08, 0.12)), crossMat);
      c1.position.y = 0.2;
      const c2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, 0.08, 0.36)), crossMat);
      c2.position.y = 0.2;
      pg.add(c1, c2);
    }
    pg.position.set(k.x * S, groundY(k.x, k.y) + 0.35, k.y * S);
    root.add(pg);
    pickupMeshes.set(k.id, pg);
  };

  for (const k of world.pickups) {
    createPickupGroup(k);
  }

  const enemyRigs = new Map<number, CharacterRig>();
  for (const e of world.enemies) {
    const def = ENEMY_DEFS[e.kind];
    const rig = buildCharacterRig({
      scale: e.sc,
      palette: def.palette,
      hasWeapon: def.hasWeapon,
      isPlayer: false,
      isTank:
        e.kind === 'tank' ||
        e.kind === 'boss_alfa' ||
        e.kind === 'boss_beta' ||
        e.kind === 'boss_omega' ||
        e.kind === 'boss_nemesis',
      enemyKind: e.kind,
      variantSeed: e.isBoss ? undefined : e.id,
    });
    rig.root.position.set(e.x * S, getGroundWorldZ(world, e.x, e.y) * S, e.y * S);
    root.add(rig.root);
    enemyRigs.set(e.id, rig);
  }

  // Fauna GLB Rigs (including dynamic summons like Boss Omega wolves)
  const faunaRigs = new Map<number, FaunaRig>();
  for (const f of world.fauna) {
    createFaunaRig(f, world, root, faunaRigs, track);
  }

  // 14. Physical Quarantine Perimeter Wall around the Playable Quadrant (0..worldMeters)
  const perimeterPanelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x5c625c,
      map: libs.corrugated.map,
      bumpMap: libs.corrugated.bumpMap,
      bumpScale: 0.1,
      roughnessMap: libs.corrugated.roughnessMap,
      roughness: 0.78,
      metalness: 0.38,
      envMapIntensity: 0.5,
    }),
  );
  const hazardYellowMat = track(
    new THREE.MeshStandardMaterial({ color: 0xa27e32, roughness: 0.78, envMapIntensity: 0.4 }),
  );
  const segSpan = 4.0;
  const segPerSide = Math.round(worldMeters / segSpan);
  const pPostGeo = track(new THREE.BoxGeometry(0.28, 2.35, 0.28));
  const pPanelGeo = track(new THREE.BoxGeometry(segSpan - 0.24, 1.95, 0.14));
  const pWireGeo = track(new THREE.BoxGeometry(segSpan - 0.1, 0.06, 0.06));

  const postTransforms: THREE.Matrix4[] = [];
  const panelTransforms: THREE.Matrix4[] = [];
  const wireTransforms: THREE.Matrix4[] = [];

  const pushBoundarySide = (horizontal: boolean, fixedCoord: number) => {
    for (let i = 0; i < segPerSide; i++) {
      const c = (i + 0.5) * segSpan;
      const pCoord = i * segSpan;
      const postX = horizontal ? pCoord : fixedCoord;
      const postZ = horizontal ? fixedCoord : pCoord;
      const postGroundY = groundY(postX / S, postZ / S);

      // Always add concrete post at segment start
      dummy.position.set(postX, postGroundY + 1.16, postZ);
      dummy.rotation.set(0, horizontal ? 0 : Math.PI / 2, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postTransforms.push(dummy.matrix.clone());

      // Skip full solid panel over road, railway & creek openings (replaced by barricades/culverts below)
      const isOpening = horizontal
        ? hasRail && Math.abs(c - railX) < 2.2
        : (hasRoad && Math.abs(c - roadZ) < roadW * 0.58) ||
          (hasStream && Math.abs(c - streamZ) < streamHalfZM + 0.8);
      if (isOpening) continue;

      const segX = horizontal ? c : fixedCoord;
      const segZ = horizontal ? fixedCoord : c;
      const segGroundY = groundY(segX / S, segZ / S);

      dummy.position.set(segX, segGroundY + 1.0, segZ);
      dummy.rotation.set(0, horizontal ? 0 : Math.PI / 2, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      panelTransforms.push(dummy.matrix.clone());

      dummy.position.set(segX, segGroundY + 2.24, segZ);
      dummy.updateMatrix();
      wireTransforms.push(dummy.matrix.clone());
    }
    // End corner post
    const endX = horizontal ? worldMeters : fixedCoord;
    const endZ = horizontal ? fixedCoord : worldMeters;
    dummy.position.set(endX, groundY(endX / S, endZ / S) + 1.16, endZ);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    postTransforms.push(dummy.matrix.clone());
  };

  pushBoundarySide(true, -0.35);
  pushBoundarySide(true, worldMeters + 0.35);
  pushBoundarySide(false, -0.35);
  pushBoundarySide(false, worldMeters + 0.35);

  const postInst = new THREE.InstancedMesh(pPostGeo, concreteMat, postTransforms.length);
  postTransforms.forEach((m, idx) => postInst.setMatrixAt(idx, m));
  postInst.castShadow = true;
  postInst.receiveShadow = true;
  postInst.computeBoundingSphere();
  root.add(postInst);

  const panelInst = new THREE.InstancedMesh(pPanelGeo, perimeterPanelMat, panelTransforms.length);
  panelTransforms.forEach((m, idx) => panelInst.setMatrixAt(idx, m));
  panelInst.castShadow = true;
  panelInst.receiveShadow = true;
  panelInst.computeBoundingSphere();
  root.add(panelInst);

  const wireInst = new THREE.InstancedMesh(pWireGeo, steelMat, wireTransforms.length);
  wireTransforms.forEach((m, idx) => wireInst.setMatrixAt(idx, m));
  wireInst.computeBoundingSphere();
  root.add(wireInst);

  // Roadblock concrete Jersey barriers at West/East road borders
  if (hasRoad) {
    const jerseyGeo = track(new THREE.BoxGeometry(0.62, 0.95, 2.1));
    const signGeo = track(new THREE.BoxGeometry(0.12, 0.65, 0.9));
    for (const bx of [0.3, worldMeters - 0.3]) {
      for (const offZ of [-1.7, 0.1, 1.8]) {
        const jb = new THREE.Mesh(jerseyGeo, concreteMat);
        jb.position.set(bx + (offZ === 0.1 ? (bx < 5 ? 0.5 : -0.5) : 0), 0.48, roadZ + offZ);
        jb.castShadow = true;
        jb.receiveShadow = true;
        root.add(jb);

        const stripe = new THREE.Mesh(track(new THREE.BoxGeometry(0.66, 0.18, 0.55)), hazardYellowMat);
        stripe.position.copy(jb.position);
        stripe.position.y = 0.78;
        root.add(stripe);
      }
      const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 6)), steelMat);
      post.position.set(bx, 1.1, roadZ - roadW * 0.45);
      root.add(post);
      const sign = new THREE.Mesh(signGeo, hazardYellowMat);
      sign.position.set(bx, 1.95, roadZ - roadW * 0.45);
      sign.castShadow = true;
      root.add(sign);
    }
  }

  // Railway buffer stops at North/South track borders
  if (hasRail) {
    const bufferGeo = track(new THREE.BoxGeometry(2.1, 0.95, 0.45));
    for (const bz of [0.35, worldMeters - 0.35]) {
      const buf = new THREE.Mesh(bufferGeo, steelMat);
      buf.position.set(railX, 0.52, bz);
      buf.castShadow = true;
      root.add(buf);
      const bar = new THREE.Mesh(track(new THREE.BoxGeometry(2.3, 0.22, 0.18)), hazardYellowMat);
      bar.position.set(railX, 0.85, bz);
      root.add(bar);
    }
  }

  // Creek floodgate iron grilles at West/East creek borders
  if (hasStream) {
    const gateBeamGeo = track(new THREE.BoxGeometry(0.32, 1.5, streamHalfZM * 2.1));
    const gateBarGeo = track(new THREE.CylinderGeometry(0.05, 0.05, 1.5, 6));
    const floodBaseY = world.hasRelief ? -10 * S : 0;
    for (const cx of [-0.35, worldMeters + 0.35]) {
      const beam = new THREE.Mesh(gateBeamGeo, concreteMat);
      beam.position.set(cx, floodBaseY + 1.45, streamZ);
      beam.castShadow = true;
      root.add(beam);
      for (let bz = -streamHalfZM + 0.45; bz <= streamHalfZM - 0.45; bz += 0.55) {
        const bar = new THREE.Mesh(gateBarGeo, steelMat);
        bar.position.set(cx, floodBaseY + 0.55, streamZ + bz);
        root.add(bar);
      }
    }
  }

  // 15. Interactive & Destructible Sector Objectives
  const objectiveRigs = new Map<string, ObjectiveRig>();
  const objDarkSteelMat = track(
    new THREE.MeshStandardMaterial({ color: 0x384148, roughness: 0.45, metalness: 0.72 }),
  );
  const objCabinetMat = track(
    new THREE.MeshStandardMaterial({ color: 0x4b564e, roughness: 0.65, metalness: 0.25 }),
  );
  const objCopperMat = track(
    new THREE.MeshStandardMaterial({ color: 0xb67238, roughness: 0.38, metalness: 0.78 }),
  );

  for (const obj of world.objectives) {
    const og = new THREE.Group();
    const ox = obj.x * S;
    const oz = obj.y * S;
    const oy = groundY(obj.x, obj.y);
    og.position.set(ox, oy, oz);

    const ringGeo = track(new THREE.RingGeometry(Math.max(0.7, obj.r * S * 0.72), obj.r * S, 28));
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xf0a830,
        emissive: 0xc27b1a,
        emissiveIntensity: 1.15,
        roughness: 0.45,
        side: THREE.DoubleSide,
      }),
    );
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.045;
    og.add(ring);

    const meshGroup = new THREE.Group();
    og.add(meshGroup);

    const beaconMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xf5b842,
        emissive: 0xe89c28,
        emissiveIntensity: 2.0,
        roughness: 0.25,
      }),
    );
    let pulseMesh: THREE.Object3D | undefined;
    let spinMesh: THREE.Object3D | undefined;
    const sacMaterials: THREE.MeshStandardMaterial[] = [];
    const baseSacEmissives: THREE.Color[] = [];

    if (obj.kind === 'radio') {
      const baseBox = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, 1.05, 0.85)), objCabinetMat);
      baseBox.position.y = 0.52;
      baseBox.castShadow = true;
      baseBox.receiveShadow = true;
      meshGroup.add(baseBox);

      const mast = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.12, 3.6, 8)), objDarkSteelMat);
      mast.position.y = 2.1;
      mast.castShadow = true;
      meshGroup.add(mast);

      const dishPivot = new THREE.Group();
      dishPivot.position.set(0, 3.25, 0);
      const dish = new THREE.Mesh(
        track(new THREE.ConeGeometry(0.68, 0.42, 12, 1, true)),
        objDarkSteelMat,
      );
      dish.rotation.x = Math.PI / 2 - 0.35;
      dishPivot.add(dish);
      meshGroup.add(dishPivot);
      spinMesh = dishPivot;

      const tip = new THREE.Mesh(track(new THREE.SphereGeometry(0.18, 8, 8)), beaconMat);
      tip.position.y = 3.95;
      meshGroup.add(tip);
    } else if (obj.kind === 'nest') {
      const nestCluster = new THREE.Group();
      const sacOffsets: Array<[number, number, number, number]> = [
        [0, 0.72, 0, 0.78],
        [0.65, 0.45, 0.42, 0.46],
        [-0.62, 0.42, 0.38, 0.44],
        [0.18, 0.48, -0.64, 0.48],
      ];
      for (const [sx, sy, sz, sr] of sacOffsets) {
        const sMat = track(
          new THREE.MeshStandardMaterial({
            color: 0x6ba828,
            emissive: 0x4ca61c,
            emissiveIntensity: 1.25,
            roughness: 0.42,
          }),
        );
        sacMaterials.push(sMat);
        baseSacEmissives.push(sMat.emissive.clone());
        const sac = new THREE.Mesh(
          track(makeDisplacedGeo(new THREE.SphereGeometry(sr, 10, 8), ox + sx * 9, 0.16)),
          sMat,
        );
        sac.position.set(sx, sy, sz);
        sac.castShadow = true;
        nestCluster.add(sac);
      }
      meshGroup.add(nestCluster);
      pulseMesh = nestCluster;

      const sporeBulb = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.24, 0)), beaconMat);
      sporeBulb.position.y = 2.1;
      og.add(sporeBulb);
    } else if (obj.kind === 'turbine') {
      const housing = new THREE.Mesh(track(new THREE.BoxGeometry(1.75, 1.35, 1.25)), objDarkSteelMat);
      housing.position.y = 0.68;
      housing.castShadow = true;
      housing.receiveShadow = true;
      meshGroup.add(housing);

      const coil = new THREE.Mesh(track(new THREE.CylinderGeometry(0.45, 0.45, 1.4, 12)), objCopperMat);
      coil.rotation.z = Math.PI / 2;
      coil.position.set(0, 1.45, 0);
      coil.castShadow = true;
      meshGroup.add(coil);

      const rotor = new THREE.Group();
      rotor.position.set(0.86, 1.45, 0);
      const bladeGeo = track(new THREE.BoxGeometry(0.08, 1.35, 0.22));
      const b1 = new THREE.Mesh(bladeGeo, objDarkSteelMat);
      const b2 = new THREE.Mesh(bladeGeo, objDarkSteelMat);
      b2.rotation.x = Math.PI / 2;
      rotor.add(b1, b2);
      meshGroup.add(rotor);
      spinMesh = rotor;

      const lamp = new THREE.Mesh(track(new THREE.CylinderGeometry(0.16, 0.16, 0.34, 8)), beaconMat);
      lamp.position.set(-0.5, 1.56, 0.35);
      meshGroup.add(lamp);
    } else if (obj.kind === 'relay') {
      const consoleBox = new THREE.Mesh(track(new THREE.BoxGeometry(1.2, 1.15, 1.2)), objCabinetMat);
      consoleBox.position.y = 0.58;
      consoleBox.castShadow = true;
      meshGroup.add(consoleBox);

      const tower = new THREE.Mesh(track(new THREE.CylinderGeometry(0.14, 0.28, 3.8, 6)), objDarkSteelMat);
      tower.position.y = 2.4;
      tower.castShadow = true;
      meshGroup.add(tower);

      const bar = new THREE.Mesh(track(new THREE.BoxGeometry(1.5, 0.16, 0.16)), objDarkSteelMat);
      bar.position.y = 3.55;
      meshGroup.add(bar);
      spinMesh = bar;

      const tip = new THREE.Mesh(track(new THREE.SphereGeometry(0.24, 8, 8)), beaconMat);
      tip.position.y = 4.35;
      meshGroup.add(tip);
    } else {
      // 'floodgate' harbor console
      const pedestal = new THREE.Mesh(track(new THREE.BoxGeometry(1.25, 1.25, 0.9)), objCabinetMat);
      pedestal.position.y = 0.62;
      pedestal.castShadow = true;
      meshGroup.add(pedestal);

      const wheel = new THREE.Mesh(track(new THREE.TorusGeometry(0.42, 0.08, 6, 12)), objCopperMat);
      wheel.position.set(0, 1.02, 0.52);
      meshGroup.add(wheel);
      spinMesh = wheel;

      const lamp = new THREE.Mesh(track(new THREE.SphereGeometry(0.2, 8, 8)), beaconMat);
      lamp.position.set(0, 1.52, 0);
      meshGroup.add(lamp);
    }

    root.add(og);
    objectiveRigs.set(obj.id, {
      data: obj,
      group: og,
      meshGroup,
      ringMat,
      beaconMat,
      pulseMesh,
      spinMesh,
      sacMaterials,
      baseSacEmissives,
    });
  }

  // 16. Interactive Base Segura Stations (Stash Vault, Gunsmith Bench, Infirmary, Raid Gate)
  const baseStationRigs = new Map<string, BaseStationRig>();
  for (const st of world.baseStations ?? []) {
    const sg = new THREE.Group();
    const sx = st.x * S;
    const sz = st.y * S;
    const sy = groundY(st.x, st.y);
    sg.position.set(sx, sy, sz);

    const ringColor =
      st.kind === 'stash'
        ? 0xd69f3a
        : st.kind === 'arsenal'
          ? 0xf57c2c
          : st.kind === 'infirmary'
            ? 0x38d86b
            : st.kind === 'upgrade_terminal'
              ? 0xe0bb4e
              : 0x52e09b;
    const ringGeo = track(new THREE.RingGeometry(Math.max(0.85, st.r * S * 0.72), st.r * S, 32));
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = track(
      new THREE.MeshStandardMaterial({
        color: ringColor,
        emissive: ringColor,
        emissiveIntensity: 0.95,
        roughness: 0.38,
        side: THREE.DoubleSide,
      }),
    );
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.045;
    sg.add(ring);

    const beaconMat = track(
      new THREE.MeshStandardMaterial({
        color: ringColor,
        emissive: ringColor,
        emissiveIntensity: 1.65,
        roughness: 0.25,
      }),
    );
    let spinMesh: THREE.Object3D | undefined;

    if (st.kind === 'stash') {
      const vaultBody = new THREE.Mesh(track(new THREE.BoxGeometry(1.45, 1.05, 0.95)), objDarkSteelMat);
      vaultBody.position.y = 0.52;
      vaultBody.castShadow = true;
      vaultBody.receiveShadow = true;
      sg.add(vaultBody);
      const clasp = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, 0.22, 0.14)), beaconMat);
      clasp.position.set(0, 0.72, 0.48);
      sg.add(clasp);
      const core = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.24, 0)), beaconMat);
      core.position.y = 1.68;
      sg.add(core);
      spinMesh = core;
    } else if (st.kind === 'arsenal') {
      const table = new THREE.Mesh(track(new THREE.BoxGeometry(1.7, 0.88, 0.85)), objCabinetMat);
      table.position.y = 0.44;
      table.castShadow = true;
      table.receiveShadow = true;
      sg.add(table);
      const rack = new THREE.Mesh(track(new THREE.BoxGeometry(1.45, 0.95, 0.16)), objDarkSteelMat);
      rack.position.set(0, 1.32, -0.28);
      rack.castShadow = true;
      sg.add(rack);
      const lamp = new THREE.Mesh(track(new THREE.SphereGeometry(0.18, 10, 8)), beaconMat);
      lamp.position.set(0, 1.92, -0.22);
      sg.add(lamp);
      spinMesh = lamp;
    } else if (st.kind === 'infirmary') {
      const cabinet = new THREE.Mesh(
        track(new THREE.BoxGeometry(1.1, 1.1, 0.72)),
        track(new THREE.MeshStandardMaterial({ color: 0xd8dee2, roughness: 0.55 })),
      );
      cabinet.position.y = 0.55;
      cabinet.castShadow = true;
      cabinet.receiveShadow = true;
      sg.add(cabinet);
      const crossH = new THREE.Mesh(track(new THREE.BoxGeometry(0.55, 0.18, 0.12)), beaconMat);
      crossH.position.set(0, 1.48, 0);
      const crossV = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.55, 0.12)), beaconMat);
      crossV.position.set(0, 1.48, 0);
      const crossGroup = new THREE.Group();
      crossGroup.add(crossH, crossV);
      sg.add(crossGroup);
      spinMesh = crossGroup;
    } else if (st.kind === 'upgrade_terminal') {
      const consoleBody = new THREE.Mesh(
        track(new THREE.BoxGeometry(1.35, 0.82, 0.9)),
        objDarkSteelMat,
      );
      consoleBody.position.y = 0.42;
      consoleBody.castShadow = true;
      consoleBody.receiveShadow = true;
      sg.add(consoleBody);

      const consoleTop = new THREE.Mesh(
        track(new THREE.BoxGeometry(1.48, 0.1, 1.02)),
        objCabinetMat,
      );
      consoleTop.position.y = 0.86;
      consoleTop.castShadow = true;
      sg.add(consoleTop);

      const displayFrame = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.9, 0.62, 0.14)),
        objDarkSteelMat,
      );
      displayFrame.position.set(0, 1.22, -0.12);
      displayFrame.rotation.x = -0.12;
      displayFrame.castShadow = true;
      sg.add(displayFrame);

      const display = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.7, 0.42, 0.035)),
        beaconMat,
      );
      display.position.set(0, 1.22, -0.035);
      display.rotation.x = -0.12;
      sg.add(display);
    } else {
      // 'raid_gate'
      const pylonGeo = track(new THREE.BoxGeometry(0.45, 2.9, 0.45));
      const leftP = new THREE.Mesh(pylonGeo, objDarkSteelMat);
      leftP.position.set(-2.1, 1.45, 0);
      leftP.castShadow = true;
      const rightP = new THREE.Mesh(pylonGeo, objDarkSteelMat);
      rightP.position.set(2.1, 1.45, 0);
      rightP.castShadow = true;
      const arch = new THREE.Mesh(track(new THREE.BoxGeometry(4.7, 0.42, 0.55)), objDarkSteelMat);
      arch.position.set(0, 2.95, 0);
      arch.castShadow = true;
      const beacon = new THREE.Mesh(track(new THREE.BoxGeometry(1.4, 0.2, 0.62)), beaconMat);
      beacon.position.set(0, 2.95, 0);
      sg.add(leftP, rightP, arch, beacon);
      spinMesh = beacon;
    }

    const addBox = (
      parent: THREE.Object3D,
      width: number,
      height: number,
      depth: number,
      material: THREE.Material,
      x: number,
      y: number,
      z: number,
    ) => {
      const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(width, height, depth)), material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const upgradeTierProps: THREE.Group[] = [];
    for (let tier = 2; tier <= 5; tier++) {
      if (st.kind === 'upgrade_terminal') continue;
      const tierGroup = new THREE.Group();
      const slot = tier - 2;
      if (st.kind === 'stash') {
        const x = slot % 2 === 0 ? -1.1 : 1.1;
        const z = slot < 2 ? 0.62 : -0.62;
        addBox(tierGroup, 0.42, 0.55, 0.42, objDarkSteelMat, x, 0.28, z);
        addBox(tierGroup, 0.3, 0.07, 0.05, beaconMat, x, 0.34, z + 0.24);
      } else if (st.kind === 'arsenal') {
        const x = slot % 2 === 0 ? -1.18 : 1.18;
        const z = slot < 2 ? 0.55 : -0.55;
        addBox(tierGroup, 0.42, 0.38, 0.34, objCabinetMat, x, 0.2, z);
        addBox(tierGroup, 0.3, 0.06, 0.04, beaconMat, x, 0.24, z + 0.19);
      } else if (st.kind === 'infirmary') {
        const x = slot % 2 === 0 ? -1.0 : 1.0;
        const z = slot < 2 ? 0.55 : -0.55;
        addBox(tierGroup, 0.38, 0.48, 0.3, objCabinetMat, x, 0.24, z);
        addBox(tierGroup, 0.08, 0.24, 0.05, beaconMat, x, 0.3, z + 0.18);
        addBox(tierGroup, 0.2, 0.08, 0.05, beaconMat, x, 0.3, z + 0.18);
      } else {
        const side = slot % 2 === 0 ? -1 : 1;
        const row = Math.floor(slot / 2);
        const x = side * 2.45;
        const y = 0.52 + row * 0.58;
        addBox(tierGroup, 0.34, 0.38, 0.4, objDarkSteelMat, x, y, 0);
        addBox(tierGroup, 0.22, 0.08, 0.05, beaconMat, x, y, 0.23);
      }
      tierGroup.visible = false;
      sg.add(tierGroup);
      upgradeTierProps.push(tierGroup);
    }

    const pipGeo = track(new THREE.BoxGeometry(0.1, 0.1, 0.1));
    const pipsY =
      st.kind === 'raid_gate'
        ? 3.28
        : st.kind === 'upgrade_terminal'
          ? 1.75
          : st.kind === 'infirmary'
            ? 1.82
            : st.kind === 'stash'
              ? 1.98
              : 2.2;
    const upgradePips: THREE.Mesh[] = [];
    for (let i = 0; i < 5; i++) {
      const pip = new THREE.Mesh(pipGeo, beaconMat);
      pip.position.set(-0.34 + i * 0.17, pipsY, 0.48);
      pip.visible = i < (st.upgradeLevel ?? 1);
      sg.add(pip);
      upgradePips.push(pip);
    }

    root.add(sg);
    baseStationRigs.set(st.id, {
      data: st,
      group: sg,
      ringMat,
      beaconMat,
      upgradePips,
      upgradeTierProps,
      spinMesh,
    });
  }

  return {
    root,
    buildings,
    vehicles,
    barrels,
    fires,
    trees,
    floatingProps,
    poleLights,
    pickupMeshes,
    enemyRigs,
    faunaRigs,
    objectiveRigs,
    baseStationRigs,
    extractionBeacons,
    extractionRingMat,
    extractionProgressRing,
    terrainMat,
    tufts,
    fenceDebugGroup,
    waterUniforms,
    registerDisposable: track,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

export function syncBaseStationRigs(
  built: BuiltWorldScene,
  stations: BaseStationNode[],
  playerX: number,
  playerY: number,
  timeSec: number,
): void {
  for (const st of stations) {
    const rig = built.baseStationRigs.get(st.id);
    if (!rig) continue;
    const dist = Math.hypot(playerX - st.x, playerY - st.y);
    const inRange = dist < st.r + 12;
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * (inRange ? 6.5 : 3.2));
    const upgradeLevel = Math.max(1, Math.min(5, st.upgradeLevel ?? 1));
    const levelGlow = (upgradeLevel - 1) * 0.12;
    rig.ringMat.emissiveIntensity =
      (inRange ? 1.55 + pulse * 0.9 : 0.7 + pulse * 0.45) + levelGlow;
    rig.beaconMat.emissiveIntensity =
      (inRange ? 2.2 + pulse * 1.1 : 1.15 + pulse * 0.6) + levelGlow * 1.5;
    for (let i = 0; i < rig.upgradePips.length; i++) {
      rig.upgradePips[i].visible = i < upgradeLevel;
    }
    for (let i = 0; i < rig.upgradeTierProps.length; i++) {
      rig.upgradeTierProps[i].visible = i < upgradeLevel - 1;
    }
    if (rig.spinMesh) {
      if (st.kind === 'stash' || st.kind === 'infirmary') {
        rig.spinMesh.rotation.y = timeSec * (inRange ? 2.1 : 0.9);
      } else if (st.kind === 'arsenal') {
        rig.spinMesh.position.y = 1.92 + Math.sin(timeSec * 3.4) * 0.06;
      }
    }
  }
}

export function syncObjectiveRigs(
  built: BuiltWorldScene,
  objectives: MissionObjectiveNode[],
  timeSec: number,
): void {
  for (const obj of objectives) {
    const rig = built.objectiveRigs.get(obj.id);
    if (!rig) continue;

    if (obj.kind === 'nest') {
      rig.meshGroup.visible = !obj.completed;
      if (rig.sacMaterials && rig.baseSacEmissives) {
        const flash = (obj.hitFlash ?? 0) > 0;
        for (let i = 0; i < rig.sacMaterials.length; i++) {
          const mat = rig.sacMaterials[i];
          if (flash) {
            mat.emissive.setHex(0xffffff);
            mat.emissiveIntensity = 1.6;
          } else {
            mat.emissive.copy(rig.baseSacEmissives[i]);
            mat.emissiveIntensity = 1.15 + Math.sin(timeSec * 4 + i) * 0.3;
          }
        }
      }
      if (rig.pulseMesh && !obj.completed) {
        const p = 1 + Math.sin(timeSec * 3.8 + rig.group.position.x) * 0.06;
        rig.pulseMesh.scale.set(p, 1 + (p - 1) * 1.4, p);
      }
    }

    if (obj.completed) {
      rig.ringMat.color.setHex(0x56e06a);
      rig.ringMat.emissive.setHex(0x3ab84c);
      rig.ringMat.emissiveIntensity = 1.05;
      rig.beaconMat.color.setHex(0x8ef086);
      rig.beaconMat.emissive.setHex(0x56e06a);
      rig.beaconMat.emissiveIntensity = 1.8;
      if (rig.spinMesh) {
        if (obj.kind === 'turbine') {
          rig.spinMesh.rotation.x = timeSec * 4.5;
        } else if (obj.kind === 'radio' || obj.kind === 'relay') {
          rig.spinMesh.rotation.y = timeSec * 1.25;
        } else {
          rig.spinMesh.rotation.z = timeSec * 1.5;
        }
      }
    } else {
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4.2);
      rig.ringMat.color.setHex(0xf0a830);
      rig.ringMat.emissive.setHex(0xc27b1a);
      rig.ringMat.emissiveIntensity = 0.9 + pulse * 0.9;
      rig.beaconMat.color.setHex(0xffc94a);
      rig.beaconMat.emissive.setHex(0xf0921c);
      rig.beaconMat.emissiveIntensity = 1.5 + pulse * 1.4;
      if (rig.spinMesh && obj.kind === 'radio') {
        rig.spinMesh.rotation.y = Math.sin(timeSec * 0.6) * 0.4;
      }
    }
  }
}

const activeEnemyIds = new Set<number>();

export function syncEnemyRigs(
  built: BuiltWorldScene,
  enemies: EnemyInstance[],
  cameraQuat: THREE.Quaternion,
  timeSec: number,
  world?: WorldData,
): void {
  activeEnemyIds.clear();
  for (const e of enemies) {
    activeEnemyIds.add(e.id);
    let rig = built.enemyRigs.get(e.id);
    const baseY = getGroundWorldZ(world, e.x, e.y) * WORLD_SCALE;

    if (!rig) {
      const def = ENEMY_DEFS[e.kind];
      rig = buildCharacterRig({
        scale: e.sc,
        palette: def.palette,
        hasWeapon: def.hasWeapon,
        isPlayer: false,
        isTank:
          e.kind === 'tank' ||
          e.kind === 'boss_alfa' ||
          e.kind === 'boss_beta' ||
          e.kind === 'boss_omega' ||
          e.kind === 'boss_nemesis',
        enemyKind: e.kind,
        variantSeed: e.isBoss ? undefined : e.id,
      });
      rig.root.position.set(e.x * WORLD_SCALE, baseY, e.y * WORLD_SCALE);
      built.root.add(rig.root);
      built.enemyRigs.set(e.id, rig);
    }

    rig.root.position.set(e.x * WORLD_SCALE, baseY, e.y * WORLD_SCALE);
    rig.torso.rotation.y = -e.ang;
    rig.torso.rotation.z =
      e.kind === 'boss_alfa' && (e.dashTimer ?? 0) > 0 ? -0.28 : 0;

    const stride = e.moving ? Math.sin(e.phase) * 0.56 : 0;
    rig.leftLeg.rotation.z = stride;
    rig.rightLeg.rotation.z = -stride;
    rig.leftKnee.rotation.z = e.moving ? -0.18 - Math.max(0, Math.cos(e.phase)) * 0.45 : -0.04;
    rig.rightKnee.rotation.z = e.moving ? -0.18 - Math.max(0, -Math.cos(e.phase)) * 0.45 : -0.04;
    rig.torso.position.y =
      0.64 * e.sc + (e.moving ? Math.abs(Math.sin(e.phase)) * 0.06 : Math.sin(timeSec * 2 + e.id) * 0.02);

    // Hit flash feedback (+ Boss Nemesis Phase 2 purple aura)
    const flash = e.hitFlash > 0 ? 1 : 0;
    const nemesisRage = e.kind === 'boss_nemesis' && e.phaseStage === 2;
    for (let i = 0; i < rig.hitMaterials.length; i++) {
      const m = rig.hitMaterials[i];
      if (flash > 0) {
        m.emissive.setHex(0xffffff);
        m.emissiveIntensity = 0.85;
      } else if (nemesisRage) {
        m.emissive.setHex(0x661a99);
        m.emissiveIntensity = 0.45;
      } else {
        m.emissive.copy(rig.baseEmissives[i]);
        m.emissiveIntensity = rig.baseEmissives[i].getHex() !== 0 ? 1.1 : 0;
      }
    }

    if (rig.hpBarBg && rig.hpBarFill) {
      const damaged = e.hp < e.maxHp;
      rig.hpBarBg.visible = damaged;
      rig.hpBarFill.visible = damaged;
      if (damaged) {
        const pct = Math.max(0.02, e.hp / e.maxHp);
        rig.hpBarFill.scale.x = pct;
        rig.hpBarFill.position.x = -(1 - pct) * 0.54;
        rig.hpBarBg.quaternion.copy(cameraQuat);
        rig.hpBarFill.quaternion.copy(cameraQuat);
      }
    }
  }

  for (const [id, rig] of built.enemyRigs.entries()) {
    if (!activeEnemyIds.has(id)) {
      built.root.remove(rig.root);
      built.enemyRigs.delete(id);
    }
  }
}

const faunaTmpQuat = new THREE.Quaternion();
const activeFaunaIds = new Set<number>();
const SHARED_HP_BG_MAT = new THREE.MeshBasicMaterial({ color: 0x0b0c0a, transparent: true, opacity: 0.78 });
const SHARED_HOSTILE_HP_FILL_MAT = new THREE.MeshBasicMaterial({ color: 0xcf5a3e });
const SHARED_PASSIVE_HP_FILL_MAT = new THREE.MeshBasicMaterial({ color: 0xe0bb4e });
const SHARED_ENEMY_HP_BG_GEO = new THREE.PlaneGeometry(1.15, 0.14);
const SHARED_ENEMY_HP_FILL_GEO = new THREE.PlaneGeometry(1.08, 0.09);
const SHARED_FAUNA_HP_BG_GEO = new THREE.PlaneGeometry(1.05, 0.12);
const SHARED_FAUNA_HP_FILL_GEO = new THREE.PlaneGeometry(0.98, 0.08);
const SHARED_FAUNA_SHADOW_MAT = new THREE.MeshBasicMaterial({
  color: 0x050704,
  transparent: true,
  opacity: 0.38,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -1,
});

function createFaunaRig(
  f: FaunaInstance,
  world: WorldData | undefined,
  root: THREE.Group,
  faunaRigs: Map<number, FaunaRig>,
  track: <T extends { dispose: () => void }>(item: T) => T,
): FaunaRig {
  const S = WORLD_SCALE;
  const fRoot = new THREE.Group();
  fRoot.position.set(f.x * S, getGroundWorldZ(world, f.x, f.y) * S, f.y * S);
  const modelGroup = new THREE.Group();
  fRoot.add(modelGroup);

  const shadowDecal = new THREE.Mesh(
    track(new THREE.CircleGeometry(f.r * S * 0.9, 14)),
    SHARED_FAUNA_SHADOW_MAT,
  );
  shadowDecal.rotation.x = -Math.PI / 2;
  shadowDecal.position.y = 0.02;
  fRoot.add(shadowDecal);

  const hpBarBg = new THREE.Mesh(SHARED_FAUNA_HP_BG_GEO, SHARED_HP_BG_MAT);
  hpBarBg.position.set(0, 1.85, 0);
  hpBarBg.visible = false;
  fRoot.add(hpBarBg);

  const hpBarFill = new THREE.Mesh(
    SHARED_FAUNA_HP_FILL_GEO,
    f.hostile ? SHARED_HOSTILE_HP_FILL_MAT : SHARED_PASSIVE_HP_FILL_MAT,
  );
  hpBarFill.position.set(0, 1.85, 0.01);
  hpBarFill.visible = false;
  fRoot.add(hpBarFill);

  const hitMaterials: THREE.MeshStandardMaterial[] = [];
  const baseEmissives: THREE.Color[] = [];
  const legBones: FaunaLegBone[] = [];

  const rigObj: FaunaRig = {
    root: fRoot,
    modelGroup,
    hitMaterials,
    baseEmissives,
    hpBarBg,
    hpBarFill,
    legBones,
    lastAnimTime: 0,
  };

  spawnAsset(
    modelGroup,
    null,
    f.kind,
    { x: 0, y: 0, z: 0 },
    { seed: f.seed, gameplayCoords: false },
  ).then((res) => {
    if (!res || !faunaRigs.has(f.id)) return;
    if (res.localSize.z > res.localSize.x * 1.15) {
      res.group.rotation.y = Math.PI / 2;
    }
    modelGroup.updateMatrixWorld(true);
    const barY = Math.max(1.2, res.localSize.y + 0.38);
    hpBarBg.position.y = barY;
    hpBarFill.position.y = barY;

    res.group.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        if (Array.isArray(mesh.material)) {
          const cloned = mesh.material.map((m) => track(m.clone()));
          mesh.material = cloned;
          for (const cm of cloned) {
            if ((cm as THREE.MeshStandardMaterial).emissive) {
              const sm = cm as THREE.MeshStandardMaterial;
              hitMaterials.push(sm);
              baseEmissives.push(sm.emissive.clone());
            }
          }
        } else if (mesh.material) {
          const cloned = track(mesh.material.clone());
          mesh.material = cloned;
          if ((cloned as THREE.MeshStandardMaterial).emissive) {
            const sm = cloned as THREE.MeshStandardMaterial;
            hitMaterials.push(sm);
            baseEmissives.push(sm.emissive.clone());
          }
        }
      }
    });

    const anims = res.animations ?? [];
    const walkClip =
      anims.find((a) => /^walk$/i.test(a.name)) ??
      anims.find((a) => /walk|trot/i.test(a.name));
    const runClip =
      anims.find((a) => /^gallop$/i.test(a.name)) ??
      anims.find((a) => /gallop|run/i.test(a.name));
    const idleClip =
      anims.find((a) => /^idle$/i.test(a.name)) ??
      anims.find((a) => /idle/i.test(a.name));

    if (walkClip || runClip) {
      const mixer = new THREE.AnimationMixer(res.group);
      rigObj.mixer = mixer;
      if (idleClip) {
        rigObj.idleAction = mixer.clipAction(idleClip);
        rigObj.idleAction.play();
        rigObj.activeClip = 'idle';
      }
      if (walkClip) {
        rigObj.walkAction = mixer.clipAction(walkClip);
      }
      if (runClip) {
        rigObj.runAction = mixer.clipAction(runClip);
      }
    } else {
      const legSpecs: Array<{ name: string; phaseOffset: number; amp: number }> = [
        { name: 'FrontUpperLeg.L', phaseOffset: 0, amp: 0.48 },
        { name: 'FrontLowerLeg.L', phaseOffset: -0.65, amp: 0.38 },
        { name: 'BackUpperLeg.L', phaseOffset: Math.PI, amp: 0.45 },
        { name: 'BackLowerLeg.L', phaseOffset: Math.PI - 0.65, amp: 0.34 },
        { name: 'FrontUpperLeg.R', phaseOffset: Math.PI, amp: 0.48 },
        { name: 'FrontLowerLeg.R', phaseOffset: Math.PI - 0.65, amp: 0.38 },
        { name: 'BackUpperLeg.R', phaseOffset: 0, amp: 0.45 },
        { name: 'BackLowerLeg.R', phaseOffset: -0.65, amp: 0.34 },
        { name: 'FrontShoulder.L', phaseOffset: 0, amp: 0.24 },
        { name: 'FrontShoulder.R', phaseOffset: Math.PI, amp: 0.24 },
        { name: 'BackLeg.L', phaseOffset: Math.PI, amp: 0.42 },
        { name: 'BackLeg.R', phaseOffset: 0, amp: 0.42 },
        { name: 'FrontLeg.L', phaseOffset: 0, amp: 0.44 },
        { name: 'FrontLeg.R', phaseOffset: Math.PI, amp: 0.44 },
      ];
      const findBone = (target: string): THREE.Object3D | undefined => {
        const stripped = target.replace(/\./g, '');
        let found: THREE.Object3D | undefined;
        res.group.traverse((obj) => {
          if (!found && (obj.name === target || obj.name === stripped)) {
            found = obj;
          }
        });
        return found;
      };
      const worldQ = new THREE.Quaternion();
      for (const spec of legSpecs) {
        const bone = findBone(spec.name);
        if (!bone) continue;
        bone.getWorldQuaternion(worldQ);
        const localAxis = new THREE.Vector3(0, 0, 1)
          .applyQuaternion(worldQ.invert())
          .normalize();
        legBones.push({
          bone,
          baseQuat: bone.quaternion.clone(),
          localAxis,
          phaseOffset: spec.phaseOffset,
          amp: spec.amp,
        });
      }
    }
  });

  root.add(fRoot);
  faunaRigs.set(f.id, rigObj);
  return rigObj;
}

export function syncFaunaRigs(
  built: BuiltWorldScene,
  fauna: FaunaInstance[],
  cameraQuat: THREE.Quaternion,
  timeSec: number,
  world?: WorldData,
): void {
  activeFaunaIds.clear();
  for (const f of fauna) {
    if (f.hp <= 0) continue;
    activeFaunaIds.add(f.id);
    const rig =
      built.faunaRigs.get(f.id) ??
      createFaunaRig(f, world, built.root, built.faunaRigs, built.registerDisposable);

    const dt =
      rig.lastAnimTime && rig.lastAnimTime > 0
        ? Math.min(0.08, Math.max(0.001, timeSec - rig.lastAnimTime))
        : 0.016;
    rig.lastAnimTime = timeSec;

    const baseY = getGroundWorldZ(world, f.x, f.y) * WORLD_SCALE;
    rig.root.position.set(f.x * WORLD_SCALE, baseY, f.y * WORLD_SCALE);
    rig.modelGroup.rotation.y = -f.ang;

    if (rig.mixer) {
      const wantState: 'idle' | 'walk' | 'run' = !f.moving
        ? 'idle'
        : (f.alerted || f.fleeTimer > 0) && rig.runAction
          ? 'run'
          : rig.walkAction
            ? 'walk'
            : 'idle';

      if (rig.activeClip !== wantState) {
        const prevAction =
          rig.activeClip === 'run'
            ? rig.runAction
            : rig.activeClip === 'walk'
              ? rig.walkAction
              : rig.idleAction;
        const nextAction =
          wantState === 'run'
            ? rig.runAction
            : wantState === 'walk'
              ? rig.walkAction
              : rig.idleAction;

        if (nextAction) {
          nextAction.reset().play();
          if (prevAction && prevAction !== nextAction) {
            prevAction.crossFadeTo(nextAction, 0.18, true);
          }
        }
        rig.activeClip = wantState;
      }

      if (wantState === 'walk' && rig.walkAction) {
        rig.walkAction.timeScale = Math.max(0.85, (f.speed * 0.52) / 36);
      } else if (wantState === 'run' && rig.runAction) {
        rig.runAction.timeScale = Math.max(0.95, f.speed / 105);
      }
      rig.mixer.update(dt);
      rig.modelGroup.position.y = 0;
      rig.modelGroup.rotation.z = 0;
    } else if (rig.legBones && rig.legBones.length > 0) {
      for (const lb of rig.legBones) {
        if (f.moving) {
          const swing = Math.sin(f.phase + lb.phaseOffset) * lb.amp;
          faunaTmpQuat.setFromAxisAngle(lb.localAxis, swing);
          lb.bone.quaternion.copy(lb.baseQuat).multiply(faunaTmpQuat);
        } else {
          lb.bone.quaternion.slerp(lb.baseQuat, Math.min(1, dt * 10));
        }
      }
      rig.modelGroup.position.y = f.moving
        ? Math.abs(Math.sin(f.phase * 2)) * 0.045
        : Math.sin(timeSec * 1.8 + f.id) * 0.01;
      rig.modelGroup.rotation.z = 0;
    } else {
      rig.modelGroup.position.y = f.moving
        ? Math.abs(Math.sin(f.phase)) * 0.08
        : Math.sin(timeSec * 1.8 + f.id) * 0.015;
    }

    const flash = f.hitFlash > 0 ? 1 : 0;
    for (let i = 0; i < rig.hitMaterials.length; i++) {
      const m = rig.hitMaterials[i];
      if (flash > 0) {
        m.emissive.setHex(0xffffff);
        m.emissiveIntensity = 0.85;
      } else {
        m.emissive.copy(rig.baseEmissives[i]);
        m.emissiveIntensity = 0;
      }
    }

    const damaged = f.hp < f.maxHp;
    rig.hpBarBg.visible = damaged;
    rig.hpBarFill.visible = damaged;
    if (damaged) {
      const pct = Math.max(0.08, f.hp / f.maxHp);
      rig.hpBarFill.scale.x = pct;
      rig.hpBarFill.position.x = -(1 - pct) * 0.49;
      rig.hpBarBg.quaternion.copy(cameraQuat);
      rig.hpBarFill.quaternion.copy(cameraQuat);
    }
  }

  for (const [id, rig] of built.faunaRigs.entries()) {
    if (!activeFaunaIds.has(id)) {
      rig.mixer?.stopAllAction();
      built.root.remove(rig.root);
      built.faunaRigs.delete(id);
    }
  }
}

import * as THREE from 'three';
import { ENEMY_DEFS } from '../data/enemies';
import type { EnemyInstance } from '../types/enemies';
import type {
  BarrelObstacle,
  BuildingObstacle,
  CrateObstacle,
  FenceObstacle,
  FireSource,
  Pickup,
  PoleObstacle,
  RockObstacle,
  SiloObstacle,
  TreeObstacle,
  VehicleObstacle,
  WorldData,
} from '../types/game';
import { createRng, getBuildingWalls } from './math';
import { buildOrganicTerrainMaps, type TextureLibrary } from './textures';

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
  torso: THREE.Group;
  muzzleFlash?: THREE.Mesh;
  muzzleLight?: THREE.PointLight;
  hitMaterials: THREE.MeshStandardMaterial[];
  baseEmissives: THREE.Color[];
  hpBarBg?: THREE.Mesh;
  hpBarFill?: THREE.Mesh;
}

export interface WaterUniforms {
  uTime: { value: number };
  uRainIntensity: { value: number };
  uSnowAmount: { value: number };
}

export interface BuiltWorldScene {
  root: THREE.Group;
  buildings: BuildingRig[];
  vehicles: VehicleRig[];
  barrels: BarrelRig[];
  fires: FireRig[];
  trees: TreeRig[];
  poleLights: Array<{ light: THREE.PointLight; seed: number }>;
  pickupMeshes: Map<number, THREE.Group>;
  enemyRigs: Map<number, CharacterRig>;
  extractionBeacons: THREE.MeshStandardMaterial[];
  extractionRingMat: THREE.MeshStandardMaterial;
  extractionProgressRing: THREE.Mesh;
  terrainMat: THREE.MeshStandardMaterial;
  fenceDebugGroup: THREE.Group;
  waterUniforms: WaterUniforms;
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
  },
): CharacterRig {
  const root = new THREE.Group();
  const s = opts.scale;
  const hitMaterials: THREE.MeshStandardMaterial[] = [];
  const baseEmissives: THREE.Color[] = [];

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

  const legMat = mkMat(opts.palette.legs, 0.9, 0.02);
  const bootMat = mkMat([34, 32, 30], 0.86, 0.08);
  const topMat = mkMat(opts.palette.top, 0.9, 0.03);
  const skinMat = mkMat(opts.palette.skin, 0.86, 0.01);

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

  // Articulated legs
  const makeLeg = (offsetZ: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(0, 0.62 * s, offsetZ * s);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.14 * s, 0.34 * s, 4, 8), legMat);
    thigh.position.y = -0.26 * s;
    thigh.castShadow = true;
    pivot.add(thigh);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.28 * s, 0.16 * s, 0.2 * s), bootMat);
    boot.position.set(0.05 * s, -0.54 * s, 0);
    boot.castShadow = true;
    pivot.add(boot);
    root.add(pivot);
    return pivot;
  };
  const leftLeg = makeLeg(-0.18);
  const rightLeg = makeLeg(0.18);

  // Upper body group (faces +X when ang === 0)
  const torso = new THREE.Group();
  torso.position.y = 0.64 * s;
  root.add(torso);

  const chest = new THREE.Mesh(
    new THREE.BoxGeometry(0.42 * s, 0.62 * s, 0.64 * s),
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
  } else if (opts.isTank && opts.palette.accent) {
    const growthMat = mkMat(opts.palette.accent, 0.45, 0.08);
    const hump = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28 * s, 1), growthMat);
    hump.position.set(-0.08 * s, 0.54 * s, -0.22 * s);
    hump.castShadow = true;
    torso.add(hump);
  }

  // Head + Helmet/Cap
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22 * s, 10, 8), skinMat);
  head.position.set(0.03 * s, 0.82 * s, 0);
  head.castShadow = true;
  torso.add(head);

  if (opts.palette.hat) {
    const hatMat = mkMat(opts.palette.hat, 0.62, 0.18);
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.245 * s, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.58),
      hatMat,
    );
    helmet.position.set(0.02 * s, 0.85 * s, 0);
    helmet.castShadow = true;
    torso.add(helmet);
  }

  if (!opts.isPlayer) {
    const eyeCol = opts.isTank ? 0xff4b2b : 0xdcb448;
    const eyeMat = new THREE.MeshStandardMaterial({
      color: eyeCol,
      emissive: eyeCol,
      emissiveIntensity: 1.8,
      roughness: 0.2,
    });
    for (const ez of [-0.075, 0.075]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032 * s, 6, 6), eyeMat);
      eye.position.set(0.22 * s, 0.83 * s, ez * s);
      torso.add(eye);
    }
  }

  // Arms & Weapon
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

    const gunMat = mkMat([40, 42, 44], 0.38, 0.72);
    const gun = new THREE.Mesh(new THREE.BoxGeometry(0.74 * s, 0.12 * s, 0.09 * s), gunMat);
    gun.position.set(0.56 * s, 0.44 * s, 0.04 * s);
    gun.castShadow = true;
    torso.add(gun);

    if (opts.isPlayer) {
      const flashMat = new THREE.MeshBasicMaterial({
        color: 0xffe48a,
        transparent: true,
        opacity: 0.95,
      });
      muzzleFlash = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), flashMat);
      muzzleFlash.scale.set(1.6, 0.9, 0.9);
      muzzleFlash.position.set(1.06, 0.44, 0.04);
      muzzleFlash.visible = false;
      torso.add(muzzleFlash);

      muzzleLight = new THREE.PointLight(0xffb84d, 0, 12, 2);
      muzzleLight.position.set(1.1, 0.55, 0.04);
      torso.add(muzzleLight);
    }
  } else {
    // Outstretched infected arms
    for (const az of [-0.34, 0.34]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.54 * s, 0.16 * s, 0.16 * s), skinMat);
      arm.position.set(0.36 * s, 0.46 * s, az * s);
      arm.castShadow = true;
      torso.add(arm);
    }
  }

  // World-space HP bar for damaged enemies
  let hpBarBg: THREE.Mesh | undefined;
  let hpBarFill: THREE.Mesh | undefined;
  if (!opts.isPlayer) {
    hpBarBg = new THREE.Mesh(
      new THREE.PlaneGeometry(1.15, 0.14),
      new THREE.MeshBasicMaterial({ color: 0x0b0c0a, transparent: true, opacity: 0.78 }),
    );
    hpBarBg.position.set(0, 2.05 * s, 0);
    hpBarBg.visible = false;
    root.add(hpBarBg);

    hpBarFill = new THREE.Mesh(
      new THREE.PlaneGeometry(1.08, 0.09),
      new THREE.MeshBasicMaterial({ color: 0xcf5a3e }),
    );
    hpBarFill.position.set(0, 2.05 * s, 0.01);
    hpBarFill.visible = false;
    root.add(hpBarFill);
  }

  return {
    root,
    leftLeg,
    rightLeg,
    torso,
    muzzleFlash,
    muzzleLight,
    hitMaterials,
    baseEmissives,
    hpBarBg,
    hpBarFill,
  };
}

export function buildWorldScene(
  world: WorldData,
  libs: TextureLibrary,
  anisotropy: number,
  isSoftwareGl: boolean,
): BuiltWorldScene {
  const root = new THREE.Group();
  const S = WORLD_SCALE;
  const ww = world.config.worldSize;
  const worldMeters = ww * S; // 120m
  const extentMeters = 260; // extends well beyond playable sector into fog
  const isSnow = world.weather === 'snow';
  const isWet = world.weather === 'drizzle' || world.weather === 'heavy_rain';

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // 1. Continuous Organic Terrain (Zero Checkerboard)
  const terrainMaps = buildOrganicTerrainMaps(world, anisotropy, extentMeters, worldMeters);
  disposables.push(terrainMaps.map, terrainMaps.bumpMap, terrainMaps.roughnessMap);

  const terrainGeo = track(new THREE.PlaneGeometry(extentMeters, extentMeters, 110, 110));
  terrainGeo.rotateX(-Math.PI / 2);

  const streamZ = world.streamY * S;
  const streamHalfZM = world.streamHalfW * S;
  const posAttr = terrainGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i) + worldMeters * 0.5;
    const vz = posAttr.getZ(i) + worldMeters * 0.5;
    const distStream = Math.abs(vz - streamZ);
    let vy = 0;
    if (distStream < streamHalfZM + 1.2) {
      const t = Math.max(0, 1 - distStream / (streamHalfZM + 1.2));
      vy = -0.38 * (t * t);
    } else {
      // Subtle micro-undulation outside road/buildings
      vy = Math.sin(vx * 0.14) * Math.cos(vz * 0.14) * 0.06;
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
  waterMesh.position.set(worldMeters * 0.5, -0.09, streamZ);
  waterMesh.receiveShadow = true;
  root.add(waterMesh);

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
    m.position.set(pd.x * S, 0.026, pd.y * S);
    m.scale.set(pd.rx * S, 1, pd.ry * S);
    m.rotation.y = -pd.rot;
    m.receiveShadow = true;
    root.add(m);
  }

  // 4. Cracked Asphalt Street + Curbs + Faded Center Markings
  const roadZ = world.roadY * S;
  const roadW = world.roadHalfW * 2 * S;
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
  const dummy = new THREE.Object3D();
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

  // 5. Railway Line (gravel ballast + instanced wood sleepers + twin steel rails)
  const railX = world.railX * S;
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
  const sleeperGeo = track(new THREE.BoxGeometry(2.1, 0.1, 0.34));
  const sleeperCount = Math.floor(worldMeters / 1.1);
  const sleepers = new THREE.InstancedMesh(sleeperGeo, woodMat, sleeperCount);
  for (let i = 0; i < sleeperCount; i++) {
    const sz = 0.6 + i * 1.1;
    const onStream = Math.abs(sz - streamZ) < streamHalfZM + 0.6;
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

  const steelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x8b9296,
      map: libs.rustMetal.map,
      roughnessMap: libs.rustMetal.roughnessMap,
      roughness: 0.42,
      metalness: 0.78,
    }),
  );
  const railGeo = track(new THREE.BoxGeometry(0.11, 0.14, extentMeters));
  for (const off of [-0.66, 0.66]) {
    const rail = new THREE.Mesh(railGeo, steelMat);
    rail.position.set(railX + off, 0.16, worldMeters * 0.5);
    rail.castShadow = true;
    root.add(rail);
  }

  // 6. Bridges over the Creek
  for (const br of world.bridges) {
    const brGroup = new THREE.Group();
    brGroup.position.set(br.x * S, 0, br.y * S);
    const bDeckMat = br.kind === 'rail' ? woodMat : concreteMat;
    const deck = new THREE.Mesh(
      track(new THREE.BoxGeometry(br.hw * 2 * S, 0.24, br.hd * 2 * S)),
      bDeckMat,
    );
    deck.position.y = 0.06;
    deck.castShadow = true;
    deck.receiveShadow = true;
    brGroup.add(deck);

    // Side guardrails + vertical posts
    const railSideGeo = track(new THREE.BoxGeometry(0.18, 0.68, br.hd * 2 * S));
    for (const sx of [-1, 1]) {
      const sideBeam = new THREE.Mesh(railSideGeo, concreteMat);
      sideBeam.position.set(sx * (br.hw * S - 0.14), 0.46, 0);
      sideBeam.castShadow = true;
      sideBeam.receiveShadow = true;
      brGroup.add(sideBeam);
    }
    root.add(brGroup);
  }

  // 7. Enterable Detailed Buildings (corrugated zinc roofs, relief pilasters, interior props)
  const buildings: BuildingRig[] = [];
  const roofTintMap: Record<BuildingObstacle['style'], number> = {
    cabin: 0x7b4e3e,
    brick: 0x5c5852,
    shelter: 0x626b5c,
  };

  for (const b of world.buildings) {
    const bGroup = new THREE.Group();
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

    const floorMesh = new THREE.Mesh(
      track(new THREE.BoxGeometry(hw * 2 - 0.2, 0.06, hd * 2 - 0.2)),
      b.style === 'cabin' ? woodMat : concreteMat,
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
      const tex = b.style === 'cabin' ? libs.wood : libs.concrete;
      const m = track(
        new THREE.MeshStandardMaterial({
          color: wallCol,
          map: tex.map,
          bumpMap: tex.bumpMap,
          bumpScale: 0.08,
          roughnessMap: tex.roughnessMap,
          roughness: 0.9,
          metalness: 0.04,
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
      if (b.style !== 'shelter' && ((w.side === 'south-left' && w.hw * S > 0.9) || (w.side === 'east' && w.hd * S > 0.9))) {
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
    const roofTex = b.style === 'cabin' ? libs.corrugated : b.style === 'shelter' ? libs.groundDetail : libs.concrete;
    const roofMat = track(
      new THREE.MeshStandardMaterial({
        color: roofBaseColor,
        map: roofTex.map,
        bumpMap: roofTex.bumpMap,
        bumpScale: b.style === 'cabin' ? 0.14 : 0.08,
        roughnessMap: roofTex.roughnessMap,
        roughness: b.style === 'cabin' ? 0.62 : 0.88,
        metalness: b.style === 'cabin' ? 0.48 : 0.08,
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

  // 8. Branched Trees (NO CONES: tapered trunk + branches + displaced foliage clusters)
  const trees: TreeRig[] = [];
  const barkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x664d39,
      map: libs.bark.map,
      bumpMap: libs.bark.bumpMap,
      bumpScale: 0.14,
      roughnessMap: libs.bark.roughnessMap,
      roughness: 0.94,
    }),
  );
  const foliageGeo1 = track(makeDisplacedGeo(new THREE.IcosahedronGeometry(1.15, 1), 17, 0.22));
  const foliageGeo2 = track(makeDisplacedGeo(new THREE.IcosahedronGeometry(0.92, 1), 43, 0.24));

  for (const o of world.obstacles) {
    if (o.type !== 'tree') continue;
    const t = o as TreeObstacle;
    const tGroup = new THREE.Group();
    tGroup.position.set(t.x * S, 0, t.y * S);
    const sc = t.scale;

    // Tapered trunk
    const trunk = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.22 * sc, 0.38 * sc, 2.5 * sc, 7)),
      barkMat,
    );
    trunk.position.y = 1.2 * sc;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    tGroup.add(trunk);

    // Secondary angled branches
    const canopyGroup = new THREE.Group();
    canopyGroup.position.y = 2.0 * sc;
    tGroup.add(canopyGroup);

    const foliageColor = isSnow
      ? new THREE.Color(0x96aab0)
      : new THREE.Color().setRGB(
          0.26 * t.greenTone,
          0.38 * t.greenTone,
          0.21 * t.greenTone,
        );
    const leafMat = track(
      new THREE.MeshStandardMaterial({
        color: foliageColor,
        map: libs.foliage.map,
        bumpMap: libs.foliage.bumpMap,
        bumpScale: 0.12,
        roughnessMap: libs.foliage.roughnessMap,
        roughness: 0.88,
      }),
    );

    const R = createRng((t.seed * 100) | 0);
    for (let bIdx = 0; bIdx < 3; bIdx++) {
      const ang = (bIdx / 3) * Math.PI * 2 + R() * 0.8;
      const br = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.08 * sc, 0.15 * sc, 1.3 * sc, 5)),
        barkMat,
      );
      br.position.set(Math.cos(ang) * 0.45 * sc, 0.35 * sc, Math.sin(ang) * 0.45 * sc);
      br.rotation.z = -Math.cos(ang) * 0.65;
      br.rotation.x = Math.sin(ang) * 0.65;
      br.castShadow = true;
      canopyGroup.add(br);

      const cluster = new THREE.Mesh(foliageGeo1, leafMat);
      cluster.position.set(
        Math.cos(ang) * 0.95 * sc,
        (0.75 + R() * 0.45) * sc,
        Math.sin(ang) * 0.95 * sc,
      );
      cluster.scale.setScalar((0.88 + R() * 0.32) * sc);
      cluster.rotation.y = R() * Math.PI;
      cluster.castShadow = true;
      cluster.receiveShadow = true;
      canopyGroup.add(cluster);
    }

    const crown = new THREE.Mesh(foliageGeo2, leafMat);
    crown.position.set(0, 1.35 * sc, 0);
    crown.scale.setScalar(1.08 * sc);
    crown.castShadow = true;
    crown.receiveShadow = true;
    canopyGroup.add(crown);

    root.add(tGroup);
    trees.push({ group: tGroup, canopyGroup, seed: t.seed });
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

  for (const o of world.obstacles) {
    if (o.type === 'crate') {
      const c = o as CrateObstacle;
      const g = new THREE.Group();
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
        steelMat,
      );
      brace.position.y = c.h * S - 0.1;
      g.add(brace);
      g.position.set(c.x * S, 0, c.y * S);
      root.add(g);
    } else if (o.type === 'silo') {
      const silo = o as SiloObstacle;
      const g = new THREE.Group();
      const sr = silo.r * S;
      const sh = silo.h * S;
      const siloMat = track(
        new THREE.MeshStandardMaterial({
          color: 0x848b8d,
          map: libs.rustMetal.map,
          bumpMap: libs.rustMetal.bumpMap,
          bumpScale: 0.09,
          roughnessMap: libs.rustMetal.roughnessMap,
          roughness: 0.62,
          metalness: 0.58,
        }),
      );
      const pad = new THREE.Mesh(track(new THREE.CylinderGeometry(sr * 1.15, sr * 1.2, 0.25, 16)), concreteMat);
      pad.position.y = 0.12;
      pad.receiveShadow = true;
      g.add(pad);

      const tank = new THREE.Mesh(track(new THREE.CylinderGeometry(sr, sr, sh, 18)), siloMat);
      tank.position.y = sh * 0.5 + 0.2;
      tank.castShadow = true;
      tank.receiveShadow = true;
      g.add(tank);

      for (const f of [0.3, 0.62, 0.92]) {
        const ring = new THREE.Mesh(track(new THREE.TorusGeometry(sr + 0.03, 0.045, 6, 18)), steelMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = sh * f;
        g.add(ring);
      }

      const dome = new THREE.Mesh(
        track(new THREE.SphereGeometry(sr, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)),
        siloMat,
      );
      dome.position.y = sh + 0.2;
      dome.castShadow = true;
      g.add(dome);

      g.position.set(silo.x * S, 0, silo.y * S);
      root.add(g);
    } else if (o.type === 'rock') {
      const r = o as RockObstacle;
      const rockMat = track(
        new THREE.MeshStandardMaterial({
          color: isSnow ? 0x9aa2a8 : 0x727067,
          map: libs.concrete.map,
          bumpMap: libs.concrete.bumpMap,
          bumpScale: 0.14,
          roughness: 0.94,
        }),
      );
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
      g.position.set(r.x * S, 0, r.y * S);
      root.add(g);
    } else if (o.type === 'vehicle') {
      const v = o as VehicleObstacle;
      const vGroup = new THREE.Group();
      vGroup.position.set(v.x * S, 0, v.y * S);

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

      buildCarBody(intactGroup, bodyMat, false);
      buildCarBody(wreckGroup, charredMat, true);

      const scorch = new THREE.Mesh(
        track(new THREE.CircleGeometry(Math.max(vhw, vhd) * 1.35, 16)),
        track(
          new THREE.MeshBasicMaterial({
            color: 0x0d0a08,
            transparent: true,
            opacity: 0.72,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -1,
          }),
        ),
      );
      scorch.rotation.x = -Math.PI / 2;
      scorch.position.y = 0.03;
      wreckGroup.add(scorch);

      const emberMesh = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.22, 8, 6)),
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
      bGroup.position.set(br.x * S, 0, br.y * S);

      const intactGroup = new THREE.Group();
      const bRad = br.r * S;
      const bH = br.h * S;
      const bMat = track(
        new THREE.MeshStandardMaterial({
          color: br.explosive ? 0x9b3128 : 0x45677a,
          map: libs.rustMetal.map,
          bumpMap: libs.rustMetal.bumpMap,
          bumpScale: 0.06,
          roughnessMap: libs.rustMetal.roughnessMap,
          roughness: 0.64,
          metalness: 0.52,
        }),
      );
      const drum = new THREE.Mesh(track(new THREE.CylinderGeometry(bRad, bRad, bH, 12)), bMat);
      drum.position.y = bH * 0.5;
      drum.castShadow = true;
      drum.receiveShadow = true;
      intactGroup.add(drum);

      const rimGeo = track(new THREE.TorusGeometry(bRad + 0.02, 0.03, 6, 12));
      for (const ry of [0.12, bH * 0.5, bH - 0.05]) {
        const rim = new THREE.Mesh(rimGeo, br.explosive && Math.abs(ry - bH * 0.5) < 0.1 ? track(new THREE.MeshStandardMaterial({ color: 0xc29e3c, roughness: 0.7 })) : charredMat);
        rim.rotation.x = Math.PI / 2;
        rim.position.y = ry;
        intactGroup.add(rim);
      }

      const wreckGroup = new THREE.Mesh(
        track(new THREE.CircleGeometry(1.1, 14)),
        track(
          new THREE.MeshBasicMaterial({
            color: 0x0c0a08,
            transparent: true,
            opacity: 0.72,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -1,
          }),
        ),
      );
      wreckGroup.rotation.x = -Math.PI / 2;
      wreckGroup.position.y = 0.03;
      wreckGroup.visible = false;

      bGroup.add(intactGroup, wreckGroup);
      root.add(bGroup);
      barrels.push({ data: br, intactGroup, wreckGroup });
    } else if (o.type === 'pole') {
      const p = o as PoleObstacle;
      const pg = new THREE.Group();
      pg.position.set(p.x * S, 0, p.y * S);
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

        // Add selective warm sodium PointLights on key streetlamps (GPU-friendly budget)
        if (!isSoftwareGl && poleLights.length < 4) {
          const light = new THREE.PointLight(0xffbe6b, 6.5, 16, 1.8);
          light.position.set(0, ph - 0.35, armDir);
          pg.add(light);
          poleLights.push({ light, seed: p.x });
        }
      }
      root.add(pg);
    }
  }

  // 10. Fires (Flickering Campfires / Wreck Fires with PointLight + Emissive Flames)
  const fires: FireRig[] = [];
  for (const f of world.fires) {
    const fg = new THREE.Group();
    fg.position.set(f.x * S, 0, f.y * S);

    const ash = new THREE.Mesh(
      track(new THREE.CylinderGeometry(f.radius * S * 0.8, f.radius * S, 0.12, 10)),
      charredMat,
    );
    ash.position.y = 0.06;
    fg.add(ash);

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
      fl.position.set((i - 1) * 0.16, 0.42, (i % 2 === 0 ? 1 : -1) * 0.1);
      fg.add(fl);
      flames.push(fl);
    }

    const light = new THREE.PointLight(0xff7d2a, 10, 18, 1.7);
    light.position.set(0, 1.15, 0);
    fg.add(light);

    root.add(fg);
    fires.push({ data: f, light, flames });
  }

  // 11. Scattered Clutter (Rubble, Trash, Tires) + Wooden Fences + Ground Undergrowth
  for (const cl of world.clutter) {
    const cg = new THREE.Group();
    cg.position.set(cl.x * S, 0, cl.y * S);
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
      const fz = f.y * S;
      const fyRot = -f.rot;
      const panelSpanM = (f.hw * 2 * S) / Math.max(1, f.panels);
      const startLocalX = -f.hw * S;

      fenceBaseMat4.makeRotationY(fyRot);
      fenceBaseMat4.setPosition(fx, 0, fz);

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
      dbgLines.position.set(fx, (f.h * S) * 0.5, fz);
      dbgLines.rotation.y = fyRot;
      fenceDebugGroup.add(dbgLines);
    }

    fencePostInst.count = postIdx;
    fenceRailInst.count = railIdx;
    fencePostInst.computeBoundingSphere();
    fenceRailInst.computeBoundingSphere();
    root.add(fencePostInst, fenceRailInst);
  }

  // Instanced undergrowth / low scrub grass tufts (vegetação rasteira)
  const tuftGeo = track(new THREE.ConeGeometry(0.24, 0.55, 4));
  tuftGeo.translate(0, 0.25, 0);
  const tuftMat = track(
    new THREE.MeshStandardMaterial({
      color: isSnow ? 0x9aa4a0 : 0x5c683d,
      roughness: 0.92,
    }),
  );
  const tuftRng = createRng(9123);
  const tuftCount = 360;
  const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftCount);
  const cTmp = new THREE.Color();
  let placedTufts = 0;
  for (let i = 0; i < 900 && placedTufts < tuftCount; i++) {
    const wx = 4 + tuftRng() * (worldMeters - 8);
    const wz = 4 + tuftRng() * (worldMeters - 8);
    if (Math.abs(wz - roadZ) < roadW * 0.6 || Math.abs(wz - streamZ) < streamHalfZM + 1.5) {
      continue;
    }
    dummy.position.set(wx, 0, wz);
    dummy.rotation.set(tuftRng() * 0.25 - 0.12, tuftRng() * Math.PI * 2, tuftRng() * 0.25 - 0.12);
    const sc = 0.65 + tuftRng() * 0.85;
    dummy.scale.set(sc, sc * (0.7 + tuftRng() * 0.6), sc);
    dummy.updateMatrix();
    tufts.setMatrixAt(placedTufts, dummy.matrix);
    cTmp.setHSL(0.22 + tuftRng() * 0.06, isSnow ? 0.08 : 0.28, isSnow ? 0.55 : 0.28 + tuftRng() * 0.14);
    tufts.setColorAt(placedTufts, cTmp);
    placedTufts++;
  }
  tufts.count = placedTufts;
  tufts.receiveShadow = true;
  tufts.computeBoundingSphere();
  root.add(tufts);

  // 12. Extraction Zone Pad + Beacons
  const ex = world.config.extraction.x * S;
  const ez = world.config.extraction.y * S;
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
  padRing.position.set(ex, 0.04, ez);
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
  extractionProgressRing.position.set(ex, 0.048, ez);
  extractionProgressRing.visible = false;
  root.add(extractionProgressRing);

  const extractionBeacons: THREE.MeshStandardMaterial[] = [];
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
    beacon.position.set(ex + Math.cos(a) * er, 0.18, ez + Math.sin(a) * er);
    beacon.castShadow = true;
    root.add(beacon);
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
    pg.position.set(k.x * S, 0.35, k.y * S);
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
      isTank: e.kind === 'tank',
    });
    rig.root.position.set(e.x * S, 0, e.y * S);
    root.add(rig.root);
    enemyRigs.set(e.id, rig);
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

      // Always add concrete post at segment start
      dummy.position.set(horizontal ? pCoord : fixedCoord, 1.16, horizontal ? fixedCoord : pCoord);
      dummy.rotation.set(0, horizontal ? 0 : Math.PI / 2, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postTransforms.push(dummy.matrix.clone());

      // Skip full solid panel over road, railway & creek openings (replaced by barricades/culverts below)
      const isOpening = horizontal
        ? Math.abs(c - railX) < 2.2
        : Math.abs(c - roadZ) < roadW * 0.58 || Math.abs(c - streamZ) < streamHalfZM + 0.8;
      if (isOpening) continue;

      dummy.position.set(horizontal ? c : fixedCoord, 1.0, horizontal ? fixedCoord : c);
      dummy.rotation.set(0, horizontal ? 0 : Math.PI / 2, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      panelTransforms.push(dummy.matrix.clone());

      dummy.position.set(horizontal ? c : fixedCoord, 2.24, horizontal ? fixedCoord : c);
      dummy.updateMatrix();
      wireTransforms.push(dummy.matrix.clone());
    }
    // End corner post
    dummy.position.set(horizontal ? worldMeters : fixedCoord, 1.16, horizontal ? fixedCoord : worldMeters);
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

  // Railway buffer stops at North/South track borders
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

  // Creek floodgate iron grilles at West/East creek borders
  const gateBeamGeo = track(new THREE.BoxGeometry(0.32, 1.5, streamHalfZM * 2.1));
  const gateBarGeo = track(new THREE.CylinderGeometry(0.05, 0.05, 1.5, 6));
  for (const cx of [-0.35, worldMeters + 0.35]) {
    const beam = new THREE.Mesh(gateBeamGeo, concreteMat);
    beam.position.set(cx, 1.45, streamZ);
    beam.castShadow = true;
    root.add(beam);
    for (let bz = -streamHalfZM + 0.45; bz <= streamHalfZM - 0.45; bz += 0.55) {
      const bar = new THREE.Mesh(gateBarGeo, steelMat);
      bar.position.set(cx, 0.55, streamZ + bz);
      root.add(bar);
    }
  }

  return {
    root,
    buildings,
    vehicles,
    barrels,
    fires,
    trees,
    poleLights,
    pickupMeshes,
    enemyRigs,
    extractionBeacons,
    extractionRingMat,
    extractionProgressRing,
    terrainMat,
    fenceDebugGroup,
    waterUniforms,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

export function syncEnemyRigs(
  built: BuiltWorldScene,
  enemies: EnemyInstance[],
  cameraQuat: THREE.Quaternion,
  timeSec: number,
): void {
  const activeIds = new Set<number>();
  for (const e of enemies) {
    activeIds.add(e.id);
    const rig = built.enemyRigs.get(e.id);
    if (!rig) continue;

    rig.root.position.set(e.x * WORLD_SCALE, 0, e.y * WORLD_SCALE);
    rig.torso.rotation.y = -e.ang;

    const stride = e.moving ? Math.sin(e.phase) * 0.58 : 0;
    rig.leftLeg.rotation.z = stride;
    rig.rightLeg.rotation.z = -stride;
    rig.torso.position.y =
      0.64 * e.sc + (e.moving ? Math.abs(Math.sin(e.phase)) * 0.08 : Math.sin(timeSec * 2 + e.id) * 0.02);

    // Hit flash feedback
    const flash = e.hitFlash > 0 ? 1 : 0;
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
    if (!activeIds.has(id)) {
      built.root.remove(rig.root);
      built.enemyRigs.delete(id);
    }
  }
}

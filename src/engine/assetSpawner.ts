import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CrateObstacle, WorldObstacle } from '../types/game';
import { WORLD_SCALE } from './sceneBuilders';

interface CachedGltf {
  group: THREE.Group;
  animations: THREE.AnimationClip[];
}

const gltfLoader = new GLTFLoader();
const gltfCache = new Map<string, CachedGltf>();

export const ASSET_CATALOG: Record<string, string[]> = {
  arvore: ['arvore2.glb', 'arvore3.glb'],
  arvoremorta: ['arvoremorta1.glb', 'arvoremorta2.glb', 'arvoremorta3.glb', 'arvoremorta4.glb'],
  coqueiro: ['coqueiro1.glb', 'coqueiro2.glb'],
  arvore_mista: [
    'arvore2.glb',
    'arvore3.glb',
    'arvoremorta1.glb',
    'arvoremorta2.glb',
    'arvoremorta3.glb',
    'arvoremorta4.glb',
    'coqueiro1.glb',
    'coqueiro2.glb',
  ],
  milharal: ['milharal1.glb', 'milharal2.glb', 'milharal3.glb', 'milharal4.glb', 'milharal5.glb'],
  tomateiro: ['tomateiro.glb'],
  troncogrande: ['troncogrande.glb'],
  troncos: ['troncos.glb'],
  casafechada: ['casafechada.glb'],
  celeiro: ['celeiro.glb'],
  celeirofechado: ['celeirofechado.glb'],
  prediofechado: ['prediofechado1.glb', 'prediofechado2.glb', 'prediofechado3.glb', 'prediofechado4.glb'],
  silo: ['silo1.glb', 'silo2.glb'],
  moinho: ['moinho.glb'],
  poco: ['poco.glb'],
  caixadagua: ['caixadagua.glb'],
  calcada: ['calcada1.glb', 'calcada2.glb'],
  cerca: ['cerca.glb'],
  fogueira: ['fogueira.glb'],
  semaforo: ['semaforo.glb'],
  placaatencao: ['placaatencao.glb'],
  placapare: ['placapare.glb'],
  bike: ['bike.glb'],
  jeep: ['jeep.glb'],
  tank: ['tank.glb'],
  carroca: ['carroca2.glb'],
  locomotiva: ['locomotiva.glb'],
  trem: ['trem.glb'],
  vagao: ['vagao1.glb', 'vagao2.glb', 'vagao3.glb', 'vagao4.glb', 'vagao5.glb'],
  barco: ['barco1.glb', 'barco2.glb'],
  bote: ['bote.glb'],
  banco: ['banco1.glb', 'banco2.glb'],
  bau: ['bau1.glb', 'bau2.glb'],
  caixa: ['caixa1.glb', 'caixa2.glb'],
  dog: ['dog1.glb', 'dog2.glb'],
  vaca: ['vaca1.glb', 'vaca2.glb'],
  burro: ['burro.glb'],
  cavalo: ['cavalo.glb'],
  veado: ['veado.glb'],
  lobo: ['lobo.glb'],
  leao: ['leao.glb'],
  iena: ['iena.glb'],
  raposa: ['raposa.glb'],
};

export const ASSET_HEIGHT_MULTIPLIERS: Record<string, number> = {
  fogueira: 0.30,
  bau: 0.48,
  caixa: 0.68,
  tomateiro: 0.55,
  bike: 0.62,
  troncogrande: 0.55,
  troncos: 0.50,
  banco: 0.52,
  cerca: 0.75,
  poco: 0.85,
  placapare: 1.25,
  placaatencao: 1.25,
  calcada: 0.12,
  dog: 0.45,
  raposa: 0.42,
  iena: 0.55,
  lobo: 0.60,
  leao: 0.72,
  veado: 0.88,
  burro: 0.85,
  vaca: 0.92,
  cavalo: 1.05,
  milharal: 1.25,
  barco: 0.85,
  bote: 0.65,
  carroca: 1.15,
  jeep: 1.25,
  tank: 1.55,
  semaforo: 2.35,
  vagao: 2.25,
  trem: 2.40,
  locomotiva: 2.55,
  casafechada: 2.60,
  celeiro: 3.10,
  celeirofechado: 3.10,
  prediofechado: 3.60,
  caixadagua: 3.80,
  silo: 4.40,
  moinho: 4.80,
  coqueiro: 3.40,
  arvoremorta: 3.20,
  arvore: 3.50,
};

function getBaseAssetKey(filename: string): string {
  const clean = filename.replace(/\.glb$/, '');
  const stripped = clean.replace(/[0-9]+$/, '');
  if (stripped in ASSET_HEIGHT_MULTIPLIERS) return stripped;
  const sortedKeys = Object.keys(ASSET_HEIGHT_MULTIPLIERS).sort((a, b) => b.length - a.length);
  for (const key of sortedKeys) {
    if (clean.startsWith(key)) return key;
  }
  return stripped;
}

export interface OccludableAsset {
  group: THREE.Group;
  wx: number;
  wz: number;
  materials: THREE.Material[];
}

export const occludableAssets: OccludableAsset[] = [];

export function clearOccludableAssets(): void {
  occludableAssets.length = 0;
}

export async function loadGlbAssetWithAnims(
  fileName: string,
): Promise<{ group: THREE.Group; animations: THREE.AnimationClip[] }> {
  const cached = gltfCache.get(fileName);
  if (cached) {
    return {
      group: SkeletonUtils.clone(cached.group) as THREE.Group,
      animations: cached.animations,
    };
  }

  return new Promise((resolve, reject) => {
    gltfLoader.load(
      `/assets/${fileName}`,
      (gltf) => {
        const group = gltf.scene;
        group.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
          }
        });
        const animations = gltf.animations ?? [];
        gltfCache.set(fileName, { group, animations });
        resolve({
          group: SkeletonUtils.clone(group) as THREE.Group,
          animations,
        });
      },
      undefined,
      (err) => reject(err),
    );
  });
}

export async function loadGlbAsset(fileName: string): Promise<THREE.Group> {
  const res = await loadGlbAssetWithAnims(fileName);
  return res.group;
}

export interface SpawnOptions {
  rot?: number;
  scale?: number;
  solid?: boolean;
  gameplayCoords?: boolean;
  seed?: number;
  playerHeight?: number;
  castShadow?: boolean;
}

export async function spawnAsset(
  scene: THREE.Group,
  obstacles: WorldObstacle[] | null,
  categoryOrName: string,
  pos: { x: number; y: number; z?: number },
  opts: SpawnOptions = {},
): Promise<{
  group: THREE.Group;
  box: THREE.Box3;
  localSize: THREE.Vector3;
  animations: THREE.AnimationClip[];
} | null> {
  let fileName = categoryOrName;
  const list = ASSET_CATALOG[categoryOrName];
  if (list && list.length > 0) {
    const idx = opts.seed !== undefined ? Math.abs(Math.floor(opts.seed)) % list.length : Math.floor(Math.random() * list.length);
    fileName = list[idx];
  } else if (!fileName.endsWith('.glb')) {
    fileName = `${fileName}.glb`;
  }

  try {
    const { group, animations } = await loadGlbAssetWithAnims(fileName);
    const scale = opts.scale ?? 1.0;
    const rot = opts.rot ?? 0;
    const useGameplay = opts.gameplayCoords ?? true;
    const playerHeight = opts.playerHeight ?? 1.8;

    const wx = useGameplay ? pos.x * WORLD_SCALE : pos.x;
    const wy = pos.z ?? (useGameplay ? 0 : pos.y);
    const wz = useGameplay ? pos.y * WORLD_SCALE : (pos.z !== undefined ? pos.y : 0);

    // 1. Proportional size normalization based on playerHeight
    const rawBox = new THREE.Box3().setFromObject(group);
    const rawSize = new THREE.Vector3();
    rawBox.getSize(rawSize);
    const rawHeight = rawSize.y > 0.001 ? rawSize.y : 1.0;

    const baseKey = getBaseAssetKey(fileName);
    const multiplier = ASSET_HEIGHT_MULTIPLIERS[baseKey] ?? 1.0;

    const isOrganic =
      baseKey === 'arvore' ||
      baseKey === 'arvoremorta' ||
      baseKey === 'coqueiro' ||
      baseKey === 'milharal' ||
      baseKey === 'dog' ||
      baseKey === 'vaca' ||
      baseKey === 'cavalo' ||
      baseKey === 'veado' ||
      baseKey === 'lobo' ||
      baseKey === 'leao' ||
      baseKey === 'iena' ||
      baseKey === 'burro' ||
      baseKey === 'raposa';
    const jitter = isOrganic ? (0.9 + Math.random() * 0.2) : 1.0;

    const finalScale = ((playerHeight * multiplier) / rawHeight) * scale * jitter;

    // Measure unrotated scaled dimensions for literal oriented collision boxes
    group.position.set(0, 0, 0);
    group.rotation.y = 0;
    group.scale.setScalar(finalScale);
    group.updateMatrixWorld(true);
    const localSize = new THREE.Vector3();
    new THREE.Box3().setFromObject(group).getSize(localSize);

    // Apply final position and rotation, then flush base min.y to wy
    group.position.set(wx, wy, wz);
    group.rotation.y = rot;
    group.updateMatrixWorld(true);

    const scaledBox = new THREE.Box3().setFromObject(group);
    group.position.y -= scaledBox.min.y - wy;
    group.updateMatrixWorld(true);

    const finalBox = new THREE.Box3().setFromObject(group);
    scene.add(group);

    const isVegetation = baseKey === 'arvore' || baseKey === 'arvoremorta' || baseKey === 'coqueiro';
    const isPassThrough =
      baseKey === 'milharal' ||
      baseKey === 'tomateiro' ||
      baseKey === 'calcada' ||
      baseKey === 'fogueira';
    const allowShadow =
      opts.castShadow ??
      (!isPassThrough && baseKey !== 'troncos' && baseKey !== 'troncogrande');

    // Collect & clone vegetation materials per instance so camera occlusion fade never mutates shared GLB cache
    const materials: THREE.Material[] = [];
    group.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = allowShadow;
        if (isPassThrough) mesh.receiveShadow = baseKey === 'calcada';
        if (isVegetation && mesh.material) {
          if (Array.isArray(mesh.material)) {
            const cloned = mesh.material.map((m) => m.clone());
            mesh.material = cloned;
            materials.push(...cloned);
          } else {
            const cloned = mesh.material.clone();
            mesh.material = cloned;
            materials.push(cloned);
          }
        }
      }
    });

    if (isVegetation) {
      occludableAssets.push({ group, wx, wz, materials });
    }

    if (obstacles && opts.solid !== false && !isPassThrough) {
      const center = new THREE.Vector3();
      finalBox.getCenter(center);

      if (isVegetation) {
        // Colisão apenas na base/tronco (raio estreito fixo no tronco de 0.45m)
        const trunkRadiusMeters = 0.45;
        obstacles.push({
          type: 'tree',
          x: center.x / WORLD_SCALE,
          y: center.z / WORLD_SCALE,
          r: trunkRadiusMeters / WORLD_SCALE,
          scale: finalScale,
          greenTone: 1.0,
          seed: opts.seed ?? 123,
        });
      } else if (baseKey === 'cerca') {
        obstacles.push({
          type: 'fence',
          x: center.x / WORLD_SCALE,
          y: center.z / WORLD_SCALE,
          hw: (localSize.x * 0.46) / WORLD_SCALE,
          hd: (localSize.z * 0.46) / WORLD_SCALE,
          h: localSize.y / WORLD_SCALE,
          panels: 1,
          rot: -rot,
        });
      } else {
        const isLoot = baseKey === 'caixa' || baseKey === 'bau';
        const isStructureOrTrain =
          baseKey === 'locomotiva' ||
          baseKey === 'trem' ||
          baseKey === 'vagao' ||
          baseKey === 'casafechada' ||
          baseKey === 'celeiro' ||
          baseKey === 'celeirofechado' ||
          baseKey === 'prediofechado' ||
          baseKey === 'silo' ||
          baseKey === 'moinho' ||
          baseKey === 'caixadagua' ||
          baseKey === 'poco' ||
          baseKey === 'carroca' ||
          baseKey === 'bike';
        obstacles.push({
          type: 'crate',
          x: center.x / WORLD_SCALE,
          y: center.z / WORLD_SCALE,
          hw: (localSize.x * 0.46) / WORLD_SCALE,
          hd: (localSize.z * 0.46) / WORLD_SCALE,
          h: localSize.y / WORLD_SCALE,
          color: [120, 120, 120],
          rot: Math.abs(rot) > 0.01 ? -rot : 0,
          isLootCrate: isLoot,
          noJumpOver: isStructureOrTrain,
        } as CrateObstacle);
      }
    }

    return { group, box: finalBox, localSize, animations };
  } catch (e) {
    console.warn(`Failed to spawn asset ${fileName}:`, e);
    return null;
  }
}

export function updateOcclusionFade(playerX: number, playerY: number): void {
  const pwx = playerX * WORLD_SCALE;
  const pwz = playerY * WORLD_SCALE;
  const fadeDistSq = 3.6 * 3.6;

  for (const item of occludableAssets) {
    const dx = item.wx - pwx;
    const dz = item.wz - pwz;
    const shouldFade = dx * dx + dz * dz < fadeDistSq;
    const targetOpacity = shouldFade ? 0.3 : 1.0;

    for (const mat of item.materials) {
      if (!mat || !('opacity' in mat)) continue;
      const m = mat as THREE.Material & { opacity: number };
      const curOpacity = m.opacity ?? 1.0;
      if (!shouldFade && curOpacity >= 0.995 && !m.transparent) {
        continue;
      }

      const nextOpacity = THREE.MathUtils.lerp(curOpacity, targetOpacity, 0.18);
      const settledOpaque = !shouldFade && nextOpacity >= 0.995;
      const finalOpacity = settledOpaque ? 1.0 : nextOpacity;
      const wantTransparent = !settledOpaque;

      if (m.transparent !== wantTransparent) {
        m.transparent = wantTransparent;
        m.depthWrite = !wantTransparent;
        m.needsUpdate = true;
      }
      if (Math.abs(curOpacity - finalOpacity) > 0.001) {
        m.opacity = finalOpacity;
      }
    }
  }
}
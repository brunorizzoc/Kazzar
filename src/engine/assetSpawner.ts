import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { WorldObstacle } from '../types/game';
import { WORLD_SCALE } from './sceneBuilders';

const gltfLoader = new GLTFLoader();
const gltfCache = new Map<string, THREE.Group>();

export const ASSET_CATALOG: Record<string, string[]> = {
  arvore: ['arvore1.glb', 'arvore2.glb', 'arvore3.glb'],
  arvoremorta: ['arvoremorta1.glb', 'arvoremorta2.glb', 'arvoremorta3.glb', 'arvoremorta4.glb'],
  coqueiro: ['coqueiro1.glb', 'coqueiro2.glb'],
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
  carroca: ['carroca1.glb', 'carroca2.glb'],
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
};

export const ASSET_HEIGHT_MULTIPLIERS: Record<string, number> = {
  fogueira: 0.30,
  bau: 0.42,
  caixa: 0.45,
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
  for (const key of Object.keys(ASSET_HEIGHT_MULTIPLIERS)) {
    if (clean.startsWith(key)) return key;
  }
  return clean.replace(/[0-9]/g, '');
}

export interface OccludableAsset {
  group: THREE.Group;
  wx: number;
  wz: number;
  materials: THREE.Material[];
}

export const occludableAssets: OccludableAsset[] = [];

export async function loadGlbAsset(fileName: string): Promise<THREE.Group> {
  const cached = gltfCache.get(fileName);
  if (cached) return cached.clone(true);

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
        gltfCache.set(fileName, group);
        resolve(group.clone(true));
      },
      undefined,
      (err) => reject(err),
    );
  });
}

export interface SpawnOptions {
  rot?: number;
  scale?: number;
  solid?: boolean;
  gameplayCoords?: boolean;
  seed?: number;
  playerHeight?: number;
}

export async function spawnAsset(
  scene: THREE.Group,
  obstacles: WorldObstacle[] | null,
  categoryOrName: string,
  pos: { x: number; y: number; z?: number },
  opts: SpawnOptions = {},
): Promise<{ group: THREE.Group; box: THREE.Box3 } | null> {
  let fileName = categoryOrName;
  const list = ASSET_CATALOG[categoryOrName];
  if (list && list.length > 0) {
    const idx = opts.seed !== undefined ? Math.abs(Math.floor(opts.seed)) % list.length : Math.floor(Math.random() * list.length);
    fileName = list[idx];
  } else if (!fileName.endsWith('.glb')) {
    fileName = `${fileName}.glb`;
  }

  try {
    const group = await loadGlbAsset(fileName);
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

    const isOrganic = baseKey === 'arvore' || baseKey === 'arvoremorta' || baseKey === 'coqueiro' || baseKey === 'milharal' || baseKey === 'dog' || baseKey === 'vaca' || baseKey === 'cavalo' || baseKey === 'veado' || baseKey === 'lobo' || baseKey === 'leao' || baseKey === 'iena' || baseKey === 'burro';
    const jitter = isOrganic ? (0.9 + Math.random() * 0.2) : 1.0;

    const finalScale = ((playerHeight * multiplier) / rawHeight) * scale * jitter;

    group.position.set(wx, wy, wz);
    group.rotation.y = rot;
    group.scale.setScalar(finalScale);
    group.updateMatrixWorld(true);

    // Encaixe perfeito no chão (y = 0) usando min.y da caixa escalonada
    const scaledBox = new THREE.Box3().setFromObject(group);
    group.position.y -= scaledBox.min.y - wy;
    group.updateMatrixWorld(true);

    const finalBox = new THREE.Box3().setFromObject(group);
    scene.add(group);

    // Collect materials for Camera Fade (Occlusion Transparency)
    const materials: THREE.Material[] = [];
    group.traverse((child) => {
      if ((child as THREE.Mesh).isMesh && (child as THREE.Mesh).material) {
        const mat = (child as THREE.Mesh).material as THREE.Material | THREE.Material[];
        if (Array.isArray(mat)) {
          materials.push(...mat);
        } else {
          materials.push(mat);
        }
      }
    });

    const isVegetation = baseKey === 'arvore' || baseKey === 'arvoremorta' || baseKey === 'coqueiro';
    if (isVegetation) {
      occludableAssets.push({ group, wx, wz, materials });
    }

    // Exceção de passagem: milharal e calcada não bloqueiam movimento
    const isPassThrough = baseKey === 'milharal' || baseKey === 'calcada';

    if (obstacles && opts.solid !== false && !isPassThrough) {
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      finalBox.getSize(size);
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
        } as any);
      } else if (Math.abs(rot) > 0.01) {
        obstacles.push({
          type: 'fence',
          x: center.x / WORLD_SCALE,
          y: center.z / WORLD_SCALE,
          hw: (size.x * 0.45) / WORLD_SCALE,
          hd: (size.z * 0.45) / WORLD_SCALE,
          h: size.y / WORLD_SCALE,
          panels: 1,
          rot,
        } as any);
      } else {
        obstacles.push({
          type: 'crate',
          x: center.x / WORLD_SCALE,
          y: center.z / WORLD_SCALE,
          hw: (size.x * 0.45) / WORLD_SCALE,
          hd: (size.z * 0.45) / WORLD_SCALE,
          h: size.y / WORLD_SCALE,
          color: [120, 120, 120],
        } as any);
      }
    }

    return { group, box: finalBox };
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
    const distSq = (item.wx - pwx) * (item.wx - pwx) + (item.wz - pwz) * (item.wz - pwz);
    const shouldFade = distSq < fadeDistSq;
    const targetOpacity = shouldFade ? 0.3 : 1.0;

    for (const mat of item.materials) {
      if (mat && 'opacity' in mat) {
        if (shouldFade) {
          mat.transparent = true;
          mat.depthWrite = false;
        } else {
          mat.depthWrite = true;
        }
        (mat as any).opacity = THREE.MathUtils.lerp((mat as any).opacity ?? 1.0, targetOpacity, 0.15);
        mat.needsUpdate = true;
      }
    }
  }
}

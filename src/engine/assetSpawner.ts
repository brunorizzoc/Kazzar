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

    const wx = useGameplay ? pos.x * WORLD_SCALE : pos.x;
    const wy = pos.z ?? (useGameplay ? 0 : pos.y);
    const wz = useGameplay ? pos.y * WORLD_SCALE : (pos.z !== undefined ? pos.y : 0);

    // 1. Automatic size normalization (Box3 measurement & target height ~4.0 units for trees)
    const rawBox = new THREE.Box3().setFromObject(group);
    const rawSize = new THREE.Vector3();
    rawBox.getSize(rawSize);

    const isVegetation = categoryOrName === 'arvore' || categoryOrName === 'arvoremorta' || categoryOrName === 'coqueiro';
    const targetH = isVegetation ? 4.2 : (rawSize.y > 15 ? 3.5 : (rawSize.y > 0 ? Math.min(rawSize.y, 5.0) : 3.5));
    const autoScale = (rawSize.y > 0.001 ? targetH / rawSize.y : 1.0) * scale;

    group.position.set(wx, wy, wz);
    group.rotation.y = rot;
    group.scale.setScalar(autoScale);
    group.updateMatrixWorld(true);

    // Align base to y = 0
    const centeredBox = new THREE.Box3().setFromObject(group);
    group.position.y -= centeredBox.min.y - wy;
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

    if (isVegetation) {
      occludableAssets.push({ group, wx, wz, materials });
    }

    if (obstacles && opts.solid !== false) {
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      finalBox.getSize(size);
      finalBox.getCenter(center);

      if (isVegetation) {
        // 2. Trunk-only narrow collision for vegetation (radius 0.6 units)
        const trunkRadiusMeters = 0.6;
        obstacles.push({
          type: 'tree',
          x: center.x / WORLD_SCALE,
          y: center.z / WORLD_SCALE,
          r: trunkRadiusMeters / WORLD_SCALE,
          scale: autoScale,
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

/**
 * Updates camera occlusion fade: if a tree canopy is between camera and player or close to player,
 * temporarily lowers its material opacity to 0.3.
 */
export function updateOcclusionFade(playerX: number, playerY: number): void {
  const pwx = playerX * WORLD_SCALE;
  const pwz = playerY * WORLD_SCALE;
  const fadeDistSq = 3.6 * 3.6;

  for (const item of occludableAssets) {
    const distSq = (item.wx - pwx) * (item.wx - pwx) + (item.wz - pwz) * (item.wz - pwz);
    const shouldFade = distSq < fadeDistSq;
    const targetOpacity = shouldFade ? 0.32 : 1.0;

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

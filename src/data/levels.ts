import type { LevelConfig } from '../types/game';

export const LEVELS: LevelConfig[] = [
  {
    id: 'sector_01',
    sectorCode: 'Setor 01',
    name: 'Perímetro Inicial',
    subtitle: 'Posto de Quarentena Fronteiriço',
    description:
      'Elimine os 15 infectados que patrulham o perímetro inicial e acione a zona de extração para avançar ao complexo industrial.',
    seed: 11,
    worldSize: 2400,
    tileSize: 80,
    spawn: { x: 260, y: 260 },
    extraction: { x: 2130, y: 2130 },
    extractionRadius: 105,
    extractionDuration: 3,
    buildingCount: 5,
    treeCount: 95,
    rockCount: 30,
    enemyCount: 15,
    enemyDistribution: [
      { kind: 'shambler', weight: 4 },
      { kind: 'shooter', weight: 1 },
      { kind: 'tank', weight: 1 },
    ],
    loadout: {
      startingWeapons: [{ id: 'pistola_k9', reserveAmmo: 90 }],
      startingMedkits: 1,
    },
    layoutType: 'perimeter',
    stageIndex: 1,
    nextLevelId: 'sector_02',
    hasBoss: false,
  },
  {
    id: 'sector_02',
    sectorCode: 'Setor 02',
    name: 'Complexo Industrial',
    subtitle: 'Zona Contaminada & Pátio Ferroviário',
    description:
      'Elimine os 20 infectados mutantes nos galpões e pátios de carga para forçar a emersão do Chefe Alvo Alfa.',
    seed: 42,
    worldSize: 2600,
    tileSize: 80,
    spawn: { x: 280, y: 1300 },
    extraction: { x: 2320, y: 1300 },
    extractionRadius: 115,
    extractionDuration: 3,
    buildingCount: 8,
    treeCount: 65,
    rockCount: 26,
    enemyCount: 20,
    enemyDistribution: [
      { kind: 'shambler', weight: 3 },
      { kind: 'shooter', weight: 2 },
      { kind: 'tank', weight: 2 },
    ],
    loadout: {
      startingWeapons: [{ id: 'pistola_k9', reserveAmmo: 90 }],
      startingMedkits: 1,
    },
    layoutType: 'industrial',
    stageIndex: 2,
    hasBoss: true,
    bossSpawnKillCount: 20,
  },
];

export function getLevelById(id: string): LevelConfig {
  return LEVELS.find((lvl) => lvl.id === id) ?? LEVELS[0];
}


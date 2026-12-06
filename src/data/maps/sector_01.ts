import type { LevelConfig } from '../../types/game';

export const LEVEL_SECTOR_01: LevelConfig = {
  id: 'sector_01',
  sectorCode: 'Setor 01',
  name: 'Perímetro Rural',
  subtitle: 'Fazenda & Posto de Quarentena Fronteiriço',
  description:
    'Atravesse os milharais, celeiros e a estrada rural, elimine os 15 infectados e alcance a extração após o riacho.',
  seed: 11,
  worldSize: 2400,
  tileSize: 80,
  spawn: { x: 260, y: 320 },
  extraction: { x: 2120, y: 2120 },
  extractionRadius: 105,
  extractionDuration: 3,
  buildingCount: 4,
  treeCount: 82,
  rockCount: 22,
  enemyCount: 15,
  enemyDistribution: [
    { kind: 'shambler', weight: 4 },
    { kind: 'shooter', weight: 1 },
    { kind: 'tank', weight: 1 },
  ],
  enemyHpMult: 1.0,
  enemySpeedMult: 1.0,
  enemyScaleMult: 1.0,
  weather: 'normal',
  loadout: {
    startingWeapons: [{ id: 'pistola_k9', reserveAmmo: 90 }],
    startingMedkits: 1,
  },
  layoutType: 'perimeter',
  stageIndex: 1,
  nextLevelId: 'sector_02',
  interludeLoreId: 'interlude_sector_01_to_02',
  hasBoss: false,
};

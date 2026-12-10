import { BASE_STATIONS } from '../baseConfig';
import type { LevelConfig } from '../../types/game';

export const LEVEL_BASE_OUTPOST: LevelConfig = {
  id: 'base_outpost',
  sectorCode: 'Base Segura',
  name: 'Galpão da Base Segura',
  subtitle: 'Abrigo Tático, Central de Melhorias & Incursões',
  description:
    'Galpão metálico protegido e livre de infectados. Acesse os serviços nas próprias estações e planeje melhorias na Central antes de partir pelo Portão de Incursão.',
  seed: 777,
  worldSize: 920,
  tileSize: 80,
  spawn: { x: 460, y: 515 },
  extraction: { x: 460, y: 785 },
  extractionRadius: 88,
  extractionDuration: 3,
  buildingCount: 1,
  treeCount: 4,
  rockCount: 0,
  enemyCount: 0,
  enemyDistribution: [{ kind: 'shambler', weight: 1 }],
  enemyHpMult: 1,
  enemySpeedMult: 1,
  enemyScaleMult: 1,
  weather: 'normal',
  cornStealth: false,
  objectives: [],
  loadout: {
    startingWeapons: [{ id: 'pistola_k9', reserveAmmo: 90 }],
    startingMedkits: 1,
  },
  layoutType: 'base_outpost',
  stageIndex: 0,
  hasBoss: false,
  isBaseHub: true,
  baseStations: BASE_STATIONS,
};

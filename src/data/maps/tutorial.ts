import type { LevelConfig } from '../../types/game';

export const LEVEL_TUTORIAL: LevelConfig = {
  id: 'tutorial',
  sectorCode: 'Tutorial',
  name: 'Campo de Treinamento',
  subtitle: 'Instrução Tática Básica',
  description:
    'Treine os comandos essenciais: pule a cerca com [Espaço], arremesse uma granada com [G], elimine o alvo atirando e aguarde 3s na extração.',
  seed: 77,
  worldSize: 960,
  tileSize: 80,
  spawn: { x: 175, y: 480 },
  extraction: { x: 860, y: 480 },
  extractionRadius: 90,
  extractionDuration: 3,
  buildingCount: 0,
  treeCount: 0,
  rockCount: 0,
  enemyCount: 2,
  enemyDistribution: [{ kind: 'shambler', weight: 1 }],
  enemyHpMult: 1,
  enemySpeedMult: 1,
  enemyScaleMult: 1,
  weather: 'normal',
  loadout: {
    startingWeapons: [{ id: 'pistola_k9', reserveAmmo: 96 }],
    startingMedkits: 1,
  },
  layoutType: 'tutorial',
  stageIndex: 0,
  isTutorial: true,
};

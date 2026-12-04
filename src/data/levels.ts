import type { LevelConfig } from '../types/game';

export const LEVELS: LevelConfig[] = [
  {
    id: 'sector_01',
    sectorCode: 'Setor 01',
    name: 'Zona Morta',
    subtitle: 'Perímetro de Quarentena',
    description:
      'Elimine todos os infectados do setor e alcance a zona de extração. Munição é escassa: vasculhe os arredores das construções.',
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
    enemyCount: 24,
    enemyDistribution: [
      { kind: 'shambler', weight: 4 },
      { kind: 'shooter', weight: 1 },
      { kind: 'tank', weight: 1 },
    ],
    loadout: {
      startingWeapons: [{ id: 'pistola_k9', reserveAmmo: 84 }],
      startingMedkits: 0,
    },
  },
];

export function getLevelById(id: string): LevelConfig {
  return LEVELS.find((lvl) => lvl.id === id) ?? LEVELS[0];
}

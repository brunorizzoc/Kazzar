import type { LevelConfig } from '../../types/game';
import { LEVEL_SECTOR_02 } from './sector_02';
import { LEVEL_SECTOR_03 } from './sector_03';
import { LEVEL_SECTOR_04 } from './sector_04';
import { LEVEL_SECTOR_05 } from './sector_05';

export const LEVEL_RAID_INDUSTRIAL: LevelConfig = {
  ...LEVEL_SECTOR_02,
  id: 'raid_industrial',
  sectorCode: 'Incursão 02',
  name: 'Complexo Industrial',
  subtitle: 'Pátio Ferroviário de Alto Risco',
  description:
    'Vasculhe o pátio sob tempestade, enfrente patrulhas armadas e extraia peças industriais para a Base.',
  enemyCount: 18,
  enemyHpMult: 1.2,
  enemySpeedMult: 1.08,
  enemyScaleMult: 1.05,
  objectives: [],
  hasBoss: false,
  bossSpawnKillCount: undefined,
  bossConfig: undefined,
  nextLevelId: undefined,
  interludeLoreId: undefined,
  isExtractionRaid: true,
};

export const LEVEL_RAID_NIGHT: LevelConfig = {
  ...LEVEL_SECTOR_05,
  id: 'raid_night',
  sectorCode: 'Incursão 03',
  name: 'Distrito Noturno',
  subtitle: 'Operação Noturna de Extração',
  description:
    'Enfrente patrulhas de elite e um chefe durante uma incursão noturna de alto risco para obter equipamentos raros.',
  enemyCount: 24,
  enemyHpMult: 1.65,
  enemySpeedMult: 1.18,
  enemyScaleMult: 1.12,
  objectives: [],
  bossSpawnKillCount: 20,
  bossConfig: LEVEL_SECTOR_05.bossConfig
    ? {
        ...LEVEL_SECTOR_05.bossConfig,
        hp: 72,
        speed: 108,
        meleeDamage: 30,
        projectileDamage: 14,
        fireCooldownRange: [1.5, 2.4],
      }
    : undefined,
  nextLevelId: undefined,
  epilogueLoreId: undefined,
  isExtractionRaid: true,
};

export const LEVEL_RAID_HYDRO: LevelConfig = {
  ...LEVEL_SECTOR_03,
  id: 'raid_hydro',
  sectorCode: 'Incursão 04',
  name: 'Usina Hidrelétrica',
  subtitle: 'Barragem Congelada',
  description:
    'Atravesse o frio extremo, derrube as patrulhas blindadas e extraia os componentes da usina.',
  enemyCount: 26,
  enemyHpMult: 1.7,
  enemySpeedMult: 1.14,
  enemyScaleMult: 1.12,
  objectives: [],
  bossSpawnKillCount: 22,
  bossConfig: LEVEL_SECTOR_03.bossConfig
    ? {
        ...LEVEL_SECTOR_03.bossConfig,
        hp: 82,
        speed: 110,
        meleeDamage: 31,
        projectileDamage: 15,
        fireCooldownRange: [1.5, 2.4],
      }
    : undefined,
  nextLevelId: undefined,
  interludeLoreId: undefined,
  isExtractionRaid: true,
};

export const LEVEL_RAID_CANYON: LevelConfig = {
  ...LEVEL_SECTOR_04,
  id: 'raid_canyon',
  sectorCode: 'Incursão 05',
  name: 'Serra do Cânion',
  subtitle: 'Cânion Escarlate · Zona de Emboscada',
  description:
    'Cruze as encostas sob mira de atiradores, enfrente o Alvo Ômega e extraia equipamento de alto nível.',
  enemyCount: 30,
  enemyHpMult: 1.95,
  enemySpeedMult: 1.18,
  enemyScaleMult: 1.18,
  objectives: [],
  bossSpawnKillCount: 28,
  bossConfig: LEVEL_SECTOR_04.bossConfig
    ? {
        ...LEVEL_SECTOR_04.bossConfig,
        hp: 92,
        speed: 118,
        meleeDamage: 36,
        projectileDamage: 18,
        fireCooldownRange: [1.2, 2.0],
      }
    : undefined,
  nextLevelId: undefined,
  interludeLoreId: undefined,
  isExtractionRaid: true,
};

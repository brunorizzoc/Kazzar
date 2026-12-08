import type { LevelConfig } from '../types/game';
import { LEVEL_SECTOR_01 } from './maps/sector_01';
import { LEVEL_SECTOR_02 } from './maps/sector_02';
import { LEVEL_SECTOR_03 } from './maps/sector_03';
import { LEVEL_SECTOR_04 } from './maps/sector_04';
import { LEVEL_SECTOR_05 } from './maps/sector_05';

export const LEVELS: LevelConfig[] = [
  LEVEL_SECTOR_01,
  LEVEL_SECTOR_02,
  LEVEL_SECTOR_03,
  LEVEL_SECTOR_04,
  LEVEL_SECTOR_05,
];

export function getLevelById(id: string): LevelConfig {
  return LEVELS.find((lvl) => lvl.id === id) ?? LEVELS[0];
}

import type { LevelConfig } from '../types/game';
import { LEVEL_SECTOR_01 } from './maps/sector_01';
import { LEVEL_SECTOR_02 } from './maps/sector_02';
import { LEVEL_SECTOR_03 } from './maps/sector_03';

export const LEVELS: LevelConfig[] = [
  LEVEL_SECTOR_01,
  LEVEL_SECTOR_02,
  LEVEL_SECTOR_03,
];

export function getLevelById(id: string): LevelConfig {
  return LEVELS.find((lvl) => lvl.id === id) ?? LEVELS[0];
}

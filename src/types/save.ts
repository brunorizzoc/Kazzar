import type { RunStats } from './game';
import type { GameSettings } from './settings';
import type { WeaponInstance } from './weapons';

export const CAMPAIGN_SAVE_VERSION = 1;

export interface SavedCarryover {
  levelId: string;
  hp: number;
  grenades: number;
  medkits: number;
  weapons: WeaponInstance[];
  activeWeaponIndex: number;
  stats?: RunStats;
}

export interface CampaignSaveData {
  saveVersion: number;
  updatedAt: string;
  currentLevelId: string;
  unlockedLevelIds: string[];
  completedLevelIds: string[];
  carryover: SavedCarryover | null;
  settings?: GameSettings;
}

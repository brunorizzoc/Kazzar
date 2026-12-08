import type { BackpackItemId } from '../data/items';
import type { RunStats } from './game';
import type { GameSettings } from './settings';
import type { WeaponInstance } from './weapons';

export const CAMPAIGN_SAVE_VERSION = 2;

export interface SavedBackpackItem {
  id: BackpackItemId;
  quantity: number;
}

export interface SavedCarryover {
  levelId: string;
  hp: number;
  grenades: number;
  medkits: number;
  items?: SavedBackpackItem[];
  maxSlots?: number;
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
  stash?: SavedBackpackItem[];
  settings?: GameSettings;
}

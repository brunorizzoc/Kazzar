import type { BackpackItemId } from '../data/items';
import type { BaseModeSaveData } from './baseMode';
import type { RunStats } from './game';
import type { EquipmentSlot } from './inventory';
import type { GameSettings } from './settings';
import type { WeaponInstance } from './weapons';

export const CAMPAIGN_SAVE_VERSION = 4;

export interface SavedBackpackItem {
  id: BackpackItemId;
  quantity: number;
}

export type SavedEquipment = Partial<Record<EquipmentSlot, BackpackItemId>>;

export interface SavedCarryover {
  levelId: string;
  hp: number;
  grenades: number;
  medkits: number;
  items?: SavedBackpackItem[];
  equipment?: SavedEquipment;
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
  tutorialCompleted?: boolean;
  carryover: SavedCarryover | null;
  stash?: SavedBackpackItem[];
  baseMode?: BaseModeSaveData;
  settings?: GameSettings;
}

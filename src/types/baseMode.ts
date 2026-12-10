import type { BackpackItemId } from '../data/items';
import type { SavedBackpackItem, SavedEquipment } from './save';
import type { WeaponId, WeaponInstance } from './weapons';

export type GameModeKind = 'campaign' | 'tutorial' | 'base' | 'base_raid';

export type BaseStationKind = 'stash' | 'arsenal' | 'infirmary' | 'raid_gate';

export interface BaseStationNode {
  id: string;
  kind: BaseStationKind;
  label: string;
  prompt: string;
  x: number;
  y: number;
  r: number;
}

export type RaidZoneId = 'perimetro_rural' | 'complexo_industrial' | 'represa_noturna';

export type RaidZoneRisk = 'low' | 'medium' | 'high';

export interface RaidZoneDef {
  id: RaidZoneId;
  levelId: string;
  code: string;
  name: string;
  risk: RaidZoneRisk;
  riskLabel: string;
  unlocked: boolean;
  unlockHint?: string;
  description: string;
  threatSummary: string;
  lootHighlights: string[];
  extractionSeconds: number;
}

export type BaseOverlayModal = 'none' | 'stash' | 'workshop' | 'deploy';

export type BaseModuleId =
  | 'stash'
  | 'tacticalRig'
  | 'workshop'
  | 'infirmary'
  | 'generator';

export type BaseModuleLevels = Record<BaseModuleId, number>;

export interface BaseModuleDef {
  id: BaseModuleId;
  name: string;
  tag: string;
  description: string;
  maxLevel: number;
  baseCreditsCost: number;
  baseScrapCost: number;
  accentColor: string;
}

export interface BaseModuleUiView {
  id: BaseModuleId;
  name: string;
  tag: string;
  description: string;
  level: number;
  maxLevel: number;
  isMaxLevel: boolean;
  currentEffectLabel: string;
  nextEffectLabel: string | null;
  upgradeCreditsCost: number;
  upgradeScrapCost: number;
  canAfford: boolean;
  accentColor: string;
}

export interface BaseCraftRecipe {
  id: string;
  targetItemId: BackpackItemId | 'grenade';
  name: string;
  categoryLabel: string;
  description: string;
  amount: number;
  creditsCost: number;
  scrapCost: number;
  requiredWorkshopLevel: number;
  accentColor: string;
}

export interface BaseCraftRecipeView {
  id: string;
  targetItemId: BackpackItemId | 'grenade';
  name: string;
  categoryLabel: string;
  description: string;
  amount: number;
  creditsCost: number;
  scrapCost: number;
  requiredWorkshopLevel: number;
  unlocked: boolean;
  canAfford: boolean;
  canStore: boolean;
  accentColor: string;
}

export interface BaseModeLoadoutSave {
  selectedWeapon: WeaponId;
  weapons: WeaponInstance[];
  equipment: SavedEquipment;
  backpackItems: SavedBackpackItem[];
  grenades: number;
  hp: number;
}

export interface BaseModeMetricsSave {
  runsStarted: number;
  runsExtracted: number;
  runsFailed: number;
  totalScrapExtracted: number;
  totalItemsExtracted: number;
  totalKillsInRaids: number;
}

export interface BaseModeSaveData {
  version: number;
  updatedAt: string;
  credits: number;
  stashMaxSlots: number;
  modules: BaseModuleLevels;
  stash: SavedBackpackItem[];
  loadout: BaseModeLoadoutSave;
  metrics: BaseModeMetricsSave;
}

export interface BaseStashItemView {
  index: number;
  id: BackpackItemId;
  name: string;
  shortLabel: string;
  categoryLabel: string;
  description: string;
  quantity: number;
  maxStack: number;
  consumable: boolean;
  equipSlot?: 'helmet' | 'vest' | 'gloves' | 'boots';
  bonusLabel?: string;
  accentColor: string;
  effectLabel?: string;
  sellCredits: number;
  scrapYield: number;
}

export interface BaseModeUiSnapshot {
  credits: number;
  stashMaxSlots: number;
  raidBackpackSlots: number;
  stashItems: BaseStashItemView[];
  scrapTotal: number;
  scrapInStash: number;
  scrapInBag: number;
  modules: BaseModuleUiView[];
  workshopRecipes: BaseCraftRecipeView[];
  activeModal: BaseOverlayModal;
  metrics: BaseModeMetricsSave;
}

export interface RaidDebriefSummary {
  extracted: boolean;
  zoneId: RaidZoneId;
  zoneName: string;
  itemsSecuredCount: number;
  scrapGained: number;
  creditsEarned: number;
  itemsLostCount: number;
  kills: number;
}

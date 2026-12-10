import { BALANCE_CONFIG } from '../data/balance';
import {
  BASE_MODE_BALANCE,
  BASE_MODE_SAVE_VERSION,
  clampBaseModuleLevel,
  createDefaultBaseModeSave,
  createDefaultBaseModules,
  getRaidBackpackSlotsForLevel,
  getStashCapacityForLevel,
} from '../data/baseConfig';
import { getItemDef, isValidBackpackItemId } from '../data/items';
import { LEVELS } from '../data/levels';
import { WEAPON_ORDER, WEAPONS } from '../data/weapons';
import type { BaseModeSaveData } from '../types/baseMode';
import type { EquipmentSlot } from '../types/inventory';
import {
  CAMPAIGN_SAVE_VERSION,
  type CampaignSaveData,
  type SavedBackpackItem,
  type SavedCarryover,
  type SavedEquipment,
} from '../types/save';
import type { WeaponId, WeaponInstance } from '../types/weapons';
import { loadSettings, sanitizeSettings, saveSettings } from './settings';

const CAMPAIGN_STORAGE_KEY = 'kazzar.campaignSave.v1';

function getFirstLevelId(): string {
  return LEVELS[0]?.id ?? 'sector_01';
}

function isValidWeaponId(id: unknown): id is WeaponId {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(WEAPONS, id);
}

function sanitizeBackpackItems(raw: unknown, maxSlots: number): SavedBackpackItem[] {
  if (!Array.isArray(raw)) return [];
  const result: SavedBackpackItem[] = [];
  for (const entry of raw) {
    if (result.length >= maxSlots) break;
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    if (!isValidBackpackItemId(obj.id)) continue;
    const def = getItemDef(obj.id);
    const quantity =
      typeof obj.quantity === 'number' && Number.isFinite(obj.quantity)
        ? Math.max(1, Math.min(def.maxStack, Math.floor(obj.quantity)))
        : 1;
    result.push({ id: obj.id, quantity });
  }
  return result;
}

const EQUIPMENT_SLOTS: EquipmentSlot[] = ['helmet', 'vest', 'gloves', 'boots'];

function sanitizeEquipment(raw: unknown): SavedEquipment {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  const result: SavedEquipment = {};
  for (const slot of EQUIPMENT_SLOTS) {
    const id = obj[slot];
    if (!isValidBackpackItemId(id)) continue;
    const def = getItemDef(id);
    if (def.equipSlot === slot) {
      result[slot] = def.id;
    }
  }
  return result;
}

function sanitizeCarryover(raw: unknown, validLevelIds: Set<string>): SavedCarryover | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.levelId !== 'string' || !validLevelIds.has(obj.levelId)) {
    return null;
  }

  const hp = typeof obj.hp === 'number' && Number.isFinite(obj.hp) ? Math.max(1, Math.min(200, obj.hp)) : 100;
  const grenades =
    typeof obj.grenades === 'number' && Number.isFinite(obj.grenades)
      ? Math.max(0, Math.min(9, Math.floor(obj.grenades)))
      : 3;
  const legacyMedkits =
    typeof obj.medkits === 'number' && Number.isFinite(obj.medkits)
      ? Math.max(0, Math.min(9, Math.floor(obj.medkits)))
      : 1;

  const maxSlots =
    typeof obj.maxSlots === 'number' && Number.isFinite(obj.maxSlots)
      ? Math.max(
          BALANCE_CONFIG.backpack.defaultMaxSlots,
          Math.min(BALANCE_CONFIG.backpack.maxUpgradeableSlots, Math.floor(obj.maxSlots)),
        )
      : BALANCE_CONFIG.backpack.defaultMaxSlots;

  const items: SavedBackpackItem[] = Array.isArray(obj.items)
    ? sanitizeBackpackItems(obj.items, maxSlots)
    : legacyMedkits > 0
      ? [
          {
            id: 'medkit',
            quantity: Math.min(getItemDef('medkit').maxStack, legacyMedkits),
          },
        ]
      : [];

  const medkits = items.reduce((sum, it) => (it.id === 'medkit' ? sum + it.quantity : sum), 0);

  const rawWeapons = Array.isArray(obj.weapons) ? obj.weapons : [];
  const parsedByDef = new Map<WeaponId, WeaponInstance>();
  for (const w of rawWeapons) {
    if (!w || typeof w !== 'object') continue;
    const wObj = w as Record<string, unknown>;
    if (!isValidWeaponId(wObj.defId)) continue;
    const def = WEAPONS[wObj.defId];
    const ammoInMag =
      typeof wObj.ammoInMag === 'number' && Number.isFinite(wObj.ammoInMag)
        ? Math.max(0, Math.min(def.magSize, Math.floor(wObj.ammoInMag)))
        : def.magSize;
    const maxReserve = Math.max(def.defaultReserve * 4, 300);
    const reserveAmmo =
      typeof wObj.reserveAmmo === 'number' && Number.isFinite(wObj.reserveAmmo)
        ? Math.max(0, Math.min(maxReserve, Math.floor(wObj.reserveAmmo)))
        : def.defaultReserve;
    parsedByDef.set(def.id, {
      defId: def.id,
      ammoInMag,
      reserveAmmo,
    });
  }

  const weapons: WeaponInstance[] = WEAPON_ORDER.map((id) => {
    const existing = parsedByDef.get(id);
    if (existing) return existing;
    const def = WEAPONS[id];
    return {
      defId: def.id,
      ammoInMag: def.magSize,
      reserveAmmo: def.defaultReserve,
    };
  });

  const activeWeaponIndex =
    typeof obj.activeWeaponIndex === 'number' &&
    Number.isInteger(obj.activeWeaponIndex) &&
    obj.activeWeaponIndex >= 0 &&
    obj.activeWeaponIndex < weapons.length
      ? obj.activeWeaponIndex
      : 0;

  return {
    levelId: obj.levelId,
    hp,
    grenades,
    medkits,
    maxSlots,
    items,
    equipment: sanitizeEquipment(obj.equipment),
    weapons,
    activeWeaponIndex,
  };
}

function sanitizeBaseWeapons(raw: unknown, maxCount: number): WeaponInstance[] {
  const rawWeapons = Array.isArray(raw) ? raw : [];
  const weapons: WeaponInstance[] = [];
  for (const w of rawWeapons) {
    if (weapons.length >= maxCount) break;
    if (!w || typeof w !== 'object') continue;
    const wObj = w as Record<string, unknown>;
    if (!isValidWeaponId(wObj.defId)) continue;
    const def = WEAPONS[wObj.defId];
    const ammoInMag =
      typeof wObj.ammoInMag === 'number' && Number.isFinite(wObj.ammoInMag)
        ? Math.max(0, Math.min(def.magSize, Math.floor(wObj.ammoInMag)))
        : def.magSize;
    const maxReserve = Math.max(def.defaultReserve * 4, 300);
    const reserveAmmo =
      typeof wObj.reserveAmmo === 'number' && Number.isFinite(wObj.reserveAmmo)
        ? Math.max(0, Math.min(maxReserve, Math.floor(wObj.reserveAmmo)))
        : def.defaultReserve;
    weapons.push({
      defId: def.id,
      ammoInMag,
      reserveAmmo,
    });
  }
  return weapons;
}

function sanitizeBaseModeSave(
  raw: unknown,
  legacyStash: SavedBackpackItem[],
): BaseModeSaveData {
  const defaults = createDefaultBaseModeSave();
  if (!raw || typeof raw !== 'object') {
    if (legacyStash.length > 0) {
      const merged = [...defaults.stash];
      for (const item of legacyStash) {
        if (merged.length >= defaults.stashMaxSlots) break;
        const existing = merged.find((m) => m.id === item.id && getItemDef(m.id).maxStack > 1);
        if (existing) {
          existing.quantity = Math.min(getItemDef(existing.id).maxStack, existing.quantity + item.quantity);
        } else {
          merged.push({ ...item });
        }
      }
      defaults.stash = merged;
    }
    return defaults;
  }

  const obj = raw as Record<string, unknown>;
  const rawModules =
    obj.modules && typeof obj.modules === 'object'
      ? (obj.modules as Record<string, unknown>)
      : {};
  const defaultMods = createDefaultBaseModules();
  const modules = {
    stash: clampBaseModuleLevel(rawModules.stash ?? defaultMods.stash),
    tacticalRig: clampBaseModuleLevel(rawModules.tacticalRig ?? defaultMods.tacticalRig),
    workshop: clampBaseModuleLevel(rawModules.workshop ?? defaultMods.workshop),
    infirmary: clampBaseModuleLevel(rawModules.infirmary ?? defaultMods.infirmary),
    generator: clampBaseModuleLevel(rawModules.generator ?? defaultMods.generator),
  };

  const moduleStashSlots = getStashCapacityForLevel(modules.stash);
  const explicitStashSlots =
    typeof obj.stashMaxSlots === 'number' && Number.isFinite(obj.stashMaxSlots)
      ? Math.max(
          BASE_MODE_BALANCE.stashDefaultSlots,
          Math.min(BASE_MODE_BALANCE.stashMaxSlots, Math.floor(obj.stashMaxSlots)),
        )
      : moduleStashSlots;
  let stashMaxSlots = Math.max(moduleStashSlots, explicitStashSlots);
  const raidBackpackSlots = getRaidBackpackSlotsForLevel(modules.tacticalRig);

  const credits =
    typeof obj.credits === 'number' && Number.isFinite(obj.credits)
      ? Math.max(0, Math.min(9999999, Math.floor(obj.credits)))
      : defaults.credits;

  const stash = Array.isArray(obj.stash)
    ? sanitizeBackpackItems(obj.stash, stashMaxSlots)
    : defaults.stash;

  const rawLoadout =
    obj.loadout && typeof obj.loadout === 'object'
      ? (obj.loadout as Record<string, unknown>)
      : {};

  let selectedWeapon: WeaponId = isValidWeaponId(rawLoadout.selectedWeapon)
    ? rawLoadout.selectedWeapon
    : defaults.loadout.selectedWeapon;
  const rawWeapons = sanitizeBaseWeapons(rawLoadout.weapons, WEAPON_ORDER.length);
  let loadoutWeapons: WeaponInstance[];
  let weaponStash: WeaponInstance[];
  if (Array.isArray(obj.weaponStash)) {
    loadoutWeapons = sanitizeBaseWeapons(rawLoadout.weapons, BASE_MODE_BALANCE.raidWeaponSlots);
    weaponStash = sanitizeBaseWeapons(obj.weaponStash, BASE_MODE_BALANCE.weaponStashSlots);
  } else {
    const primary =
      rawWeapons.find((weapon) => weapon.defId === selectedWeapon) ?? rawWeapons[0];
    const secondary = rawWeapons.find((weapon) => weapon !== primary);
    loadoutWeapons = [primary, secondary].filter(
      (weapon): weapon is WeaponInstance => Boolean(weapon),
    );
    weaponStash = rawWeapons.filter((weapon) => weapon !== primary && weapon !== secondary);
  }
  if (loadoutWeapons.length === 0) {
    const def = WEAPONS.pistola_k9;
    loadoutWeapons = [{ defId: def.id, ammoInMag: def.magSize, reserveAmmo: def.defaultReserve }];
  }
  if (!loadoutWeapons.some((weapon) => weapon.defId === selectedWeapon)) {
    selectedWeapon = loadoutWeapons[0].defId;
  }
  const grenades =
    typeof rawLoadout.grenades === 'number' && Number.isFinite(rawLoadout.grenades)
      ? Math.max(0, Math.min(9, Math.floor(rawLoadout.grenades)))
      : defaults.loadout.grenades;

  const hp =
    typeof rawLoadout.hp === 'number' && Number.isFinite(rawLoadout.hp)
      ? Math.max(1, Math.min(250, Math.round(rawLoadout.hp)))
      : 100;

  const backpackItems = Array.isArray(rawLoadout.backpackItems)
    ? sanitizeBackpackItems(rawLoadout.backpackItems, raidBackpackSlots)
    : defaults.loadout.backpackItems;

  const rawMetrics =
    obj.metrics && typeof obj.metrics === 'object'
      ? (obj.metrics as Record<string, unknown>)
      : {};

  const nonNegInt = (v: unknown, fallback = 0) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : fallback;

  const updatedAt =
    typeof obj.updatedAt === 'string' && !Number.isNaN(Date.parse(obj.updatedAt))
      ? obj.updatedAt
      : new Date().toISOString();

  return {
    version: BASE_MODE_SAVE_VERSION,
    updatedAt,
    credits,
    stashMaxSlots,
    modules,
    stash,
    weaponStash,
    loadout: {
      selectedWeapon,
      weapons: loadoutWeapons,
      equipment: sanitizeEquipment(rawLoadout.equipment),
      backpackItems,
      grenades,
      hp,
    },
    metrics: {
      runsStarted: nonNegInt(rawMetrics.runsStarted),
      runsExtracted: nonNegInt(rawMetrics.runsExtracted),
      runsFailed: nonNegInt(rawMetrics.runsFailed),
      totalScrapExtracted: nonNegInt(rawMetrics.totalScrapExtracted),
      totalItemsExtracted: nonNegInt(rawMetrics.totalItemsExtracted),
      totalKillsInRaids: nonNegInt(rawMetrics.totalKillsInRaids),
    },
  };
}

export function createDefaultCampaignSave(): CampaignSaveData {
  const firstId = getFirstLevelId();
  return {
    saveVersion: CAMPAIGN_SAVE_VERSION,
    updatedAt: new Date().toISOString(),
    currentLevelId: firstId,
    unlockedLevelIds: [firstId],
    completedLevelIds: [],
    tutorialCompleted: false,
    carryover: null,
    stash: [],
    baseMode: createDefaultBaseModeSave(),
    settings: loadSettings(),
  };
}

export function sanitizeCampaignSave(raw: unknown): CampaignSaveData {
  const defaults = createDefaultCampaignSave();
  if (!raw || typeof raw !== 'object') return defaults;

  const obj = raw as Record<string, unknown>;
  const validLevelIds = new Set(LEVELS.map((l) => l.id));
  const firstId = getFirstLevelId();

  const completedSet = new Set<string>();
  if (Array.isArray(obj.completedLevelIds)) {
    for (const id of obj.completedLevelIds) {
      if (typeof id === 'string' && validLevelIds.has(id)) {
        completedSet.add(id);
      }
    }
  }

  const unlockedSet = new Set<string>([firstId]);
  if (Array.isArray(obj.unlockedLevelIds)) {
    for (const id of obj.unlockedLevelIds) {
      if (typeof id === 'string' && validLevelIds.has(id)) {
        unlockedSet.add(id);
      }
    }
  }

  // Forward-unlock any nextLevelId whose predecessor has already been completed
  // (ensures newly added future stages unlock automatically for players who beat prior ones)
  for (const lvl of LEVELS) {
    if (completedSet.has(lvl.id)) {
      unlockedSet.add(lvl.id);
      if (lvl.nextLevelId && validLevelIds.has(lvl.nextLevelId)) {
        unlockedSet.add(lvl.nextLevelId);
      }
    }
  }

  // Preserve canonical LEVELS order
  const orderedIds = LEVELS.map((l) => l.id);
  const completedLevelIds = orderedIds.filter((id) => completedSet.has(id));
  const unlockedLevelIds = orderedIds.filter((id) => unlockedSet.has(id));

  let currentLevelId =
    typeof obj.currentLevelId === 'string' && unlockedSet.has(obj.currentLevelId)
      ? obj.currentLevelId
      : unlockedLevelIds[unlockedLevelIds.length - 1] ?? firstId;

  if (!validLevelIds.has(currentLevelId)) {
    currentLevelId = firstId;
  }

  const updatedAt =
    typeof obj.updatedAt === 'string' && !Number.isNaN(Date.parse(obj.updatedAt))
      ? obj.updatedAt
      : new Date().toISOString();

  const stash = Array.isArray(obj.stash)
    ? sanitizeBackpackItems(obj.stash, BALANCE_CONFIG.backpack.maxUpgradeableSlots)
    : [];

  return {
    saveVersion: CAMPAIGN_SAVE_VERSION,
    updatedAt,
    currentLevelId,
    unlockedLevelIds,
    completedLevelIds,
    tutorialCompleted: Boolean(obj.tutorialCompleted),
    carryover: sanitizeCarryover(obj.carryover, validLevelIds),
    stash,
    baseMode: sanitizeBaseModeSave(obj.baseMode, stash),
    settings: obj.settings !== undefined ? sanitizeSettings(obj.settings) : loadSettings(),
  };
}

export function loadCampaignSave(): CampaignSaveData {
  try {
    const raw = window.localStorage.getItem(CAMPAIGN_STORAGE_KEY);
    if (!raw) return createDefaultCampaignSave();
    const parsed = JSON.parse(raw) as unknown;
    return sanitizeCampaignSave(parsed);
  } catch {
    return createDefaultCampaignSave();
  }
}

export function saveCampaignSave(data: CampaignSaveData): CampaignSaveData {
  const sanitized = sanitizeCampaignSave({
    ...data,
    saveVersion: CAMPAIGN_SAVE_VERSION,
    updatedAt: new Date().toISOString(),
  });
  try {
    window.localStorage.setItem(CAMPAIGN_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota or private mode failures
  }
  return sanitized;
}

export function resetCampaignSave(): CampaignSaveData {
  const fresh = createDefaultCampaignSave();
  return saveCampaignSave(fresh);
}

export function exportCampaignSaveJson(data: CampaignSaveData): string {
  const sanitized = sanitizeCampaignSave(data);
  return JSON.stringify(sanitized, null, 2);
}

export function importCampaignSaveJson(jsonText: string): CampaignSaveData {
  const parsed = JSON.parse(jsonText) as unknown;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Arquivo JSON inválido.');
  }
  const obj = parsed as Record<string, unknown>;
  if (
    typeof obj.currentLevelId !== 'string' &&
    !Array.isArray(obj.unlockedLevelIds) &&
    !Array.isArray(obj.completedLevelIds) &&
    !obj.baseMode
  ) {
    throw new Error('JSON não contém dados válidos de campanha do Kazzar.');
  }
  const validLevelIds = new Set(LEVELS.map((l) => l.id));
  if (typeof obj.currentLevelId === 'string' && !validLevelIds.has(obj.currentLevelId)) {
    throw new Error(`Setor desconhecido no save: ${obj.currentLevelId}`);
  }
  if (obj.settings !== undefined) {
    saveSettings(sanitizeSettings(obj.settings));
  }
  return saveCampaignSave(sanitizeCampaignSave(parsed));
}

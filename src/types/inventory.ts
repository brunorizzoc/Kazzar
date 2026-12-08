import type { WeaponId, WeaponInstance } from './weapons';

export type InventoryItemKind =
  | 'weapon'
  | 'medkit'
  | 'consumable'
  | 'ammo'
  | 'keycard'
  | 'material'
  | 'equipment';

export type EquipmentSlot = 'helmet' | 'vest' | 'gloves' | 'boots';

export type EquipmentState = Partial<Record<EquipmentSlot, string>>;

export interface InventoryItem {
  id: string;
  kind: InventoryItemKind;
  name: string;
  quantity: number;
  maxStack: number;
  description?: string;
}

export interface InventoryState {
  weapons: WeaponInstance[];
  activeWeaponIndex: number;
  items: InventoryItem[];
  equipment: EquipmentState;
  maxSlots: number;
}

export interface LoadoutPreset {
  startingWeapons: Array<{ id: WeaponId; reserveAmmo: number }>;
  startingMedkits: number;
}

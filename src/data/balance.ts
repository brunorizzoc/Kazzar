import type { FaunaKind } from '../types/game';
import type { EquipmentSlot, EquipmentState } from '../types/inventory';
import { getItemDef, isValidBackpackItemId, type BackpackItemId } from './items';

export const BALANCE_CONFIG = {
  backpack: {
    defaultMaxSlots: 8,
    maxUpgradeableSlots: 24,
    staminaBoostMultiplier: 1.85,
    deathPenaltyKeepRatio: 0.5,
  },
  faunaMeatDropChance: {
    vaca: 0.78,
    cavalo: 0.72,
    burro: 0.68,
    veado: 0.65,
    leao: 0.62,
    lobo: 0.52,
    iena: 0.45,
    raposa: 0.45,
    dog: 0.35,
  } as Record<FaunaKind, number>,
  faunaMeatDrops: {
    vaca: 2,
    cavalo: 2,
    burro: 2,
    veado: 2,
    leao: 2,
    lobo: 1,
    iena: 1,
    raposa: 1,
    dog: 1,
  } as Record<FaunaKind, number>,
  enemyAmmoDropChance: 0.34,
  enemyAmmoDropAmount: 14,
  enemySupplyDropChance: 0.20,
  crateLootWeights: [
    { kind: 'ammo' as const, weight: 22 },
    { kind: 'caixa_balas' as const, weight: 14 },
    { kind: 'bandagem' as const, weight: 13 },
    { kind: 'grenade' as const, weight: 11 },
    { kind: 'energetico' as const, weight: 11 },
    { kind: 'agua_purificada' as const, weight: 7 },
    { kind: 'racao_militar' as const, weight: 6 },
    { kind: 'adrenalina' as const, weight: 4 },
    { kind: 'medkit' as const, weight: 3 },
    { kind: 'sucata' as const, weight: 3 },
    { kind: 'capacete_tatico' as const, weight: 1.5 },
    { kind: 'colete_leve' as const, weight: 1.5 },
    { kind: 'luvas_taticas' as const, weight: 1.5 },
    { kind: 'botas_taticas' as const, weight: 1.5 },
    { kind: 'capacete_pesado' as const, weight: 0.6 },
    { kind: 'colete_balistico' as const, weight: 0.6 },
    { kind: 'luvas_assalto' as const, weight: 0.6 },
    { kind: 'botas_combate' as const, weight: 0.6 },
  ],
  enemySupplyDropWeights: {
    early: [
      { id: 'energetico' as BackpackItemId, weight: 26 },
      { id: 'caixa_balas' as BackpackItemId, weight: 28 },
      { id: 'bandagem' as BackpackItemId, weight: 20 },
      { id: 'agua_purificada' as BackpackItemId, weight: 12 },
      { id: 'adrenalina' as BackpackItemId, weight: 5 },
      { id: 'capacete_tatico' as BackpackItemId, weight: 2.5 },
      { id: 'colete_leve' as BackpackItemId, weight: 2.5 },
      { id: 'luvas_taticas' as BackpackItemId, weight: 2 },
      { id: 'botas_taticas' as BackpackItemId, weight: 2 },
    ],
    late: [
      { id: 'energetico' as BackpackItemId, weight: 24 },
      { id: 'caixa_balas' as BackpackItemId, weight: 26 },
      { id: 'adrenalina' as BackpackItemId, weight: 10 },
      { id: 'agua_purificada' as BackpackItemId, weight: 12 },
      { id: 'bandagem' as BackpackItemId, weight: 12 },
      { id: 'sucata' as BackpackItemId, weight: 6 },
      { id: 'capacete_pesado' as BackpackItemId, weight: 2.5 },
      { id: 'colete_balistico' as BackpackItemId, weight: 2.5 },
      { id: 'luvas_assalto' as BackpackItemId, weight: 2.5 },
      { id: 'botas_combate' as BackpackItemId, weight: 2.5 },
    ],
  },
  worldBuildingSupplyWeightsByStage: {
    // Stage 1-2: tactical starter supplies + RedBull + ammo boxes + Tier 1 gear
    early: [
      { kind: 'ammo' as const, amount: 14 },
      { kind: 'item' as const, itemId: 'energetico' as BackpackItemId, amount: 1 },
      { kind: 'item' as const, itemId: 'caixa_balas' as BackpackItemId, amount: 1 },
      { kind: 'item' as const, itemId: 'bandagem' as BackpackItemId, amount: 1 },
      { kind: 'item' as const, itemId: 'agua_purificada' as BackpackItemId, amount: 1 },
      { kind: 'medkit' as const, itemId: 'medkit' as BackpackItemId, amount: 1 },
      { kind: 'item' as const, itemId: 'racao_militar' as BackpackItemId, amount: 1 },
    ],
    // Stage 3-5: shift toward stimulants, adrenaline, ammo packs, rations & scrap
    late: [
      { kind: 'ammo' as const, amount: 16 },
      { kind: 'item' as const, itemId: 'energetico' as BackpackItemId, amount: 1 },
      { kind: 'item' as const, itemId: 'caixa_balas' as BackpackItemId, amount: 1 },
      { kind: 'item' as const, itemId: 'adrenalina' as BackpackItemId, amount: 1 },
      { kind: 'item' as const, itemId: 'racao_militar' as BackpackItemId, amount: 1 },
      { kind: 'item' as const, itemId: 'sucata' as BackpackItemId, amount: 1 },
      { kind: 'item' as const, itemId: 'bandagem' as BackpackItemId, amount: 1 },
      { kind: 'medkit' as const, itemId: 'medkit' as BackpackItemId, amount: 1 },
    ],
  },
};

export type CrateLootOutcome = (typeof BALANCE_CONFIG.crateLootWeights)[number]['kind'];

export function rollCrateLoot(): CrateLootOutcome {
  const total = BALANCE_CONFIG.crateLootWeights.reduce((acc, e) => acc + e.weight, 0);
  let r = Math.random() * total;
  for (const entry of BALANCE_CONFIG.crateLootWeights) {
    r -= entry.weight;
    if (r <= 0) return entry.kind;
  }
  return 'ammo';
}

export function rollEnemySupplyDrop(stageIndex: number): BackpackItemId {
  const pool =
    stageIndex <= 2
      ? BALANCE_CONFIG.enemySupplyDropWeights.early
      : BALANCE_CONFIG.enemySupplyDropWeights.late;
  const total = pool.reduce((acc, e) => acc + e.weight, 0);
  let r = Math.random() * total;
  for (const entry of pool) {
    r -= entry.weight;
    if (r <= 0) return entry.id;
  }
  return 'energetico';
}

export function rollFaunaMeatDropCount(kind?: FaunaKind): number {
  const chance = kind ? (BALANCE_CONFIG.faunaMeatDropChance[kind] ?? 0.55) : 0.55;
  if (Math.random() > chance) return 0;
  const maxDrops = kind ? (BALANCE_CONFIG.faunaMeatDrops[kind] ?? 1) : 1;
  if (maxDrops <= 1) return 1;
  return Math.random() < 0.45 ? maxDrops : 1;
}

export interface PlayerDerivedStats {
  maxHp: number;
  damageReduction: number;
  moveSpeedMult: number;
  maxStamina: number;
  staminaRegenMult: number;
  sprintDrainMult: number;
  reloadSpeedMult: number;
}

const EQUIPMENT_SLOTS_ORDER: EquipmentSlot[] = ['helmet', 'vest', 'gloves', 'boots'];

export function computePlayerDerivedStats(
  equipment: EquipmentState | undefined,
  buffs: { staminaBoost: boolean; adrenaline: boolean },
  baseBonuses?: { bonusMaxHp?: number },
): PlayerDerivedStats {
  let damageReduction = 0;
  let maxHpBonus = baseBonuses?.bonusMaxHp ?? 0;
  let moveSpeedBonus = 0;
  let maxStaminaBonus = 0;
  let staminaRegenBonus = 0;
  let sprintDrainReduction = 0;
  let reloadSpeedBonus = 0;

  if (equipment) {
    for (const slot of EQUIPMENT_SLOTS_ORDER) {
      const id = equipment[slot];
      if (!id || !isValidBackpackItemId(id)) continue;
      const def = getItemDef(id);
      if (def.equipSlot !== slot || !def.equipBonuses) continue;
      const b = def.equipBonuses;
      damageReduction += b.damageReduction ?? 0;
      maxHpBonus += b.maxHpBonus ?? 0;
      moveSpeedBonus += b.moveSpeedBonus ?? 0;
      maxStaminaBonus += b.maxStaminaBonus ?? 0;
      staminaRegenBonus += b.staminaRegenBonus ?? 0;
      sprintDrainReduction += b.sprintDrainReduction ?? 0;
      reloadSpeedBonus += b.reloadSpeedBonus ?? 0;
    }
  }

  let moveSpeedMult = 1 + moveSpeedBonus;
  let staminaRegenMult = 1 + staminaRegenBonus;
  let sprintDrainMult = 1 - sprintDrainReduction;

  if (buffs.staminaBoost) {
    staminaRegenMult *= BALANCE_CONFIG.backpack.staminaBoostMultiplier;
    sprintDrainMult *= 0.65;
    moveSpeedMult *= 1.08;
  }
  if (buffs.adrenaline) {
    damageReduction += 0.15;
    moveSpeedMult *= 1.1;
  }

  return {
    maxHp: Math.round(100 + maxHpBonus),
    damageReduction: Math.min(0.55, Math.max(0, damageReduction)),
    moveSpeedMult,
    maxStamina: Math.round(100 + maxStaminaBonus),
    staminaRegenMult,
    sprintDrainMult: Math.max(0.35, sprintDrainMult),
    reloadSpeedMult: Math.max(1, 1 + reloadSpeedBonus),
  };
}

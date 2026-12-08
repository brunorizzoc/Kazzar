import type { FaunaKind } from '../types/game';
import type { BackpackItemId } from './items';

export const BALANCE_CONFIG = {
  backpack: {
    defaultMaxSlots: 8,
    maxUpgradeableSlots: 24,
    staminaBoostMultiplier: 1.85,
  },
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
  enemyAmmoDropChance: 0.36,
  enemyAmmoDropAmount: 14,
  crateLootWeights: [
    { kind: 'ammo' as const, weight: 28 },
    { kind: 'bandagem' as const, weight: 22 },
    { kind: 'grenade' as const, weight: 16 },
    { kind: 'racao_militar' as const, weight: 12 },
    { kind: 'energetico' as const, weight: 10 },
    { kind: 'medkit' as const, weight: 6 },
    { kind: 'sucata' as const, weight: 6 },
  ],
  worldBuildingSupplyWeightsByStage: {
    // Stage 1-2: more ready medical/bandages; Stage 3-5: shift toward survival rations, stimulants & scrap
    early: [
      { kind: 'ammo' as const, amount: 14 },
      { kind: 'bandagem' as const, itemId: 'bandagem' as BackpackItemId, amount: 1 },
      { kind: 'medkit' as const, itemId: 'medkit' as BackpackItemId, amount: 1 },
      { kind: 'racao_militar' as const, itemId: 'racao_militar' as BackpackItemId, amount: 1 },
    ],
    late: [
      { kind: 'ammo' as const, amount: 16 },
      { kind: 'bandagem' as const, itemId: 'bandagem' as BackpackItemId, amount: 1 },
      { kind: 'energetico' as const, itemId: 'energetico' as BackpackItemId, amount: 1 },
      { kind: 'racao_militar' as const, itemId: 'racao_militar' as BackpackItemId, amount: 1 },
      { kind: 'sucata' as const, itemId: 'sucata' as BackpackItemId, amount: 1 },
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

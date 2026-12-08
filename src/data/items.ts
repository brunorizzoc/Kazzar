import type { EquipmentSlot, InventoryItemKind } from '../types/inventory';

export type BackpackItemId =
  | 'medkit'
  | 'bandagem'
  | 'carne_crua'
  | 'carne_assada'
  | 'racao_militar'
  | 'energetico'
  | 'adrenalina'
  | 'agua_purificada'
  | 'caixa_balas'
  | 'sucata'
  | 'capacete_tatico'
  | 'capacete_pesado'
  | 'colete_leve'
  | 'colete_balistico'
  | 'luvas_taticas'
  | 'luvas_assalto'
  | 'botas_taticas'
  | 'botas_combate';

export interface ItemEffect {
  hp?: number;
  stamina?: number;
  cureFrost?: boolean;
  staminaBoostSec?: number;
  adrenalineSec?: number;
  ammoReserveAll?: number;
}

export interface EquipmentBonuses {
  damageReduction?: number;
  maxHpBonus?: number;
  moveSpeedBonus?: number;
  maxStaminaBonus?: number;
  staminaRegenBonus?: number;
  sprintDrainReduction?: number;
  reloadSpeedBonus?: number;
}

export interface ItemCatalogDef {
  id: BackpackItemId;
  kind: InventoryItemKind;
  name: string;
  shortLabel: string;
  categoryLabel: string;
  description: string;
  maxStack: number;
  consumable: boolean;
  equipSlot?: EquipmentSlot;
  equipBonuses?: EquipmentBonuses;
  effect?: ItemEffect;
  accentColor: string;
  tier?: 1 | 2;
}

export const EQUIPMENT_SLOT_LABELS: Record<EquipmentSlot, string> = {
  helmet: 'Capacete',
  vest: 'Colete',
  gloves: 'Luvas',
  boots: 'Botas',
};

export const ITEM_CATALOG: Record<BackpackItemId, ItemCatalogDef> = {
  medkit: {
    id: 'medkit',
    kind: 'medkit',
    name: 'Kit Médico',
    shortLabel: 'KIT',
    categoryLabel: 'Médico',
    description:
      'Kit cirúrgico de campanha. Restaura bastante vida e estabiliza ferimentos graves em combate.',
    maxStack: 3,
    consumable: true,
    effect: { hp: 55, cureFrost: true },
    accentColor: '#e05b49',
  },
  bandagem: {
    id: 'bandagem',
    kind: 'medkit',
    name: 'Bandagem Tática',
    shortLabel: 'BAND',
    categoryLabel: 'Médico',
    description:
      'Atadura esterilizada compacta. Estanca sangramentos leves e recupera vida moderada.',
    maxStack: 5,
    consumable: true,
    effect: { hp: 22 },
    accentColor: '#e8a26a',
  },
  carne_crua: {
    id: 'carne_crua',
    kind: 'consumable',
    name: 'Carne de Caça (Crua)',
    shortLabel: 'CARNE',
    categoryLabel: 'Alimento',
    description:
      'Obtida ao abater animais silvestres. Pode ser consumida crua em emergência ou assada com [F] perto de uma fogueira.',
    maxStack: 4,
    consumable: true,
    effect: { hp: 14, stamina: 10 },
    accentColor: '#b84b44',
  },
  carne_assada: {
    id: 'carne_assada',
    kind: 'consumable',
    name: 'Carne Assada',
    shortLabel: 'ASSADA',
    categoryLabel: 'Alimento',
    description:
      'Preparada na fogueira. Nutritiva e quente: recupera boa parcela de vida e fôlego.',
    maxStack: 4,
    consumable: true,
    effect: { hp: 35, stamina: 35, cureFrost: true },
    accentColor: '#d98a3c',
  },
  racao_militar: {
    id: 'racao_militar',
    kind: 'consumable',
    name: 'Ração Militar',
    shortLabel: 'RAÇÃO',
    categoryLabel: 'Suprimento',
    description:
      'Pacote energético selado do exército. Recupera vida e grande quantidade de fôlego.',
    maxStack: 3,
    consumable: true,
    effect: { hp: 28, stamina: 60 },
    accentColor: '#8ba858',
  },
  energetico: {
    id: 'energetico',
    kind: 'consumable',
    name: 'Energético Arc Surge (RedBull)',
    shortLabel: 'ENERG',
    categoryLabel: 'Vigor 30s',
    description:
      'Bebida energética tática. Restaura 100% do fôlego, remove congelamento e garante 30 segundos de vigor turbinado e corrida ágil.',
    maxStack: 4,
    consumable: true,
    effect: { hp: 8, stamina: 100, cureFrost: true, staminaBoostSec: 30 },
    accentColor: '#56c2d6',
  },
  adrenalina: {
    id: 'adrenalina',
    kind: 'consumable',
    name: 'Injetor de Adrenalina',
    shortLabel: 'ADREN',
    categoryLabel: 'Combate 15s',
    description:
      'Seringa tática de emergência. Recupera vida e fôlego e concede +15% resistência e +10% velocidade por 15 segundos.',
    maxStack: 2,
    consumable: true,
    effect: { hp: 30, stamina: 50, cureFrost: true, adrenalineSec: 15 },
    accentColor: '#d67bf2',
  },
  agua_purificada: {
    id: 'agua_purificada',
    kind: 'consumable',
    name: 'Cantil Purificado',
    shortLabel: 'ÁGUA',
    categoryLabel: 'Hidratação',
    description:
      'Água filtrada em cantil térmico. Recupera bastante fôlego e combate o frio extremo.',
    maxStack: 4,
    consumable: true,
    effect: { hp: 12, stamina: 75, cureFrost: true },
    accentColor: '#66a8e8',
  },
  caixa_balas: {
    id: 'caixa_balas',
    kind: 'ammo',
    name: 'Pacote de Balas Táticas',
    shortLabel: 'BALAS',
    categoryLabel: 'Munição',
    description:
      'Munição embalada para transporte na mochila. Ao usar, recarrega +18 projéteis na arma ativa e +8 nas secundárias.',
    maxStack: 4,
    consumable: true,
    effect: { ammoReserveAll: 18 },
    accentColor: '#e0bb4e',
  },
  sucata: {
    id: 'sucata',
    kind: 'material',
    name: 'Sucata & Peças',
    shortLabel: 'SUCATA',
    categoryLabel: 'Material (Base)',
    description:
      'Componentes eletrônicos e ligas metálicas úteis para evoluir a Base e equipamentos no futuro Novo Modo.',
    maxStack: 10,
    consumable: false,
    accentColor: '#98a6b0',
  },
  capacete_tatico: {
    id: 'capacete_tatico',
    kind: 'equipment',
    name: 'Capacete Balístico',
    shortLabel: 'CAPAC',
    categoryLabel: 'Equip · Capacete',
    description:
      'Capacete militar leve em kevlar. Reduz o dano recebido em 10% quando equipado na cabeça.',
    maxStack: 1,
    consumable: false,
    equipSlot: 'helmet',
    equipBonuses: { damageReduction: 0.1 },
    accentColor: '#7ea876',
    tier: 1,
  },
  capacete_pesado: {
    id: 'capacete_pesado',
    kind: 'equipment',
    name: 'Capacete Blindado K-Zero',
    shortLabel: 'CAP-II',
    categoryLabel: 'Equip · Capacete',
    description:
      'Capacete reforçado com placa frontal. Reduz o dano recebido em 18% e adiciona +10 de Vida máxima.',
    maxStack: 1,
    consumable: false,
    equipSlot: 'helmet',
    equipBonuses: { damageReduction: 0.18, maxHpBonus: 10 },
    accentColor: '#d9a441',
    tier: 2,
  },
  colete_leve: {
    id: 'colete_leve',
    kind: 'equipment',
    name: 'Colete Tático Leve',
    shortLabel: 'COLET',
    categoryLabel: 'Equip · Colete',
    description:
      'Colete modular de patrulha com placas leves. Reduz dano recebido em 14% e aumenta a Vida máxima em +15.',
    maxStack: 1,
    consumable: false,
    equipSlot: 'vest',
    equipBonuses: { damageReduction: 0.14, maxHpBonus: 15 },
    accentColor: '#7ea876',
    tier: 1,
  },
  colete_balistico: {
    id: 'colete_balistico',
    kind: 'equipment',
    name: 'Colete Pesado Kevlar',
    shortLabel: 'KEVLAR',
    categoryLabel: 'Equip · Colete',
    description:
      'Blindagem corporal de alto impacto. Reduz dano recebido em 24% e aumenta a Vida máxima em +30.',
    maxStack: 1,
    consumable: false,
    equipSlot: 'vest',
    equipBonuses: { damageReduction: 0.24, maxHpBonus: 30 },
    accentColor: '#d9a441',
    tier: 2,
  },
  luvas_taticas: {
    id: 'luvas_taticas',
    kind: 'equipment',
    name: 'Luvas de Combate',
    shortLabel: 'LUVAS',
    categoryLabel: 'Equip · Luvas',
    description:
      'Luvas ergonômicas antiderrapantes. Aumentam o Fôlego máximo em +25 e a regeneração de estamina em +18%.',
    maxStack: 1,
    consumable: false,
    equipSlot: 'gloves',
    equipBonuses: { maxStaminaBonus: 25, staminaRegenBonus: 0.18 },
    accentColor: '#72b0c9',
    tier: 1,
  },
  luvas_assalto: {
    id: 'luvas_assalto',
    kind: 'equipment',
    name: 'Luvas Reforçadas Pro',
    shortLabel: 'LUV-II',
    categoryLabel: 'Equip · Luvas',
    description:
      'Luvas táticas de operador especial. +40 Fôlego máximo, +30% regeneração de estamina e recarga de armas 15% mais rápida.',
    maxStack: 1,
    consumable: false,
    equipSlot: 'gloves',
    equipBonuses: { maxStaminaBonus: 40, staminaRegenBonus: 0.3, reloadSpeedBonus: 0.15 },
    accentColor: '#d9a441',
    tier: 2,
  },
  botas_taticas: {
    id: 'botas_taticas',
    kind: 'equipment',
    name: 'Botas de Marcha',
    shortLabel: 'BOTAS',
    categoryLabel: 'Equip · Botas',
    description:
      'Coturnos leves de reconhecimento. Aumentam a velocidade de movimento em +12%.',
    maxStack: 1,
    consumable: false,
    equipSlot: 'boots',
    equipBonuses: { moveSpeedBonus: 0.12 },
    accentColor: '#a89668',
    tier: 1,
  },
  botas_combate: {
    id: 'botas_combate',
    kind: 'equipment',
    name: 'Botas Ágeis Titan',
    shortLabel: 'BOT-II',
    categoryLabel: 'Equip · Botas',
    description:
      'Botas de assalto com amortecimento de fibra. +20% velocidade de deslocamento e -20% gasto de estamina ao correr e pular.',
    maxStack: 1,
    consumable: false,
    equipSlot: 'boots',
    equipBonuses: { moveSpeedBonus: 0.2, sprintDrainReduction: 0.2 },
    accentColor: '#d9a441',
    tier: 2,
  },
};

export function isValidBackpackItemId(id: unknown): id is BackpackItemId {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(ITEM_CATALOG, id);
}

export function getItemDef(id: BackpackItemId): ItemCatalogDef {
  return ITEM_CATALOG[id];
}

export function formatEquipmentBonusLabel(def: ItemCatalogDef): string {
  const b = def.equipBonuses;
  if (!b) return '';
  const parts: string[] = [];
  if (b.damageReduction) parts.push(`-${Math.round(b.damageReduction * 100)}% Dano`);
  if (b.maxHpBonus) parts.push(`+${b.maxHpBonus} Vida`);
  if (b.moveSpeedBonus) parts.push(`+${Math.round(b.moveSpeedBonus * 100)}% Veloc.`);
  if (b.maxStaminaBonus) parts.push(`+${b.maxStaminaBonus} Fôlego`);
  if (b.staminaRegenBonus) parts.push(`+${Math.round(b.staminaRegenBonus * 100)}% Regen.`);
  if (b.sprintDrainReduction) parts.push(`-${Math.round(b.sprintDrainReduction * 100)}% Gasto`);
  if (b.reloadSpeedBonus) parts.push(`+${Math.round(b.reloadSpeedBonus * 100)}% Recarga`);
  return parts.join(' · ');
}


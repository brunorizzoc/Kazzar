import type { InventoryItemKind } from '../types/inventory';

export type BackpackItemId =
  | 'medkit'
  | 'bandagem'
  | 'carne_crua'
  | 'carne_assada'
  | 'racao_militar'
  | 'energetico'
  | 'sucata';

export interface ItemEffect {
  hp?: number;
  stamina?: number;
  cureFrost?: boolean;
  staminaBoostSec?: number;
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
  effect?: ItemEffect;
  accentColor: string;
}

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
    name: 'Estimulante Tático',
    shortLabel: 'ESTIM',
    categoryLabel: 'Estimulante',
    description:
      'Restaura 100% do fôlego, remove congelamento e acelera a regeneração de stamina por 14 segundos.',
    maxStack: 3,
    consumable: true,
    effect: { hp: 8, stamina: 100, cureFrost: true, staminaBoostSec: 14 },
    accentColor: '#56c2d6',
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
};

export function isValidBackpackItemId(id: unknown): id is BackpackItemId {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(ITEM_CATALOG, id);
}

export function getItemDef(id: BackpackItemId): ItemCatalogDef {
  return ITEM_CATALOG[id];
}

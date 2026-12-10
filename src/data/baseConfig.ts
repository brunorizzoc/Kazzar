import type {
  BaseModeSaveData,
  BaseStationNode,
  RaidZoneDef,
} from '../types/baseMode';
import { WEAPON_ORDER, WEAPONS } from './weapons';
import type { SavedBackpackItem } from '../types/save';
import type { BackpackItemId } from './items';

export const BASE_MODE_SAVE_VERSION = 1;

export const BASE_MODE_BALANCE = {
  stashDefaultSlots: 20,
  stashMaxSlots: 84,
  raidBackpackSlots: 8,
  extractionDurationSeconds: 4,
  starterCredits: 150,
  starterGrenades: 2,
  postKiaReturnHp: 65,
  creditsPerKill: 18,
  creditsPerScrapExtracted: 25,
  extractionSurvivalBonusCredits: 85,
  starterStash: [
    { id: 'medkit' as BackpackItemId, quantity: 1 },
    { id: 'bandagem' as BackpackItemId, quantity: 2 },
    { id: 'energetico' as BackpackItemId, quantity: 1 },
    { id: 'caixa_balas' as BackpackItemId, quantity: 1 },
    { id: 'sucata' as BackpackItemId, quantity: 2 },
  ] satisfies SavedBackpackItem[],
  starterLoadoutItems: [
    { id: 'bandagem' as BackpackItemId, quantity: 1 },
  ] satisfies SavedBackpackItem[],
  raidCrateLootWeights: [
    { kind: 'ammo' as const, weight: 16 },
    { kind: 'sucata' as const, weight: 16 },
    { kind: 'bandagem' as const, weight: 14 },
    { kind: 'caixa_balas' as const, weight: 12 },
    { kind: 'energetico' as const, weight: 10 },
    { kind: 'grenade' as const, weight: 9 },
    { kind: 'medkit' as const, weight: 6 },
    { kind: 'agua_purificada' as const, weight: 6 },
    { kind: 'racao_militar' as const, weight: 5 },
    { kind: 'adrenalina' as const, weight: 3 },
    { kind: 'capacete_tatico' as const, weight: 2.0 },
    { kind: 'colete_leve' as const, weight: 2.0 },
    { kind: 'luvas_taticas' as const, weight: 2.0 },
    { kind: 'botas_taticas' as const, weight: 2.0 },
    { kind: 'capacete_pesado' as const, weight: 0.7 },
    { kind: 'colete_balistico' as const, weight: 0.7 },
    { kind: 'luvas_assalto' as const, weight: 0.7 },
    { kind: 'botas_combate' as const, weight: 0.7 },
  ],
};

export const BASE_STATIONS: BaseStationNode[] = [
  {
    id: 'station_stash',
    kind: 'stash',
    label: 'Armário & Cofre',
    prompt: '[F] Abrir Cofre & Loadout',
    x: 290,
    y: 460,
    r: 46,
  },
  {
    id: 'station_arsenal',
    kind: 'arsenal',
    label: 'Bancada de Arsenal',
    prompt: '[F] Configurar Armas & Munição',
    x: 625,
    y: 390,
    r: 46,
  },
  {
    id: 'station_infirmary',
    kind: 'infirmary',
    label: 'Posto Médico',
    prompt: '[F] Estabilizar Saúde & Fôlego',
    x: 295,
    y: 285,
    r: 44,
  },
  {
    id: 'station_raid_gate',
    kind: 'raid_gate',
    label: 'Portão de Incursão',
    prompt: '[F] Iniciar Run de Extração',
    x: 460,
    y: 785,
    r: 62,
  },
];

export const RAID_ZONES: RaidZoneDef[] = [
  {
    id: 'perimetro_rural',
    levelId: 'raid_perimeter',
    code: 'ZONA VERDE · SETOR 01',
    name: 'Perímetro Rural · Extração',
    risk: 'low',
    riskLabel: 'Risco Baixo',
    unlocked: true,
    description:
      'Fazendas abandonadas e postos de fronteira com caixas de suprimentos, sucata e peças táticas Tier 1. A extração no sudeste fica ativa desde o início.',
    threatSummary: '12 infectados patrulhando · Sem chefe',
    lootHighlights: ['Sucata & Peças', 'Suprimentos Médicos', 'Equipamentos Tier 1'],
    extractionSeconds: BASE_MODE_BALANCE.extractionDurationSeconds,
  },
  {
    id: 'complexo_industrial',
    levelId: 'sector_02',
    code: 'ZONA AMARELA · CAMADA 4',
    name: 'Complexo Industrial',
    risk: 'medium',
    riskLabel: 'Risco Médio · Em Breve',
    unlocked: false,
    unlockHint: 'Disponível na Camada 4 (Zonas Multi-Risco)',
    description:
      'Pátio ferroviário com atiradores armados, barris químicos e alta concentração de materiais avançados e coletes Tier 2.',
    threatSummary: 'Inimigos armados + Blindados',
    lootHighlights: ['Ligas Industriais', 'Equipamentos Tier 2', 'Munição Pesada'],
    extractionSeconds: 5,
  },
  {
    id: 'represa_noturna',
    levelId: 'sector_05',
    code: 'ZONA VERMELHA · CAMADA 4',
    name: 'Distrito Noturno',
    risk: 'high',
    riskLabel: 'Risco Alto · Em Breve',
    unlocked: false,
    unlockHint: 'Disponível na Camada 4 (Zonas Multi-Risco)',
    description:
      'Incursão noturna de alta letalidade com patrulhas de elite e chefes ativos. Exige lanterna tática e bom equipamento.',
    threatSummary: 'Hordas noturnas + Chefe em patrulha',
    lootHighlights: ['Loot Raro Garantido', 'Alta Recompensa K$'],
    extractionSeconds: 6,
  },
];

export function getRaidZoneById(zoneId: string): RaidZoneDef {
  return RAID_ZONES.find((z) => z.id === zoneId) ?? RAID_ZONES[0];
}

export type RaidCrateLootOutcome = (typeof BASE_MODE_BALANCE.raidCrateLootWeights)[number]['kind'];

export function rollRaidCrateLoot(): RaidCrateLootOutcome {
  const pool = BASE_MODE_BALANCE.raidCrateLootWeights;
  const total = pool.reduce((acc, e) => acc + e.weight, 0);
  let r = Math.random() * total;
  for (const entry of pool) {
    r -= entry.weight;
    if (r <= 0) return entry.kind;
  }
  return 'sucata';
}

export function computeRaidCreditsReward(
  kills: number,
  scrapGained: number,
  extracted: boolean,
): number {
  if (!extracted) return 0;
  return (
    BASE_MODE_BALANCE.extractionSurvivalBonusCredits +
    Math.max(0, kills) * BASE_MODE_BALANCE.creditsPerKill +
    Math.max(0, scrapGained) * BASE_MODE_BALANCE.creditsPerScrapExtracted
  );
}

export function createDefaultBaseModeSave(): BaseModeSaveData {
  return {
    version: BASE_MODE_SAVE_VERSION,
    updatedAt: new Date().toISOString(),
    credits: BASE_MODE_BALANCE.starterCredits,
    stashMaxSlots: BASE_MODE_BALANCE.stashDefaultSlots,
    stash: BASE_MODE_BALANCE.starterStash.map((it) => ({ ...it })),
    loadout: {
      selectedWeapon: 'pistola_k9',
      weapons: WEAPON_ORDER.map((id) => {
        const def = WEAPONS[id];
        return {
          defId: def.id,
          ammoInMag: def.magSize,
          reserveAmmo: def.defaultReserve,
        };
      }),
      equipment: {},
      backpackItems: BASE_MODE_BALANCE.starterLoadoutItems.map((it) => ({ ...it })),
      grenades: BASE_MODE_BALANCE.starterGrenades,
      hp: 100,
    },
    metrics: {
      runsStarted: 0,
      runsExtracted: 0,
      runsFailed: 0,
      totalScrapExtracted: 0,
      totalItemsExtracted: 0,
      totalKillsInRaids: 0,
    },
  };
}

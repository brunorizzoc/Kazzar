import type {
  BaseCraftRecipe,
  BaseModeSaveData,
  BaseModeMetricsSave,
  BaseModuleDef,
  BaseModuleId,
  BaseModuleLevels,
  BaseStationNode,
  RaidZoneDef,
  RaidZoneId,
} from '../types/baseMode';
import { WEAPON_ORDER, WEAPONS } from './weapons';
import type { WeaponId } from '../types/weapons';
import type { SavedBackpackItem } from '../types/save';
import type { BackpackItemId } from './items';

export const BASE_MODE_SAVE_VERSION = 3;

export const BASE_WEAPON_ECONOMY: Record<WeaponId, { sellCredits: number; scrapYield: number }> = {
  pistola_k9: { sellCredits: 0, scrapYield: 0 },
  escopeta_tatica: { sellCredits: 45, scrapYield: 1 },
  rifle_assalto: { sellCredits: 55, scrapYield: 2 },
  sniper_tatica: { sellCredits: 55, scrapYield: 2 },
};

export const BASE_MODE_BALANCE = {
  stashDefaultSlots: 20,
  stashMaxSlots: 84,
  stashSlotsPerLevel: 16,
  raidWeaponSlots: 2,
  weaponStashSlots: WEAPON_ORDER.length,
  raidBackpackSlots: 8,
  raidBackpackSlotsPerLevel: 4,
  maxRaidBackpackSlots: 24,
  moduleMaxLevel: 5,
  moduleUpgradeScrapGrowth: 1.65,
  moduleUpgradeCreditsGrowth: 1.75,
  extractionDurationSeconds: 4,
  starterCredits: 180,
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
    { id: 'sucata' as BackpackItemId, quantity: 3 },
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
  raidHeatRunsPerLevel: 2,
  raidHeatMaxLevel: 6,
  raidHeatEnemyCountPerLevel: 2,
  raidHeatHpPerLevel: 0.06,
  raidHeatSpeedPerLevel: 0.02,
};

export const BASE_MODULE_ORDER: BaseModuleId[] = [
  'stash',
  'tacticalRig',
  'workshop',
  'infirmary',
  'generator',
];

export const BASE_MODULES: Record<BaseModuleId, BaseModuleDef> = {
  stash: {
    id: 'stash',
    name: 'Armazém & Cofre',
    tag: 'ARMAZENAMENTO',
    description:
      'Expande os compartimentos blindados do Cofre Seguro na Base para estocar mais equipamentos e suprimentos.',
    maxLevel: 5,
    baseCreditsCost: 140,
    baseScrapCost: 3,
    accentColor: '#e0bb4e',
  },
  tacticalRig: {
    id: 'tacticalRig',
    name: 'Bancada de Carga',
    tag: 'MOCHILA DE RUN',
    description:
      'Amplia a capacidade da mochila levada nas incursões, permitindo extrair muito mais saque por viagem.',
    maxLevel: 5,
    baseCreditsCost: 160,
    baseScrapCost: 3,
    accentColor: '#72b0c9',
  },
  workshop: {
    id: 'workshop',
    name: 'Oficina & Armeiro',
    tag: 'CRAFT & DESCONTO',
    description:
      'Desbloqueia fabricação de suprimentos avançados e coletes táticos, reduzindo o custo em K$ na Oficina.',
    maxLevel: 5,
    baseCreditsCost: 150,
    baseScrapCost: 3,
    accentColor: '#f57c2c',
  },
  infirmary: {
    id: 'infirmary',
    name: 'Enfermaria Tática',
    tag: 'SAÚDE & RESGATE',
    description:
      'Eleva a Vida Máxima do operador nas incursões e melhora a recuperação médica após baixas (KIA).',
    maxLevel: 5,
    baseCreditsCost: 130,
    baseScrapCost: 2,
    accentColor: '#4ade80',
  },
  generator: {
    id: 'generator',
    name: 'Gerador & Rádio',
    tag: 'EXTRAÇÃO & BÔNUS',
    description:
      'Acelera o tempo de sinalização no ponto verde de extração e aumenta o bônus em Créditos K$ por Run.',
    maxLevel: 5,
    baseCreditsCost: 170,
    baseScrapCost: 4,
    accentColor: '#d67bf2',
  },
};

export function createDefaultBaseModules(): BaseModuleLevels {
  return {
    stash: 1,
    tacticalRig: 1,
    workshop: 1,
    infirmary: 1,
    generator: 1,
  };
}

export function clampBaseModuleLevel(level: unknown): number {
  if (typeof level !== 'number' || !Number.isFinite(level)) return 1;
  return Math.max(1, Math.min(BASE_MODE_BALANCE.moduleMaxLevel, Math.floor(level)));
}

export function getStashCapacityForLevel(level: number): number {
  const lvl = clampBaseModuleLevel(level);
  return Math.min(
    BASE_MODE_BALANCE.stashMaxSlots,
    BASE_MODE_BALANCE.stashDefaultSlots + (lvl - 1) * BASE_MODE_BALANCE.stashSlotsPerLevel,
  );
}

export function getRaidBackpackSlotsForLevel(level: number): number {
  const lvl = clampBaseModuleLevel(level);
  return Math.min(
    BASE_MODE_BALANCE.maxRaidBackpackSlots,
    BASE_MODE_BALANCE.raidBackpackSlots + (lvl - 1) * BASE_MODE_BALANCE.raidBackpackSlotsPerLevel,
  );
}

export function getWorkshopDiscountRatio(level: number): number {
  const lvl = clampBaseModuleLevel(level);
  return Math.min(0.32, (lvl - 1) * 0.08);
}

export function getInfirmaryMaxHpBonus(level: number): number {
  const table = [0, 10, 20, 32, 45];
  return table[clampBaseModuleLevel(level) - 1] ?? 0;
}

export function getInfirmaryPostKiaHpPct(level: number): number {
  const table = [0.65, 0.75, 0.85, 0.92, 1.0];
  return table[clampBaseModuleLevel(level) - 1] ?? 0.65;
}

export function getGeneratorExtractionFactor(level: number): number {
  const table = [1.0, 0.88, 0.75, 0.65, 0.55];
  return table[clampBaseModuleLevel(level) - 1] ?? 1.0;
}

export function getGeneratorExtractionDuration(baseSeconds: number, level: number): number {
  return Math.max(1.8, Number((baseSeconds * getGeneratorExtractionFactor(level)).toFixed(1)));
}

export function getGeneratorCreditsMultiplier(level: number): number {
  const table = [1.0, 1.12, 1.25, 1.4, 1.55];
  return table[clampBaseModuleLevel(level) - 1] ?? 1.0;
}

export function getModuleUpgradeCost(
  moduleId: BaseModuleId,
  currentLevel: number,
): { creditsCost: number; scrapCost: number } {
  const def = BASE_MODULES[moduleId];
  const lvl = clampBaseModuleLevel(currentLevel);
  if (lvl >= def.maxLevel) {
    return { creditsCost: 0, scrapCost: 0 };
  }
  const creditsCost = Math.round(
    (def.baseCreditsCost * Math.pow(BASE_MODE_BALANCE.moduleUpgradeCreditsGrowth, lvl - 1)) / 5,
  ) * 5;
  const scrapCost = Math.max(
    1,
    Math.round(def.baseScrapCost * Math.pow(BASE_MODE_BALANCE.moduleUpgradeScrapGrowth, lvl - 1)),
  );
  return { creditsCost, scrapCost };
}

export function formatModuleEffectLabel(moduleId: BaseModuleId, level: number): string {
  const lvl = clampBaseModuleLevel(level);
  switch (moduleId) {
    case 'stash':
      return `${getStashCapacityForLevel(lvl)} slots no Cofre`;
    case 'tacticalRig':
      return `${getRaidBackpackSlotsForLevel(lvl)} slots na Mochila`;
    case 'workshop': {
      const disc = Math.round(getWorkshopDiscountRatio(lvl) * 100);
      return `Tier Craft Nv.${lvl} · -${disc}% custo`;
    }
    case 'infirmary': {
      const hp = getInfirmaryMaxHpBonus(lvl);
      const kia = Math.round(getInfirmaryPostKiaHpPct(lvl) * 100);
      return `+${hp} Vida Máx. · ${kia}% HP pós-KIA`;
    }
    case 'generator': {
      const dur = getGeneratorExtractionDuration(BASE_MODE_BALANCE.extractionDurationSeconds, lvl);
      const bonus = Math.round((getGeneratorCreditsMultiplier(lvl) - 1) * 100);
      return `Extração ${dur}s · +${bonus}% K$`;
    }
  }
}

export interface ItemEconomyValue {
  sellCredits: number;
  scrapYield: number;
}

export const ITEM_ECONOMY: Record<BackpackItemId, ItemEconomyValue> = {
  medkit: { sellCredits: 75, scrapYield: 1 },
  bandagem: { sellCredits: 32, scrapYield: 0 },
  carne_crua: { sellCredits: 18, scrapYield: 0 },
  carne_assada: { sellCredits: 38, scrapYield: 0 },
  racao_militar: { sellCredits: 50, scrapYield: 0 },
  energetico: { sellCredits: 55, scrapYield: 0 },
  adrenalina: { sellCredits: 90, scrapYield: 1 },
  agua_purificada: { sellCredits: 35, scrapYield: 0 },
  caixa_balas: { sellCredits: 48, scrapYield: 1 },
  sucata: { sellCredits: 30, scrapYield: 0 },
  capacete_tatico: { sellCredits: 110, scrapYield: 2 },
  colete_leve: { sellCredits: 130, scrapYield: 2 },
  luvas_taticas: { sellCredits: 105, scrapYield: 2 },
  botas_taticas: { sellCredits: 105, scrapYield: 2 },
  capacete_pesado: { sellCredits: 220, scrapYield: 4 },
  colete_balistico: { sellCredits: 260, scrapYield: 4 },
  luvas_assalto: { sellCredits: 210, scrapYield: 4 },
  botas_combate: { sellCredits: 210, scrapYield: 4 },
};

export const BASE_CRAFT_RECIPES: BaseCraftRecipe[] = [
  {
    id: 'craft_bandagem',
    targetItemId: 'bandagem',
    name: 'Bandagem Tática',
    categoryLabel: 'Médico',
    description: 'Recupera +22 Vida em campo. Essencial para incursões econômicas.',
    amount: 1,
    creditsCost: 45,
    scrapCost: 0,
    requiredWorkshopLevel: 1,
    accentColor: '#e8a26a',
  },
  {
    id: 'craft_caixa_balas',
    targetItemId: 'caixa_balas',
    name: 'Pacote de Balas Táticas',
    categoryLabel: 'Munição',
    description: 'Recarrega +18 projéteis na arma ativa durante a incursão.',
    amount: 1,
    creditsCost: 60,
    scrapCost: 1,
    requiredWorkshopLevel: 1,
    accentColor: '#e0bb4e',
  },
  {
    id: 'craft_grenade',
    targetItemId: 'grenade',
    name: 'Granada Fragmentação (+1)',
    categoryLabel: 'Explosivo · Loadout',
    description: 'Adiciona +1 granada pronta no cinto de saída (máx. 9).',
    amount: 1,
    creditsCost: 75,
    scrapCost: 1,
    requiredWorkshopLevel: 2,
    accentColor: '#f57c2c',
  },
  {
    id: 'craft_energetico',
    targetItemId: 'energetico',
    name: 'Energético Arc Surge',
    categoryLabel: 'Vigor 30s',
    description: 'Restaura 100% do fôlego e dá corrida ágil para escapar para extração.',
    amount: 1,
    creditsCost: 85,
    scrapCost: 0,
    requiredWorkshopLevel: 2,
    accentColor: '#56c2d6',
  },
  {
    id: 'craft_medkit',
    targetItemId: 'medkit',
    name: 'Kit Médico Cirúrgico',
    categoryLabel: 'Médico Avançado',
    description: 'Recupera +55 Vida e remove congelamento em combate.',
    amount: 1,
    creditsCost: 105,
    scrapCost: 1,
    requiredWorkshopLevel: 3,
    accentColor: '#e05b49',
  },
  {
    id: 'craft_adrenalina',
    targetItemId: 'adrenalina',
    name: 'Injetor de Adrenalina',
    categoryLabel: 'Estimulante 15s',
    description: 'Concede +30 Vida, +15% resistência e +10% velocidade por 15s.',
    amount: 1,
    creditsCost: 135,
    scrapCost: 1,
    requiredWorkshopLevel: 3,
    accentColor: '#d67bf2',
  },
  {
    id: 'craft_capacete_tatico',
    targetItemId: 'capacete_tatico',
    name: 'Capacete Balístico (Tier 1)',
    categoryLabel: 'Equip · Capacete',
    description: 'Reduz o dano recebido em 10%. Vai direto para o Cofre.',
    amount: 1,
    creditsCost: 150,
    scrapCost: 3,
    requiredWorkshopLevel: 4,
    accentColor: '#7ea876',
  },
  {
    id: 'craft_colete_leve',
    targetItemId: 'colete_leve',
    name: 'Colete Tático Leve (Tier 1)',
    categoryLabel: 'Equip · Colete',
    description: 'Reduz dano em 14% e concede +15 Vida Máxima.',
    amount: 1,
    creditsCost: 180,
    scrapCost: 3,
    requiredWorkshopLevel: 4,
    accentColor: '#7ea876',
  },
  {
    id: 'craft_colete_balistico',
    targetItemId: 'colete_balistico',
    name: 'Colete Pesado Kevlar (Tier 2)',
    categoryLabel: 'Equip · Colete II',
    description: 'Blindagem pesada: -24% dano recebido e +30 Vida Máxima.',
    amount: 1,
    creditsCost: 320,
    scrapCost: 6,
    requiredWorkshopLevel: 5,
    accentColor: '#d9a441',
  },
];

export function getCraftRecipeCost(
  recipe: BaseCraftRecipe,
  workshopLevel: number,
): { creditsCost: number; scrapCost: number } {
  const disc = getWorkshopDiscountRatio(workshopLevel);
  const creditsCost = Math.max(10, Math.round((recipe.creditsCost * (1 - disc)) / 5) * 5);
  return {
    creditsCost,
    scrapCost: recipe.scrapCost,
  };
}

export const BASE_STATIONS: BaseStationNode[] = [
  {
    id: 'station_upgrade_terminal',
    kind: 'upgrade_terminal',
    label: 'Central de Melhorias',
    prompt: '[F] Abrir Central de Melhorias',
    upgradeModules: [],
    serviceModal: null,
    x: 460,
    y: 605,
    r: 50,
    colliders: [{ offsetX: 0, offsetY: 0, radius: 10 }],
  },
  {
    id: 'station_stash',
    kind: 'stash',
    label: 'Armário & Cofre',
    prompt: '[F] Abrir Cofre & Loadout',
    upgradeModules: ['stash'],
    serviceModal: 'stash',
    serviceLabel: 'Abrir Cofre & Loadout',
    x: 290,
    y: 460,
    r: 46,
    colliders: [{ offsetX: 0, offsetY: 0, radius: 9 }],
  },
  {
    id: 'station_arsenal',
    kind: 'arsenal',
    label: 'Bancada de Operações',
    prompt: '[F] Oficina · Reabastecer armas',
    upgradeModules: ['tacticalRig', 'workshop'],
    serviceModal: 'workshop',
    serviceLabel: 'Oficina & Fabricação',
    x: 625,
    y: 390,
    r: 46,
    colliders: [{ offsetX: 0, offsetY: 0, radius: 11 }],
  },
  {
    id: 'station_infirmary',
    kind: 'infirmary',
    label: 'Posto Médico',
    prompt: '[F] Curar e recuperar',
    upgradeModules: ['infirmary'],
    serviceModal: null,
    x: 295,
    y: 285,
    r: 44,
    colliders: [{ offsetX: 0, offsetY: 0, radius: 8 }],
  },
  {
    id: 'station_raid_gate',
    kind: 'raid_gate',
    label: 'Portão de Incursão',
    prompt: '[F] Selecionar incursão',
    upgradeModules: ['generator'],
    serviceModal: 'deploy',
    serviceLabel: 'Selecionar Incursão',
    x: 460,
    y: 785,
    r: 62,
    colliders: [
      { offsetX: -21, offsetY: 0, radius: 4 },
      { offsetX: 21, offsetY: 0, radius: 4 },
    ],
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
    levelId: 'raid_industrial',
    code: 'ZONA AMARELA · SETOR 02',
    name: 'Complexo Industrial',
    risk: 'medium',
    riskLabel: 'Risco Médio',
    unlocked: false,
    unlockHint: 'Bloqueada',
    description:
      'Pátio ferroviário sob tempestade, com patrulhas armadas e chance maior de encontrar equipamentos Tier 2.',
    threatSummary: 'Inimigos armados + Blindados',
    lootHighlights: ['Equipamentos Tier 2', 'Munição & Suprimentos', 'Sucata'],
    extractionSeconds: 5,
    unlockRunCount: 3,
    requiredModuleLevels: { generator: 2 },
  },
  {
    id: 'represa_noturna',
    levelId: 'raid_night',
    code: 'ZONA VERMELHA · SETOR 03',
    name: 'Distrito Noturno',
    risk: 'high',
    riskLabel: 'Risco Alto',
    unlocked: false,
    unlockHint: 'Bloqueada',
    description:
      'Incursão noturna de alta letalidade com patrulhas de elite e chefes ativos. Exige lanterna tática e bom equipamento.',
    threatSummary: 'Hordas noturnas + Chefe em patrulha',
    lootHighlights: ['Chance elevada de loot raro', 'Equipamentos Tier 2', 'K$ por combate'],
    extractionSeconds: 6,
    unlockRunCount: 7,
    requiredModuleLevels: { generator: 3, workshop: 2, infirmary: 2 },
  },
  {
    id: 'usina_hidroeletrica',
    levelId: 'raid_hydro',
    code: 'ZONA AZUL · SETOR 04',
    name: 'Usina Hidrelétrica',
    risk: 'high',
    riskLabel: 'Risco Alto · Frio Extremo',
    unlocked: false,
    unlockHint: 'Bloqueada',
    description:
      'Uma usina congelada com patrulhas blindadas. O frio exige atenção e reduz a margem para permanecer explorando.',
    threatSummary: '26 infectados · Frio extremo · Chefe',
    lootHighlights: ['Equipamentos Tier 2', 'Suprimentos Médicos', 'Sucata'],
    extractionSeconds: 7,
    unlockRunCount: 13,
    requiredModuleLevels: { generator: 3, infirmary: 2, tacticalRig: 2 },
  },
  {
    id: 'serra_do_canion',
    levelId: 'raid_canyon',
    code: 'ZONA VERMELHA · SETOR 05',
    name: 'Serra do Cânion',
    risk: 'high',
    riskLabel: 'Risco Alto · Emboscada',
    unlocked: false,
    unlockHint: 'Bloqueada',
    description:
      'Uma rota exposta a atiradores e ao Alvo Ômega. A recompensa é melhor, mas uma baixa custa caro.',
    threatSummary: '30 infectados · Atiradores · Chefe',
    lootHighlights: ['Maior chance de Tier 2', 'Alta recompensa K$', 'Suprimentos raros'],
    extractionSeconds: 8,
    unlockRunCount: 18,
    requiredModuleLevels: { generator: 3, workshop: 3, infirmary: 3, tacticalRig: 2 },
  },
];

export const RAID_MAP_POSITIONS: Record<RaidZoneId, { x: number; y: number }> = {
  perimetro_rural: { x: 18, y: 72 },
  complexo_industrial: { x: 45, y: 55 },
  represa_noturna: { x: 50, y: 22 },
  usina_hidroeletrica: { x: 82, y: 24 },
  serra_do_canion: { x: 82, y: 74 },
};

export const RAID_ROUTE_LINKS: Array<{ from: RaidZoneId; to: RaidZoneId; bend: number }> = [
  { from: 'perimetro_rural', to: 'complexo_industrial', bend: -8 },
  { from: 'complexo_industrial', to: 'represa_noturna', bend: -6 },
  { from: 'represa_noturna', to: 'usina_hidroeletrica', bend: -5 },
  { from: 'represa_noturna', to: 'serra_do_canion', bend: 10 },
  { from: 'complexo_industrial', to: 'serra_do_canion', bend: 10 },
  { from: 'usina_hidroeletrica', to: 'serra_do_canion', bend: 0 },
];

export function getRaidZoneById(zoneId: string): RaidZoneDef {
  return RAID_ZONES.find((z) => z.id === zoneId) ?? RAID_ZONES[0];
}

export function getRaidHeatLevel(extractedRuns: number): number {
  return Math.min(
    BASE_MODE_BALANCE.raidHeatMaxLevel,
    Math.floor(Math.max(0, extractedRuns) / BASE_MODE_BALANCE.raidHeatRunsPerLevel),
  );
}

export function getRaidZonesForProgress(
  metrics: BaseModeMetricsSave,
  modules: BaseModuleLevels,
): RaidZoneDef[] {
  const heatLevel = getRaidHeatLevel(metrics.runsExtracted);
  return RAID_ZONES.map((zone) => {
    const unmetRequirements: string[] = [];
    if (metrics.runsExtracted < (zone.unlockRunCount ?? 0)) {
      unmetRequirements.push(`Extrações ${metrics.runsExtracted}/${zone.unlockRunCount}`);
    }
    for (const moduleId of BASE_MODULE_ORDER) {
      const requiredLevel = zone.requiredModuleLevels?.[moduleId];
      if (requiredLevel === undefined) continue;
      const currentLevel = modules[moduleId] ?? 1;
      if (currentLevel < requiredLevel) {
        unmetRequirements.push(`${BASE_MODULES[moduleId].name} Nv.${requiredLevel}`);
      }
    }
    const unlocked = unmetRequirements.length === 0;
    const threatSummary =
      zone.id === 'perimetro_rural' && heatLevel > 0
        ? `${12 + heatLevel * BASE_MODE_BALANCE.raidHeatEnemyCountPerLevel} infectados · Calor ${heatLevel}/${BASE_MODE_BALANCE.raidHeatMaxLevel}`
        : zone.threatSummary;
    return {
      ...zone,
      unlocked,
      unlockHint: unlocked
        ? undefined
        : `Requisitos: ${unmetRequirements.join(' · ')}`,
      threatSummary,
    };
  });
}

export type RaidCrateLootOutcome = (typeof BASE_MODE_BALANCE.raidCrateLootWeights)[number]['kind'];

const RAID_TIER_TWO_ITEMS = new Set<string>([
  'capacete_pesado',
  'colete_balistico',
  'luvas_assalto',
  'botas_combate',
]);

const RAID_TIER_TWO_MULTIPLIERS: Record<RaidZoneId, number> = {
  perimetro_rural: 0,
  complexo_industrial: 2,
  represa_noturna: 4,
  usina_hidroeletrica: 6,
  serra_do_canion: 8,
};

export function rollRaidCrateLoot(
  zoneId: RaidZoneId = 'perimetro_rural',
): RaidCrateLootOutcome {
  const tierTwoMultiplier = RAID_TIER_TWO_MULTIPLIERS[zoneId];
  const pool = BASE_MODE_BALANCE.raidCrateLootWeights.map((entry) => ({
    ...entry,
    weight: RAID_TIER_TWO_ITEMS.has(entry.kind)
      ? entry.weight * tierTwoMultiplier
      : entry.weight,
  }));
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
  generatorLevel = 1,
): number {
  if (!extracted) return 0;
  const baseCredits =
    BASE_MODE_BALANCE.extractionSurvivalBonusCredits +
    Math.max(0, kills) * BASE_MODE_BALANCE.creditsPerKill +
    Math.max(0, scrapGained) * BASE_MODE_BALANCE.creditsPerScrapExtracted;
  return Math.round(baseCredits * getGeneratorCreditsMultiplier(generatorLevel));
}

export function createDefaultBaseModeSave(): BaseModeSaveData {
  const modules = createDefaultBaseModules();
  return {
    version: BASE_MODE_SAVE_VERSION,
    updatedAt: new Date().toISOString(),
    credits: BASE_MODE_BALANCE.starterCredits,
    stashMaxSlots: getStashCapacityForLevel(modules.stash),
    modules,
    stash: BASE_MODE_BALANCE.starterStash.map((it) => ({ ...it })),
    weaponStash: WEAPON_ORDER.filter((id) => id !== 'pistola_k9' && id !== 'escopeta_tatica').map(
      (id) => {
        const def = WEAPONS[id];
        return {
          defId: def.id,
          ammoInMag: def.magSize,
          reserveAmmo: def.defaultReserve,
        };
      },
    ),
    loadout: {
      selectedWeapon: 'pistola_k9',
      weapons: WEAPON_ORDER.filter((id) => id === 'pistola_k9' || id === 'escopeta_tatica').map((id) => {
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

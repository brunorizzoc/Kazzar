import type {
  BaseModeUiSnapshot,
  BaseStationNode,
  GameModeKind,
  RaidDebriefSummary,
} from './baseMode';
import type { EnemyInstance, EnemyKind } from './enemies';
import type { EquipmentSlot, InventoryState, LoadoutPreset } from './inventory';
import type { GameSettings } from './settings';
import type { WeaponId } from './weapons';
import type { BackpackItemId } from '../data/items';

export type GameState = 'INTRO' | 'MENU' | 'PLAYING' | 'PAUSED' | 'TRANSITION' | 'VICTORY' | 'GAMEOVER';

export interface Vec2 {
  x: number;
  y: number;
}

export interface PlayerState {
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  tired: boolean;
  sprinting: boolean;
  crouching: boolean;
  jumpZ: number;
  jumpVz: number;
  ang: number;
  fireCooldown: number;
  reloadTimer: number;
  reloadDuration: number;
  swapTimer: number;
  swapDuration: number;
  muzzleFlash: number;
  phase: number;
  moving: boolean;
  moveForwardDot?: number;
  moveStrafeDot?: number;
  grenades: number;
  grenadeCooldown: number;
  inventory: InventoryState;
}

export interface Grenade {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  fuse: number;
  bounces: number;
}

export interface RunStats {
  shotsFired: number;
  hitsLanded: number;
  damageDealt: number;
  damageTaken: number;
  healthRestored: number;
  medkitsCollected: number;
  ammoBoxesCollected: number;
  grenadesThrown: number;
  distanceMeters: number;
  cratesSearched: number;
  faunaKilled: number;
  explosionsTriggered: number;
  maxKillStreak: number;
  fireDamageTaken: number;
  closeCalls: number;
  enemiesByKind: {
    shambler: number;
    shooter: number;
    tank: number;
    runner?: number;
    bloater?: number;
    sniper?: number;
    shield?: number;
    boss_alfa?: number;
    boss_beta?: number;
    boss_omega?: number;
    boss_nemesis?: number;
  };
}


export interface Bullet {
  x: number;
  y: number;
  z?: number;
  vx: number;
  vy: number;
  vz?: number;
  life: number;
  maxLife: number;
  damage: number;
  impulse?: number;
  fromEnemy: boolean;
  color: string;
  headshotTargetId?: number;
  headshotMult?: number;
  frostSlowSec?: number;
}

export interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

export interface BloodDecal {
  x: number;
  y: number;
  r: number;
  rot: number;
}

export type PickupKind = 'ammo' | 'medkit' | 'weapon' | 'item';

export interface Pickup {
  id: number;
  x: number;
  y: number;
  kind: PickupKind;
  amount: number;
  weaponId?: WeaponId;
  itemId?: BackpackItemId;
}

export type WeatherKind = 'normal' | 'drizzle' | 'heavy_rain' | 'snow';

export type BuildingStyle = 'cabin' | 'brick' | 'shelter' | 'warehouse';

export interface BuildingObstacle {
  type: 'building';
  style: BuildingStyle;
  x: number;
  y: number;
  hw: number;
  hd: number;
  h: number;
  doorX: number;
  doorHalfW: number;
  wallThickness: number;
  roofAlpha: number;
  wallColor: [number, number, number];
  roofColor: [number, number, number];
  seed: number;
}

export interface CrateObstacle {
  type: 'crate';
  x: number;
  y: number;
  hw: number;
  hd: number;
  h: number;
  color: [number, number, number];
  useGlb?: boolean;
  seed?: number;
  rot?: number;
  isLootCrate?: boolean;
  noJumpOver?: boolean;
}

export interface TreeObstacle {
  type: 'tree';
  x: number;
  y: number;
  r: number;
  scale: number;
  greenTone: number;
  seed: number;
}

export type RockVariant = 'boulder' | 'slate' | 'cluster';

export interface RockObstacle {
  type: 'rock';
  variant: RockVariant;
  x: number;
  y: number;
  r: number;
  rot: number;
  tone: number;
  seed: number;
}

export interface SiloObstacle {
  type: 'silo';
  x: number;
  y: number;
  r: number;
  h: number;
  color: [number, number, number];
  seed: number;
}

export type VehicleVariant = 'sedan' | 'truck' | 'van' | 'jeep' | 'tank';

export interface VehicleObstacle {
  type: 'vehicle';
  id: number;
  variant: VehicleVariant;
  x: number;
  y: number;
  hw: number;
  hd: number;
  h: number;
  facingX: number; // 1, -1 along X or 0 if along Y
  facingY: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  smokeTimer: number;
  color: [number, number, number];
  noJumpOver?: boolean;
}

export interface BarrelObstacle {
  type: 'barrel';
  id: number;
  x: number;
  y: number;
  r: number;
  h: number;
  hp: number;
  maxHp: number;
  explosive: boolean;
  destroyed: boolean;
  noJumpOver?: boolean;
}

export interface PoleObstacle {
  type: 'pole';
  x: number;
  y: number;
  r: number;
  h: number;
  hasLight: boolean;
  facingRight: boolean;
  noJumpOver?: boolean;
}

export interface FenceObstacle {
  type: 'fence';
  x: number;
  y: number;
  hw: number;
  hd: number;
  h: number;
  panels: number;
  rot: number;
  noJumpOver?: boolean;
}

export type WorldObstacle = (
  | BuildingObstacle
  | CrateObstacle
  | TreeObstacle
  | RockObstacle
  | SiloObstacle
  | VehicleObstacle
  | BarrelObstacle
  | PoleObstacle
  | FenceObstacle
) & { noJumpOver?: boolean; isLootCrate?: boolean };

export interface Puddle {
  x: number;
  y: number;
  rx: number;
  ry: number;
  rot: number;
  seed: number;
}

export type ClutterKind = 'rubble' | 'trash' | 'tires' | 'troncogrande' | 'troncos';

export interface ClutterProp {
  kind: ClutterKind;
  x: number;
  y: number;
  r: number;
  rot: number;
  seed: number;
}

export interface FireSource {
  x: number;
  y: number;
  z: number;
  radius: number;
  seed: number;
}

export interface BridgeRect {
  x: number;
  y: number;
  hw: number;
  hd: number;
  kind: 'road' | 'rail';
}

export interface WeatherDrop {
  x: number;
  y: number;
  speed: number;
  len: number;
  size: number;
  phase: number;
  alpha: number;
}

export interface GroundTile {
  dirtWeight: number;
  shade: number;
  hasPebbles: boolean;
  tuftCount: number;
  seed: number;
}

export interface DustMote {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  phase: number;
  alpha: number;
}

export interface BossConfig {
  kind: EnemyKind;
  name: string;
  hp: number;
  speed: number;
  meleeDamage: number;
  projectileDamage: number;
  projectileSpeed: number;
  fireCooldownRange: [number, number];
  spawnPos: Vec2;
}

export type MissionObjectiveKind = 'radio' | 'nest' | 'turbine' | 'relay' | 'floodgate';

export interface MissionObjectiveSpec {
  id: string;
  kind: MissionObjectiveKind;
  label: string;
  x: number;
  y: number;
  r: number;
  hp?: number;
}

export interface MissionObjectiveNode extends MissionObjectiveSpec {
  maxHp?: number;
  completed: boolean;
  hitFlash?: number;
}

export interface HazardZone {
  id: number;
  kind: 'mortar' | 'acid';
  x: number;
  y: number;
  radius: number;
  timer: number;
  maxTimer: number;
  detonated?: boolean;
}

export interface LevelConfig {
  id: string;
  sectorCode: string;
  name: string;
  subtitle: string;
  description: string;
  seed: number;
  worldSize: number;
  tileSize: number;
  spawn: Vec2;
  extraction: Vec2;
  extractionRadius: number;
  extractionDuration: number;
  buildingCount: number;
  treeCount: number;
  rockCount: number;
  enemyCount: number;
  enemyDistribution: Array<{ kind: EnemyKind; weight: number }>;
  enemyHpMult?: number;
  enemySpeedMult?: number;
  enemyScaleMult?: number;
  weather?: WeatherKind;
  loadout: LoadoutPreset;
  layoutType?: 'perimeter' | 'industrial' | 'hydro_plant' | 'canyon_coast' | 'urban_harbor' | 'tutorial' | 'base_outpost' | string;
  stageIndex: number;
  nextLevelId?: string;
  interludeLoreId?: string;
  epilogueLoreId?: string;
  isTutorial?: boolean;
  isBaseHub?: boolean;
  isExtractionRaid?: boolean;
  baseStations?: BaseStationNode[];
  hasBoss?: boolean;
  bossSpawnKillCount?: number;
  bossConfig?: BossConfig;
  objectives?: MissionObjectiveSpec[];
  isNight?: boolean;
  extractionHoldoutSeconds?: number;
  ambientCold?: boolean;
  cornStealth?: boolean;
  sniperPosts?: Vec2[];
}


export type FaunaKind =
  | 'dog'
  | 'vaca'
  | 'burro'
  | 'cavalo'
  | 'veado'
  | 'lobo'
  | 'leao'
  | 'iena'
  | 'raposa';

export interface FaunaInstance {
  id: number;
  kind: FaunaKind;
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  speed: number;
  ang: number;
  phase: number;
  moving: boolean;
  hostile: boolean;
  alerted: boolean;
  wanderAng: number;
  wanderTimer: number;
  fleeTimer: number;
  attackCooldown: number;
  hitFlash: number;
  scale: number;
  seed: number;
}

export interface TerrainPad {
  x: number;
  y: number;
  innerR: number;
  outerR: number;
  h: number;
}

export interface WorldData {
  config: LevelConfig;
  weather: WeatherKind;
  hasRelief?: boolean;
  terrainPads?: TerrainPad[];
  terrainGrid?: Float32Array;
  terrainGridCols?: number;
  terrainGridMin?: number;
  terrainGridSpan?: number;
  roadY: number;
  roadHalfW: number;
  railX: number;
  railHalfW: number;
  streamY: number;
  streamHalfW: number;
  bridges: BridgeRect[];
  gridCount: number;
  tiles: GroundTile[];
  puddles: Puddle[];
  clutter: ClutterProp[];
  fires: FireSource[];
  obstacles: WorldObstacle[];
  buildings: BuildingObstacle[];
  vehicles: VehicleObstacle[];
  barrels: BarrelObstacle[];
  pickups: Pickup[];
  enemies: EnemyInstance[];
  fauna: FaunaInstance[];
  objectives: MissionObjectiveNode[];
  baseStations?: BaseStationNode[];
  dust: DustMote[];
  weatherDrops: WeatherDrop[];
}

export interface CampaignProgressSnapshot {
  currentLevelId: string;
  currentStageIndex: number;
  currentSectorCode: string;
  currentLevelName: string;
  unlockedLevelIds: string[];
  completedLevelIds: string[];
  tutorialCompleted: boolean;
  hasSavedProgress: boolean;
  stashItemsCount?: number;
  scrapCount?: number;
  baseCredits?: number;
  baseRunsExtracted?: number;
  updatedAt: string;
}

export interface HudSnapshot {
  state: GameState;
  gameMode: GameModeKind;
  hasActiveRun: boolean;
  levelName: string;
  sectorCode: string;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  crouching: boolean;
  weaponId: WeaponId;
  weaponName: string;
  ammoInMag: number;
  reserveAmmo: number;
  reloading: boolean;
  reloadProgress: number;
  swapping: boolean;
  weapons: Array<{
    id: WeaponId;
    shortName: string;
    name: string;
    ammoType: string;
    ammoInMag: number;
    reserveAmmo: number;
    active: boolean;
  }>;
  selectedLoadoutWeapon: WeaponId;
  medkits: number;
  grenades: number;
  enemiesRemaining: number;
  enemiesTotal: number;
  sectorCleared: boolean;
  extractionProgress: number;
  elapsedSeconds: number;
  kills: number;
  muted: boolean;
  currentFps: number;
  interactionPrompt?: string;
  stats: RunStats;
  settings: GameSettings;
  boss?: { name: string; hp: number; maxHp: number } | null;
  campaignNotice?: string | null;
  stageIndex?: number;
  firstPerson?: boolean;
  sniperScoped?: boolean;
  objectivesCompleted?: number;
  objectivesTotal?: number;
  activeObjectiveLabel?: string;
  holdoutRemaining?: number;
  holdoutTotal?: number;
  isNight?: boolean;
  flashlightOn?: boolean;
  chilled?: boolean;
  stealthed?: boolean;
  frostSlow?: boolean;
  staminaBoost?: boolean;
  adrenalineBoost?: boolean;
  backpackOpen?: boolean;
  backpackMaxSlots: number;
  equippedGear: Array<{
    slot: EquipmentSlot;
    slotLabel: string;
    id: BackpackItemId | null;
    name: string;
    bonusLabel: string;
    tier?: 1 | 2;
    accentColor?: string;
  }>;
  derivedStats: {
    maxHp: number;
    damageReductionPct: number;
    moveSpeedPct: number;
    maxStamina: number;
    staminaRegenPct: number;
    reloadSpeedPct: number;
  };
  backpackItems: Array<{
    id: BackpackItemId;
    name: string;
    shortLabel: string;
    categoryLabel: string;
    description: string;
    quantity: number;
    maxStack: number;
    consumable: boolean;
    equipSlot?: EquipmentSlot;
    bonusLabel?: string;
    accentColor: string;
    effectLabel?: string;
  }>;
  suppressEndScreen?: boolean;
  isTutorial?: boolean;
  tutorialStep?: number;
  baseMode?: BaseModeUiSnapshot;
  raidDebrief?: RaidDebriefSummary | null;
  campaign: CampaignProgressSnapshot;
}


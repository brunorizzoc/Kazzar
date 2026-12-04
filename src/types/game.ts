import type { EnemyInstance, EnemyKind } from './enemies';
import type { InventoryState, LoadoutPreset } from './inventory';

export type GameState = 'INTRO' | 'MENU' | 'PLAYING' | 'PAUSED' | 'VICTORY' | 'GAMEOVER';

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
  ang: number;
  fireCooldown: number;
  reloadTimer: number;
  reloadDuration: number;
  muzzleFlash: number;
  phase: number;
  moving: boolean;
  inventory: InventoryState;
}

export interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  damage: number;
  fromEnemy: boolean;
  color: string;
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

export type PickupKind = 'ammo' | 'medkit';

export interface Pickup {
  id: number;
  x: number;
  y: number;
  kind: PickupKind;
  amount: number;
}

export interface BuildingObstacle {
  type: 'building';
  x: number;
  y: number;
  hw: number;
  hd: number;
  h: number;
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

export interface RockObstacle {
  type: 'rock';
  x: number;
  y: number;
  r: number;
  rot: number;
  tone: number;
  seed: number;
}

export type WorldObstacle = BuildingObstacle | CrateObstacle | TreeObstacle | RockObstacle;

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
  loadout: LoadoutPreset;
}

export interface WorldData {
  config: LevelConfig;
  gridCount: number;
  tiles: GroundTile[];
  obstacles: WorldObstacle[];
  buildings: BuildingObstacle[];
  pickups: Pickup[];
  enemies: EnemyInstance[];
  dust: DustMote[];
}

export interface HudSnapshot {
  state: GameState;
  hasActiveRun: boolean;
  levelName: string;
  sectorCode: string;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  weaponName: string;
  ammoInMag: number;
  reserveAmmo: number;
  reloading: boolean;
  reloadProgress: number;
  medkits: number;
  enemiesRemaining: number;
  enemiesTotal: number;
  sectorCleared: boolean;
  extractionProgress: number;
  elapsedSeconds: number;
  kills: number;
  muted: boolean;
}

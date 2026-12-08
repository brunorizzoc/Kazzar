export type EnemyKind =
  | 'shambler'
  | 'runner'
  | 'bloater'
  | 'sniper'
  | 'shield'
  | 'shooter'
  | 'tank'
  | 'boss_alfa'
  | 'boss_beta'
  | 'boss_omega'
  | 'boss_nemesis';

export interface EnemyPalette {
  skin: [number, number, number];
  top: [number, number, number];
  legs: [number, number, number];
  hat?: [number, number, number];
  accent?: [number, number, number];
}

export interface EnemyDef {
  kind: EnemyKind;
  label: string;
  radius: number;
  scale: number;
  maxHp: number;
  speedRange: [number, number];
  detectRadius: number;
  meleeDamage: number;
  meleeCooldown: number;
  rangedRange?: number;
  preferredRange?: number;
  fireCooldownRange?: [number, number];
  projectileSpeed?: number;
  projectileDamage?: number;
  palette: EnemyPalette;
  hasWeapon: boolean;
}

export interface EnemyInstance {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  r: number;
  sc: number;
  hp: number;
  maxHp: number;
  speed: number;
  detectRadius: number;
  alerted: boolean;
  hasGrowled: boolean;
  attackCooldown: number;
  fireCooldown: number;
  hitFlash: number;
  ang: number;
  wanderTimer: number;
  wanderAngle: number;
  wandering: boolean;
  phase: number;
  moving: boolean;
  flankSide: -1 | 1;
  flankPhase: number;
  unstuckTimer: number;
  unstuckAngle: number;
  stuckCheckX: number;
  stuckCheckY: number;
  stuckElapsed: number;
  losClear: boolean;
  isBoss?: boolean;
  isMutated?: boolean;
  bossName?: string;
  abilityCooldown?: number;
  telegraphTimer?: number;
  telegraphX?: number;
  telegraphY?: number;
  telegraphAng?: number;
  dashTimer?: number;
  dashAng?: number;
  phaseStage?: 1 | 2;
  summonTriggered?: boolean;
  snipeLockTimer?: number;
}


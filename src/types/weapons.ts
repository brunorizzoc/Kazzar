export type WeaponId = 'pistola_k9' | 'escopeta_tatica' | 'rifle_assalto' | 'sniper_tatica';

export type AmmoType = '9mm' | '12g' | '556' | '762';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  shortName: string;
  roleLabel: string;
  description: string;
  ammoType: AmmoType;
  magSize: number;
  defaultReserve: number;
  sidearmReserve: number;
  ammoPickupGain: number;
  fireInterval: number;
  reloadTime: number;
  swapTime: number;
  bulletSpeed: number;
  bulletLife: number;
  damage: number;
  spread: number;
  pellets: number;
  noiseRadius: number;
  muzzleLength: number;
  muzzleOffsetX: number;
  recoilKick: number;
  hitImpulse: number;
  color: string;
  automatic: boolean;
  statsRating: {
    damage: number;
    fireRate: number;
    range: number;
  };
}

export interface WeaponInstance {
  defId: WeaponId;
  ammoInMag: number;
  reserveAmmo: number;
}

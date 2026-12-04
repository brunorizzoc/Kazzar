export type WeaponId = 'pistola_k9' | 'escopeta_tatica' | 'rifle_assalto';

export type AmmoType = '9mm' | '12g' | '556';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  shortName: string;
  ammoType: AmmoType;
  magSize: number;
  fireInterval: number;
  reloadTime: number;
  bulletSpeed: number;
  bulletLife: number;
  damage: number;
  spread: number;
  pellets: number;
  noiseRadius: number;
  muzzleLength: number;
  color: string;
  automatic: boolean;
}

export interface WeaponInstance {
  defId: WeaponId;
  ammoInMag: number;
  reserveAmmo: number;
}

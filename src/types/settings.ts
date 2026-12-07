import type { WeaponId } from './weapons';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type FpsCap = 30 | 60 | 0; // 0 = unlimited / native VSync

export type ResolutionScale = 0.75 | 1;

export interface GameSettings {
  fpsCap: FpsCap;
  showFps: boolean;
  quality: GraphicsQuality;
  shadows: boolean;
  particles: boolean;
  bloom: boolean;
  dynamicLights: boolean;
  foliageDetail: boolean;
  resolutionScale: ResolutionScale;
  muted: boolean;
  selectedWeapon: WeaponId;
}

export const DEFAULT_SETTINGS: GameSettings = {
  fpsCap: 0,
  showFps: false,
  quality: 'medium',
  shadows: true,
  particles: true,
  bloom: false,
  dynamicLights: true,
  foliageDetail: true,
  resolutionScale: 1,
  muted: false,
  selectedWeapon: 'pistola_k9',
};

import { DEFAULT_SETTINGS, type GameSettings } from '../types/settings';
import { isTouchDevice } from './input';

const STORAGE_KEY = 'kazzar.settings.v1';

function getPlatformDefaults(): GameSettings {
  if (isTouchDevice()) {
    return {
      ...DEFAULT_SETTINGS,
      fpsCap: 60,
      quality: 'medium',
      bloom: false,
      dynamicLights: true,
      foliageDetail: true,
      resolutionScale: 0.75,
    };
  }
  return { ...DEFAULT_SETTINGS };
}

export function sanitizeSettings(raw: unknown): GameSettings {
  const defaults = getPlatformDefaults();
  if (!raw || typeof raw !== 'object') return defaults;
  const parsed = raw as Partial<GameSettings>;
  return {
    fpsCap: parsed.fpsCap === 30 || parsed.fpsCap === 60 || parsed.fpsCap === 0 ? parsed.fpsCap : defaults.fpsCap,
    showFps: typeof parsed.showFps === 'boolean' ? parsed.showFps : defaults.showFps,
    quality:
      parsed.quality === 'low' || parsed.quality === 'medium' || parsed.quality === 'high'
        ? parsed.quality
        : defaults.quality,
    shadows: typeof parsed.shadows === 'boolean' ? parsed.shadows : defaults.shadows,
    particles: typeof parsed.particles === 'boolean' ? parsed.particles : defaults.particles,
    bloom: typeof parsed.bloom === 'boolean' ? parsed.bloom : defaults.bloom,
    dynamicLights: typeof parsed.dynamicLights === 'boolean' ? parsed.dynamicLights : defaults.dynamicLights,
    foliageDetail: typeof parsed.foliageDetail === 'boolean' ? parsed.foliageDetail : defaults.foliageDetail,
    resolutionScale:
      parsed.resolutionScale === 0.75 || parsed.resolutionScale === 1
        ? parsed.resolutionScale
        : defaults.resolutionScale,
    muted: typeof parsed.muted === 'boolean' ? parsed.muted : defaults.muted,
    selectedWeapon:
      parsed.selectedWeapon === 'pistola_k9' ||
      parsed.selectedWeapon === 'escopeta_tatica' ||
      parsed.selectedWeapon === 'rifle_assalto' ||
      parsed.selectedWeapon === 'sniper_tatica'
        ? parsed.selectedWeapon
        : defaults.selectedWeapon,
  };
}

export function loadSettings(): GameSettings {
  const defaults = getPlatformDefaults();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or private mode failures
  }
}

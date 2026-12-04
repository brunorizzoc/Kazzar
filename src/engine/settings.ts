import { DEFAULT_SETTINGS, type GameSettings } from '../types/settings';

const STORAGE_KEY = 'kazzar.settings.v1';

export function loadSettings(): GameSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      fpsCap: parsed.fpsCap === 30 || parsed.fpsCap === 60 || parsed.fpsCap === 0 ? parsed.fpsCap : DEFAULT_SETTINGS.fpsCap,
      showFps: typeof parsed.showFps === 'boolean' ? parsed.showFps : DEFAULT_SETTINGS.showFps,
      quality:
        parsed.quality === 'low' || parsed.quality === 'medium' || parsed.quality === 'high'
          ? parsed.quality
          : DEFAULT_SETTINGS.quality,
      shadows: typeof parsed.shadows === 'boolean' ? parsed.shadows : DEFAULT_SETTINGS.shadows,
      particles: typeof parsed.particles === 'boolean' ? parsed.particles : DEFAULT_SETTINGS.particles,
      resolutionScale:
        parsed.resolutionScale === 0.75 || parsed.resolutionScale === 1
          ? parsed.resolutionScale
          : DEFAULT_SETTINGS.resolutionScale,
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : DEFAULT_SETTINGS.muted,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or private mode failures
  }
}

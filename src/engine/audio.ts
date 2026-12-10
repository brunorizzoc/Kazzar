import type { WeatherKind } from '../types/game';
import type { WeaponId } from '../types/weapons';
import { buildSoundBank, type SoundBank } from './audioBuffers';
import {
  createMasterChain,
  createVoicePool,
  type AudioBusName,
  type MasterChain,
  type StopLedgerEntry,
  type VoiceHandle,
  type VoicePool,
} from './audioChain';

export type SoundId =
  | 'shot'
  | 'empty'
  | 'reload'
  | 'hit'
  | 'kill'
  | 'die'
  | 'hurt'
  | 'pick'
  | 'pick_med'
  | 'growl'
  | 'boss_roar'
  | 'step'
  | 'jump'
  | 'land'
  | 'tick'
  | 'tink'
  | 'win'
  | 'lose'
  | 'efire'
  | 'explosion'
  | 'grenade'
  | 'ui';

export type SpatialFamily = 'boss' | 'explosion' | 'enemy' | 'impact' | 'step';

export interface SpatialCoords {
  x: number;
  y: number;
  family?: SpatialFamily;
  occluded?: boolean;
}

export interface PlayOptions {
  weaponId?: WeaponId;
  spatial?: SpatialCoords;
}

export interface AmbienceStateParams {
  weather: WeatherKind;
  paused: boolean;
  silent?: boolean;
  nearFireMeters: number;
  unseenEnemyMeters: number;
}

export interface AudioDiagnostics {
  unlocked: boolean;
  state: AudioContextState | 'uninitialized';
  muted: boolean;
  refusedPlays: number;
  contextRecoveries: number;
  activeVoices: number;
  played: number;
  stolen: number;
  refused: number;
  stopLedger: StopLedgerEntry[];
}

const UNITS_PER_METER = 20;
const MENU_MUSIC_STORAGE_KEY = 'kazzar.menu-music-enabled';

function loadMenuMusicEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(MENU_MUSIC_STORAGE_KEY) !== 'false';
  } catch {
    return true;
  }
}

const FAMILY_DISTANCE: Record<SpatialFamily, { refM: number; rolloff: number; maxM: number; minGain: number }> = {
  boss: { refM: 30, rolloff: 0.45, maxM: 120, minGain: 0.28 },
  explosion: { refM: 14, rolloff: 0.65, maxM: 110, minGain: 0.14 },
  enemy: { refM: 8, rolloff: 0.48, maxM: 58, minGain: 0.04 },
  step: { refM: 6, rolloff: 0.58, maxM: 34, minGain: 0 },
  impact: { refM: 6, rolloff: 0.72, maxM: 48, minGain: 0 },
};

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private chain: MasterChain | null = null;
  private pool: VoicePool | null = null;
  private bank: SoundBank | null = null;

  private muted = false;
  private unlocked = false;
  private refusedPlays = 0;
  private contextRecoveries = 0;

  // Listener state (gameplay coordinates & camera angle)
  private listenerX = 0;
  private listenerY = 0;
  private cameraAngle = 0;

  // Coprime looping ambience layers
  private ambienceGainWind: GainNode | null = null;
  private ambienceGainRain: GainNode | null = null;
  private ambienceGainFire: GainNode | null = null;
  private ambienceSources: AudioBufferSourceNode[] = [];

  private menuMusicScene: 'intro' | 'menu' | null = null;
  private activeMenuMusicScene: 'intro' | 'menu' | null = null;
  private menuMusicEnabled = loadMenuMusicEnabled();
  private menuMusicGain: GainNode | null = null;
  private menuMusicFilter: BiquadFilterNode | null = null;
  private menuMusicLead: OscillatorNode | null = null;
  private menuMusicLeadGain: GainNode | null = null;
  private menuMusicNodes: AudioNode[] = [];
  private menuMusicOscillators: OscillatorNode[] = [];
  private menuMusicSequenceTimer: number | null = null;
  private menuMusicStopTimer: number | null = null;
  private menuMusicStep = 0;

  // Ranked hit/kill confirmation channel
  private lastConfirmRank = 0;
  private lastConfirmAt = -10;
  private activeConfirmVoice: VoiceHandle | null = null;

  // Throttling / pacing state
  private shotsSinceCasing = 0;
  private lastHurtVocalAt = -10;
  private lastTinkAt = -10;
  private lastExplosionAt = -10;
  private activeReloadVoices: VoiceHandle[] = [];
  private boundVisibilityHandler: (() => void) | null = null;
  private boundGestureResume: (() => void) | null = null;

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx
          .resume()
          .then(() => {
            this.contextRecoveries++;
          })
          .catch(() => {
            this.refusedPlays++;
          });
      }
      return;
    }

    try {
      const nav = navigator as unknown as { audioSession?: { type?: string } };
      if (nav.audioSession && 'type' in nav.audioSession) {
        nav.audioSession.type = 'playback';
      }
    } catch {
      // Unsupported audioSession API
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ac = new AudioCtx();
    const isTouch =
      typeof window !== 'undefined' &&
      (window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window);

    const chain = createMasterChain(ac);
    chain.setMasterVolume(this.muted ? 0 : 0.72, 0.01);

    // Bus hierarchy balance per OpenGame mix targets
    chain.setVolume('weapons', 1.0);
    chain.setVolume('sfx', 0.76);
    chain.setVolume('ui', 0.68);
    chain.setVolume('voice', 0.66);
    chain.setVolume('ambience', 0.45);

    const pool = createVoicePool(chain, { max: isTouch ? 28 : 44, stealFadeSeconds: 0.006 });
    const bank = buildSoundBank(ac);

    this.ctx = ac;
    this.chain = chain;
    this.pool = pool;
    this.bank = bank;
    this.unlocked = true;

    this.startAmbienceBeds(ac, chain, bank);
    this.syncMenuMusic();

    if (ac.state === 'suspended') {
      void ac.resume().catch(() => {
        this.refusedPlays++;
      });
    }

    this.boundVisibilityHandler = () => {
      if (!this.ctx) return;
      if (document.visibilityState === 'visible' && this.ctx.state === 'suspended') {
        void this.ctx.resume().then(() => {
          this.contextRecoveries++;
        });
      }
    };
    this.boundGestureResume = () => {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().then(() => {
          this.contextRecoveries++;
        });
      }
    };
    document.addEventListener('visibilitychange', this.boundVisibilityHandler);
    window.addEventListener('pointerdown', this.boundGestureResume, { passive: true });
    window.addEventListener('keydown', this.boundGestureResume, { passive: true });
  }

  private startAmbienceBeds(ac: AudioContext, chain: MasterChain, bank: SoundBank): void {
    const startLoop = (buf: AudioBuffer, gainNode: GainNode, offsetSec: number) => {
      const src = ac.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(gainNode);
      src.start(ac.currentTime, offsetSec % buf.duration);
      this.ambienceSources.push(src);
    };

    const windGain = ac.createGain();
    windGain.gain.value = 0.28;
    windGain.connect(chain.input('ambience'));

    const rainGain = ac.createGain();
    rainGain.gain.value = 0.0;
    rainGain.connect(chain.input('ambience'));

    const fireGain = ac.createGain();
    fireGain.gain.value = 0.0;
    fireGain.connect(chain.input('ambience'));

    this.ambienceGainWind = windGain;
    this.ambienceGainRain = rainGain;
    this.ambienceGainFire = fireGain;

    // Two coprime wind beds & two coprime rain beds prevent audible repetition
    startLoop(bank.ambience.windA, windGain, 0);
    startLoop(bank.ambience.windB, windGain, 3.7);
    startLoop(bank.ambience.rainA, rainGain, 0);
    startLoop(bank.ambience.rainB, rainGain, 2.9);
    startLoop(bank.ambience.fire, fireGain, 0.5);
  }

  public setMenuMusic(scene: 'intro' | 'menu' | null): void {
    if (this.menuMusicScene === scene) return;
    this.menuMusicScene = scene;
    this.syncMenuMusic();
  }

  public isMenuMusicEnabled(): boolean {
    return this.menuMusicEnabled;
  }

  public toggleMenuMusic(): boolean {
    this.menuMusicEnabled = !this.menuMusicEnabled;
    try {
      window.localStorage.setItem(MENU_MUSIC_STORAGE_KEY, String(this.menuMusicEnabled));
    } catch {
      // Keep the choice for this session when storage is unavailable.
    }
    this.syncMenuMusic();
    return this.menuMusicEnabled;
  }

  private syncMenuMusic(): void {
    if (!this.ctx || !this.chain) return;

    if (this.menuMusicStopTimer !== null) {
      window.clearTimeout(this.menuMusicStopTimer);
      this.menuMusicStopTimer = null;
    }

    if (!this.menuMusicScene || !this.menuMusicEnabled) {
      if (!this.menuMusicGain) return;
      if (this.menuMusicSequenceTimer !== null) {
        window.clearTimeout(this.menuMusicSequenceTimer);
        this.menuMusicSequenceTimer = null;
      }
      this.activeMenuMusicScene = null;
      const now = this.ctx.currentTime;
      this.menuMusicGain.gain.cancelScheduledValues(now);
      this.menuMusicGain.gain.setTargetAtTime(0, now, 0.28);
      this.menuMusicStopTimer = window.setTimeout(() => {
        this.menuMusicStopTimer = null;
        if (!this.menuMusicScene) this.stopMenuMusicNodes();
      }, 1400);
      return;
    }

    if (!this.menuMusicGain) this.createMenuMusicNodes();
    if (!this.menuMusicGain) return;

    const sceneChanged = this.activeMenuMusicScene !== this.menuMusicScene;
    this.activeMenuMusicScene = this.menuMusicScene;
    const now = this.ctx.currentTime;
    this.menuMusicGain.gain.cancelScheduledValues(now);
    this.menuMusicGain.gain.setTargetAtTime(0.28, now, 0.8);
    this.menuMusicFilter?.frequency.setTargetAtTime(
      this.menuMusicScene === 'intro' ? 650 : 820,
      now,
      1.2,
    );

    if (sceneChanged) {
      if (this.menuMusicSequenceTimer !== null) {
        window.clearTimeout(this.menuMusicSequenceTimer);
      }
      this.scheduleMenuMusicNote();
    }
  }

  private createMenuMusicNodes(): void {
    const ctx = this.ctx;
    const chain = this.chain;
    if (!ctx || !chain) return;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 650;
    filter.Q.value = 0.55;

    const output = ctx.createGain();
    output.gain.value = 0;
    filter.connect(output);
    output.connect(chain.input('ambience'));
    this.menuMusicFilter = filter;
    this.menuMusicGain = output;
    this.menuMusicNodes.push(filter, output);

    const addTone = (frequency: number, level: number) => {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.value = level;
      oscillator.connect(gain);
      gain.connect(filter);
      oscillator.start();
      this.menuMusicOscillators.push(oscillator);
      this.menuMusicNodes.push(oscillator, gain);
      return { oscillator, gain };
    };

    addTone(55, 0.1);
    addTone(110, 0.18);
    addTone(130.81, 0.12);
    addTone(164.81, 0.09);
    const lead = addTone(220, 0.0001);
    this.menuMusicLead = lead.oscillator;
    this.menuMusicLeadGain = lead.gain;
  }

  private scheduleMenuMusicNote(): void {
    if (!this.ctx || !this.menuMusicLead || !this.menuMusicLeadGain || !this.menuMusicScene) return;

    const notes = [220, 196, 174.61, 164.81, 196, 220];
    const now = this.ctx.currentTime;
    this.menuMusicLead.frequency.cancelScheduledValues(now);
    this.menuMusicLead.frequency.setValueAtTime(notes[this.menuMusicStep % notes.length], now);
    this.menuMusicLeadGain.gain.cancelScheduledValues(now);
    this.menuMusicLeadGain.gain.setValueAtTime(0.0001, now);
    this.menuMusicLeadGain.gain.linearRampToValueAtTime(0.13, now + 0.12);
    this.menuMusicLeadGain.gain.setTargetAtTime(0.0001, now + 0.85, 0.35);
    this.menuMusicStep++;

    this.menuMusicSequenceTimer = window.setTimeout(
      () => this.scheduleMenuMusicNote(),
      this.menuMusicScene === 'intro' ? 2200 : 1600,
    );
  }

  private stopMenuMusicNodes(): void {
    if (this.menuMusicSequenceTimer !== null) {
      window.clearTimeout(this.menuMusicSequenceTimer);
      this.menuMusicSequenceTimer = null;
    }
    if (this.menuMusicStopTimer !== null) {
      window.clearTimeout(this.menuMusicStopTimer);
      this.menuMusicStopTimer = null;
    }
    for (const oscillator of this.menuMusicOscillators) {
      try {
        oscillator.stop();
      } catch {
        // Oscillators may already have stopped.
      }
    }
    for (const node of this.menuMusicNodes) {
      node.disconnect();
    }
    this.menuMusicOscillators = [];
    this.menuMusicNodes = [];
    this.menuMusicGain = null;
    this.menuMusicFilter = null;
    this.menuMusicLead = null;
    this.menuMusicLeadGain = null;
    this.activeMenuMusicScene = null;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.chain && this.ctx) {
      this.chain.setMasterVolume(this.muted ? 0 : 0.72, 0.02);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public updateListener(x: number, y: number, cameraAngle: number): void {
    this.listenerX = x;
    this.listenerY = y;
    this.cameraAngle = cameraAngle;
  }

  public updateAmbience(params: AmbienceStateParams): void {
    if (!this.ctx || !this.ambienceGainWind || !this.ambienceGainRain || !this.ambienceGainFire) {
      return;
    }
    const now = this.ctx.currentTime;
    const pauseMul = params.silent ? 0 : params.paused ? 0.35 : 1.0;
    // Give unseen enemies within 10m room to be heard over ambience
    const enemyDuck = params.unseenEnemyMeters <= 10 ? 0.65 : 1.0;

    let windTarget = 0.28;
    let rainTarget = 0.0;

    if (params.weather === 'heavy_rain') {
      windTarget = 0.38;
      rainTarget = 0.42;
    } else if (params.weather === 'drizzle') {
      windTarget = 0.28;
      rainTarget = 0.22;
    } else if (params.weather === 'snow') {
      windTarget = 0.34;
      rainTarget = 0.0;
    }

    const fireDist = params.nearFireMeters;
    const fireTarget = fireDist < 18 ? Math.max(0, 1 - fireDist / 18) * 0.35 : 0;

    this.ambienceGainWind.gain.setTargetAtTime(windTarget * pauseMul * enemyDuck, now, 0.25);
    this.ambienceGainRain.gain.setTargetAtTime(rainTarget * pauseMul * enemyDuck, now, 0.25);
    this.ambienceGainFire.gain.setTargetAtTime(fireTarget * pauseMul, now, 0.15);
  }

  private computeSpatialParams(spatial?: SpatialCoords): {
    gain: number;
    pan: number;
    lowpassHz: number;
  } {
    if (!spatial) {
      return { gain: 1, pan: 0, lowpassHz: 19500 };
    }
    const dx = spatial.x - this.listenerX;
    const dy = spatial.y - this.listenerY;
    const distMeters = Math.hypot(dx, dy) / UNITS_PER_METER;

    const family = spatial.family ?? 'enemy';
    const spec = FAMILY_DISTANCE[family];

    // Distance attenuation model: ref / (ref + rolloff * max(0, d - ref))
    let atten =
      distMeters <= spec.refM
        ? 1
        : spec.refM / (spec.refM + spec.rolloff * (distMeters - spec.refM));
    if (distMeters > spec.maxM) {
      atten = Math.min(atten, spec.minGain);
    } else {
      atten = Math.max(spec.minGain, atten);
    }

    // Screen-aligned right vector for the isometric camera (baseAngle = PI/4 + cameraAngle)
    const baseCamAng = Math.PI / 4 + this.cameraAngle;
    const rightX = Math.sin(baseCamAng);
    const rightY = -Math.cos(baseCamAng);
    const lateralMeters = (dx * rightX + dy * rightY) / UNITS_PER_METER;
    const pan = Math.max(-0.9, Math.min(0.9, lateralMeters / 18));

    // Air absorption lowpass + wall occlusion (-5 dB & 1100 Hz filter)
    let lowpassHz = 20000 * Math.exp(-distMeters / 110);
    if (spatial.occluded) {
      atten *= 0.52;
      lowpassHz = Math.min(lowpassHz, 1150);
    }

    return {
      gain: Math.max(0, Math.min(1, atten)),
      pan,
      lowpassHz: Math.max(420, Math.min(19500, lowpassHz)),
    };
  }

  public playShot(weaponId: WeaponId = 'pistola_k9'): void {
    if (!this.ctx || !this.pool || !this.chain || !this.bank || this.muted) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        this.refusedPlays++;
      });
    }

    const buf = this.bank.weapons[weaponId].next();
    const rateJitter = 0.975 + Math.random() * 0.05;
    const gainJitter = 0.94 + Math.random() * 0.1;

    // Player's weapon always leads the mix: protected, priority 100, capped at 2 overlapping bodies
    this.pool.play(buf, {
      bus: 'weapons',
      gain: gainJitter,
      rate: rateJitter,
      priority: 100,
      protect: true,
      tag: 'player_shot',
      maxBusVoices: 2,
    });

    // Mechanical pump/bolt follow-through & brass shell casing
    if (weaponId === 'escopeta_tatica') {
      this.pool.play(this.bank.reload.boltRack.next(), {
        bus: 'sfx',
        gain: 0.36,
        rate: 0.9 + Math.random() * 0.08,
        when: this.ctx.currentTime + 0.21,
        priority: 30,
        tag: 'pump_cycle',
      });
    } else if (weaponId === 'sniper_tatica') {
      this.pool.play(this.bank.reload.boltRack.next(), {
        bus: 'sfx',
        gain: 0.38,
        rate: 0.84 + Math.random() * 0.06,
        when: this.ctx.currentTime + 0.36,
        priority: 30,
        tag: 'bolt_cycle',
      });
    }

    this.shotsSinceCasing++;
    const casingEvery =
      weaponId === 'escopeta_tatica' || weaponId === 'sniper_tatica'
        ? 1
        : weaponId === 'rifle_assalto'
          ? 4
          : 3;
    if (this.shotsSinceCasing >= casingEvery) {
      this.shotsSinceCasing = 0;
      const casingBuf = this.bank.casings.next();
      const casingDelay =
        weaponId === 'sniper_tatica' ? 0.48 : weaponId === 'escopeta_tatica' ? 0.32 : 0.14;
      this.pool.play(casingBuf, {
        bus: 'sfx',
        gain: 0.36,
        rate: 0.94 + Math.random() * 0.12,
        when: this.ctx.currentTime + casingDelay,
        priority: 15,
        tag: 'casing',
        pan: 0.18,
      });
    }

    // Subtle transient ducking so gunfire rises cleanly above ambience & enemy groans
    this.chain.duck('ambience', 4.5, 0.1, {
      leadSeconds: 0.004,
      attackSeconds: 0.008,
      releaseSeconds: 0.32,
    });
    this.chain.duck('voice', 6.0, 0.12, {
      leadSeconds: 0.004,
      attackSeconds: 0.008,
      releaseSeconds: 0.35,
    });
  }

  public scheduleReload(weaponId: WeaponId, durationSec: number): void {
    if (!this.ctx || !this.pool || !this.bank || this.muted) return;
    this.cancelReload();

    const now = this.ctx.currentTime;
    const dur = Math.max(0.6, durationSec);
    const scheduleBeat = (buf: AudioBuffer, offsetFrac: number, gain: number, baseRate = 1.0) => {
      if (!this.pool) return;
      const handle = this.pool.play(buf, {
        bus: 'sfx',
        gain,
        rate: baseRate * (0.97 + Math.random() * 0.06),
        when: now + dur * offsetFrac,
        priority: 65,
        tag: 'reload_beat',
      });
      if (handle) this.activeReloadVoices.push(handle);
    };

    if (weaponId === 'escopeta_tatica') {
      scheduleBeat(this.bank.reload.clothSwish.next(), 0.03, 0.42, 0.95);
      scheduleBeat(this.bank.reload.shellInsert.next(), 0.16, 0.62, 0.94);
      scheduleBeat(this.bank.reload.shellInsert.next(), 0.35, 0.64, 1.0);
      scheduleBeat(this.bank.reload.shellInsert.next(), 0.54, 0.66, 1.05);
      scheduleBeat(this.bank.reload.boltRack.next(), 0.77, 0.72, 0.86);
    } else if (weaponId === 'sniper_tatica') {
      scheduleBeat(this.bank.reload.clothSwish.next(), 0.02, 0.42, 0.9);
      scheduleBeat(this.bank.reload.boltRack.next(), 0.09, 0.58, 0.82);
      scheduleBeat(this.bank.reload.magOut.next(), 0.28, 0.64, 0.86);
      scheduleBeat(this.bank.reload.magIn.next(), 0.54, 0.7, 0.88);
      scheduleBeat(this.bank.reload.boltRack.next(), 0.8, 0.74, 0.88);
    } else if (weaponId === 'pistola_k9') {
      scheduleBeat(this.bank.reload.magOut.next(), 0.08, 0.62, 1.18);
      scheduleBeat(this.bank.reload.magIn.next(), 0.46, 0.68, 1.15);
      scheduleBeat(this.bank.reload.boltRack.next(), 0.78, 0.7, 1.24);
    } else {
      scheduleBeat(this.bank.reload.clothSwish.next(), 0.02, 0.42, 1.0);
      scheduleBeat(this.bank.reload.magOut.next(), 0.11, 0.64, 0.98);
      scheduleBeat(this.bank.reload.magIn.next(), 0.47, 0.7, 1.0);
      scheduleBeat(this.bank.reload.boltRack.next(), 0.76, 0.74, 1.02);
    }
  }

  public cancelReload(): void {
    for (const h of this.activeReloadVoices) {
      h.stop(0.015, 'cancelled');
    }
    this.activeReloadVoices = [];
  }

  public playConfirm(rank: 'hit' | 'kill'): void {
    if (!this.ctx || !this.pool || !this.bank || this.muted) return;
    const now = this.ctx.currentTime;
    const numRank = rank === 'kill' ? 2 : 1;
    const minInterval = numRank === 2 ? 0.04 : 0.028;

    // Ranked confirmation channel: never let weaker hit play over an active kill, collapse same-frame hits
    if (now - this.lastConfirmAt < minInterval && numRank <= this.lastConfirmRank) {
      return;
    }

    if (this.activeConfirmVoice && numRank >= this.lastConfirmRank) {
      this.activeConfirmVoice.stop(0.012, 'channel_override');
      this.activeConfirmVoice = null;
    }

    const buf = numRank === 2 ? this.bank.kill.next() : this.bank.hit.next();
    this.lastConfirmRank = numRank;
    this.lastConfirmAt = now;
    this.activeConfirmVoice = this.pool.play(buf, {
      bus: 'ui',
      gain: numRank === 2 ? 0.72 : 0.54,
      rate: 0.97 + Math.random() * 0.06,
      priority: 95,
      protect: true,
      tag: numRank === 2 ? 'confirm_kill' : 'confirm_hit',
    });
  }

  public play(id: SoundId, opts: PlayOptions = {}): void {
    if (!this.ctx || !this.pool || !this.chain || !this.bank || this.muted) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        this.refusedPlays++;
      });
    }

    const now = this.ctx.currentTime;

    if (id === 'shot') {
      this.playShot(opts.weaponId ?? 'pistola_k9');
      return;
    }
    if (id === 'hit') {
      this.playConfirm('hit');
      return;
    }
    if (id === 'kill') {
      this.playConfirm('kill');
      return;
    }
    if (id === 'reload') {
      this.scheduleReload(opts.weaponId ?? 'pistola_k9', 1.3);
      return;
    }

    const sp = this.computeSpatialParams(opts.spatial);
    if (opts.spatial && sp.gain <= 0.02) return;

    const rateJitter = 0.965 + Math.random() * 0.07;

    const playBuf = (
      buf: AudioBuffer,
      bus: AudioBusName,
      baseGain: number,
      priority: number,
      protect = false,
      tag: string = id,
      maxBusVoices?: number,
    ) => {
      if (!this.pool) return;
      this.pool.play(buf, {
        bus,
        gain: baseGain * sp.gain,
        rate: rateJitter,
        priority,
        protect,
        tag,
        pan: sp.pan,
        lowpassHz: sp.lowpassHz,
        maxBusVoices,
      });
    };

    switch (id) {
      case 'empty':
        playBuf(this.bank.empty, 'weapons', 0.45, 90, true, 'empty');
        break;
      case 'step':
        playBuf(
          this.bank.step.next(),
          'sfx',
          opts.spatial ? 0.42 : 0.48,
          opts.spatial ? 22 : 40,
          false,
          'step',
        );
        break;
      case 'jump':
        playBuf(this.bank.jump.next(), 'sfx', 0.52, 48, false, 'jump');
        break;
      case 'land':
        playBuf(this.bank.land.next(), 'sfx', 0.56, 48, false, 'land');
        break;
      case 'tink':
        if (now - this.lastTinkAt < 0.045) return;
        this.lastTinkAt = now;
        playBuf(this.bank.tink.next(), 'sfx', 0.44, 28, false, 'tink');
        break;
      case 'explosion':
        if (now - this.lastExplosionAt < 0.045) return;
        this.lastExplosionAt = now;
        playBuf(this.bank.explosion.next(), 'sfx', 0.95, 85, true, 'explosion');
        // Lead-preserving concussion duck: let the blast transient hit first (0.12s lead)
        this.chain.duck('ambience', 8.0, 0.35, { leadSeconds: 0.12 });
        this.chain.duck('voice', 6.5, 0.35, { leadSeconds: 0.12 });
        break;
      case 'grenade':
        playBuf(this.bank.grenadeThrow.next(), 'sfx', 0.56, 55, false, 'grenade');
        break;
      case 'efire':
        // Enemy shots sit >= 6 dB under player weapons
        playBuf(this.bank.efire.next(), 'sfx', 0.54, 36, false, 'efire');
        break;
      case 'growl':
        // Cap concurrent enemy voices at 5 so hordes never overwhelm gunfire
        playBuf(this.bank.growl.next(), 'voice', 0.62, 14, false, 'enemy_growl', 5);
        break;
      case 'boss_roar':
        playBuf(this.bank.bossRoar.next(), 'voice', 0.92, 75, false, 'boss_roar', 5);
        this.chain.duck('ambience', 6.0, 0.45, { leadSeconds: 0.08 });
        break;
      case 'die':
        playBuf(this.bank.die.next(), 'voice', 0.58, 18, false, 'enemy_die', 5);
        break;
      case 'hurt':
        // Keep player body vocals rare & brief (min 450 ms gap)
        if (now - this.lastHurtVocalAt < 0.45) return;
        this.lastHurtVocalAt = now;
        playBuf(this.bank.hurt.next(), 'sfx', 0.68, 72, false, 'player_hurt');
        break;
      case 'pick':
        playBuf(this.bank.pickAmmo.next(), 'ui', 0.58, 65, false, 'pick_ammo');
        break;
      case 'pick_med':
        playBuf(this.bank.pickMed.next(), 'ui', 0.62, 65, false, 'pick_med');
        break;
      case 'tick':
        playBuf(this.bank.tick, 'ui', 0.42, 70, false, 'tick');
        break;
      case 'ui':
        playBuf(this.bank.ui, 'ui', 0.42, 90, true, 'ui');
        break;
      case 'win':
        playBuf(this.bank.win, 'ui', 0.72, 100, true, 'win');
        this.chain.duck('ambience', 7.0, 0.6, { leadSeconds: 0.08 });
        break;
      case 'lose':
        playBuf(this.bank.lose, 'ui', 0.75, 100, true, 'lose');
        this.chain.duck('ambience', 8.0, 0.8, { leadSeconds: 0.08 });
        break;
    }
  }

  public getDiagnostics(): AudioDiagnostics {
    const pStats = this.pool?.stats;
    return {
      unlocked: this.unlocked,
      state: this.ctx ? this.ctx.state : 'uninitialized',
      muted: this.muted,
      refusedPlays: this.refusedPlays,
      contextRecoveries: this.contextRecoveries,
      activeVoices: this.pool?.active ?? 0,
      played: pStats?.played ?? 0,
      stolen: pStats?.stolen ?? 0,
      refused: pStats?.refused ?? 0,
      stopLedger: pStats ? [...pStats.stopLedger] : [],
    };
  }

  public destroy(): void {
    this.cancelReload();
    this.menuMusicScene = null;
    this.stopMenuMusicNodes();
    this.pool?.stopAll();
    for (const src of this.ambienceSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore
      }
    }
    this.ambienceSources = [];
    this.chain?.dispose();
    if (this.boundVisibilityHandler) {
      document.removeEventListener('visibilitychange', this.boundVisibilityHandler);
    }
    if (this.boundGestureResume) {
      window.removeEventListener('pointerdown', this.boundGestureResume);
      window.removeEventListener('keydown', this.boundGestureResume);
    }
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    this.chain = null;
    this.pool = null;
    this.bank = null;
  }
}

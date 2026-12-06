export type AudioBusName = 'weapons' | 'sfx' | 'ambience' | 'voice' | 'ui';

export interface CompressorSpec {
  threshold: number;
  knee: number;
  ratio: number;
  attack: number;
  release: number;
}

export interface ClipSpec {
  knee: number;
  ceiling: number;
}

export interface DuckSpec {
  leadSeconds: number;
  attackSeconds: number;
  releaseSeconds: number;
}

export interface ChainConfig {
  buses: readonly AudioBusName[];
  glue: CompressorSpec;
  makeupDb: number;
  limiter: CompressorSpec;
  weaponsLimiter: CompressorSpec;
  voiceCompressor: CompressorSpec;
  clip: ClipSpec;
  duck: DuckSpec;
}

export const CHAIN_DEFAULTS: ChainConfig = {
  buses: ['weapons', 'sfx', 'ambience', 'voice', 'ui'] as const,
  glue: { threshold: -15, knee: 14, ratio: 4, attack: 0.006, release: 0.18 },
  makeupDb: 1.94,
  limiter: { threshold: -1.2, knee: 0, ratio: 20, attack: 0.001, release: 0.06 },
  weaponsLimiter: { threshold: -7, knee: 0, ratio: 20, attack: 0.001, release: 0.09 },
  voiceCompressor: { threshold: -10, knee: 4, ratio: 3.5, attack: 0.008, release: 0.14 },
  clip: { knee: 0.6, ceiling: 0.97 },
  duck: { leadSeconds: 0.12, attackSeconds: 0.06, releaseSeconds: 0.35 },
};

export const dbToGain = (db: number): number => Math.pow(10, db / 20);

/**
 * Unity below `knee`, then a tanh shoulder that approaches `ceiling` and never passes
 * it. Continuous in value and slope at the knee, so it adds no click of its own.
 */
export function softClipCurve(
  spec: ClipSpec = CHAIN_DEFAULTS.clip,
  samples = 4097,
): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const span = spec.ceiling - spec.knee;
  for (let i = 0; i < samples; i++) {
    const x = (i / (samples - 1)) * 2 - 1;
    const a = Math.abs(x);
    const y = a <= spec.knee ? a : spec.knee + span * Math.tanh((a - spec.knee) / span);
    curve[i] = Math.sign(x) * y;
  }
  return curve;
}

function setCompressor(node: DynamicsCompressorNode, spec: CompressorSpec): void {
  node.threshold.value = spec.threshold;
  node.knee.value = spec.knee;
  node.ratio.value = spec.ratio;
  node.attack.value = spec.attack;
  node.release.value = spec.release;
}

export interface MasterChain {
  ctx: AudioContext;
  master: GainNode;
  glue: DynamicsCompressorNode;
  makeup: GainNode;
  limiter: DynamicsCompressorNode;
  weaponsLimiter: DynamicsCompressorNode;
  voiceCompressor: DynamicsCompressorNode;
  clip: WaveShaperNode;
  buses: Record<AudioBusName, GainNode>;
  ducks: Record<AudioBusName, GainNode>;
  input(name: AudioBusName): GainNode;
  setMasterVolume(value: number, timeConstant?: number): void;
  setVolume(name: AudioBusName, value: number): void;
  duck(
    name: AudioBusName,
    db: number,
    holdSeconds: number,
    opts?: Partial<DuckSpec>,
  ): void;
  dispose(): void;
}

/**
 * OpenGame master chain:
 *   bus volume -> bus duck -> (optional bus dynamics) -> master -> glue -> makeup -> limiter -> soft clip -> destination
 * Volume and ducking live on separate gains so they never fight.
 * Make-up gain sits BEFORE the limiter so the limiter's threshold is the real ceiling.
 */
export function createMasterChain(
  ctx: AudioContext,
  options: Partial<ChainConfig> = {},
): MasterChain {
  const config: ChainConfig = { ...CHAIN_DEFAULTS, ...options };

  const master = ctx.createGain();
  const glue = ctx.createDynamicsCompressor();
  setCompressor(glue, config.glue);

  const makeup = ctx.createGain();
  makeup.gain.value = dbToGain(config.makeupDb);

  const limiter = ctx.createDynamicsCompressor();
  setCompressor(limiter, config.limiter);

  const weaponsLimiter = ctx.createDynamicsCompressor();
  setCompressor(weaponsLimiter, config.weaponsLimiter);

  const voiceCompressor = ctx.createDynamicsCompressor();
  setCompressor(voiceCompressor, config.voiceCompressor);

  const clip = ctx.createWaveShaper();
  clip.curve = softClipCurve(config.clip);
  clip.oversample = '4x';

  master.connect(glue);
  glue.connect(makeup);
  makeup.connect(limiter);
  limiter.connect(clip);
  clip.connect(ctx.destination);

  const buses = {} as Record<AudioBusName, GainNode>;
  const ducks = {} as Record<AudioBusName, GainNode>;
  const duckUntil = {} as Record<AudioBusName, number>;

  for (const name of config.buses) {
    const volume = ctx.createGain();
    const duck = ctx.createGain();
    volume.connect(duck);
    if (name === 'weapons') {
      duck.connect(weaponsLimiter);
      weaponsLimiter.connect(master);
    } else if (name === 'voice') {
      duck.connect(voiceCompressor);
      voiceCompressor.connect(master);
    } else {
      duck.connect(master);
    }
    buses[name] = volume;
    ducks[name] = duck;
    duckUntil[name] = 0;
  }

  const bus = (name: AudioBusName): GainNode => buses[name];

  return {
    ctx,
    master,
    glue,
    makeup,
    limiter,
    weaponsLimiter,
    voiceCompressor,
    clip,
    buses,
    ducks,
    input: bus,
    setMasterVolume(value: number, timeConstant = 0.02) {
      master.gain.setTargetAtTime(Math.max(0, value), ctx.currentTime, timeConstant);
    },
    setVolume(name: AudioBusName, value: number) {
      bus(name).gain.setTargetAtTime(Math.max(0, value), ctx.currentTime, 0.015);
    },
    duck(name: AudioBusName, db: number, holdSeconds: number, opts?: Partial<DuckSpec>) {
      if (name === 'weapons') return; // Weapons are never ducked
      const leadSeconds = opts?.leadSeconds ?? config.duck.leadSeconds;
      const attackSeconds = opts?.attackSeconds ?? config.duck.attackSeconds;
      const releaseSeconds = opts?.releaseSeconds ?? config.duck.releaseSeconds;

      const gain = ducks[name].gain;
      const now = ctx.currentTime;
      const start = now + leadSeconds;
      const low = dbToGain(-Math.abs(db));
      const until = start + attackSeconds + holdSeconds;

      if (duckUntil[name] > now && gain.value < low && until <= duckUntil[name]) {
        return; // Deeper duck already active
      }

      gain.cancelScheduledValues(now);
      gain.setValueAtTime(gain.value, now);
      gain.setValueAtTime(gain.value, start);
      gain.linearRampToValueAtTime(low, start + attackSeconds);
      gain.setValueAtTime(low, until);
      gain.linearRampToValueAtTime(1, until + releaseSeconds);
      duckUntil[name] = until + releaseSeconds;
    },
    dispose() {
      const nodes: AudioNode[] = [
        master,
        glue,
        makeup,
        limiter,
        weaponsLimiter,
        voiceCompressor,
        clip,
        ...Object.values(buses),
        ...Object.values(ducks),
      ];
      for (const n of nodes) {
        try {
          n.disconnect();
        } catch {
          // ignore
        }
      }
    },
  };
}

export interface StopLedgerEntry {
  t: number;
  bus: AudioBusName;
  tag: string;
  reason: 'stolen' | 'channel_override' | 'cancelled' | 'refused' | 'cap_voice';
}

export interface VoiceHandle {
  stop: (fadeSec?: number, reason?: StopLedgerEntry['reason']) => void;
  tag: string;
  bus: AudioBusName;
  until: number;
}

interface InternalVoice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  extras: AudioNode[];
  bus: AudioBusName;
  tag: string;
  priority: number;
  protect: boolean;
  released: boolean;
  until: number;
}

export interface PlayVoiceOptions {
  bus?: AudioBusName;
  gain?: number;
  rate?: number;
  when?: number;
  priority?: number;
  protect?: boolean;
  tag?: string;
  pan?: number;
  lowpassHz?: number;
  highpassHz?: number;
  maxBusVoices?: number;
}

export interface VoicePool {
  stats: {
    played: number;
    stolen: number;
    refused: number;
    stopLedger: StopLedgerEntry[];
  };
  readonly active: number;
  activeCountForTag(tagPrefix: string): number;
  play(buffer: AudioBuffer, opts?: PlayVoiceOptions): VoiceHandle | null;
  stopByTag(tagPrefix: string, fadeSec?: number, reason?: StopLedgerEntry['reason']): void;
  stopAll(): void;
}

/**
 * Bounded voice pool based on OpenGame's `createVoicePool`.
 * Reclaims voices by scheduled `until` time (not `onended`), protects player shots & UI,
 * steals the quietest unprotected voice with a 6ms fade, and tracks a stop ledger.
 */
export function createVoicePool(
  chain: MasterChain,
  { max = 44, stealFadeSeconds = 0.006 } = {},
): VoicePool {
  const ctx = chain.ctx;
  const voices = new Set<InternalVoice>();
  const stats = {
    played: 0,
    stolen: 0,
    refused: 0,
    stopLedger: [] as StopLedgerEntry[],
  };

  function recordStop(bus: AudioBusName, tag: string, reason: StopLedgerEntry['reason']): void {
    stats.stopLedger.push({ t: ctx.currentTime, bus, tag, reason });
    if (stats.stopLedger.length > 64) {
      stats.stopLedger.shift();
    }
  }

  function release(
    voice: InternalVoice,
    at: number,
    fade = stealFadeSeconds,
    reason?: StopLedgerEntry['reason'],
  ): void {
    if (voice.released) return;
    voice.released = true;
    if (reason) recordStop(voice.bus, voice.tag, reason);

    const g = voice.gain.gain;
    g.cancelScheduledValues(at);
    g.setValueAtTime(g.value, at);
    g.linearRampToValueAtTime(0, at + fade);
    try {
      voice.source.stop(at + fade + 0.002);
    } catch {
      // already stopped
    }
    voice.until = at + fade + 0.004;
  }

  function reap(now: number): void {
    for (const voice of voices) {
      if (voice.until > 0 && voice.until <= now) {
        voices.delete(voice);
        try {
          voice.gain.disconnect();
          for (const extra of voice.extras) extra.disconnect();
        } catch {
          // ignore
        }
      }
    }
  }

  const heard = (voice: InternalVoice): number =>
    voice.gain.gain.value * chain.input(voice.bus).gain.value;

  return {
    stats,
    get active() {
      reap(ctx.currentTime);
      return [...voices].filter((v) => !v.released).length;
    },
    activeCountForTag(tagPrefix: string) {
      reap(ctx.currentTime);
      let count = 0;
      for (const v of voices) {
        if (!v.released && v.tag.startsWith(tagPrefix)) count++;
      }
      return count;
    },
    play(buffer: AudioBuffer, opts: PlayVoiceOptions = {}) {
      const {
        bus = 'sfx',
        gain = 1,
        rate = 1,
        when = 0,
        priority = 0,
        protect = false,
        tag = 'sfx',
        pan,
        lowpassHz,
        highpassHz,
        maxBusVoices,
      } = opts;

      const now = ctx.currentTime;
      reap(now);
      const live = [...voices].filter((v) => !v.released);

      // Per-bus concurrency cap (e.g., max 5 enemy voices or max 2 overlapping auto shot bodies)
      if (maxBusVoices && maxBusVoices > 0) {
        const busVoices = live.filter((v) => v.bus === bus && (!tag || v.tag === tag || bus === 'voice'));
        if (busVoices.length >= maxBusVoices) {
          const quietestBus = busVoices.reduce((a, b) => (heard(b) < heard(a) ? b : a));
          release(quietestBus, now, stealFadeSeconds, bus === 'voice' ? 'cap_voice' : 'stolen');
          stats.stolen++;
        }
      }

      const activeLive = [...voices].filter((v) => !v.released);
      let stoleNow = false;
      if (activeLive.length >= max) {
        const candidates = activeLive.filter(
          (v) => !v.protect && (v.priority <= priority || protect),
        );
        const pool = candidates.length
          ? candidates
          : protect
            ? activeLive.filter((v) => v.priority <= priority)
            : [];
        if (!pool.length) {
          stats.refused++;
          recordStop(bus, tag, 'refused');
          return null;
        }
        const quietest = pool.reduce((a, b) => (heard(b) < heard(a) ? b : a));
        release(quietest, now, stealFadeSeconds, 'stolen');
        stats.stolen++;
        stoleNow = true;
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = Math.max(0.25, Math.min(2.5, rate));

      const amp = ctx.createGain();
      const start = Math.max(now, when);
      const actualStart = stoleNow ? Math.max(start, now + stealFadeSeconds) : start;
      amp.gain.setValueAtTime(Math.max(0, gain), actualStart);

      const extras: AudioNode[] = [];
      let tail: AudioNode = source;

      if (highpassHz && highpassHz > 20) {
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(highpassHz, actualStart);
        tail.connect(hp);
        tail = hp;
        extras.push(hp);
      }

      if (lowpassHz && lowpassHz < 19500) {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(Math.max(120, lowpassHz), actualStart);
        tail.connect(lp);
        tail = lp;
        extras.push(lp);
      }

      if (pan !== undefined && Math.abs(pan) > 0.01 && typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(Math.max(-0.95, Math.min(0.95, pan)), actualStart);
        tail.connect(panner);
        tail = panner;
        extras.push(panner);
      }

      tail.connect(amp);
      amp.connect(chain.input(bus));

      const duration = buffer.duration / Math.max(rate, 1e-3);
      const voice: InternalVoice = {
        source,
        gain: amp,
        extras,
        bus,
        tag,
        priority,
        protect,
        released: false,
        until: actualStart + duration,
      };

      source.start(actualStart);
      voices.add(voice);
      stats.played++;

      return {
        tag,
        bus,
        until: voice.until,
        stop: (fadeSec = stealFadeSeconds, reason = 'cancelled') =>
          release(voice, ctx.currentTime, fadeSec, reason),
      };
    },
    stopByTag(tagPrefix: string, fadeSec = stealFadeSeconds, reason = 'cancelled') {
      const now = ctx.currentTime;
      for (const v of voices) {
        if (!v.released && v.tag.startsWith(tagPrefix)) {
          release(v, now, fadeSec, reason);
        }
      }
    },
    stopAll() {
      const now = ctx.currentTime;
      for (const v of voices) {
        if (!v.released) release(v, now, stealFadeSeconds, 'cancelled');
      }
    },
  };
}

/**
 * Shuffled bag ensuring frequent sound takes never play the same variation twice in a row.
 */
export class ShuffleBag<T> {
  private items: T[];
  private bag: T[] = [];
  private lastItem: T | null = null;

  constructor(items: T[]) {
    this.items = [...items];
  }

  public next(): T {
    if (this.items.length === 0) {
      throw new Error('ShuffleBag cannot be empty');
    }
    if (this.items.length === 1) {
      return this.items[0];
    }
    if (this.bag.length === 0) {
      this.bag = [...this.items];
      for (let i = this.bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]];
      }
      if (this.lastItem !== null && this.bag[this.bag.length - 1] === this.lastItem) {
        [this.bag[0], this.bag[this.bag.length - 1]] = [
          this.bag[this.bag.length - 1],
          this.bag[0],
        ];
      }
    }
    const picked = this.bag.pop() as T;
    this.lastItem = picked;
    return picked;
  }
}

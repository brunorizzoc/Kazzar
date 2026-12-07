import { ShuffleBag } from './audioChain';
import type { WeaponId } from '../types/weapons';

export interface SoundBank {
  weapons: Record<WeaponId, ShuffleBag<AudioBuffer>>;
  casings: ShuffleBag<AudioBuffer>;
  reload: {
    magOut: ShuffleBag<AudioBuffer>;
    magIn: ShuffleBag<AudioBuffer>;
    boltRack: ShuffleBag<AudioBuffer>;
    shellInsert: ShuffleBag<AudioBuffer>;
    clothSwish: ShuffleBag<AudioBuffer>;
  };
  hit: ShuffleBag<AudioBuffer>;
  kill: ShuffleBag<AudioBuffer>;
  step: ShuffleBag<AudioBuffer>;
  jump: ShuffleBag<AudioBuffer>;
  land: ShuffleBag<AudioBuffer>;
  tink: ShuffleBag<AudioBuffer>;
  explosion: ShuffleBag<AudioBuffer>;
  efire: ShuffleBag<AudioBuffer>;
  growl: ShuffleBag<AudioBuffer>;
  bossRoar: ShuffleBag<AudioBuffer>;
  die: ShuffleBag<AudioBuffer>;
  hurt: ShuffleBag<AudioBuffer>;
  pickAmmo: ShuffleBag<AudioBuffer>;
  pickMed: ShuffleBag<AudioBuffer>;
  grenadeThrow: ShuffleBag<AudioBuffer>;
  empty: AudioBuffer;
  tick: AudioBuffer;
  ui: AudioBuffer;
  win: AudioBuffer;
  lose: AudioBuffer;
  ambience: {
    windA: AudioBuffer;
    windB: AudioBuffer;
    rainA: AudioBuffer;
    rainB: AudioBuffer;
    fire: AudioBuffer;
  };
}

function seededRandom(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createBuffer(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const length = Math.max(64, Math.floor(seconds * sr));
  return ctx.createBuffer(1, length, sr);
}

/**
 * DC removal + micro edge fade + peak normalization so no buffer clicks or clips.
 */
function finalizeBuffer(buf: AudioBuffer, targetPeak: number, fadeInSec = 0.001, fadeOutSec = 0.012): AudioBuffer {
  const data = buf.getChannelData(0);
  const sr = buf.sampleRate;
  let mean = 0;
  for (let i = 0; i < data.length; i++) mean += data[i];
  mean /= data.length;

  let peak = 0;
  for (let i = 0; i < data.length; i++) {
    const v = data[i] - mean;
    data[i] = v;
    const a = Math.abs(v);
    if (a > peak) peak = a;
  }

  const fadeInSamples = Math.min(data.length >> 2, Math.max(1, Math.floor(fadeInSec * sr)));
  for (let i = 0; i < fadeInSamples; i++) {
    data[i] *= i / fadeInSamples;
  }

  const fadeOutSamples = Math.min(data.length >> 1, Math.max(1, Math.floor(fadeOutSec * sr)));
  for (let i = 0; i < fadeOutSamples; i++) {
    const idx = data.length - 1 - i;
    data[idx] *= i / fadeOutSamples;
  }

  if (peak > 1e-6) {
    const scale = Math.min(0.89, targetPeak) / peak;
    for (let i = 0; i < data.length; i++) {
      data[i] *= scale;
    }
  }
  return buf;
}

/**
 * Folded seamless loop buffer (cross-fades end over start so autocorrelation stays low).
 */
function makeSeamlessLoop(
  ctx: BaseAudioContext,
  durationSec: number,
  seed: number,
  fillFn: (t: number, i: number, total: number, rng: () => number) => number,
  targetPeak: number,
): AudioBuffer {
  const sr = ctx.sampleRate;
  const length = Math.floor(durationSec * sr);
  const overlap = Math.floor(0.85 * sr);
  const raw = new Float32Array(length + overlap);
  const rng = seededRandom(seed);

  for (let i = 0; i < raw.length; i++) {
    raw[i] = fillFn(i / sr, i, raw.length, rng);
  }

  const buf = ctx.createBuffer(1, length, sr);
  const out = buf.getChannelData(0);
  for (let i = 0; i < length; i++) {
    if (i < overlap) {
      const alpha = i / overlap;
      const tail = raw[length + i];
      out[i] = raw[i] * Math.sin(alpha * Math.PI * 0.5) + tail * Math.cos(alpha * Math.PI * 0.5);
    } else {
      out[i] = raw[i];
    }
  }

  // Normalize cleanly without fading edges to zero (seamless loop)
  let mean = 0;
  for (let i = 0; i < length; i++) mean += out[i];
  mean /= length;
  let peak = 0;
  for (let i = 0; i < length; i++) {
    out[i] -= mean;
    const a = Math.abs(out[i]);
    if (a > peak) peak = a;
  }
  if (peak > 1e-6) {
    const scale = targetPeak / peak;
    for (let i = 0; i < length; i++) out[i] *= scale;
  }
  return buf;
}

function makeGunshotTake(
  ctx: BaseAudioContext,
  weaponId: WeaponId,
  variantIdx: number,
): AudioBuffer {
  const rng = seededRandom(101 + variantIdx * 37 + weaponId.length * 13);
  const dur =
    weaponId === 'sniper_tatica'
      ? 0.64
      : weaponId === 'escopeta_tatica'
        ? 0.58
        : weaponId === 'rifle_assalto'
          ? 0.44
          : 0.38;
  const buf = createBuffer(ctx, dur);
  const d = buf.getChannelData(0);
  const sr = ctx.sampleRate;

  const thumpStart =
    weaponId === 'sniper_tatica'
      ? 138
      : weaponId === 'escopeta_tatica'
        ? 128
        : weaponId === 'rifle_assalto'
          ? 152
          : 172;
  const thumpEnd = weaponId === 'sniper_tatica' ? 38 : weaponId === 'escopeta_tatica' ? 44 : 52;
  const thumpDecay = weaponId === 'sniper_tatica' ? 12 : weaponId === 'escopeta_tatica' ? 14 : 22;
  const bodyDecay =
    weaponId === 'sniper_tatica'
      ? 9.5
      : weaponId === 'escopeta_tatica'
        ? 11
        : weaponId === 'rifle_assalto'
          ? 17
          : 19;
  const tailDecay = weaponId === 'sniper_tatica' ? 5.5 : weaponId === 'escopeta_tatica' ? 6.5 : 8.5;
  const targetPeak =
    weaponId === 'sniper_tatica'
      ? 0.9
      : weaponId === 'escopeta_tatica'
        ? 0.88
        : weaponId === 'rifle_assalto'
          ? 0.83
          : 0.78;

  // State-variable lowpass filter coefficients for shaped noise body/tail
  let lp1 = 0;
  let lp2 = 0;
  let phase = 0;

  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const n = rng() * 2 - 1;

    // 1. ~1.5 ms supersonic snap transient (gives immediate punch without harshness)
    const crackEnv = Math.exp(-t * 420) * (1 - Math.exp(-t * 2400));

    // 2. Low-end chest thump with 2nd & 3rd harmonics (survives laptop/mobile speakers)
    const f = thumpEnd + (thumpStart - thumpEnd) * Math.exp(-t * 36);
    phase += (2 * Math.PI * f) / sr;
    const rawOsc = Math.sin(phase) + 0.36 * Math.sin(phase * 2.0) + 0.14 * Math.sin(phase * 3.0);
    const thump = Math.tanh(rawOsc * 1.4) * Math.exp(-t * thumpDecay);

    // 3. Sweeping propellant noise body (starts bright ~4.2kHz, rapidly settles warm ~380Hz)
    const cutoff = Math.min(0.45, (320 + 3800 * Math.exp(-t * 28)) / sr);
    lp1 += cutoff * (n - lp1);
    const bodyEnv = Math.exp(-t * bodyDecay) * (1 - Math.exp(-t * 1600));

    // 4. Outdoor acoustic reflection tail (-40 dB over ~0.36-0.55s)
    const tailCut = Math.min(0.35, (240 + 750 * Math.exp(-t * 5)) / sr);
    lp2 += tailCut * (n - lp2);
    const tailEnv = Math.exp(-t * tailDecay) * Math.min(1, t / 0.015);

    const shotMix =
      crackEnv * (weaponId === 'sniper_tatica' ? 1.08 : 0.95) * (n * 0.6 + 0.4) +
      thump * (weaponId === 'escopeta_tatica' || weaponId === 'sniper_tatica' ? 0.85 : 0.62) +
      lp1 * bodyEnv * 1.15 +
      lp2 * tailEnv * (weaponId === 'sniper_tatica' ? 0.42 : 0.28);

    d[i] = Math.tanh(shotMix * 1.2);
  }

  return finalizeBuffer(buf, targetPeak, 0.0005, 0.035);
}

function makeCasingTake(ctx: BaseAudioContext, variantIdx: number): AudioBuffer {
  const rng = seededRandom(501 + variantIdx * 19);
  const buf = createBuffer(ctx, 0.14);
  const d = buf.getChannelData(0);
  const sr = ctx.sampleRate;
  const f1 = 3150 + rng() * 480;
  const f2 = f1 * (1.42 + rng() * 0.12);

  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    // Two tiny bounces (at 0s and ~0.055s)
    const b1 = Math.exp(-t * 62);
    const b2 = t > 0.055 ? 0.45 * Math.exp(-(t - 0.055) * 75) : 0;
    const env = b1 + b2;
    const tone =
      Math.sin(2 * Math.PI * f1 * t) * 0.6 + Math.sin(2 * Math.PI * f2 * t) * 0.4;
    d[i] = tone * env;
  }
  return finalizeBuffer(buf, 0.16, 0.001, 0.02);
}

function makeReloadBeat(
  ctx: BaseAudioContext,
  kind: 'magOut' | 'magIn' | 'boltRack' | 'shellInsert' | 'clothSwish',
  variantIdx: number,
): AudioBuffer {
  const rng = seededRandom(800 + variantIdx * 29 + kind.length * 17);
  const dur =
    kind === 'boltRack' ? 0.17 : kind === 'clothSwish' ? 0.16 : kind === 'magIn' ? 0.14 : 0.11;
  const buf = createBuffer(ctx, dur);
  const d = buf.getChannelData(0);
  const sr = ctx.sampleRate;

  let lp = 0;
  let hpPrev = 0;
  let hpOut = 0;

  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const n = rng() * 2 - 1;
    // Bandpass noise helper
    lp += 0.22 * (n - lp);
    hpOut = 0.85 * (hpOut + lp - hpPrev);
    hpPrev = lp;

    if (kind === 'magOut') {
      const click = Math.sin(2 * Math.PI * 1450 * t) * Math.exp(-t * 95);
      const slide = hpOut * Math.exp(-t * 22) * Math.min(1, t / 0.01);
      d[i] = click * 0.45 + slide * 0.7;
    } else if (kind === 'magIn') {
      // Positive two-stage click-clack seat
      const thud = Math.sin(2 * Math.PI * (240 + 120 * Math.exp(-t * 40)) * t) * Math.exp(-t * 36);
      const lockT = Math.max(0, t - 0.032);
      const lock = t > 0.032 ? Math.sin(2 * Math.PI * 1950 * lockT) * Math.exp(-lockT * 88) : 0;
      d[i] = thud * 0.65 + lock * 0.45 + hpOut * Math.exp(-t * 34) * 0.4;
    } else if (kind === 'boltRack') {
      // Crisp steel slide back & snap forward
      const pullEnv = Math.exp(-t * 28);
      const snapT = Math.max(0, t - 0.072);
      const snapEnv = t > 0.072 ? Math.exp(-snapT * 42) : 0;
      const metal =
        Math.sin(2 * Math.PI * 980 * t) * pullEnv * 0.28 +
        Math.sin(2 * Math.PI * 420 * snapT) * snapEnv * 0.55 +
        Math.sin(2 * Math.PI * 1720 * snapT) * snapEnv * 0.3;
      d[i] = metal + hpOut * (pullEnv * 0.45 + snapEnv * 0.65);
    } else if (kind === 'shellInsert') {
      const click = Math.sin(2 * Math.PI * (820 + variantIdx * 45) * t) * Math.exp(-t * 58);
      const spring = Math.sin(2 * Math.PI * 1620 * t) * Math.exp(-t * 90);
      d[i] = click * 0.55 + spring * 0.3 + hpOut * Math.exp(-t * 45) * 0.4;
    } else {
      // clothSwish: soft mid-band brush
      const env = Math.sin(Math.min(1, t / dur) * Math.PI);
      d[i] = lp * env;
    }
  }

  // Keep reload peaks restrained so player gunshots always lead by 7-10+ LU
  const peak = kind === 'boltRack' ? 0.34 : kind === 'clothSwish' ? 0.16 : 0.28;
  return finalizeBuffer(buf, peak, 0.002, 0.015);
}

function makeHitOrKillTake(
  ctx: BaseAudioContext,
  isKill: boolean,
  variantIdx: number,
): AudioBuffer {
  const rng = seededRandom(1200 + variantIdx * 31 + (isKill ? 97 : 0));
  const dur = isKill ? 0.19 : 0.095;
  const buf = createBuffer(ctx, dur);
  const d = buf.getChannelData(0);
  const sr = ctx.sampleRate;
  let lp = 0;

  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const n = rng() * 2 - 1;
    lp += 0.18 * (n - lp);

    if (isKill) {
      // Decisive low-mid confirmation punch + dark metallic kill chime (no harsh whistle)
      const thump = Math.sin(2 * Math.PI * (145 * Math.exp(-t * 16) + 55) * t) * Math.exp(-t * 18);
      const ping =
        (Math.sin(2 * Math.PI * 660 * t) * 0.5 + Math.sin(2 * Math.PI * 990 * t) * 0.3) *
        Math.exp(-t * 22);
      d[i] = thump * 0.72 + ping * 0.38 + lp * Math.exp(-t * 30) * 0.42;
    } else {
      // Crisp damped flesh impact tick
      const thud = Math.sin(2 * Math.PI * (180 * Math.exp(-t * 28) + 65) * t) * Math.exp(-t * 34);
      const tick = Math.sin(2 * Math.PI * 1080 * t) * Math.exp(-t * 95);
      d[i] = thud * 0.65 + tick * 0.26 + lp * Math.exp(-t * 42) * 0.48;
    }
  }
  return finalizeBuffer(buf, isKill ? 0.52 : 0.34, 0.001, 0.015);
}

function makeFootstepTake(
  ctx: BaseAudioContext,
  kind: 'step' | 'jump' | 'land',
  variantIdx: number,
): AudioBuffer {
  const rng = seededRandom(1600 + variantIdx * 43 + kind.length * 11);
  const dur = kind === 'step' ? 0.085 : kind === 'land' ? 0.14 : 0.12;
  const buf = createBuffer(ctx, dur);
  const d = buf.getChannelData(0);
  const sr = ctx.sampleRate;
  let lp = 0;
  let hpPrev = 0;
  let hpOut = 0;

  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const n = rng() * 2 - 1;
    const cutoff = kind === 'step' ? 0.16 : 0.13;
    lp += cutoff * (n - lp);
    hpOut = 0.92 * (hpOut + lp - hpPrev);
    hpPrev = lp;

    if (kind === 'step') {
      const env = Math.exp(-t * 36) * Math.min(1, t / 0.008);
      const heel = Math.sin(2 * Math.PI * (95 + variantIdx * 6) * t) * Math.exp(-t * 44);
      d[i] = hpOut * env * 0.8 + heel * 0.42;
    } else if (kind === 'jump') {
      const env = Math.sin(Math.min(1, t / dur) * Math.PI);
      const push = Math.sin(2 * Math.PI * (85 + 75 * (t / dur)) * t) * Math.exp(-t * 18);
      d[i] = lp * env * 0.5 + push * 0.55;
    } else {
      const env = Math.exp(-t * 24) * Math.min(1, t / 0.005);
      const thud = Math.sin(2 * Math.PI * (115 * Math.exp(-t * 18) + 45) * t) * Math.exp(-t * 22);
      d[i] = thud * 0.72 + hpOut * env * 0.65;
    }
  }
  return finalizeBuffer(buf, kind === 'step' ? 0.24 : 0.34, 0.003, 0.015);
}

function makeTinkTake(ctx: BaseAudioContext, variantIdx: number): AudioBuffer {
  const rng = seededRandom(2000 + variantIdx * 23);
  const buf = createBuffer(ctx, 0.085);
  const d = buf.getChannelData(0);
  const sr = ctx.sampleRate;
  const f = 1450 + rng() * 680;
  let lp = 0;

  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const n = rng() * 2 - 1;
    lp += 0.25 * (n - lp);
    const ping = Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 58);
    d[i] = ping * 0.55 + lp * Math.exp(-t * 65) * 0.45;
  }
  return finalizeBuffer(buf, 0.26, 0.001, 0.012);
}

function makeExplosionTake(ctx: BaseAudioContext, variantIdx: number): AudioBuffer {
  const rng = seededRandom(2400 + variantIdx * 41);
  const buf = createBuffer(ctx, 0.92);
  const d = buf.getChannelData(0);
  const sr = ctx.sampleRate;
  let lp = 0;
  let phase = 0;

  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const n = rng() * 2 - 1;
    const cut = Math.min(0.4, (110 + 1800 * Math.exp(-t * 7)) / sr);
    lp += cut * (n - lp);

    const f = 32 + 78 * Math.exp(-t * 9);
    phase += (2 * Math.PI * f) / sr;
    const sub = Math.tanh((Math.sin(phase) + 0.42 * Math.sin(phase * 2)) * 1.4) * Math.exp(-t * 4.5);
    const crack = n * Math.exp(-t * 65);
    const rumble = lp * Math.exp(-t * 3.1) * Math.min(1, t / 0.012);

    d[i] = Math.tanh((crack * 0.55 + sub * 0.78 + rumble * 1.15) * 1.15);
  }
  return finalizeBuffer(buf, 0.88, 0.001, 0.06);
}

function makeEnemyShotTake(ctx: BaseAudioContext, variantIdx: number): AudioBuffer {
  const rng = seededRandom(2800 + variantIdx * 17);
  const buf = createBuffer(ctx, 0.24);
  const d = buf.getChannelData(0);
  const sr = ctx.sampleRate;
  let lp = 0;
  let phase = 0;

  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const n = rng() * 2 - 1;
    lp += 0.14 * (n - lp);
    const f = 95 + 165 * Math.exp(-t * 22);
    phase += (2 * Math.PI * f) / sr;
    const pulse = Math.tanh(Math.sin(phase) * 1.5) * Math.exp(-t * 17);
    d[i] = pulse * 0.55 + lp * Math.exp(-t * 19) * 0.65;
  }
  // Kept well below player's weapons per OpenGame shot hierarchy
  return finalizeBuffer(buf, 0.44, 0.002, 0.025);
}

function makeGrowlTake(
  ctx: BaseAudioContext,
  isBoss: boolean,
  variantIdx: number,
): AudioBuffer {
  const rng = seededRandom(3200 + variantIdx * 53 + (isBoss ? 500 : 0));
  const dur = isBoss ? 0.92 : 0.58;
  const buf = createBuffer(ctx, dur);
  const d = buf.getChannelData(0);
  const sr = ctx.sampleRate;
  const baseF = isBoss ? 56 + variantIdx * 5 : 82 + variantIdx * 7;
  let phase = 0;
  let lp = 0;

  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const n = rng() * 2 - 1;
    lp += 0.08 * (n - lp);

    const env = Math.sin(Math.min(1, t / dur) * Math.PI) * Math.min(1, t / 0.06);
    const f = baseF * (1 - 0.24 * (t / dur)) + Math.sin(2 * Math.PI * 19 * t) * 4;
    phase += (2 * Math.PI * f) / sr;
    // Deep chest voice with controlled low-mid harmonics (no >300 Hz shrill tone)
    const throat =
      Math.sin(phase) * 0.6 +
      Math.sin(phase * 2) * 0.35 +
      Math.sin(phase * 3) * 0.16;
    const rasp = Math.tanh(throat * (1.4 + lp * 1.8));
    d[i] = (rasp * 0.72 + lp * 0.42) * env;
  }
  return finalizeBuffer(buf, isBoss ? 0.74 : 0.46, 0.025, 0.06);
}

function makeDieTake(ctx: BaseAudioContext, variantIdx: number): AudioBuffer {
  const rng = seededRandom(3800 + variantIdx * 31);
  const buf = createBuffer(ctx, 0.42);
  const d = buf.getChannelData(0);
  const sr = ctx.sampleRate;
  let phase = 0;
  let lp = 0;

  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const n = rng() * 2 - 1;
    lp += 0.1 * (n - lp);
    const f = 140 * Math.exp(-t * 3.8) + 46;
    phase += (2 * Math.PI * f) / sr;
    const rattle = Math.tanh((Math.sin(phase) + 0.35 * Math.sin(phase * 2)) * 1.3);
    d[i] = (rattle * Math.exp(-t * 6.5) * 0.55 + lp * Math.exp(-t * 7.5) * 0.55);
  }
  return finalizeBuffer(buf, 0.42, 0.008, 0.04);
}

function makeHurtTake(ctx: BaseAudioContext, variantIdx: number): AudioBuffer {
  const rng = seededRandom(4200 + variantIdx * 19);
  const buf = createBuffer(ctx, 0.19);
  const d = buf.getChannelData(0);
  const sr = ctx.sampleRate;
  let lp = 0;
  let phase = 0;

  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const n = rng() * 2 - 1;
    lp += 0.12 * (n - lp);
    const f = 118 * Math.exp(-t * 8) + 64;
    phase += (2 * Math.PI * f) / sr;
    // Short clean "oof" effort impact (never long groans)
    const env = Math.exp(-t * 15) * Math.min(1, t / 0.01);
    d[i] = (Math.tanh(Math.sin(phase) * 1.4) * 0.65 + lp * 0.45) * env;
  }
  return finalizeBuffer(buf, 0.52, 0.005, 0.025);
}

function makePickTake(ctx: BaseAudioContext, isAmmo: boolean, variantIdx: number): AudioBuffer {
  const rng = seededRandom(4500 + variantIdx * 23 + (isAmmo ? 10 : 0));
  const buf = createBuffer(ctx, 0.22);
  const d = buf.getChannelData(0);
  const sr = ctx.sampleRate;
  let lp = 0;

  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const n = rng() * 2 - 1;
    lp += 0.2 * (n - lp);
    if (isAmmo) {
      const latch = Math.sin(2 * Math.PI * 520 * t) * Math.exp(-t * 36);
      const t2 = Math.max(0, t - 0.06);
      const chime = t > 0.06 ? Math.sin(2 * Math.PI * 880 * t2) * Math.exp(-t2 * 26) : 0;
      d[i] = latch * 0.45 + chime * 0.42 + lp * Math.exp(-t * 28) * 0.3;
    } else {
      const c1 = Math.sin(2 * Math.PI * 587 * t) * Math.exp(-t * 24);
      const t2 = Math.max(0, t - 0.075);
      const c2 = t > 0.075 ? Math.sin(2 * Math.PI * 880 * t2) * Math.exp(-t2 * 22) : 0;
      d[i] = (c1 + c2) * 0.5 + lp * Math.exp(-t * 30) * 0.18;
    }
  }
  return finalizeBuffer(buf, 0.34, 0.003, 0.02);
}

function makeSimpleBuffer(
  ctx: BaseAudioContext,
  dur: number,
  targetPeak: number,
  render: (t: number) => number,
): AudioBuffer {
  const buf = createBuffer(ctx, dur);
  const d = buf.getChannelData(0);
  const sr = ctx.sampleRate;
  for (let i = 0; i < d.length; i++) {
    d[i] = render(i / sr);
  }
  return finalizeBuffer(buf, targetPeak, 0.003, 0.02);
}

export function buildSoundBank(ctx: BaseAudioContext): SoundBank {
  const makeFour = <T>(fn: (i: number) => T): ShuffleBag<T> =>
    new ShuffleBag([fn(0), fn(1), fn(2), fn(3)]);
  const makeSix = <T>(fn: (i: number) => T): ShuffleBag<T> =>
    new ShuffleBag([fn(0), fn(1), fn(2), fn(3), fn(4), fn(5)]);

  // Warm non-harsh wind layers of coprime lengths (7.13s & 11.37s)
  let wLpA1 = 0;
  let wLpA2 = 0;
  const windA = makeSeamlessLoop(
    ctx,
    7.13,
    9001,
    (t, _i, _len, rng) => {
      const n = rng() * 2 - 1;
      wLpA1 += 0.028 * (n - wLpA1);
      wLpA2 += 0.015 * (wLpA1 - wLpA2);
      const swell = 0.72 + 0.28 * Math.sin((2 * Math.PI * t) / 7.13);
      return wLpA2 * swell;
    },
    0.22,
  );

  let wLpB1 = 0;
  let wLpB2 = 0;
  const windB = makeSeamlessLoop(
    ctx,
    11.37,
    9002,
    (t, _i, _len, rng) => {
      const n = rng() * 2 - 1;
      wLpB1 += 0.042 * (n - wLpB1);
      wLpB2 += 0.022 * (wLpB1 - wLpB2);
      const swell = 0.75 + 0.25 * Math.cos((2 * Math.PI * t) / 11.37);
      return wLpB2 * swell;
    },
    0.18,
  );

  // Soft rain layers of coprime lengths (5.71s & 8.27s), warm 220Hz-3.8kHz, no shrill hiss
  let rLpA = 0;
  let rHpPrevA = 0;
  let rHpOutA = 0;
  const rainA = makeSeamlessLoop(
    ctx,
    5.71,
    9101,
    (_t, _i, _len, rng) => {
      const n = rng() * 2 - 1;
      rLpA += 0.14 * (n - rLpA);
      rHpOutA = 0.96 * (rHpOutA + rLpA - rHpPrevA);
      rHpPrevA = rLpA;
      return rHpOutA;
    },
    0.26,
  );

  let rLpB = 0;
  let rHpPrevB = 0;
  let rHpOutB = 0;
  const rainB = makeSeamlessLoop(
    ctx,
    8.27,
    9102,
    (_t, _i, _len, rng) => {
      const n = rng() * 2 - 1;
      rLpB += 0.19 * (n - rLpB);
      rHpOutB = 0.94 * (rHpOutB + rLpB - rHpPrevB);
      rHpPrevB = rLpB;
      return rHpOutB;
    },
    0.22,
  );

  // Warm fire rumble bed (4.39s)
  let fLp = 0;
  const fire = makeSeamlessLoop(
    ctx,
    4.39,
    9201,
    (_t, _i, _len, rng) => {
      const n = rng() * 2 - 1;
      fLp += 0.05 * (n - fLp);
      const crackle = rng() > 0.9992 ? (rng() * 2 - 1) * 0.45 : 0;
      return fLp * 0.85 + crackle;
    },
    0.24,
  );

  return {
    weapons: {
      pistola_k9: makeFour((i) => makeGunshotTake(ctx, 'pistola_k9', i)),
      escopeta_tatica: makeFour((i) => makeGunshotTake(ctx, 'escopeta_tatica', i)),
      rifle_assalto: makeFour((i) => makeGunshotTake(ctx, 'rifle_assalto', i)),
      sniper_tatica: makeFour((i) => makeGunshotTake(ctx, 'sniper_tatica', i)),
    },
    casings: makeFour((i) => makeCasingTake(ctx, i)),
    reload: {
      magOut: new ShuffleBag([0, 1, 2].map((i) => makeReloadBeat(ctx, 'magOut', i))),
      magIn: new ShuffleBag([0, 1, 2].map((i) => makeReloadBeat(ctx, 'magIn', i))),
      boltRack: new ShuffleBag([0, 1, 2].map((i) => makeReloadBeat(ctx, 'boltRack', i))),
      shellInsert: new ShuffleBag([0, 1, 2].map((i) => makeReloadBeat(ctx, 'shellInsert', i))),
      clothSwish: new ShuffleBag([0, 1, 2].map((i) => makeReloadBeat(ctx, 'clothSwish', i))),
    },
    hit: new ShuffleBag([0, 1, 2].map((i) => makeHitOrKillTake(ctx, false, i))),
    kill: new ShuffleBag([0, 1, 2].map((i) => makeHitOrKillTake(ctx, true, i))),
    step: makeSix((i) => makeFootstepTake(ctx, 'step', i)),
    jump: new ShuffleBag([0, 1].map((i) => makeFootstepTake(ctx, 'jump', i))),
    land: new ShuffleBag([0, 1].map((i) => makeFootstepTake(ctx, 'land', i))),
    tink: new ShuffleBag([0, 1, 2, 3, 4].map((i) => makeTinkTake(ctx, i))),
    explosion: new ShuffleBag([0, 1, 2].map((i) => makeExplosionTake(ctx, i))),
    efire: makeFour((i) => makeEnemyShotTake(ctx, i)),
    growl: makeSix((i) => makeGrowlTake(ctx, false, i)),
    bossRoar: new ShuffleBag([0, 1].map((i) => makeGrowlTake(ctx, true, i))),
    die: makeFour((i) => makeDieTake(ctx, i)),
    hurt: new ShuffleBag([0, 1, 2].map((i) => makeHurtTake(ctx, i))),
    pickAmmo: new ShuffleBag([0, 1].map((i) => makePickTake(ctx, true, i))),
    pickMed: new ShuffleBag([0, 1].map((i) => makePickTake(ctx, false, i))),
    grenadeThrow: new ShuffleBag([
      makeSimpleBuffer(ctx, 0.14, 0.28, (t) => {
        const pin = Math.sin(2 * Math.PI * 1650 * t) * Math.exp(-t * 70);
        const whoosh = Math.sin(2 * Math.PI * (220 + 280 * t) * t) * Math.sin(Math.min(1, t / 0.14) * Math.PI);
        return pin * 0.45 + whoosh * 0.35;
      }),
      makeSimpleBuffer(ctx, 0.14, 0.28, (t) => {
        const pin = Math.sin(2 * Math.PI * 1720 * t) * Math.exp(-t * 72);
        const whoosh = Math.sin(2 * Math.PI * (240 + 260 * t) * t) * Math.sin(Math.min(1, t / 0.14) * Math.PI);
        return pin * 0.42 + whoosh * 0.38;
      }),
    ]),
    empty: makeSimpleBuffer(ctx, 0.055, 0.24, (t) => {
      const click = Math.sin(2 * Math.PI * 1120 * t) * Math.exp(-t * 85);
      const body = Math.sin(2 * Math.PI * 460 * t) * Math.exp(-t * 60);
      return click * 0.65 + body * 0.45;
    }),
    tick: makeSimpleBuffer(ctx, 0.08, 0.2, (t) => {
      return (
        (Math.sin(2 * Math.PI * 740 * t) * 0.7 + Math.sin(2 * Math.PI * 1110 * t) * 0.25) *
        Math.exp(-t * 40)
      );
    }),
    ui: makeSimpleBuffer(ctx, 0.065, 0.18, (t) => {
      const f = 440 + 180 * (t / 0.065);
      return Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 48);
    }),
    win: makeSimpleBuffer(ctx, 0.85, 0.38, (t) => {
      // Dark tactical resolution chord (D4 - F4 - A4 - D5)
      const n1 = Math.sin(2 * Math.PI * 293.66 * t) * Math.exp(-t * 2.8);
      const n2 = t > 0.12 ? Math.sin(2 * Math.PI * 349.23 * (t - 0.12)) * Math.exp(-(t - 0.12) * 3.0) : 0;
      const n3 = t > 0.24 ? Math.sin(2 * Math.PI * 440.0 * (t - 0.24)) * Math.exp(-(t - 0.24) * 3.2) : 0;
      const n4 = t > 0.36 ? Math.sin(2 * Math.PI * 587.33 * (t - 0.36)) * Math.exp(-(t - 0.36) * 3.4) : 0;
      return (n1 + n2 + n3 + n4) * 0.45;
    }),
    lose: makeSimpleBuffer(ctx, 0.95, 0.42, (t) => {
      const f = 175 * Math.exp(-t * 1.4) + 52;
      const sub = Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(2 * Math.PI * f * 1.5 * t);
      return Math.tanh(sub * 1.2) * Math.exp(-t * 2.2);
    }),
    ambience: { windA, windB, rainA, rainB, fire },
  };
}

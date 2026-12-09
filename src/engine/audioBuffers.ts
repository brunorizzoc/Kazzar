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
  const rng = seededRandom(101 + variantIdx * 43 + weaponId.length * 19);
  const dur =
    weaponId === 'sniper_tatica'
      ? 0.82
      : weaponId === 'escopeta_tatica'
        ? 0.62
        : weaponId === 'rifle_assalto'
          ? 0.42
          : 0.30;
  const buf = createBuffer(ctx, dur);
  const d = buf.getChannelData(0);
  const sr = ctx.sampleRate;

  // Calibration per caliber so each firearm has an unmistakable ballistic profile
  const isSniper = weaponId === 'sniper_tatica';
  const isShotgun = weaponId === 'escopeta_tatica';
  const isRifle = weaponId === 'rifle_assalto';

  const thumpStart = isSniper ? 118 : isShotgun ? 112 : isRifle ? 168 : 196;
  const thumpEnd = isSniper ? 31 : isShotgun ? 35 : isRifle ? 56 : 68;
  const thumpDecay = isSniper ? 11 : isShotgun ? 12.5 : isRifle ? 25 : 32;
  const blastDecay = isSniper ? 9.5 : isShotgun ? 8.2 : isRifle ? 18.5 : 24.0;
  const snapDecay = isSniper ? 185 : isShotgun ? 140 : isRifle ? 240 : 285;
  const tailDecay = isSniper ? 4.4 : isShotgun ? 5.8 : isRifle ? 8.4 : 11.5;

  const bpCenterStart = isSniper ? 2600 : isShotgun ? 1350 : isRifle ? 3400 : 2950;
  const bpCenterEnd = isSniper ? 420 : isShotgun ? 240 : isRifle ? 720 : 620;

  const targetPeak = isSniper ? 0.90 : isShotgun ? 0.89 : isRifle ? 0.84 : 0.80;

  // Dual state-variable filter state for crisp ballistic crack + heavy blast body + outdoor tail
  let lpBody = 0;
  let lpTail = 0;
  let hpCrackPrev = 0;
  let hpCrack = 0;
  let bpCrack = 0;
  let phase = 0;
  let mechBp = 0;
  let mechHp = 0;
  let mechPrev = 0;

  // Store dry blast first so we can stamp authentic outdoor canyon/street echo taps
  const dry = new Float32Array(d.length);

  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const n = rng() * 2 - 1;
    const n2 = rng() * 2 - 1;

    // 1. Sub-millisecond muzzle shockwave / N-wave pressure spike
    let shock = 0;
    if (t < 0.0018) {
      const u = t / 0.0018;
      // Sharp positive pressure wavefront followed by crisp negative vacuum trough
      shock = u < 0.35 ? 1.0 : -0.65 * (1 - (u - 0.35) / 0.65);
    }

    // 2. Band-shaped supersonic ballistic crack (sharp dry whip, zero dullness)
    const fCrack = bpCenterEnd + (bpCenterStart - bpCenterEnd) * Math.exp(-t * (isRifle ? 48 : 34));
    const lpCut = Math.min(0.68, (fCrack * 2.1) / sr);
    bpCrack += lpCut * (n - bpCrack);
    hpCrack = 0.88 * (hpCrack + bpCrack - hpCrackPrev);
    hpCrackPrev = bpCrack;
    const crackEnv = Math.exp(-t * snapDecay) * Math.min(1, t / 0.00025);

    // 3. Muzzle propellant blast roar (dense turbulent mid-low wave)
    const bodyCut = Math.min(0.55, ((isShotgun ? 220 : 340) + (isShotgun ? 2200 : 3100) * Math.exp(-t * 22)) / sr);
    lpBody += bodyCut * (Math.tanh(n * 1.45) - lpBody);
    const bodyEnv = Math.exp(-t * blastDecay) * (1 - Math.exp(-t * 1900));

    // 4. Ballistic chest punch (low pressure wave)
    const f = thumpEnd + (thumpStart - thumpEnd) * Math.exp(-t * 42);
    phase += (2 * Math.PI * f) / sr;
    const punchOsc = Math.sin(phase) + 0.38 * Math.sin(phase * 2.02) + 0.16 * Math.sin(phase * 3.04);
    const thump = Math.tanh(punchOsc * 1.5) * Math.exp(-t * thumpDecay);

    // 5. Characteristic mechanical action click inside the report (pistol slide / carbine bolt)
    let actionClick = 0;
    const mechStart = isRifle ? 0.032 : weaponId === 'pistola_k9' ? 0.022 : -1;
    if (mechStart > 0 && t >= mechStart && t < mechStart + 0.032) {
      const mt = t - mechStart;
      mechBp += 0.32 * (n2 - mechBp);
      mechHp = 0.82 * (mechHp + mechBp - mechPrev);
      mechPrev = mechBp;
      actionClick = mechHp * Math.exp(-mt * 155) * (isRifle ? 0.38 : 0.44);
    }

    // 6. Outdoor acoustic air decay
    const tailCut = Math.min(0.28, (210 + 950 * Math.exp(-t * 6.5)) / sr);
    lpTail += tailCut * (n2 - lpTail);
    const tailEnv = Math.exp(-t * tailDecay) * Math.min(1, t / 0.014);

    const mix =
      shock * (isSniper ? 0.95 : isRifle ? 0.85 : isShotgun ? 0.72 : 0.78) +
      hpCrack * crackEnv * (isSniper ? 2.4 : isRifle ? 2.3 : isShotgun ? 1.55 : 2.1) +
      lpBody * bodyEnv * (isShotgun ? 1.85 : isSniper ? 1.55 : isRifle ? 1.15 : 0.88) +
      thump * (isShotgun ? 0.98 : isSniper ? 0.88 : isRifle ? 0.56 : 0.44) +
      lpTail * tailEnv * (isSniper ? 0.52 : isShotgun ? 0.40 : 0.24) +
      actionClick;

    dry[i] = Math.tanh(mix * 1.32);
  }

  // Stamp realistic damped outdoor reflection taps (slapback off walls/hills)
  const echoes: Array<[number, number]> = isSniper
    ? [[0.088, 0.26], [0.185, 0.16], [0.33, 0.09]]
    : isShotgun
      ? [[0.072, 0.22], [0.165, 0.11]]
      : isRifle
        ? [[0.068, 0.15], [0.15, 0.07]]
        : [[0.058, 0.12]];

  let echoLp = 0;
  for (let i = 0; i < d.length; i++) {
    let val = dry[i];
    for (let e = 0; e < echoes.length; e++) {
      const delaySamp = Math.floor(echoes[e][0] * sr);
      if (i >= delaySamp) {
        const src = dry[i - delaySamp];
        echoLp += 0.14 * (src - echoLp);
        val += echoLp * echoes[e][1];
      }
    }
    d[i] = Math.tanh(val * 1.05);
  }

  return finalizeBuffer(buf, targetPeak, 0.0002, 0.04);
}

function makeCasingTake(ctx: BaseAudioContext, variantIdx: number): AudioBuffer {
  const rng = seededRandom(501 + variantIdx * 19);
  const buf = createBuffer(ctx, 0.16);
  const d = buf.getChannelData(0);
  const sr = ctx.sampleRate;
  const f1 = 4200 + rng() * 620;
  const f2 = f1 * 1.57;
  const f3 = f1 * 2.34;
  let hpPrev = 0;
  let hpOut = 0;

  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const n = rng() * 2 - 1;
    hpOut = 0.72 * (hpOut + n - hpPrev);
    hpPrev = n;
    const b1 = Math.exp(-t * 88);
    const b2 = t > 0.058 ? 0.48 * Math.exp(-(t - 0.058) * 105) : 0;
    const b3 = t > 0.105 ? 0.22 * Math.exp(-(t - 0.105) * 130) : 0;
    const env = b1 + b2 + b3;
    const ring =
      Math.sin(2 * Math.PI * f1 * t) * 0.45 +
      Math.sin(2 * Math.PI * f2 * t) * 0.35 +
      Math.sin(2 * Math.PI * f3 * t) * 0.2;
    d[i] = (ring * 0.65 + hpOut * 0.35) * env;
  }
  return finalizeBuffer(buf, 0.22, 0.0005, 0.02);
}

function makeReloadBeat(
  ctx: BaseAudioContext,
  kind: 'magOut' | 'magIn' | 'boltRack' | 'shellInsert' | 'clothSwish',
  variantIdx: number,
): AudioBuffer {
  const rng = seededRandom(800 + variantIdx * 37 + kind.length * 23);
  const dur =
    kind === 'boltRack' ? 0.24 : kind === 'clothSwish' ? 0.18 : kind === 'magIn' ? 0.17 : kind === 'shellInsert' ? 0.13 : 0.15;
  const buf = createBuffer(ctx, dur);
  const d = buf.getChannelData(0);
  const sr = ctx.sampleRate;

  let lpA = 0;
  let hpPrevA = 0;
  let hpA = 0;
  let lpB = 0;

  // Short inharmonic metallic click transient (no musical pitch, pure damped steel knock)
  const metalTransient = (dt: number, baseHz: number, decay: number): number => {
    if (dt < 0 || dt > 0.035) return 0;
    const env = Math.exp(-dt * decay);
    return (
      (Math.sin(2 * Math.PI * baseHz * dt) * 0.38 +
        Math.sin(2 * Math.PI * (baseHz * 1.71) * dt) * 0.31 +
        Math.sin(2 * Math.PI * (baseHz * 2.63) * dt) * 0.19 +
        Math.sin(2 * Math.PI * (baseHz * 3.87) * dt) * 0.12) *
      env
    );
  };

  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const n = rng() * 2 - 1;
    const n2 = rng() * 2 - 1;

    if (kind === 'magOut') {
      // 1) Crisp latch release click (0-12ms) + 2) Dry polymer/steel magazine sliding out (18-135ms)
      lpA += 0.26 * (n - lpA);
      hpA = 0.84 * (hpA + lpA - hpPrevA);
      hpPrevA = lpA;

      const latchSnap = metalTransient(t, 1680 + variantIdx * 90, 210) * 0.65 + hpA * Math.exp(-t * 140) * 0.5;
      const slideT = t - 0.018;
      const slideEnv = slideT > 0 ? Math.exp(-slideT * 24) * Math.min(1, slideT / 0.008) : 0;
      const rasp = 0.72 + 0.28 * Math.sin(slideT * 220);
      lpB += 0.16 * (n2 * rasp - lpB);
      d[i] = Math.tanh((latchSnap + hpA * slideEnv * 0.85 + lpB * slideEnv * 0.45) * 1.4);
    } else if (kind === 'magIn') {
      // 1) Hollow polymer-into-magwell body knock (0-28ms) + 2) Positive steel locking catch clack (38ms)
      lpA += 0.14 * (n - lpA);
      hpA = 0.88 * (hpA + n2 - hpPrevA);
      hpPrevA = n2;

      const wellKnock =
        Math.sin(2 * Math.PI * (155 - 80 * Math.min(1, t / 0.025)) * t) * Math.exp(-t * 58) * 0.72 +
        lpA * Math.exp(-t * 44) * 0.85;
      const lockT = t - 0.038;
      const lockClack =
        lockT >= 0
          ? metalTransient(lockT, 1950 + variantIdx * 110, 175) * 0.8 +
            hpA * Math.exp(-lockT * 110) * 0.75 +
            Math.sin(2 * Math.PI * 240 * lockT) * Math.exp(-lockT * 75) * 0.45
          : 0;
      d[i] = Math.tanh((wellKnock + lockClack) * 1.45);
    } else if (kind === 'boltRack') {
      // Two-stroke mechanical rack: crisp serrated pull back (0..65ms) -> hard forward carrier slam (95ms)
      lpA += 0.34 * (n - lpA);
      hpA = 0.78 * (hpA + lpA - hpPrevA);
      hpPrevA = lpA;

      // Stroke 1: serrated rails pulling back
      const pullEnv = t < 0.07 ? Math.exp(-t * 28) * Math.min(1, t / 0.004) : 0;
      const teeth = 0.65 + 0.35 * Math.sin(t * 360);
      const pull =
        hpA * teeth * pullEnv * 0.85 +
        metalTransient(t, 1420, 180) * 0.42 +
        metalTransient(t - 0.036, 2150, 210) * 0.45;

      // Stroke 2: heavy steel bolt slamming shut at t = 0.092s
      const slamT = t - 0.092;
      const slam =
        slamT >= 0
          ? Math.sin(2 * Math.PI * (185 * Math.exp(-slamT * 26) + 64) * slamT) * Math.exp(-slamT * 52) * 0.75 +
            hpA * Math.exp(-slamT * 78) * 0.92 +
            metalTransient(slamT, 2320 + variantIdx * 120, 155) * 0.82
          : 0;

      d[i] = Math.tanh((pull + slam) * 1.45);
    } else if (kind === 'shellInsert') {
      // Shotgun shell thumb-push into magazine tube: plastic hull friction -> sharp spring gate click at 36ms
      lpA += 0.22 * (n - lpA);
      hpA = 0.82 * (hpA + lpA - hpPrevA);
      hpPrevA = lpA;

      const push = lpA * Math.exp(-t * 38) * 0.72 + Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t * 68) * 0.42;
      const gateT = t - 0.036;
      const gateSnap =
        gateT >= 0
          ? metalTransient(gateT, 2480 + variantIdx * 130, 200) * 0.78 + hpA * Math.exp(-gateT * 135) * 0.68
          : 0;
      d[i] = Math.tanh((push + gateSnap) * 1.4);
    } else {
      // clothSwish: tactical vest / sling brush (band-limited nylon noise)
      lpA += 0.14 * (n - lpA);
      hpA = 0.9 * (hpA + lpA - hpPrevA);
      hpPrevA = lpA;
      const env = Math.sin(Math.min(1, t / dur) * Math.PI);
      d[i] = hpA * env * 1.25;
    }
  }

  const peak =
    kind === 'boltRack' ? 0.56 : kind === 'magIn' ? 0.48 : kind === 'shellInsert' ? 0.45 : kind === 'magOut' ? 0.42 : 0.24;
  return finalizeBuffer(buf, peak, 0.0008, 0.014);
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
  const buf = createBuffer(ctx, 0.28);
  const d = buf.getChannelData(0);
  const sr = ctx.sampleRate;
  let lp = 0;
  let bp = 0;
  let hpOut = 0;
  let hpPrev = 0;
  let phase = 0;

  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const n = rng() * 2 - 1;
    const bodyCut = Math.min(0.32, (220 + 1350 * Math.exp(-t * 24)) / sr);
    lp += bodyCut * (n - lp);
    bp += 0.28 * (n - bp);
    hpOut = 0.86 * (hpOut + bp - hpPrev);
    hpPrev = bp;

    const f = 78 + 145 * Math.exp(-t * 28);
    phase += (2 * Math.PI * f) / sr;
    const pulse = Math.tanh(Math.sin(phase) * 1.45) * Math.exp(-t * 18);
    const snap = hpOut * Math.exp(-t * 145) * Math.min(1, t / 0.0005);
    d[i] = Math.tanh((snap * 0.9 + pulse * 0.45 + lp * Math.exp(-t * 15) * 0.95) * 1.15);
  }
  // Kept well below player's weapons per shot hierarchy
  return finalizeBuffer(buf, 0.46, 0.0005, 0.03);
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

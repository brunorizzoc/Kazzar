import * as THREE from 'three';
import type { WeatherKind, WorldData } from '../types/game';
import { getTerrainHeight, getTerrainSlope } from './terrain';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface TextureLibrary {
  groundDetail: PbrTextureSet;
  asphalt: PbrTextureSet;
  concrete: PbrTextureSet;
  wood: PbrTextureSet;
  corrugated: PbrTextureSet;
  rustMetal: PbrTextureSet;
  bark: PbrTextureSet;
  foliage: PbrTextureSet;
  waterNormal: THREE.CanvasTexture;
  waterRoughness: THREE.CanvasTexture;
  bloodSplatter: THREE.CanvasTexture;
  dispose: () => void;
}

function hash2(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function tileNoise(u: number, v: number, freq: number, seed: number): number {
  const x = u * freq;
  const y = v * freq;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const xi0 = ((x0 % freq) + freq) % freq;
  const yi0 = ((y0 % freq) + freq) % freq;
  const xi1 = (xi0 + 1) % freq;
  const yi1 = (yi0 + 1) % freq;

  const n00 = hash2(xi0, yi0, seed);
  const n10 = hash2(xi1, yi0, seed);
  const n01 = hash2(xi0, yi1, seed);
  const n11 = hash2(xi1, yi1, seed);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function fbmTile(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = baseFreq;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += tileNoise(u, v, freq, seed + i * 19.3) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Failed to create 2D texture canvas');
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function generatePbrMaps(
  size: number,
  anisotropy: number,
  repeat: number,
  pixelFn: (
    u: number,
    v: number,
  ) => { r: number; g: number; b: number; bump: number; rough: number },
): PbrTextureSet {
  const [cCol, ctxCol] = makeCanvas(size);
  const [cBump, ctxBump] = makeCanvas(size);
  const [cRough, ctxRough] = makeCanvas(size);

  const imgCol = ctxCol.createImageData(size, size);
  const imgBump = ctxBump.createImageData(size, size);
  const imgRough = ctxRough.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;
      const p = pixelFn(u, v);

      imgCol.data[idx] = Math.max(0, Math.min(255, p.r | 0));
      imgCol.data[idx + 1] = Math.max(0, Math.min(255, p.g | 0));
      imgCol.data[idx + 2] = Math.max(0, Math.min(255, p.b | 0));
      imgCol.data[idx + 3] = 255;

      const bVal = Math.max(0, Math.min(255, (p.bump * 255) | 0));
      imgBump.data[idx] = bVal;
      imgBump.data[idx + 1] = bVal;
      imgBump.data[idx + 2] = bVal;
      imgBump.data[idx + 3] = 255;

      const rVal = Math.max(0, Math.min(255, (p.rough * 255) | 0));
      imgRough.data[idx] = rVal;
      imgRough.data[idx + 1] = rVal;
      imgRough.data[idx + 2] = rVal;
      imgRough.data[idx + 3] = 255;
    }
  }

  ctxCol.putImageData(imgCol, 0, 0);
  ctxBump.putImageData(imgBump, 0, 0);
  ctxRough.putImageData(imgRough, 0, 0);

  return {
    map: finalizeTexture(cCol, true, anisotropy, repeat, repeat),
    bumpMap: finalizeTexture(cBump, false, anisotropy, repeat, repeat),
    roughnessMap: finalizeTexture(cRough, false, anisotropy, repeat, repeat),
  };
}

export function createTextureLibrary(anisotropy: number): TextureLibrary {
  const groundDetail = generatePbrMaps(256, anisotropy, 1, (u, v) => {
    const n1 = fbmTile(u, v, 6, 4, 11);
    const n2 = fbmTile(u, v, 18, 3, 27);
    const grain = hash2((u * 256) | 0, (v * 256) | 0, 5) * 0.14;
    const vMix = n1 * 0.68 + n2 * 0.32;
    return {
      r: 82 + vMix * 48 + grain * 24,
      g: 78 + vMix * 42 + grain * 20,
      b: 60 + vMix * 28 + grain * 15,
      bump: Math.min(1, vMix * 0.78 + grain * 0.4),
      rough: 0.74 + vMix * 0.22,
    };
  });

  const asphalt = generatePbrMaps(256, anisotropy, 1, (u, v) => {
    const agg = fbmTile(u, v, 24, 3, 41);
    const patch = fbmTile(u, v, 5, 3, 17);
    const crackWave = Math.abs(Math.sin((u * 3 + fbmTile(u, v, 6, 3, 93) * 1.4) * Math.PI * 2));
    const crack = crackWave < 0.055 ? (0.055 - crackWave) / 0.055 : 0;
    const base = 104 + agg * 24 + patch * 12 - crack * 18;
    return {
      r: base + 3,
      g: base + 2,
      b: base,
      bump: Math.max(0, 0.48 + agg * 0.28 - crack * 0.18),
      rough: Math.max(0.48, 0.84 - patch * 0.08 + crack * 0.08),
    };
  });

  const concrete = generatePbrMaps(256, anisotropy, 2, (u, v) => {
    const n = fbmTile(u, v, 8, 4, 61);
    const fine = fbmTile(u, v, 24, 2, 77);
    const grimeStreak = Math.max(0, fbmTile(u, v * 0.25, 8, 3, 105) - 0.52) * 0.85;
    const base = 120 + n * 26 + fine * 10 - grimeStreak * 22;
    return {
      r: base,
      g: base - 3,
      b: base - 9,
      bump: 0.44 + fine * 0.24 + n * 0.16,
      rough: Math.min(0.98, 0.82 + fine * 0.1 + grimeStreak * 0.06),
    };
  });

  const wood = generatePbrMaps(256, anisotropy, 2, (u, v) => {
    const plankIdx = Math.floor(v * 6);
    const seamDist = Math.abs(v * 6 - Math.round(v * 6));
    const seam = seamDist < 0.04 ? 1 : 0;
    const fiber = fbmTile(u * 0.4 + plankIdx * 0.17, v * 4, 8, 4, 131 + plankIdx);
    const grain = Math.sin((v * 28 + fiber * 4.5) * Math.PI) * 0.5 + 0.5;
    const shade = (0.76 + grain * 0.24) * (1 - seam * 0.45);
    return {
      r: 118 * shade,
      g: 88 * shade,
      b: 60 * shade,
      bump: seam ? 0.12 : 0.48 + grain * 0.36,
      rough: seam ? 0.95 : 0.74 + (1 - grain) * 0.18,
    };
  });

  const corrugated = generatePbrMaps(256, anisotropy, 2, (u, v) => {
    const rib = Math.sin(u * Math.PI * 2 * 14) * 0.5 + 0.5;
    const rustMask = Math.max(0, fbmTile(u, v, 5, 4, 151) - 0.46) * 2.1;
    const rust = Math.min(1, rustMask);
    const paintR = 84 + rib * 28;
    const paintG = 92 + rib * 28;
    const paintB = 90 + rib * 26;
    const rustR = 118 + rib * 24;
    const rustG = 58 + rib * 14;
    const rustB = 34 + rib * 8;
    return {
      r: paintR + (rustR - paintR) * rust,
      g: paintG + (rustG - paintG) * rust,
      b: paintB + (rustB - paintB) * rust,
      bump: rib * 0.75 + rust * 0.2,
      rough: 0.36 + rust * 0.54,
    };
  });

  const rustMetal = generatePbrMaps(256, anisotropy, 2, (u, v) => {
    const n = fbmTile(u, v, 7, 4, 211);
    const scratch = fbmTile(u * 2.5, v * 0.4, 10, 2, 233);
    const rust = Math.max(0, Math.min(1, (n - 0.44) * 2.2));
    return {
      r: 92 + rust * 44 + scratch * 18,
      g: 94 - rust * 24 + scratch * 14,
      b: 92 - rust * 48 + scratch * 12,
      bump: 0.42 + rust * 0.36 + scratch * 0.15,
      rough: 0.38 + rust * 0.52,
    };
  });

  const bark = generatePbrMaps(256, anisotropy, 2, (u, v) => {
    const ridge = fbmTile(u * 2.8, v * 0.5, 10, 4, 307);
    const shade = 0.55 + ridge * 0.55;
    return {
      r: 78 * shade,
      g: 60 * shade,
      b: 45 * shade,
      bump: ridge,
      rough: 0.88 + (1 - ridge) * 0.1,
    };
  });

  const foliage = generatePbrMaps(256, anisotropy, 1, (u, v) => {
    const leaf = fbmTile(u, v, 10, 4, 409);
    const fine = fbmTile(u, v, 28, 2, 419);
    return {
      r: 48 + leaf * 44 + fine * 14,
      g: 68 + leaf * 54 + fine * 18,
      b: 38 + leaf * 28 + fine * 10,
      bump: leaf * 0.7 + fine * 0.3,
      rough: 0.78 + (1 - leaf) * 0.16,
    };
  });

  const wSize = 256;
  const wHeight = new Float32Array(wSize * wSize);
  for (let y = 0; y < wSize; y++) {
    const v = y / wSize;
    for (let x = 0; x < wSize; x++) {
      const u = x / wSize;
      const n1 = fbmTile(u, v, 8, 4, 501);
      const n2 = fbmTile(u * 1.5, v * 2.0, 14, 3, 617);
      const w1 = Math.sin(u * Math.PI * 10 + n1 * 4.5) * 0.25;
      const w2 = Math.cos(v * Math.PI * 8 + n2 * 3.8) * 0.22;
      wHeight[y * wSize + x] = n1 * 0.55 + n2 * 0.3 + w1 + w2;
    }
  }

  const [wnCan, wnCtx] = makeCanvas(wSize);
  const [wrCan, wrCtx] = makeCanvas(wSize);
  const wnImg = wnCtx.createImageData(wSize, wSize);
  const wrImg = wrCtx.createImageData(wSize, wSize);

  for (let y = 0; y < wSize; y++) {
    const ym = (y - 1 + wSize) % wSize;
    const yp = (y + 1) % wSize;
    for (let x = 0; x < wSize; x++) {
      const xm = (x - 1 + wSize) % wSize;
      const xp = (x + 1) % wSize;
      const dx = (wHeight[y * wSize + xp] - wHeight[y * wSize + xm]) * 2.4;
      const dy = (wHeight[yp * wSize + x] - wHeight[ym * wSize + x]) * 2.4;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);

      const i = (y * wSize + x) * 4;
      wnImg.data[i] = Math.max(0, Math.min(255, ((nx * invLen * 0.5 + 0.5) * 255) | 0));
      wnImg.data[i + 1] = Math.max(0, Math.min(255, ((ny * invLen * 0.5 + 0.5) * 255) | 0));
      wnImg.data[i + 2] = Math.max(0, Math.min(255, ((nz * invLen * 0.5 + 0.5) * 255) | 0));
      wnImg.data[i + 3] = 255;

      // Varied outdoor murky water roughness (0.28 calm patches -> 0.72 murky silt/ripples)
      const silt = fbmTile(x / wSize, y / wSize, 6, 4, 733);
      const rough = Math.max(0.26, Math.min(0.76, 0.28 + silt * 0.44));
      const rByte = Math.floor(rough * 255);
      wrImg.data[i] = rByte;
      wrImg.data[i + 1] = rByte;
      wrImg.data[i + 2] = rByte;
      wrImg.data[i + 3] = 255;
    }
  }
  wnCtx.putImageData(wnImg, 0, 0);
  wrCtx.putImageData(wrImg, 0, 0);
  const waterNormal = finalizeTexture(wnCan, false, anisotropy, 8, 2);
  const waterRoughness = finalizeTexture(wrCan, false, anisotropy, 6, 2);
  const bloodSplatter = createBloodSplatterTexture();

  const disposeSet = (s: PbrTextureSet) => {
    s.map.dispose();
    s.bumpMap.dispose();
    s.roughnessMap.dispose();
  };

  return {
    groundDetail,
    asphalt,
    concrete,
    wood,
    corrugated,
    rustMetal,
    bark,
    foliage,
    waterNormal,
    waterRoughness,
    bloodSplatter,
    dispose: () => {
      disposeSet(groundDetail);
      disposeSet(asphalt);
      disposeSet(concrete);
      disposeSet(wood);
      disposeSet(corrugated);
      disposeSet(rustMetal);
      disposeSet(bark);
      disposeSet(foliage);
      waterNormal.dispose();
      waterRoughness.dispose();
      bloodSplatter.dispose();
    },
  };
}

function createBloodSplatterTexture(): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size);
  const cx = size * 0.5;
  const cy = size * 0.5;

  const blobs: Array<[number, number, number]> = [
    [0, 0, 26],
    [-16, -9, 18],
    [18, -7, 17],
    [14, 15, 19],
    [-14, 14, 15],
    [3, -21, 14],
    [-25, 4, 12],
    [28, 7, 11],
    [-5, 25, 12],
    [34, -14, 6],
    [-33, -18, 5.5],
    [29, 26, 6],
    [-27, 24, 5],
    [40, 14, 3.8],
    [-39, 9, 3.5],
    [14, -36, 4.2],
    [-16, 36, 4.5],
  ];

  // Outer coagulated dark crimson rim
  for (const [ox, oy, r] of blobs) {
    const grad = ctx.createRadialGradient(cx + ox, cy + oy, r * 0.25, cx + ox, cy + oy, r * 1.12);
    grad.addColorStop(0, 'rgba(62, 7, 7, 0.88)');
    grad.addColorStop(0.68, 'rgba(42, 4, 4, 0.78)');
    grad.addColorStop(1, 'rgba(30, 3, 3, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx + ox, cy + oy, r * 1.12, 0, Math.PI * 2);
    ctx.fill();
  }

  // Glossy dark arterial core pooling in the center
  for (let i = 0; i < 6; i++) {
    const [ox, oy, r] = blobs[i];
    const grad = ctx.createRadialGradient(cx + ox, cy + oy, 1, cx + ox, cy + oy, r * 0.72);
    grad.addColorStop(0, 'rgba(114, 12, 11, 0.94)');
    grad.addColorStop(0.75, 'rgba(84, 8, 8, 0.84)');
    grad.addColorStop(1, 'rgba(64, 6, 6, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx + ox, cy + oy, r * 0.72, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a seamless, non-checkerboard organic terrain texture set (albedo + bump + roughness)
 * covering the playable world + outer skirt, reflecting mud trails, dead grass, damp soil, and snow/rain weather.
 */
export function buildOrganicTerrainMaps(
  world: WorldData,
  anisotropy: number,
  extentMeters: number,
  worldMeters: number,
): PbrTextureSet {
  const size = 512;
  const [cCol, ctxCol] = makeCanvas(size);
  const [cBump, ctxBump] = makeCanvas(size);
  const [cRough, ctxRough] = makeCanvas(size);

  const imgCol = ctxCol.createImageData(size, size);
  const imgBump = ctxBump.createImageData(size, size);
  const imgRough = ctxRough.createImageData(size, size);

  const isSnow = world.weather === 'snow';
  const isWet = world.weather === 'drizzle' || world.weather === 'heavy_rain';
  const layout = world.config.layoutType ?? 'perimeter';
  const isIndustrial = layout === 'industrial';
  const isHydro = layout === 'hydro_plant';
  const isCanyon = layout === 'canyon_coast';
  const isHarbor = layout === 'urban_harbor';
  const isBaseHub = Boolean(world.config.isBaseHub);
  const ww = world.config.worldSize;
  const marginMeters = (extentMeters - worldMeters) * 0.5;
  const metersPerWorldUnit = worldMeters / ww;

  for (let py = 0; py < size; py++) {
    const v = py / size;
    const wz = v * extentMeters - marginMeters;
    const wy = wz / metersPerWorldUnit;

    for (let px = 0; px < size; px++) {
      const u = px / size;
      const wx = u * extentMeters - marginMeters;
      const gx = wx / metersPerWorldUnit;

      const macro = fbmTile(u, v, 8, 4, 71);
      const micro = fbmTile(u, v, 28, 3, 83);
      const organicDirt = Math.max(0, Math.min(1, (macro - 0.36) * 2.1));

      // Dirt trails & structural pads
      let trailWeight = isBaseHub ? 0.12 : organicDirt * (isIndustrial ? 0.62 : 0.45);
      const dSpawn = Math.hypot(gx - world.config.spawn.x, wy - world.config.spawn.y);
      const dExt = Math.hypot(gx - world.config.extraction.x, wy - world.config.extraction.y);
      if (dSpawn < 220) trailWeight = Math.max(trailWeight, 1 - dSpawn / 220);
      if (dExt < 220) trailWeight = Math.max(trailWeight, 1 - dExt / 220);

      // Muddy embankment near creek & gravel near railway (only when present in layout)
      let mudBank = 0;
      if (world.streamHalfW > 0) {
        const dStream = Math.abs(wy - world.streamY);
        mudBank = Math.max(0, 1 - Math.abs(dStream - world.streamHalfW) / 68);
        trailWeight = Math.max(trailWeight, mudBank * 0.92);
      }

      if (world.railHalfW > 0) {
        const dRail = Math.abs(gx - world.railX);
        if (dRail < world.railHalfW + 34) {
          trailWeight = Math.max(trailWeight, 0.82);
        }
      }

      for (const b of world.buildings) {
        if (Math.abs(gx - b.x) < b.hw + 75 && Math.abs(wy - b.y) < b.hd + 75) {
          trailWeight = Math.max(trailWeight, isBaseHub ? 1 : 0.65);
          break;
        }
      }
      if (isBaseHub && Math.abs(gx - 460) < 64 && wy > 660 && wy < world.config.extraction.y + 48) {
        trailWeight = Math.max(trailWeight, 0.92);
      }

      // Distinct biome terrain palettes (with elevation & cliff-slope blending on canyon_coast)
      let r: number;
      let g: number;
      let b: number;
      let rough = 0.88 - trailWeight * 0.12 + (1 - micro) * 0.08;

      if (isCanyon) {
        const elev = getTerrainHeight(world, gx, wy);
        const slope = getTerrainSlope(world, gx, wy).mag;
        const cliffT = Math.max(0, Math.min(1, (slope - 0.11) * 4.5));
        const oasisT = Math.max(0, Math.min(1, 1 - (elev + 8) / 28));
        const highT = Math.max(0, Math.min(1, (elev - 52) / 56));

        // Base valley sand / canyon floor -> highland dry plateau -> red sandstone cliff faces
        let baseR = 166 + highT * 14 - macro * 18;
        let baseG = 126 - highT * 10 - macro * 14;
        let baseB = 82 - highT * 8 - macro * 10;

        // Lush oasis bank moss & damp river sand in sunken canyon channel
        baseR = baseR + (86 - baseR) * oasisT * 0.72;
        baseG = baseG + (108 - baseG) * oasisT * 0.72;
        baseB = baseB + (68 - baseB) * oasisT * 0.72;

        // Terracotta / crimson ochre cliff strata on steeper slopes
        baseR = baseR + (142 - baseR) * cliffT * 0.85;
        baseG = baseG + (72 - baseG) * cliffT * 0.85;
        baseB = baseB + (48 - baseB) * cliffT * 0.85;

        // Compacted ochre dust trails around buildings & spawn
        const shade = 0.78 + micro * 0.30 + macro * 0.14;
        r = (baseR + (136 - baseR) * trailWeight * 0.55) * shade;
        g = (baseG + (102 - baseG) * trailWeight * 0.55) * shade;
        b = (baseB + (72 - baseB) * trailWeight * 0.55) * shade;
        rough = Math.max(0.42, rough - mudBank * 0.38);
      } else {
        let grassR = isBaseHub ? 108 : isHydro || isSnow ? 190 : isHarbor ? 68 : isIndustrial ? 64 : isWet ? 98 : 124;
        let grassG = isBaseHub ? 113 : isHydro || isSnow ? 204 : isHarbor ? 84 : isIndustrial ? 70 : isWet ? 116 : 144;
        let grassB = isBaseHub ? 116 : isHydro || isSnow ? 216 : isHarbor ? 82 : isIndustrial ? 62 : isWet ? 82 : 96;

        const dirtR = isBaseHub ? 78 : isHydro || isSnow ? 152 : isHarbor ? 60 : isIndustrial ? 72 : isWet ? 104 : 138;
        const dirtG = isBaseHub ? 84 : isHydro || isSnow ? 162 : isHarbor ? 68 : isIndustrial ? 68 : isWet ? 92 : 120;
        const dirtB = isBaseHub ? 87 : isHydro || isSnow ? 170 : isHarbor ? 72 : isIndustrial ? 64 : isWet ? 74 : 94;

        if ((isHydro || isSnow) && macro > 0.36 && mudBank < 0.45) {
          const snowMix = Math.min(1, (macro - 0.36) * 2.5);
          grassR += (226 - grassR) * snowMix;
          grassG += (234 - grassG) * snowMix;
          grassB += (242 - grassB) * snowMix;
        }

        const shade = 0.76 + micro * 0.34 + macro * 0.14;
        r = (grassR + (dirtR - grassR) * trailWeight) * shade;
        g = (grassG + (dirtG - grassG) * trailWeight) * shade;
        b = (grassB + (dirtB - grassB) * trailWeight) * shade;

        // Lower roughness on wet mud/rain areas so directional & fire lights glint organically
        if (isWet || isIndustrial || isHarbor) {
          const wetness = Math.max(0, macro - 0.32) * (isIndustrial || isHarbor ? 0.85 : 0.75) + mudBank * 0.4;
          rough = Math.max(0.20, rough - wetness * 0.52);
        } else if (mudBank > 0.25) {
          rough = Math.max(0.32, rough - mudBank * 0.45);
        }
      }

      const idx = (py * size + px) * 4;
      imgCol.data[idx] = Math.max(0, Math.min(255, r | 0));
      imgCol.data[idx + 1] = Math.max(0, Math.min(255, g | 0));
      imgCol.data[idx + 2] = Math.max(0, Math.min(255, b | 0));
      imgCol.data[idx + 3] = 255;

      const bVal = Math.max(0, Math.min(255, ((micro * 0.65 + macro * 0.35) * 255) | 0));
      imgBump.data[idx] = bVal;
      imgBump.data[idx + 1] = bVal;
      imgBump.data[idx + 2] = bVal;
      imgBump.data[idx + 3] = 255;

      const rVal = Math.max(0, Math.min(255, (Math.min(1, rough) * 255) | 0));
      imgRough.data[idx] = rVal;
      imgRough.data[idx + 1] = rVal;
      imgRough.data[idx + 2] = rVal;
      imgRough.data[idx + 3] = 255;
    }
  }

  ctxCol.putImageData(imgCol, 0, 0);
  ctxBump.putImageData(imgBump, 0, 0);
  ctxRough.putImageData(imgRough, 0, 0);

  return {
    map: finalizeTexture(cCol, true, anisotropy, 1, 1),
    bumpMap: finalizeTexture(cBump, false, anisotropy, 1, 1),
    roughnessMap: finalizeTexture(cRough, false, anisotropy, 1, 1),
  };
}

/**
 * Generates a moody post-apocalyptic overcast sky+forest equirectangular canvas texture
 * for PMREMGenerator so water puddles & metals reflect dim clouds rather than a bright studio box.
 */
export function createOvercastEnvTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Failed to create sky env canvas');

  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = y / h; // 0 = zenith, 0.5 = horizon, 1 = nadir
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const warpU = u + (fbmTile(u, v * 2, 4, 3, 701) - 0.5) * 0.14;
      const warpV = v * 2 + (fbmTile(u, v * 2, 4, 3, 743) - 0.5) * 0.14;
      const cloud = fbmTile(warpU, warpV, 6, 4, 881);
      let r: number;
      let g: number;
      let b: number;

      if (v < 0.5) {
        const skyT = 1 - v * 2;
        const baseR = 44 + cloud * 42 + skyT * 18;
        const baseG = 54 + cloud * 46 + skyT * 22;
        const baseB = 56 + cloud * 44 + skyT * 24;
        r = baseR;
        g = baseG;
        b = baseB;
      } else {
        const gndT = (v - 0.5) * 2;
        r = 32 - gndT * 16 + cloud * 8;
        g = 36 - gndT * 18 + cloud * 8;
        b = 28 - gndT * 15 + cloud * 6;
      }

      const idx = (y * w + x) * 4;
      img.data[idx] = Math.max(0, Math.min(255, r | 0));
      img.data[idx + 1] = Math.max(0, Math.min(255, g | 0));
      img.data[idx + 2] = Math.max(0, Math.min(255, b | 0));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a rich, seamless 512x256 sky dome texture with domain-warped cumulus/cirrus cloud banks,
 * cloud ridge lighting, and smooth horizon blending into the scene fog color.
 */
export function createSkyDomeTexture(
  weather: WeatherKind,
  layoutType: string,
  isNight = false,
): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Failed to create sky dome canvas');

  const isSnow = weather === 'snow' || layoutType === 'hydro_plant';
  const isStorm = weather === 'heavy_rain' || layoutType === 'industrial';
  const isCanyon = layoutType === 'canyon_coast';
  const isHarbor = layoutType === 'urban_harbor';
  const isDrizzle = weather === 'drizzle';

  // Horizon fog target colors matching renderer.applyAtmosphere
  const fogHex = isNight
    ? 0x0b1218
    : isSnow
      ? 0x526b80
      : isStorm
        ? 0x222b30
        : isHarbor
          ? 0x22333b
          : isCanyon
            ? 0x6b4b39
            : isDrizzle
              ? 0x34444c
              : 0x465b64;
  const fogR = (fogHex >> 16) & 255;
  const fogG = (fogHex >> 8) & 255;
  const fogB = fogHex & 255;

  // Zenith & mid-sky base gradient
  const zenithR = isNight ? 6 : isSnow ? 62 : isStorm ? 22 : isHarbor ? 24 : isCanyon ? 68 : isDrizzle ? 42 : 52;
  const zenithG = isNight ? 12 : isSnow ? 88 : isStorm ? 30 : isHarbor ? 44 : isCanyon ? 76 : isDrizzle ? 58 : 82;
  const zenithB = isNight ? 22 : isSnow ? 116 : isStorm ? 38 : isHarbor ? 62 : isCanyon ? 104 : isDrizzle ? 72 : 108;

  // Cloud lit top and shadowed base colors
  const cloudLightR = isNight ? 34 : isSnow ? 224 : isStorm ? 116 : isHarbor ? 148 : isCanyon ? 248 : isDrizzle ? 156 : 228;
  const cloudLightG = isNight ? 46 : isSnow ? 236 : isStorm ? 128 : isHarbor ? 174 : isCanyon ? 204 : isDrizzle ? 168 : 222;
  const cloudLightB = isNight ? 68 : isSnow ? 248 : isStorm ? 138 : isHarbor ? 186 : isCanyon ? 156 : isDrizzle ? 176 : 208;

  const cloudDarkR = isNight ? 10 : isSnow ? 112 : isStorm ? 46 : isHarbor ? 52 : isCanyon ? 122 : isDrizzle ? 74 : 96;
  const cloudDarkG = isNight ? 14 : isSnow ? 130 : isStorm ? 56 : isHarbor ? 72 : isCanyon ? 88 : isDrizzle ? 88 : 106;
  const cloudDarkB = isNight ? 24 : isSnow ? 148 : isStorm ? 64 : isHarbor ? 84 : isCanyon ? 82 : isDrizzle ? 98 : 114;

  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1); // 0 = zenith, 0.5 = horizon, 1 = nadir
    const elev = Math.max(0, 1 - v * 2); // 1 at zenith, 0 at horizon

    for (let x = 0; x < w; x++) {
      const u = x / w;

      let r = fogR;
      let g = fogG;
      let b = fogB;

      if (v < 0.54) {
        // Compress noise near horizon for natural perspective foreshortening of cloud deck
        const perspV = v * (0.85 + (1 - elev) * 1.15);
        const warpU = u + (fbmTile(u, perspV, 4, 3, 211) - 0.5) * 0.16;
        const warpV = perspV + (fbmTile(u, perspV, 4, 3, 307) - 0.5) * 0.16;

        const macro = fbmTile(warpU, warpV, 5, 5, 409);
        const detail = fbmTile(warpU * 2.0 + 0.17, warpV * 2.0, 8, 4, 523);
        const cirrus = fbmTile(u * 1.5, perspV * 3.0, 6, 3, 641);

        // Offset sample towards sun to approximate volumetric cloud top vs underside shading
        const sunSample = fbmTile(warpU - 0.018, Math.max(0, warpV - 0.014), 5, 4, 409);
        const ridge = Math.max(0, Math.min(1, 0.55 + (macro - sunSample) * 4.2));

        const coverageThreshold = isNight ? 0.41 : isStorm ? 0.32 : isDrizzle ? 0.36 : isSnow ? 0.38 : 0.44;
        const densityRaw = (macro * 0.68 + detail * 0.32 - coverageThreshold) * 2.6;
        const cloudAlpha = Math.max(0, Math.min(1, densityRaw));
        const cirrusAlpha = Math.max(0, (cirrus - 0.52) * 1.15) * (isNight ? 0.22 : isStorm ? 0.25 : 0.42);

        // Sky background gradient from horizon fog to zenith
        const skyMix = Math.pow(elev, 0.65);
        const skyR = fogR + (zenithR - fogR) * skyMix;
        const skyG = fogG + (zenithG - fogG) * skyMix;
        const skyB = fogB + (zenithB - fogB) * skyMix;

        // Cloud self-shadowed color
        const cR = cloudDarkR + (cloudLightR - cloudDarkR) * ridge;
        const cG = cloudDarkG + (cloudLightG - cloudDarkG) * ridge;
        const cB = cloudDarkB + (cloudLightB - cloudDarkB) * ridge;

        // Blend cirrus first, then main cumulus deck
        let outR = skyR + (cloudLightR - skyR) * cirrusAlpha;
        let outG = skyG + (cloudLightG - skyG) * cirrusAlpha;
        let outB = skyB + (cloudLightB - skyB) * cirrusAlpha;

        if (isNight && v < 0.38 && cloudAlpha < 0.22) {
          const star = hash2(x, y, 919);
          if (star > 0.9962) {
            const twinkle = ((star - 0.9962) / 0.0038) * (1 - cloudAlpha * 3.5);
            outR += 155 * twinkle;
            outG += 170 * twinkle;
            outB += 210 * twinkle;
          }
        }

        outR = outR + (cR - outR) * cloudAlpha;
        outG = outG + (cG - outG) * cloudAlpha;
        outB = outB + (cB - outB) * cloudAlpha;

        // Smoothly fade sky into exact fog color right at the horizon band (v: 0.44 -> 0.54)
        const horizonFade = v < 0.43 ? 1 : Math.max(0, 1 - (v - 0.43) / 0.11);
        const smoothHoriz = horizonFade * horizonFade * (3 - 2 * horizonFade);
        r = fogR + (outR - fogR) * smoothHoriz;
        g = fogG + (outG - fogG) * smoothHoriz;
        b = fogB + (outB - fogB) * smoothHoriz;
      }

      const idx = (y * w + x) * 4;
      img.data[idx] = Math.max(0, Math.min(255, r | 0));
      img.data[idx + 1] = Math.max(0, Math.min(255, g | 0));
      img.data[idx + 2] = Math.max(0, Math.min(255, b | 0));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface WeatherSpriteSet {
  snowCrystal: THREE.CanvasTexture;
  snowRound: THREE.CanvasTexture;
  rainStreak: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates high-detail transparent sprites for precipitation:
 * - snowCrystal: 6-pointed dendritic crystal snowflake
 * - snowRound: soft circular/organic snowflake & dust mote
 * - rainStreak: tapered slanted raindrop streak
 */
export function createWeatherSprites(): WeatherSpriteSet {
  // 1. Detailed 6-pointed Crystal Snowflake (128x128)
  const cSize = 128;
  const cCan = document.createElement('canvas');
  cCan.width = cSize;
  cCan.height = cSize;
  const cCtx = cCan.getContext('2d');
  if (cCtx) {
    const cx = cSize * 0.5;
    const cy = cSize * 0.5;

    // Soft icy halo glow
    const halo = cCtx.createRadialGradient(cx, cy, 4, cx, cy, cSize * 0.46);
    halo.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
    halo.addColorStop(0.45, 'rgba(235, 246, 255, 0.18)');
    halo.addColorStop(1, 'rgba(255, 255, 255, 0)');
    cCtx.fillStyle = halo;
    cCtx.fillRect(0, 0, cSize, cSize);

    // 6-fold hexagonal crystal arms with dendritic barbs
    cCtx.save();
    cCtx.translate(cx, cy);
    cCtx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
    cCtx.lineCap = 'round';
    for (let arm = 0; arm < 6; arm++) {
      cCtx.save();
      cCtx.rotate((arm * Math.PI) / 3);

      // Main radial spine
      cCtx.lineWidth = 3.2;
      cCtx.beginPath();
      cCtx.moveTo(0, 0);
      cCtx.lineTo(0, -48);
      cCtx.stroke();

      // Inner V-barbs
      cCtx.lineWidth = 2.4;
      for (const side of [-1, 1]) {
        cCtx.beginPath();
        cCtx.moveTo(0, -18);
        cCtx.lineTo(side * 12, -28);
        cCtx.stroke();

        // Outer V-barbs
        cCtx.beginPath();
        cCtx.moveTo(0, -32);
        cCtx.lineTo(side * 11, -41);
        cCtx.stroke();
      }
      cCtx.restore();
    }

    // Center hexagonal core crystal
    cCtx.fillStyle = 'rgba(255, 255, 255, 0.98)';
    cCtx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const px = Math.cos(a) * 7.5;
      const py = Math.sin(a) * 7.5;
      if (i === 0) cCtx.moveTo(px, py);
      else cCtx.lineTo(px, py);
    }
    cCtx.closePath();
    cCtx.fill();
    cCtx.restore();
  }
  const snowCrystal = new THREE.CanvasTexture(cCan);
  snowCrystal.colorSpace = THREE.SRGBColorSpace;
  snowCrystal.needsUpdate = true;

  // 2. Soft Round Fluffy Snowflake / Dust Mote (64x64)
  const rSize = 64;
  const rCan = document.createElement('canvas');
  rCan.width = rSize;
  rCan.height = rSize;
  const rCtx = rCan.getContext('2d');
  if (rCtx) {
    const cx = rSize * 0.5;
    const grad = rCtx.createRadialGradient(cx, cx, 2, cx, cx, cx - 2);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
    grad.addColorStop(0.38, 'rgba(245, 250, 255, 0.78)');
    grad.addColorStop(0.72, 'rgba(225, 240, 255, 0.28)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    rCtx.fillStyle = grad;
    rCtx.fillRect(0, 0, rSize, rSize);
  }
  const snowRound = new THREE.CanvasTexture(rCan);
  snowRound.colorSpace = THREE.SRGBColorSpace;
  snowRound.needsUpdate = true;

  // 3. Raindrop Streak (32x128)
  const rainCan = document.createElement('canvas');
  rainCan.width = 32;
  rainCan.height = 128;
  const rainCtx = rainCan.getContext('2d');
  if (rainCtx) {
    const grad = rainCtx.createLinearGradient(16, 4, 16, 124);
    grad.addColorStop(0, 'rgba(210, 228, 240, 0)');
    grad.addColorStop(0.35, 'rgba(210, 228, 240, 0.65)');
    grad.addColorStop(0.85, 'rgba(230, 244, 255, 0.92)');
    grad.addColorStop(1, 'rgba(230, 244, 255, 0)');
    rainCtx.strokeStyle = grad;
    rainCtx.lineWidth = 3.2;
    rainCtx.lineCap = 'round';
    rainCtx.beginPath();
    rainCtx.moveTo(19, 8);
    rainCtx.lineTo(13, 120);
    rainCtx.stroke();
  }
  const rainStreak = new THREE.CanvasTexture(rainCan);
  rainStreak.colorSpace = THREE.SRGBColorSpace;
  rainStreak.needsUpdate = true;

  return {
    snowCrystal,
    snowRound,
    rainStreak,
    dispose: () => {
      snowCrystal.dispose();
      snowRound.dispose();
      rainStreak.dispose();
    },
  };
}


import * as THREE from 'three';
import type { WorldData } from '../types/game';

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
    const base = 84 + agg * 30 + patch * 22 - crack * 52;
    return {
      r: base + 3,
      g: base + 2,
      b: base,
      bump: Math.max(0, 0.52 + agg * 0.34 - crack * 0.52),
      rough: Math.max(0.32, 0.86 - patch * 0.18 + crack * 0.12),
    };
  });

  const concrete = generatePbrMaps(256, anisotropy, 2, (u, v) => {
    const n = fbmTile(u, v, 8, 4, 61);
    const fine = fbmTile(u, v, 24, 2, 77);
    const grimeStreak = Math.max(0, fbmTile(u, v * 0.25, 8, 3, 105) - 0.52) * 1.4;
    const base = 112 + n * 38 + fine * 14 - grimeStreak * 48;
    return {
      r: base,
      g: base - 3,
      b: base - 9,
      bump: 0.45 + fine * 0.35 + n * 0.2,
      rough: Math.min(0.98, 0.78 + fine * 0.14 + grimeStreak * 0.12),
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
    },
  };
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
      let trailWeight = organicDirt * (isIndustrial ? 0.62 : 0.45);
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
          trailWeight = Math.max(trailWeight, 0.65);
          break;
        }
      }

      // Distinct biome terrain palettes
      let grassR = isHydro || isSnow ? 190 : isIndustrial ? 64 : isWet ? 98 : 124;
      let grassG = isHydro || isSnow ? 204 : isIndustrial ? 70 : isWet ? 116 : 144;
      let grassB = isHydro || isSnow ? 216 : isIndustrial ? 62 : isWet ? 82 : 96;

      let dirtR = isHydro || isSnow ? 152 : isIndustrial ? 72 : isWet ? 104 : 138;
      let dirtG = isHydro || isSnow ? 162 : isIndustrial ? 68 : isWet ? 92 : 120;
      let dirtB = isHydro || isSnow ? 170 : isIndustrial ? 64 : isWet ? 74 : 94;

      if ((isHydro || isSnow) && macro > 0.36 && mudBank < 0.45) {
        const snowMix = Math.min(1, (macro - 0.36) * 2.5);
        grassR += (226 - grassR) * snowMix;
        grassG += (234 - grassG) * snowMix;
        grassB += (242 - grassB) * snowMix;
      }

      const shade = 0.76 + micro * 0.34 + macro * 0.14;
      const r = (grassR + (dirtR - grassR) * trailWeight) * shade;
      const g = (grassG + (dirtG - grassG) * trailWeight) * shade;
      const b = (grassB + (dirtB - grassB) * trailWeight) * shade;

      // Lower roughness on wet mud/rain areas so directional & fire lights glint organically
      let rough = 0.88 - trailWeight * 0.12 + (1 - micro) * 0.08;
      if (isWet || isIndustrial) {
        const wetness = Math.max(0, macro - 0.32) * (isIndustrial ? 0.85 : 0.75) + mudBank * 0.4;
        rough = Math.max(0.20, rough - wetness * 0.52);
      } else if (mudBank > 0.25) {
        rough = Math.max(0.32, rough - mudBank * 0.45);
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
      const cloud = fbmTile(u, v * 2, 6, 4, 881);
      let r: number;
      let g: number;
      let b: number;

      if (v < 0.5) {
        const skyT = 1 - v * 2;
        const baseR = 38 + cloud * 34 + skyT * 14;
        const baseG = 46 + cloud * 38 + skyT * 18;
        const baseB = 42 + cloud * 34 + skyT * 20;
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


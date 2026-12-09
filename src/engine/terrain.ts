import type { LevelConfig, TerrainPad, WorldData } from '../types/game';

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Deterministic canyon & highland relief height function (in gameplay units; WORLD_SCALE = 0.05 -> 20u = 1m).
 * Designed for 'canyon_coast' (Sector 04): sunken oasis river channel in the center,
 * low canyon floor at spawn, terraced mesas & rolling sierra ridges rising toward the north fortress.
 */
export function computeAmbientReliefHeight(
  x: number,
  y: number,
  worldSize: number,
  streamY: number,
  streamHalfW: number,
): number {
  // Base highland gradient: rises smoothly from South (+8u valley) toward North (+72u highland)
  const northT = 1 - Math.max(0, Math.min(1, y / Math.max(1, worldSize)));
  const valleySlope = smoothstep(0.05, 0.92, northT) * 66;

  // Rolling canyon ridges & coastal bluffs (walkable smooth undulations)
  const macroRidge =
    Math.sin(x * 0.0029 + 0.4) * Math.cos(y * 0.0024 - 0.3) * 26 +
    Math.sin((x + y) * 0.0021) * 16 +
    Math.cos((x - y) * 0.0033 + 1.1) * 12;

  // Elevated plateau mesas (Western Bluff, Central Mesa, Eastern Overlook, NE Summit)
  const plateauBump = (cx: number, cy: number, rx: number, ry: number, height: number): number => {
    const dx = (x - cx) / rx;
    const dy = (y - cy) / ry;
    const d = Math.hypot(dx, dy);
    return (1 - smoothstep(0.45, 1.0, d)) * height;
  };

  const mesaWest = plateauBump(720, 2240, 420, 320, 46);
  const mesaCenter = plateauBump(1580, 980, 460, 360, 48);
  const mesaEast = plateauBump(2500, 1080, 420, 360, 44);
  const mesaSouthEast = plateauBump(2460, 2480, 440, 340, 38);
  const summitFort = plateauBump(2860, 340, 380, 320, 42);

  let h = 14 + valleySlope + macroRidge + mesaWest + mesaCenter + mesaEast + mesaSouthEast + summitFort;

  // Carve sunken oasis river canyon along streamY
  if (streamHalfW > 0) {
    const distStream = Math.abs(y - streamY);
    const channelWall = smoothstep(streamHalfW * 0.72, streamHalfW + 175, distStream);
    // Gorge bottom sits at -22u (water sits at -10u) and smoothly ramps up to surrounding banks
    h = -22 + (h + 22) * channelWall;
  }

  return h;
}

/**
 * Pre-bakes terrain height into a uniform bilinear lookup grid so getTerrainHeight runs in O(1)
 * instead of iterating all terrainPads + trig per query.
 */
export function bakeTerrainHeightGrid(
  world: Pick<
    WorldData,
    'hasRelief' | 'terrainPads' | 'config' | 'streamY' | 'streamHalfW' | 'terrainGrid' | 'terrainGridCols' | 'terrainGridMin' | 'terrainGridSpan'
  >,
  cols = 201,
): void {
  if (!world.hasRelief) {
    world.terrainGrid = undefined;
    world.terrainGridCols = undefined;
    return;
  }
  const margin = 1400;
  const minCoord = -margin;
  const span = world.config.worldSize + margin * 2;
  const grid = new Float32Array(cols * cols);

  // Temporarily clear grid while sampling exact analytical + pad height
  world.terrainGrid = undefined;
  world.terrainGridCols = undefined;

  for (let gy = 0; gy < cols; gy++) {
    const wy = minCoord + (gy / (cols - 1)) * span;
    for (let gx = 0; gx < cols; gx++) {
      const wx = minCoord + (gx / (cols - 1)) * span;
      grid[gy * cols + gx] = computeExactReliefHeight(world, wx, wy);
    }
  }

  world.terrainGrid = grid;
  world.terrainGridCols = cols;
  world.terrainGridMin = minCoord;
  world.terrainGridSpan = span;
}

function computeExactReliefHeight(
  world: Pick<WorldData, 'hasRelief' | 'terrainPads' | 'config' | 'streamY' | 'streamHalfW'>,
  x: number,
  y: number,
): number {
  let h = computeAmbientReliefHeight(
    x,
    y,
    world.config.worldSize,
    world.streamY,
    world.streamHalfW,
  );

  const pads = world.terrainPads;
  if (pads && pads.length > 0) {
    let totalW = 0;
    let weightedH = 0;
    let maxInfluence = 0;

    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      const dx = x - p.x;
      const dy = y - p.y;
      if (Math.abs(dx) >= p.outerR || Math.abs(dy) >= p.outerR) continue;
      const d = Math.hypot(dx, dy);
      if (d >= p.outerR) continue;
      const w = d <= p.innerR ? 1 : 1 - smoothstep(p.innerR, p.outerR, d);
      if (w > 0) {
        totalW += w;
        weightedH += p.h * w;
        if (w > maxInfluence) maxInfluence = w;
      }
    }

    if (totalW > 0) {
      const targetPadH = weightedH / totalW;
      h = h + (targetPadH - h) * maxInfluence;
    }
  }

  return h;
}

/**
 * Queries terrain height in gameplay units at world coordinates (x, y).
 * Uses O(1) bilinear grid interpolation on relief maps once baked; returns 0 on flat maps.
 */
export function getTerrainHeight(
  world:
    | Pick<
        WorldData,
        'hasRelief' | 'terrainPads' | 'config' | 'streamY' | 'streamHalfW' | 'terrainGrid' | 'terrainGridCols' | 'terrainGridMin' | 'terrainGridSpan'
      >
    | null
    | undefined,
  x: number,
  y: number,
): number {
  if (!world || !world.hasRelief) return 0;

  const grid = world.terrainGrid;
  const cols = world.terrainGridCols;
  if (grid && cols && cols > 1) {
    const min = world.terrainGridMin ?? 0;
    const span = world.terrainGridSpan ?? world.config.worldSize;
    const fx = Math.max(0, Math.min(cols - 1.0001, ((x - min) / span) * (cols - 1)));
    const fy = Math.max(0, Math.min(cols - 1.0001, ((y - min) / span) * (cols - 1)));
    const ix = fx | 0;
    const iy = fy | 0;
    const tx = fx - ix;
    const ty = fy - iy;
    const row0 = iy * cols + ix;
    const row1 = row0 + cols;
    const h00 = grid[row0];
    const h10 = grid[row0 + 1];
    const h01 = grid[row1];
    const h11 = grid[row1 + 1];
    const hx0 = h00 + (h10 - h00) * tx;
    const hx1 = h01 + (h11 - h01) * tx;
    return hx0 + (hx1 - hx0) * ty;
  }

  return computeExactReliefHeight(world, x, y);
}

/**
 * Returns the bridge deck elevation in gameplay units if (x, y) is over a bridge, else null.
 * Matches sceneBuilders bridge deck top surface (brY + 0.18m = +3.6u).
 */
export function getBridgeDeckWorldZ(
  world:
    | Pick<
        WorldData,
        'hasRelief' | 'terrainPads' | 'config' | 'streamY' | 'streamHalfW' | 'bridges' | 'terrainGrid' | 'terrainGridCols' | 'terrainGridMin' | 'terrainGridSpan'
      >
    | null
    | undefined,
  x: number,
  y: number,
): number | null {
  if (!world || !world.bridges || world.bridges.length === 0) return null;
  for (let i = 0; i < world.bridges.length; i++) {
    const br = world.bridges[i];
    if (Math.abs(x - br.x) <= br.hw && Math.abs(y - br.y) <= br.hd) {
      const distEnd = br.hd - Math.abs(y - br.y);
      const rampT = Math.max(0, Math.min(1, distEnd / 18));
      const baseTerrain = getTerrainHeight(world, x, y);
      if (!world.hasRelief) {
        return 3.6 * rampT;
      }
      const northBank = getTerrainHeight(world, br.x, br.y - br.hd - 10);
      const southBank = getTerrainHeight(world, br.x, br.y + br.hd + 10);
      const flatDeck = Math.max(northBank, southBank) + 3.6;
      return baseTerrain + (flatDeck - baseTerrain) * rampT;
    }
  }
  return null;
}

/**
 * Returns walkable ground surface height in gameplay units (terrain or bridge deck above gorge).
 */
export function getGroundWorldZ(
  world:
    | Pick<
        WorldData,
        'hasRelief' | 'terrainPads' | 'config' | 'streamY' | 'streamHalfW' | 'bridges' | 'terrainGrid' | 'terrainGridCols' | 'terrainGridMin' | 'terrainGridSpan'
      >
    | null
    | undefined,
  x: number,
  y: number,
): number {
  const terrainZ = getTerrainHeight(world, x, y);
  const bridgeZ = getBridgeDeckWorldZ(world, x, y);
  return bridgeZ !== null ? Math.max(terrainZ, bridgeZ) : terrainZ;
}

/**
 * Computes highest horizontal support surface offset above getGroundWorldZ(world, x, y)
 * that an entity at relative elevation `currentRelZ` can stand on (crates, vehicles, intact barrels, building roofs).
 */
export function getWalkableSupportOffsetZ(
  world: WorldData | null | undefined,
  x: number,
  y: number,
  currentRelZ: number,
  entityRadius = 11,
): number {
  if (!world) return 0;

  let support = 0;
  const terrainZ = getTerrainHeight(world, x, y);
  const baseGroundZ = getGroundWorldZ(world, x, y);

  const footMargin = entityRadius * 0.45;
  const obs = world.obstacles;

  for (let i = 0; i < obs.length; i++) {
    const o = obs[i];
    if (o.type === 'crate') {
      if (o.h > 68) continue; // Ignore tall multi-story GLB landmarks
      const bound = Math.max(o.hw, o.hd) + footMargin + 6;
      if (Math.abs(x - o.x) > bound || Math.abs(y - o.y) > bound) continue;

      let inside = false;
      if (o.rot && Math.abs(o.rot) > 0.0001) {
        const cos = Math.cos(-o.rot);
        const sin = Math.sin(-o.rot);
        const dx = x - o.x;
        const dy = y - o.y;
        const lx = Math.abs(dx * cos - dy * sin);
        const ly = Math.abs(dx * sin + dy * cos);
        inside = lx <= o.hw + footMargin && ly <= o.hd + footMargin;
      } else {
        inside = Math.abs(x - o.x) <= o.hw + footMargin && Math.abs(y - o.y) <= o.hd + footMargin;
      }

      const relTop = Math.max(0, terrainZ + o.h - baseGroundZ);
      if (inside && currentRelZ >= relTop - 9 && relTop > support) {
        support = relTop;
      }
    } else if (o.type === 'vehicle') {
      if (o.destroyed) continue;
      const relTop = Math.max(0, terrainZ + o.h - baseGroundZ);
      if (
        Math.abs(x - o.x) <= o.hw + footMargin &&
        Math.abs(y - o.y) <= o.hd + footMargin &&
        currentRelZ >= relTop - 9 &&
        relTop > support
      ) {
        support = relTop;
      }
    } else if (o.type === 'barrel') {
      if (o.destroyed) continue;
      const dx = x - o.x;
      const dy = y - o.y;
      const rad = o.r + footMargin;
      const relTop = Math.max(0, terrainZ + o.h - baseGroundZ);
      if (dx * dx + dy * dy <= rad * rad && currentRelZ >= relTop - 8 && relTop > support) {
        support = relTop;
      }
    } else if (o.type === 'building') {
      const roofOverhang = 6;
      const inside =
        Math.abs(x - o.x) <= o.hw - 2 &&
        Math.abs(y - o.y) <= o.hd - 2;
      const roofTop = Math.max(0, terrainZ + o.h + 5.5 - baseGroundZ);
      if (inside) {
        // When inside the building, do NOT snap to roof top unless already standing on the roof
        if (currentRelZ >= roofTop - 6 && roofTop > support) {
          support = roofTop;
        }
      } else if (
        Math.abs(x - o.x) <= o.hw + roofOverhang &&
        Math.abs(y - o.y) <= o.hd + roofOverhang
      ) {
        if (currentRelZ >= roofTop - 10 && roofTop > support) {
          support = roofTop;
        }
      }
    }
  }

  return support;
}

/**
 * Helper used during buildWorld to sample terrain height including already-registered pads.
 */
export function sampleReliefWithPads(
  config: LevelConfig,
  streamY: number,
  streamHalfW: number,
  pads: TerrainPad[],
  x: number,
  y: number,
): number {
  return computeExactReliefHeight(
    {
      hasRelief: true,
      terrainPads: pads,
      config,
      streamY,
      streamHalfW,
    },
    x,
    y,
  );
}

/**
 * Approximates horizontal terrain gradient (dz/dx, dz/dy) in gameplay units per gameplay unit.
 */
export function getTerrainSlope(
  world:
    | Pick<
        WorldData,
        'hasRelief' | 'terrainPads' | 'config' | 'streamY' | 'streamHalfW' | 'terrainGrid' | 'terrainGridCols' | 'terrainGridMin' | 'terrainGridSpan'
      >
    | null
    | undefined,
  x: number,
  y: number,
): { dx: number; dy: number; mag: number } {
  if (!world || !world.hasRelief) {
    return { dx: 0, dy: 0, mag: 0 };
  }
  const eps = 12;
  const hx1 = getTerrainHeight(world, x + eps, y);
  const hx0 = getTerrainHeight(world, x - eps, y);
  const hy1 = getTerrainHeight(world, x, y + eps);
  const hy0 = getTerrainHeight(world, x, y - eps);
  const dx = (hx1 - hx0) / (eps * 2);
  const dy = (hy1 - hy0) / (eps * 2);
  return { dx, dy, mag: Math.hypot(dx, dy) };
}

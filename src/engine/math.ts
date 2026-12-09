import type { BridgeRect, BuildingObstacle, WorldData, WorldObstacle } from '../types/game';
import { getTerrainHeight } from './terrain';

export const rnd = (min: number, max: number): number => min + Math.random() * (max - min);

export function createRng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function worldToScreen(
  x: number,
  y: number,
  z: number,
  ox: number,
  oy: number,
): [number, number] {
  return [x - y + ox, (x + y) * 0.5 - z + oy];
}

export function screenToWorldAim(
  sx: number,
  sy: number,
  ox: number,
  oy: number,
  viewW: number,
  viewH: number,
  zoom: number,
  heightOffset = 16,
): { x: number; y: number } {
  const unzoomedX = viewW * 0.5 + (sx - viewW * 0.5) / zoom;
  const unzoomedY = viewH * 0.5 + (sy - viewH * 0.5) / zoom;
  const u = unzoomedX - ox;
  const v = (unzoomedY + heightOffset - oy) * 2;
  return {
    x: (v + u) * 0.5,
    y: (v - u) * 0.5,
  };
}

export interface WallRect {
  side: 'north' | 'west' | 'east' | 'south-left' | 'south-right';
  x: number;
  y: number;
  hw: number;
  hd: number;
}

export function getBuildingWalls(b: BuildingObstacle): WallRect[] {
  const ht = b.wallThickness * 0.5;
  const walls: WallRect[] = [
    { side: 'north', x: b.x, y: b.y - b.hd + ht, hw: b.hw, hd: ht },
    { side: 'west', x: b.x - b.hw + ht, y: b.y, hw: ht, hd: b.hd },
    { side: 'east', x: b.x + b.hw - ht, y: b.y, hw: ht, hd: b.hd },
  ];

  const leftEdge = b.x - b.hw;
  const rightEdge = b.x + b.hw;
  const doorLeft = b.doorX - b.doorHalfW;
  const doorRight = b.doorX + b.doorHalfW;

  const leftW = doorLeft - leftEdge;
  if (leftW > 2) {
    walls.push({
      side: 'south-left',
      x: leftEdge + leftW * 0.5,
      y: b.y + b.hd - ht,
      hw: leftW * 0.5,
      hd: ht,
    });
  }

  const rightW = rightEdge - doorRight;
  if (rightW > 2) {
    walls.push({
      side: 'south-right',
      x: doorRight + rightW * 0.5,
      y: b.y + b.hd - ht,
      hw: rightW * 0.5,
      hd: ht,
    });
  }

  return walls;
}

function resolveRectCollision(
  entity: { x: number; y: number; r: number },
  rx: number,
  ry: number,
  rhw: number,
  rhd: number,
): void {
  const cx = Math.max(rx - rhw, Math.min(entity.x, rx + rhw));
  const cy = Math.max(ry - rhd, Math.min(entity.y, ry + rhd));
  const dx = entity.x - cx;
  const dy = entity.y - cy;
  const d = Math.hypot(dx, dy);
  if (d < entity.r) {
    if (d > 0.0001) {
      entity.x = cx + (dx / d) * entity.r;
      entity.y = cy + (dy / d) * entity.r;
    } else {
      const penX = rhw - Math.abs(entity.x - rx);
      const penY = rhd - Math.abs(entity.y - ry);
      if (penX < penY) {
        entity.x = rx + (entity.x >= rx ? 1 : -1) * (rhw + entity.r);
      } else {
        entity.y = ry + (entity.y >= ry ? 1 : -1) * (rhd + entity.r);
      }
    }
  }
}

function resolveOrientedRectCollision(
  entity: { x: number; y: number; r: number },
  rx: number,
  ry: number,
  rhw: number,
  rhd: number,
  rot: number,
): void {
  if (Math.abs(rot) < 0.0001) {
    resolveRectCollision(entity, rx, ry, rhw, rhd);
    return;
  }
  const cos = Math.cos(-rot);
  const sin = Math.sin(-rot);
  const dxW = entity.x - rx;
  const dyW = entity.y - ry;
  const lx = dxW * cos - dyW * sin;
  const ly = dxW * sin + dyW * cos;

  const cx = Math.max(-rhw, Math.min(lx, rhw));
  const cy = Math.max(-rhd, Math.min(ly, rhd));
  const dlx = lx - cx;
  const dly = ly - cy;
  const d = Math.hypot(dlx, dly);
  if (d < entity.r) {
    let targetLx = lx;
    let targetLy = ly;
    if (d > 0.0001) {
      targetLx = cx + (dlx / d) * entity.r;
      targetLy = cy + (dly / d) * entity.r;
    } else {
      const penX = rhw - Math.abs(lx);
      const penY = rhd - Math.abs(ly);
      if (penX < penY) {
        targetLx = (lx >= 0 ? 1 : -1) * (rhw + entity.r);
      } else {
        targetLy = (ly >= 0 ? 1 : -1) * (rhd + entity.r);
      }
    }
    const pushX = targetLx - lx;
    const pushY = targetLy - ly;
    const wCos = Math.cos(rot);
    const wSin = Math.sin(rot);
    entity.x += pushX * wCos - pushY * wSin;
    entity.y += pushX * wSin + pushY * wCos;
  }
}

export function isOnBridge(x: number, y: number, bridges: BridgeRect[]): boolean {
  for (const br of bridges) {
    if (Math.abs(x - br.x) <= br.hw && Math.abs(y - br.y) <= br.hd) {
      return true;
    }
  }
  return false;
}

function isObstacleClearedByJump(o: WorldObstacle, jumpZ: number, entity?: { x: number; y: number }): boolean {
  if (o.noJumpOver) return false;
  if (jumpZ < 8) return false;
  if (o.type === 'building') {
    if (entity) {
      const inside =
        Math.abs(entity.x - o.x) <= o.hw - 2 &&
        Math.abs(entity.y - o.y) <= o.hd - 2;
      if (inside && jumpZ < o.h + 2) {
        return false;
      }
    }
    return jumpZ >= o.h - 6;
  }
  if (o.type === 'fence') {
    return jumpZ >= Math.min(10, o.h * 0.42);
  }
  if (o.type === 'barrel') {
    return !o.destroyed && jumpZ >= o.h - 8;
  }
  if (o.type === 'crate') {
    return Boolean(o.isLootCrate) && o.h <= 32 && jumpZ >= o.h - 9;
  }
  if (o.type === 'vehicle') {
    return !o.destroyed && jumpZ >= o.h - 9;
  }
  if (o.type === 'rock') {
    return o.r <= 20 && jumpZ >= 11;
  }
  return false;
}

export function resolveObstacleCollisions(
  entity: { x: number; y: number; r: number; jumpZ?: number },
  obstacles: WorldObstacle[],
  worldSize: number,
  streamY = -9999,
  streamHalfW = 0,
  bridges: BridgeRect[] = [],
): void {
  const jumpZ = entity.jumpZ ?? 0;
  const er = entity.r;

  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (jumpZ > 0 && isObstacleClearedByJump(o, jumpZ, entity)) {
      continue;
    }
    if (o.type === 'building') {
      if (Math.abs(entity.x - o.x) > o.hw + er + 4 || Math.abs(entity.y - o.y) > o.hd + er + 4) {
        continue;
      }
      for (const w of getBuildingWalls(o)) {
        resolveRectCollision(entity, w.x, w.y, w.hw, w.hd);
      }
    } else if (o.type === 'fence') {
      const bound = o.hw + o.hd + er + 4;
      if (Math.abs(entity.x - o.x) > bound || Math.abs(entity.y - o.y) > bound) continue;
      resolveOrientedRectCollision(entity, o.x, o.y, o.hw, o.hd, o.rot);
    } else if (o.type === 'crate') {
      const bound = Math.max(o.hw, o.hd) * 1.45 + er + 4;
      if (Math.abs(entity.x - o.x) > bound || Math.abs(entity.y - o.y) > bound) continue;
      if (o.rot && Math.abs(o.rot) > 0.0001) {
        resolveOrientedRectCollision(entity, o.x, o.y, o.hw, o.hd, o.rot);
      } else {
        resolveRectCollision(entity, o.x, o.y, o.hw, o.hd);
      }
    } else if (o.type === 'vehicle') {
      if (Math.abs(entity.x - o.x) > o.hw + er + 4 || Math.abs(entity.y - o.y) > o.hd + er + 4) {
        continue;
      }
      resolveRectCollision(entity, o.x, o.y, o.hw, o.hd);
    } else if (o.type === 'barrel') {
      if (o.destroyed) continue;
      const minDist = o.r + er;
      const dx = entity.x - o.x;
      const dy = entity.y - o.y;
      if (Math.abs(dx) >= minDist || Math.abs(dy) >= minDist) continue;
      const d = Math.hypot(dx, dy);
      if (d < minDist && d > 0.0001) {
        entity.x = o.x + (dx / d) * minDist;
        entity.y = o.y + (dy / d) * minDist;
      }
    } else {
      const minDist = o.r + er;
      const dx = entity.x - o.x;
      const dy = entity.y - o.y;
      if (Math.abs(dx) >= minDist || Math.abs(dy) >= minDist) continue;
      const d = Math.hypot(dx, dy);
      if (d < minDist && d > 0.0001) {
        entity.x = o.x + (dx / d) * minDist;
        entity.y = o.y + (dy / d) * minDist;
      }
    }
  }

  // Keep entities out of deep creek water unless crossing a bridge (and guard bridge side rails)
  if (streamHalfW > 0) {
    const onBridge = isOnBridge(entity.x, entity.y, bridges);
    if (!onBridge) {
      const distFromStream = entity.y - streamY;
      const limit = streamHalfW + er;
      if (Math.abs(distFromStream) < limit) {
        entity.y = distFromStream >= 0 ? streamY + limit : streamY - limit;
      }
    } else {
      // Prevent clipping through bridge concrete guardrails along the entire deck length
      const railInset = 4.0;
      for (const br of bridges) {
        if (Math.abs(entity.x - br.x) <= br.hw + 8 && Math.abs(entity.y - br.y) <= br.hd - 6) {
          const minX = br.x - br.hw + railInset + er;
          const maxX = br.x + br.hw - railInset - er;
          if (minX <= maxX) {
            entity.x = Math.max(minX, Math.min(maxX, entity.x));
          }
        }
      }
    }
  }

  entity.x = Math.max(er, Math.min(worldSize - er, entity.x));
  entity.y = Math.max(er, Math.min(worldSize - er, entity.y));
}

export function isPointBlocked(
  x: number,
  y: number,
  obstacles: WorldObstacle[],
  z?: number,
  world?: WorldData,
): boolean {
  const hasRelief = Boolean(world?.hasRelief);

  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];

    if (o.type === 'fence') {
      // Low open-rail wooden fences block movement, not bullets overhead
      continue;
    }

    if (o.type === 'building') {
      if (Math.abs(x - o.x) > o.hw + 2 || Math.abs(y - o.y) > o.hd + 2) continue;
      const localZ =
        z === undefined ? undefined : hasRelief ? z - getTerrainHeight(world, o.x, o.y) : z;
      if (localZ !== undefined && localZ > o.h + 8) continue;
      for (const w of getBuildingWalls(o)) {
        if (Math.abs(x - w.x) < w.hw && Math.abs(y - w.y) < w.hd) return true;
      }
    } else if (o.type === 'crate') {
      const bound = Math.max(o.hw, o.hd) * 1.45 + 2;
      if (Math.abs(x - o.x) > bound || Math.abs(y - o.y) > bound) continue;
      const localZ =
        z === undefined ? undefined : hasRelief ? z - getTerrainHeight(world, o.x, o.y) : z;
      if (localZ !== undefined && localZ > o.h) continue;
      if (o.rot && Math.abs(o.rot) > 0.0001) {
        const cos = Math.cos(-o.rot);
        const sin = Math.sin(-o.rot);
        const dx = x - o.x;
        const dy = y - o.y;
        const lx = dx * cos - dy * sin;
        const ly = dx * sin + dy * cos;
        if (Math.abs(lx) < o.hw && Math.abs(ly) < o.hd) return true;
      } else {
        if (Math.abs(x - o.x) < o.hw && Math.abs(y - o.y) < o.hd) return true;
      }
    } else if (o.type === 'vehicle') {
      if (Math.abs(x - o.x) > o.hw + 2 || Math.abs(y - o.y) > o.hd + 2) continue;
      const localZ =
        z === undefined ? undefined : hasRelief ? z - getTerrainHeight(world, o.x, o.y) : z;
      if (localZ !== undefined && localZ > o.h) continue;
      if (Math.abs(x - o.x) < o.hw && Math.abs(y - o.y) < o.hd) return true;
    } else if (o.type === 'barrel') {
      if (o.destroyed) continue;
      const dx = x - o.x;
      const dy = y - o.y;
      if (Math.abs(dx) >= o.r || Math.abs(dy) >= o.r) continue;
      const localZ =
        z === undefined ? undefined : hasRelief ? z - getTerrainHeight(world, o.x, o.y) : z;
      if (localZ !== undefined && localZ > o.h) continue;
      if (dx * dx + dy * dy < o.r * o.r) return true;
    } else if (o.type === 'rock') {
      const dx = x - o.x;
      const dy = y - o.y;
      if (Math.abs(dx) >= o.r || Math.abs(dy) >= o.r) continue;
      const localZ =
        z === undefined ? undefined : hasRelief ? z - getTerrainHeight(world, o.x, o.y) : z;
      if (localZ !== undefined && localZ > o.r * 1.4) continue;
      if (dx * dx + dy * dy < o.r * o.r) return true;
    } else {
      const dx = x - o.x;
      const dy = y - o.y;
      if (Math.abs(dx) >= o.r || Math.abs(dy) >= o.r) continue;
      const localZ =
        z === undefined ? undefined : hasRelief ? z - getTerrainHeight(world, o.x, o.y) : z;
      if (localZ !== undefined && localZ > 120) continue;
      if (dx * dx + dy * dy < o.r * o.r) return true;
    }
  }
  return false;
}
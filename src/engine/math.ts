import type { BridgeRect, BuildingObstacle, WorldObstacle } from '../types/game';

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
      entity.x += entity.r;
    }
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

export function resolveObstacleCollisions(
  entity: { x: number; y: number; r: number },
  obstacles: WorldObstacle[],
  worldSize: number,
  streamY = -9999,
  streamHalfW = 0,
  bridges: BridgeRect[] = [],
): void {
  for (const o of obstacles) {
    if (o.type === 'building') {
      for (const w of getBuildingWalls(o)) {
        resolveRectCollision(entity, w.x, w.y, w.hw, w.hd);
      }
    } else if (o.type === 'crate' || o.type === 'vehicle') {
      resolveRectCollision(entity, o.x, o.y, o.hw, o.hd);
    } else if (o.type === 'barrel') {
      if (o.destroyed) continue;
      const dx = entity.x - o.x;
      const dy = entity.y - o.y;
      const d = Math.hypot(dx, dy);
      const minDist = o.r + entity.r;
      if (d < minDist && d > 0.0001) {
        entity.x = o.x + (dx / d) * minDist;
        entity.y = o.y + (dy / d) * minDist;
      }
    } else {
      const dx = entity.x - o.x;
      const dy = entity.y - o.y;
      const d = Math.hypot(dx, dy);
      const minDist = o.r + entity.r;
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
      const limit = streamHalfW + entity.r;
      if (Math.abs(distFromStream) < limit) {
        entity.y = distFromStream >= 0 ? streamY + limit : streamY - limit;
      }
    } else {
      // Prevent walking off the left/right edges of the bridge into the water
      for (const br of bridges) {
        if (Math.abs(entity.x - br.x) <= br.hw + 8 && Math.abs(entity.y - br.y) <= br.hd) {
          if (Math.abs(entity.y - streamY) < streamHalfW - 4) {
            entity.x = Math.max(br.x - br.hw + entity.r, Math.min(br.x + br.hw - entity.r, entity.x));
          }
        }
      }
    }
  }

  entity.x = Math.max(entity.r, Math.min(worldSize - entity.r, entity.x));
  entity.y = Math.max(entity.r, Math.min(worldSize - entity.r, entity.y));
}

export function isPointBlocked(x: number, y: number, obstacles: WorldObstacle[]): boolean {
  for (const o of obstacles) {
    if (o.type === 'building') {
      for (const w of getBuildingWalls(o)) {
        if (Math.abs(x - w.x) < w.hw && Math.abs(y - w.y) < w.hd) return true;
      }
    } else if (o.type === 'crate' || o.type === 'vehicle') {
      if (Math.abs(x - o.x) < o.hw && Math.abs(y - o.y) < o.hd) return true;
    } else if (o.type === 'barrel') {
      if (!o.destroyed && Math.hypot(x - o.x, y - o.y) < o.r) return true;
    } else {
      if (Math.hypot(x - o.x, y - o.y) < o.r) return true;
    }
  }
  return false;
}

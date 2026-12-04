import type { WorldObstacle } from '../types/game';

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
  heightOffset = 16,
): { x: number; y: number } {
  const u = sx - ox;
  const v = (sy + heightOffset - oy) * 2;
  return {
    x: (v + u) * 0.5,
    y: (v - u) * 0.5,
  };
}

export function resolveObstacleCollisions(
  entity: { x: number; y: number; r: number },
  obstacles: WorldObstacle[],
  worldSize: number,
): void {
  for (const o of obstacles) {
    if (o.type === 'building' || o.type === 'crate') {
      const cx = Math.max(o.x - o.hw, Math.min(entity.x, o.x + o.hw));
      const cy = Math.max(o.y - o.hd, Math.min(entity.y, o.y + o.hd));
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
  entity.x = Math.max(entity.r, Math.min(worldSize - entity.r, entity.x));
  entity.y = Math.max(entity.r, Math.min(worldSize - entity.r, entity.y));
}

export function isPointBlocked(x: number, y: number, obstacles: WorldObstacle[]): boolean {
  for (const o of obstacles) {
    if (o.type === 'building' || o.type === 'crate') {
      if (Math.abs(x - o.x) < o.hw && Math.abs(y - o.y) < o.hd) return true;
    } else {
      if (Math.hypot(x - o.x, y - o.y) < o.r) return true;
    }
  }
  return false;
}

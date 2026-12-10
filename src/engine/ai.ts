import { ENEMY_DEFS } from '../data/enemies';
import type { EnemyInstance } from '../types/enemies';
import type { PlayerState, WorldData } from '../types/game';
import { getBuildingWalls, isOnBridge, isPointBlocked } from './math';
import { getTerrainHeight } from './terrain';

const INF = 0x3fffffff;

const DIRS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 10],
  [-1, 0, 10],
  [0, 1, 10],
  [0, -1, 10],
  [1, 1, 14],
  [-1, 1, 14],
  [1, -1, 14],
  [-1, -1, 14],
];

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function angleDiff(a: number, b: number): number {
  return Math.abs(normalizeAngle(a - b));
}

function isInsideOrientedRect(
  px: number,
  py: number,
  rx: number,
  ry: number,
  rhw: number,
  rhd: number,
  rot: number,
  pad: number,
): boolean {
  if (Math.abs(rot) < 0.0001) {
    return Math.abs(px - rx) < rhw + pad && Math.abs(py - ry) < rhd + pad;
  }
  const cos = Math.cos(-rot);
  const sin = Math.sin(-rot);
  const dx = px - rx;
  const dy = py - ry;
  const lx = dx * cos - dy * sin;
  const ly = dx * sin + dy * cos;
  return Math.abs(lx) < rhw + pad && Math.abs(ly) < rhd + pad;
}

export function isWalkPointBlocked(
  x: number,
  y: number,
  r: number,
  world: WorldData,
): boolean {
  const ww = world.config.worldSize;
  if (x < r || x > ww - r || y < r || y > ww - r) return true;

  // Creek water check (only walkable on bridges, with rail clearance)
  if (world.streamHalfW > 0) {
    const onBridge = isOnBridge(x, y, world.bridges);
    if (!onBridge) {
      if (Math.abs(y - world.streamY) < world.streamHalfW + r) {
        return true;
      }
    } else {
      const railInset = 4.0;
      for (const br of world.bridges) {
        if (Math.abs(x - br.x) <= br.hw + 8 && Math.abs(y - br.y) <= br.hd - 6) {
          if (x < br.x - br.hw + railInset + r || x > br.x + br.hw - railInset - r) {
            return true;
          }
        }
      }
    }
  }

  const obs = world.obstacles;
  for (let i = 0; i < obs.length; i++) {
    const o = obs[i];
    if (o.type === 'building') {
      if (Math.abs(x - o.x) > o.hw + r || Math.abs(y - o.y) > o.hd + r) continue;
      for (const w of getBuildingWalls(o)) {
        if (Math.abs(x - w.x) < w.hw + r && Math.abs(y - w.y) < w.hd + r) {
          return true;
        }
      }
    } else if (o.type === 'fence') {
      const bound = o.hw + o.hd + r + 2;
      if (Math.abs(x - o.x) > bound || Math.abs(y - o.y) > bound) continue;
      if (isInsideOrientedRect(x, y, o.x, o.y, o.hw, o.hd, o.rot, r)) {
        return true;
      }
    } else if (o.type === 'crate' || o.type === 'vehicle') {
      const bound = Math.max(o.hw, o.hd) * 1.45 + r + 2;
      if (Math.abs(x - o.x) > bound || Math.abs(y - o.y) > bound) continue;
      if (o.type === 'crate' && o.rot && Math.abs(o.rot) > 0.0001) {
        if (isInsideOrientedRect(x, y, o.x, o.y, o.hw, o.hd, o.rot, r)) return true;
      } else if (Math.abs(x - o.x) < o.hw + r && Math.abs(y - o.y) < o.hd + r) {
        return true;
      }
    } else if (o.type === 'barrel') {
      if (o.destroyed) continue;
      const rad = o.r + r;
      const dx = x - o.x;
      const dy = y - o.y;
      if (Math.abs(dx) < rad && Math.abs(dy) < rad && dx * dx + dy * dy < rad * rad) {
        return true;
      }
    } else {
      const rad = o.r + r;
      const dx = x - o.x;
      const dy = y - o.y;
      if (Math.abs(dx) < rad && Math.abs(dy) < rad && dx * dx + dy * dy < rad * rad) {
        return true;
      }
    }
  }

  for (const f of world.fires) {
    const rad = f.radius + r * 0.45;
    const dx = x - f.x;
    const dy = y - f.y;
    if (Math.abs(dx) < rad && Math.abs(dy) < rad && dx * dx + dy * dy < rad * rad) {
      return true;
    }
  }

  return false;
}

export function hasGunLineOfSight(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  world: WorldData,
): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const dist = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.floor(dist / 16));
  if (world.hasRelief) {
    const zA = getTerrainHeight(world, ax, ay) + 18;
    const zB = getTerrainHeight(world, bx, by) + 18;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const sx = ax + dx * t;
      const sy = ay + dy * t;
      const rayZ = zA + (zB - zA) * t;
      if (getTerrainHeight(world, sx, sy) > rayZ - 2) {
        return false;
      }
      if (isPointBlocked(sx, sy, world.obstacles, rayZ, world)) {
        return false;
      }
    }
    return true;
  }
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (isPointBlocked(ax + dx * t, ay + dy * t, world.obstacles)) {
      return false;
    }
  }
  return true;
}

export function hasWalkLineOfSight(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  r: number,
  world: WorldData,
): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const dist = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.floor(dist / 16));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (isWalkPointBlocked(ax + dx * t, ay + dy * t, r, world)) {
      return false;
    }
  }
  return true;
}

export class NavField {
  public readonly cellSize = 30;
  public readonly cols: number;
  private walkable: Uint8Array;
  private dist: Int32Array;
  private heapCost: Int32Array;
  private heapIdx: Int32Array;
  private lastGoalCell = -1;
  private refreshTimer = 0;

  constructor(world: WorldData) {
    this.cols = Math.ceil(world.config.worldSize / this.cellSize);
    const total = this.cols * this.cols;
    this.walkable = new Uint8Array(total);
    this.dist = new Int32Array(total);
    this.heapCost = new Int32Array(total * 2);
    this.heapIdx = new Int32Array(total * 2);
    this.rebuildWalkability(world);
  }

  public invalidate(): void {
    this.lastGoalCell = -1;
    this.refreshTimer = 0;
  }

  private computeCellWalkable(world: WorldData, wx: number, wy: number): number {
    // Creek water (bridges stay open)
    if (world.streamHalfW > 0 && Math.abs(wy - world.streamY) < world.streamHalfW + 8) {
      let onBridgeDeck = false;
      for (const br of world.bridges) {
        if (Math.abs(wx - br.x) <= br.hw - 4 && Math.abs(wy - br.y) <= br.hd + 10) {
          onBridgeDeck = true;
          break;
        }
      }
      if (!onBridgeDeck) return 0;
    }

    for (const o of world.obstacles) {
      if (o.type === 'building') {
        if (Math.abs(wx - o.x) >= o.hw + 9 || Math.abs(wy - o.y) >= o.hd + 9) {
          continue;
        }
        // Preserve doorway passage explicitly so doors never seal on grid boundaries
        if (
          Math.abs(wx - o.doorX) <= o.doorHalfW &&
          Math.abs(wy - (o.y + o.hd)) <= 22
        ) {
          continue;
        }
        for (const w of getBuildingWalls(o)) {
          if (Math.abs(wx - w.x) < w.hw + 9 && Math.abs(wy - w.y) < w.hd + 9) {
            return 0;
          }
        }
      } else if (o.type === 'fence') {
        if (isInsideOrientedRect(wx, wy, o.x, o.y, o.hw, o.hd, o.rot, 9)) {
          return 0;
        }
      } else if (o.type === 'crate' || o.type === 'vehicle') {
        if (o.type === 'crate' && o.rot && Math.abs(o.rot) > 0.0001) {
          if (isInsideOrientedRect(wx, wy, o.x, o.y, o.hw, o.hd, o.rot, 9)) {
            return 0;
          }
        } else if (Math.abs(wx - o.x) < o.hw + 9 && Math.abs(wy - o.y) < o.hd + 9) {
          return 0;
        }
      } else if (o.type === 'barrel') {
        if (!o.destroyed && Math.hypot(wx - o.x, wy - o.y) < o.r + 9) {
          return 0;
        }
      } else {
        if (Math.hypot(wx - o.x, wy - o.y) < o.r + 8) {
          return 0;
        }
      }
    }

    for (const f of world.fires) {
      if (Math.hypot(wx - f.x, wy - f.y) < f.radius + 8) {
        return 0;
      }
    }

    return 1;
  }

  public rebuildWalkability(world: WorldData): void {
    const n = this.cols;
    const cs = this.cellSize;

    for (let gy = 0; gy < n; gy++) {
      const wy = (gy + 0.5) * cs;
      const rowOffset = gy * n;
      for (let gx = 0; gx < n; gx++) {
        const wx = (gx + 0.5) * cs;
        this.walkable[rowOffset + gx] = this.computeCellWalkable(world, wx, wy);
      }
    }

    this.invalidate();
  }

  public refreshArea(world: WorldData, cx: number, cy: number, radius: number): void {
    const n = this.cols;
    const cs = this.cellSize;
    const minGx = Math.max(0, Math.floor((cx - radius) / cs) - 1);
    const maxGx = Math.min(n - 1, Math.floor((cx + radius) / cs) + 1);
    const minGy = Math.max(0, Math.floor((cy - radius) / cs) - 1);
    const maxGy = Math.min(n - 1, Math.floor((cy + radius) / cs) + 1);

    for (let gy = minGy; gy <= maxGy; gy++) {
      const wy = (gy + 0.5) * cs;
      const rowOffset = gy * n;
      for (let gx = minGx; gx <= maxGx; gx++) {
        const wx = (gx + 0.5) * cs;
        this.walkable[rowOffset + gx] = this.computeCellWalkable(world, wx, wy);
      }
    }

    this.invalidate();
  }

  public update(dt: number, targetX: number, targetY: number): void {
    const gx = Math.max(0, Math.min(this.cols - 1, Math.floor(targetX / this.cellSize)));
    const gy = Math.max(0, Math.min(this.cols - 1, Math.floor(targetY / this.cellSize)));
    const goalCell = gy * this.cols + gx;

    this.refreshTimer -= dt;
    if (goalCell === this.lastGoalCell && this.refreshTimer > 0) {
      return;
    }

    this.lastGoalCell = goalCell;
    this.refreshTimer = 0.22;
    this.computeFlow(gx, gy);
  }

  private computeFlow(goalX: number, goalY: number): void {
    const n = this.cols;
    this.dist.fill(INF);

    let seedIdx = goalY * n + goalX;
    if (this.walkable[seedIdx] === 0) {
      let bestDist = Infinity;
      let found = -1;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const nx = goalX + dx;
          const ny = goalY + dy;
          if (nx < 0 || nx >= n || ny < 0 || ny >= n) continue;
          const nIdx = ny * n + nx;
          if (this.walkable[nIdx] === 1) {
            const d = dx * dx + dy * dy;
            if (d < bestDist) {
              bestDist = d;
              found = nIdx;
            }
          }
        }
      }
      if (found === -1) return;
      seedIdx = found;
    }

    let heapSize = 0;
    const push = (cost: number, idx: number) => {
      let i = heapSize++;
      while (i > 0) {
        const parent = (i - 1) >> 1;
        if (this.heapCost[parent] <= cost) break;
        this.heapCost[i] = this.heapCost[parent];
        this.heapIdx[i] = this.heapIdx[parent];
        i = parent;
      }
      this.heapCost[i] = cost;
      this.heapIdx[i] = idx;
    };

    const pop = (): [number, number] => {
      const c = this.heapCost[0];
      const idx = this.heapIdx[0];
      heapSize--;
      if (heapSize > 0) {
        const lastC = this.heapCost[heapSize];
        const lastI = this.heapIdx[heapSize];
        let i = 0;
        while (true) {
          const left = i * 2 + 1;
          if (left >= heapSize) break;
          const right = left + 1;
          const best =
            right < heapSize && this.heapCost[right] < this.heapCost[left] ? right : left;
          if (this.heapCost[best] >= lastC) break;
          this.heapCost[i] = this.heapCost[best];
          this.heapIdx[i] = this.heapIdx[best];
          i = best;
        }
        this.heapCost[i] = lastC;
        this.heapIdx[i] = lastI;
      }
      return [c, idx];
    };

    this.dist[seedIdx] = 0;
    push(0, seedIdx);

    while (heapSize > 0) {
      const [curCost, curIdx] = pop();
      if (curCost > this.dist[curIdx]) continue;

      const cx = curIdx % n;
      const cy = (curIdx / n) | 0;

      for (const [dx, dy, stepCost] of DIRS) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || nx >= n || ny < 0 || ny >= n) continue;
        const nIdx = ny * n + nx;
        if (this.walkable[nIdx] === 0) continue;

        // Prevent cutting corners diagonally past walls or riverbanks
        if (dx !== 0 && dy !== 0) {
          if (
            this.walkable[cy * n + nx] === 0 ||
            this.walkable[ny * n + cx] === 0
          ) {
            continue;
          }
        }

        const nextCost = curCost + stepCost;
        if (nextCost < this.dist[nIdx]) {
          this.dist[nIdx] = nextCost;
          push(nextCost, nIdx);
        }
      }
    }
  }

  public sampleDirection(x: number, y: number): { angle: number; reachable: boolean } | null {
    const n = this.cols;
    const cs = this.cellSize;
    let gx = Math.max(0, Math.min(n - 1, Math.floor(x / cs)));
    let gy = Math.max(0, Math.min(n - 1, Math.floor(y / cs)));
    let curIdx = gy * n + gx;

    // If entity is slightly inside a blocked margin cell, recover toward nearest valid neighbor
    if (this.dist[curIdx] >= INF) {
      let bestCost = INF;
      let bestGx = gx;
      let bestGy = gy;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const nx = gx + dx;
          const ny = gy + dy;
          if (nx < 0 || nx >= n || ny < 0 || ny >= n) continue;
          const nIdx = ny * n + nx;
          if (this.dist[nIdx] < bestCost) {
            bestCost = this.dist[nIdx];
            bestGx = nx;
            bestGy = ny;
          }
        }
      }
      if (bestCost >= INF) return null;
      const tx = (bestGx + 0.5) * cs;
      const ty = (bestGy + 0.5) * cs;
      return { angle: Math.atan2(ty - y, tx - x), reachable: true };
    }

    const stepDown = (sx: number, sy: number): [number, number] | null => {
      let bestCost = this.dist[sy * n + sx];
      let bx = sx;
      let by = sy;
      for (const [dx, dy] of DIRS) {
        const nx = sx + dx;
        const ny = sy + dy;
        if (nx < 0 || nx >= n || ny < 0 || ny >= n) continue;
        if (dx !== 0 && dy !== 0) {
          if (this.walkable[sy * n + nx] === 0 || this.walkable[ny * n + sx] === 0) {
            continue;
          }
        }
        const c = this.dist[ny * n + nx];
        if (c < bestCost) {
          bestCost = c;
          bx = nx;
          by = ny;
        }
      }
      return bx === sx && by === sy ? null : [bx, by];
    };

    const next1 = stepDown(gx, gy);
    if (!next1) return null;
    const next2 = stepDown(next1[0], next1[1]);
    const targetCell = next2 ?? next1;
    const tx = (targetCell[0] + 0.5) * cs;
    const ty = (targetCell[1] + 0.5) * cs;
    return { angle: Math.atan2(ty - y, tx - x), reachable: true };
  }
}

function steerAroundObstacles(
  e: EnemyInstance,
  desiredAng: number,
  world: WorldData,
  enemies: EnemyInstance[],
): number {
  const s = e.flankSide;
  const offsets = [0, 0.42 * s, -0.42 * s, 0.86 * s, -0.86 * s, 1.32 * s, -1.32 * s];
  const probeFar = e.r + 22;
  const probeNear = e.r + 10;

  for (const off of offsets) {
    const ang = desiredAng + off;
    const fx = e.x + Math.cos(ang) * probeFar;
    const fy = e.y + Math.sin(ang) * probeFar;
    const nx = e.x + Math.cos(ang) * probeNear;
    const ny = e.y + Math.sin(ang) * probeNear;

    if (
      isWalkPointBlocked(fx, fy, e.r * 0.72, world) ||
      isWalkPointBlocked(nx, ny, e.r * 0.72, world)
    ) {
      continue;
    }

    // Soft crowd avoidance so enemies fan around instead of piling up
    let crowded = false;
    if (off === 0) {
      for (const other of enemies) {
        if (other === e) continue;
        if (Math.hypot(fx - other.x, fy - other.y) < e.r + other.r + 4) {
          crowded = true;
          break;
        }
      }
    }
    if (!crowded) return ang;
  }

  return desiredAng;
}

function pickUnstuckAngle(
  e: EnemyInstance,
  preferredAng: number,
  world: WorldData,
): number {
  let bestAng = preferredAng + e.flankSide * Math.PI * 0.65;
  let bestScore = -Infinity;

  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    let clearDist = 0;
    for (let step = 12; step <= 60; step += 12) {
      const px = e.x + Math.cos(ang) * step;
      const py = e.y + Math.sin(ang) * step;
      if (isWalkPointBlocked(px, py, e.r * 0.78, world)) break;
      clearDist = step;
    }
    const alignBonus = (Math.PI - angleDiff(ang, preferredAng)) * 8;
    const score = clearDist + alignBonus;
    if (score > bestScore) {
      bestScore = score;
      bestAng = ang;
    }
  }

  return bestAng;
}

export interface EnemySteeringOutput {
  moveAngle: number;
  aimAngle: number;
  speed: number;
  shouldFire: boolean;
}

export function computeEnemySteering(
  e: EnemyInstance,
  dt: number,
  player: PlayerState,
  world: WorldData,
  nav: NavField,
  growlCanPlay: boolean,
  onGrowl: () => void,
  opts?: { playerStealthed?: boolean },
): EnemySteeringOutput {
  const def = ENEMY_DEFS[e.kind];
  const dx = player.x - e.x;
  const dy = player.y - e.y;
  const dist = Math.hypot(dx, dy);
  const directAng = Math.atan2(dy, dx);

  // Boss charge dash or telegraph hold overrides regular AI
  if (e.dashTimer && e.dashTimer > 0) {
    const dashAng = e.dashAng ?? directAng;
    return {
      moveAngle: dashAng,
      aimAngle: dashAng,
      speed: e.speed * 3.15,
      shouldFire: false,
    };
  }
  if (e.telegraphTimer && e.telegraphTimer > 0) {
    const lockAng = e.telegraphAng ?? directAng;
    return {
      moveAngle: lockAng,
      aimAngle: lockAng,
      speed: 0,
      shouldFire: false,
    };
  }

  if (e.speed <= 0) {
    e.losClear = false;
    return { moveAngle: e.ang, aimAngle: e.ang, speed: 0, shouldFire: false };
  }

  // Alert check + local squad propagation (reduced radius when player is stealthed in cornfields)
  const stealthMult = opts?.playerStealthed ? 0.42 : 1.0;
  if (!e.alerted && dist < e.detectRadius * (player.sprinting ? 1.4 : 1) * stealthMult) {
    e.alerted = true;
    for (const ally of world.enemies) {
      if (!ally.alerted && Math.hypot(ally.x - e.x, ally.y - e.y) < 165) {
        ally.alerted = true;
      }
    }
  }

  if (!e.alerted) {
    e.losClear = false;
    e.wanderTimer -= dt;
    if (e.wanderTimer <= 0) {
      e.wanderAngle = Math.random() * Math.PI * 2;
      e.wanderTimer = 2 + Math.random() * 3;
      e.wandering = Math.random() < 0.5;
    }
    if (!e.wandering) {
      return { moveAngle: e.ang, aimAngle: e.ang, speed: 0, shouldFire: false };
    }
    const steered = steerAroundObstacles(e, e.wanderAngle, world, world.enemies);
    return { moveAngle: steered, aimAngle: steered, speed: 26, shouldFire: false };
  }

  if (!e.hasGrowled && growlCanPlay) {
    e.hasGrowled = true;
    onGrowl();
  }

  e.flankPhase += dt * 0.9;
  e.losClear = hasGunLineOfSight(e.x, e.y, player.x, player.y, world);

  const canWalkDirect =
    dist < 520 && hasWalkLineOfSight(e.x, e.y, player.x, player.y, e.r * 0.72, world);
  const flowSample = nav.sampleDirection(e.x, e.y);
  const flowAng = flowSample ? flowSample.angle : directAng;

  let desiredAng = flowAng;
  let desiredSpeed = e.speed;

  if (def.hasWeapon) {
    const prefRange = def.preferredRange ?? 300;
    const rangedRange = def.rangedRange ?? 560;

    if (e.kind === 'sniper') {
      if (e.snipeLockTimer && e.snipeLockTimer > 0 && e.losClear) {
        // Plant feet to aim laser lock before firing
        desiredAng = directAng;
        desiredSpeed = e.speed * 0.12;
      } else if (e.losClear && dist < rangedRange) {
        if (dist < 260) {
          desiredAng = directAng + Math.PI - e.flankSide * 0.48;
          desiredSpeed = e.speed * 1.1;
        } else if (dist <= prefRange + 75) {
          desiredAng = directAng + e.flankSide * (Math.PI * 0.45);
          desiredSpeed = e.speed * 0.45;
        } else {
          desiredAng = canWalkDirect ? directAng + e.flankSide * 0.25 : flowAng;
          desiredSpeed = e.speed;
        }
      } else {
        desiredAng = canWalkDirect ? directAng + e.flankSide * 0.25 : flowAng;
        desiredSpeed = e.speed;
      }
    } else if (e.losClear && dist < rangedRange) {
      if (dist < 170) {
        // Too close: backpedal while strafing laterally
        desiredAng = directAng + Math.PI - e.flankSide * 0.72;
        desiredSpeed = e.speed * 0.9;
      } else if (dist <= prefRange + 45) {
        // Optimal firing zone: tactical lateral flank strafe
        desiredAng = directAng + e.flankSide * (Math.PI * 0.52);
        desiredSpeed = e.speed * 0.72;
      } else {
        // Close distance while curving to the side
        desiredAng = canWalkDirect
          ? directAng + e.flankSide * 0.42
          : flowAng;
        desiredSpeed = e.speed;
      }
    } else {
      // Blocked by building/cover/water: take nav path around cover to get LOS
      desiredAng = canWalkDirect ? directAng + e.flankSide * 0.35 : flowAng;
      desiredSpeed = e.speed;
    }
  } else {
    // Melee infected (shambler, runner, bloater, shield, tank)
    if (canWalkDirect) {
      if (e.kind === 'runner') {
        const zig = Math.sin(e.flankPhase * 3.4) * 0.52;
        const weight = dist < 70 ? 0 : Math.min(1, (dist - 70) / 140);
        desiredAng = directAng + zig * weight;
      } else {
        const flankStrength =
          e.kind === 'shield'
            ? 0.06
            : e.kind === 'bloater'
              ? 0.14
              : e.kind === 'tank'
                ? 0.18
                : 0.56;
        const weight =
          dist < 68 ? 0 : Math.min(1, (dist - 68) / 180) * flankStrength;
        desiredAng = directAng + e.flankSide * weight;
      }
    } else {
      desiredAng = flowAng;
    }
    desiredSpeed = e.speed;
  }

  // Stuck detection & automatic escape maneuver
  if (desiredSpeed > 20) {
    e.stuckElapsed += dt;
    if (e.stuckElapsed >= 0.36) {
      const moved = Math.hypot(e.x - e.stuckCheckX, e.y - e.stuckCheckY);
      e.stuckCheckX = e.x;
      e.stuckCheckY = e.y;
      e.stuckElapsed = 0;
      if (moved < 9) {
        e.flankSide = e.flankSide === 1 ? -1 : 1;
        e.unstuckTimer = 0.65;
        e.unstuckAngle = pickUnstuckAngle(e, flowAng, world);
      }
    }
  }

  let moveAngle: number;
  if (e.unstuckTimer > 0) {
    e.unstuckTimer -= dt;
    moveAngle = e.unstuckAngle;
    desiredSpeed = e.speed;
  } else {
    moveAngle = steerAroundObstacles(e, desiredAng, world, world.enemies);
  }

  const shouldFire =
    def.hasWeapon &&
    e.losClear &&
    dist < (def.rangedRange ?? 540);

  const aimAngle =
    (def.hasWeapon && e.losClear) || (e.kind === 'shield' && dist < 480)
      ? directAng
      : moveAngle;

  return {
    moveAngle,
    aimAngle,
    speed: desiredSpeed,
    shouldFire,
  };
}

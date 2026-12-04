import { ENEMY_DEFS } from '../data/enemies';
import type { EnemyInstance, EnemyKind } from '../types/enemies';
import type {
  BuildingObstacle,
  DustMote,
  GroundTile,
  LevelConfig,
  Pickup,
  WorldData,
  WorldObstacle,
} from '../types/game';
import { createRng, rnd } from './math';

function distToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const c1 = wx * vx + wy * vy;
  if (c1 <= 0) return Math.hypot(px - ax, py - ay);
  const c2 = vx * vx + vy * vy;
  if (c2 <= c1) return Math.hypot(px - bx, py - by);
  const b = c1 / c2;
  return Math.hypot(px - (ax + b * vx), py - (ay + b * vy));
}

export function buildWorld(config: LevelConfig): WorldData {
  const R = createRng(config.seed);
  const range = (min: number, max: number) => min + R() * (max - min);
  const ww = config.worldSize;
  const tileSize = config.tileSize;
  const gridCount = Math.floor(ww / tileSize);

  const farFromEndpoints = (x: number, y: number, minDist: number) =>
    Math.hypot(x - config.spawn.x, y - config.spawn.y) > minDist &&
    Math.hypot(x - config.extraction.x, y - config.extraction.y) > minDist;

  const buildings: BuildingObstacle[] = [];
  const obstacles: WorldObstacle[] = [];
  const pickups: Pickup[] = [];
  let nextPickupId = 1;

  const wallPalette: Array<[number, number, number]> = [
    [152, 140, 120],
    [130, 124, 114],
    [146, 124, 104],
  ];
  const roofPalette: Array<[number, number, number]> = [
    [82, 66, 56],
    [68, 72, 68],
    [90, 62, 52],
  ];

  for (let n = 0; n < 500 && buildings.length < config.buildingCount; n++) {
    const x = range(320, ww - 320);
    const y = range(320, ww - 320);
    if (
      farFromEndpoints(x, y, 420) &&
      buildings.every((b) => Math.hypot(b.x - x, b.y - y) > 480)
    ) {
      const idx = buildings.length;
      buildings.push({
        type: 'building',
        x,
        y,
        hw: range(60, 85),
        hd: range(50, 70),
        h: range(64, 84),
        wallColor: wallPalette[idx % wallPalette.length],
        roofColor: roofPalette[idx % roofPalette.length],
        seed: R() * 1000,
      });
    }
  }

  buildings.forEach((b, idx) => {
    obstacles.push(b);
    for (let k = 0; k < 2; k++) {
      obstacles.push({
        type: 'crate',
        x: b.x + (R() < 0.5 ? -1 : 1) * (b.hw + range(28, 60)),
        y: b.y + range(-b.hd, b.hd),
        hw: 14,
        hd: 14,
        h: 26,
        color: [148, 110, 66],
      });
    }
    pickups.push({
      id: nextPickupId++,
      x: b.x + (idx % 2 ? 1 : -1) * (b.hw + range(30, 50)),
      y: b.y + (idx % 2 ? -1 : 1) * (b.hd + range(30, 50)),
      kind: idx % 2 ? 'medkit' : 'ammo',
      amount: idx % 2 ? 40 : 14,
    });
  });

  // Trees
  for (let n = 0, c = 0; n < 700 && c < config.treeCount; n++) {
    const x = range(45, ww - 45);
    const y = range(45, ww - 45);
    if (
      farFromEndpoints(x, y, 230) &&
      buildings.every((b) => Math.abs(x - b.x) > b.hw + 32 || Math.abs(y - b.y) > b.hd + 32)
    ) {
      c++;
      obstacles.push({
        type: 'tree',
        x,
        y,
        r: 14,
        scale: range(0.84, 1.36),
        greenTone: range(0.82, 1.15),
        seed: R() * 1000,
      });
    }
  }

  // Smooth organic boulders
  for (let n = 0, c = 0; n < 450 && c < config.rockCount; n++) {
    const x = range(45, ww - 45);
    const y = range(45, ww - 45);
    if (
      farFromEndpoints(x, y, 200) &&
      buildings.every((b) => Math.abs(x - b.x) > b.hw + 32 || Math.abs(y - b.y) > b.hd + 32)
    ) {
      c++;
      obstacles.push({
        type: 'rock',
        x,
        y,
        r: range(14, 28),
        rot: range(0, Math.PI * 2),
        tone: range(0.82, 1.18),
        seed: R() * 1000,
      });
    }
  }

  // Terrain tiles with soft trail & dirt gradients
  const tiles: GroundTile[] = [];
  for (let i = 0; i < gridCount * gridCount; i++) {
    const x = (i % gridCount) * tileSize + tileSize * 0.5;
    const y = Math.floor(i / gridCount) * tileSize + tileSize * 0.5;
    const dSpawn = Math.hypot(x - config.spawn.x, y - config.spawn.y);
    const dExt = Math.hypot(x - config.extraction.x, y - config.extraction.y);
    const dPath = distToSegment(
      x,
      y,
      config.spawn.x,
      config.spawn.y,
      config.extraction.x,
      config.extraction.y,
    );
    const nearBuilding = buildings.some(
      (b) => Math.abs(x - b.x) < b.hw + 85 && Math.abs(y - b.y) < b.hd + 85,
    );

    let dirtWeight = 0;
    if (dSpawn < 190) dirtWeight = Math.max(dirtWeight, 1 - dSpawn / 220);
    if (dExt < 190) dirtWeight = Math.max(dirtWeight, 1 - dExt / 220);
    if (dPath < 120) dirtWeight = Math.max(dirtWeight, (1 - dPath / 120) * 0.48);
    if (nearBuilding) dirtWeight = Math.max(dirtWeight, 0.55);
    if (R() > 0.91) dirtWeight = Math.max(dirtWeight, range(0.4, 0.85));

    tiles.push({
      dirtWeight: Math.min(1, dirtWeight),
      shade: 0.86 + R() * 0.26,
      hasPebbles: dirtWeight > 0.35 && R() > 0.45,
      tuftCount: dirtWeight < 0.5 ? Math.floor(R() * 3) : 0,
      seed: R() * 1000,
    });
  }

  // Weighted enemy archetype selector
  const totalWeight = config.enemyDistribution.reduce((acc, item) => acc + item.weight, 0);
  const pickKind = (index: number): EnemyKind => {
    if (config.id === 'sector_01') {
      if (index % 6 === 5) return 'tank';
      if (index % 6 === 2) return 'shooter';
      return 'shambler';
    }
    let roll = R() * totalWeight;
    for (const entry of config.enemyDistribution) {
      roll -= entry.weight;
      if (roll <= 0) return entry.kind;
    }
    return config.enemyDistribution[0].kind;
  };

  const enemies: EnemyInstance[] = [];
  for (let n = 0; n < 480 && enemies.length < config.enemyCount; n++) {
    const x = range(120, ww - 120);
    const y = range(120, ww - 120);
    if (
      Math.hypot(x - config.spawn.x, y - config.spawn.y) < 680 ||
      Math.hypot(x - config.extraction.x, y - config.extraction.y) < 250
    ) {
      continue;
    }
    const blocked = obstacles.some((o) =>
      o.type === 'building' || o.type === 'crate'
        ? Math.abs(x - o.x) < o.hw + 26 && Math.abs(y - o.y) < o.hd + 26
        : Math.hypot(x - o.x, y - o.y) < o.r + 26,
    );
    if (blocked) continue;

    const kind = pickKind(enemies.length);
    const def = ENEMY_DEFS[kind];
    enemies.push({
      id: enemies.length + 1,
      kind,
      x,
      y,
      r: def.radius,
      sc: def.scale,
      hp: def.maxHp,
      maxHp: def.maxHp,
      speed: rnd(def.speedRange[0], def.speedRange[1]),
      detectRadius: def.detectRadius,
      alerted: false,
      hasGrowled: false,
      attackCooldown: 0,
      fireCooldown: rnd(
        def.fireCooldownRange?.[0] ?? 1.2,
        def.fireCooldownRange?.[1] ?? 2.4,
      ),
      hitFlash: 0,
      ang: rnd(0, Math.PI * 2),
      wanderTimer: rnd(0, 3),
      wanderAngle: rnd(0, Math.PI * 2),
      wandering: false,
      phase: rnd(0, 6),
      moving: false,
    });
  }

  // Atmospheric dust motes
  const dust: DustMote[] = [];
  for (let i = 0; i < 65; i++) {
    dust.push({
      x: range(0, ww),
      y: range(0, ww),
      z: range(18, 120),
      vx: range(-12, 12),
      vy: range(-8, 10),
      phase: range(0, Math.PI * 2),
      alpha: range(0.14, 0.36),
    });
  }

  return {
    config,
    gridCount,
    tiles,
    obstacles,
    buildings,
    pickups,
    enemies,
    dust,
  };
}

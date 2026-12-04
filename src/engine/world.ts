import { ENEMY_DEFS } from '../data/enemies';
import type { EnemyInstance, EnemyKind } from '../types/enemies';
import type {
  BarrelObstacle,
  BridgeRect,
  BuildingObstacle,
  BuildingStyle,
  ClutterKind,
  ClutterProp,
  DustMote,
  FenceObstacle,
  FireSource,
  GroundTile,
  LevelConfig,
  Pickup,
  Puddle,
  RockVariant,
  SiloObstacle,
  VehicleObstacle,
  VehicleVariant,
  WeatherDrop,
  WeatherKind,
  WorldData,
  WorldObstacle,
} from '../types/game';
import { createRng, rnd } from './math';

const WEATHERS: WeatherKind[] = ['normal', 'drizzle', 'heavy_rain', 'snow'];

export function pickRandomWeather(): WeatherKind {
  return WEATHERS[Math.floor(Math.random() * WEATHERS.length)];
}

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

export function buildWorld(config: LevelConfig, weatherOverride?: WeatherKind): WorldData {
  const R = createRng(config.seed);
  const range = (min: number, max: number) => min + R() * (max - min);
  const ww = config.worldSize;
  const tileSize = config.tileSize;
  const gridCount = Math.floor(ww / tileSize);
  const weather = weatherOverride ?? pickRandomWeather();

  // Sector corridors: asphalt street, creek with bridges, and railway line
  const roadY = 980;
  const roadHalfW = 58;
  const streamY = 1420;
  const streamHalfW = 46;
  const railX = 1600;
  const railHalfW = 36;

  const bridges: BridgeRect[] = [
    { x: 760, y: streamY, hw: 58, hd: 74, kind: 'road' },
    { x: railX, y: streamY, hw: 44, hd: 74, kind: 'rail' },
    { x: 2040, y: streamY, hw: 38, hd: 70, kind: 'road' },
  ];

  const onCorridor = (x: number, y: number, margin: number) =>
    Math.abs(y - roadY) < roadHalfW + margin ||
    Math.abs(y - streamY) < streamHalfW + margin + 12 ||
    Math.abs(x - railX) < railHalfW + margin;

  const farFromEndpoints = (x: number, y: number, minDist: number) =>
    Math.hypot(x - config.spawn.x, y - config.spawn.y) > minDist &&
    Math.hypot(x - config.extraction.x, y - config.extraction.y) > minDist;

  const buildings: BuildingObstacle[] = [];
  const obstacles: WorldObstacle[] = [];
  const vehicles: VehicleObstacle[] = [];
  const barrels: BarrelObstacle[] = [];
  const pickups: Pickup[] = [];
  const puddles: Puddle[] = [];
  const clutter: ClutterProp[] = [];
  const fires: FireSource[] = [];

  let nextPickupId = 1;
  let nextVehicleId = 1;
  let nextBarrelId = 1;

  // Varied buildings: cabin, brick, shelter
  const styles: BuildingStyle[] = ['cabin', 'brick', 'shelter'];
  const wallPalettes: Record<BuildingStyle, [number, number, number]> = {
    cabin: [134, 106, 76],
    brick: [148, 136, 122],
    shelter: [112, 118, 104],
  };
  const roofPalettes: Record<BuildingStyle, [number, number, number]> = {
    cabin: [108, 66, 52],
    brick: [76, 70, 66],
    shelter: [118, 124, 122],
  };

  const targetBuildings = Math.max(config.buildingCount, 6);
  for (let n = 0; n < 700 && buildings.length < targetBuildings; n++) {
    const x = range(280, ww - 280);
    const y = range(280, ww - 280);
    if (
      farFromEndpoints(x, y, 360) &&
      !onCorridor(x, y, 115) &&
      buildings.every((b) => Math.hypot(b.x - x, b.y - y) > 430)
    ) {
      const idx = buildings.length;
      const style = styles[idx % styles.length];
      const hw = style === 'shelter' ? range(58, 72) : range(68, 90);
      const hd = style === 'shelter' ? range(48, 60) : range(54, 72);
      buildings.push({
        type: 'building',
        style,
        x,
        y,
        hw,
        hd,
        h: style === 'shelter' ? 54 : range(64, 82),
        doorX: x + hw * 0.25,
        doorHalfW: 22,
        wallThickness: 8,
        roofAlpha: 1,
        wallColor: wallPalettes[style],
        roofColor: roofPalettes[style],
        seed: R() * 1000,
      });
    }
  }

  buildings.forEach((b, idx) => {
    obstacles.push(b);
    for (let k = 0; k < 2; k++) {
      obstacles.push({
        type: 'crate',
        x: b.x + (R() < 0.5 ? -1 : 1) * (b.hw + range(28, 56)),
        y: b.y + range(-b.hd * 0.7, b.hd * 0.7),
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
    // Indoor supply reward inside every building
    pickups.push({
      id: nextPickupId++,
      x: b.x - b.hw * 0.35,
      y: b.y - b.hd * 0.22,
      kind: idx % 2 ? 'ammo' : 'medkit',
      amount: idx % 2 ? 14 : 40,
    });

    // Trash / rubble piles near buildings
    clutter.push({
      kind: idx % 2 === 0 ? 'rubble' : 'trash',
      x: b.x + (idx % 2 ? -1 : 1) * (b.hw + range(24, 52)),
      y: b.y - b.hd - range(18, 34),
      r: range(22, 34),
      rot: range(0, Math.PI * 2),
      seed: R() * 1000,
    });
  });

  // Industrial Silos near the railway yard
  const siloSpots: Array<[number, number, number]> = [
    [railX - 105, 680, 28],
    [railX - 105, 760, 28],
    [railX + 96, 1740, 30],
  ];
  for (const [sx, sy, sr] of siloSpots) {
    if (buildings.some((b) => Math.hypot(b.x - sx, b.y - sy) < b.hw + sr + 30)) continue;
    const silo: SiloObstacle = {
      type: 'silo',
      x: sx,
      y: sy,
      r: sr,
      h: 118,
      color: [134, 140, 142],
      seed: R() * 1000,
    };
    obstacles.push(silo);
  }

  // Destructible Vehicles along the street & near yards
  const vehicleSpecs: Array<{
    x: number;
    y: number;
    variant: VehicleVariant;
    alongX: boolean;
    dir: number;
    color: [number, number, number];
  }> = [
    { x: 460, y: roadY - 22, variant: 'sedan', alongX: true, dir: 1, color: [116, 124, 114] },
    { x: 960, y: roadY + 22, variant: 'truck', alongX: true, dir: -1, color: [132, 92, 62] },
    { x: 1320, y: roadY - 20, variant: 'van', alongX: true, dir: 1, color: [152, 146, 128] },
    { x: 1920, y: roadY + 18, variant: 'sedan', alongX: true, dir: -1, color: [96, 112, 126] },
    { x: 760, y: 1210, variant: 'van', alongX: false, dir: 1, color: [118, 126, 98] },
    { x: 1760, y: 1760, variant: 'truck', alongX: true, dir: 1, color: [122, 82, 68] },
  ];

  for (const spec of vehicleSpecs) {
    if (buildings.some((b) => Math.abs(spec.x - b.x) < b.hw + 45 && Math.abs(spec.y - b.y) < b.hd + 45)) {
      continue;
    }
    const len = spec.variant === 'truck' ? 42 : spec.variant === 'van' ? 36 : 32;
    const wid = spec.variant === 'truck' ? 21 : 18;
    const v: VehicleObstacle = {
      type: 'vehicle',
      id: nextVehicleId++,
      variant: spec.variant,
      x: spec.x,
      y: spec.y,
      hw: spec.alongX ? len : wid,
      hd: spec.alongX ? wid : len,
      h: spec.variant === 'truck' ? 32 : spec.variant === 'van' ? 28 : 22,
      facingX: spec.alongX ? spec.dir : 0,
      facingY: spec.alongX ? 0 : spec.dir,
      hp: spec.variant === 'truck' ? 14 : 10,
      maxHp: spec.variant === 'truck' ? 14 : 10,
      destroyed: false,
      smokeTimer: 0,
      color: spec.color,
    };
    vehicles.push(v);
    obstacles.push(v);
  }

  // Explosive red barrels & industrial drums
  const barrelSpots: Array<[number, number, boolean]> = [
    [515, roadY - 18, true],
    [910, roadY + 26, true],
    [1385, roadY - 26, false],
    [1865, roadY + 20, true],
    [railX - 64, 718, true],
    [railX + 62, 1742, false],
    [710, 1245, true],
    [1720, 1795, true],
  ];
  for (const [bx, by, explosive] of barrelSpots) {
    if (buildings.some((b) => Math.abs(bx - b.x) < b.hw + 20 && Math.abs(by - b.y) < b.hd + 20)) {
      continue;
    }
    const barrel: BarrelObstacle = {
      type: 'barrel',
      id: nextBarrelId++,
      x: bx,
      y: by,
      r: 10,
      h: 24,
      hp: explosive ? 2 : 3,
      maxHp: explosive ? 2 : 3,
      explosive,
      destroyed: false,
    };
    barrels.push(barrel);
    obstacles.push(barrel);
  }

  // Streetlights / Utility Poles along the street and bridges
  for (let px = 220; px <= ww - 220; px += 340) {
    if (Math.abs(px - railX) < 60) continue;
    obstacles.push({
      type: 'pole',
      x: px,
      y: roadY - roadHalfW - 14,
      r: 5,
      h: 92,
      hasLight: true,
      facingRight: true,
    });
  }
  obstacles.push(
    { type: 'pole', x: 700, y: streamY - 78, r: 5, h: 88, hasLight: true, facingRight: true },
    { type: 'pole', x: 820, y: streamY + 78, r: 5, h: 88, hasLight: true, facingRight: false },
  );

  // Fires (burning wreckage / campfires)
  fires.push(
    { x: 425, y: roadY - 40, z: 4, radius: 18, seed: 12 },
    { x: 1355, y: roadY + 26, z: 4, radius: 16, seed: 47 },
    { x: 1810, y: 1790, z: 4, radius: 20, seed: 89 },
    { x: 350, y: 340, z: 4, radius: 14, seed: 131 },
  );

  // Roadside & center-map wooden ranch fences registered directly as obstacles (exact 1:1 collider)
  const panelSpanUnits = 52; // 2.6m at WORLD_SCALE = 0.05
  const fenceSpecs: Array<{
    x: number;
    y: number;
    panels: number;
    rot: number;
  }> = [
    { x: 450, y: roadY - roadHalfW - 24, panels: 5, rot: 0 },
    { x: 1196, y: roadY + roadHalfW + 24, panels: 6, rot: 0 },
    { x: 1970, y: roadY - roadHalfW - 24, panels: 5, rot: 0 },
    { x: 140, y: 610, panels: 7, rot: Math.PI / 2 },
    { x: ww - 140, y: 1810, panels: 7, rot: Math.PI / 2 },
  ];
  for (const fs of fenceSpecs) {
    const hw = (fs.panels * panelSpanUnits) * 0.5;
    const hd = 4;
    const cos = Math.abs(Math.cos(fs.rot));
    const sin = Math.abs(Math.sin(fs.rot));
    const aabbHw = hw * cos + hd * sin;
    const aabbHd = hw * sin + hd * cos;

    const overlapsBuilding = buildings.some(
      (b) => Math.abs(fs.x - b.x) < b.hw + aabbHw + 24 && Math.abs(fs.y - b.y) < b.hd + aabbHd + 24,
    );
    const overlapsVehicle = vehicles.some(
      (v) => Math.abs(fs.x - v.x) < v.hw + aabbHw + 16 && Math.abs(fs.y - v.y) < v.hd + aabbHd + 16,
    );
    if (overlapsBuilding || overlapsVehicle) continue;

    const fence: FenceObstacle = {
      type: 'fence',
      x: fs.x,
      y: fs.y,
      hw,
      hd,
      h: 23,
      panels: fs.panels,
      rot: fs.rot,
    };
    obstacles.push(fence);
  }

  // Rubble, scrap piles, trash & tires scattered around
  const clutterKinds: ClutterKind[] = ['rubble', 'trash', 'tires'];
  for (let n = 0, c = 0; n < 260 && c < 36; n++) {
    const x = range(90, ww - 90);
    const y = range(90, ww - 90);
    if (
      Math.abs(y - streamY) < streamHalfW + 24 ||
      buildings.some((b) => Math.abs(x - b.x) < b.hw + 20 && Math.abs(y - b.y) < b.hd + 20)
    ) {
      continue;
    }
    c++;
    clutter.push({
      kind: clutterKinds[c % clutterKinds.length],
      x,
      y,
      r: range(14, 28),
      rot: range(0, Math.PI * 2),
      seed: R() * 1000,
    });
  }

  // Water puddles (more prominent in drizzle / heavy rain)
  for (let n = 0, c = 0; n < 240 && c < 28; n++) {
    const x = range(100, ww - 100);
    const y = range(100, ww - 100);
    if (
      Math.abs(y - streamY) < streamHalfW + 30 ||
      buildings.some((b) => Math.abs(x - b.x) < b.hw + 16 && Math.abs(y - b.y) < b.hd + 16)
    ) {
      continue;
    }
    c++;
    puddles.push({
      x,
      y,
      rx: range(22, 46),
      ry: range(12, 24),
      rot: range(-0.4, 0.4),
      seed: R() * 1000,
    });
  }

  // Trees
  for (let n = 0, c = 0; n < 900 && c < config.treeCount; n++) {
    const x = range(45, ww - 45);
    const y = range(45, ww - 45);
    if (
      farFromEndpoints(x, y, 220) &&
      !onCorridor(x, y, 36) &&
      buildings.every((b) => Math.abs(x - b.x) > b.hw + 36 || Math.abs(y - b.y) > b.hd + 36) &&
      obstacles.every((o) => Math.hypot(x - o.x, y - o.y) > 42)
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

  // Varied Rock formations (boulder, slate, cluster)
  const rockVariants: RockVariant[] = ['boulder', 'slate', 'cluster'];
  for (let n = 0, c = 0; n < 500 && c < config.rockCount; n++) {
    const x = range(45, ww - 45);
    const y = range(45, ww - 45);
    if (
      farFromEndpoints(x, y, 190) &&
      !onCorridor(x, y, 24) &&
      buildings.every((b) => Math.abs(x - b.x) > b.hw + 32 || Math.abs(y - b.y) > b.hd + 32)
    ) {
      c++;
      obstacles.push({
        type: 'rock',
        variant: rockVariants[c % rockVariants.length],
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
      760,
      streamY,
    );
    const dPath2 = distToSegment(x, y, 760, streamY, config.extraction.x, config.extraction.y);
    const nearBuilding = buildings.some(
      (b) => Math.abs(x - b.x) < b.hw + 85 && Math.abs(y - b.y) < b.hd + 85,
    );

    let dirtWeight = 0;
    if (dSpawn < 190) dirtWeight = Math.max(dirtWeight, 1 - dSpawn / 220);
    if (dExt < 190) dirtWeight = Math.max(dirtWeight, 1 - dExt / 220);
    if (dPath < 95) dirtWeight = Math.max(dirtWeight, (1 - dPath / 95) * 0.55);
    if (dPath2 < 95) dirtWeight = Math.max(dirtWeight, (1 - dPath2 / 95) * 0.52);
    if (nearBuilding) dirtWeight = Math.max(dirtWeight, 0.55);
    if (Math.abs(x - railX) < railHalfW + 30) dirtWeight = Math.max(dirtWeight, 0.72);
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
  for (let n = 0; n < 600 && enemies.length < config.enemyCount; n++) {
    const x = range(120, ww - 120);
    const y = range(120, ww - 120);
    if (
      Math.hypot(x - config.spawn.x, y - config.spawn.y) < 620 ||
      Math.hypot(x - config.extraction.x, y - config.extraction.y) < 240 ||
      Math.abs(y - streamY) < streamHalfW + 34
    ) {
      continue;
    }
    const blocked = obstacles.some((o) => {
      if (o.type === 'building' || o.type === 'crate' || o.type === 'vehicle') {
        return Math.abs(x - o.x) < o.hw + 24 && Math.abs(y - o.y) < o.hd + 24;
      }
      if (o.type === 'fence') {
        const cos = Math.cos(-o.rot);
        const sin = Math.sin(-o.rot);
        const dxW = x - o.x;
        const dyW = y - o.y;
        const lx = Math.abs(dxW * cos - dyW * sin);
        const ly = Math.abs(dxW * sin + dyW * cos);
        return lx < o.hw + 24 && ly < o.hd + 24;
      }
      return Math.hypot(x - o.x, y - o.y) < o.r + 24;
    });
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
      flankSide: enemies.length % 2 === 0 ? 1 : -1,
      flankPhase: rnd(0, Math.PI * 2),
      unstuckTimer: 0,
      unstuckAngle: 0,
      stuckCheckX: x,
      stuckCheckY: y,
      stuckElapsed: 0,
      losClear: false,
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

  // Screen-space weather particles (rain / snow)
  const weatherDrops: WeatherDrop[] = [];
  const dropCount = weather === 'heavy_rain' ? 220 : weather === 'snow' ? 160 : weather === 'drizzle' ? 95 : 0;
  for (let i = 0; i < dropCount; i++) {
    weatherDrops.push({
      x: R(),
      y: R(),
      speed:
        weather === 'heavy_rain'
          ? range(1.3, 1.9)
          : weather === 'drizzle'
            ? range(0.85, 1.25)
            : range(0.12, 0.28),
      len: weather === 'heavy_rain' ? range(20, 34) : range(10, 18),
      size: weather === 'snow' ? range(1.5, 3.8) : 1.2,
      phase: range(0, Math.PI * 2),
      alpha:
        weather === 'heavy_rain'
          ? range(0.28, 0.55)
          : weather === 'drizzle'
            ? range(0.16, 0.34)
            : range(0.45, 0.85),
    });
  }

  return {
    config,
    weather,
    roadY,
    roadHalfW,
    railX,
    railHalfW,
    streamY,
    streamHalfW,
    bridges,
    gridCount,
    tiles,
    puddles,
    clutter,
    fires,
    obstacles,
    buildings,
    vehicles,
    barrels,
    pickups,
    enemies,
    dust,
    weatherDrops,
  };
}

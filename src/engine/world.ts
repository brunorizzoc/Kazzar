import { BALANCE_CONFIG } from '../data/balance';
import { ENEMY_DEFS } from '../data/enemies';
import type { BackpackItemId } from '../data/items';
import type { EnemyInstance, EnemyKind } from '../types/enemies';
import type {
  BarrelObstacle,
  BridgeRect,
  BuildingObstacle,
  BuildingStyle,
  ClutterKind,
  ClutterProp,
  DustMote,
  FaunaInstance,
  FaunaKind,
  FenceObstacle,
  FireSource,
  GroundTile,
  LevelConfig,
  MissionObjectiveNode,
  Pickup,
  Puddle,
  RockVariant,
  SiloObstacle,
  TerrainPad,
  VehicleObstacle,
  VehicleVariant,
  WeatherDrop,
  WeatherKind,
  WorldData,
  WorldObstacle,
} from '../types/game';
import { createRng, rnd } from './math';
import { bakeTerrainHeightGrid, computeAmbientReliefHeight, sampleReliefWithPads } from './terrain';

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

interface LayoutCorridors {
  roadY: number;
  roadHalfW: number;
  streamY: number;
  streamHalfW: number;
  railX: number;
  railHalfW: number;
  bridges: BridgeRect[];
  reservedLandmarks: Array<[number, number, number]>;
}

function buildLayoutCorridors(config: LevelConfig): LayoutCorridors {
  const layout = config.layoutType ?? 'perimeter';

  if (layout === 'industrial') {
    // Sector 02: Wide southern urban avenue + central freight railway yard (NO river)
    const roadY = 1760;
    const roadHalfW = 68;
    const railX = 1300;
    const railHalfW = 54;
    return {
      roadY,
      roadHalfW,
      streamY: -9999,
      streamHalfW: 0,
      railX,
      railHalfW,
      bridges: [],
      reservedLandmarks: [
        [railX, 680, 125],
        [railX, 1080, 125],
        [railX, 1460, 125],
        [railX, 2060, 125],
        [680, 560, 140],
        [1960, 660, 140],
        [640, 1220, 140],
        [1960, 1340, 140],
        [720, 2140, 140],
        [1880, 2140, 140],
        [railX - 150, 1420, 90],
      ],
    };
  }

  if (layout === 'hydro_plant') {
    // Sector 03: Northern dam service road + HUGE wide frozen hydro canal bisected by 4 dam bridges (NO rail)
    const roadY = 520;
    const roadHalfW = 54;
    const streamY = 1400;
    const streamHalfW = 112;
    const bridges: BridgeRect[] = [
      { x: 480, y: streamY, hw: 68, hd: 148, kind: 'road' },
      { x: 1080, y: streamY, hw: 76, hd: 148, kind: 'road' },
      { x: 1680, y: streamY, hw: 76, hd: 148, kind: 'road' },
      { x: 2280, y: streamY, hw: 68, hd: 148, kind: 'road' },
    ];
    return {
      roadY,
      roadHalfW,
      streamY,
      streamHalfW,
      railX: -9999,
      railHalfW: 0,
      bridges,
      reservedLandmarks: [
        [660, 1140, 95],
        [1420, 1140, 95],
        [2120, 1140, 95],
        [1380, 1680, 95],
        [820, 760, 140],
        [1960, 760, 140],
        [620, 2020, 140],
        [1320, 2120, 140],
        [2140, 2060, 140],
        [980, 1680, 95],
        [1820, 1680, 95],
      ],
    };
  }

  if (layout === 'canyon_coast') {
    // Sector 04: Jagged canyon & elevated mesas bisected by a sunken oasis canyon river (NO flat asphalt road, NO rail)
    const streamY = 1660;
    const streamHalfW = 76;
    const bridges: BridgeRect[] = [
      { x: 640, y: streamY, hw: 70, hd: 132, kind: 'road' },
      { x: 1600, y: streamY, hw: 76, hd: 132, kind: 'road' },
      { x: 2560, y: streamY, hw: 70, hd: 132, kind: 'road' },
    ];
    return {
      roadY: -9999,
      roadHalfW: 0,
      streamY,
      streamHalfW,
      railX: -9999,
      railHalfW: 0,
      bridges,
      reservedLandmarks: [
        [1580, 980, 125], // Central Mesa Boss Plateau
        [1410, 960, 115],
        [1760, 960, 105],
        [720, 2240, 130], // Western Bluff Mill
        [870, 2140, 110],
        [2460, 2480, 130], // SE Canyon Outpost
        [2280, 2460, 95],
        [2500, 1080, 130], // Eastern Highland Overlook
        [2660, 1080, 105],
        [1120, 1450, 105], // Oasis North Bank Guardhouse
        [2080, 1890, 105], // Oasis South Bank Guardhouse
        [2710, 490, 110],  // NE Summit Keep
      ],
    };
  }

  if (layout === 'urban_harbor') {
    // Sector 05: Flooded coastal metropolis boulevard + wide northern Harbor Canal bisected by 3 urban bridges (NO rail)
    const roadY = 1620;
    const roadHalfW = 72;
    const streamY = 560;
    const streamHalfW = 108;
    const bridges: BridgeRect[] = [
      { x: 680, y: streamY, hw: 74, hd: 148, kind: 'road' },
      { x: 1600, y: streamY, hw: 80, hd: 148, kind: 'road' },
      { x: 2520, y: streamY, hw: 74, hd: 148, kind: 'road' },
    ];
    return {
      roadY,
      roadHalfW,
      streamY,
      streamHalfW,
      railX: -9999,
      railHalfW: 0,
      bridges,
      reservedLandmarks: [
        [1600, 1120, 145], // Harbor Plaza Boss Arena
        // Southern urban avenue blocks
        [520, 2120, 145],
        [1180, 2240, 145],
        [2120, 2280, 145],
        [2760, 2140, 145],
        // Midtown dockside city blocks
        [480, 1200, 145],
        [1120, 1080, 145],
        [2080, 1100, 145],
        [2720, 1220, 145],
        // North pier warehouses & houses
        [1140, 240, 140],
        [2040, 240, 140],
        [360, 240, 110],
        [2280, 240, 110],
        [1600, 2560, 110],
        // Water towers
        [860, 2540, 95],
        [1600, 1980, 95],
        [2420, 1900, 95],
        [880, 840, 95],
        [2320, 840, 95],
      ],
    };
  }

  // Default / Sector 01 ('perimeter'): Rural quarantine country road + southern creek + farms & cornfields (NO rail)
  const roadY = 740;
  const roadHalfW = 52;
  const streamY = 1720;
  const streamHalfW = 36;
  const bridges: BridgeRect[] = [
    { x: 680, y: streamY, hw: 58, hd: 64, kind: 'road' },
    { x: 1720, y: streamY, hw: 54, hd: 64, kind: 'road' },
  ];
  return {
    roadY,
    roadHalfW,
    streamY,
    streamHalfW,
    railX: -9999,
    railHalfW: 0,
    bridges,
    reservedLandmarks: [
      [1120, 1080, 145],
      [1680, 1180, 145],
      [620, 1220, 135],
      [1760, 520, 135],
      [1240, 480, 115],
      [960, 1420, 95],
      [560, 2040, 125],
      [1420, 2040, 125],
    ],
  };
}

function buildTutorialWorld(config: LevelConfig, weather: WeatherKind): WorldData {
  const R = createRng(config.seed);
  const ww = config.worldSize;
  const tileSize = config.tileSize;
  const gridCount = Math.floor(ww / tileSize);
  const roadY = 480;
  const roadHalfW = 68;

  const obstacles: WorldObstacle[] = [];
  const fencePanels = 19;
  const fenceHw = fencePanels * 52 * 0.5;
  const fence: FenceObstacle = {
    type: 'fence',
    x: 340,
    y: 480,
    hw: fenceHw,
    hd: 4,
    h: 23,
    panels: fencePanels,
    rot: Math.PI / 2,
  };
  obstacles.push(fence);

  const cornerTrees: Array<[number, number, number]> = [
    [110, 110, 1.05],
    [220, 125, 0.92],
    [110, 845, 1.1],
    [235, 830, 0.96],
    [520, 115, 1.08],
    [790, 120, 1.15],
    [840, 840, 1.02],
    [540, 845, 0.98],
  ];
  cornerTrees.forEach(([tx, ty, sc], idx) => {
    obstacles.push({
      type: 'tree',
      x: tx,
      y: ty,
      r: 14,
      scale: sc,
      greenTone: 0.95 + (idx % 3) * 0.06,
      seed: 100 + idx * 37,
    });
  });

  const cornerCrates: Array<[number, number]> = [
    [280, 185],
    [280, 775],
    [660, 210],
    [660, 750],
  ];
  cornerCrates.forEach(([cx, cy], idx) => {
    obstacles.push({
      type: 'crate',
      x: cx,
      y: cy,
      hw: 18,
      hd: 18,
      h: 24,
      color: [122, 92, 58],
      useGlb: true,
      seed: 200 + idx * 19,
      isLootCrate: false,
      noJumpOver: true,
    });
  });

  const tiles: GroundTile[] = [];
  for (let i = 0; i < gridCount * gridCount; i++) {
    const y = Math.floor(i / gridCount) * tileSize + tileSize * 0.5;
    const onLane = Math.abs(y - roadY) < roadHalfW + 30;
    const dirtWeight = onLane ? 0.85 : 0.15;
    tiles.push({
      dirtWeight,
      shade: 0.9 + R() * 0.14,
      hasPebbles: onLane && R() > 0.5,
      tuftCount: onLane ? 0 : Math.floor(R() * 2),
      seed: R() * 1000,
    });
  }

  const def = ENEMY_DEFS.shambler;
  const targetDummy: EnemyInstance = {
    id: 1,
    kind: 'shambler',
    x: 540,
    y: 480,
    r: def.radius,
    sc: def.scale,
    hp: 40,
    maxHp: 40,
    speed: 0,
    detectRadius: 0,
    alerted: false,
    hasGrowled: false,
    attackCooldown: 0,
    fireCooldown: 99,
    hitFlash: 0,
    ang: Math.PI,
    wanderTimer: 99,
    wanderAngle: Math.PI,
    wandering: false,
    phase: 0,
    moving: false,
    flankSide: 1,
    flankPhase: 0,
    unstuckTimer: 0,
    unstuckAngle: 0,
    stuckCheckX: 540,
    stuckCheckY: 480,
    stuckElapsed: 0,
    losClear: true,
  };

  const dust: DustMote[] = [];
  for (let i = 0; i < 24; i++) {
    dust.push({
      x: R() * ww,
      y: R() * ww,
      z: 20 + R() * 75,
      vx: -6 + R() * 12,
      vy: -6 + R() * 12,
      phase: R() * Math.PI * 2,
      alpha: 0.16 + R() * 0.18,
    });
  }

  const worldData: WorldData = {
    config,
    weather,
    hasRelief: false,
    roadY,
    roadHalfW,
    railX: -9999,
    railHalfW: 0,
    streamY: -9999,
    streamHalfW: 0,
    bridges: [],
    gridCount,
    tiles,
    puddles: [],
    clutter: [],
    fires: [],
    obstacles,
    buildings: [],
    vehicles: [],
    barrels: [],
    pickups: [],
    enemies: [targetDummy],
    fauna: [],
    objectives: [],
    dust,
    weatherDrops: [],
  };
  bakeTerrainHeightGrid(worldData, 101);
  return worldData;
}

function buildBaseOutpostWorld(config: LevelConfig, weather: WeatherKind): WorldData {
  const R = createRng(config.seed);
  const ww = config.worldSize;
  const tileSize = config.tileSize;
  const gridCount = Math.floor(ww / tileSize);
  const roadY = 785;
  const roadHalfW = 52;
  const stations = config.baseStations ?? [];

  const buildings: BuildingObstacle[] = [
    {
      type: 'building',
      style: 'warehouse',
      x: 460,
      y: 450,
      hw: 235,
      hd: 195,
      h: 72,
      doorX: 460,
      doorHalfW: 75,
      wallThickness: 10,
      roofAlpha: 1,
      wallColor: [128, 138, 140],
      roofColor: [94, 105, 109],
      seed: 707,
    },
  ];
  const obstacles: WorldObstacle[] = [...buildings];

  // Storage props are grouped inside the warehouse, away from station markers.
  const crateSpecs: Array<{ x: number; y: number; rot: number }> = [
    { x: 270, y: 535, rot: 0.15 },
    { x: 650, y: 450, rot: -0.2 },
    { x: 650, y: 485, rot: 0.05 },
    { x: 270, y: 575, rot: -0.1 },
  ];
  crateSpecs.forEach((cs, idx) => {
    obstacles.push({
      type: 'crate',
      x: cs.x,
      y: cs.y,
      hw: 16,
      hd: 16,
      h: 24,
      color: [132, 98, 60],
      useGlb: false,
      seed: 410 + idx * 17,
      rot: cs.rot,
      isLootCrate: false,
      noJumpOver: true,
    });
  });

  // A few trees remain outside the working yard.
  const baseTrees: Array<[number, number, number]> = [
    [82, 88, 1.05],
    [838, 92, 1.12],
    [88, 842, 1.06],
    [840, 838, 0.95],
  ];
  baseTrees.forEach(([tx, ty, sc], idx) => {
    obstacles.push({
      type: 'tree',
      x: tx,
      y: ty,
      r: 14,
      scale: sc,
      greenTone: 0.92 + (idx % 3) * 0.06,
      seed: 600 + idx * 29,
    });
  });

  // Low barriers keep the exit lane clear without turning the yard into a maze.
  const fenceSpecs: Array<{ x: number; y: number; panels: number; rot: number }> = [
    { x: 300, y: 718, panels: 3, rot: 0 },
    { x: 620, y: 718, panels: 3, rot: 0 },
  ];
  for (const fs of fenceSpecs) {
    obstacles.push({
      type: 'fence',
      x: fs.x,
      y: fs.y,
      hw: fs.panels * 52 * 0.5,
      hd: 4,
      h: 23,
      panels: fs.panels,
      rot: fs.rot,
    });
  }

  // Non-explosive utility drums beside the warehouse.
  const barrels: BarrelObstacle[] = [
    [810, 350],
    [842, 388],
    [810, 426],
  ].map(([bx, by], idx) => {
    const b: BarrelObstacle = {
      type: 'barrel',
      id: idx + 1,
      x: bx,
      y: by,
      r: 10,
      h: 24,
      hp: 999,
      maxHp: 999,
      explosive: false,
      destroyed: false,
    };
    obstacles.push(b);
    return b;
  });

  // Compound dirt paths connecting Spawn -> Campfire -> 4 Stations
  const tiles: GroundTile[] = [];
  for (let i = 0; i < gridCount * gridCount; i++) {
    const x = (i % gridCount) * tileSize + tileSize * 0.5;
    const y = Math.floor(i / gridCount) * tileSize + tileSize * 0.5;
    let dirtWeight = 0.08;
    const dCenter = Math.hypot(x - 460, y - 470);
    if (Math.abs(x - 460) < 245 && Math.abs(y - 450) < 205) {
      dirtWeight = Math.max(dirtWeight, 0.92);
    }
    if (dCenter < 170) dirtWeight = Math.max(dirtWeight, 0.72 * (1 - dCenter / 210));
    if (Math.abs(y - roadY) < roadHalfW + 18) dirtWeight = Math.max(dirtWeight, 0.82);
    for (const st of stations) {
      const dPath = distToSegment(x, y, 460, 470, st.x, st.y);
      if (dPath < 62) dirtWeight = Math.max(dirtWeight, 0.78 * (1 - dPath / 72));
    }
    if (Math.abs(x - 460) < 90 && y > 660 && y < roadY + 45) dirtWeight = Math.max(dirtWeight, 0.88);
    tiles.push({
      dirtWeight: Math.min(1, dirtWeight),
      shade: 0.9 + R() * 0.14,
      hasPebbles: dirtWeight > 0.45 && R() > 0.5,
      tuftCount: dirtWeight < 0.35 ? Math.floor(R() * 2) : 0,
      seed: R() * 1000,
    });
  }

  const fires: FireSource[] = [{ x: 460, y: 445, z: 4, radius: 15, seed: 21 }];
  const clutter: ClutterProp[] = [
    { kind: 'tires', x: 545, y: 740, r: 22, rot: 0.4, seed: 11 },
    { kind: 'rubble', x: 185, y: 265, r: 24, rot: 1.1, seed: 29 },
  ];
  const dust: DustMote[] = [];
  for (let i = 0; i < 28; i++) {
    dust.push({
      x: R() * ww,
      y: R() * ww,
      z: 20 + R() * 75,
      vx: -6 + R() * 12,
      vy: -6 + R() * 12,
      phase: R() * Math.PI * 2,
      alpha: 0.14 + R() * 0.16,
    });
  }

  const worldData: WorldData = {
    config,
    weather,
    hasRelief: false,
    roadY,
    roadHalfW,
    railX: -9999,
    railHalfW: 0,
    streamY: -9999,
    streamHalfW: 0,
    bridges: [],
    gridCount,
    tiles,
    puddles: [],
    clutter,
    fires,
    obstacles,
    buildings,
    vehicles: [],
    barrels,
    pickups: [],
    enemies: [],
    fauna: [],
    objectives: [],
    baseStations: stations,
    dust,
    weatherDrops: [],
  };
  bakeTerrainHeightGrid(worldData, 101);
  return worldData;
}

export function buildWorld(config: LevelConfig, weatherOverride?: WeatherKind): WorldData {
  const layout = config.layoutType ?? 'perimeter';
  const weather = weatherOverride ?? config.weather ?? pickRandomWeather();
  if (config.isTutorial || layout === 'tutorial') {
    return buildTutorialWorld(config, weather);
  }
  if (config.isBaseHub || layout === 'base_outpost') {
    return buildBaseOutpostWorld(config, weather);
  }
  const R = createRng(config.seed);
  const range = (min: number, max: number) => min + R() * (max - min);
  const ww = config.worldSize;
  const tileSize = config.tileSize;
  const gridCount = Math.floor(ww / tileSize);

  const {
    roadY,
    roadHalfW,
    streamY,
    streamHalfW,
    railX,
    railHalfW,
    bridges,
    reservedLandmarks,
  } = buildLayoutCorridors(config);

  const onCorridor = (x: number, y: number, margin: number) =>
    (roadHalfW > 0 && Math.abs(y - roadY) < roadHalfW + margin) ||
    (streamHalfW > 0 && Math.abs(y - streamY) < streamHalfW + margin + 18) ||
    (railHalfW > 0 && Math.abs(x - railX) < railHalfW + margin);

  const onBridgeApproach = (x: number, y: number, margin: number) =>
    bridges.some(
      (br) => Math.abs(x - br.x) < br.hw + margin && Math.abs(y - br.y) < br.hd + margin + 65,
    );

  const objectives: MissionObjectiveNode[] = (config.objectives ?? []).map((spec) => ({
    ...spec,
    maxHp: spec.hp,
    completed: false,
    hitFlash: 0,
  }));

  const onLandmark = (x: number, y: number, margin: number) =>
    reservedLandmarks.some(([lx, ly, lr]) => Math.hypot(x - lx, y - ly) < lr + margin) ||
    objectives.some((obj) => Math.hypot(x - obj.x, y - obj.y) < obj.r + margin + 24);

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

  const hasRelief = layout === 'canyon_coast';
  const terrainPads: TerrainPad[] = [];
  const registerPad = (x: number, y: number, innerR: number, outerR: number, explicitH?: number) => {
    if (!hasRelief) return;
    const h =
      explicitH !== undefined
        ? explicitH
        : sampleReliefWithPads(config, streamY, streamHalfW, terrainPads, x, y);
    terrainPads.push({ x, y, innerR, outerR, h });
  };

  if (hasRelief) {
    // Anchor key canyon tactical elevations first so plateaus, spawn, summit, and bridge ramps stay cleanly graded
    registerPad(
      config.spawn.x,
      config.spawn.y,
      135,
      260,
      computeAmbientReliefHeight(config.spawn.x, config.spawn.y, ww, streamY, streamHalfW),
    );
    registerPad(config.extraction.x, config.extraction.y, 165, 320, 112);
    registerPad(1580, 980, 220, 380, 92); // Central Canyon Mesa
    for (const br of bridges) {
      registerPad(br.x, br.y - br.hd - 14, 72, 180, 8);
      registerPad(br.x, br.y + br.hd + 14, 72, 180, 8);
    }
    for (const [lx, ly, lr] of reservedLandmarks) {
      registerPad(lx, ly, lr + 22, lr + 150);
    }
    for (const obj of objectives) {
      registerPad(obj.x, obj.y, obj.r + 36, obj.r + 140);
    }
  }

  // Biome-specific procedural buildings
  const styles: BuildingStyle[] =
    layout === 'perimeter'
      ? ['cabin', 'cabin', 'shelter']
      : layout === 'industrial' || layout === 'urban_harbor'
        ? ['brick', 'brick', 'shelter']
        : layout === 'canyon_coast'
          ? ['cabin', 'brick', 'shelter']
          : ['brick', 'shelter'];

  const wallPalettes: Record<BuildingStyle, [number, number, number]> =
    layout === 'hydro_plant'
      ? {
          cabin: [108, 122, 134],
          brick: [94, 108, 122],
          shelter: [84, 98, 112],
          warehouse: [104, 113, 116],
        }
      : layout === 'urban_harbor'
        ? {
            cabin: [88, 96, 104],
            brick: [94, 104, 116],
            shelter: [74, 86, 94],
            warehouse: [92, 102, 106],
          }
        : layout === 'industrial'
          ? {
              cabin: [112, 98, 86],
              brick: [124, 116, 108],
              shelter: [92, 98, 92],
              warehouse: [104, 113, 116],
            }
          : layout === 'canyon_coast'
            ? {
                cabin: [164, 114, 82],
                brick: [148, 94, 72],
                shelter: [122, 104, 82],
                warehouse: [142, 110, 91],
              }
            : {
                cabin: [138, 108, 76],
                brick: [148, 136, 122],
                shelter: [114, 120, 102],
                warehouse: [104, 113, 116],
              };

  const roofPalettes: Record<BuildingStyle, [number, number, number]> =
    layout === 'hydro_plant'
      ? {
          cabin: [176, 188, 198],
          brick: [158, 172, 184],
          shelter: [164, 176, 186],
          warehouse: [142, 153, 158],
        }
      : layout === 'urban_harbor'
        ? {
            cabin: [68, 76, 84],
            brick: [56, 64, 74],
            shelter: [82, 92, 96],
            warehouse: [64, 76, 82],
          }
        : layout === 'canyon_coast'
          ? {
              cabin: [124, 68, 48],
              brick: [96, 68, 56],
              shelter: [132, 114, 88],
              warehouse: [106, 84, 66],
            }
          : {
              cabin: [108, 66, 52],
              brick: [76, 70, 66],
              shelter: [118, 124, 122],
              warehouse: [84, 96, 101],
            };

  const targetBuildings = Math.max(config.buildingCount, 4);
  for (let n = 0; n < 850 && buildings.length < targetBuildings; n++) {
    const x = range(260, ww - 260);
    const y = range(260, ww - 260);
    if (
      farFromEndpoints(x, y, 340) &&
      !onCorridor(x, y, 115) &&
      !onBridgeApproach(x, y, 90) &&
      !onLandmark(x, y, 75) &&
      buildings.every((b) => Math.hypot(b.x - x, b.y - y) > 420)
    ) {
      const idx = buildings.length;
      const style = styles[idx % styles.length];
      const hw = style === 'shelter' ? range(58, 72) : range(68, 92);
      const hd = style === 'shelter' ? range(48, 60) : range(54, 72);
      buildings.push({
        type: 'building',
        style,
        x,
        y,
        hw,
        hd,
        h: style === 'shelter' ? 48 : range(50, 56),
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
    registerPad(b.x, b.y, Math.max(b.hw, b.hd) + 45, Math.max(b.hw, b.hd) + 165);
    obstacles.push(b);
    for (let k = 0; k < 2; k++) {
      const side = k === 0 ? (idx % 2 === 0 ? -1 : 1) : R() < 0.5 ? -1 : 1;
      const dist = k === 0 ? range(15, 20) : range(28, 56);
      const cy =
        k === 0
          ? b.y + (idx % 2 === 0 ? -b.hd * 0.35 : b.hd * 0.35)
          : b.y + range(-b.hd * 0.7, b.hd * 0.7);
      const isSearchableRaidCrate = Boolean(config.isExtractionRaid) && k === 1;
      obstacles.push({
        type: 'crate',
        x: b.x + side * (b.hw + dist),
        y: cy,
        hw: 14,
        hd: 14,
        h: 26,
        color: isSearchableRaidCrate ? [168, 128, 62] : [148, 110, 66],
        useGlb: isSearchableRaidCrate ? false : k === 0 ? false : (idx + k) % 2 === 1,
        seed: idx * 7 + k,
        rot: k === 0 ? 0 : ((idx + k) % 4) * 0.4,
        isLootCrate: isSearchableRaidCrate,
        noJumpOver: isSearchableRaidCrate,
      });
    }
    const stageSupplies =
      config.stageIndex <= 2
        ? BALANCE_CONFIG.worldBuildingSupplyWeightsByStage.early
        : BALANCE_CONFIG.worldBuildingSupplyWeightsByStage.late;
    const supplyA =
      idx % 2 === 0
        ? stageSupplies[0]
        : stageSupplies[(idx * 2 + 1) % stageSupplies.length];
    const supplyB =
      idx % 2 === 1
        ? stageSupplies[0]
        : stageSupplies[(idx + 2) % stageSupplies.length];

    const isInsideBuildingInterior = (px: number, py: number, b: BuildingObstacle) =>
      Math.abs(px - b.x) < b.hw - 16 && Math.abs(py - b.y) < b.hd - 16;

    const isPickupSpotValid = (px: number, py: number): boolean => {
      if (px < 65 || px > ww - 65 || py < 65 || py > ww - 65) return false;
      const onBridge = bridges.some(
        (br) => Math.abs(px - br.x) < br.hw - 10 && Math.abs(py - br.y) < br.hd,
      );
      if (streamHalfW > 0 && Math.abs(py - streamY) < streamHalfW + 16 && !onBridge) {
        return false;
      }
      if (fires.some((f) => Math.hypot(px - f.x, py - f.y) < f.radius + 18)) return false;
      if (objectives.some((obj) => Math.hypot(px - obj.x, py - obj.y) < obj.r + 18)) return false;
      if (pickups.some((pk) => Math.hypot(px - pk.x, py - pk.y) < 20)) return false;
      for (const o of obstacles) {
        if (o.type === 'building') {
          if (isInsideBuildingInterior(px, py, o)) continue;
          if (Math.abs(px - o.x) < o.hw + 14 && Math.abs(py - o.y) < o.hd + 14) {
            return false;
          }
          continue;
        }
        if (o.type === 'crate' || o.type === 'fence') {
          const rot = o.rot ?? 0;
          const cos = Math.cos(-rot);
          const sin = Math.sin(-rot);
          const dxW = px - o.x;
          const dyW = py - o.y;
          const lx = Math.abs(dxW * cos - dyW * sin);
          const ly = Math.abs(dxW * sin + dyW * cos);
          if (lx < o.hw + 14 && ly < o.hd + 14) return false;
          continue;
        }
        if (o.type === 'vehicle') {
          if (Math.abs(px - o.x) < o.hw + 14 && Math.abs(py - o.y) < o.hd + 14) return false;
          continue;
        }
        if (Math.hypot(px - o.x, py - o.y) < o.r + 14) return false;
      }
      return true;
    };

    const pushPickupSafe = (
      px: number,
      py: number,
      payload: Omit<Pickup, 'id' | 'x' | 'y'>,
    ) => {
      let fx = px;
      let fy = py;
      let placed = isPickupSpotValid(fx, fy);
      if (!placed) {
        const radii = [20, 34, 48, 64];
        outer: for (const rad of radii) {
          for (let a = 0; a < 8; a++) {
            const ang = (a / 8) * Math.PI * 2;
            const cx = px + Math.cos(ang) * rad;
            const cy = py + Math.sin(ang) * rad;
            if (isPickupSpotValid(cx, cy)) {
              fx = cx;
              fy = cy;
              placed = true;
              break outer;
            }
          }
        }
      }
      if (placed) {
        pickups.push({
          id: nextPickupId++,
          x: fx,
          y: fy,
          ...payload,
        });
      }
    };

    const pushSupplyPickup = (
      px: number,
      py: number,
      entry: (typeof stageSupplies)[number],
    ) => {
      if (entry.kind === 'ammo') {
        pushPickupSafe(px, py, { kind: 'ammo', amount: entry.amount });
      } else if (entry.kind === 'medkit') {
        pushPickupSafe(px, py, { kind: 'medkit', amount: entry.amount, itemId: 'medkit' });
      } else {
        pushPickupSafe(px, py, { kind: 'item', amount: entry.amount, itemId: entry.itemId });
      }
    };

    pushSupplyPickup(
      b.x + (idx % 2 ? 1 : -1) * (b.hw + range(30, 50)),
      b.y + (idx % 2 ? -1 : 1) * (b.hd + range(30, 50)),
      supplyA,
    );
    pushSupplyPickup(b.x - b.hw * 0.35, b.y - b.hd * 0.22, supplyB);

    // Guaranteed RPG equipment & RedBull / tactical ammo spawns distributed across sectors
    const earlyGearPool: BackpackItemId[] = [
      'capacete_tatico',
      'colete_leve',
      'luvas_taticas',
      'botas_taticas',
    ];
    const lateGearPool: BackpackItemId[] = [
      'capacete_pesado',
      'colete_balistico',
      'luvas_assalto',
      'botas_combate',
      'capacete_tatico',
      'colete_leve',
      'luvas_taticas',
      'botas_taticas',
    ];
    if (idx === 0 || idx === 2 || idx === 4) {
      const gearPool = config.stageIndex <= 2 ? earlyGearPool : lateGearPool;
      const gearOffset = (config.stageIndex + idx) % gearPool.length;
      const gearItemId = gearPool[gearOffset];
      pushPickupSafe(b.x + b.hw * 0.25, b.y + b.hd * 0.18, {
        kind: 'item',
        itemId: gearItemId,
        amount: 1,
      });
    }
    if (idx === 0) {
      pushPickupSafe(b.x - (b.hw + 32), b.y, {
        kind: 'item',
        itemId: 'energetico',
        amount: 1,
      });
    }

    if (idx === 1 || idx === 2 || idx === 3) {
      const weaponId =
        idx === 1 ? 'escopeta_tatica' : idx === 2 ? 'sniper_tatica' : 'rifle_assalto';
      pushPickupSafe(
        b.x + (idx % 2 ? -1 : 1) * (b.hw + 42),
        b.y + (idx % 2 ? 1 : -1) * (b.hd + 42),
        {
          kind: 'weapon',
          amount: 1,
          weaponId,
        },
      );
    }

    clutter.push({
      kind: idx % 2 === 0 ? 'rubble' : 'trash',
      x: b.x + (idx % 2 ? -1 : 1) * (b.hw + range(24, 52)),
      y: b.y - b.hd - range(18, 34),
      r: range(22, 34),
      rot: range(0, Math.PI * 2),
      seed: R() * 1000,
    });
  });

  if (config.isExtractionRaid) {
    let spawnedExtraLoot = 0;
    for (let n = 0; n < 180 && spawnedExtraLoot < 4; n++) {
      const lx = range(260, ww - 260);
      const ly = range(260, ww - 260);
      if (
        farFromEndpoints(lx, ly, 260) &&
        !onCorridor(lx, ly, 45) &&
        !onBridgeApproach(lx, ly, 45) &&
        !onLandmark(lx, ly, 60) &&
        buildings.every((b) => Math.abs(lx - b.x) > b.hw + 45 || Math.abs(ly - b.y) > b.hd + 45) &&
        obstacles.every((o) => Math.hypot(lx - o.x, ly - o.y) > 55)
      ) {
        obstacles.push({
          type: 'crate',
          x: lx,
          y: ly,
          hw: 16,
          hd: 16,
          h: 24,
          color: [176, 134, 62],
          useGlb: false,
          seed: 900 + spawnedExtraLoot * 23,
          rot: (spawnedExtraLoot % 3) * 0.35,
          isLootCrate: true,
          noJumpOver: true,
        });
        spawnedExtraLoot++;
      }
    }
  }

  // Biome-specific Silos / Turbine Towers
  const siloSpots: Array<[number, number, number]> =
    layout === 'perimeter'
      ? [
          [1840, 1210, 26],
          [1920, 1210, 26],
        ]
      : layout === 'industrial'
        ? [
            [railX - 135, 580, 32],
            [railX - 135, 670, 32],
            [railX + 135, 860, 32],
            [railX - 135, 1980, 32],
            [railX + 135, 2060, 30],
            [railX + 135, 2150, 30],
          ]
        : layout === 'canyon_coast'
          ? [
              [1020, 2120, 30],
              [1100, 2120, 30],
              [1940, 820, 32],
              [2030, 820, 32],
              [2380, 1280, 30],
              [580, 1060, 30],
            ]
          : layout === 'urban_harbor'
            ? [
                // Harbor fuel depots & pierhead storage silos
                [420, 785, 30],
                [500, 785, 30],
                [2680, 785, 30],
                [1420, 260, 30],
                [1500, 260, 30],
              ]
            : [
                // Hydro dam turbine condensers flanking north & south banks
                [620, 1215, 32],
                [860, 1215, 32],
                [1840, 1215, 32],
                [2080, 1215, 32],
                [620, 1595, 34],
                [860, 1595, 34],
                [1840, 1595, 34],
                [2080, 1595, 34],
              ];

  for (const [sx, sy, sr] of siloSpots) {
    if (buildings.some((b) => Math.hypot(b.x - sx, b.y - sy) < b.hw + sr + 30)) continue;
    registerPad(sx, sy, sr + 28, sr + 115);
    const silo: SiloObstacle = {
      type: 'silo',
      x: sx,
      y: sy,
      r: sr,
      h: 118,
      color:
        layout === 'hydro_plant'
          ? [136, 152, 168]
          : layout === 'canyon_coast'
            ? [154, 118, 92]
            : layout === 'urban_harbor'
              ? [102, 116, 126]
              : [134, 140, 142],
      seed: R() * 1000,
    };
    obstacles.push(silo);
  }

  // Biome-specific Vehicles & Military Blockades
  const vehicleSpecs: Array<{
    x: number;
    y: number;
    variant: VehicleVariant;
    alongX: boolean;
    dir: number;
    color: [number, number, number];
  }> =
    layout === 'perimeter'
      ? [
          { x: 520, y: roadY - 18, variant: 'sedan', alongX: true, dir: 1, color: [116, 124, 114] },
          { x: 1020, y: roadY + 20, variant: 'jeep', alongX: true, dir: -1, color: [112, 122, 92] },
          { x: 1580, y: roadY - 18, variant: 'van', alongX: true, dir: 1, color: [118, 126, 98] },
          { x: 680, y: streamY - 135, variant: 'tank', alongX: false, dir: 1, color: [88, 98, 78] },
          { x: 1720, y: streamY + 135, variant: 'truck', alongX: false, dir: -1, color: [122, 82, 68] },
        ]
      : layout === 'industrial'
        ? [
            { x: 580, y: roadY - 24, variant: 'truck', alongX: true, dir: 1, color: [108, 76, 62] },
            { x: 960, y: roadY + 24, variant: 'tank', alongX: true, dir: -1, color: [76, 86, 68] },
            { x: 1620, y: roadY - 24, variant: 'tank', alongX: true, dir: 1, color: [78, 88, 72] },
            { x: 2040, y: roadY + 20, variant: 'van', alongX: true, dir: -1, color: [102, 110, 96] },
            { x: railX - 150, y: 1220, variant: 'tank', alongX: false, dir: 1, color: [82, 94, 76] },
            { x: railX + 165, y: 1120, variant: 'jeep', alongX: false, dir: -1, color: [108, 116, 88] },
            { x: 940, y: 920, variant: 'jeep', alongX: true, dir: 1, color: [98, 108, 86] },
            { x: 1840, y: 820, variant: 'truck', alongX: false, dir: 1, color: [94, 88, 82] },
          ]
        : layout === 'canyon_coast'
          ? [
              { x: 520, y: 2680, variant: 'jeep', alongX: true, dir: 1, color: [138, 116, 84] },
              { x: 640, y: 1860, variant: 'tank', alongX: false, dir: 1, color: [108, 92, 72] },
              { x: 1600, y: 1455, variant: 'tank', alongX: false, dir: -1, color: [96, 84, 66] },
              { x: 2560, y: 1860, variant: 'jeep', alongX: false, dir: 1, color: [128, 108, 78] },
              { x: 1320, y: 1090, variant: 'truck', alongX: true, dir: 1, color: [126, 84, 64] },
              { x: 2240, y: 940, variant: 'tank', alongX: true, dir: -1, color: [94, 82, 68] },
              { x: 2660, y: 660, variant: 'jeep', alongX: true, dir: -1, color: [134, 112, 82] },
            ]
          : layout === 'urban_harbor'
            ? [
                // Coastal boulevard checkpoints, midtown plaza armor & north harbor bridgeheads
                { x: 560, y: roadY - 24, variant: 'sedan', alongX: true, dir: 1, color: [92, 102, 112] },
                { x: 980, y: roadY + 24, variant: 'tank', alongX: true, dir: -1, color: [68, 82, 86] },
                { x: 1480, y: roadY - 24, variant: 'van', alongX: true, dir: 1, color: [88, 98, 104] },
                { x: 1960, y: roadY + 24, variant: 'truck', alongX: true, dir: -1, color: [82, 92, 98] },
                { x: 2480, y: roadY - 24, variant: 'jeep', alongX: true, dir: 1, color: [94, 108, 96] },
                { x: 680, y: 745, variant: 'tank', alongX: false, dir: 1, color: [64, 78, 84] },
                { x: 1600, y: 745, variant: 'jeep', alongX: false, dir: 1, color: [88, 102, 94] },
                { x: 2520, y: 745, variant: 'tank', alongX: false, dir: -1, color: [66, 78, 84] },
                { x: 2520, y: 375, variant: 'truck', alongX: false, dir: 1, color: [78, 86, 94] },
                { x: 1380, y: 1120, variant: 'jeep', alongX: true, dir: 1, color: [84, 96, 92] },
                { x: 1820, y: 1120, variant: 'tank', alongX: true, dir: -1, color: [66, 80, 86] },
              ]
            : [
                // Hydro dam: armored checkpoints guarding bridgeheads & dam service road
                { x: 740, y: roadY - 18, variant: 'jeep', alongX: true, dir: 1, color: [92, 108, 118] },
                { x: 1460, y: roadY + 20, variant: 'truck', alongX: true, dir: -1, color: [84, 96, 108] },
                { x: 2060, y: roadY - 18, variant: 'sedan', alongX: true, dir: 1, color: [110, 122, 132] },
                { x: 480, y: 1185, variant: 'tank', alongX: false, dir: 1, color: [72, 86, 98] },
                { x: 1080, y: 1625, variant: 'tank', alongX: false, dir: -1, color: [68, 80, 92] },
                { x: 1680, y: 1185, variant: 'jeep', alongX: false, dir: 1, color: [94, 108, 114] },
                { x: 2280, y: 1625, variant: 'tank', alongX: false, dir: -1, color: [74, 86, 96] },
              ];

  for (const spec of vehicleSpecs) {
    if (buildings.some((b) => Math.abs(spec.x - b.x) < b.hw + 45 && Math.abs(spec.y - b.y) < b.hd + 45)) {
      continue;
    }
    if (
      bridges.some((br) => Math.abs(spec.x - br.x) < br.hw + 36 && Math.abs(spec.y - br.y) < br.hd + 36) ||
      (streamHalfW > 0 && Math.abs(spec.y - streamY) < streamHalfW + 32) ||
      (railHalfW > 0 && Math.abs(spec.x - railX) < railHalfW + 24)
    ) {
      continue;
    }
    const len =
      spec.variant === 'tank'
        ? 46
        : spec.variant === 'truck'
          ? 42
          : spec.variant === 'van'
            ? 36
            : spec.variant === 'jeep'
              ? 34
              : 32;
    const wid = spec.variant === 'tank' ? 24 : spec.variant === 'truck' ? 21 : 18;
    const hp = spec.variant === 'tank' ? 24 : spec.variant === 'truck' ? 14 : spec.variant === 'jeep' ? 12 : 10;
    const v: VehicleObstacle = {
      type: 'vehicle',
      id: nextVehicleId++,
      variant: spec.variant,
      x: spec.x,
      y: spec.y,
      hw: spec.alongX ? len : wid,
      hd: spec.alongX ? wid : len,
      h: spec.variant === 'tank' ? 36 : spec.variant === 'truck' ? 32 : spec.variant === 'van' ? 28 : 24,
      facingX: spec.alongX ? spec.dir : 0,
      facingY: spec.alongX ? 0 : spec.dir,
      hp,
      maxHp: hp,
      destroyed: false,
      smokeTimer: 0,
      color: spec.color,
    };
    registerPad(v.x, v.y, Math.max(v.hw, v.hd) + 22, Math.max(v.hw, v.hd) + 90);
    vehicles.push(v);
    obstacles.push(v);
  }

  // Biome-specific Explosive Barrels
  const barrelSpots: Array<[number, number, boolean]> =
    layout === 'perimeter'
      ? [
          [570, roadY - 22, true],
          [1065, roadY + 26, true],
          [1640, roadY - 22, false],
          [735, streamY - 125, true],
          [1675, streamY + 125, true],
          [1180, 1260, true],
        ]
      : layout === 'industrial'
        ? [
            [635, roadY - 22, true],
            [1015, roadY + 28, true],
            [1560, roadY - 24, true],
            [railX - 88, 860, true],
            [railX + 88, 1020, true],
            [railX - 88, 1340, true],
            [railX + 88, 1620, true],
            [990, 940, true],
            [1800, 860, false],
            [1540, 1180, true],
          ]
      : layout === 'canyon_coast'
        ? [
            [590, 2660, true],
            [695, 1850, true],
            [1535, 1465, true],
            [1665, 1465, true],
            [2495, 1850, true],
            [1480, 1085, true],
            [1690, 1085, true],
            [2180, 960, true],
            [2600, 660, true],
            [920, 2190, false],
            [2400, 2440, true],
          ]
      : layout === 'urban_harbor'
        ? [
            [625, roadY - 24, true],
            [1045, roadY + 26, true],
            [1545, roadY - 24, true],
            [2025, roadY + 26, true],
            [2545, roadY - 24, true],
            [740, 740, true],
            [1540, 745, true],
            [2460, 740, true],
            [2460, 380, true],
            [1445, 1120, true],
            [1755, 1120, true],
            [490, 770, false],
          ]
        : [
            [795, roadY - 22, true],
            [1520, roadY + 24, true],
            [430, 1215, true],
            [530, 1585, true],
            [1020, 1215, true],
            [1140, 1585, true],
            [1620, 1215, true],
            [1740, 1585, true],
            [2220, 1215, true],
            [2340, 1585, true],
            [1540, 1920, true],
            [1840, 1940, true],
          ];

  for (const [bx, by, explosive] of barrelSpots) {
    if (
      buildings.some((b) => Math.abs(bx - b.x) < b.hw + 20 && Math.abs(by - b.y) < b.hd + 20) ||
      bridges.some((br) => Math.abs(bx - br.x) < br.hw + 18 && Math.abs(by - br.y) < br.hd + 18) ||
      (streamHalfW > 0 && Math.abs(by - streamY) < streamHalfW + 18) ||
      vehicles.some((v) => Math.abs(bx - v.x) < v.hw + 14 && Math.abs(by - v.y) < v.hd + 14)
    ) {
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

  // Streetlights / Utility Poles along each map's road & bridges
  if (roadHalfW > 0) {
    for (let px = 220; px <= ww - 220; px += 340) {
      if (railHalfW > 0 && Math.abs(px - railX) < 75) continue;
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
  }
  for (const br of bridges) {
    obstacles.push({
      type: 'pole',
      x: br.x - br.hw - 12,
      y: br.y - br.hd - 14,
      r: 5,
      h: 88,
      hasLight: true,
      facingRight: true,
    });
  }

  // Biome-specific Fires
  if (layout === 'perimeter') {
    fires.push(
      { x: 420, y: 420, z: 4, radius: 15, seed: 12 },
      { x: 1360, y: roadY + 34, z: 4, radius: 17, seed: 47 },
      { x: 1760, y: 1860, z: 4, radius: 18, seed: 89 },
    );
  } else if (layout === 'industrial') {
    fires.push(
      { x: 460, y: roadY - 46, z: 4, radius: 18, seed: 12 },
      { x: railX - 115, y: 1380, z: 4, radius: 20, seed: 47 },
      { x: 1720, y: roadY + 42, z: 4, radius: 18, seed: 89 },
      { x: 1120, y: 740, z: 4, radius: 16, seed: 131 },
    );
  } else if (layout === 'canyon_coast') {
    fires.push(
      { x: 440, y: 2740, z: 4, radius: 16, seed: 12 },
      { x: 960, y: 2140, z: 4, radius: 18, seed: 47 },
      { x: 1380, y: 1180, z: 4, radius: 20, seed: 89 },
      { x: 2360, y: 2420, z: 4, radius: 18, seed: 131 },
      { x: 2580, y: 580, z: 4, radius: 18, seed: 177 },
    );
  } else if (layout === 'urban_harbor') {
    fires.push(
      { x: 460, y: 2680, z: 4, radius: 17, seed: 14 },
      { x: 1120, y: 1480, z: 4, radius: 18, seed: 51 },
      { x: 2120, y: 1480, z: 4, radius: 18, seed: 93 },
      { x: 1600, y: 920, z: 4, radius: 20, seed: 141 },
      { x: 2520, y: 260, z: 4, radius: 17, seed: 189 },
    );
  } else {
    fires.push(
      { x: 400, y: 420, z: 4, radius: 16, seed: 12 },
      { x: 1005, y: 1185, z: 4, radius: 18, seed: 47 },
      { x: 1755, y: 1185, z: 4, radius: 18, seed: 89 },
      { x: 1155, y: 1615, z: 4, radius: 19, seed: 131 },
      { x: 1920, y: 1880, z: 4, radius: 20, seed: 177 },
    );
  }

  // Biome-specific wooden fences
  const panelSpanUnits = 52;
  const fenceSpecs: Array<{ x: number; y: number; panels: number; rot: number }> =
    layout === 'perimeter'
      ? [
          { x: 440, y: roadY - roadHalfW - 22, panels: 5, rot: 0 },
          { x: 1320, y: roadY + roadHalfW + 22, panels: 6, rot: 0 },
          { x: 1920, y: roadY - roadHalfW - 22, panels: 5, rot: 0 },
          { x: 420, y: 1200, panels: 6, rot: Math.PI / 2 },
          { x: 1980, y: 1460, panels: 6, rot: Math.PI / 2 },
        ]
      : layout === 'industrial'
        ? [
            { x: 460, y: roadY - roadHalfW - 24, panels: 5, rot: 0 },
            { x: 1960, y: roadY - roadHalfW - 24, panels: 5, rot: 0 },
            { x: railX - 110, y: 500, panels: 5, rot: Math.PI / 2 },
          ]
        : layout === 'canyon_coast'
          ? [
              { x: 640, y: 2420, panels: 4, rot: 0 },
              { x: 1580, y: 1240, panels: 5, rot: 0 },
              { x: 2460, y: 1240, panels: 4, rot: 0 },
            ]
          : layout === 'urban_harbor'
            ? [
                { x: 340, y: 745, panels: 4, rot: 0 },
                { x: 1140, y: 745, panels: 5, rot: 0 },
                { x: 2060, y: 745, panels: 5, rot: 0 },
                { x: 1600, y: 1360, panels: 5, rot: 0 },
              ]
            : [
                { x: 460, y: roadY - roadHalfW - 24, panels: 5, rot: 0 },
                { x: 1820, y: roadY + roadHalfW + 24, panels: 6, rot: 0 },
                { x: 2420, y: roadY - roadHalfW - 24, panels: 5, rot: 0 },
              ];

  for (const fs of fenceSpecs) {
    const hw = fs.panels * panelSpanUnits * 0.5;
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

  // Biome-specific Clutter & Fallen Logs
  const clutterKinds: ClutterKind[] =
    layout === 'perimeter'
      ? ['trash', 'rubble', 'tires']
      : layout === 'industrial' || layout === 'urban_harbor'
        ? ['rubble', 'tires', 'trash', 'rubble']
        : ['rubble', 'trash', 'tires'];

  const clutterTarget = layout === 'industrial' || layout === 'urban_harbor' ? 44 : 32;
  for (let n = 0, c = 0; n < 300 && c < clutterTarget; n++) {
    const x = range(90, ww - 90);
    const y = range(90, ww - 90);
    if (
      (streamHalfW > 0 && Math.abs(y - streamY) < streamHalfW + 24) ||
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

  const logTarget =
    layout === 'hydro_plant'
      ? 16
      : layout === 'canyon_coast'
        ? 18
        : layout === 'perimeter'
          ? 12
          : layout === 'urban_harbor'
            ? 8
            : 4;
  for (let n = 0, c = 0; n < 260 && c < logTarget; n++) {
    const x = range(110, ww - 110);
    const y = range(110, ww - 110);
    if (
      !farFromEndpoints(x, y, 220) ||
      onCorridor(x, y, 42) ||
      onLandmark(x, y, 55) ||
      buildings.some((b) => Math.abs(x - b.x) < b.hw + 44 && Math.abs(y - b.y) < b.hd + 44) ||
      obstacles.some((o) => Math.hypot(x - o.x, y - o.y) < 55)
    ) {
      continue;
    }
    c++;
    clutter.push({
      kind: c % 2 === 0 ? 'troncogrande' : 'troncos',
      x,
      y,
      r: 24,
      rot: range(0, Math.PI * 2),
      seed: R() * 1000,
    });
  }

  // Water / Ice / Oasis puddles
  const puddleTarget =
    layout === 'industrial' || layout === 'urban_harbor'
      ? 36
      : layout === 'hydro_plant'
        ? 24
        : layout === 'canyon_coast'
          ? 14
          : 18;
  for (let n = 0, c = 0; n < 260 && c < puddleTarget; n++) {
    const x = range(100, ww - 100);
    const y = range(100, ww - 100);
    if (
      (streamHalfW > 0 && Math.abs(y - streamY) < streamHalfW + 30) ||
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

  // Trees (biome-controlled density and clear of landmarks)
  for (let n = 0, c = 0; n < 950 && c < config.treeCount; n++) {
    const x = range(45, ww - 45);
    const y = range(45, ww - 45);
    if (
      farFromEndpoints(x, y, 220) &&
      !onCorridor(x, y, 38) &&
      !onBridgeApproach(x, y, 50) &&
      !onLandmark(x, y, 42) &&
      buildings.every((b) => Math.abs(x - b.x) > b.hw + 36 || Math.abs(y - b.y) > b.hd + 36) &&
      obstacles.every((o) => Math.hypot(x - o.x, y - o.y) > 44)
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

  // Varied Rock formations (heavy glacial clusters in hydro_plant)
  const rockVariants: RockVariant[] = ['boulder', 'slate', 'cluster'];
  for (let n = 0, c = 0; n < 550 && c < config.rockCount; n++) {
    const x = range(45, ww - 45);
    const y = range(45, ww - 45);
    if (
      farFromEndpoints(x, y, 190) &&
      !onCorridor(x, y, 28) &&
      !onBridgeApproach(x, y, 42) &&
      !onLandmark(x, y, 36) &&
      buildings.every((b) => Math.abs(x - b.x) > b.hw + 32 || Math.abs(y - b.y) > b.hd + 32)
    ) {
      c++;
      obstacles.push({
        type: 'rock',
        variant: rockVariants[c % rockVariants.length],
        x,
        y,
        r:
          layout === 'hydro_plant' || layout === 'canyon_coast'
            ? range(18, 36)
            : range(14, 28),
        rot: range(0, Math.PI * 2),
        tone: range(0.82, 1.18),
        seed: R() * 1000,
      });
    }
  }

  // Terrain tiles with trail & dirt weights
  const tiles: GroundTile[] = [];
  const mainBridge = bridges[0];
  for (let i = 0; i < gridCount * gridCount; i++) {
    const x = (i % gridCount) * tileSize + tileSize * 0.5;
    const y = Math.floor(i / gridCount) * tileSize + tileSize * 0.5;
    const dSpawn = Math.hypot(x - config.spawn.x, y - config.spawn.y);
    const dExt = Math.hypot(x - config.extraction.x, y - config.extraction.y);
    const dPath = mainBridge
      ? distToSegment(x, y, config.spawn.x, config.spawn.y, mainBridge.x, mainBridge.y)
      : distToSegment(x, y, config.spawn.x, config.spawn.y, config.extraction.x, config.extraction.y);
    const dPath2 = mainBridge
      ? distToSegment(x, y, mainBridge.x, mainBridge.y, config.extraction.x, config.extraction.y)
      : 9999;
    const nearBuilding = buildings.some(
      (b) => Math.abs(x - b.x) < b.hw + 85 && Math.abs(y - b.y) < b.hd + 85,
    );

    let dirtWeight = 0;
    if (dSpawn < 190) dirtWeight = Math.max(dirtWeight, 1 - dSpawn / 220);
    if (dExt < 190) dirtWeight = Math.max(dirtWeight, 1 - dExt / 220);
    if (dPath < 95) dirtWeight = Math.max(dirtWeight, (1 - dPath / 95) * 0.55);
    if (dPath2 < 95) dirtWeight = Math.max(dirtWeight, (1 - dPath2 / 95) * 0.52);
    if (nearBuilding) dirtWeight = Math.max(dirtWeight, 0.55);
    if (railHalfW > 0 && Math.abs(x - railX) < railHalfW + 30) {
      dirtWeight = Math.max(dirtWeight, 0.72);
    }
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
  const pickKind = (): EnemyKind => {
    let roll = Math.random() * totalWeight;
    for (const entry of config.enemyDistribution) {
      roll -= entry.weight;
      if (roll <= 0) return entry.kind;
    }
    return config.enemyDistribution[0].kind;
  };

  const enemies: EnemyInstance[] = [];
  for (let n = 0; n < 850 && enemies.length < config.enemyCount; n++) {
    const x = rnd(120, ww - 120);
    const y = rnd(120, ww - 120);
    if (
      Math.hypot(x - config.spawn.x, y - config.spawn.y) < 520 ||
      Math.hypot(x - config.extraction.x, y - config.extraction.y) < 240 ||
      (streamHalfW > 0 && Math.abs(y - streamY) < streamHalfW + 38) ||
      (railHalfW > 0 && Math.abs(x - railX) < railHalfW + 34) ||
      onLandmark(x, y, 52) ||
      fires.some((f) => Math.hypot(x - f.x, y - f.y) < f.radius + 32) ||
      enemies.some((e) => Math.hypot(x - e.x, y - e.y) < 68)
    ) {
      continue;
    }
    const blocked = obstacles.some((o) => {
      if (o.type === 'building' || o.type === 'vehicle') {
        return Math.abs(x - o.x) < o.hw + 26 && Math.abs(y - o.y) < o.hd + 26;
      }
      if (o.type === 'crate' || o.type === 'fence') {
        const rot = o.rot ?? 0;
        const cos = Math.cos(-rot);
        const sin = Math.sin(-rot);
        const dxW = x - o.x;
        const dyW = y - o.y;
        const lx = Math.abs(dxW * cos - dyW * sin);
        const ly = Math.abs(dxW * sin + dyW * cos);
        return lx < o.hw + 26 && ly < o.hd + 26;
      }
      return Math.hypot(x - o.x, y - o.y) < o.r + 26;
    });
    if (blocked) continue;

    const kind = pickKind();
    const def = ENEMY_DEFS[kind];
    const hpMult = config.enemyHpMult ?? (layout === 'industrial' ? 1.8 : 1);
    const speedMult = config.enemySpeedMult ?? (layout === 'industrial' ? 1.15 : 1);
    const scaleMult = config.enemyScaleMult ?? (layout === 'industrial' ? 1.14 : 1);
    const isMutated = hpMult > 1.05;
    const hp = Math.round(def.maxHp * hpMult);
    const speed = rnd(def.speedRange[0] * speedMult, def.speedRange[1] * speedMult);
    const sc = def.scale * scaleMult;
    const r = Math.round(def.radius * (1 + (scaleMult - 1) * 0.85));

    enemies.push({
      id: enemies.length + 1,
      kind,
      x,
      y,
      r,
      sc,
      hp,
      maxHp: hp,
      speed,
      detectRadius: isMutated
        ? def.detectRadius * Math.min(1.3, 1 + (speedMult - 1))
        : def.detectRadius,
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
      isMutated,
    });
  }

  // Guarantee elevated sniper posts (used on canyon overlooks & tactical perches)
  if (config.sniperPosts && config.sniperPosts.length > 0 && enemies.length > 0) {
    const def = ENEMY_DEFS.sniper;
    const hpMult = config.enemyHpMult ?? 1;
    const speedMult = config.enemySpeedMult ?? 1;
    const scaleMult = config.enemyScaleMult ?? 1;
    const isMutated = hpMult > 1.05;
    config.sniperPosts.forEach((post, postIdx) => {
      let sx = post.x;
      let sy = post.y;
      const isSpotClear = (px: number, py: number) =>
        !obstacles.some((o) => {
          if (o.type === 'building' || o.type === 'vehicle') {
            return Math.abs(px - o.x) < o.hw + 22 && Math.abs(py - o.y) < o.hd + 22;
          }
          if (o.type === 'crate' || o.type === 'fence') {
            const rot = o.rot ?? 0;
            const cos = Math.cos(-rot);
            const sin = Math.sin(-rot);
            const dxW = px - o.x;
            const dyW = py - o.y;
            const lx = Math.abs(dxW * cos - dyW * sin);
            const ly = Math.abs(dxW * sin + dyW * cos);
            return lx < o.hw + 22 && ly < o.hd + 22;
          }
          return Math.hypot(px - o.x, py - o.y) < o.r + 22;
        });
      if (!isSpotClear(sx, sy)) {
        for (let a = 0; a < 8; a++) {
          const ang = (a / 8) * Math.PI * 2;
          const cx = post.x + Math.cos(ang) * 44;
          const cy = post.y + Math.sin(ang) * 44;
          if (isSpotClear(cx, cy)) {
            sx = cx;
            sy = cy;
            break;
          }
        }
      }
      const replaceIdx = Math.min(enemies.length - 1, postIdx);
      const targetSlot = enemies[replaceIdx];
      const hp = Math.round(def.maxHp * hpMult);
      const speed = rnd(def.speedRange[0] * speedMult, def.speedRange[1] * speedMult);
      const sc = def.scale * scaleMult;
      const r = Math.round(def.radius * (1 + (scaleMult - 1) * 0.85));
      enemies[replaceIdx] = {
        ...targetSlot,
        kind: 'sniper',
        x: sx,
        y: sy,
        r,
        sc,
        hp,
        maxHp: hp,
        speed,
        detectRadius: def.detectRadius,
        fireCooldown: rnd(def.fireCooldownRange?.[0] ?? 2.4, def.fireCooldownRange?.[1] ?? 3.4),
        stuckCheckX: sx,
        stuckCheckY: sy,
        isMutated,
      };
    });
  }

  // Biome-flavored Fauna pool (5 animals per round)
  const faunaPool: Array<{
    kind: FaunaKind;
    hp: number;
    r: number;
    speed: number;
    hostile: boolean;
  }> =
    layout === 'perimeter'
      ? [
          { kind: 'vaca', hp: 6, r: 17, speed: 46, hostile: false },
          { kind: 'cavalo', hp: 5, r: 17, speed: 78, hostile: false },
          { kind: 'burro', hp: 4, r: 15, speed: 56, hostile: false },
          { kind: 'veado', hp: 3, r: 14, speed: 84, hostile: false },
          { kind: 'dog', hp: 2, r: 11, speed: 68, hostile: false },
        ]
      : layout === 'industrial'
        ? [
            { kind: 'dog', hp: 2, r: 11, speed: 74, hostile: false },
            { kind: 'iena', hp: 3, r: 13, speed: 84, hostile: false },
            { kind: 'lobo', hp: 4, r: 14, speed: 146, hostile: true },
            { kind: 'raposa', hp: 2, r: 11, speed: 78, hostile: false },
          ]
        : layout === 'canyon_coast'
          ? [
              { kind: 'leao', hp: 7, r: 16, speed: 148, hostile: true },
              { kind: 'iena', hp: 4, r: 13, speed: 132, hostile: true },
              { kind: 'lobo', hp: 5, r: 14, speed: 154, hostile: true },
              { kind: 'cavalo', hp: 6, r: 17, speed: 86, hostile: false },
              { kind: 'raposa', hp: 3, r: 11, speed: 82, hostile: false },
            ]
          : layout === 'urban_harbor'
            ? [
                { kind: 'dog', hp: 3, r: 11, speed: 82, hostile: false },
                { kind: 'lobo', hp: 6, r: 14, speed: 156, hostile: true },
                { kind: 'iena', hp: 5, r: 13, speed: 140, hostile: true },
                { kind: 'leao', hp: 8, r: 16, speed: 152, hostile: true },
                { kind: 'raposa', hp: 3, r: 11, speed: 86, hostile: false },
              ]
            : [
                { kind: 'lobo', hp: 5, r: 14, speed: 150, hostile: true },
                { kind: 'leao', hp: 6, r: 16, speed: 142, hostile: true },
                { kind: 'veado', hp: 3, r: 14, speed: 86, hostile: false },
                { kind: 'raposa', hp: 2, r: 11, speed: 80, hostile: false },
              ];

  const isCommonGroundSpotClearForFauna = (
    x: number,
    y: number,
    r: number,
    minFaunaGap: number,
    existingFauna: FaunaInstance[],
  ): boolean => {
    const wallMargin = 110;
    if (x < wallMargin || x > ww - wallMargin || y < wallMargin || y > ww - wallMargin) {
      return false;
    }
    if (
      Math.hypot(x - config.spawn.x, y - config.spawn.y) < 320 ||
      Math.hypot(x - config.extraction.x, y - config.extraction.y) < config.extractionRadius + r + 70
    ) {
      return false;
    }
    if (
      (roadHalfW > 0 && Math.abs(y - roadY) < roadHalfW + r + 24) ||
      (streamHalfW > 0 && Math.abs(y - streamY) < streamHalfW + r + 42) ||
      (railHalfW > 0 && Math.abs(x - railX) < railHalfW + r + 24)
    ) {
      return false;
    }
    if (puddles.some((pd) => Math.hypot(x - pd.x, y - pd.y) < Math.max(pd.rx, pd.ry) + r + 14)) {
      return false;
    }
    if (
      fires.some((f) => Math.hypot(x - f.x, y - f.y) < f.radius + r + 32) ||
      clutter.some((cl) => Math.hypot(x - cl.x, y - cl.y) < cl.r + r + 28) ||
      pickups.some((pk) => Math.hypot(x - pk.x, y - pk.y) < r + 32) ||
      enemies.some((e) => Math.hypot(x - e.x, y - e.y) < e.r + r + 52) ||
      onLandmark(x, y, r + 24)
    ) {
      return false;
    }
    if (existingFauna.some((f) => Math.hypot(x - f.x, y - f.y) < f.r + r + minFaunaGap)) {
      return false;
    }
    const blocked = obstacles.some((o) => {
      if (o.type === 'building') {
        return Math.abs(x - o.x) < o.hw + r + 38 && Math.abs(y - o.y) < o.hd + r + 48;
      }
      if (o.type === 'vehicle') {
        return Math.abs(x - o.x) < o.hw + r + 34 && Math.abs(y - o.y) < o.hd + r + 34;
      }
      if (o.type === 'crate' || o.type === 'fence') {
        const rot = o.rot ?? 0;
        const cos = Math.cos(-rot);
        const sin = Math.sin(-rot);
        const dxW = x - o.x;
        const dyW = y - o.y;
        const lx = Math.abs(dxW * cos - dyW * sin);
        const ly = Math.abs(dxW * sin + dyW * cos);
        return lx < o.hw + r + 30 && ly < o.hd + r + 30;
      }
      if (o.type === 'silo') {
        return Math.hypot(x - o.x, y - o.y) < Math.max(o.r, 42) + r + 32;
      }
      return Math.hypot(x - o.x, y - o.y) < o.r + r + 34;
    });
    return !blocked;
  };

  const fauna: FaunaInstance[] = [];
  for (let pass = 0; pass < 2 && fauna.length < 5; pass++) {
    const minFaunaGap = pass === 0 ? 140 : 75;
    const maxAttempts = pass === 0 ? 1200 : 800;
    for (let n = 0; n < maxAttempts && fauna.length < 5; n++) {
      const spec = faunaPool[Math.floor(Math.random() * faunaPool.length)];
      const x = rnd(110, ww - 110);
      const y = rnd(110, ww - 110);
      if (!isCommonGroundSpotClearForFauna(x, y, spec.r, minFaunaGap, fauna)) {
        continue;
      }

      fauna.push({
        id: fauna.length + 1,
        kind: spec.kind,
        x,
        y,
        r: spec.r,
        hp: spec.hp,
        maxHp: spec.hp,
        speed: spec.speed,
        ang: rnd(0, Math.PI * 2),
        phase: rnd(0, 6),
        moving: false,
        hostile: spec.hostile,
        alerted: false,
        wanderAng: rnd(0, Math.PI * 2),
        wanderTimer: rnd(0.5, 2.5),
        fleeTimer: 0,
        attackCooldown: 0,
        hitFlash: 0,
        scale: 1,
        seed: Math.floor(Math.random() * 1000),
      });
    }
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
  const dropCount =
    weather === 'heavy_rain' ? 220 : weather === 'snow' ? 160 : weather === 'drizzle' ? 95 : 0;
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

  const worldData: WorldData = {
    config,
    weather,
    hasRelief,
    terrainPads: hasRelief ? terrainPads : undefined,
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
    fauna,
    objectives,
    dust,
    weatherDrops,
  };
  bakeTerrainHeightGrid(worldData, 201);
  return worldData;
}

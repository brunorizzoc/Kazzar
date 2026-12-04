import { ENEMY_DEFS } from '../data/enemies';
import type { EnemyInstance } from '../types/enemies';
import type {
  BarrelObstacle,
  BloodDecal,
  BridgeRect,
  BuildingObstacle,
  Bullet,
  CrateObstacle,
  FireSource,
  GameState,
  Particle,
  Pickup,
  PlayerState,
  PoleObstacle,
  RockObstacle,
  SiloObstacle,
  TreeObstacle,
  VehicleObstacle,
  WeatherKind,
  WorldData,
} from '../types/game';
import { DEFAULT_SETTINGS, type GameSettings } from '../types/settings';
import { getBuildingWalls, worldToScreen } from './math';

type RGB = [number, number, number];

function mixColor(a: RGB, b: RGB, t: number): RGB {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function rgbStr(c: RGB, shade = 1, flash = 0): string {
  const r = Math.min(255, Math.max(0, c[0] * shade * (1 - flash) + 255 * flash)) | 0;
  const g = Math.min(255, Math.max(0, c[1] * shade * (1 - flash) + 255 * flash)) | 0;
  const b = Math.min(255, Math.max(0, c[2] * shade * (1 - flash) + 255 * flash)) | 0;
  return `rgb(${r},${g},${b})`;
}

export interface RenderFrameParams {
  state: GameState;
  world: WorldData;
  player: PlayerState;
  bullets: Bullet[];
  particles: Particle[];
  blood: BloodDecal[];
  cameraX: number;
  cameraY: number;
  shake: number;
  hurtTimer: number;
  sectorCleared: boolean;
  extractionTimer: number;
  timeSec: number;
  zoom: number;
  settings: GameSettings;
}

export class IsometricRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  public width = 0;
  public height = 0;
  public ox = 0;
  public oy = 0;
  private vignette: CanvasGradient | null = null;
  private lastQuality: GameSettings['quality'] = DEFAULT_SETTINGS.quality;
  private lastScale: GameSettings['resolutionScale'] = DEFAULT_SETTINGS.resolutionScale;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D rendering context');
    }
    this.ctx = context;
    this.resize(DEFAULT_SETTINGS);
  }

  public resize(settings: GameSettings = DEFAULT_SETTINGS): void {
    this.lastQuality = settings.quality;
    this.lastScale = settings.resolutionScale;
    const maxDpr = settings.quality === 'low' ? 1 : settings.quality === 'medium' ? 1.5 : 2;
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr) * settings.resolutionScale;
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.max(1, Math.floor(this.width * dpr));
    this.canvas.height = Math.max(1, Math.floor(this.height * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = this.width * 0.5;
    const cy = this.height * 0.5;
    const r0 = Math.min(this.width, this.height) * 0.34;
    const r1 = Math.max(this.width, this.height) * 0.78;
    const grad = this.ctx.createRadialGradient(cx, cy, r0, cx, cy, r1);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.7, 'rgba(7,10,6,0.28)');
    grad.addColorStop(1, 'rgba(4,6,3,0.72)');
    this.vignette = grad;
  }

  private S(x: number, y: number, z = 0): [number, number] {
    return worldToScreen(x, y, z, this.ox, this.oy);
  }

  public render(params: RenderFrameParams): void {
    const { ctx } = this;
    const {
      state,
      world,
      player,
      bullets,
      particles,
      blood,
      cameraX,
      cameraY,
      shake,
      hurtTimer,
      sectorCleared,
      extractionTimer,
      timeSec,
      zoom,
      settings,
    } = params;

    if (settings.quality !== this.lastQuality || settings.resolutionScale !== this.lastScale) {
      this.resize(settings);
    }

    const sx = (Math.random() - 0.5) * shake * 2;
    const sy = (Math.random() - 0.5) * shake * 2;
    this.ox = this.width * 0.5 - (cameraX - cameraY) + sx;
    this.oy = this.height * 0.5 - (cameraX + cameraY) * 0.5 + sy;

    // Deep atmospheric backdrop adapted to weather
    ctx.fillStyle =
      world.weather === 'snow'
        ? '#151c22'
        : world.weather === 'heavy_rain'
          ? '#0b0e0b'
          : '#10140c';
    ctx.fillRect(0, 0, this.width, this.height);

    // World space with centered zoom transform
    const safeZoom = Math.max(0.5, zoom);
    const halfW = (this.width * 0.5) / safeZoom;
    const halfH = (this.height * 0.5) / safeZoom;
    const minX = this.width * 0.5 - halfW;
    const maxX = this.width * 0.5 + halfW;
    const minY = this.height * 0.5 - halfH;
    const maxY = this.height * 0.5 + halfH;

    ctx.save();
    ctx.translate(this.width * 0.5, this.height * 0.5);
    ctx.scale(safeZoom, safeZoom);
    ctx.translate(-this.width * 0.5, -this.height * 0.5);

    this.drawGround(world, timeSec, settings, minX, maxX, minY, maxY);
    this.drawWorldWalls(world.config.worldSize);

    // Infrastructure & ground decals
    this.drawStreamAndBridges(world, timeSec, minX, maxX, minY, maxY);
    this.drawStreet(world, minX, maxX, minY, maxY);
    this.drawRailway(world, minX, maxX, minY, maxY);
    this.drawPuddles(world, timeSec, minX, maxX, minY, maxY);
    this.drawClutter(world, minX, maxX, minY, maxY);

    // Interior floors for enterable buildings
    for (const b of world.buildings) {
      const p = this.S(b.x, b.y);
      if (p[0] < minX - 280 || p[0] > maxX + 280 || p[1] < minY - 280 || p[1] > maxY + 280) {
        continue;
      }
      this.drawBuildingFloor(b, settings.shadows);
    }

    // Blood stains on ground
    for (const b of blood) {
      this.drawBlood(b);
    }

    // Extraction zone pad
    this.drawExtractionPad(world, sectorCleared, extractionTimer, timeSec);

    // Depth-sorted entities and obstacles
    const drawList: Array<[number, () => void]> = [];

    for (const br of world.bridges) {
      const p = this.S(br.x, br.y);
      if (p[0] < minX - 240 || p[0] > maxX + 240 || p[1] < minY - 240 || p[1] > maxY + 240) {
        continue;
      }
      this.enqueueBridgeRails(br, drawList);
    }

    for (const o of world.obstacles) {
      const p = this.S(o.x, o.y);
      if (p[0] < minX - 280 || p[0] > maxX + 280 || p[1] < minY - 300 || p[1] > maxY + 300) {
        continue;
      }
      if (o.type === 'building') {
        this.enqueueBuilding(o, drawList, world.weather);
      } else if (o.type === 'crate') {
        drawList.push([o.x + o.y, () => this.drawCrate(o, settings.shadows)]);
      } else if (o.type === 'tree') {
        drawList.push([o.x + o.y, () => this.drawTree(o, timeSec, settings, world.weather)]);
      } else if (o.type === 'rock') {
        drawList.push([o.x + o.y, () => this.drawRock(o, settings.shadows, world.weather)]);
      } else if (o.type === 'silo') {
        drawList.push([o.x + o.y, () => this.drawSilo(o, settings.shadows, world.weather)]);
      } else if (o.type === 'vehicle') {
        drawList.push([o.x + o.y, () => this.drawVehicle(o, settings.shadows, timeSec)]);
      } else if (o.type === 'barrel') {
        drawList.push([o.x + o.y, () => this.drawBarrel(o, settings.shadows)]);
      } else if (o.type === 'pole') {
        drawList.push([o.x + o.y, () => this.drawPole(o, settings.shadows, timeSec)]);
      }
    }

    for (const f of world.fires) {
      const p = this.S(f.x, f.y);
      if (p[0] < minX - 140 || p[0] > maxX + 140 || p[1] < minY - 140 || p[1] > maxY + 140) {
        continue;
      }
      drawList.push([f.x + f.y + 2, () => this.drawFire(f, timeSec)]);
    }

    for (const k of world.pickups) {
      const p = this.S(k.x, k.y);
      if (p[0] < minX - 90 || p[0] > maxX + 90 || p[1] < minY - 90 || p[1] > maxY + 90) {
        continue;
      }
      drawList.push([k.x + k.y, () => this.drawPickup(k, timeSec, settings.shadows)]);
    }

    for (const e of world.enemies) {
      const p = this.S(e.x, e.y);
      if (p[0] < minX - 130 || p[0] > maxX + 130 || p[1] < minY - 130 || p[1] > maxY + 130) {
        continue;
      }
      drawList.push([e.x + e.y, () => this.drawEnemy(e, settings.shadows)]);
    }

    if (state !== 'INTRO') {
      drawList.push([player.x + player.y, () => this.drawPlayer(player, settings.shadows)]);
    }

    if (sectorCleared) {
      const ex = world.config.extraction.x;
      const ey = world.config.extraction.y;
      const s = this.S(ex, ey);
      const pul = 0.5 + 0.5 * Math.sin(timeSec * 3.2);
      drawList.push([
        ex + ey + 1,
        () => {
          const grad = ctx.createLinearGradient(0, s[1] - 320, 0, s[1]);
          grad.addColorStop(0, 'rgba(127, 194, 122, 0)');
          grad.addColorStop(1, `rgba(127, 194, 122, ${0.34 + 0.16 * pul})`);
          ctx.fillStyle = grad;
          ctx.fillRect(s[0] - 20, s[1] - 320, 40, 320);
        },
      ]);
    }

    drawList.sort((a, b) => a[0] - b[0]);
    for (const item of drawList) {
      item[1]();
    }

    // Bullets & tracers
    this.drawBullets(bullets);

    // Particles & atmospheric dust
    if (settings.particles) {
      for (const pt of particles) {
        const s = this.S(pt.x, pt.y, pt.z);
        const alpha = Math.max(0, Math.min(1, (pt.life / pt.maxLife) * 1.4));
        ctx.globalAlpha = alpha;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(s[0], s[1], pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (settings.quality !== 'low') {
        this.drawDust(world, timeSec, settings.quality === 'medium' ? 0.5 : 1, minX, maxX, minY, maxY);
      }
    }

    // Extraction direction indicator during gameplay
    if (sectorCleared && state === 'PLAYING') {
      const dx = world.config.extraction.x - player.x;
      const dy = world.config.extraction.y - player.y;
      if (Math.hypot(dx, dy) > 220) {
        const a = this.S(world.config.extraction.x, world.config.extraction.y);
        const b = this.S(player.x, player.y);
        const ang = Math.atan2(a[1] - b[1], a[0] - b[0]);
        const px = b[0] + Math.cos(ang) * 96;
        const py = b[1] - 28 + Math.sin(ang) * 96 * 0.7;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(ang);
        ctx.fillStyle = 'rgba(130, 206, 125, 0.92)';
        ctx.beginPath();
        ctx.moveTo(13, 0);
        ctx.lineTo(-8, -9);
        ctx.lineTo(-4, 0);
        ctx.lineTo(-8, 9);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.restore();

    // Screen-space weather precipitation & lighting mood
    this.drawWeatherOverlay(world, timeSec, settings);

    // Soft atmospheric vignette (screen-space)
    if (this.vignette) {
      ctx.fillStyle = this.vignette;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // Damage screen flash (screen-space)
    if (hurtTimer > 0) {
      ctx.fillStyle = `rgba(175, 28, 22, ${Math.min(0.45, hurtTimer * 0.58)})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }
  }

  private drawGround(
    world: WorldData,
    timeSec: number,
    settings: GameSettings,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
  ): void {
    const { ctx } = this;
    const T = world.config.tileSize;
    const N = world.gridCount;
    const isSnow = world.weather === 'snow';
    const isWet = world.weather === 'drizzle' || world.weather === 'heavy_rain';
    const grassBase: RGB = isSnow ? [168, 180, 190] : isWet ? [62, 82, 48] : [74, 96, 56];
    const dirtBase: RGB = isSnow ? [146, 152, 158] : isWet ? [98, 86, 62] : [122, 108, 78];
    const showDetails = settings.quality !== 'low';
    const showPebbles = settings.quality === 'high';

    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const x = i * T;
        const y = j * T;
        const center = this.S(x + T * 0.5, y + T * 0.5);
        if (
          center[0] < minX - T * 2 ||
          center[0] > maxX + T * 2 ||
          center[1] < minY - T * 2 ||
          center[1] > maxY + T * 2
        ) {
          continue;
        }

        const tile = world.tiles[j * N + i];
        const col = mixColor(grassBase, dirtBase, tile.dirtWeight);
        const p0 = this.S(x, y);
        const p1 = this.S(x + T, y);
        const p2 = this.S(x + T, y + T);
        const p3 = this.S(x, y + T);

        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.lineTo(p3[0], p3[1]);
        ctx.closePath();
        const fill = rgbStr(col, tile.shade);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = fill;
        ctx.lineWidth = 1.2;
        ctx.stroke();

        if (!showDetails) continue;

        if (isSnow && tile.dirtWeight < 0.6) {
          ctx.fillStyle = 'rgba(225, 235, 245, 0.24)';
          ctx.beginPath();
          ctx.ellipse(center[0], center[1], 28, 14, 0.15, 0, Math.PI * 2);
          ctx.fill();
        } else if (tile.dirtWeight > 0.15 && tile.dirtWeight < 0.7) {
          ctx.fillStyle = isWet ? 'rgba(92, 78, 52, 0.22)' : 'rgba(130, 112, 78, 0.18)';
          ctx.beginPath();
          ctx.ellipse(center[0], center[1], 24, 12, 0.2, 0, Math.PI * 2);
          ctx.fill();
        }

        if (showPebbles && tile.hasPebbles) {
          ctx.fillStyle = isSnow ? 'rgba(110, 118, 128, 0.35)' : 'rgba(58, 52, 42, 0.35)';
          const px = center[0] + Math.sin(tile.seed) * 18;
          const py = center[1] + Math.cos(tile.seed * 1.7) * 8;
          ctx.beginPath();
          ctx.ellipse(px, py, 3.2, 1.8, 0.4, 0, Math.PI * 2);
          ctx.ellipse(px + 9, py - 4, 2.2, 1.3, -0.3, 0, Math.PI * 2);
          ctx.fill();
        }

        if (tile.tuftCount > 0) {
          ctx.strokeStyle = isSnow
            ? 'rgba(180, 194, 200, 0.5)'
            : 'rgba(104, 134, 74, 0.55)';
          ctx.lineWidth = 1.4;
          const sway = Math.sin(timeSec * 1.7 + tile.seed) * 1.6;
          for (let t = 0; t < tile.tuftCount; t++) {
            const tx = center[0] + Math.sin(tile.seed + t * 2.1) * 22;
            const ty = center[1] + Math.cos(tile.seed + t * 3.3) * 10;
            ctx.beginPath();
            ctx.moveTo(tx, ty);
            ctx.quadraticCurveTo(tx - 2 + sway * 0.5, ty - 5, tx - 3 + sway, ty - 8);
            ctx.moveTo(tx, ty);
            ctx.quadraticCurveTo(tx + 2 + sway * 0.5, ty - 5, tx + 3 + sway, ty - 7);
            ctx.stroke();
          }
        }
      }
    }
  }

  private drawWorldWalls(ww: number): void {
    const { ctx } = this;
    const drawEdge = (a: [number, number], b: [number, number], c: [number, number], d: [number, number], topCol: string, botCol: string) => {
      const grad = ctx.createLinearGradient(a[0], a[1], d[0], d[1]);
      grad.addColorStop(0, topCol);
      grad.addColorStop(1, botCol);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.lineTo(c[0], c[1]);
      ctx.lineTo(d[0], d[1]);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
    };

    drawEdge(
      this.S(0, ww, 0),
      this.S(ww, ww, 0),
      this.S(ww, ww, -78),
      this.S(0, ww, -78),
      'rgb(52, 46, 36)',
      'rgb(20, 18, 14)',
    );
    drawEdge(
      this.S(ww, 0, 0),
      this.S(ww, ww, 0),
      this.S(ww, ww, -78),
      this.S(ww, 0, -78),
      'rgb(66, 58, 44)',
      'rgb(26, 22, 16)',
    );
  }

  private drawEllipse(x: number, y: number, r: number, fill?: string, stroke?: string, lineWidth = 2): void {
    const { ctx } = this;
    const s = this.S(x, y);
    ctx.beginPath();
    ctx.ellipse(s[0], s[1], r * 1.414, r * 0.707, 0, 0, Math.PI * 2);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
  }

  private drawBlood(b: BloodDecal): void {
    const { ctx } = this;
    const s = this.S(b.x, b.y);
    ctx.save();
    ctx.translate(s[0], s[1]);
    ctx.rotate(b.rot * 0.25);
    const grad = ctx.createRadialGradient(0, 0, b.r * 0.2, 0, 0, b.r * 1.4);
    grad.addColorStop(0, 'rgba(94, 22, 18, 0.82)');
    grad.addColorStop(0.7, 'rgba(72, 18, 16, 0.55)');
    grad.addColorStop(1, 'rgba(54, 14, 12, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 0, b.r * 1.45, b.r * 0.76, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawExtractionPad(
    world: WorldData,
    cleared: boolean,
    extTimer: number,
    timeSec: number,
  ): void {
    const { ctx } = this;
    const { x, y } = world.config.extraction;
    const r = world.config.extractionRadius;
    const pul = 0.5 + 0.5 * Math.sin(timeSec * 3);
    const s = this.S(x, y);

    const fill = cleared
      ? `rgba(127, 194, 122, ${0.18 + 0.14 * pul})`
      : 'rgba(170, 168, 144, 0.1)';
    const stroke = cleared
      ? 'rgba(134, 212, 128, 0.92)'
      : 'rgba(170, 168, 144, 0.35)';

    this.drawEllipse(x, y, r, fill, stroke, 2.5);
    this.drawEllipse(x, y, r * 0.68, undefined, cleared ? 'rgba(134, 212, 128, 0.45)' : 'rgba(170, 168, 144, 0.2)', 1.5);

    // Subtle extraction progress ring on ground
    if (cleared && extTimer > 0) {
      const pct = Math.min(1, extTimer / world.config.extractionDuration);
      ctx.beginPath();
      ctx.ellipse(s[0], s[1], r * 1.15, r * 0.575, 0, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * pct);
      ctx.strokeStyle = '#a8f0a0';
      ctx.lineWidth = 4;
      ctx.stroke();
    }
  }

  private drawBoxShaded(
    cx: number,
    cy: number,
    hw: number,
    hd: number,
    z0: number,
    z1: number,
    baseColor: RGB,
    topShade = 1.12,
  ): void {
    const { ctx } = this;
    const corners: Array<[number, number]> = [
      [cx + hw, cy + hd],
      [cx - hw, cy + hd],
      [cx - hw, cy - hd],
      [cx + hw, cy - hd],
    ];

    // Visible front-facing sides (x+ and y+)
    const faces: Array<[number, number, number]> = [
      [0, 1, 0.78], // south-east (+y face)
      [3, 0, 0.95], // north-east (+x face)
    ];

    for (const [i0, i1, shade] of faces) {
      const p = corners[i0];
      const q = corners[i1];
      const b0 = this.S(p[0], p[1], z0);
      const b1 = this.S(q[0], q[1], z0);
      const t1 = this.S(q[0], q[1], z1);
      const t0 = this.S(p[0], p[1], z1);

      const grad = ctx.createLinearGradient(t0[0], t0[1], b0[0], b0[1]);
      grad.addColorStop(0, rgbStr(baseColor, shade * 1.04));
      grad.addColorStop(1, rgbStr(baseColor, shade * 0.82));

      ctx.beginPath();
      ctx.moveTo(b0[0], b0[1]);
      ctx.lineTo(b1[0], b1[1]);
      ctx.lineTo(t1[0], t1[1]);
      ctx.lineTo(t0[0], t0[1]);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(18, 20, 14, 0.22)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Top surface with directional gradient
    const topPts = corners.map((c) => this.S(c[0], c[1], z1));
    const tGrad = ctx.createLinearGradient(topPts[2][0], topPts[2][1], topPts[0][0], topPts[0][1]);
    tGrad.addColorStop(0, rgbStr(baseColor, topShade * 1.06));
    tGrad.addColorStop(1, rgbStr(baseColor, topShade * 0.92));

    ctx.beginPath();
    topPts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt[0], pt[1]) : ctx.lineTo(pt[0], pt[1])));
    ctx.closePath();
    ctx.fillStyle = tGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 240, 0.08)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  private drawStreamAndBridges(
    world: WorldData,
    timeSec: number,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
  ): void {
    const { ctx } = this;
    const ww = world.config.worldSize;
    const sy = world.streamY;
    const sh = world.streamHalfW;

    // Quick visibility check
    const sA = this.S(0, sy);
    const sB = this.S(ww, sy);
    if (
      Math.max(sA[1], sB[1]) < minY - 120 ||
      Math.min(sA[1], sB[1]) > maxY + 120 ||
      Math.max(sA[0], sB[0]) < minX - 120 ||
      Math.min(sA[0], sB[0]) > maxX + 120
    ) {
      // Draw bridges only if near view? Still covered by above check
    }

    // Muddy creek banks
    const b0 = this.S(0, sy - sh - 16);
    const b1 = this.S(ww, sy - sh - 16);
    const b2 = this.S(ww, sy + sh + 16);
    const b3 = this.S(0, sy + sh + 16);
    ctx.beginPath();
    ctx.moveTo(b0[0], b0[1]);
    ctx.lineTo(b1[0], b1[1]);
    ctx.lineTo(b2[0], b2[1]);
    ctx.lineTo(b3[0], b3[1]);
    ctx.closePath();
    ctx.fillStyle = world.weather === 'snow' ? '#586264' : '#4a4232';
    ctx.fill();

    // Recessed water channel
    const w0 = this.S(0, sy - sh, -4);
    const w1 = this.S(ww, sy - sh, -4);
    const w2 = this.S(ww, sy + sh, -4);
    const w3 = this.S(0, sy + sh, -4);
    ctx.beginPath();
    ctx.moveTo(w0[0], w0[1]);
    ctx.lineTo(w1[0], w1[1]);
    ctx.lineTo(w2[0], w2[1]);
    ctx.lineTo(w3[0], w3[1]);
    ctx.closePath();
    ctx.fillStyle = world.weather === 'snow' ? '#243a44' : '#1f363c';
    ctx.fill();

    // Subtle animated current ripples
    ctx.strokeStyle = 'rgba(162, 206, 214, 0.22)';
    ctx.lineWidth = 1.6;
    const flowShift = (timeSec * 36) % 140;
    for (let rx = -140 + flowShift; rx < ww; rx += 140) {
      const ry = sy + Math.sin(rx * 0.03) * (sh * 0.48);
      const p0 = this.S(rx, ry, -3.5);
      const p1 = this.S(rx + 46, ry + 3, -3.5);
      if (p0[0] < minX - 80 || p0[0] > maxX + 80) continue;
      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]);
      ctx.stroke();
    }

    // Bridges crossing the creek
    for (const br of world.bridges) {
      const deckCol: RGB = br.kind === 'rail' ? [86, 78, 66] : [102, 102, 96];
      this.drawBoxShaded(br.x, br.y, br.hw, br.hd, -4, 3, deckCol, 1.04);
      // Timber or concrete plank lines across bridge deck
      ctx.strokeStyle = 'rgba(26, 26, 24, 0.34)';
      ctx.lineWidth = 1.2;
      for (let py = br.y - br.hd + 10; py < br.y + br.hd - 6; py += 14) {
        const l = this.S(br.x - br.hw + 4, py, 3.2);
        const r = this.S(br.x + br.hw - 4, py, 3.2);
        ctx.beginPath();
        ctx.moveTo(l[0], l[1]);
        ctx.lineTo(r[0], r[1]);
        ctx.stroke();
      }
    }
  }

  private enqueueBridgeRails(br: BridgeRect, drawList: Array<[number, () => void]>): void {
    const col: RGB = br.kind === 'rail' ? [88, 72, 54] : [118, 120, 114];
    const leftX = br.x - br.hw + 3;
    const rightX = br.x + br.hw - 3;
    drawList.push([
      leftX + br.y,
      () => this.drawBoxShaded(leftX, br.y, 3, br.hd, 3, 17, col, 1.08),
    ]);
    drawList.push([
      rightX + br.y,
      () => this.drawBoxShaded(rightX, br.y, 3, br.hd, 3, 17, col, 1.08),
    ]);
  }

  private drawStreet(
    world: WorldData,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
  ): void {
    const { ctx } = this;
    const ww = world.config.worldSize;
    const ry = world.roadY;
    const hw = world.roadHalfW;

    // Weathered concrete curbs
    const c0 = this.S(0, ry - hw - 6);
    const c1 = this.S(ww, ry - hw - 6);
    const c2 = this.S(ww, ry + hw + 6);
    const c3 = this.S(0, ry + hw + 6);
    if (
      Math.max(c0[1], c1[1], c2[1], c3[1]) < minY - 60 ||
      Math.min(c0[1], c1[1], c2[1], c3[1]) > maxY + 60
    ) {
      return;
    }

    ctx.beginPath();
    ctx.moveTo(c0[0], c0[1]);
    ctx.lineTo(c1[0], c1[1]);
    ctx.lineTo(c2[0], c2[1]);
    ctx.lineTo(c3[0], c3[1]);
    ctx.closePath();
    ctx.fillStyle = world.weather === 'snow' ? '#8c9498' : '#74726a';
    ctx.fill();

    // Asphalt roadbed
    const r0 = this.S(0, ry - hw);
    const r1 = this.S(ww, ry - hw);
    const r2 = this.S(ww, ry + hw);
    const r3 = this.S(0, ry + hw);
    ctx.beginPath();
    ctx.moveTo(r0[0], r0[1]);
    ctx.lineTo(r1[0], r1[1]);
    ctx.lineTo(r2[0], r2[1]);
    ctx.lineTo(r3[0], r3[1]);
    ctx.closePath();
    ctx.fillStyle =
      world.weather === 'snow'
        ? '#4e545a'
        : world.weather === 'drizzle' || world.weather === 'heavy_rain'
          ? '#34383a'
          : '#424442';
    ctx.fill();

    // Dashed faded yellow center stripe
    ctx.strokeStyle = 'rgba(214, 180, 82, 0.55)';
    ctx.lineWidth = 2.4;
    for (let sx = 40; sx < ww - 40; sx += 76) {
      const a = this.S(sx, ry);
      const b = this.S(sx + 38, ry);
      if (b[0] < minX - 40 || a[0] > maxX + 40) continue;
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
    }
  }

  private drawRailway(
    world: WorldData,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
  ): void {
    const { ctx } = this;
    const ww = world.config.worldSize;
    const rx = world.railX;
    const hw = world.railHalfW;

    // Crushed stone ballast bed (skip deep channel over stream)
    const drawBallast = (yStart: number, yEnd: number) => {
      const p0 = this.S(rx - hw, yStart);
      const p1 = this.S(rx + hw, yStart);
      const p2 = this.S(rx + hw, yEnd);
      const p3 = this.S(rx - hw, yEnd);
      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]);
      ctx.lineTo(p2[0], p2[1]);
      ctx.lineTo(p3[0], p3[1]);
      ctx.closePath();
      ctx.fillStyle = world.weather === 'snow' ? '#70767a' : '#56524b';
      ctx.fill();
    };
    drawBallast(0, world.streamY - world.streamHalfW);
    drawBallast(world.streamY + world.streamHalfW, ww);

    // Wooden sleepers along entire track including bridge deck
    ctx.strokeStyle = '#3f3023';
    ctx.lineWidth = 4;
    for (let y = 16; y < ww; y += 22) {
      const onStream = Math.abs(y - world.streamY) < world.streamHalfW + 8;
      const z = onStream ? 3.5 : 0.4;
      const a = this.S(rx - 20, y, z);
      const b = this.S(rx + 20, y, z);
      if (a[0] < minX - 60 || b[0] > maxX + 60 || a[1] < minY - 40 || b[1] > maxY + 40) {
        continue;
      }
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
    }

    // Twin steel rails
    for (const offset of [-13, 13]) {
      const topA = this.S(rx + offset, 0, 2.2);
      const topB = this.S(rx + offset, ww, 2.2);
      ctx.strokeStyle = '#8b9498';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(topA[0], topA[1]);
      ctx.lineTo(topB[0], topB[1]);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(232, 238, 240, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(topA[0] - 0.8, topA[1] - 0.8);
      ctx.lineTo(topB[0] - 0.8, topB[1] - 0.8);
      ctx.stroke();
    }
  }

  private drawPuddles(
    world: WorldData,
    timeSec: number,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
  ): void {
    const { ctx } = this;
    const isRaining = world.weather === 'drizzle' || world.weather === 'heavy_rain';
    const isSnow = world.weather === 'snow';

    for (const pd of world.puddles) {
      const s = this.S(pd.x, pd.y);
      if (s[0] < minX - 80 || s[0] > maxX + 80 || s[1] < minY - 60 || s[1] > maxY + 60) {
        continue;
      }

      ctx.save();
      ctx.translate(s[0], s[1]);
      ctx.rotate(pd.rot);

      if (isSnow) {
        // Frozen ice patch
        ctx.fillStyle = 'rgba(176, 206, 224, 0.42)';
        ctx.beginPath();
        ctx.ellipse(0, 0, pd.rx, pd.ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(220, 238, 248, 0.32)';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else {
        const grad = ctx.createRadialGradient(-pd.rx * 0.25, -pd.ry * 0.2, 2, 0, 0, pd.rx * 1.1);
        grad.addColorStop(0, isRaining ? 'rgba(84, 114, 126, 0.65)' : 'rgba(66, 90, 98, 0.52)');
        grad.addColorStop(1, 'rgba(38, 56, 62, 0.35)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(0, 0, pd.rx, pd.ry, 0, 0, Math.PI * 2);
        ctx.fill();

        // Subtle sky reflection highlight
        ctx.fillStyle = 'rgba(204, 224, 232, 0.16)';
        ctx.beginPath();
        ctx.ellipse(-pd.rx * 0.2, -pd.ry * 0.18, pd.rx * 0.48, pd.ry * 0.3, 0, 0, Math.PI * 2);
        ctx.fill();

        if (isRaining) {
          const rip = ((timeSec * 1.8 + pd.seed) % 1);
          ctx.strokeStyle = `rgba(210, 232, 240, ${(1 - rip) * 0.42})`;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.ellipse(
            Math.sin(pd.seed) * pd.rx * 0.3,
            Math.cos(pd.seed) * pd.ry * 0.3,
            pd.rx * 0.45 * rip,
            pd.ry * 0.45 * rip,
            0,
            0,
            Math.PI * 2,
          );
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  private drawClutter(
    world: WorldData,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
  ): void {
    const { ctx } = this;
    for (const cl of world.clutter) {
      const s = this.S(cl.x, cl.y);
      if (s[0] < minX - 70 || s[0] > maxX + 70 || s[1] < minY - 70 || s[1] > maxY + 70) {
        continue;
      }
      ctx.save();
      ctx.translate(s[0], s[1]);
      ctx.rotate(cl.rot * 0.2);

      if (cl.kind === 'rubble') {
        ctx.fillStyle = 'rgba(54, 52, 46, 0.42)';
        ctx.beginPath();
        ctx.ellipse(0, 0, cl.r * 1.1, cl.r * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();
        for (let i = 0; i < 4; i++) {
          const ox = Math.sin(cl.seed + i * 2.1) * cl.r * 0.55;
          const oy = Math.cos(cl.seed + i * 3.1) * cl.r * 0.28;
          ctx.fillStyle = i % 2 === 0 ? '#747066' : '#58544c';
          ctx.fillRect(ox - 5, oy - 3, 10, 6);
        }
      } else if (cl.kind === 'trash') {
        ctx.fillStyle = 'rgba(40, 42, 34, 0.36)';
        ctx.beginPath();
        ctx.ellipse(0, 0, cl.r * 1.15, cl.r * 0.62, 0, 0, Math.PI * 2);
        ctx.fill();
        const bits: Array<[number, number, string, number, number]> = [
          [-7, -2, '#3a4248', 9, 6],
          [4, 1, '#8c7a58', 8, 5],
          [-2, 3, '#723a2c', 6, 4],
          [8, -4, '#a6a496', 5, 4],
        ];
        for (const [bx, by, col, w, h] of bits) {
          ctx.fillStyle = col;
          ctx.fillRect(bx, by, w, h);
        }
      } else {
        // Rubber tires & scrap
        for (const [tx, ty] of [
          [-6, 1],
          [5, -2],
          [0, -4],
        ]) {
          ctx.fillStyle = '#242626';
          ctx.beginPath();
          ctx.ellipse(tx, ty, 7.5, 4.4, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#484a46';
          ctx.beginPath();
          ctx.ellipse(tx, ty, 3.2, 1.8, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  private drawBuildingFloor(b: BuildingObstacle, shadows: boolean): void {
    const { ctx } = this;

    if (shadows) {
      const shPts = [
        this.S(b.x + b.hw + 14, b.y + b.hd + 14, 0),
        this.S(b.x - b.hw + 14, b.y + b.hd + 14, 0),
        this.S(b.x - b.hw, b.y - b.hd, 0),
        this.S(b.x + b.hw + 14, b.y - b.hd + 14, 0),
      ];
      ctx.beginPath();
      shPts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt[0], pt[1]) : ctx.lineTo(pt[0], pt[1])));
      ctx.closePath();
      ctx.fillStyle = 'rgba(8, 10, 6, 0.34)';
      ctx.fill();
    }

    const foundColor: RGB =
      b.style === 'cabin' ? [94, 72, 50] : b.style === 'shelter' ? [74, 78, 66] : [86, 84, 78];
    this.drawBoxShaded(b.x, b.y, b.hw + 3, b.hd + 3, 0, 3, foundColor, 0.96);

    const f0 = this.S(b.x - b.hw + 4, b.y - b.hd + 4, 3);
    const f1 = this.S(b.x + b.hw - 4, b.y - b.hd + 4, 3);
    const f2 = this.S(b.x + b.hw - 4, b.y + b.hd - 4, 3);
    const f3 = this.S(b.x - b.hw + 4, b.y + b.hd - 4, 3);
    ctx.beginPath();
    ctx.moveTo(f0[0], f0[1]);
    ctx.lineTo(f1[0], f1[1]);
    ctx.lineTo(f2[0], f2[1]);
    ctx.lineTo(f3[0], f3[1]);
    ctx.closePath();
    ctx.fillStyle =
      b.style === 'cabin' ? '#664e36' : b.style === 'shelter' ? '#4f5244' : '#585248';
    ctx.fill();

    // Interior floor planks or concrete tiles
    ctx.strokeStyle = 'rgba(26, 22, 18, 0.28)';
    ctx.lineWidth = 1;
    const step = b.style === 'cabin' ? 14 : 28;
    for (let lx = b.x - b.hw + step; lx < b.x + b.hw - 8; lx += step) {
      const a = this.S(lx, b.y - b.hd + 4, 3.2);
      const c = this.S(lx, b.y + b.hd - 4, 3.2);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(c[0], c[1]);
      ctx.stroke();
    }

    // Cabin wooden porch threshold steps
    if (b.style === 'cabin') {
      this.drawBoxShaded(b.doorX, b.y + b.hd + 10, b.doorHalfW + 8, 8, 0, 3, [110, 82, 54], 1.05);
    }

    // Doorway threshold pad
    const d0 = this.S(b.doorX - b.doorHalfW, b.y + b.hd - 6, 3.2);
    const d1 = this.S(b.doorX + b.doorHalfW, b.y + b.hd - 6, 3.2);
    const d2 = this.S(b.doorX + b.doorHalfW, b.y + b.hd + 4, 3.2);
    const d3 = this.S(b.doorX - b.doorHalfW, b.y + b.hd + 4, 3.2);
    ctx.beginPath();
    ctx.moveTo(d0[0], d0[1]);
    ctx.lineTo(d1[0], d1[1]);
    ctx.lineTo(d2[0], d2[1]);
    ctx.lineTo(d3[0], d3[1]);
    ctx.closePath();
    ctx.fillStyle = '#6c5a44';
    ctx.fill();
  }

  private enqueueBuilding(
    b: BuildingObstacle,
    drawList: Array<[number, () => void]>,
    weather: WeatherKind,
  ): void {
    const { ctx } = this;
    const walls = getBuildingWalls(b);
    const frontAlpha = 0.45 + 0.55 * b.roofAlpha;

    for (const w of walls) {
      const isFront = w.side === 'east' || w.side === 'south-left' || w.side === 'south-right';
      const alongX = w.hw >= w.hd;
      const splits = w.side === 'north' || w.side === 'west' || w.side === 'east' ? 2 : 1;

      for (let i = 0; i < splits; i++) {
        const sx = alongX ? w.x - w.hw + (w.hw * 2 * (i + 0.5)) / splits : w.x;
        const sy = alongX ? w.y : w.y - w.hd + (w.hd * 2 * (i + 0.5)) / splits;
        const shw = alongX ? w.hw / splits : w.hw;
        const shd = alongX ? w.hd : w.hd / splits;

        drawList.push([
          sx + sy,
          () => {
            ctx.save();
            if (isFront && b.roofAlpha < 0.99) {
              ctx.globalAlpha = frontAlpha;
            }
            this.drawBoxShaded(sx, sy, shw, shd, 3, b.h, b.wallColor, 1.04);

            // Recessed window on south-left and east walls (cabins/brick houses)
            if (b.style !== 'shelter' && w.side === 'south-left' && shw > 16) {
              const p0 = this.S(sx - 10, sy + shd + 0.5, 26);
              const p1 = this.S(sx + 10, sy + shd + 0.5, 26);
              const p2 = this.S(sx + 10, sy + shd + 0.5, 46);
              const p3 = this.S(sx - 10, sy + shd + 0.5, 46);
              ctx.beginPath();
              ctx.moveTo(p0[0], p0[1]);
              ctx.lineTo(p1[0], p1[1]);
              ctx.lineTo(p2[0], p2[1]);
              ctx.lineTo(p3[0], p3[1]);
              ctx.closePath();
              ctx.fillStyle = '#252c2e';
              ctx.fill();
              ctx.strokeStyle = 'rgba(180, 174, 158, 0.45)';
              ctx.lineWidth = 1.5;
              ctx.stroke();
            } else if (b.style !== 'shelter' && w.side === 'east' && shd > 16) {
              const p0 = this.S(sx + shw + 0.5, sy - 10, 26);
              const p1 = this.S(sx + shw + 0.5, sy + 10, 26);
              const p2 = this.S(sx + shw + 0.5, sy + 10, 46);
              const p3 = this.S(sx + shw + 0.5, sy - 10, 46);
              ctx.beginPath();
              ctx.moveTo(p0[0], p0[1]);
              ctx.lineTo(p1[0], p1[1]);
              ctx.lineTo(p2[0], p2[1]);
              ctx.lineTo(p3[0], p3[1]);
              ctx.closePath();
              ctx.fillStyle = '#252c2e';
              ctx.fill();
              ctx.strokeStyle = 'rgba(180, 174, 158, 0.45)';
              ctx.lineWidth = 1.5;
              ctx.stroke();
            }
            ctx.restore();
          },
        ]);
      }
    }

    // Doorway lintel beam above entrance
    drawList.push([
      b.doorX + b.y + b.hd + 1,
      () => {
        ctx.save();
        if (b.roofAlpha < 0.99) {
          ctx.globalAlpha = frontAlpha;
        }
        this.drawBoxShaded(
          b.doorX,
          b.y + b.hd - b.wallThickness * 0.5,
          b.doorHalfW + 2,
          b.wallThickness * 0.5,
          44,
          b.h,
          b.wallColor,
          1.02,
        );
        ctx.restore();
      },
    ]);

    // Style-specific roof (fades smoothly to transparent when player enters)
    if (b.roofAlpha > 0.02) {
      drawList.push([
        b.x + b.hw + b.y + b.hd + 12,
        () => {
          ctx.save();
          ctx.globalAlpha = b.roofAlpha;
          const roofCol: RGB =
            weather === 'snow' ? mixColor(b.roofColor, [214, 222, 230], 0.58) : b.roofColor;

          if (b.style === 'cabin') {
            // Patched corrugated tin roof
            this.drawBoxShaded(b.x, b.y, b.hw + 8, b.hd + 8, b.h, b.h + 7, roofCol, 1.06);
            this.drawBoxShaded(
              b.x - b.hw * 0.35,
              b.y + b.hd * 0.15,
              b.hw * 0.38,
              b.hd * 0.42,
              b.h + 7,
              b.h + 9,
              weather === 'snow' ? [188, 198, 206] : [132, 78, 52],
              1.04,
            );
            this.drawBoxShaded(b.x + b.hw * 0.45, b.y - b.hd * 0.35, 10, 10, b.h + 7, b.h + 18, [88, 84, 80], 1.1);
          } else if (b.style === 'shelter') {
            // Canvas tarp roof & wooden ridge pole
            this.drawBoxShaded(b.x, b.y, b.hw + 6, b.hd + 6, b.h, b.h + 5, roofCol, 1.1);
            this.drawBoxShaded(b.x, b.y, b.hw + 8, 4, b.h + 5, b.h + 9, [118, 92, 60], 1.05);
          } else {
            // Brick house flat concrete roof + vent unit
            this.drawBoxShaded(b.x, b.y, b.hw + 8, b.hd + 8, b.h, b.h + 8, roofCol, 1.08);
            this.drawBoxShaded(b.x - 10, b.y - 8, 16, 12, b.h + 8, b.h + 15, [104, 102, 96], 1.15);
          }
          ctx.restore();
        },
      ]);
    }
  }

  private drawCrate(c: CrateObstacle, shadows: boolean): void {
    const { ctx } = this;
    if (shadows) this.drawEllipse(c.x + 4, c.y + 4, c.hw * 1.15, 'rgba(0,0,0,0.28)');
    this.drawBoxShaded(c.x, c.y, c.hw, c.hd, 0, c.h, c.color, 1.12);

    const a = this.S(c.x - c.hw + 2, c.y - c.hd + 2, c.h + 0.3);
    const b = this.S(c.x + c.hw - 2, c.y + c.hd - 2, c.h + 0.3);
    ctx.strokeStyle = 'rgba(68, 48, 28, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
  }

  private drawTree(
    t: TreeObstacle,
    timeSec: number,
    settings: GameSettings,
    weather: WeatherKind,
  ): void {
    const { ctx } = this;
    const s = t.scale;
    const g = t.greenTone;
    const isSnow = weather === 'snow';
    const sway = settings.quality === 'low' ? 0 : Math.sin(timeSec * 1.35 + t.seed) * 2.5 * s;

    if (settings.shadows) {
      this.drawEllipse(t.x + 10 * s, t.y + 10 * s, 28 * s, 'rgba(6, 10, 5, 0.28)');
    }

    const base = this.S(t.x, t.y, 0);
    const topTrunk = this.S(t.x, t.y, 32 * s);
    const trunkGrad = ctx.createLinearGradient(base[0] - 6 * s, base[1], base[0] + 6 * s, base[1]);
    trunkGrad.addColorStop(0, '#503824');
    trunkGrad.addColorStop(0.5, '#6e4e34');
    trunkGrad.addColorStop(1, '#3d2a1b');
    ctx.fillStyle = trunkGrad;
    ctx.beginPath();
    ctx.moveTo(base[0] - 6.5 * s, base[1] + 2);
    ctx.quadraticCurveTo(base[0] - 4 * s, (base[1] + topTrunk[1]) * 0.5, topTrunk[0] - 3.5 * s, topTrunk[1]);
    ctx.lineTo(topTrunk[0] + 3.5 * s, topTrunk[1]);
    ctx.quadraticCurveTo(base[0] + 4 * s, (base[1] + topTrunk[1]) * 0.5, base[0] + 6.5 * s, base[1] + 2);
    ctx.closePath();
    ctx.fill();

    const tiers: Array<{ z: number; rx: number; ry: number; c0: RGB; c1: RGB; offX: number }> = [
      {
        z: 36 * s,
        rx: 32 * s,
        ry: 21 * s,
        c0: isSnow ? [146, 168, 164] : [52 * g, 110 * g, 64 * g],
        c1: isSnow ? [72, 92, 86] : [30 * g, 66 * g, 42 * g],
        offX: sway * 0.4,
      },
      {
        z: 56 * s,
        rx: 26 * s,
        ry: 18 * s,
        c0: isSnow ? [174, 192, 194] : [66 * g, 128 * g, 74 * g],
        c1: isSnow ? [86, 108, 104] : [36 * g, 78 * g, 48 * g],
        offX: sway * 0.75,
      },
      {
        z: 75 * s,
        rx: 18 * s,
        ry: 14 * s,
        c0: isSnow ? [208, 222, 228] : [84 * g, 148 * g, 86 * g],
        c1: isSnow ? [108, 128, 128] : [44 * g, 92 * g, 54 * g],
        offX: sway,
      },
    ];

    const maxTiers = settings.quality === 'low' ? 1 : settings.quality === 'medium' ? 2 : 3;
    for (let ti = 0; ti < maxTiers; ti++) {
      const tier = tiers[ti];
      const c = this.S(t.x, t.y, tier.z);
      const cx = c[0] + tier.offX;
      const cy = c[1];

      const lobes =
        settings.quality === 'low'
          ? [[0, 0, tier.rx * 1.05, tier.ry * 1.15]]
          : [
              [0, 0, tier.rx, tier.ry],
              [-tier.rx * 0.45, tier.ry * 0.16, tier.rx * 0.62, tier.ry * 0.62],
              [tier.rx * 0.46, tier.ry * 0.14, tier.rx * 0.6, tier.ry * 0.6],
              [0, -tier.ry * 0.36, tier.rx * 0.66, tier.ry * 0.62],
            ];

      for (const [lx, ly, lrx, lry] of lobes) {
        const grad = ctx.createRadialGradient(
          cx + lx - lrx * 0.28,
          cy + ly - lry * 0.32,
          lrx * 0.12,
          cx + lx,
          cy + ly,
          lrx * 1.15,
        );
        grad.addColorStop(0, rgbStr(tier.c0, 1.05));
        grad.addColorStop(1, rgbStr(tier.c1, 0.95));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(cx + lx, cy + ly, lrx, lry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawRock(r: RockObstacle, shadows: boolean, weather: WeatherKind): void {
    const { ctx } = this;
    const s = this.S(r.x, r.y, 0);
    const t = r.tone;
    const isSnow = weather === 'snow';

    if (shadows) this.drawEllipse(r.x + 5, r.y + 5, r.r * 1.12, 'rgba(6, 8, 5, 0.3)');

    const drawSingleStone = (ox: number, oy: number, rx: number, ry: number, darkScale = 1) => {
      const grad = ctx.createRadialGradient(ox - rx * 0.3, oy - ry * 0.5, rx * 0.1, ox, oy, rx * 1.25);
      grad.addColorStop(0, rgbStr([148 * t * darkScale, 146 * t * darkScale, 136 * t * darkScale]));
      grad.addColorStop(0.6, rgbStr([104 * t * darkScale, 104 * t * darkScale, 96 * t * darkScale]));
      grad.addColorStop(1, rgbStr([60 * t * darkScale, 60 * t * darkScale, 56 * t * darkScale]));

      ctx.beginPath();
      ctx.moveTo(ox - rx, oy + ry * 0.25);
      ctx.bezierCurveTo(ox - rx * 1.02, oy - ry * 0.72, ox - rx * 0.3, oy - ry * 1.15, ox + rx * 0.18, oy - ry * 0.98);
      ctx.bezierCurveTo(ox + rx * 0.78, oy - ry * 0.85, ox + rx * 1.06, oy - ry * 0.18, ox + rx * 0.94, oy + ry * 0.32);
      ctx.bezierCurveTo(ox + rx * 0.62, oy + ry * 0.68, ox - rx * 0.62, oy + ry * 0.72, ox - rx, oy + ry * 0.25);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.fillStyle = isSnow ? 'rgba(222, 234, 242, 0.45)' : 'rgba(84, 114, 62, 0.28)';
      ctx.beginPath();
      ctx.ellipse(ox - rx * 0.15, oy - ry * 0.48, rx * 0.48, ry * 0.26, -0.2, 0, Math.PI * 2);
      ctx.fill();
    };

    ctx.save();
    ctx.translate(s[0], s[1] - r.r * 0.22);

    if (r.variant === 'cluster') {
      drawSingleStone(-r.r * 0.55, r.r * 0.12, r.r * 0.72, r.r * 0.48, 0.94);
      drawSingleStone(r.r * 0.52, r.r * 0.15, r.r * 0.66, r.r * 0.45, 0.88);
      drawSingleStone(0, -r.r * 0.16, r.r * 0.85, r.r * 0.58, 1.05);
    } else if (r.variant === 'slate') {
      drawSingleStone(0, -r.r * 0.22, r.r * 1.1, r.r * 1.15, 0.82);
    } else {
      drawSingleStone(0, 0, r.r * 1.32, r.r * 0.85, 1);
    }

    ctx.restore();
  }

  private drawSilo(silo: SiloObstacle, shadows: boolean, weather: WeatherKind): void {
    const { ctx } = this;
    const base = this.S(silo.x, silo.y, 0);
    const top = this.S(silo.x, silo.y, silo.h);
    const rx = silo.r * 1.32;
    const ry = silo.r * 0.66;

    if (shadows) {
      this.drawEllipse(silo.x + 14, silo.y + 14, silo.r * 1.25, 'rgba(6, 8, 5, 0.34)');
    }

    // Cylindrical metallic tank body
    const bodyGrad = ctx.createLinearGradient(base[0] - rx, base[1], base[0] + rx, base[1]);
    bodyGrad.addColorStop(0, rgbStr(silo.color, 0.66));
    bodyGrad.addColorStop(0.35, rgbStr(silo.color, 1.15));
    bodyGrad.addColorStop(0.75, rgbStr(silo.color, 0.88));
    bodyGrad.addColorStop(1, rgbStr(silo.color, 0.56));

    ctx.beginPath();
    ctx.moveTo(base[0] - rx, base[1]);
    ctx.lineTo(top[0] - rx, top[1]);
    ctx.ellipse(top[0], top[1], rx, ry, 0, Math.PI, 0, false);
    ctx.lineTo(base[0] + rx, base[1]);
    ctx.ellipse(base[0], base[1], rx, ry, 0, 0, Math.PI, false);
    ctx.closePath();
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    // Horizontal riveted bands
    ctx.strokeStyle = 'rgba(32, 36, 36, 0.45)';
    ctx.lineWidth = 1.5;
    for (const frac of [0.28, 0.56, 0.84]) {
      const bandY = base[1] + (top[1] - base[1]) * frac;
      ctx.beginPath();
      ctx.ellipse(base[0], bandY, rx, ry, 0, 0, Math.PI);
      ctx.stroke();
    }

    // Side ladder
    ctx.strokeStyle = '#3a3c3a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(base[0] + rx * 0.62, base[1] + 6);
    ctx.lineTo(top[0] + rx * 0.62, top[1] + 6);
    ctx.moveTo(base[0] + rx * 0.82, base[1] + 3);
    ctx.lineTo(top[0] + rx * 0.82, top[1] + 3);
    ctx.stroke();

    // Domed top cap
    const domeGrad = ctx.createRadialGradient(top[0] - rx * 0.25, top[1] - ry * 0.5, 4, top[0], top[1] - 6, rx * 1.1);
    const capColor: RGB = weather === 'snow' ? [208, 218, 226] : [168, 174, 176];
    domeGrad.addColorStop(0, rgbStr(capColor, 1.1));
    domeGrad.addColorStop(1, rgbStr(silo.color, 0.72));
    ctx.beginPath();
    ctx.ellipse(top[0], top[1] - 2, rx, ry * 1.15, 0, 0, Math.PI * 2);
    ctx.fillStyle = domeGrad;
    ctx.fill();
  }

  private drawVehicle(v: VehicleObstacle, shadows: boolean, timeSec: number): void {
    const { ctx } = this;
    const baseCol: RGB = v.destroyed ? [46, 42, 40] : v.color;

    if (v.destroyed) {
      const sc = this.S(v.x, v.y);
      ctx.fillStyle = 'rgba(18, 14, 12, 0.68)';
      ctx.beginPath();
      ctx.ellipse(sc[0], sc[1], (v.hw + 14) * 1.25, (v.hd + 14) * 0.7, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (shadows) {
      this.drawEllipse(v.x + 5, v.y + 5, Math.max(v.hw, v.hd) * 1.12, 'rgba(6, 8, 5, 0.34)');
    }

    // Lower chassis & wheels
    this.drawBoxShaded(v.x, v.y, v.hw, v.hd, 3, v.h * 0.56, baseCol, v.destroyed ? 0.85 : 1.04);

    // Upper cabin
    const cabHw = v.facingX !== 0 ? v.hw * 0.52 : v.hw * 0.86;
    const cabHd = v.facingY !== 0 ? v.hd * 0.52 : v.hd * 0.86;
    const cabOffX = v.variant === 'truck' ? v.facingX * v.hw * 0.28 : -v.facingX * v.hw * 0.08;
    const cabOffY = v.variant === 'truck' ? v.facingY * v.hd * 0.28 : -v.facingY * v.hd * 0.08;

    this.drawBoxShaded(
      v.x + cabOffX,
      v.y + cabOffY,
      cabHw,
      cabHd,
      v.h * 0.56,
      v.h,
      v.destroyed ? [38, 36, 34] : mixColor(baseCol, [215, 220, 218], 0.14),
      0.98,
    );

    // Windshield tint
    if (!v.destroyed) {
      const ws = this.S(v.x + cabOffX + v.facingX * 6, v.y + cabOffY + v.facingY * 6, v.h * 0.85);
      ctx.fillStyle = 'rgba(36, 52, 62, 0.85)';
      ctx.beginPath();
      ctx.ellipse(ws[0], ws[1], 10, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Glowing ember inside charred wreck
      const em = this.S(v.x, v.y, v.h * 0.72);
      const pulse = 0.4 + 0.3 * Math.sin(timeSec * 6 + v.id);
      ctx.fillStyle = `rgba(255, 118, 36, ${pulse})`;
      ctx.beginPath();
      ctx.arc(em[0], em[1], 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Small damage health bar if scratched
    if (!v.destroyed && v.hp < v.maxHp) {
      const s = this.S(v.x, v.y, v.h + 12);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.fillRect(s[0] - 18, s[1], 36, 4);
      ctx.fillStyle = '#e08e3a';
      ctx.fillRect(s[0] - 18, s[1], 36 * (v.hp / v.maxHp), 4);
    }
  }

  private drawBarrel(b: BarrelObstacle, shadows: boolean): void {
    const { ctx } = this;
    const s = this.S(b.x, b.y, 0);

    if (b.destroyed) {
      ctx.fillStyle = 'rgba(18, 14, 12, 0.62)';
      ctx.beginPath();
      ctx.ellipse(s[0], s[1], 22, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    if (shadows) this.drawEllipse(b.x + 3, b.y + 3, b.r * 1.2, 'rgba(0, 0, 0, 0.28)');

    const top = this.S(b.x, b.y, b.h);
    const rx = b.r * 1.25;
    const ry = b.r * 0.65;
    const baseCol: RGB = b.explosive ? [174, 46, 38] : [64, 108, 134];

    const grad = ctx.createLinearGradient(s[0] - rx, s[1], s[0] + rx, s[1]);
    grad.addColorStop(0, rgbStr(baseCol, 0.65));
    grad.addColorStop(0.38, rgbStr(baseCol, 1.14));
    grad.addColorStop(1, rgbStr(baseCol, 0.58));

    ctx.beginPath();
    ctx.moveTo(s[0] - rx, s[1]);
    ctx.lineTo(top[0] - rx, top[1]);
    ctx.ellipse(top[0], top[1], rx, ry, 0, Math.PI, 0, false);
    ctx.lineTo(s[0] + rx, s[1]);
    ctx.ellipse(s[0], s[1], rx, ry, 0, 0, Math.PI, false);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Hazard stripe for explosive barrels
    if (b.explosive) {
      const midY = (s[1] + top[1]) * 0.5;
      ctx.strokeStyle = '#e0bb4e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(s[0], midY, rx * 0.95, ry * 0.9, 0, 0, Math.PI);
      ctx.stroke();
    }

    ctx.fillStyle = rgbStr(baseCol, 1.2);
    ctx.beginPath();
    ctx.ellipse(top[0], top[1], rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawPole(p: PoleObstacle, shadows: boolean, timeSec: number): void {
    const { ctx } = this;
    const base = this.S(p.x, p.y, 0);
    const top = this.S(p.x, p.y, p.h);

    if (shadows) this.drawEllipse(p.x + 8, p.y + 8, 9, 'rgba(0, 0, 0, 0.25)');

    ctx.strokeStyle = '#5c5850';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(base[0], base[1]);
    ctx.lineTo(top[0], top[1]);
    ctx.stroke();

    if (p.hasLight) {
      const armDir = p.facingRight ? 18 : -18;
      const lampPos = this.S(p.x, p.y + armDir, p.h - 4);
      ctx.strokeStyle = '#707472';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(top[0], top[1] - 2);
      ctx.lineTo(lampPos[0], lampPos[1]);
      ctx.stroke();

      const flicker = 0.85 + 0.15 * Math.sin(timeSec * 14 + p.x);
      const glow = ctx.createRadialGradient(lampPos[0], lampPos[1], 2, lampPos[0], lampPos[1], 26);
      glow.addColorStop(0, `rgba(255, 224, 152, ${0.9 * flicker})`);
      glow.addColorStop(1, 'rgba(255, 200, 110, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(lampPos[0], lampPos[1], 26, 0, Math.PI * 2);
      ctx.fill();

      // Warm pool on asphalt below
      const ground = this.S(p.x, p.y + armDir, 0);
      const gGrad = ctx.createRadialGradient(ground[0], ground[1], 4, ground[0], ground[1], 56);
      gGrad.addColorStop(0, `rgba(255, 212, 132, ${0.2 * flicker})`);
      gGrad.addColorStop(1, 'rgba(255, 212, 132, 0)');
      ctx.fillStyle = gGrad;
      ctx.beginPath();
      ctx.ellipse(ground[0], ground[1], 56, 32, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawFire(f: FireSource, timeSec: number): void {
    const { ctx } = this;
    const base = this.S(f.x, f.y, f.z);
    const flick = Math.sin(timeSec * 11 + f.seed) * 0.14 + Math.cos(timeSec * 17 + f.seed) * 0.08;
    const glowR = f.radius * (3.6 + flick * 2);

    // Ground light halo
    const gGrad = ctx.createRadialGradient(base[0], base[1], 2, base[0], base[1], glowR);
    gGrad.addColorStop(0, 'rgba(255, 162, 48, 0.42)');
    gGrad.addColorStop(0.5, 'rgba(220, 86, 22, 0.18)');
    gGrad.addColorStop(1, 'rgba(180, 50, 10, 0)');
    ctx.fillStyle = gGrad;
    ctx.beginPath();
    ctx.ellipse(base[0], base[1], glowR, glowR * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();

    // Charred logs / pit
    ctx.fillStyle = '#241c18';
    ctx.beginPath();
    ctx.ellipse(base[0], base[1] + 2, f.radius * 0.85, f.radius * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();

    // Multi-tongue animated flames
    for (let i = -1; i <= 1; i++) {
      const sway = Math.sin(timeSec * 9 + f.seed + i * 1.9) * 4;
      const h = f.radius * (1.7 - Math.abs(i) * 0.35) * (1 + flick);
      const bx = base[0] + i * f.radius * 0.35;
      const by = base[1];
      ctx.fillStyle = i === 0 ? '#ff9d2e' : '#e65822';
      ctx.beginPath();
      ctx.moveTo(bx - f.radius * 0.36, by);
      ctx.quadraticCurveTo(bx - f.radius * 0.25, by - h * 0.6, bx + sway, by - h);
      ctx.quadraticCurveTo(bx + f.radius * 0.25, by - h * 0.6, bx + f.radius * 0.36, by);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#fff0a4';
      ctx.beginPath();
      ctx.ellipse(bx + sway * 0.35, by - h * 0.28, f.radius * 0.18, h * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawWeatherOverlay(world: WorldData, timeSec: number, settings: GameSettings): void {
    if (world.weather === 'normal') return;
    const { ctx } = this;

    // Atmospheric tint
    if (world.weather === 'heavy_rain') {
      ctx.fillStyle = 'rgba(14, 24, 30, 0.22)';
      ctx.fillRect(0, 0, this.width, this.height);
    } else if (world.weather === 'drizzle') {
      ctx.fillStyle = 'rgba(18, 28, 32, 0.1)';
      ctx.fillRect(0, 0, this.width, this.height);
    } else if (world.weather === 'snow') {
      ctx.fillStyle = 'rgba(195, 212, 228, 0.08)';
      ctx.fillRect(0, 0, this.width, this.height);
    }

    if (!settings.particles || world.weatherDrops.length === 0) return;
    const count =
      settings.quality === 'low'
        ? Math.floor(world.weatherDrops.length * 0.4)
        : settings.quality === 'medium'
          ? Math.floor(world.weatherDrops.length * 0.7)
          : world.weatherDrops.length;

    if (world.weather === 'snow') {
      for (let i = 0; i < count; i++) {
        const d = world.weatherDrops[i];
        const px = ((d.x + Math.sin(timeSec * 0.8 + d.phase) * 0.03 + timeSec * 0.02) % 1 + 1) % 1;
        const py = (d.y + timeSec * d.speed) % 1;
        ctx.fillStyle = `rgba(238, 246, 255, ${d.alpha})`;
        ctx.beginPath();
        ctx.arc(px * this.width, py * this.height, d.size, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.lineWidth = world.weather === 'heavy_rain' ? 1.4 : 1.0;
      ctx.lineCap = 'round';
      for (let i = 0; i < count; i++) {
        const d = world.weatherDrops[i];
        const py = (d.y + timeSec * d.speed) % 1;
        const px = ((d.x - timeSec * d.speed * 0.16) % 1 + 1) % 1;
        const sx = px * this.width;
        const sy = py * this.height;
        ctx.strokeStyle = `rgba(196, 218, 232, ${d.alpha})`;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx - d.len * 0.22, sy + d.len);
        ctx.stroke();
      }
    }
  }

  private drawPickup(k: Pickup, timeSec: number, shadows: boolean): void {
    const z = 4 + Math.sin(timeSec * 3.1 + k.x) * 2.5;
    if (shadows) this.drawEllipse(k.x, k.y, 13, 'rgba(0,0,0,0.3)');

    if (k.kind === 'ammo') {
      this.drawBoxShaded(k.x, k.y, 9.5, 6.5, z, z + 9, [92, 108, 62], 1.12);
      this.drawBoxShaded(k.x, k.y, 5, 3, z + 9, z + 11.5, [224, 187, 78], 1.15);
    } else {
      this.drawBoxShaded(k.x, k.y, 8.5, 8.5, z, z + 10, [226, 228, 222], 1.08);
      this.drawBoxShaded(k.x, k.y, 6, 2, z + 10, z + 11.5, [198, 56, 48], 1.1);
      this.drawBoxShaded(k.x, k.y, 2, 6, z + 10, z + 11.5, [198, 56, 48], 1.1);
    }
  }

  private drawCharacter(
    x: number,
    y: number,
    ang: number,
    scale: number,
    phase: number,
    moving: boolean,
    palette: {
      skin: RGB;
      top: RGB;
      legs: RGB;
      hat?: RGB;
      accent?: RGB;
    },
    hasGun: boolean,
    hitFlash: number,
    isPlayer: boolean,
    isTank: boolean,
    shadows: boolean,
  ): void {
    const { ctx } = this;
    const bob = moving ? Math.abs(Math.sin(phase)) * 2.2 * scale : Math.sin(phase * 0.5) * 0.4;
    const stride = moving ? Math.sin(phase) * 5.2 * scale : 0;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);

    // Smooth ground contact shadow
    if (shadows) this.drawEllipse(x, y, 13 * scale, 'rgba(6, 8, 5, 0.34)');

    // Screen-space direction vector for isometric orientation
    const dirS = this.S(x + ca * 20, y + sa * 20, 0);
    const baseS = this.S(x, y, 0);
    const screenAng = Math.atan2(dirS[1] - baseS[1], dirS[0] - baseS[0]);

    // Helper to draw a shaded rounded limb/part at world offset + z
    const drawSpherePart = (
      lx: number,
      ly: number,
      z: number,
      rx: number,
      ry: number,
      col: RGB,
      rot = 0,
    ) => {
      const wx = x + (lx * ca - ly * sa) * scale;
      const wy = y + (lx * sa + ly * ca) * scale;
      const p = this.S(wx, wy, z * scale);
      const grad = ctx.createRadialGradient(
        p[0] - rx * scale * 0.3,
        p[1] - ry * scale * 0.35,
        rx * scale * 0.12,
        p[0],
        p[1],
        Math.max(rx, ry) * scale * 1.1,
      );
      grad.addColorStop(0, rgbStr(col, 1.18, hitFlash));
      grad.addColorStop(1, rgbStr(col, 0.72, hitFlash));
      ctx.save();
      ctx.translate(p[0], p[1]);
      ctx.rotate(rot);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * scale, ry * scale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    // Boots / Feet
    drawSpherePart(stride, -4.2, 3, 4.2, 3.0, palette.legs, screenAng);
    drawSpherePart(-stride, 4.2, 3, 4.2, 3.0, palette.legs, screenAng);

    // Rounded Torso / Jacket / Shoulders
    drawSpherePart(0, 0, 15 + bob, 9.2, 7.2, palette.top, screenAng);
    if (isPlayer) {
      // Tactical vest highlight
      drawSpherePart(1, 0, 17 + bob, 6.4, 5.4, [82, 114, 144], screenAng);
    } else if (isTank && palette.accent) {
      // Muscular shoulders / bio-pustules
      drawSpherePart(-2, -5.5, 19 + bob, 4.2, 3.6, palette.accent, screenAng);
      drawSpherePart(-1, 5.2, 18 + bob, 3.8, 3.4, palette.accent, screenAng);
    }

    // Arms & weapon or zombie reach
    if (hasGun) {
      drawSpherePart(6.5, -5.8, 17 + bob, 5.2, 2.7, palette.skin, screenAng);
      drawSpherePart(7.5, 4.4, 17 + bob, 5.4, 2.7, palette.skin, screenAng);

      // Smooth gun barrel
      const gx0 = x + (9 * ca - 2 * sa) * scale;
      const gy0 = y + (9 * sa + 2 * ca) * scale;
      const gx1 = x + (22 * ca - 1.5 * sa) * scale;
      const gy1 = y + (22 * sa + 1.5 * ca) * scale;
      const gp0 = this.S(gx0, gy0, (18 + bob) * scale);
      const gp1 = this.S(gx1, gy1, (18 + bob) * scale);
      ctx.strokeStyle = hitFlash > 0.2 ? '#ffffff' : '#2a2c2b';
      ctx.lineWidth = 4 * scale;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(gp0[0], gp0[1]);
      ctx.lineTo(gp1[0], gp1[1]);
      ctx.stroke();
    } else {
      drawSpherePart(7.5, -6.2, 18 + bob, 5.8, 2.7, palette.skin, screenAng);
      drawSpherePart(7.5, 6.2, 18 + bob, 5.8, 2.7, palette.skin, screenAng);
    }

    // Rounded Head
    drawSpherePart(0.5, 0, 27 + bob, 6.2, 5.8, palette.skin, 0);

    // Helmet / Hat / Infected eyes
    if (palette.hat) {
      drawSpherePart(0, 0, 30.2 + bob, 6.7, 5.6, palette.hat, screenAng * 0.2);
    }
    if (!isPlayer) {
      // Subtle glowing infected eyes facing forward
      const ex = x + 4.8 * ca * scale;
      const ey = y + 4.8 * sa * scale;
      const ep = this.S(ex, ey, (27.5 + bob) * scale);
      ctx.fillStyle = isTank ? '#ff6a4a' : '#e6c260';
      ctx.beginPath();
      ctx.arc(ep[0] - 2 * scale, ep[1], 1.4 * scale, 0, Math.PI * 2);
      ctx.arc(ep[0] + 2 * scale, ep[1], 1.4 * scale, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawPlayer(player: PlayerState, shadows: boolean): void {
    const { ctx } = this;
    this.drawCharacter(
      player.x,
      player.y,
      player.ang,
      1,
      player.phase,
      player.moving,
      {
        skin: [208, 174, 138],
        top: [64, 92, 122],
        legs: [56, 54, 48],
        hat: [68, 78, 56],
      },
      true,
      0,
      true,
      false,
      shadows,
    );

    if (player.muzzleFlash > 0) {
      const fx = player.x + Math.cos(player.ang) * 32;
      const fy = player.y + Math.sin(player.ang) * 32;
      const s = this.S(fx, fy, 18);
      const grad = ctx.createRadialGradient(s[0], s[1], 1, s[0], s[1], 20);
      grad.addColorStop(0, 'rgba(255, 244, 185, 0.96)');
      grad.addColorStop(0.45, 'rgba(255, 198, 88, 0.6)');
      grad.addColorStop(1, 'rgba(255, 140, 40, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(s[0], s[1], 20, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawEnemy(e: EnemyInstance, shadows: boolean): void {
    const { ctx } = this;
    const def = ENEMY_DEFS[e.kind];
    const flash = e.hitFlash > 0 ? 0.72 : 0;
    this.drawCharacter(
      e.x,
      e.y,
      e.ang,
      e.sc,
      e.phase,
      e.moving,
      def.palette,
      def.hasWeapon,
      flash,
      false,
      e.kind === 'tank',
      shadows,
    );

    if (e.hp < e.maxHp) {
      const s = this.S(e.x, e.y, 43 * e.sc);
      const barW = 34;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.68)';
      ctx.fillRect(s[0] - barW * 0.5, s[1], barW, 4);
      ctx.fillStyle = '#cf5a3e';
      ctx.fillRect(s[0] - barW * 0.5, s[1], barW * (e.hp / e.maxHp), 4);
    }
  }

  private drawBullets(bullets: Bullet[]): void {
    const { ctx } = this;
    for (const b of bullets) {
      if (b.fromEnemy) {
        const s = this.S(b.x, b.y, 17);
        const grad = ctx.createRadialGradient(s[0], s[1], 1, s[0], s[1], 9);
        grad.addColorStop(0, '#fff2c4');
        grad.addColorStop(0.45, '#ff6a4a');
        grad.addColorStop(1, 'rgba(255, 90, 50, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(s[0], s[1], 9, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const head = this.S(b.x, b.y, 17);
        const tail = this.S(b.x - b.vx * 0.024, b.y - b.vy * 0.024, 17);
        const grad = ctx.createLinearGradient(tail[0], tail[1], head[0], head[1]);
        grad.addColorStop(0, 'rgba(255, 224, 130, 0)');
        grad.addColorStop(1, b.color);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tail[0], tail[1]);
        ctx.lineTo(head[0], head[1]);
        ctx.stroke();
      }
    }
  }

  private drawDust(
    world: WorldData,
    timeSec: number,
    density: number,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
  ): void {
    const { ctx } = this;
    const count = Math.floor(world.dust.length * density);
    for (let i = 0; i < count; i++) {
      const d = world.dust[i];
      const x = ((d.x + timeSec * d.vx) % world.config.worldSize + world.config.worldSize) % world.config.worldSize;
      const y = ((d.y + timeSec * d.vy) % world.config.worldSize + world.config.worldSize) % world.config.worldSize;
      const s = this.S(x, y, d.z + Math.sin(timeSec + d.phase) * 8);
      if (s[0] < minX || s[0] > maxX || s[1] < minY || s[1] > maxY) continue;
      ctx.fillStyle = `rgba(232, 226, 204, ${d.alpha})`;
      ctx.beginPath();
      ctx.arc(s[0], s[1], 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

import { ENEMY_DEFS } from '../data/enemies';
import type { EnemyInstance } from '../types/enemies';
import type {
  BloodDecal,
  BuildingObstacle,
  Bullet,
  CrateObstacle,
  GameState,
  Particle,
  Pickup,
  PlayerState,
  RockObstacle,
  TreeObstacle,
  WorldData,
} from '../types/game';
import { worldToScreen } from './math';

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
}

export class IsometricRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  public width = 0;
  public height = 0;
  public ox = 0;
  public oy = 0;
  private vignette: CanvasGradient | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D rendering context');
    }
    this.ctx = context;
    this.resize();
  }

  public resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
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
    } = params;

    const sx = (Math.random() - 0.5) * shake * 2;
    const sy = (Math.random() - 0.5) * shake * 2;
    this.ox = this.width * 0.5 - (cameraX - cameraY) + sx;
    this.oy = this.height * 0.5 - (cameraX + cameraY) * 0.5 + sy;

    // Deep atmospheric backdrop
    ctx.fillStyle = '#10140c';
    ctx.fillRect(0, 0, this.width, this.height);

    this.drawGround(world, timeSec);
    this.drawWorldWalls(world.config.worldSize);

    // Blood stains on ground
    for (const b of blood) {
      this.drawBlood(b);
    }

    // Extraction zone pad
    this.drawExtractionPad(world, sectorCleared, extractionTimer, timeSec);

    // Depth-sorted entities and obstacles
    const drawList: Array<[number, () => void]> = [];

    for (const o of world.obstacles) {
      const p = this.S(o.x, o.y);
      if (p[0] < -260 || p[0] > this.width + 260 || p[1] < -280 || p[1] > this.height + 280) {
        continue;
      }
      if (o.type === 'building') {
        drawList.push([o.x + o.y, () => this.drawBuilding(o)]);
      } else if (o.type === 'crate') {
        drawList.push([o.x + o.y, () => this.drawCrate(o)]);
      } else if (o.type === 'tree') {
        drawList.push([o.x + o.y, () => this.drawTree(o, timeSec)]);
      } else {
        drawList.push([o.x + o.y, () => this.drawRock(o)]);
      }
    }

    for (const k of world.pickups) {
      const p = this.S(k.x, k.y);
      if (p[0] < -80 || p[0] > this.width + 80 || p[1] < -80 || p[1] > this.height + 80) {
        continue;
      }
      drawList.push([k.x + k.y, () => this.drawPickup(k, timeSec)]);
    }

    for (const e of world.enemies) {
      const p = this.S(e.x, e.y);
      if (p[0] < -120 || p[0] > this.width + 120 || p[1] < -120 || p[1] > this.height + 120) {
        continue;
      }
      drawList.push([e.x + e.y, () => this.drawEnemy(e, timeSec)]);
    }

    if (state !== 'INTRO') {
      drawList.push([player.x + player.y, () => this.drawPlayer(player)]);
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

    // Particles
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

    // Floating dust motes
    this.drawDust(world, timeSec);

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

    // Soft atmospheric vignette
    if (this.vignette) {
      ctx.fillStyle = this.vignette;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // Damage screen flash
    if (hurtTimer > 0) {
      ctx.fillStyle = `rgba(175, 28, 22, ${Math.min(0.45, hurtTimer * 0.58)})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }
  }

  private drawGround(world: WorldData, timeSec: number): void {
    const { ctx } = this;
    const T = world.config.tileSize;
    const N = world.gridCount;
    const grassBase: RGB = [74, 96, 56];
    const dirtBase: RGB = [122, 108, 78];

    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const x = i * T;
        const y = j * T;
        const center = this.S(x + T * 0.5, y + T * 0.5);
        if (
          center[0] < -T * 2 ||
          center[0] > this.width + T * 2 ||
          center[1] < -T * 2 ||
          center[1] > this.height + T * 2
        ) {
          continue;
        }

        const tile = world.tiles[j * N + i];
        const col = mixColor(grassBase, dirtBase, tile.dirtWeight);
        const p0 = this.S(x, y);
        const p1 = this.S(x + T, y);
        const p2 = this.S(x + T, y + T);
        const p3 = this.S(x, y + T);

        // Seamless diamond tile with soft tonal fill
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

        // Organic ground details (soft patches, grass tufts, pebbles)
        if (tile.dirtWeight > 0.15 && tile.dirtWeight < 0.7) {
          ctx.fillStyle = 'rgba(130, 112, 78, 0.18)';
          ctx.beginPath();
          ctx.ellipse(center[0], center[1], 24, 12, 0.2, 0, Math.PI * 2);
          ctx.fill();
        }

        if (tile.hasPebbles) {
          ctx.fillStyle = 'rgba(58, 52, 42, 0.35)';
          const px = center[0] + Math.sin(tile.seed) * 18;
          const py = center[1] + Math.cos(tile.seed * 1.7) * 8;
          ctx.beginPath();
          ctx.ellipse(px, py, 3.2, 1.8, 0.4, 0, Math.PI * 2);
          ctx.ellipse(px + 9, py - 4, 2.2, 1.3, -0.3, 0, Math.PI * 2);
          ctx.fill();
        }

        if (tile.tuftCount > 0) {
          ctx.strokeStyle = 'rgba(104, 134, 74, 0.55)';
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

  private drawBuilding(b: BuildingObstacle): void {
    const { ctx } = this;

    // Ground contact shadow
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

    // Concrete foundation plinth
    this.drawBoxShaded(b.x, b.y, b.hw + 3, b.hd + 3, 0, 6, [92, 90, 84], 1.02);

    // Main weathered walls
    this.drawBoxShaded(b.x, b.y, b.hw, b.hd, 6, b.h, b.wallColor, 1.04);

    // Doorway on +y wall
    const doorX = b.x + b.hw * 0.36;
    const doorY = b.y + b.hd + 0.6;
    const d0 = this.S(doorX - 13, doorY, 6);
    const d1 = this.S(doorX + 13, doorY, 6);
    const d2 = this.S(doorX + 13, doorY, 38);
    const d3 = this.S(doorX - 13, doorY, 38);
    ctx.beginPath();
    ctx.moveTo(d0[0], d0[1]);
    ctx.lineTo(d1[0], d1[1]);
    ctx.lineTo(d2[0], d2[1]);
    ctx.lineTo(d3[0], d3[1]);
    ctx.closePath();
    ctx.fillStyle = '#24201c';
    ctx.fill();
    ctx.strokeStyle = 'rgba(62, 54, 46, 0.9)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Windows on +y wall and +x wall
    const drawWin = (wx: number, wy: number, wz0: number, wz1: number, alongX: boolean) => {
      const p0 = alongX ? this.S(wx - 11, wy, wz0) : this.S(wx, wy - 11, wz0);
      const p1 = alongX ? this.S(wx + 11, wy, wz0) : this.S(wx, wy + 11, wz0);
      const p2 = alongX ? this.S(wx + 11, wy, wz1) : this.S(wx, wy + 11, wz1);
      const p3 = alongX ? this.S(wx - 11, wy, wz1) : this.S(wx, wy - 11, wz1);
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
    };
    drawWin(b.x - b.hw * 0.42, b.y + b.hd + 0.6, 26, 46, true);
    drawWin(b.x + b.hw + 0.6, b.y - b.hd * 0.25, 26, 46, false);
    drawWin(b.x + b.hw + 0.6, b.y + b.hd * 0.35, 26, 46, false);

    // Overhanging beveled roof slab + subtle skylight unit
    this.drawBoxShaded(b.x, b.y, b.hw + 8, b.hd + 8, b.h, b.h + 8, b.roofColor, 1.08);
    this.drawBoxShaded(b.x - 10, b.y - 8, 16, 12, b.h + 8, b.h + 15, [104, 102, 96], 1.15);
  }

  private drawCrate(c: CrateObstacle): void {
    const { ctx } = this;
    this.drawEllipse(c.x + 4, c.y + 4, c.hw * 1.15, 'rgba(0,0,0,0.28)');
    this.drawBoxShaded(c.x, c.y, c.hw, c.hd, 0, c.h, c.color, 1.12);

    // Top crate slat detail
    const a = this.S(c.x - c.hw + 2, c.y - c.hd + 2, c.h + 0.3);
    const b = this.S(c.x + c.hw - 2, c.y + c.hd - 2, c.h + 0.3);
    ctx.strokeStyle = 'rgba(68, 48, 28, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
  }

  private drawTree(t: TreeObstacle, timeSec: number): void {
    const { ctx } = this;
    const s = t.scale;
    const g = t.greenTone;
    const sway = Math.sin(timeSec * 1.35 + t.seed) * 2.5 * s;

    // Soft cast shadow
    this.drawEllipse(t.x + 10 * s, t.y + 10 * s, 28 * s, 'rgba(6, 10, 5, 0.28)');

    // Smooth curved trunk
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

    // Organic layered canopy lobes (smooth rounded foliage, not faceted cones)
    const tiers: Array<{ z: number; rx: number; ry: number; c0: RGB; c1: RGB; offX: number }> = [
      {
        z: 36 * s,
        rx: 32 * s,
        ry: 21 * s,
        c0: [52 * g, 110 * g, 64 * g],
        c1: [30 * g, 66 * g, 42 * g],
        offX: sway * 0.4,
      },
      {
        z: 56 * s,
        rx: 26 * s,
        ry: 18 * s,
        c0: [66 * g, 128 * g, 74 * g],
        c1: [36 * g, 78 * g, 48 * g],
        offX: sway * 0.75,
      },
      {
        z: 75 * s,
        rx: 18 * s,
        ry: 14 * s,
        c0: [84 * g, 148 * g, 86 * g],
        c1: [44 * g, 92 * g, 54 * g],
        offX: sway,
      },
    ];

    for (const tier of tiers) {
      const c = this.S(t.x, t.y, tier.z);
      const cx = c[0] + tier.offX;
      const cy = c[1];

      const lobes = [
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

  private drawRock(r: RockObstacle): void {
    const { ctx } = this;
    const s = this.S(r.x, r.y, 0);
    const rx = r.r * 1.32;
    const ry = r.r * 0.85;
    const t = r.tone;

    this.drawEllipse(r.x + 5, r.y + 5, r.r * 1.12, 'rgba(6, 8, 5, 0.3)');

    // Smooth organic curved boulder silhouette
    ctx.save();
    ctx.translate(s[0], s[1] - r.r * 0.22);
    const grad = ctx.createRadialGradient(-rx * 0.3, -ry * 0.5, rx * 0.1, 0, 0, rx * 1.25);
    grad.addColorStop(0, rgbStr([146 * t, 146 * t, 136 * t]));
    grad.addColorStop(0.6, rgbStr([104 * t, 104 * t, 96 * t]));
    grad.addColorStop(1, rgbStr([62 * t, 62 * t, 58 * t]));

    ctx.beginPath();
    ctx.moveTo(-rx, ry * 0.25);
    ctx.bezierCurveTo(-rx * 1.02, -ry * 0.72, -rx * 0.3, -ry * 1.15, rx * 0.18, -ry * 0.98);
    ctx.bezierCurveTo(rx * 0.78, -ry * 0.85, rx * 1.06, -ry * 0.18, rx * 0.94, ry * 0.32);
    ctx.bezierCurveTo(rx * 0.62, ry * 0.68, -rx * 0.62, ry * 0.72, -rx, ry * 0.25);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Subtle moss tint on top face
    ctx.fillStyle = 'rgba(84, 114, 62, 0.28)';
    ctx.beginPath();
    ctx.ellipse(-rx * 0.15, -ry * 0.48, rx * 0.48, ry * 0.26, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawPickup(k: Pickup, timeSec: number): void {
    const z = 4 + Math.sin(timeSec * 3.1 + k.x) * 2.5;
    this.drawEllipse(k.x, k.y, 13, 'rgba(0,0,0,0.3)');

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
  ): void {
    const { ctx } = this;
    const bob = moving ? Math.abs(Math.sin(phase)) * 2.2 * scale : Math.sin(phase * 0.5) * 0.4;
    const stride = moving ? Math.sin(phase) * 5.2 * scale : 0;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);

    // Smooth ground contact shadow
    this.drawEllipse(x, y, 13 * scale, 'rgba(6, 8, 5, 0.34)');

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

  private drawPlayer(player: PlayerState): void {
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

  private drawEnemy(e: EnemyInstance, _timeSec: number): void {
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

  private drawDust(world: WorldData, timeSec: number): void {
    const { ctx } = this;
    for (const d of world.dust) {
      const x = ((d.x + timeSec * d.vx) % world.config.worldSize + world.config.worldSize) % world.config.worldSize;
      const y = ((d.y + timeSec * d.vy) % world.config.worldSize + world.config.worldSize) % world.config.worldSize;
      const s = this.S(x, y, d.z + Math.sin(timeSec + d.phase) * 8);
      if (s[0] < 0 || s[0] > this.width || s[1] < 0 || s[1] > this.height) continue;
      ctx.fillStyle = `rgba(232, 226, 204, ${d.alpha})`;
      ctx.beginPath();
      ctx.arc(s[0], s[1], 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

import { ENEMY_DEFS } from '../data/enemies';
import { getLevelById } from '../data/levels';
import { WEAPONS } from '../data/weapons';
import type {
  BloodDecal,
  Bullet,
  GameState,
  HudSnapshot,
  LevelConfig,
  Particle,
  PlayerState,
  WorldData,
} from '../types/game';
import type { WeaponInstance } from '../types/weapons';
import type { GameSettings } from '../types/settings';
import { NavField, computeEnemySteering } from './ai';
import { AudioEngine } from './audio';
import { InputManager } from './input';
import { isPointBlocked, resolveObstacleCollisions, rnd } from './math';
import { IsometricRenderer } from './renderer';
import { loadSettings, saveSettings } from './settings';
import { buildWorld } from './world';

export class KazzarGame {
  private renderer: IsometricRenderer;
  private audio: AudioEngine;
  private input: InputManager;
  private onSnapshot: (snap: HudSnapshot) => void;

  private state: GameState = 'INTRO';
  private hasActiveRun = false;
  private level: LevelConfig;
  private world: WorldData;
  private player: PlayerState;

  private bullets: Bullet[] = [];
  private particles: Particle[] = [];
  private blood: BloodDecal[] = [];

  private enemiesTotal = 0;
  private kills = 0;
  private elapsedSeconds = 0;
  private shake = 0;
  private hurtTimer = 0;
  private extractionTimer = 0;
  private sectorCleared = false;
  private stepTimer = 0;
  private growlTimer = 0;
  private fireTickTimer = 0;

  private cameraX = 0;
  private cameraY = 0;
  private menuShift = 0;
  private zoom = 1;
  private targetZoom = 1;
  private lastTimestamp = 0;
  private lastRenderTimestamp = 0;
  private fpsFrames = 0;
  private fpsWindowStart = 0;
  private currentFps = 60;
  private lastUiFpsEmit = 0;
  private rafId = 0;
  private introElapsed = 0;
  private nextPickupId = 1000;
  private settings: GameSettings;
  private navField: NavField;
  private destroyed = false;

  constructor(
    canvas: HTMLCanvasElement,
    onSnapshot: (snap: HudSnapshot) => void,
  ) {
    this.settings = loadSettings();
    this.renderer = new IsometricRenderer(canvas);
    this.renderer.resize(this.settings);
    this.audio = new AudioEngine();
    this.audio.setMuted(this.settings.muted);
    this.onSnapshot = onSnapshot;

    this.level = getLevelById('sector_01');
    this.world = buildWorld(this.level);
    this.navField = new NavField(this.world);
    this.player = this.createPlayer(this.level);
    this.enemiesTotal = this.world.enemies.length;
    this.cameraX = this.level.spawn.x;
    this.cameraY = this.level.spawn.y;

    this.input = new InputManager(canvas, {
      onEscape: () => this.handleEscape(),
      onReload: () => this.reloadActiveWeapon(),
      onToggleMute: () => this.toggleMute(),
      onConfirm: () => {
        if (this.state === 'INTRO') {
          this.enterMenu();
        } else if (this.state === 'VICTORY' || this.state === 'GAMEOVER') {
          this.startNewRun();
        }
      },
      onWeaponSlot: (index) => this.selectWeaponSlot(index),
      onPointerActivate: () => this.audio.unlock(),
      onZoom: (deltaY) => this.adjustZoom(deltaY),
    });

    window.addEventListener('resize', this.handleResize);
  }

  public startLoop(): void {
    this.emitSnapshot();
    const now = performance.now();
    this.lastTimestamp = now;
    this.lastRenderTimestamp = now;
    this.fpsWindowStart = now;
    this.rafId = requestAnimationFrame(this.loop);
  }

  public destroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.input.destroy();
    this.renderer.destroy();
  }

  public skipIntro(): void {
    if (this.state !== 'INTRO') return;
    this.audio.unlock();
    this.audio.play('ui');
    this.enterMenu();
  }

  public enterMenu(): void {
    this.state = 'MENU';
    this.input.clearInputs();
    this.emitSnapshot();
  }

  public startOrResume(): void {
    this.audio.unlock();
    this.audio.play('ui');
    if (this.hasActiveRun && this.state === 'PAUSED') {
      this.state = 'PLAYING';
      this.input.clearInputs();
      this.emitSnapshot();
      return;
    }
    this.startNewRun();
  }

  public startNewRun(): void {
    this.audio.unlock();
    this.level = getLevelById('sector_01');
    this.world = buildWorld(this.level);
    this.navField = new NavField(this.world);
    this.player = this.createPlayer(this.level);
    this.bullets = [];
    this.particles = [];
    this.blood = [];
    this.enemiesTotal = this.world.enemies.length;
    this.kills = 0;
    this.elapsedSeconds = 0;
    this.shake = 0;
    this.hurtTimer = 0;
    this.extractionTimer = 0;
    this.sectorCleared = false;
    this.stepTimer = 0;
    this.growlTimer = 0;
    this.fireTickTimer = 0;
    this.hasActiveRun = true;
    this.cameraX = this.player.x;
    this.cameraY = this.player.y;
    this.state = 'PLAYING';
    this.input.clearInputs();
    this.emitSnapshot();
  }

  public toggleMute(): void {
    this.audio.unlock();
    const muted = this.audio.toggleMute();
    this.updateSettings({ muted });
  }

  public updateSettings(partial: Partial<GameSettings>): void {
    this.settings = { ...this.settings, ...partial };
    saveSettings(this.settings);
    this.audio.setMuted(this.settings.muted);
    this.renderer.resize(this.settings);
    this.emitSnapshot();
  }

  private handleEscape(): void {
    this.audio.unlock();
    if (this.state === 'INTRO') {
      this.skipIntro();
    } else if (this.state === 'PLAYING') {
      this.state = 'PAUSED';
      this.input.clearInputs();
      this.audio.play('ui');
      this.emitSnapshot();
    } else if (this.state === 'PAUSED') {
      this.state = 'PLAYING';
      this.input.clearInputs();
      this.audio.play('ui');
      this.emitSnapshot();
    }
  }

  private createPlayer(level: LevelConfig): PlayerState {
    const weapons: WeaponInstance[] = level.loadout.startingWeapons.map((entry) => ({
      defId: entry.id,
      ammoInMag: WEAPONS[entry.id].magSize,
      reserveAmmo: entry.reserveAmmo,
    }));

    return {
      x: level.spawn.x,
      y: level.spawn.y,
      r: 13,
      hp: 100,
      maxHp: 100,
      stamina: 100,
      maxStamina: 100,
      tired: false,
      sprinting: false,
      ang: 0.8,
      fireCooldown: 0,
      reloadTimer: 0,
      reloadDuration: 1.3,
      muzzleFlash: 0,
      phase: 0,
      moving: false,
      inventory: {
        weapons,
        activeWeaponIndex: 0,
        items:
          level.loadout.startingMedkits > 0
            ? [
                {
                  id: 'medkit',
                  kind: 'medkit',
                  name: 'Kit Médico',
                  quantity: level.loadout.startingMedkits,
                  maxStack: 3,
                },
              ]
            : [],
        maxSlots: 8,
      },
    };
  }

  private getActiveWeapon(): { instance: WeaponInstance; def: (typeof WEAPONS)[keyof typeof WEAPONS] } {
    const inst = this.player.inventory.weapons[this.player.inventory.activeWeaponIndex] ??
      this.player.inventory.weapons[0];
    return {
      instance: inst,
      def: WEAPONS[inst.defId],
    };
  }

  private selectWeaponSlot(index: number): void {
    if (this.state !== 'PLAYING') return;
    if (index < 0 || index >= this.player.inventory.weapons.length) return;
    if (index === this.player.inventory.activeWeaponIndex) return;
    this.player.inventory.activeWeaponIndex = index;
    this.player.reloadTimer = 0;
    this.audio.play('ui');
    this.emitSnapshot();
  }

  private reloadActiveWeapon(): void {
    if (this.state !== 'PLAYING') return;
    const { instance, def } = this.getActiveWeapon();
    if (
      this.player.reloadTimer <= 0 &&
      instance.ammoInMag < def.magSize &&
      instance.reserveAmmo > 0
    ) {
      this.player.reloadDuration = def.reloadTime;
      this.player.reloadTimer = def.reloadTime;
      this.audio.play('reload');
      this.emitSnapshot();
    }
  }

  private handleResize = (): void => {
    this.renderer.resize(this.settings);
  };

  private adjustZoom(deltaY: number): void {
    if (this.state === 'INTRO') return;
    const factor = deltaY > 0 ? 0.9 : 1.1;
    this.targetZoom = Math.max(0.65, Math.min(1.85, this.targetZoom * factor));
  }

  private scheduleNextFrame(): void {
    if (this.destroyed) return;
    if (this.renderer.isSoftwareWebGL()) {
      this.renderer.afterFrame(() => {
        if (!this.destroyed) {
          this.rafId = requestAnimationFrame(this.loop);
        }
      });
    } else {
      this.rafId = requestAnimationFrame(this.loop);
    }
  }

  private loop = (timestamp: number): void => {
    if (this.destroyed) return;

    if (this.settings.fpsCap > 0) {
      const minFrameMs = 1000 / this.settings.fpsCap;
      if (timestamp - this.lastRenderTimestamp < minFrameMs * 0.92) {
        this.rafId = requestAnimationFrame(this.loop);
        return;
      }
    }
    this.lastRenderTimestamp = timestamp;

    const dt = Math.min(0.05, Math.max(0.001, (timestamp - this.lastTimestamp) / 1000));
    this.lastTimestamp = timestamp;
    const timeSec = timestamp / 1000;

    // Measure actual displayed FPS over 500ms windows
    this.fpsFrames++;
    const fpsSpan = timestamp - this.fpsWindowStart;
    if (fpsSpan >= 500) {
      this.currentFps = Math.round((this.fpsFrames * 1000) / fpsSpan);
      this.fpsFrames = 0;
      this.fpsWindowStart = timestamp;
    }

    const menuOpen = this.state === 'MENU' || this.state === 'PAUSED';
    const targetShift = menuOpen ? 105 : 0;
    this.menuShift += (targetShift - this.menuShift) * Math.min(1, dt * 8);
    this.zoom += (this.targetZoom - this.zoom) * Math.min(1, dt * 11);

    if (this.state === 'INTRO') {
      this.introElapsed += dt;
      this.cameraX = this.level.spawn.x + 260 + Math.sin(timeSec * 0.16) * 200;
      this.cameraY = this.level.spawn.y + 220 + Math.cos(timeSec * 0.14) * 160;
      if (this.introElapsed >= 3.4) {
        this.enterMenu();
      }
    } else if (this.state === 'MENU') {
      this.cameraX = this.level.spawn.x + 160 + Math.sin(timeSec * 0.12) * 150 - this.menuShift;
      this.cameraY = this.level.spawn.y + 130 + Math.cos(timeSec * 0.1) * 120 + this.menuShift;
    } else if (this.state === 'PLAYING') {
      this.updatePlaying(dt);
      this.cameraX = this.player.x - this.menuShift;
      this.cameraY = this.player.y + this.menuShift;
    } else if (this.state === 'PAUSED' || this.state === 'VICTORY' || this.state === 'GAMEOVER') {
      this.cameraX = this.player.x - this.menuShift;
      this.cameraY = this.player.y + this.menuShift;
    }

    // Smooth roof transparency when player enters any building
    const playerInRun = this.state === 'PLAYING' || this.state === 'PAUSED';
    for (const b of this.world.buildings) {
      const inside =
        playerInRun &&
        Math.abs(this.player.x - b.x) < b.hw + 2 &&
        Math.abs(this.player.y - b.y) < b.hd + 2;
      const targetAlpha = inside ? 0.05 : 1;
      b.roofAlpha += (targetAlpha - b.roofAlpha) * Math.min(1, dt * 10);
    }

    this.renderer.render({
      state: this.state,
      world: this.world,
      player: this.player,
      bullets: this.bullets,
      particles: this.particles,
      blood: this.blood,
      cameraX: this.cameraX,
      cameraY: this.cameraY,
      shake: this.shake,
      hurtTimer: this.hurtTimer,
      sectorCleared: this.sectorCleared,
      extractionTimer: this.extractionTimer,
      timeSec,
      zoom: this.zoom,
      settings: this.settings,
    });

    if (this.state === 'PLAYING') {
      this.emitSnapshot();
    } else if (this.settings.showFps && timestamp - this.lastUiFpsEmit >= 250) {
      this.lastUiFpsEmit = timestamp;
      this.emitSnapshot();
    }

    this.scheduleNextFrame();
  };

  private updatePlaying(dt: number): void {
    this.elapsedSeconds += dt;
    const p = this.player;
    const move = this.input.getMoveVector();

    p.moving = false;
    if (move.x !== 0 || move.y !== 0) {
      const wx = move.x + 2 * move.y;
      const wy = 2 * move.y - move.x;
      const len = Math.hypot(wx, wy);
      const canSprint = move.sprinting && p.stamina > 0 && !p.tired;
      p.sprinting = canSprint;
      const speed = canSprint ? 285 : 175;
      p.x += (wx / len) * speed * dt;
      p.y += (wy / len) * speed * dt;
      p.moving = true;
      p.phase += dt * (canSprint ? 24 : 16);

      if (canSprint) {
        p.stamina = Math.max(0, p.stamina - 30 * dt);
        if (p.stamina <= 0) p.tired = true;
      }

      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        this.stepTimer = canSprint ? 0.24 : 0.33;
        this.audio.play('step');
      }
    }

    if (!p.sprinting || !p.moving) {
      p.sprinting = false;
      p.stamina = Math.min(p.maxStamina, p.stamina + 16 * dt);
      if (p.tired && p.stamina > 25) p.tired = false;
    }

    resolveObstacleCollisions(
      p,
      this.world.obstacles,
      this.level.worldSize,
      this.world.streamY,
      this.world.streamHalfW,
      this.world.bridges,
    );

    // Ambient smoke from damaged/wrecked vehicles and embers from fires
    if (this.settings.particles) {
      for (const v of this.world.vehicles) {
        if (v.destroyed || v.hp <= v.maxHp * 0.5) {
          v.smokeTimer -= dt;
          if (v.smokeTimer <= 0) {
            v.smokeTimer = v.destroyed ? 0.22 : 0.34;
            this.particles.push({
              x: v.x + rnd(-8, 8),
              y: v.y + rnd(-8, 8),
              z: v.h * 0.85,
              vx: rnd(-10, 10),
              vy: rnd(-8, 8),
              vz: rnd(28, 52),
              life: 0.9,
              maxLife: 0.9,
              size: v.destroyed ? rnd(4.5, 7.5) : rnd(3, 5.2),
              color: v.destroyed ? '#3a3836' : '#6c6c68',
            });
          }
        }
      }
      if (Math.random() < dt * 8) {
        for (const f of this.world.fires) {
          if (Math.random() < 0.45) {
            this.particles.push({
              x: f.x + rnd(-6, 6),
              y: f.y + rnd(-6, 6),
              z: f.z + 10,
              vx: rnd(-14, 14),
              vy: rnd(-14, 14),
              vz: rnd(40, 80),
              life: 0.55,
              maxLife: 0.55,
              size: rnd(1.5, 2.6),
              color: '#ffae42',
            });
          }
        }
      }
    }

    // Fire hazard damage if player walks straight over active flames
    this.fireTickTimer = Math.max(0, this.fireTickTimer - dt);
    if (this.fireTickTimer <= 0) {
      for (const f of this.world.fires) {
        if (Math.hypot(p.x - f.x, p.y - f.y) < f.radius * 0.85) {
          this.fireTickTimer = 0.55;
          this.damagePlayer(7, 4, 0.22);
          break;
        }
      }
    }

    // Aim toward 3D world ground plane under cursor (zoom-aware raycast)
    this.renderer.updateCamera(
      p.x - this.menuShift,
      p.y + this.menuShift,
      this.zoom,
      0,
    );
    const aim = this.renderer.screenToWorldAim(
      this.input.mouse.x,
      this.input.mouse.y,
    );
    p.ang = Math.atan2(aim.y - p.y, aim.x - p.x);

    p.fireCooldown -= dt;
    p.muzzleFlash -= dt;

    const { instance: weaponInst, def: weaponDef } = this.getActiveWeapon();
    if (p.reloadTimer > 0) {
      p.reloadTimer -= dt;
      if (p.reloadTimer <= 0) {
        p.reloadTimer = 0;
        const needed = Math.min(weaponDef.magSize - weaponInst.ammoInMag, weaponInst.reserveAmmo);
        weaponInst.ammoInMag += needed;
        weaponInst.reserveAmmo -= needed;
      }
    }

    if (this.input.mouse.down && p.fireCooldown <= 0 && p.reloadTimer <= 0) {
      if (weaponInst.ammoInMag > 0) {
        weaponInst.ammoInMag--;
        p.fireCooldown = weaponDef.fireInterval;
        p.muzzleFlash = 0.065;
        this.shake = 3.2;
        this.audio.play('shot');

        for (let i = 0; i < weaponDef.pellets; i++) {
          const ang = p.ang + rnd(-weaponDef.spread, weaponDef.spread);
          this.bullets.push({
            x: p.x + Math.cos(ang) * weaponDef.muzzleLength,
            y: p.y + Math.sin(ang) * weaponDef.muzzleLength,
            vx: Math.cos(ang) * weaponDef.bulletSpeed,
            vy: Math.sin(ang) * weaponDef.bulletSpeed,
            life: weaponDef.bulletLife,
            maxLife: weaponDef.bulletLife,
            damage: weaponDef.damage,
            fromEnemy: false,
            color: weaponDef.color,
          });
        }

        for (const e of this.world.enemies) {
          if (Math.hypot(e.x - p.x, e.y - p.y) < weaponDef.noiseRadius) {
            e.alerted = true;
          }
        }
      } else {
        p.fireCooldown = 0.3;
        if (weaponInst.reserveAmmo > 0) {
          this.reloadActiveWeapon();
        } else {
          this.audio.play('empty');
        }
      }
    }

    this.updateBullets(dt);
    this.updateEnemies(dt);
    this.updateParticles(dt);
    this.updatePickups();
    this.updateExtraction(dt);

    this.shake *= 0.86;
    this.hurtTimer = Math.max(0, this.hurtTimer - dt);
  }

  private updateBullets(dt: number): void {
    const p = this.player;
    for (const b of this.bullets) {
      if (b.fromEnemy) {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.life -= dt;
        if (this.tryHitDestructible(b.x, b.y, Math.max(1, Math.round(b.damage * 0.2)))) {
          b.life = 0;
        } else if (isPointBlocked(b.x, b.y, this.world.obstacles)) {
          b.life = 0;
          this.spawnBurst(b.x, b.y, 16, 4, '#d9986a');
        } else if (Math.hypot(b.x - p.x, b.y - p.y) < p.r + 3) {
          b.life = 0;
          this.damagePlayer(b.damage, 6, 0.3);
        }
        continue;
      }

      // Player bullet substeps for crisp hit detection
      for (let s = 0; s < 4 && b.life > 0; s++) {
        b.x += (b.vx * dt) / 4;
        b.y += (b.vy * dt) / 4;
        if (this.tryHitDestructible(b.x, b.y, Math.max(1, Math.round(b.damage * 0.1)))) {
          b.life = 0;
          break;
        }
        if (isPointBlocked(b.x, b.y, this.world.obstacles)) {
          b.life = 0;
          this.spawnBurst(b.x, b.y, 16, 4, '#c9c2a0');
          this.audio.play('tink');
          break;
        }
        for (const e of this.world.enemies) {
          if (e.hp > 0 && Math.hypot(e.x - b.x, e.y - b.y) < e.r + 4) {
            e.hp -= b.damage;
            e.hitFlash = 0.11;
            e.alerted = true;
            e.x += b.vx * 0.01;
            e.y += b.vy * 0.01;
            b.life = 0;
            this.spawnBurst(b.x, b.y, 16, 6, '#a8322a');

            if (e.hp <= 0) {
              this.handleEnemyKilled(e.x, e.y, e.r);
            } else {
              this.audio.play('hit');
            }
            break;
          }
        }
      }
      b.life -= dt;
    }

    this.bullets = this.bullets.filter((b) => b.life > 0);
    this.world.enemies = this.world.enemies.filter((e) => e.hp > 0);
  }

  private tryHitDestructible(bx: number, by: number, chipDmg: number): boolean {
    for (const br of this.world.barrels) {
      if (br.destroyed) continue;
      if (Math.hypot(bx - br.x, by - br.y) <= br.r + 3) {
        br.hp -= chipDmg;
        this.spawnBurst(bx, by, 14, 5, '#e6c268');
        this.audio.play('tink');
        if (br.hp <= 0) {
          br.destroyed = true;
          this.navField.rebuildWalkability(this.world);
          if (br.explosive) {
            this.triggerExplosion(br.x, br.y, 145, 95);
          } else {
            this.spawnBurst(br.x, br.y, 14, 12, '#7d8a92');
          }
        }
        return true;
      }
    }

    for (const v of this.world.vehicles) {
      if (v.destroyed) continue;
      if (Math.abs(bx - v.x) <= v.hw + 2 && Math.abs(by - v.y) <= v.hd + 2) {
        v.hp -= chipDmg;
        this.spawnBurst(bx, by, 16, 5, '#ffd076');
        this.audio.play('tink');
        if (v.hp <= 0) {
          v.destroyed = true;
          this.triggerExplosion(v.x, v.y, 175, 110);
        }
        return true;
      }
    }

    return false;
  }

  private triggerExplosion(x: number, y: number, radius: number, damage: number): void {
    this.audio.play('explosion');
    this.shake = Math.max(this.shake, 13);
    this.spawnBurst(x, y, 16, 26, '#ff9830');
    this.spawnBurst(x, y, 22, 16, '#df4b24');
    this.spawnBurst(x, y, 26, 14, '#44423f');

    for (const e of this.world.enemies) {
      if (e.hp <= 0) continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < radius) {
        const falloff = 1 - (d / radius) * 0.55;
        e.hp -= Math.round(damage * falloff);
        e.hitFlash = 0.16;
        e.alerted = true;
        if (e.hp <= 0) {
          this.handleEnemyKilled(e.x, e.y, e.r);
        }
      }
    }

    const dp = Math.hypot(this.player.x - x, this.player.y - y);
    if (dp < radius * 0.85) {
      const pDmg = Math.round(32 * (1 - (dp / (radius * 0.85)) * 0.6));
      if (pDmg > 0) this.damagePlayer(pDmg, 11, 0.38);
    }

    // Chain-detonate nearby explosive barrels & vehicles
    let destructiblesChanged = false;
    for (const br of this.world.barrels) {
      if (!br.destroyed && br.explosive && Math.hypot(br.x - x, br.y - y) < radius * 0.78) {
        br.destroyed = true;
        destructiblesChanged = true;
        this.triggerExplosion(br.x, br.y, 140, 85);
      }
    }
    for (const v of this.world.vehicles) {
      if (!v.destroyed && Math.hypot(v.x - x, v.y - y) < radius * 0.78) {
        v.destroyed = true;
        destructiblesChanged = true;
        this.triggerExplosion(v.x, v.y, 165, 95);
      }
    }
    if (destructiblesChanged) {
      this.navField.rebuildWalkability(this.world);
    }
  }

  private handleEnemyKilled(ex: number, ey: number, er: number): void {
    this.kills++;
    this.blood.push({
      x: ex,
      y: ey,
      r: er * rnd(1.0, 1.55),
      rot: rnd(0, Math.PI * 2),
    });
    if (this.blood.length > 70) this.blood.shift();
    this.spawnBurst(ex, ey, 20, 14, '#8a2a22');
    this.audio.play('die');
    if (Math.random() < 0.4) {
      this.world.pickups.push({
        id: this.nextPickupId++,
        x: ex,
        y: ey,
        kind: 'ammo',
        amount: 14,
      });
    }
  }

  private updateEnemies(dt: number): void {
    const p = this.player;
    this.growlTimer -= dt;
    this.navField.update(dt, p.x, p.y);

    for (const e of this.world.enemies) {
      const def = ENEMY_DEFS[e.kind];
      const dist = Math.hypot(p.x - e.x, p.y - e.y);

      const steering = computeEnemySteering(
        e,
        dt,
        p,
        this.world,
        this.navField,
        this.growlTimer <= 0,
        () => {
          this.growlTimer = 0.6;
          this.audio.play('growl');
        },
      );

      e.x += Math.cos(steering.moveAngle) * steering.speed * dt;
      e.y += Math.sin(steering.moveAngle) * steering.speed * dt;
      e.ang = steering.aimAngle;
      e.moving = steering.speed > 0;
      e.phase += dt * (steering.speed / 9);

      if (steering.shouldFire) {
        e.fireCooldown -= dt;
        if (e.fireCooldown <= 0) {
          const [minCd, maxCd] = def.fireCooldownRange ?? [1.4, 2.2];
          e.fireCooldown = rnd(minCd, maxCd);
          const ang = e.ang + rnd(-0.08, 0.08);
          const projSpeed = def.projectileSpeed ?? 480;
          this.bullets.push({
            x: e.x + Math.cos(ang) * 20,
            y: e.y + Math.sin(ang) * 20,
            vx: Math.cos(ang) * projSpeed,
            vy: Math.sin(ang) * projSpeed,
            life: 1.4,
            maxLife: 1.4,
            damage: def.projectileDamage ?? 8,
            fromEnemy: true,
            color: '#ff6a4a',
          });
          this.audio.play('efire');
        }
      }

      // Soft separation between enemies
      for (const other of this.world.enemies) {
        if (other === e) continue;
        const ex = e.x - other.x;
        const ey = e.y - other.y;
        const ed = Math.hypot(ex, ey);
        const minSep = e.r + other.r;
        if (ed < minSep && ed > 0.001) {
          e.x += (ex / ed) * (minSep - ed) * 0.5;
          e.y += (ey / ed) * (minSep - ed) * 0.5;
        }
      }

      resolveObstacleCollisions(
        e,
        this.world.obstacles,
        this.level.worldSize,
        this.world.streamY,
        this.world.streamHalfW,
        this.world.bridges,
      );
      e.hitFlash -= dt;
      e.attackCooldown -= dt;

      if (dist < p.r + e.r + 5 && e.attackCooldown <= 0) {
        e.attackCooldown = def.meleeCooldown;
        this.damagePlayer(def.meleeDamage, 7, 0.35);
      }
    }
  }

  private damagePlayer(amount: number, shakeForce: number, hurtFlash: number): void {
    const p = this.player;
    p.hp = Math.max(0, p.hp - amount);
    this.shake = shakeForce;
    this.hurtTimer = hurtFlash;
    this.audio.play('hurt');
    this.spawnBurst(p.x, p.y, 18, 6, '#cf5a3e');
    if (p.hp <= 0) {
      this.finishRun(false);
    }
  }

  private updateParticles(dt: number): void {
    for (const pt of this.particles) {
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.z += pt.vz * dt;
      pt.vz -= 420 * dt;
      if (pt.z < 0) {
        pt.z = 0;
        pt.vz = 0;
        pt.vx *= 0.5;
        pt.vy *= 0.5;
      }
      pt.life -= dt;
    }
    this.particles = this.particles.filter((pt) => pt.life > 0);
  }

  private updatePickups(): void {
    const p = this.player;
    const { instance: weaponInst } = this.getActiveWeapon();
    this.world.pickups = this.world.pickups.filter((k) => {
      if (Math.hypot(k.x - p.x, k.y - p.y) >= 28) return true;
      if (k.kind === 'ammo') {
        weaponInst.reserveAmmo += k.amount;
        this.audio.play('pick');
        return false;
      }
      if (p.hp >= p.maxHp) return true;
      p.hp = Math.min(p.maxHp, p.hp + k.amount);
      this.audio.play('pick');
      return false;
    });
  }

  private updateExtraction(dt: number): void {
    if (!this.sectorCleared && this.world.enemies.length === 0) {
      this.sectorCleared = true;
      this.audio.play('win');
    }

    const dist = Math.hypot(
      this.player.x - this.level.extraction.x,
      this.player.y - this.level.extraction.y,
    );
    if (this.sectorCleared && dist < this.level.extractionRadius) {
      const prevSec = Math.floor(this.extractionTimer);
      this.extractionTimer += dt;
      if (Math.floor(this.extractionTimer) !== prevSec) {
        this.audio.play('tick');
      }
      if (this.extractionTimer >= this.level.extractionDuration) {
        this.finishRun(true);
      }
    } else {
      this.extractionTimer = Math.max(0, this.extractionTimer - dt * 2);
    }
  }

  private finishRun(victory: boolean): void {
    this.state = victory ? 'VICTORY' : 'GAMEOVER';
    this.hasActiveRun = false;
    this.input.clearInputs();
    this.audio.play(victory ? 'win' : 'lose');
    this.emitSnapshot();
  }

  private spawnBurst(x: number, y: number, z: number, count: number, color: string): void {
    for (let i = 0; i < count; i++) {
      const ang = rnd(0, Math.PI * 2);
      const spd = rnd(30, 130);
      const maxLife = rnd(0.3, 0.6);
      this.particles.push({
        x,
        y,
        z,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        vz: rnd(40, 140),
        life: maxLife,
        maxLife,
        size: rnd(1.8, 3.4),
        color,
      });
    }
  }

  private emitSnapshot(): void {
    const { instance: weaponInst, def: weaponDef } = this.getActiveWeapon();
    const medkits =
      this.player.inventory.items.find((it) => it.kind === 'medkit')?.quantity ?? 0;

    this.onSnapshot({
      state: this.state,
      hasActiveRun: this.hasActiveRun,
      levelName: this.level.name,
      sectorCode: this.level.sectorCode,
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      stamina: this.player.stamina,
      maxStamina: this.player.maxStamina,
      weaponName: weaponDef.name,
      ammoInMag: weaponInst.ammoInMag,
      reserveAmmo: weaponInst.reserveAmmo,
      reloading: this.player.reloadTimer > 0,
      reloadProgress:
        this.player.reloadTimer > 0
          ? 1 - this.player.reloadTimer / this.player.reloadDuration
          : 0,
      medkits,
      enemiesRemaining: this.world.enemies.length,
      enemiesTotal: this.enemiesTotal,
      sectorCleared: this.sectorCleared,
      extractionProgress: this.extractionTimer / this.level.extractionDuration,
      elapsedSeconds: this.elapsedSeconds,
      kills: this.kills,
      muted: this.audio.isMuted(),
      currentFps: this.currentFps,
      settings: this.settings,
    });
  }
}

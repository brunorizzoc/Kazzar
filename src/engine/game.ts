import {
  BALANCE_CONFIG,
  computePlayerDerivedStats,
  rollCrateLoot,
  rollEnemySupplyDrop,
  rollFaunaMeatDropCount,
  type PlayerDerivedStats,
} from '../data/balance';
import { ENEMY_DEFS } from '../data/enemies';
import {
  EQUIPMENT_SLOT_LABELS,
  formatEquipmentBonusLabel,
  getItemDef,
  ITEM_CATALOG,
  isValidBackpackItemId,
  type BackpackItemId,
  type ItemCatalogDef,
} from '../data/items';
import {
  BASE_CRAFT_RECIPES,
  BASE_MODE_BALANCE,
  BASE_WEAPON_ECONOMY,
  BASE_MODULE_ORDER,
  BASE_MODULES,
  ITEM_ECONOMY,
  computeRaidCreditsReward,
  createDefaultBaseModeSave,
  createDefaultBaseModules,
  formatModuleEffectLabel,
  getCraftRecipeCost,
  getGeneratorExtractionDuration,
  getInfirmaryMaxHpBonus,
  getInfirmaryPostKiaHpPct,
  getModuleUpgradeCost,
  getRaidBackpackSlotsForLevel,
  getRaidZoneById,
  getRaidHeatLevel,
  getRaidZonesForProgress,
  getStashCapacityForLevel,
  rollRaidCrateLoot,
} from '../data/baseConfig';
import { getLevelById } from '../data/levels';
import { WEAPON_ORDER, WEAPONS } from '../data/weapons';
import type {
  BaseCraftRecipeView,
  BaseModeSaveData,
  BaseModeUiSnapshot,
  BaseModuleId,
  BaseModuleUiView,
  BaseOverlayModal,
  BaseStashItemView,
  BaseStationNode,
  BaseStationUpgradeView,
  BaseStashWeaponView,
  GameModeKind,
  RaidDebriefSummary,
  RaidZoneId,
} from '../types/baseMode';
import type {
  BloodDecal,
  Bullet,
  FaunaKind,
  GameState,
  Grenade,
  HazardZone,
  HudSnapshot,
  LevelConfig,
  MissionObjectiveNode,
  Particle,
  PlayerState,
  RunStats,
  WorldData,
} from '../types/game';
import type { EnemyInstance, EnemyKind } from '../types/enemies';
import type { Pickup } from '../types/game';
import type { EquipmentSlot, EquipmentState } from '../types/inventory';
import type { WeaponId, WeaponInstance } from '../types/weapons';
import type { GameSettings } from '../types/settings';
import type { CampaignSaveData, SavedBackpackItem, SavedCarryover, SavedEquipment } from '../types/save';
import { NavField, computeEnemySteering } from './ai';
import { AudioEngine } from './audio';
import { InputManager } from './input';
import { isOnBridge, isPointBlocked, resolveObstacleCollisions, rnd } from './math';
import { IsometricRenderer, type AimPreviewState } from './renderer';
import {
  exportCampaignSaveJson,
  importCampaignSaveJson,
  loadCampaignSave,
  resetCampaignSave,
  saveCampaignSave,
} from './save';
import { loadSettings, saveSettings } from './settings';
import { getGroundWorldZ, getTerrainHeight, getWalkableSupportOffsetZ } from './terrain';
import { buildWorld } from './world';
import { exitAppFullscreen, requestAppFullscreen } from './fullscreen';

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
  private grenades: Grenade[] = [];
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
  private nextGrenadeId = 1;
  private interactionPrompt = '';
  private searchedCrates = new Set<string>();
  private lastObstacleCount = 0;
  private stats: RunStats = this.createEmptyStats();
  private killStreakCount = 0;
  private killStreakTimer = 0;
  private inLowHpState = false;
  private firstPersonPitch = 0;
  private sniperScoped = false;

  private cameraX = 0;
  private cameraY = 0;
  private cameraLeadX = 0;
  private cameraLeadY = 0;
  private cameraAngle = 0;
  private targetCameraAngle = 0;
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
  private campaignSave: CampaignSaveData;
  private destroyed = false;
  private aimPreview: AimPreviewState = { active: false, length: 0 };
  private touchAimHoldTimer = 0;
  private activeBoss: EnemyInstance | null = null;
  private bossSpawned = false;
  private bossClearTimer = 0;
  private commonEnemiesKilledInSector = 0;
  private hazards: HazardZone[] = [];
  private nextHazardId = 1;
  private nextDynamicEnemyId = 5000;
  private frostSlowTimer = 0;
  private acidTickTimer = 0;
  private playerStealthed = false;
  private playerChilled = false;
  private flashlightOn = true;
  private holdoutStarted = false;
  private holdoutSpawnTimer = 0;
  private sectorTransitioning = false;
  private suppressEndScreen = false;
  private backpackOpen = false;
  private staminaBoostTimer = 0;
  private adrenalineTimer = 0;
  private lastBackpackFullNotify = 0;
  private tutorialStep: 1 | 2 | 3 | 4 = 1;
  private lastTutorialWarnTime = 0;
  private tutorialClearTimer = 0;
  private lastHazardToastTime = 0;
  private lastSnapshot: HudSnapshot | null = null;
  private gameMode: GameModeKind = 'campaign';
  private baseModal: BaseOverlayModal = 'none';
  private activeUpgradeStation: BaseStationUpgradeView | null = null;
  private activeRaidZoneId: RaidZoneId = 'perimetro_rural';
  private raidDebrief: RaidDebriefSummary | null = null;
  private onShowLore?: (
    loreId: string,
    onAdvance: () => void,
    onSecondary?: () => void,
  ) => void;
  private onNotify?: (message: string) => void;
  private onFadeToMenu?: (onBlack: () => void) => void;

  constructor(
    canvas: HTMLCanvasElement,
    onSnapshot: (snap: HudSnapshot) => void,
    onShowLore?: (
      loreId: string,
      onAdvance: () => void,
      onSecondary?: () => void,
    ) => void,
    onNotify?: (message: string) => void,
    onFadeToMenu?: (onBlack: () => void) => void,
  ) {
    this.campaignSave = loadCampaignSave();
    this.settings = this.campaignSave.settings ?? loadSettings();
    saveSettings(this.settings);
    this.renderer = new IsometricRenderer(canvas);
    this.renderer.resize(this.settings);
    this.audio = new AudioEngine();
    this.audio.setMuted(this.settings.muted);
    this.onSnapshot = onSnapshot;
    this.onShowLore = onShowLore;
    this.onNotify = onNotify;
    this.onFadeToMenu = onFadeToMenu;

    this.level = getLevelById(this.campaignSave.currentLevelId);
    this.world = buildWorld(this.level);
    this.lastObstacleCount = this.world.obstacles.length;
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
          this.skipIntro();
        } else if ((this.state === 'VICTORY' && !this.suppressEndScreen) || this.state === 'GAMEOVER') {
          this.startNewRun();
        }
      },

      onWeaponSlot: (index) => this.selectWeaponSlot(index),
      onWeaponCycle: () => this.cycleWeaponSlot(),
      onPointerActivate: () => this.audio.unlock(),
      onZoom: (deltaY) => this.adjustZoom(deltaY),
      onJump: () => {
        if (this.state === 'INTRO') {
          this.skipIntro();
          return;
        }
        this.triggerJump();
      },
      onTogglePerspective: () => this.togglePerspective(),
      onToggleCrouch: () => this.toggleCrouch(),
      onInteract: () => this.handleInteract(),
      onGrenade: () => this.throwGrenade(),
      onRotateMap: (dir) => this.rotateCamera(dir),
      onToggleScope: () => this.toggleSniperScope(),
      onToggleFlashlight: () => this.toggleFlashlight(),
      onToggleBackpack: () => this.toggleBackpack(),
    });

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleOrientationChange);
    window.addEventListener('pointerdown', this.handleFirstGestureUnlock, { once: true, passive: true });
    window.addEventListener('keydown', this.handleFirstGestureUnlock, { once: true, passive: true });
  }

  private handleFirstGestureUnlock = (): void => {
    this.audio.unlock();
  };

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
    if (this.bossClearTimer) {
      window.clearTimeout(this.bossClearTimer);
      this.bossClearTimer = 0;
    }
    if (this.tutorialClearTimer) {
      window.clearTimeout(this.tutorialClearTimer);
      this.tutorialClearTimer = 0;
    }
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleOrientationChange);
    window.removeEventListener('pointerdown', this.handleFirstGestureUnlock);
    window.removeEventListener('keydown', this.handleFirstGestureUnlock);
    this.input.destroy();
    this.audio.destroy();
    this.renderer.destroy();
  }

  public skipIntro(fullscreen = false): void {
    if (this.state !== 'INTRO') return;
    if (fullscreen) {
      requestAppFullscreen();
    } else {
      exitAppFullscreen();
    }
    this.audio.unlock();
    this.audio.play('ui');
    this.enterMenu();
  }

  private syncInputPerspective(): void {
    const uiPaused = this.backpackOpen || this.baseModal !== 'none';
    this.input.setBackpackOpen(uiPaused);
    this.input.setFirstPersonMode(
      this.state === 'PLAYING' && this.renderer.firstPerson && !uiPaused,
    );
  }

  public enterMenu(): void {
    if (this.bossClearTimer) {
      window.clearTimeout(this.bossClearTimer);
      this.bossClearTimer = 0;
    }
    if (this.tutorialClearTimer) {
      window.clearTimeout(this.tutorialClearTimer);
      this.tutorialClearTimer = 0;
    }
    this.sectorTransitioning = false;
    this.suppressEndScreen = false;
    this.backpackOpen = false;
    this.baseModal = 'none';
    this.activeUpgradeStation = null;
    this.raidDebrief = null;
    this.staminaBoostTimer = 0;
    this.adrenalineTimer = 0;
    this.state = 'MENU';
    this.sniperScoped = false;
    this.cameraLeadX = 0;
    this.cameraLeadY = 0;
    this.targetCameraAngle = 0;
    this.targetZoom = 1;
    this.input.clearInputs();
    this.syncInputPerspective();
    this.emitSnapshot();
  }

  public getLastSnapshot(): HudSnapshot | undefined {
    return this.lastSnapshot ?? undefined;
  }

  public startOrResume(): void {
    this.audio.unlock();
    this.audio.play('ui');
    if (this.hasActiveRun && this.state === 'PAUSED') {
      this.state = 'PLAYING';
      this.input.clearInputs();
      this.syncInputPerspective();
      this.emitSnapshot();
      return;
    }
    const savedId = this.campaignSave.currentLevelId;
    if (savedId && savedId !== 'sector_01') {
      this.startFromStage(savedId, true);
      return;
    }
    this.startCampaign(true);
  }

  public startTutorial(): void {
    this.audio.unlock();
    this.audio.play('ui');
    if (!this.campaignSave.tutorialCompleted) {
      this.campaignSave = saveCampaignSave({
        ...this.campaignSave,
        tutorialCompleted: true,
      });
    }
    this.launchSector('tutorial', false);
    this.onNotify?.('Tutorial (1/4): Aproxime-se da cerca e pule com [Espaço]!');
  }

  public startNewRun(): void {
    if (this.gameMode === 'base_raid') {
      this.enterBaseMode();
      return;
    }
    if (
      this.level.isTutorial &&
      (this.state === 'PAUSED' || this.state === 'GAMEOVER' || this.state === 'VICTORY')
    ) {
      this.startTutorial();
      return;
    }
    if (this.state === 'GAMEOVER') {
      this.startFromStage(this.level.id, true);
      return;
    }
    if (this.state === 'PAUSED') {
      this.startFromStage(this.level.id, false);
      return;
    }
    this.startNewCampaign();
  }

  public startNewCampaign(): void {
    this.audio.unlock();
    this.audio.play('ui');
    this.campaignSave = saveCampaignSave({
      ...this.campaignSave,
      currentLevelId: 'sector_01',
      carryover: null,
    });
    this.startCampaign(true);
  }

  public startFromStage(levelId: string, useCarryover = false): void {
    this.audio.unlock();
    this.audio.play('ui');
    if (!this.campaignSave.unlockedLevelIds.includes(levelId)) {
      this.onNotify?.('Conclua a fase anterior para desbloquear este setor.');
      return;
    }
    const targetLevel = getLevelById(levelId);
    const matchingCarryover =
      useCarryover &&
      this.campaignSave.carryover &&
      this.campaignSave.carryover.levelId === targetLevel.id &&
      this.campaignSave.carryover.hp > 0
        ? this.campaignSave.carryover
        : undefined;

    this.launchSector(targetLevel.id, false, matchingCarryover);
    if (targetLevel.id !== 'sector_01' || matchingCarryover) {
      this.onNotify?.(`Retomando ${targetLevel.sectorCode} — ${targetLevel.name}`);
    }
  }

  public resetCampaignProgress(): void {
    this.audio.unlock();
    this.audio.play('ui');
    this.campaignSave = resetCampaignSave();
    if (this.state === 'MENU' && !this.hasActiveRun) {
      this.previewLevelInMenu('sector_01');
    }
    this.emitSnapshot();
    this.onNotify?.('Progresso da campanha zerado.');
  }

  private getBaseModeSave(): BaseModeSaveData {
    return this.campaignSave.baseMode ?? createDefaultBaseModeSave();
  }

  private persistBaseMode(
    mutator: (prev: BaseModeSaveData) => BaseModeSaveData,
  ): BaseModeSaveData {
    const prev = this.getBaseModeSave();
    const cloned: BaseModeSaveData = {
      ...prev,
      modules: { ...(prev.modules ?? createDefaultBaseModules()) },
      stash: prev.stash.map((it) => ({ ...it })),
      weaponStash: prev.weaponStash.map((w) => ({ ...w })),
      loadout: {
        ...prev.loadout,
        equipment: { ...(prev.loadout.equipment ?? {}) },
        backpackItems: prev.loadout.backpackItems.map((it) => ({ ...it })),
        weapons: prev.loadout.weapons.map((w) => ({ ...w })),
      },
      metrics: { ...prev.metrics },
    };
    const next = mutator(cloned);
    this.campaignSave = saveCampaignSave({
      ...this.campaignSave,
      baseMode: {
        ...next,
        updatedAt: new Date().toISOString(),
      },
    });
    return this.campaignSave.baseMode!;
  }

  private addItemToStashList(
    stash: SavedBackpackItem[],
    maxSlots: number,
    itemId: BackpackItemId,
    quantity: number,
  ): { added: number; remaining: number } {
    if (!isValidBackpackItemId(itemId) || quantity <= 0) {
      return { added: 0, remaining: Math.max(0, quantity) };
    }
    const def = getItemDef(itemId);
    let remaining = Math.floor(quantity);
    let added = 0;

    if (def.maxStack > 1) {
      for (const slot of stash) {
        if (slot.id !== def.id) continue;
        if (slot.quantity < def.maxStack) {
          const delta = Math.min(def.maxStack - slot.quantity, remaining);
          slot.quantity += delta;
          added += delta;
          remaining -= delta;
          if (remaining <= 0) break;
        }
      }
    }

    while (remaining > 0 && stash.length < maxSlots) {
      const delta = Math.min(def.maxStack, remaining);
      stash.push({ id: def.id, quantity: delta });
      added += delta;
      remaining -= delta;
    }

    return { added, remaining };
  }

  private syncLiveLoadoutToBaseMode(): void {
    if (this.gameMode !== 'base') return;
    const derived = this.getPlayerDerivedStats();
    const items: SavedBackpackItem[] = [];
    for (const it of this.player.inventory.items) {
      if (!isValidBackpackItemId(it.id) || it.quantity <= 0) continue;
      const def = getItemDef(it.id);
      items.push({
        id: def.id,
        quantity: Math.max(1, Math.min(def.maxStack, Math.floor(it.quantity))),
      });
    }
    const weapons = this.player.inventory.weapons.map((w) => ({
      defId: w.defId,
      ammoInMag: w.ammoInMag,
      reserveAmmo: w.reserveAmmo,
    }));
    const activeWeapon =
      this.player.inventory.weapons[this.player.inventory.activeWeaponIndex]?.defId ??
      this.settings.selectedWeapon;
    this.persistBaseMode((prev) => ({
      ...prev,
      loadout: {
        ...prev.loadout,
        selectedWeapon: activeWeapon,
        hp: Math.max(1, Math.min(derived.maxHp, Math.round(this.player.hp))),
        grenades: Math.max(0, this.player.grenades),
        equipment: this.getSanitizedEquipmentSnapshot(),
        backpackItems: items,
        weapons,
      },
    }));
  }

  private applyBaseLoadoutToPlayer(
    loadout: BaseModeSaveData['loadout'],
    refillReserveInSafeBase: boolean,
  ): void {
    const equipment: EquipmentState = {};
    const slots: EquipmentSlot[] = ['helmet', 'vest', 'gloves', 'boots'];
    for (const slot of slots) {
      const id = loadout.equipment?.[slot];
      if (!isValidBackpackItemId(id)) continue;
      const def = getItemDef(id);
      if (def.equipSlot === slot) {
        equipment[slot] = def.id;
      }
    }
    this.player.inventory.equipment = equipment;
    this.syncPlayerDerivedStats();

    this.player.hp = Math.max(1, Math.min(this.player.maxHp, loadout.hp || this.player.maxHp));
    this.player.stamina = this.player.maxStamina;
    this.player.tired = false;
    this.player.grenades = Math.max(0, loadout.grenades ?? 1);
    const base = this.getBaseModeSave();
    this.player.inventory.maxSlots = getRaidBackpackSlotsForLevel(base.modules?.tacticalRig ?? 1);

    this.player.inventory.weapons = loadout.weapons
      .slice(0, BASE_MODE_BALANCE.raidWeaponSlots)
      .map((saved) => {
        const def = WEAPONS[saved.defId];
        const ammoInMag = Math.min(def.magSize, Math.max(0, saved.ammoInMag));
        const baseReserve = Math.max(0, saved.reserveAmmo);
        return {
          defId: def.id,
          ammoInMag: refillReserveInSafeBase ? def.magSize : ammoInMag,
          reserveAmmo: refillReserveInSafeBase ? Math.max(baseReserve, def.defaultReserve) : baseReserve,
        };
      });
    const selectedIdx = Math.max(
      0,
      this.player.inventory.weapons.findIndex((w) => w.defId === loadout.selectedWeapon),
    );
    this.player.inventory.activeWeaponIndex = Math.max(
      0,
      Math.min(this.player.inventory.weapons.length - 1, selectedIdx),
    );

    this.player.inventory.items = (loadout.backpackItems ?? [])
      .slice(0, this.player.inventory.maxSlots)
      .filter((it) => isValidBackpackItemId(it.id) && it.quantity > 0)
      .map((it) => {
        const def = getItemDef(it.id);
        return {
          id: def.id,
          kind: def.kind,
          name: def.name,
          quantity: Math.max(1, Math.min(def.maxStack, Math.floor(it.quantity))),
          maxStack: def.maxStack,
        };
      });
  }

  public enterBaseMode(): void {
    this.audio.unlock();
    this.audio.play('ui');
    this.raidDebrief = null;
    this.baseModal = 'none';
    this.activeUpgradeStation = null;
    this.gameMode = 'base';
    this.launchSector('base_outpost', false);
    const base = this.getBaseModeSave();
    this.syncBaseStationUpgradeLevels();
    this.applyBaseLoadoutToPlayer(base.loadout, true);
    this.syncLiveLoadoutToBaseMode();
    this.emitSnapshot();
    this.onNotify?.('Aproxime-se das estações e pressione [F] para interagir.');
  }

  public openBaseModal(modal: 'stash' | 'workshop' | 'deploy'): void {
    if (this.gameMode !== 'base' || this.state !== 'PLAYING') return;
    this.audio.unlock();
    this.audio.play('ui');
    this.backpackOpen = false;
    this.sniperScoped = false;
    this.baseModal = modal;
    this.activeUpgradeStation = null;
    this.input.clearInputs();
    this.syncInputPerspective();
    this.emitSnapshot();
  }

  public openBaseUpgradeStation(station: BaseStationNode): void {
    if (this.gameMode !== 'base' || this.state !== 'PLAYING') return;
    this.audio.unlock();
    this.audio.play('ui');
    this.backpackOpen = false;
    this.sniperScoped = false;
    this.baseModal = 'upgrade';
    this.activeUpgradeStation = {
      id: station.id,
      label: station.label,
      moduleIds: [...station.upgradeModules],
      serviceModal: station.serviceModal,
      serviceLabel: station.serviceLabel,
    };
    this.input.clearInputs();
    this.syncInputPerspective();
    this.emitSnapshot();
  }

  private syncBaseStationUpgradeLevels(): void {
    const modules = this.getBaseModeSave().modules ?? createDefaultBaseModules();
    for (const station of this.world.baseStations ?? []) {
      station.upgradeLevel = Math.max(
        1,
        ...station.upgradeModules.map((moduleId) => modules[moduleId] ?? 1),
      );
    }
  }

  public closeBaseModal(): void {
    if (this.baseModal === 'none') return;
    this.baseModal = 'none';
    this.activeUpgradeStation = null;
    this.input.clearInputs();
    this.syncInputPerspective();
    this.audio.play('ui');
    this.emitSnapshot();
  }

  public transferStashToBackpack(stashIndex: number): void {
    if (this.gameMode !== 'base' || this.state !== 'PLAYING') return;
    const base = this.getBaseModeSave();
    const slot = base.stash[stashIndex];
    if (!slot || !isValidBackpackItemId(slot.id)) return;
    const def = getItemDef(slot.id);

    const { added } = this.addItemToBackpack(def.id, 1, true);
    if (added <= 0) {
      this.audio.play('ui');
      this.onNotify?.('Mochila de incursão cheia ou equipamento duplicado!');
      return;
    }

    this.persistBaseMode((prev) => {
      const target = prev.stash[stashIndex];
      if (target) {
        target.quantity -= 1;
        if (target.quantity <= 0) {
          prev.stash.splice(stashIndex, 1);
        }
      }
      return prev;
    });
    this.syncLiveLoadoutToBaseMode();
    this.audio.play('pick');
    this.onNotify?.(`Movido para mochila: ${def.name}`);
    this.emitSnapshot();
  }

  public transferBackpackToStash(bagIndex: number, fullStack = false): void {
    if (this.gameMode !== 'base' || this.state !== 'PLAYING') return;
    const item = this.player.inventory.items[bagIndex];
    if (!item || !isValidBackpackItemId(item.id)) return;
    const def = getItemDef(item.id);
    const base = this.getBaseModeSave();
    const moveQty = fullStack ? Math.max(1, item.quantity) : 1;

    let addedCount = 0;
    this.persistBaseMode((prev) => {
      const res = this.addItemToStashList(prev.stash, prev.stashMaxSlots, def.id, moveQty);
      addedCount = res.added;
      return prev;
    });

    if (addedCount <= 0) {
      this.audio.play('ui');
      this.onNotify?.(`Cofre lotado (${base.stash.length}/${base.stashMaxSlots} slots)!`);
      return;
    }

    item.quantity -= addedCount;
    if (item.quantity <= 0) {
      this.player.inventory.items.splice(bagIndex, 1);
    }
    this.syncLiveLoadoutToBaseMode();
    this.audio.play('pick');
    this.onNotify?.(
      addedCount > 1
        ? `Guardado no Cofre: ${addedCount}× ${def.name}`
        : `Guardado no Cofre: ${def.name}`,
    );
    this.emitSnapshot();
  }

  public transferAllBackpackToStash(): void {
    if (this.gameMode !== 'base' || this.state !== 'PLAYING') return;
    if (this.player.inventory.items.length === 0) return;

    let movedTotal = 0;
    let remainingTotal = 0;
    const nextBag: typeof this.player.inventory.items = [];

    this.persistBaseMode((prev) => {
      for (const item of this.player.inventory.items) {
        if (!isValidBackpackItemId(item.id) || item.quantity <= 0) continue;
        const def = getItemDef(item.id);
        const res = this.addItemToStashList(prev.stash, prev.stashMaxSlots, def.id, item.quantity);
        movedTotal += res.added;
        if (res.remaining > 0) {
          remainingTotal += res.remaining;
          nextBag.push({
            ...item,
            quantity: res.remaining,
          });
        }
      }
      return prev;
    });

    if (movedTotal <= 0) {
      this.audio.play('ui');
      this.onNotify?.('Cofre lotado! Libere espaço ou guarde itens específicos.');
      return;
    }

    this.player.inventory.items = nextBag;
    this.syncLiveLoadoutToBaseMode();
    this.audio.play('pick');
    this.onNotify?.(
      remainingTotal > 0
        ? `Descarregados ${movedTotal} item(ns) no Cofre (${remainingTotal} sem espaço na mochila).`
        : `Mochila descarregada: ${movedTotal} item(ns) guardados no Cofre!`,
    );
    this.emitSnapshot();
  }

  public equipFromStash(stashIndex: number): void {
    if (this.gameMode !== 'base' || this.state !== 'PLAYING') return;
    const base = this.getBaseModeSave();
    const slot = base.stash[stashIndex];
    if (!slot || !isValidBackpackItemId(slot.id)) return;
    const def = getItemDef(slot.id);
    if (!def.equipSlot) {
      this.transferStashToBackpack(stashIndex);
      return;
    }

    const eqSlot = def.equipSlot;
    const prevEquippedId = this.player.inventory.equipment[eqSlot];

    this.persistBaseMode((prev) => {
      const entry = prev.stash[stashIndex];
      if (!entry) return prev;
      entry.quantity -= 1;
      if (entry.quantity <= 0) {
        prev.stash.splice(stashIndex, 1);
      }
      if (prevEquippedId && isValidBackpackItemId(prevEquippedId)) {
        this.addItemToStashList(prev.stash, prev.stashMaxSlots, prevEquippedId, 1);
      }
      return prev;
    });

    this.player.inventory.equipment[eqSlot] = def.id;
    this.syncPlayerDerivedStats();
    this.syncLiveLoadoutToBaseMode();
    this.audio.play('pick');
    this.onNotify?.(`Equipado direto do Cofre: ${def.name}`);
    this.emitSnapshot();
  }

  public storeEquippedToStash(slot: EquipmentSlot): void {
    if (this.gameMode !== 'base' || this.state !== 'PLAYING') return;
    const equippedId = this.player.inventory.equipment[slot];
    if (!equippedId || !isValidBackpackItemId(equippedId)) return;
    const def = getItemDef(equippedId);
    const base = this.getBaseModeSave();

    let addedCount = 0;
    this.persistBaseMode((prev) => {
      const res = this.addItemToStashList(prev.stash, prev.stashMaxSlots, def.id, 1);
      addedCount = res.added;
      return prev;
    });

    if (addedCount <= 0) {
      this.audio.play('ui');
      this.onNotify?.(`Cofre lotado (${base.stash.length}/${base.stashMaxSlots})!`);
      return;
    }

    delete this.player.inventory.equipment[slot];
    this.syncPlayerDerivedStats();
    this.syncLiveLoadoutToBaseMode();
    this.audio.play('ui');
    this.onNotify?.(`Guardado no Cofre: ${def.name}`);
    this.emitSnapshot();
  }

  public selectBasePrimaryWeapon(weaponId: WeaponId): void {
    const targetIdx = this.player.inventory.weapons.findIndex((weapon) => weapon.defId === weaponId);
    if (this.gameMode !== 'base' || targetIdx < 0) return;
    this.audio.unlock();
    this.audio.play('ui');
    this.settings = { ...this.settings, selectedWeapon: weaponId };
    saveSettings(this.settings);
    this.campaignSave = saveCampaignSave({
      ...this.campaignSave,
      settings: this.settings,
    });
    if (this.gameMode === 'base') {
      this.player.inventory.activeWeaponIndex = targetIdx;
      this.player.reloadTimer = 0;
      if (weaponId !== 'sniper_tatica') {
        this.sniperScoped = false;
      }
      this.audio.cancelReload();
      this.syncLiveLoadoutToBaseMode();
      this.onNotify?.(`Arma principal definida: ${WEAPONS[weaponId].name}`);
      this.emitSnapshot();
    }
  }

  public equipBaseWeaponFromStash(stashIndex: number, loadoutIndex: number): void {
    if (
      this.gameMode !== 'base' ||
      this.state !== 'PLAYING' ||
      loadoutIndex < 0 ||
      loadoutIndex >= BASE_MODE_BALANCE.raidWeaponSlots
    ) {
      return;
    }
    const base = this.getBaseModeSave();
    const weapon = base.weaponStash[stashIndex];
    if (!weapon) return;

    this.persistBaseMode((prev) => {
      const [stored] = prev.weaponStash.splice(stashIndex, 1);
      if (!stored) return prev;
      const previous = prev.loadout.weapons[loadoutIndex];
      if (previous) prev.weaponStash.push(previous);
      if (loadoutIndex < prev.loadout.weapons.length) {
        prev.loadout.weapons[loadoutIndex] = stored;
      } else {
        prev.loadout.weapons.push(stored);
      }
      prev.loadout.selectedWeapon = stored.defId;
      return prev;
    });

    const saved = this.getBaseModeSave();
    this.player.inventory.weapons = saved.loadout.weapons.map((w) => ({ ...w }));
    this.player.inventory.activeWeaponIndex = Math.min(
      loadoutIndex,
      this.player.inventory.weapons.length - 1,
    );
    this.player.reloadTimer = 0;
    this.audio.cancelReload();
    this.sniperScoped = false;
    this.audio.play('pick');
    this.onNotify?.(`${WEAPONS[weapon.defId].name} preparada para a incursão.`);
    this.emitSnapshot();
  }

  public storeBaseWeaponToStash(loadoutIndex: number): void {
    if (this.gameMode !== 'base' || this.state !== 'PLAYING') return;
    if (this.player.inventory.weapons.length <= 1) {
      this.audio.play('ui');
      this.onNotify?.('Mantenha ao menos uma arma no Loadout de Saída.');
      return;
    }
    if (this.getBaseModeSave().weaponStash.length >= BASE_MODE_BALANCE.weaponStashSlots) {
      this.audio.play('ui');
      this.onNotify?.(`Rack de armas cheio (${BASE_MODE_BALANCE.weaponStashSlots} espaços).`);
      return;
    }
    const weapon = this.player.inventory.weapons[loadoutIndex];
    if (!weapon) return;

    this.player.inventory.weapons.splice(loadoutIndex, 1);
    if (loadoutIndex < this.player.inventory.activeWeaponIndex) {
      this.player.inventory.activeWeaponIndex--;
    } else if (loadoutIndex === this.player.inventory.activeWeaponIndex) {
      this.player.inventory.activeWeaponIndex = Math.min(
        loadoutIndex,
        this.player.inventory.weapons.length - 1,
      );
    }
    const active = this.player.inventory.weapons[this.player.inventory.activeWeaponIndex];
    this.persistBaseMode((prev) => ({
      ...prev,
      weaponStash: [...prev.weaponStash, weapon],
      loadout: {
        ...prev.loadout,
        selectedWeapon: active?.defId ?? 'pistola_k9',
        weapons: this.player.inventory.weapons.map((w) => ({ ...w })),
      },
    }));
    this.player.reloadTimer = 0;
    this.audio.cancelReload();
    this.sniperScoped = false;
    this.audio.play('pick');
    this.onNotify?.(`${WEAPONS[weapon.defId].name} guardada no rack do Cofre.`);
    this.emitSnapshot();
  }

  public sellBaseWeaponFromStash(stashIndex: number): void {
    if (this.gameMode !== 'base' || this.state !== 'PLAYING') return;
    const weapon = this.getBaseModeSave().weaponStash[stashIndex];
    if (!weapon) return;
    const { sellCredits } = BASE_WEAPON_ECONOMY[weapon.defId];

    this.persistBaseMode((prev) => {
      const [sold] = prev.weaponStash.splice(stashIndex, 1);
      if (!sold) return prev;
      prev.credits += sellCredits;
      return prev;
    });

    this.audio.play('pick');
    this.onNotify?.(
      `Vendida: ${WEAPONS[weapon.defId].name} (+K$ ${sellCredits}). Munição não reembolsada.`,
    );
    this.emitSnapshot();
  }

  public dismantleBaseWeaponFromStash(stashIndex: number): void {
    if (this.gameMode !== 'base' || this.state !== 'PLAYING') return;
    const base = this.getBaseModeSave();
    const weapon = base.weaponStash[stashIndex];
    if (!weapon) return;
    const { scrapYield } = BASE_WEAPON_ECONOMY[weapon.defId];
    const simStash = base.stash.map((item) => ({ ...item }));
    if (!this.canFitInStashList(simStash, base.stashMaxSlots, 'sucata', scrapYield)) {
      this.audio.play('ui');
      this.onNotify?.('Cofre sem espaço livre para armazenar a Sucata gerada!');
      return;
    }

    this.persistBaseMode((prev) => {
      const [dismantled] = prev.weaponStash.splice(stashIndex, 1);
      if (!dismantled) return prev;
      this.addItemToStashList(prev.stash, prev.stashMaxSlots, 'sucata', scrapYield);
      return prev;
    });

    this.audio.play('pick');
    this.onNotify?.(
      `Desmontada: ${WEAPONS[weapon.defId].name} (+${scrapYield} Sucata). Munição não recuperável.`,
    );
    this.emitSnapshot();
  }

  public healAtBaseInfirmary(): void {
    if (this.gameMode !== 'base' || this.state !== 'PLAYING') return;
    this.syncPlayerDerivedStats();
    this.player.hp = this.player.maxHp;
    this.player.stamina = this.player.maxStamina;
    this.player.tired = false;
    this.inLowHpState = false;
    this.syncLiveLoadoutToBaseMode();
    this.spawnBurst(this.player.x, this.player.y, 18, 16, '#4ade80');
    this.audio.play('pick_med');
    this.onNotify?.('Enfermaria: Vida e fôlego restaurados para a próxima incursão!');
    this.emitSnapshot();
  }

  private getAvailableBaseScrap(): { inStash: number; inBag: number; total: number } {
    const base = this.getBaseModeSave();
    const inStash = base.stash.reduce(
      (sum, it) => (it.id === 'sucata' ? sum + Math.max(0, it.quantity) : sum),
      0,
    );
    const inBag = this.player.inventory.items.reduce(
      (sum, it) => (it.id === 'sucata' ? sum + Math.max(0, it.quantity) : sum),
      0,
    );
    return { inStash, inBag, total: inStash + inBag };
  }

  private consumeBaseScrapFromPools(
    stash: SavedBackpackItem[],
    amount: number,
  ): { consumedFromBag: boolean } {
    let remaining = Math.max(0, Math.floor(amount));
    if (remaining <= 0) return { consumedFromBag: false };

    for (let i = stash.length - 1; i >= 0 && remaining > 0; i--) {
      if (stash[i].id !== 'sucata') continue;
      const take = Math.min(stash[i].quantity, remaining);
      stash[i].quantity -= take;
      remaining -= take;
      if (stash[i].quantity <= 0) {
        stash.splice(i, 1);
      }
    }

    let consumedFromBag = false;
    if (remaining > 0) {
      for (let i = this.player.inventory.items.length - 1; i >= 0 && remaining > 0; i--) {
        const it = this.player.inventory.items[i];
        if (it.id !== 'sucata') continue;
        const take = Math.min(it.quantity, remaining);
        it.quantity -= take;
        remaining -= take;
        consumedFromBag = true;
        if (it.quantity <= 0) {
          this.player.inventory.items.splice(i, 1);
        }
      }
    }
    return { consumedFromBag };
  }

  private canFitInStashList(
    stash: SavedBackpackItem[],
    maxSlots: number,
    itemId: BackpackItemId,
    quantity: number,
  ): boolean {
    const clone = stash.map((it) => ({ ...it }));
    const res = this.addItemToStashList(clone, maxSlots, itemId, quantity);
    return res.remaining === 0 && res.added >= quantity;
  }

  public upgradeBaseModule(moduleId: BaseModuleId): void {
    if (this.gameMode !== 'base' || this.state !== 'PLAYING') return;
    const def = BASE_MODULES[moduleId];
    if (!def) return;
    const base = this.getBaseModeSave();
    const currentLvl = base.modules?.[moduleId] ?? 1;
    if (currentLvl >= def.maxLevel) {
      this.audio.play('ui');
      this.onNotify?.(`${def.name} já está no nível máximo!`);
      return;
    }

    const { creditsCost, scrapCost } = getModuleUpgradeCost(moduleId, currentLvl);
    const scrap = this.getAvailableBaseScrap();
    if (base.credits < creditsCost || scrap.total < scrapCost) {
      this.audio.play('ui');
      this.onNotify?.(
        `Recursos insuficientes para ${def.name}: precisa de K$ ${creditsCost} e ${scrapCost} Sucata.`,
      );
      return;
    }

    const prevMaxHp = this.player.maxHp;
    const nextLvl = currentLvl + 1;
    let bagChanged = false;

    this.persistBaseMode((prev) => {
      prev.credits = Math.max(0, prev.credits - creditsCost);
      const { consumedFromBag } = this.consumeBaseScrapFromPools(prev.stash, scrapCost);
      bagChanged = consumedFromBag;
      prev.modules = {
        ...(prev.modules ?? createDefaultBaseModules()),
        [moduleId]: nextLvl,
      };
      if (moduleId === 'stash') {
        prev.stashMaxSlots = getStashCapacityForLevel(nextLvl);
      }
      return prev;
    });
    this.syncBaseStationUpgradeLevels();

    if (moduleId === 'tacticalRig') {
      this.player.inventory.maxSlots = getRaidBackpackSlotsForLevel(nextLvl);
      bagChanged = true;
    }
    if (moduleId === 'infirmary') {
      this.syncPlayerDerivedStats();
      const gainedHp = Math.max(0, this.player.maxHp - prevMaxHp);
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + gainedHp);
      bagChanged = true;
    }
    if (bagChanged) {
      this.syncLiveLoadoutToBaseMode();
    }

    this.spawnBurst(this.player.x, this.player.y, 20, 20, def.accentColor);
    this.audio.play('win');
    this.onNotify?.(
      `${def.name} evoluído para Nível ${nextLvl} (${formatModuleEffectLabel(moduleId, nextLvl)})!`,
    );
    this.emitSnapshot();
  }

  public craftBaseItem(recipeId: string): void {
    if (this.gameMode !== 'base' || this.state !== 'PLAYING') return;
    const recipe = BASE_CRAFT_RECIPES.find((r) => r.id === recipeId);
    if (!recipe) return;

    const base = this.getBaseModeSave();
    const workshopLvl = base.modules?.workshop ?? 1;
    if (workshopLvl < recipe.requiredWorkshopLevel) {
      this.audio.play('ui');
      this.onNotify?.(
        `Requer Oficina & Armeiro Nível ${recipe.requiredWorkshopLevel} para fabricar ${recipe.name}.`,
      );
      return;
    }

    const { creditsCost, scrapCost } = getCraftRecipeCost(recipe, workshopLvl);
    const scrap = this.getAvailableBaseScrap();
    if (base.credits < creditsCost || scrap.total < scrapCost) {
      this.audio.play('ui');
      this.onNotify?.(
        `Recursos insuficientes: precisa de K$ ${creditsCost}${scrapCost > 0 ? ` e ${scrapCost} Sucata` : ''}.`,
      );
      return;
    }

    if (recipe.targetItemId === 'grenade') {
      if (this.player.grenades >= 9) {
        this.audio.play('ui');
        this.onNotify?.('Cinto de granadas cheio (9/9)!');
        return;
      }
      this.persistBaseMode((prev) => {
        prev.credits = Math.max(0, prev.credits - creditsCost);
        this.consumeBaseScrapFromPools(prev.stash, scrapCost);
        return prev;
      });
      this.player.grenades = Math.min(9, this.player.grenades + recipe.amount);
      this.syncLiveLoadoutToBaseMode();
      this.audio.play('pick');
      this.onNotify?.(`Fabricado na Oficina: +${recipe.amount} Granada de Fragmentação!`);
      this.emitSnapshot();
      return;
    }

    const targetId = recipe.targetItemId;
    const testStash = base.stash.map((it) => ({ ...it }));
    // Simulate scrap removal from stash first so slot freed by scrap counts as open space
    let simRemain = scrapCost;
    for (let i = testStash.length - 1; i >= 0 && simRemain > 0; i--) {
      if (testStash[i].id !== 'sucata') continue;
      const take = Math.min(testStash[i].quantity, simRemain);
      testStash[i].quantity -= take;
      simRemain -= take;
      if (testStash[i].quantity <= 0) testStash.splice(i, 1);
    }

    if (!this.canFitInStashList(testStash, base.stashMaxSlots, targetId, recipe.amount)) {
      this.audio.play('ui');
      this.onNotify?.('Cofre sem espaço livre para guardar o item fabricado!');
      return;
    }

    let bagChanged = false;
    this.persistBaseMode((prev) => {
      prev.credits = Math.max(0, prev.credits - creditsCost);
      const { consumedFromBag } = this.consumeBaseScrapFromPools(prev.stash, scrapCost);
      bagChanged = consumedFromBag;
      this.addItemToStashList(prev.stash, prev.stashMaxSlots, targetId, recipe.amount);
      return prev;
    });
    if (bagChanged) {
      this.syncLiveLoadoutToBaseMode();
    }

    this.audio.play('pick');
    this.onNotify?.(`Fabricado e guardado no Cofre: ${recipe.name}!`);
    this.emitSnapshot();
  }

  public sellStashItem(stashIndex: number, sellAll = false): void {
    if (this.gameMode !== 'base' || this.state !== 'PLAYING') return;
    const base = this.getBaseModeSave();
    const slot = base.stash[stashIndex];
    if (!slot || !isValidBackpackItemId(slot.id)) return;
    const def = getItemDef(slot.id);
    const econ = ITEM_ECONOMY[def.id];
    const qty = sellAll ? Math.max(1, slot.quantity) : 1;
    const creditsEarned = Math.max(1, econ.sellCredits * qty);

    this.persistBaseMode((prev) => {
      const target = prev.stash[stashIndex];
      if (!target) return prev;
      const actualQty = sellAll ? Math.max(1, target.quantity) : 1;
      target.quantity -= actualQty;
      if (target.quantity <= 0) {
        prev.stash.splice(stashIndex, 1);
      }
      prev.credits += Math.max(1, econ.sellCredits * actualQty);
      return prev;
    });

    this.audio.play('pick');
    this.onNotify?.(`Vendido: ${qty}× ${def.name} (+K$ ${creditsEarned})`);
    this.emitSnapshot();
  }

  public dismantleStashItem(stashIndex: number, dismantleAll = false): void {
    if (this.gameMode !== 'base' || this.state !== 'PLAYING') return;
    const base = this.getBaseModeSave();
    const slot = base.stash[stashIndex];
    if (!slot || !isValidBackpackItemId(slot.id)) return;
    const def = getItemDef(slot.id);
    const econ = ITEM_ECONOMY[def.id];
    if (econ.scrapYield <= 0) {
      this.audio.play('ui');
      this.onNotify?.(`${def.name} não pode ser desmontado em Sucata.`);
      return;
    }

    const qty = dismantleAll ? Math.max(1, slot.quantity) : 1;
    const scrapYield = econ.scrapYield * qty;

    // Simulate removal + scrap insertion so we never lose yield to a full stash
    const simStash = base.stash.map((it) => ({ ...it }));
    const simTarget = simStash[stashIndex];
    if (!simTarget) return;
    simTarget.quantity -= qty;
    if (simTarget.quantity <= 0) simStash.splice(stashIndex, 1);
    if (!this.canFitInStashList(simStash, base.stashMaxSlots, 'sucata', scrapYield)) {
      this.audio.play('ui');
      this.onNotify?.('Cofre sem espaço livre para armazenar a Sucata gerada!');
      return;
    }

    this.persistBaseMode((prev) => {
      const target = prev.stash[stashIndex];
      if (!target) return prev;
      target.quantity -= qty;
      if (target.quantity <= 0) {
        prev.stash.splice(stashIndex, 1);
      }
      this.addItemToStashList(prev.stash, prev.stashMaxSlots, 'sucata', scrapYield);
      return prev;
    });

    this.audio.play('pick');
    this.onNotify?.(`Desmontado: ${qty}× ${def.name} (+${scrapYield} Sucata no Cofre)`);
    this.emitSnapshot();
  }

  public launchBaseRaid(zoneId: RaidZoneId): void {
    const baseSave = this.getBaseModeSave();
    const zone = getRaidZonesForProgress(baseSave.metrics, baseSave.modules).find(
      (candidate) => candidate.id === zoneId,
    );
    if (!zone?.unlocked || !zone.levelId) {
      this.audio.play('ui');
      this.onNotify?.(zone?.unlockHint ?? 'Essa zona ainda está bloqueada.');
      return;
    }
    this.audio.unlock();
    this.audio.play('ui');
    if (this.gameMode === 'base') {
      this.syncLiveLoadoutToBaseMode();
    }
    if (this.getBaseModeSave().loadout.weapons.length === 0) {
      this.audio.play('ui');
      this.onNotify?.('Prepare ao menos uma arma no Loadout antes de iniciar a incursão.');
      return;
    }
    const base = this.persistBaseMode((prev) => ({
      ...prev,
      metrics: {
        ...prev.metrics,
        runsStarted: prev.metrics.runsStarted + 1,
      },
    }));
    this.activeRaidZoneId = zone.id;
    this.baseModal = 'none';
    this.activeUpgradeStation = null;
    this.raidDebrief = null;
    this.gameMode = 'base_raid';
    const heatLevel =
      zone.id === 'perimetro_rural'
        ? getRaidHeatLevel(baseSave.metrics.runsExtracted)
        : 0;
    this.launchSector(zone.levelId, false, undefined, heatLevel);
    this.level = {
      ...this.level,
      extractionDuration: getGeneratorExtractionDuration(
        zone.extractionSeconds,
        base.modules?.generator ?? 1,
      ),
    };
    this.applyBaseLoadoutToPlayer(base.loadout, false);
    this.sectorCleared = true;
    this.emitSnapshot();
    this.onNotify?.(
      `Incursão em ${zone.name}: colete sucatas/itens e extraia com vida no ponto verde!`,
    );
  }

  public exportCampaignSave(): string {
    return exportCampaignSaveJson(this.campaignSave);
  }

  public importCampaignSave(jsonText: string): boolean {
    try {
      this.campaignSave = importCampaignSaveJson(jsonText);
      if (this.campaignSave.settings) {
        this.settings = this.campaignSave.settings;
        saveSettings(this.settings);
        this.audio.setMuted(this.settings.muted);
        this.renderer.resize(this.settings);
      }
      if (this.state === 'MENU' && !this.hasActiveRun) {
        this.previewLevelInMenu(this.campaignSave.currentLevelId);
      }
      this.emitSnapshot();
      const lvl = getLevelById(this.campaignSave.currentLevelId);
      this.onNotify?.(`Save importado! Parou no ${lvl.sectorCode}.`);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Arquivo de save inválido.';
      this.onNotify?.(msg);
      return false;
    }
  }

  private previewLevelInMenu(levelId: string): void {
    this.level = getLevelById(levelId);
    this.world = buildWorld(this.level);
    this.lastObstacleCount = this.world.obstacles.length;
    this.navField = new NavField(this.world);
    this.player = this.createPlayer(this.level);
    this.enemiesTotal = this.world.enemies.length;
    this.cameraX = this.level.spawn.x;
    this.cameraY = this.level.spawn.y;
  }

  public startCampaign(fromBeginning = true): void {
    this.audio.unlock();
    if (fromBeginning && this.onShowLore) {
      this.hasActiveRun = false;
      this.state = 'MENU';
      this.emitSnapshot();
      this.onShowLore(
        'prologue_sector_01',
        () => this.launchSector('sector_01', false),
        () => this.enterMenu(),
      );
    } else {
      this.launchSector('sector_01', false);
    }
  }

  private getSanitizedEquipmentSnapshot(): SavedEquipment {
    const eq: SavedEquipment = {};
    const slots: EquipmentSlot[] = ['helmet', 'vest', 'gloves', 'boots'];
    for (const slot of slots) {
      const id = this.player.inventory.equipment[slot];
      if (!isValidBackpackItemId(id)) continue;
      const def = getItemDef(id);
      if (def.equipSlot === slot) {
        eq[slot] = def.id;
      }
    }
    return eq;
  }

  private createCarryoverSnapshot(
    levelId: string,
    hp: number,
    grenades: number,
    weaponsOverride?: WeaponInstance[],
  ): SavedCarryover {
    const items: SavedBackpackItem[] = [];
    for (const it of this.player.inventory.items) {
      if (!isValidBackpackItemId(it.id) || it.quantity <= 0) continue;
      const def = getItemDef(it.id);
      items.push({
        id: def.id,
        quantity: Math.max(1, Math.min(def.maxStack, Math.floor(it.quantity))),
      });
    }
    const medkits = items.reduce((sum, it) => (it.id === 'medkit' ? sum + it.quantity : sum), 0);
    const derived = this.getPlayerDerivedStats();
    const weapons = (weaponsOverride ?? this.player.inventory.weapons).map((w) => ({
      defId: w.defId,
      ammoInMag: w.ammoInMag,
      reserveAmmo: w.reserveAmmo,
    }));
    return {
      levelId,
      hp: Math.max(1, Math.min(derived.maxHp, hp)),
      grenades: Math.max(0, grenades),
      medkits,
      maxSlots: this.player.inventory.maxSlots || BALANCE_CONFIG.backpack.defaultMaxSlots,
      items,
      equipment: this.getSanitizedEquipmentSnapshot(),
      weapons,
      activeWeaponIndex: this.player.inventory.activeWeaponIndex,
    };
  }

  private applyCarryoverToPlayer(carryover: SavedCarryover): void {
    const equipment: EquipmentState = {};
    if (carryover.equipment) {
      const slots: EquipmentSlot[] = ['helmet', 'vest', 'gloves', 'boots'];
      for (const slot of slots) {
        const id = carryover.equipment[slot];
        if (!isValidBackpackItemId(id)) continue;
        const def = getItemDef(id);
        if (def.equipSlot === slot) {
          equipment[slot] = def.id;
        }
      }
    }
    this.player.inventory.equipment = equipment;
    this.syncPlayerDerivedStats();

    this.player.hp = Math.max(1, Math.min(this.player.maxHp, carryover.hp));
    this.player.stamina = this.player.maxStamina;
    this.player.grenades = Math.max(0, carryover.grenades);
    this.player.inventory.weapons = carryover.weapons.map((w) => ({
      defId: w.defId,
      ammoInMag: w.ammoInMag,
      reserveAmmo: w.reserveAmmo,
    }));
    this.player.inventory.activeWeaponIndex = Math.max(
      0,
      Math.min(this.player.inventory.weapons.length - 1, carryover.activeWeaponIndex),
    );
    const maxSlots = Math.max(
      BALANCE_CONFIG.backpack.defaultMaxSlots,
      Math.min(
        BALANCE_CONFIG.backpack.maxUpgradeableSlots,
        carryover.maxSlots ?? BALANCE_CONFIG.backpack.defaultMaxSlots,
      ),
    );
    this.player.inventory.maxSlots = maxSlots;

    if (Array.isArray(carryover.items)) {
      this.player.inventory.items = carryover.items
        .slice(0, maxSlots)
        .filter((it) => isValidBackpackItemId(it.id) && it.quantity > 0)
        .map((it) => {
          const def = getItemDef(it.id);
          return {
            id: def.id,
            kind: def.kind,
            name: def.name,
            quantity: Math.max(1, Math.min(def.maxStack, Math.floor(it.quantity))),
            maxStack: def.maxStack,
          };
        });
    } else {
      const def = ITEM_CATALOG.medkit;
      this.player.inventory.items =
        carryover.medkits > 0
          ? [
              {
                id: def.id,
                kind: def.kind,
                name: def.name,
                quantity: Math.min(def.maxStack, carryover.medkits),
                maxStack: def.maxStack,
              },
            ]
          : [];
    }
  }

  public launchSector(
    levelId: string,
    preservePlayer = false,
    restoredCarryover?: SavedCarryover,
    raidHeatLevel = 0,
  ): void {
    this.audio.unlock();
    const prevPlayer = this.player;
    const prevStats = this.stats;

    const baseLevel = getLevelById(levelId);
    this.level =
      baseLevel.id === 'raid_perimeter' && raidHeatLevel > 0
        ? {
            ...baseLevel,
            enemyCount:
              baseLevel.enemyCount +
              raidHeatLevel * BASE_MODE_BALANCE.raidHeatEnemyCountPerLevel,
            enemyHpMult:
              (baseLevel.enemyHpMult ?? 1) +
              raidHeatLevel * BASE_MODE_BALANCE.raidHeatHpPerLevel,
            enemySpeedMult:
              (baseLevel.enemySpeedMult ?? 1) +
              raidHeatLevel * BASE_MODE_BALANCE.raidHeatSpeedPerLevel,
          }
        : baseLevel;
    this.world = buildWorld(this.level);
    this.lastObstacleCount = this.world.obstacles.length;
    this.navField = new NavField(this.world);

    if (preservePlayer && prevPlayer) {
      this.player = this.createPlayer(this.level);
      this.player.inventory = prevPlayer.inventory;
      this.syncPlayerDerivedStats();
      this.player.hp = Math.min(this.player.maxHp, prevPlayer.hp + 20);
      this.player.stamina = this.player.maxStamina;
      this.player.grenades = Math.max(prevPlayer.grenades, 1);
      this.stats = prevStats;
    } else if (restoredCarryover) {
      this.player = this.createPlayer(this.level);
      this.applyCarryoverToPlayer(restoredCarryover);
      this.stats = this.createEmptyStats();
    } else {
      this.player = this.createPlayer(this.level);
      this.syncPlayerDerivedStats();
      this.stats = this.createEmptyStats();
    }

    if (this.level.isTutorial) {
      this.player.grenades = 6;
    }

    if (this.level.isBaseHub) {
      this.gameMode = 'base';
    } else if (this.level.isExtractionRaid) {
      this.gameMode = 'base_raid';
    } else if (this.level.isTutorial) {
      this.gameMode = 'tutorial';
    } else {
      this.gameMode = 'campaign';
    }

    if (
      !this.level.isTutorial &&
      !this.level.isBaseHub &&
      !this.level.isExtractionRaid
    ) {
      const unlocked = new Set(this.campaignSave.unlockedLevelIds);
      unlocked.add(this.level.id);
      this.campaignSave = saveCampaignSave({
        ...this.campaignSave,
        currentLevelId: this.level.id,
        unlockedLevelIds: Array.from(unlocked),
        carryover: this.createCarryoverSnapshot(this.level.id, this.player.hp, this.player.grenades),
      });
    }

    this.bullets = [];
    this.grenades = [];
    this.particles = [];
    this.blood = [];
    this.searchedCrates.clear();
    this.interactionPrompt = '';
    this.killStreakCount = 0;
    this.killStreakTimer = 0;
    this.inLowHpState = false;
    this.touchAimHoldTimer = 0;
    this.enemiesTotal = this.level.isTutorial ? 2 : this.world.enemies.length;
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
    if (this.bossClearTimer) {
      window.clearTimeout(this.bossClearTimer);
      this.bossClearTimer = 0;
    }
    if (this.tutorialClearTimer) {
      window.clearTimeout(this.tutorialClearTimer);
      this.tutorialClearTimer = 0;
    }
    this.tutorialStep = 1;
    this.lastTutorialWarnTime = 0;
    this.lastHazardToastTime = 0;
    this.commonEnemiesKilledInSector = 0;
    this.bossSpawned = false;
    this.activeBoss = null;
    this.hazards = [];
    this.nextHazardId = 1;
    this.nextDynamicEnemyId = 5000;
    this.frostSlowTimer = 0;
    this.acidTickTimer = 0;
    this.playerStealthed = false;
    this.playerChilled = false;
    this.flashlightOn = Boolean(this.level.isNight);
    this.holdoutStarted = false;
    this.holdoutSpawnTimer = 0;
    this.cameraX = this.player.x;
    this.cameraY = this.player.y;
    this.cameraLeadX = 0;
    this.cameraLeadY = 0;
    this.sniperScoped = false;
    this.cameraAngle = 0;
    this.targetCameraAngle = 0;
    this.sectorTransitioning = false;
    this.suppressEndScreen = false;
    this.backpackOpen = false;
    this.staminaBoostTimer = 0;
    this.adrenalineTimer = 0;
    this.state = 'PLAYING';
    this.audio.cancelReload();
    this.input.clearInputs();
    this.syncInputPerspective();
    this.emitSnapshot();
  }


  public toggleMute(): void {
    this.audio.unlock();
    const muted = this.audio.toggleMute();
    this.updateSettings({ muted });
  }

  public toggleMenuMusic(): boolean {
    this.audio.unlock();
    return this.audio.toggleMenuMusic();
  }

  public isMenuMusicEnabled(): boolean {
    return this.audio.isMenuMusicEnabled();
  }

  public updateSettings(partial: Partial<GameSettings>): void {
    let next: GameSettings = { ...this.settings, ...partial };
    if (partial.quality !== undefined && partial.quality !== this.settings.quality) {
      if (partial.quality === 'low') {
        next = {
          ...next,
          shadows: partial.shadows ?? false,
          particles: partial.particles ?? false,
          bloom: partial.bloom ?? false,
          dynamicLights: partial.dynamicLights ?? false,
          foliageDetail: partial.foliageDetail ?? false,
        };
      } else if (partial.quality === 'medium') {
        next = {
          ...next,
          shadows: partial.shadows ?? true,
          particles: partial.particles ?? true,
          bloom: partial.bloom ?? false,
          dynamicLights: partial.dynamicLights ?? true,
          foliageDetail: partial.foliageDetail ?? true,
        };
      } else {
        next = {
          ...next,
          shadows: partial.shadows ?? true,
          particles: partial.particles ?? true,
          bloom: partial.bloom ?? true,
          dynamicLights: partial.dynamicLights ?? true,
          foliageDetail: partial.foliageDetail ?? true,
        };
      }
    }
    this.settings = next;
    saveSettings(this.settings);
    this.campaignSave = saveCampaignSave({
      ...this.campaignSave,
      settings: this.settings,
    });
    this.audio.setMuted(this.settings.muted);
    this.renderer.resize(this.settings);
    this.emitSnapshot();
  }

  public setSelectedWeapon(weaponId: WeaponId): void {
    if (this.gameMode === 'base') {
      const existingIdx = this.player.inventory.weapons.findIndex((w) => w.defId === weaponId);
      if (existingIdx < 0) {
        this.audio.play('ui');
        this.onNotify?.(`${WEAPONS[weaponId].name} não está no Loadout atual.`);
        return;
      }
      this.selectBasePrimaryWeapon(weaponId);
      return;
    }
    if (this.gameMode === 'base_raid') {
      const existingIdx = this.player.inventory.weapons.findIndex((w) => w.defId === weaponId);
      if (existingIdx < 0) {
        this.audio.play('ui');
        this.onNotify?.(`${WEAPONS[weaponId].name} não está no Loadout atual.`);
        return;
      }
      this.audio.unlock();
      this.audio.play('ui');
      this.player.inventory.activeWeaponIndex = existingIdx;
      this.player.reloadTimer = 0;
      this.audio.cancelReload();
      this.sniperScoped = false;
      this.onNotify?.(`${WEAPONS[weaponId].name} selecionada.`);
      this.emitSnapshot();
      return;
    }
    this.audio.unlock();
    this.audio.play('ui');
    this.settings = { ...this.settings, selectedWeapon: weaponId };
    saveSettings(this.settings);
    this.campaignSave = saveCampaignSave({
      ...this.campaignSave,
      settings: this.settings,
    });
    const targetIdx = Math.max(0, WEAPON_ORDER.indexOf(weaponId));
    if (!this.hasActiveRun) {
      this.player.inventory.weapons = this.buildLoadoutWeapons(weaponId);
      this.player.inventory.activeWeaponIndex = targetIdx;
    } else {
      const existingIdx = this.player.inventory.weapons.findIndex((w) => w.defId === weaponId);
      if (existingIdx >= 0) {
        this.player.inventory.activeWeaponIndex = existingIdx;
      } else {
        this.player.inventory.weapons = this.buildLoadoutWeapons(weaponId);
        this.player.inventory.activeWeaponIndex = targetIdx;
      }
      this.player.reloadTimer = 0;
      if (weaponId !== 'sniper_tatica') {
        this.sniperScoped = false;
      }
      this.audio.cancelReload();
      this.onNotify?.(`${WEAPONS[weaponId].name} equipada!`);
    }
    this.emitSnapshot();
  }

  public selectWeaponSlotFromHud(index: number): void {
    this.audio.unlock();
    this.selectWeaponSlot(index);
  }

  public toggleSniperScope(): void {
    if (this.state !== 'PLAYING') return;
    const { def } = this.getActiveWeapon();
    if (def.id !== 'sniper_tatica') {
      if (this.sniperScoped) {
        this.sniperScoped = false;
        this.emitSnapshot();
      }
      return;
    }
    if (this.player.reloadTimer > 0 || this.player.swapTimer > 0) {
      this.sniperScoped = false;
      this.emitSnapshot();
      return;
    }
    this.sniperScoped = !this.sniperScoped;
    this.audio.play('ui');
    this.emitSnapshot();
  }

  private toggleFlashlight(): void {
    if (this.state !== 'PLAYING' || !this.level.isNight) return;
    this.flashlightOn = !this.flashlightOn;
    this.audio.play('ui');
    this.emitSnapshot();
  }

  private handleEscape(): void {
    this.audio.unlock();
    if (this.state === 'INTRO') {
      this.skipIntro();
    } else if (this.state === 'PLAYING' && this.baseModal !== 'none') {
      this.closeBaseModal();
    } else if (this.state === 'PLAYING' && this.backpackOpen) {
      this.backpackOpen = false;
      this.input.clearInputs();
      this.syncInputPerspective();
      this.audio.play('ui');
      this.emitSnapshot();
    } else if (this.state === 'PLAYING') {
      this.state = 'PAUSED';
      this.sniperScoped = false;
      this.backpackOpen = false;
      this.baseModal = 'none';
      this.input.clearInputs();
      this.syncInputPerspective();
      this.audio.play('ui');
      this.emitSnapshot();
    } else if (this.state === 'PAUSED') {
      this.state = 'PLAYING';
      this.input.clearInputs();
      this.syncInputPerspective();
      this.audio.play('ui');
      this.emitSnapshot();
    }
  }

  private getPlayerDerivedStats(): PlayerDerivedStats {
    const bonusMaxHp =
      this.gameMode === 'base' || this.gameMode === 'base_raid'
        ? getInfirmaryMaxHpBonus(this.getBaseModeSave().modules?.infirmary ?? 1)
        : 0;
    return computePlayerDerivedStats(
      this.player.inventory.equipment,
      {
        staminaBoost: this.staminaBoostTimer > 0,
        adrenaline: this.adrenalineTimer > 0,
      },
      { bonusMaxHp },
    );
  }

  private syncPlayerDerivedStats(): PlayerDerivedStats {
    const derived = this.getPlayerDerivedStats();
    this.player.maxHp = derived.maxHp;
    this.player.maxStamina = derived.maxStamina;
    this.player.hp = Math.min(this.player.maxHp, this.player.hp);
    this.player.stamina = Math.min(this.player.maxStamina, this.player.stamina);
    return derived;
  }

  private getItemEffectLabel(def: ItemCatalogDef): string {
    if (def.equipSlot) {
      return formatEquipmentBonusLabel(def) || `Equipável (${EQUIPMENT_SLOT_LABELS[def.equipSlot]})`;
    }
    if (!def.effect) return 'Material (Uso futuro na Base)';
    const parts: string[] = [];
    if (def.effect.ammoReserveAll) parts.push(`+${def.effect.ammoReserveAll} Balas (Ativa)`);
    if (def.effect.hp) parts.push(`+${def.effect.hp} Vida`);
    if (def.effect.stamina) parts.push(`+${def.effect.stamina} Fôlego`);
    if (def.effect.cureFrost) parts.push('Cura Frio');
    if (def.effect.staminaBoostSec) parts.push(`Vigor ${def.effect.staminaBoostSec}s`);
    if (def.effect.adrenalineSec) parts.push(`Adrenalina ${def.effect.adrenalineSec}s`);
    return parts.join(' · ') || 'Suprimento';
  }

  private hasItemInBackpack(itemId: BackpackItemId): boolean {
    return this.player.inventory.items.some((it) => it.id === itemId && it.quantity > 0);
  }

  private addItemToBackpack(
    itemId: BackpackItemId,
    quantity = 1,
    silentFull = false,
  ): { added: number; remaining: number } {
    if (!isValidBackpackItemId(itemId) || quantity <= 0) {
      return { added: 0, remaining: Math.max(0, quantity) };
    }
    const def = getItemDef(itemId);
    const inv = this.player.inventory;
    const maxSlots = inv.maxSlots || BALANCE_CONFIG.backpack.defaultMaxSlots;
    let remaining = Math.floor(quantity);
    let added = 0;

    // Equipment items cannot have duplicate copies if already equipped or carried
    if (def.equipSlot) {
      const alreadyEquipped = inv.equipment[def.equipSlot] === def.id;
      const alreadyInBag = inv.items.some((it) => it.id === def.id);
      if (alreadyEquipped || alreadyInBag) {
        if (!silentFull) {
          const now = performance.now();
          if (now - this.lastBackpackFullNotify > 2200) {
            this.lastBackpackFullNotify = now;
            this.onNotify?.(`Você já possui ${def.name} (${alreadyEquipped ? 'equipado' : 'na mochila'}).`);
          }
        }
        return { added: 0, remaining };
      }
    }

    // Single slot per item ID rule: check if item already exists in backpack
    const existingSlot = inv.items.find((slot) => slot.id === def.id);
    if (existingSlot) {
      if (existingSlot.quantity < def.maxStack) {
        const space = def.maxStack - existingSlot.quantity;
        const delta = Math.min(space, remaining);
        existingSlot.quantity += delta;
        added += delta;
        remaining -= delta;
      } else {
        // Already at maximum allowed stack for this item!
        if (!silentFull) {
          const now = performance.now();
          if (now - this.lastBackpackFullNotify > 2200) {
            this.lastBackpackFullNotify = now;
            this.onNotify?.(`Limite de ${def.maxStack}× ${def.name} atingido na mochila!`);
          }
        }
        return { added: 0, remaining };
      }
    } else {
      // Item does not exist yet: verify backpack slot capacity
      if (inv.items.length >= maxSlots) {
        if (!silentFull) {
          const now = performance.now();
          if (now - this.lastBackpackFullNotify > 2200) {
            this.lastBackpackFullNotify = now;
            this.onNotify?.('Mochila cheia (8/8)! Aperte [Tab] para equipar, usar ou descartar.');
          }
        }
        return { added: 0, remaining };
      }

      // Add single slot capped at maxStack
      const delta = Math.min(def.maxStack, remaining);
      inv.items.push({
        id: def.id,
        kind: def.kind,
        name: def.name,
        quantity: delta,
        maxStack: def.maxStack,
      });
      added += delta;
      remaining -= delta;
    }

    if (added === 0 && !silentFull) {
      const now = performance.now();
      if (now - this.lastBackpackFullNotify > 2200) {
        this.lastBackpackFullNotify = now;
        this.onNotify?.('Mochila cheia! Aperte [Tab] para gerenciar itens.');
      }
    }
    return { added, remaining };
  }

  private removeOneFromBackpack(itemId: BackpackItemId): boolean {
    const items = this.player.inventory.items;
    for (let i = items.length - 1; i >= 0; i--) {
      if (items[i].id === itemId && items[i].quantity > 0) {
        items[i].quantity--;
        if (items[i].quantity <= 0) {
          items.splice(i, 1);
        }
        return true;
      }
    }
    return false;
  }

  public toggleBackpack(): void {
    if (this.state !== 'PLAYING') return;
    if (this.baseModal !== 'none') {
      this.closeBaseModal();
      return;
    }
    this.audio.unlock();
    this.backpackOpen = !this.backpackOpen;
    if (this.backpackOpen) {
      this.sniperScoped = false;
    }
    this.input.clearInputs();
    this.syncInputPerspective();
    this.audio.play('ui');
    this.emitSnapshot();
  }

  public equipBackpackItem(index: number): void {
    if (this.state !== 'PLAYING') return;
    const inv = this.player.inventory;
    const item = inv.items[index];
    if (!item || !isValidBackpackItemId(item.id)) return;
    const def = getItemDef(item.id);
    if (!def.equipSlot) return;

    const slot = def.equipSlot;
    const prevId = inv.equipment[slot];

    if (prevId && isValidBackpackItemId(prevId)) {
      const prevDef = getItemDef(prevId);
      inv.items[index] = {
        id: prevDef.id,
        kind: prevDef.kind,
        name: prevDef.name,
        quantity: 1,
        maxStack: prevDef.maxStack,
      };
    } else {
      inv.items.splice(index, 1);
    }

    inv.equipment[slot] = def.id;
    this.syncPlayerDerivedStats();
    this.syncLiveLoadoutToBaseMode();
    this.audio.play('pick');
    this.onNotify?.(`Equipado: ${def.name} (${formatEquipmentBonusLabel(def)})`);
    this.emitSnapshot();
  }

  public unequipSlot(slot: EquipmentSlot): void {
    if (this.state !== 'PLAYING') return;
    const inv = this.player.inventory;
    const equippedId = inv.equipment[slot];
    if (!equippedId || !isValidBackpackItemId(equippedId)) return;
    const maxSlots = inv.maxSlots || BALANCE_CONFIG.backpack.defaultMaxSlots;
    if (inv.items.length >= maxSlots) {
      this.audio.play('ui');
      this.onNotify?.('Mochila cheia! Descarte ou use um item para desequipar.');
      return;
    }
    const def = getItemDef(equippedId);
    delete inv.equipment[slot];
    inv.items.push({
      id: def.id,
      kind: def.kind,
      name: def.name,
      quantity: 1,
      maxStack: def.maxStack,
    });
    this.syncPlayerDerivedStats();
    this.syncLiveLoadoutToBaseMode();
    this.audio.play('ui');
    this.onNotify?.(`Desequipado: ${def.name}`);
    this.emitSnapshot();
  }

  public useBackpackItem(index: number): void {
    if (this.state !== 'PLAYING') return;
    const inv = this.player.inventory;
    const item = inv.items[index];
    if (!item || !isValidBackpackItemId(item.id)) return;
    const def = getItemDef(item.id);

    if (def.equipSlot) {
      this.equipBackpackItem(index);
      return;
    }

    if (!def.consumable || !def.effect) {
      this.audio.play('ui');
      this.onNotify?.(`${def.name}: guardado para o futuro Modo Base.`);
      return;
    }

    this.syncPlayerDerivedStats();
    const p = this.player;
    const eff = def.effect;
    const needsHp = Boolean(eff.hp && p.hp < p.maxHp);
    const needsSta = Boolean(eff.stamina && p.stamina < p.maxStamina);
    const needsCure = Boolean(eff.cureFrost && (this.frostSlowTimer > 0 || this.playerChilled));
    const givesBoost = Boolean(eff.staminaBoostSec || eff.adrenalineSec || eff.ammoReserveAll);

    // Block healing/food items when HP is already full (unless curing active frost)
    const isHealingItem =
      Boolean(eff.hp) &&
      !eff.staminaBoostSec &&
      !eff.adrenalineSec &&
      !eff.ammoReserveAll &&
      def.id !== 'agua_purificada';

    if (isHealingItem && p.hp >= p.maxHp && !needsCure) {
      this.audio.play('ui');
      this.onNotify?.('Sua vida já está cheia! Guarde o item para quando precisar.');
      return;
    }

    if (!needsHp && !needsSta && !needsCure && !givesBoost) {
      this.audio.play('ui');
      this.onNotify?.('Vida e fôlego já estão no máximo.');
      return;
    }

    if (eff.ammoReserveAll) {
      const { instance: activeInst, def: activeDef } = this.getActiveWeapon();
      activeInst.reserveAmmo += eff.ammoReserveAll;
      for (const w of inv.weapons) {
        if (w.defId !== activeDef.id) {
          w.reserveAmmo += 8;
        }
      }
      this.stats.ammoBoxesCollected++;
    }
    if (eff.hp) {
      const before = p.hp;
      p.hp = Math.min(p.maxHp, p.hp + eff.hp);
      this.stats.healthRestored += p.hp - before;
      if (p.hp >= 35) this.inLowHpState = false;
    }
    if (eff.stamina) {
      p.stamina = Math.min(p.maxStamina, p.stamina + eff.stamina);
      if (p.stamina > 25) p.tired = false;
    }
    if (eff.cureFrost) {
      this.frostSlowTimer = 0;
      this.playerChilled = false;
    }
    if (eff.staminaBoostSec) {
      this.staminaBoostTimer = Math.max(this.staminaBoostTimer, eff.staminaBoostSec);
    }
    if (eff.adrenalineSec) {
      this.adrenalineTimer = Math.max(this.adrenalineTimer, eff.adrenalineSec);
    }
    this.syncPlayerDerivedStats();

    item.quantity--;
    if (item.quantity <= 0) {
      inv.items.splice(index, 1);
    }

    this.syncLiveLoadoutToBaseMode();
    this.audio.play(eff.hp && eff.hp >= 25 ? 'pick_med' : 'pick');
    this.onNotify?.(`Usou ${def.name} (${this.getItemEffectLabel(def)})`);
    this.emitSnapshot();
  }

  public discardBackpackItem(index: number, discardAll = false): void {
    if (this.state !== 'PLAYING') return;
    const inv = this.player.inventory;
    const item = inv.items[index];
    if (!item) return;
    const name = item.name;
    const removedQty = discardAll ? item.quantity : 1;
    item.quantity -= removedQty;
    if (item.quantity <= 0) {
      inv.items.splice(index, 1);
    }
    this.syncLiveLoadoutToBaseMode();
    this.audio.play('ui');
    this.onNotify?.(`Descartou ${removedQty}× ${name}`);
    this.emitSnapshot();
  }

  private createEmptyStats(): RunStats {
    return {
      shotsFired: 0,
      hitsLanded: 0,
      damageDealt: 0,
      damageTaken: 0,
      healthRestored: 0,
      medkitsCollected: 0,
      ammoBoxesCollected: 0,
      grenadesThrown: 0,
      distanceMeters: 0,
      cratesSearched: 0,
      faunaKilled: 0,
      explosionsTriggered: 0,
      maxKillStreak: 0,
      fireDamageTaken: 0,
      closeCalls: 0,
      enemiesByKind: {
        shambler: 0,
        shooter: 0,
        tank: 0,
        runner: 0,
        bloater: 0,
        sniper: 0,
        shield: 0,
      },
    };
  }

  private buildLoadoutWeapons(_primaryId: WeaponId): WeaponInstance[] {
    return WEAPON_ORDER.map((id) => {
      const def = WEAPONS[id];
      return {
        defId: def.id,
        ammoInMag: def.magSize,
        reserveAmmo: def.defaultReserve,
      };
    });
  }

  private createPlayer(level: LevelConfig): PlayerState {
    const primaryId = this.settings?.selectedWeapon ?? level.loadout.startingWeapons[0]?.id ?? 'pistola_k9';
    const weapons = this.buildLoadoutWeapons(primaryId);
    const activeWeaponIndex = Math.max(0, WEAPON_ORDER.indexOf(primaryId));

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
      crouching: false,
      jumpZ: 0,
      jumpVz: 0,
      ang: 0.8,
      fireCooldown: 0,
      reloadTimer: 0,
      reloadDuration: 1.3,
      swapTimer: 0,
      swapDuration: 0.25,
      muzzleFlash: 0,
      phase: 0,
      moving: false,
      grenades: 3,
      grenadeCooldown: 0,
      inventory: {
        weapons,
        activeWeaponIndex,
        items: [
          ...(level.loadout.startingMedkits > 0
            ? [
                {
                  id: ITEM_CATALOG.medkit.id,
                  kind: ITEM_CATALOG.medkit.kind,
                  name: ITEM_CATALOG.medkit.name,
                  quantity: Math.min(ITEM_CATALOG.medkit.maxStack, level.loadout.startingMedkits),
                  maxStack: ITEM_CATALOG.medkit.maxStack,
                },
              ]
            : []),
          {
            id: ITEM_CATALOG.bandagem.id,
            kind: ITEM_CATALOG.bandagem.kind,
            name: ITEM_CATALOG.bandagem.name,
            quantity: 1,
            maxStack: ITEM_CATALOG.bandagem.maxStack,
          },
        ],
        equipment: {},
        maxSlots: BALANCE_CONFIG.backpack.defaultMaxSlots,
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
    const nextDef = this.getActiveWeapon().def;
    this.player.reloadTimer = 0;
    this.player.swapDuration = nextDef.swapTime;
    this.player.swapTimer = nextDef.swapTime;
    this.sniperScoped = false;
    this.audio.cancelReload();
    this.audio.play('ui');
    this.emitSnapshot();
  }

  private cycleWeaponSlot(): void {
    if (this.state !== 'PLAYING') return;
    const count = this.player.inventory.weapons.length;
    if (count <= 1) {
      this.audio.play('ui');
      return;
    }
    const next = (this.player.inventory.activeWeaponIndex + 1) % count;
    this.selectWeaponSlot(next);
  }

  private reloadActiveWeapon(): void {
    if (this.state !== 'PLAYING') return;
    if (this.player.swapTimer > 0) return;
    const { instance, def } = this.getActiveWeapon();
    if (
      this.player.reloadTimer <= 0 &&
      instance.ammoInMag < def.magSize &&
      instance.reserveAmmo > 0
    ) {
      const derived = this.getPlayerDerivedStats();
      const reloadTime = Number((def.reloadTime / derived.reloadSpeedMult).toFixed(2));
      this.sniperScoped = false;
      this.player.reloadDuration = reloadTime;
      this.player.reloadTimer = reloadTime;
      this.audio.scheduleReload(def.id, reloadTime);
      this.emitSnapshot();
    }
  }

  private handleResize = (): void => {
    this.renderer.resize(this.settings);
  };

  private handleOrientationChange = (): void => {
    setTimeout(() => {
      this.handleResize();
    }, 80);
  };

  private adjustZoom(deltaY: number): void {
    if (this.state === 'INTRO') return;
    const factor = deltaY > 0 ? 0.9 : 1.1;
    this.targetZoom = Math.max(0.65, Math.min(1.85, this.targetZoom * factor));
  }

  private rotateCamera(dir: -1 | 1): void {
    if (this.state === 'INTRO') return;
    this.targetCameraAngle += dir * (Math.PI / 4);
  }

  private triggerJump(): void {
    if (this.state !== 'PLAYING') return;
    const p = this.player;
    const derived = this.getPlayerDerivedStats();
    const jumpCost = Math.max(4, Math.round(8 * derived.sprintDrainMult));
    const supportZ = getWalkableSupportOffsetZ(this.world, p.x, p.y, p.jumpZ, p.r);
    if (p.jumpZ <= supportZ + 0.6 && p.stamina >= jumpCost) {
      p.jumpVz = 245;
      p.crouching = false;
      p.stamina = Math.max(0, p.stamina - jumpCost);
      this.audio.play('jump');
    }
  }

  private toggleCrouch(): void {
    if (this.state !== 'PLAYING') return;
    this.player.crouching = !this.player.crouching;
    if (this.player.crouching) {
      this.player.sprinting = false;
    }
    this.audio.play('ui');
  }

  private notifyHazardWarning(msg: string): void {
    if (this.elapsedSeconds - this.lastHazardToastTime >= 2.4) {
      this.lastHazardToastTime = this.elapsedSeconds;
      this.onNotify?.(msg);
    }
  }

  private throwGrenade(): void {
    if (this.state !== 'PLAYING') return;
    if (this.level.isTutorial) {
      if (this.tutorialStep === 1) {
        this.onNotify?.('Etapa 1/4: Pule a cerca primeiro usando [Espaço]!');
        return;
      }
      if (this.tutorialStep === 3) {
        this.onNotify?.('Treino de Tiro: elimine o último inimigo ATIRANDO (clique para disparar)!');
        return;
      }
    }
    const p = this.player;
    if (p.grenades <= 0 || p.grenadeCooldown > 0) return;

    p.grenades--;
    p.grenadeCooldown = 0.65;
    this.stats.grenadesThrown++;

    const GRAVITY = 520;
    const MAX_THROW_DIST = 520;
    const MIN_THROW_DIST = 26;
    const pGroundZ = getTerrainHeight(this.world, p.x, p.y);
    const z0 = pGroundZ + 18 + p.jumpZ;

    let targetX = p.x + Math.cos(p.ang) * 240;
    let targetY = p.y + Math.sin(p.ang) * 240;

    if (this.renderer.firstPerson) {
      const dist = Math.max(120, Math.min(480, 260 + this.firstPersonPitch * 280));
      targetX = p.x + Math.cos(p.ang) * dist;
      targetY = p.y + Math.sin(p.ang) * dist;
    } else if (this.input.isTouchAimMode()) {
      if (this.aimPreview.targetX !== undefined && this.aimPreview.targetY !== undefined) {
        targetX = this.aimPreview.targetX;
        targetY = this.aimPreview.targetY;
      } else {
        const touchAim = this.input.getAimInput();
        const lock = touchAim.dragging
          ? this.findBestAutoAimTarget(MAX_THROW_DIST, p.ang, 0.35)
          : this.findBestAutoAimTarget(MAX_THROW_DIST, p.ang, 0.48);
        if (lock) {
          targetX = lock.x;
          targetY = lock.y;
        } else if (touchAim.dragging) {
          const stickMag = Math.min(1, Math.hypot(touchAim.x, touchAim.y));
          const mappedDist = 110 + stickMag * 330;
          targetX = p.x + Math.cos(p.ang) * mappedDist;
          targetY = p.y + Math.sin(p.ang) * mappedDist;
        }
      }
    } else if (this.input.hasMouseMoved()) {
      const aim = this.renderer.screenToWorldAim(this.input.mouse.x, this.input.mouse.y, true, pGroundZ);
      targetX = aim.x;
      targetY = aim.y;
    }

    const zLand = getTerrainHeight(this.world, targetX, targetY) + 2;
    const toTargetX = targetX - p.x;
    const toTargetY = targetY - p.y;
    const centerDist = Math.hypot(toTargetX, toTargetY);
    const ang = centerDist > 2 ? Math.atan2(toTargetY, toTargetX) : p.ang;
    p.ang = ang;

    const startX = p.x + Math.cos(ang) * 18;
    const startY = p.y + Math.sin(ang) * 18;
    const clampedDist = Math.max(MIN_THROW_DIST, Math.min(MAX_THROW_DIST, centerDist)) - 18;
    const throwDist = Math.max(12, clampedDist);

    const tRatio = Math.min(1, throwDist / MAX_THROW_DIST);
    const heightGain = Math.max(0, zLand - z0);
    const baseVz = 115 + tRatio * 185;
    const vz = heightGain > 0 ? Math.max(baseVz, Math.sqrt(2 * GRAVITY * (heightGain + 30))) : baseVz;
    const dz = z0 - zLand;
    const tFlight = (vz + Math.sqrt(Math.max(1, vz * vz + 2 * GRAVITY * dz))) / GRAVITY;
    const vHoriz = (throwDist * 0.96) / Math.max(0.15, tFlight);

    this.grenades.push({
      id: this.nextGrenadeId++,
      x: startX,
      y: startY,
      z: z0,
      vx: Math.cos(ang) * vHoriz,
      vy: Math.sin(ang) * vHoriz,
      vz,
      fuse: Math.max(0.92, tFlight + 0.36),
      bounces: 0,
    });
    this.audio.play('grenade');
    this.emitSnapshot();
  }

  private tryCollectPickup(k: Pickup): boolean {
    const p = this.player;
    const { instance: weaponInst, def: weaponDef } = this.getActiveWeapon();

    if (k.kind === 'weapon' && k.weaponId) {
      const def = WEAPONS[k.weaponId];
      const existingIndex = p.inventory.weapons.findIndex((w) => w.defId === k.weaponId);
      if (existingIndex >= 0) {
        p.inventory.weapons[existingIndex].reserveAmmo += def.ammoPickupGain * 2;
        this.stats.ammoBoxesCollected++;
        this.audio.play('pick');
        this.onNotify?.(`Munição extra para ${def.name} (+${def.ammoPickupGain * 2})`);
      } else {
        const newWeapon = {
          defId: def.id,
          ammoInMag: def.magSize,
          reserveAmmo: def.defaultReserve,
        };
        if (
          this.gameMode === 'base_raid' &&
          p.inventory.weapons.length >= BASE_MODE_BALANCE.raidWeaponSlots
        ) {
          const replaced = p.inventory.weapons[p.inventory.activeWeaponIndex];
          p.inventory.weapons[p.inventory.activeWeaponIndex] = newWeapon;
          this.player.reloadTimer = 0;
          this.player.swapTimer = 0;
          this.sniperScoped = false;
          this.audio.cancelReload();
          this.onNotify?.(
            `${def.name} saqueada. ${WEAPONS[replaced.defId].name} deixada para trás.`,
          );
        } else {
          p.inventory.weapons.push(newWeapon);
          const newIdx = p.inventory.weapons.length - 1;
          this.selectWeaponSlot(newIdx);
          this.onNotify?.(`Arma equipada: ${def.name} [${newIdx + 1}]`);
        }
        this.audio.play('pick');
      }
      this.spawnBurst(k.x, k.y, 18, 8, '#e0bb4e');
      return true;
    }

    if (k.kind === 'ammo') {
      const gained = weaponDef.ammoPickupGain;
      weaponInst.reserveAmmo += gained;
      this.stats.ammoBoxesCollected++;
      this.audio.play('pick');
      this.onNotify?.(`+${gained} munição (${weaponDef.shortName})`);
      return true;
    }

    if (k.kind === 'medkit') {
      const { added } = this.addItemToBackpack('medkit', Math.max(1, Math.round(k.amount >= 40 ? 1 : k.amount)));
      if (added <= 0) return false;
      this.stats.medkitsCollected += added;
      this.audio.play('pick_med');
      this.spawnBurst(k.x, k.y, 16, 6, ITEM_CATALOG.medkit.accentColor);
      this.onNotify?.(`+${added}× Kit Médico guardado na mochila [Tab]`);
      this.emitSnapshot();
      return true;
    }

    if (k.kind === 'item' && k.itemId && isValidBackpackItemId(k.itemId)) {
      const def = getItemDef(k.itemId);
      const reqQty = Math.max(1, Math.floor(k.amount));
      const { added, remaining } = this.addItemToBackpack(k.itemId, reqQty);
      if (added <= 0) return false;
      this.audio.play(def.kind === 'medkit' ? 'pick_med' : 'pick');
      this.spawnBurst(k.x, k.y, 16, 6, def.accentColor);
      this.onNotify?.(`+${added}× ${def.name} na mochila [Tab]`);
      if (remaining > 0) {
        k.amount = remaining;
        this.emitSnapshot();
        return false;
      }
      this.emitSnapshot();
      return true;
    }

    if (p.hp < p.maxHp) {
      const before = p.hp;
      p.hp = Math.min(p.maxHp, p.hp + k.amount);
      this.stats.healthRestored += p.hp - before;
      this.stats.medkitsCollected++;
      if (p.hp >= 35) this.inLowHpState = false;
      this.audio.play('pick_med');
      return true;
    }
    return false;
  }

  private handleInteract(): void {
    if (this.state !== 'PLAYING' || this.backpackOpen || this.baseModal !== 'none') return;
    const p = this.player;
    const { instance: weaponInst, def: weaponDef } = this.getActiveWeapon();

    // 1. Collect nearby pickup immediately
    let collected = false;
    this.world.pickups = this.world.pickups.filter((k) => {
      if (collected || Math.hypot(k.x - p.x, k.y - p.y) >= 54) return true;
      if (this.tryCollectPickup(k)) {
        collected = true;
        return false;
      }
      return true;
    });
    if (collected) return;

    // 1a. Base stations open their own service; the terminal opens the upgrade overview.
    if (this.level.isBaseHub && this.world.baseStations?.length) {
      for (const st of this.world.baseStations) {
        if (Math.hypot(p.x - st.x, p.y - st.y) < st.r) {
          if (st.kind === 'upgrade_terminal') {
            this.openBaseUpgradeStation(st);
          } else if (st.kind === 'stash') {
            this.openBaseModal('stash');
          } else if (st.kind === 'arsenal') {
            for (const w of this.player.inventory.weapons) {
              const d = WEAPONS[w.defId];
              w.ammoInMag = d.magSize;
              w.reserveAmmo = Math.max(w.reserveAmmo, d.defaultReserve);
            }
            this.player.reloadTimer = 0;
            this.audio.cancelReload();
            this.syncLiveLoadoutToBaseMode();
            this.audio.play('pick');
            this.onNotify?.('Bancada: munição reabastecida.');
            this.openBaseModal('workshop');
          } else if (st.kind === 'infirmary') {
            this.healAtBaseInfirmary();
            this.openBaseUpgradeStation(st);
          } else if (st.kind === 'raid_gate') {
            this.openBaseUpgradeStation(st);
          }
          return;
        }
      }
    }

    // 1b. Activate interactive mission objective (radio, turbine, relay, floodgate)
    for (const obj of this.world.objectives) {
      if (obj.completed || obj.kind === 'nest') continue;
      if (Math.hypot(p.x - obj.x, p.y - obj.y) < obj.r + 36) {
        obj.completed = true;
        this.audio.play('win');
        this.spawnBurst(obj.x, obj.y, 26, 20, '#6ae062');
        const doneCount = this.world.objectives.filter((o) => o.completed).length;
        const totalCount = this.world.objectives.length;
        if (doneCount >= totalCount) {
          this.onNotify?.(`Todos os objetivos concluídos (${doneCount}/${totalCount})!`);
        } else {
          this.onNotify?.(`${obj.label} concluído (${doneCount}/${totalCount})`);
        }
        this.checkImmediateSectorClear();
        this.emitSnapshot();
        return;
      }
    }

    // 2. Roast raw meat at a nearby campfire
    const nearFire = this.world.fires.find((f) => Math.hypot(p.x - f.x, p.y - f.y) < 92);
    if (nearFire && this.hasItemInBackpack('carne_crua')) {
      this.removeOneFromBackpack('carne_crua');
      const { added } = this.addItemToBackpack('carne_assada', 1, true);
      if (added <= 0) {
        this.world.pickups.push({
          id: this.nextPickupId++,
          x: p.x + 14,
          y: p.y + 14,
          kind: 'item',
          itemId: 'carne_assada',
          amount: 1,
        });
      }
      this.spawnBurst(nearFire.x, nearFire.y, 20, 14, '#ffae42');
      this.audio.play('pick');
      this.onNotify?.('Carne assada na fogueira! (+1 Carne Assada)');
      this.emitSnapshot();
      return;
    }

    // 3. Search nearby loot crate for supplies (skip decorative/structural props marked isLootCrate === false)
    for (const o of this.world.obstacles) {
      if (o.type !== 'crate' || o.isLootCrate === false) continue;
      const key = `${Math.round(o.x)}_${Math.round(o.y)}`;
      if (this.searchedCrates.has(key)) continue;
      if (Math.hypot(p.x - o.x, p.y - o.y) < Math.max(o.hw, o.hd) + 34) {
        this.searchedCrates.add(key);
        this.stats.cratesSearched++;
        const outcome = this.level.isExtractionRaid
          ? rollRaidCrateLoot(this.activeRaidZoneId)
          : rollCrateLoot();
        if (outcome === 'grenade') {
          p.grenades++;
          this.onNotify?.('+1 Granada encontrada');
        } else if (outcome === 'ammo') {
          weaponInst.reserveAmmo += weaponDef.ammoPickupGain;
          this.stats.ammoBoxesCollected++;
          this.onNotify?.(`+${weaponDef.ammoPickupGain} munição (${weaponDef.shortName})`);
        } else {
          const def = getItemDef(outcome);
          const { added } = this.addItemToBackpack(outcome, 1, true);
          if (added > 0) {
            this.onNotify?.(`+${def.name} encontrado e guardado na mochila!`);
          } else {
            const angToPlayer = Math.atan2(p.y - o.y, p.x - o.x);
            const dropRadius = Math.max(o.hw, o.hd) + 18;
            this.dropPickupSafe(
              o.x + Math.cos(angToPlayer) * dropRadius,
              o.y + Math.sin(angToPlayer) * dropRadius,
              {
                kind: outcome === 'medkit' ? 'medkit' : 'item',
                itemId: outcome,
                amount: 1,
              },
            );
            this.onNotify?.(`Mochila cheia — ${def.name} deixado no chão.`);
          }
        }
        this.spawnBurst(o.x, o.y, 18, 6, '#e0bb4e');
        this.audio.play('pick');
        this.emitSnapshot();
        return;
      }
    }

    // 4. Boost extraction if cleared and standing inside extraction pad
    if (
      !this.level.isBaseHub &&
      this.sectorCleared &&
      Math.hypot(p.x - this.level.extraction.x, p.y - this.level.extraction.y) <
        this.level.extractionRadius
    ) {
      this.extractionTimer += 0.65;
      this.audio.play('tick');
    }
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
    this.cameraAngle += (this.targetCameraAngle - this.cameraAngle) * Math.min(1, dt * 9);

    const baseCamAng = Math.PI / 4 + this.cameraAngle;
    const shiftRightX = Math.sin(baseCamAng);
    const shiftRightY = -Math.cos(baseCamAng);
    const shiftOffX = -shiftRightX * this.menuShift;
    const shiftOffY = -shiftRightY * this.menuShift;

    if (this.state === 'INTRO') {
      this.introElapsed += dt;
      const t = Math.min(1, this.introElapsed / 6.2);
      const ease = t * t * (3 - 2 * t);
      this.cameraX = 480 + ease * 1020 + Math.sin(timeSec * 0.4) * 32;
      this.cameraY = 520 + ease * 740 + Math.cos(timeSec * 0.34) * 32;
      this.targetCameraAngle = -0.52 + ease * 0.52;
      this.targetZoom = 0.8 + ease * 0.25;
    } else if (this.state === 'MENU') {
      this.cameraX = this.level.spawn.x + 160 + Math.sin(timeSec * 0.12) * 150 + shiftOffX;
      this.cameraY = this.level.spawn.y + 130 + Math.cos(timeSec * 0.1) * 120 + shiftOffY;
    } else if (this.state === 'PLAYING') {
      if (!this.backpackOpen && this.baseModal === 'none') {
        this.updatePlaying(dt);
      }
      this.cameraX = this.player.x + shiftOffX + (this.renderer.firstPerson ? 0 : this.cameraLeadX);
      this.cameraY = this.player.y + shiftOffY + (this.renderer.firstPerson ? 0 : this.cameraLeadY);
    } else if (
      this.state === 'PAUSED' ||
      this.state === 'TRANSITION' ||
      this.state === 'VICTORY' ||
      this.state === 'GAMEOVER'
    ) {
      this.cameraX = this.player.x + shiftOffX;
      this.cameraY = this.player.y + shiftOffY;
    }

    // Smooth roof transparency when player enters any building (keep solid if standing on top of roof)
    const playerInRun = this.state === 'PLAYING' || this.state === 'PAUSED';
    for (const b of this.world.buildings) {
      const inside =
        playerInRun &&
        Math.abs(this.player.x - b.x) < b.hw + 2 &&
        Math.abs(this.player.y - b.y) < b.hd + 2;
      const onRoof = this.player.jumpZ >= b.h - 8;
      const targetAlpha = inside && !onRoof ? 0.05 : 1;
      b.roofAlpha += (targetAlpha - b.roofAlpha) * Math.min(1, dt * 10);
    }

    // Update listener orientation & environmental ambience beds
    this.audio.updateListener(this.player.x, this.player.y, this.cameraAngle);
    let nearFireMeters = 999;
    for (const f of this.world.fires) {
      const dm = Math.hypot(f.x - this.player.x, f.y - this.player.y) / 20;
      if (dm < nearFireMeters) nearFireMeters = dm;
    }
    let unseenEnemyMeters = 999;
    if (this.state === 'PLAYING') {
      for (const e of this.world.enemies) {
        if (e.hp <= 0) continue;
        const dm = Math.hypot(e.x - this.player.x, e.y - this.player.y) / 20;
        if (dm < unseenEnemyMeters) unseenEnemyMeters = dm;
      }
    }
    const uiPaused = this.state !== 'PLAYING' || this.backpackOpen || this.baseModal !== 'none';
    this.audio.updateAmbience({
      weather: this.world.weather,
      paused: uiPaused,
      silent:
        this.state === 'INTRO' ||
        this.state === 'MENU' ||
        this.state === 'TRANSITION' ||
        (this.state === 'VICTORY' && this.suppressEndScreen),
      nearFireMeters,
      unseenEnemyMeters,
    });

    this.renderer.render({
      state: this.state,
      world: this.world,
      player: this.player,
      bullets: this.bullets,
      grenades: this.grenades,
      particles: this.particles,
      blood: this.blood,
      cameraX: this.cameraX,
      cameraY: this.cameraY,
      cameraAngle: this.cameraAngle,
      shake: this.shake,
      hurtTimer: this.hurtTimer,
      sectorCleared: this.sectorCleared,
      extractionTimer: this.extractionTimer,
      timeSec,
      zoom: this.zoom,
      settings: this.settings,
      aimPreview: this.aimPreview,
      firstPersonPitch: this.firstPersonPitch,
      sniperScoped: this.sniperScoped,
      hazards: this.hazards,
      flashlightOn: this.flashlightOn,
    });

    if (this.state === 'PLAYING' && !this.backpackOpen && this.baseModal === 'none') {
      this.emitSnapshot();
    } else if (this.settings.showFps && timestamp - this.lastUiFpsEmit >= 250) {
      this.lastUiFpsEmit = timestamp;
      this.emitSnapshot();
    }

    this.scheduleNextFrame();
  };

  private updatePlaying(dt: number): void {
    this.elapsedSeconds += dt;
    if (this.killStreakTimer > 0) {
      this.killStreakTimer = Math.max(0, this.killStreakTimer - dt);
      if (this.killStreakTimer <= 0) {
        this.killStreakCount = 0;
      }
    }
    if (this.world.obstacles.length !== this.lastObstacleCount) {
      this.lastObstacleCount = this.world.obstacles.length;
      this.navField.rebuildWalkability(this.world);
    }

    const p = this.player;
    p.grenadeCooldown = Math.max(0, p.grenadeCooldown - dt);
    this.frostSlowTimer = Math.max(0, this.frostSlowTimer - dt);
    this.staminaBoostTimer = Math.max(0, this.staminaBoostTimer - dt);
    this.adrenalineTimer = Math.max(0, this.adrenalineTimer - dt);
    const derived = this.syncPlayerDerivedStats();

    // Cornfield crouch stealth (Setor 01) & Arctic hydro chill / campfire warmth (Setor 03)
    const CORN_CENTERS: ReadonlyArray<readonly [number, number]> = [
      [560, 2040],
      [1420, 2040],
      [1260, 910],
    ];
    this.playerStealthed =
      Boolean(this.level.cornStealth) &&
      p.crouching &&
      CORN_CENTERS.some(([cx, cy]) => Math.hypot(p.x - cx, p.y - cy) < 88);

    const nearWarmFire = this.world.fires.some((f) => Math.hypot(p.x - f.x, p.y - f.y) < 135);
    this.playerChilled =
      Boolean(this.level.ambientCold) &&
      !nearWarmFire &&
      Math.abs(p.y - this.world.streamY) < this.world.streamHalfW + 175;
    const baseStaminaRegenMult = this.level.ambientCold
      ? nearWarmFire
        ? 1.35
        : this.playerChilled
          ? 0.55
          : 1.0
      : 1.0;
    const staminaRegenMult = baseStaminaRegenMult * derived.staminaRegenMult;

    for (const obj of this.world.objectives) {
      if (obj.hitFlash && obj.hitFlash > 0) {
        obj.hitFlash = Math.max(0, obj.hitFlash - dt);
      }
    }

    const move = this.input.getMoveVector(this.renderer.firstPerson);

    const prevJumpZ = p.jumpZ;
    const preSupportZ = getWalkableSupportOffsetZ(this.world, p.x, p.y, p.jumpZ, p.r);
    if (p.jumpZ > preSupportZ || p.jumpVz !== 0) {
      p.jumpZ += p.jumpVz * dt;
      p.jumpVz -= 620 * dt;

      // Check building ceiling collision when jumping from inside
      for (const o of this.world.obstacles) {
        if (o.type === 'building') {
          if (
            Math.abs(p.x - o.x) <= o.hw - 4 &&
            Math.abs(p.y - o.y) <= o.hd - 4
          ) {
            const ceilingZ = o.h + 2;
            if (p.jumpZ >= ceilingZ && prevJumpZ < ceilingZ) {
              p.jumpZ = ceilingZ;
              p.jumpVz = -35; // bounce down
            }
          }
        }
      }

      if (p.jumpZ <= preSupportZ && p.jumpVz <= 0) {
        p.jumpZ = preSupportZ;
        p.jumpVz = 0;
        if (prevJumpZ - preSupportZ > 2) {
          this.audio.play('land');
        }
      }
    }

    const prevX = p.x;
    const prevY = p.y;
    p.moving = false;
    let moveWorldAng: number | null = null;
    if (move.x !== 0 || move.y !== 0) {
      let wx: number;
      let wy: number;
      if (this.renderer.firstPerson) {
        const fwdX = Math.cos(p.ang);
        const fwdY = Math.sin(p.ang);
        const rightX = -Math.sin(p.ang);
        const rightY = Math.cos(p.ang);
        wx = move.x * rightX + -move.y * fwdX;
        wy = move.x * rightY + -move.y * fwdY;
      } else {
        const baseCamAng = Math.PI / 4 + this.cameraAngle;
        const fwdX = -Math.cos(baseCamAng);
        const fwdY = -Math.sin(baseCamAng);
        const rightX = Math.sin(baseCamAng);
        const rightY = -Math.cos(baseCamAng);
        wx = move.x * rightX + -move.y * fwdX;
        wy = move.x * rightY + -move.y * fwdY;
      }
      const len = Math.hypot(wx, wy);
      moveWorldAng = Math.atan2(wy, wx);
      const relAng = this.normalizeAngleDiff(moveWorldAng, p.ang);
      p.moveForwardDot = Math.cos(relAng);
      p.moveStrafeDot = Math.sin(relAng);
      const canSprint = move.sprinting && p.stamina > 0 && !p.tired && !p.crouching;
      p.sprinting = canSprint;
      const frostMult = this.frostSlowTimer > 0 ? 0.68 : 1.0;
      const baseSpeed =
        (canSprint ? 285 : p.crouching ? 118 : 175) * frostMult * derived.moveSpeedMult;
      p.x += (wx / len) * baseSpeed * dt;
      p.y += (wy / len) * baseSpeed * dt;
      p.moving = true;
      p.phase += dt * (canSprint ? 24 : p.crouching ? 11 : 16);

      if (canSprint) {
        p.stamina = Math.max(0, p.stamina - 30 * derived.sprintDrainMult * dt);
        if (p.stamina <= 0) p.tired = true;
      }

      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        this.stepTimer = canSprint ? 0.24 : p.crouching ? 0.44 : 0.33;
        this.audio.play('step');
      }
    } else {
      p.moveForwardDot = 0;
      p.moveStrafeDot = 0;
    }

    if (!p.sprinting || !p.moving) {
      p.sprinting = false;
      p.stamina = Math.min(p.maxStamina, p.stamina + 16 * staminaRegenMult * dt);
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
    if (this.level.isBaseHub) {
      for (const station of this.world.baseStations ?? []) {
        for (const collider of station.colliders) {
          const cx = station.x + collider.offsetX;
          const cy = station.y + collider.offsetY;
          const dx = p.x - cx;
          const dy = p.y - cy;
          const distance = Math.hypot(dx, dy);
          const minDistance = p.r + collider.radius;
          if (distance >= minDistance) continue;
          const normalX = distance > 0.001 ? dx / distance : 1;
          const normalY = distance > 0.001 ? dy / distance : 0;
          p.x = cx + normalX * minDistance;
          p.y = cy + normalY * minDistance;
        }
      }
    }
    const postSupportZ = getWalkableSupportOffsetZ(this.world, p.x, p.y, p.jumpZ, p.r);
    if (p.jumpZ < postSupportZ && postSupportZ - p.jumpZ <= 3) {
      p.jumpZ = postSupportZ;
      p.jumpVz = 0;
    } else if (p.jumpZ <= postSupportZ && p.jumpVz < 0) {
      p.jumpZ = postSupportZ;
      p.jumpVz = 0;
      if (prevJumpZ - postSupportZ > 2) {
        this.audio.play('land');
      }
    } else if (p.jumpZ > postSupportZ && p.jumpVz === 0) {
      p.jumpVz = -18;
    }
    this.stats.distanceMeters += Math.hypot(p.x - prevX, p.y - prevY) * 0.05;

    if (this.level.isTutorial) {
      if (this.tutorialStep === 1 && p.x > 356) {
        this.tutorialStep = 2;
        this.audio.play('pick');
        this.onNotify?.(
          '✅ Etapa 1/4: Cerca pulada! Mire no inimigo à frente e aperte [G] para jogar uma granada.',
        );
        this.emitSnapshot();
      }
      if (this.tutorialStep === 2 && p.grenades <= 0 && this.grenades.length === 0) {
        p.grenades = 3;
        this.onNotify?.('Granadas reabastecidas (+3)! Mire no alvo e aperte [G].');
        this.emitSnapshot();
      }
    }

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
              z: getTerrainHeight(this.world, v.x, v.y) + v.h * 0.85,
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
              z: getTerrainHeight(this.world, f.x, f.y) + f.z + 10,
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
    if (this.fireTickTimer <= 0 && p.jumpZ < 14) {
      for (const f of this.world.fires) {
        if (Math.hypot(p.x - f.x, p.y - f.y) < f.radius * 0.9) {
          this.fireTickTimer = 0.72;
          this.damagePlayer(6, 4, 0.22, true);
          this.notifyHazardWarning('🔥 Você está se queimando — afaste-se das chamas!');
          break;
        }
      }
    }

    // Aim via mobile twin-stick + smart auto-aim/assist, or desktop mouse ground raycast
    const activeWeaponCheck = this.getActiveWeapon().def.id;
    if (
      this.sniperScoped &&
      (activeWeaponCheck !== 'sniper_tatica' || p.reloadTimer > 0 || p.swapTimer > 0)
    ) {
      this.sniperScoped = false;
    }

    const baseCamAng = Math.PI / 4 + this.cameraAngle;
    const shiftRightX = Math.sin(baseCamAng);
    const shiftRightY = -Math.cos(baseCamAng);
    const leadX = this.renderer.firstPerson ? 0 : this.cameraLeadX;
    const leadY = this.renderer.firstPerson ? 0 : this.cameraLeadY;
    this.renderer.updateCamera(
      p.x - shiftRightX * this.menuShift + leadX,
      p.y - shiftRightY * this.menuShift + leadY,
      this.zoom,
      0,
      this.cameraAngle,
      p,
      this.firstPersonPitch,
      this.sniperScoped,
    );

    const touchAim = this.input.getAimInput();
    this.aimPreview = { active: false, length: 0 };
    this.touchAimHoldTimer = Math.max(0, this.touchAimHoldTimer - dt);
    const pGroundZ = getGroundWorldZ(this.world, p.x, p.y);
    let desktopAimTarget: { x: number; y: number } | null = null;
    let headTarget: { enemyId: number; x: number; y: number; dist: number } | null = null;

    if (this.renderer.firstPerson) {
      const lookSens = this.sniperScoped ? 0.42 : 1.0;
      const delta = this.input.consumeMouseDelta();
      if (Math.abs(delta.dx) > 0 || Math.abs(delta.dy) > 0) {
        p.ang += delta.dx * 0.0028 * lookSens;
        this.firstPersonPitch = Math.max(
          -0.72,
          Math.min(0.72, this.firstPersonPitch - delta.dy * 0.0024 * lookSens),
        );
      }

      // Edge-turn fallback on desktop when sandboxed iframe blocks Pointer Lock
      if (!this.input.isPointerLocked() && !this.input.isTouchAimMode() && this.input.hasMouseMoved()) {
        const { nx } = this.input.getNormalizedMousePos();
        if (Math.abs(nx) > 0.82) {
          const edgeRatio = (Math.abs(nx) - 0.82) / 0.18;
          p.ang += Math.sign(nx) * edgeRatio * 2.6 * lookSens * dt;
        }
      }

      // Mobile touch-drag look (swipe on right screen half or drag fire button)
      const touchLook = this.input.consumeTouchLookDelta();
      if (touchLook.dx !== 0 || touchLook.dy !== 0) {
        p.ang += touchLook.dx * 0.0055 * lookSens;
        this.firstPersonPitch = Math.max(
          -0.72,
          Math.min(0.72, this.firstPersonPitch - touchLook.dy * 0.0045 * lookSens),
        );
      }

      if (this.input.keys['arrowleft']) p.ang -= 2.6 * lookSens * dt;
      if (this.input.keys['arrowright']) p.ang += 2.6 * lookSens * dt;
      if (this.input.keys['arrowup'])
        this.firstPersonPitch = Math.min(0.72, this.firstPersonPitch + 1.8 * lookSens * dt);
      if (this.input.keys['arrowdown'])
        this.firstPersonPitch = Math.max(-0.72, this.firstPersonPitch - 1.8 * lookSens * dt);

      if (touchAim.active && touchAim.dragging) {
        p.ang += touchAim.x * dt * 3.4 * lookSens;
        this.firstPersonPitch = Math.max(
          -0.72,
          Math.min(0.72, this.firstPersonPitch - touchAim.y * dt * 2.2 * lookSens),
        );
      }
      // Keep aimPreview inactive in 1st person so red ground laser & ring stay hidden
    } else if (this.input.isTouchAimMode() || touchAim.active || touchAim.down) {
      if (touchAim.dragging) {
        const fwdX = -Math.cos(baseCamAng);
        const fwdY = -Math.sin(baseCamAng);
        const rightX = Math.sin(baseCamAng);
        const rightY = -Math.cos(baseCamAng);
        const aimWX = touchAim.x * rightX + -touchAim.y * fwdX;
        const aimWY = touchAim.x * rightY + -touchAim.y * fwdY;
        if (Math.hypot(aimWX, aimWY) > 0.001) {
          const rawAng = Math.atan2(aimWY, aimWX);
          this.touchAimHoldTimer = 1.65;
          // Magnetic cone assist (~16 deg) toward unobstructed threat when aiming
          const lock = this.findBestAutoAimTarget(650, rawAng, 0.28);
          if (lock) {
            p.ang = lock.ang;
            this.aimPreview = {
              active: true,
              length: lock.dist,
              targetX: lock.x,
              targetY: lock.y,
            };
          } else {
            p.ang = rawAng;
            this.aimPreview = { active: true, length: 440 };
          }
        }
      } else if (touchAim.active) {
        // Holding center of Aim Stick: lock onto closest unobstructed target without firing
        this.touchAimHoldTimer = 1.35;
        const lock = this.findBestAutoAimTarget(650);
        if (lock) {
          p.ang = lock.ang;
          this.aimPreview = {
            active: true,
            length: lock.dist,
            targetX: lock.x,
            targetY: lock.y,
          };
        } else {
          this.aimPreview = { active: true, length: 360 };
        }
      } else if (touchAim.down) {
        // Pressing standalone Shoot button
        if (this.touchAimHoldTimer > 0) {
          this.touchAimHoldTimer = Math.max(this.touchAimHoldTimer, 0.75);
          const coneLock = this.findBestAutoAimTarget(650, p.ang, 0.26);
          if (coneLock) {
            p.ang = coneLock.ang;
            this.aimPreview = {
              active: true,
              length: coneLock.dist,
              targetX: coneLock.x,
              targetY: coneLock.y,
            };
          } else {
            this.aimPreview = { active: true, length: 420 };
          }
        } else {
          const lock = this.findBestAutoAimTarget(650);
          if (lock) {
            p.ang = lock.ang;
            this.aimPreview = {
              active: true,
              length: lock.dist,
              targetX: lock.x,
              targetY: lock.y,
            };
          } else {
            if (moveWorldAng !== null) {
              p.ang = this.lerpAngle(p.ang, moveWorldAng, Math.min(1, dt * 14));
            }
            this.aimPreview = { active: true, length: 360 };
          }
        }
      } else if (this.touchAimHoldTimer > 0) {
        // Brief aim hold right after aiming so tapping Shoot hits exactly where aimed
        this.aimPreview = { active: true, length: 400 };
      } else if (moveWorldAng !== null) {
        p.ang = this.lerpAngle(p.ang, moveWorldAng, Math.min(1, dt * 12));
      }
    } else {
      this.input.consumeMouseDelta();
      headTarget = this.renderer.getThirdPersonHeadTarget(
        this.input.mouse.x,
        this.input.mouse.y,
        this.world.enemies,
        this.world,
      );
      if (headTarget) {
        desktopAimTarget = { x: headTarget.x, y: headTarget.y };
        p.ang = Math.atan2(headTarget.y - p.y, headTarget.x - p.x);
      } else {
        const aim = this.renderer.screenToWorldAim(
          this.input.mouse.x,
          this.input.mouse.y,
          false,
          pGroundZ + p.jumpZ,
        );
        desktopAimTarget = aim;
        p.ang = Math.atan2(aim.y - p.y, aim.x - p.x);
      }
    }

    // Smooth tactical camera look-ahead in 3rd-person sniper scope
    let targetLeadX = 0;
    let targetLeadY = 0;
    if (this.sniperScoped && !this.renderer.firstPerson) {
      if (desktopAimTarget) {
        const dx = (desktopAimTarget.x - p.x) * 0.28;
        const dy = (desktopAimTarget.y - p.y) * 0.28;
        const d = Math.hypot(dx, dy);
        const cap = 155;
        const s = d > cap ? cap / d : 1;
        targetLeadX = dx * s;
        targetLeadY = dy * s;
      } else {
        targetLeadX = Math.cos(p.ang) * 115;
        targetLeadY = Math.sin(p.ang) * 115;
      }
    }
    const leadSpeed = this.sniperScoped ? 7.5 : 9.5;
    this.cameraLeadX += (targetLeadX - this.cameraLeadX) * Math.min(1, dt * leadSpeed);
    this.cameraLeadY += (targetLeadY - this.cameraLeadY) * Math.min(1, dt * leadSpeed);

    p.fireCooldown -= dt;
    p.muzzleFlash -= dt;
    p.swapTimer = Math.max(0, p.swapTimer - dt);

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

    if (this.input.isFiring() && p.fireCooldown <= 0 && p.reloadTimer <= 0 && p.swapTimer <= 0) {
      if (weaponInst.ammoInMag > 0) {
        weaponInst.ammoInMag--;
        p.fireCooldown = weaponDef.fireInterval;
        p.muzzleFlash = 0.048;
        this.shake = Math.max(this.shake, weaponDef.recoilKick);
        this.audio.playShot(weaponDef.id);
        this.stats.shotsFired++;

        const spreadFactor = (p.crouching ? 0.65 : 1.0) * (this.sniperScoped ? 0.16 : 1.0);
        if (this.renderer.firstPerson) {
          const startZ = pGroundZ + (p.crouching ? 17 : 30) + p.jumpZ;
          for (let i = 0; i < weaponDef.pellets; i++) {
            const ang = p.ang + rnd(-weaponDef.spread * spreadFactor, weaponDef.spread * spreadFactor);
            const pitch = Math.max(
              -0.72,
              Math.min(
                0.72,
                this.firstPersonPitch + rnd(-weaponDef.spread * spreadFactor * 0.65, weaponDef.spread * spreadFactor * 0.65),
              ),
            );
            const cosP = Math.cos(pitch);
            const sinP = Math.sin(pitch);
            this.bullets.push({
              x: p.x + Math.cos(ang) * cosP * weaponDef.muzzleLength,
              y: p.y + Math.sin(ang) * cosP * weaponDef.muzzleLength,
              z: startZ + sinP * weaponDef.muzzleLength,
              vx: Math.cos(ang) * cosP * weaponDef.bulletSpeed,
              vy: Math.sin(ang) * cosP * weaponDef.bulletSpeed,
              vz: sinP * weaponDef.bulletSpeed,
              life: weaponDef.bulletLife,
              maxLife: weaponDef.bulletLife,
              damage: weaponDef.damage,
              impulse: weaponDef.hitImpulse,
              fromEnemy: false,
              color: weaponDef.color,
            });
          }
        } else if (this.world.hasRelief) {
          const aimX =
            this.aimPreview.targetX ??
            desktopAimTarget?.x ??
            p.x + Math.cos(p.ang) * 320;
          const aimY =
            this.aimPreview.targetY ??
            desktopAimTarget?.y ??
            p.y + Math.sin(p.ang) * 320;
          const startZ = pGroundZ + (p.crouching ? 12 : 17.6) + p.jumpZ;
          const targetZ = getGroundWorldZ(this.world, aimX, aimY) + (headTarget ? 29 : 17.6);
          const aimDist = Math.max(45, Math.hypot(aimX - p.x, aimY - p.y));
          const basePitch = Math.max(-0.65, Math.min(0.65, Math.atan2(targetZ - startZ, aimDist)));
          const cosP = Math.cos(basePitch);
          const sinP = Math.sin(basePitch);
          for (let i = 0; i < weaponDef.pellets; i++) {
            const ang = p.ang + rnd(-weaponDef.spread * spreadFactor, weaponDef.spread * spreadFactor);
            this.bullets.push({
              x: p.x + Math.cos(ang) * cosP * weaponDef.muzzleLength,
              y: p.y + Math.sin(ang) * cosP * weaponDef.muzzleLength,
              z: startZ + sinP * weaponDef.muzzleLength,
              vx: Math.cos(ang) * cosP * weaponDef.bulletSpeed,
              vy: Math.sin(ang) * cosP * weaponDef.bulletSpeed,
              vz: sinP * weaponDef.bulletSpeed,
              life: weaponDef.bulletLife,
              maxLife: weaponDef.bulletLife,
              damage: weaponDef.damage,
              impulse: weaponDef.hitImpulse,
              fromEnemy: false,
              color: weaponDef.color,
              headshotTargetId: headTarget?.enemyId,
              headshotMult: headTarget ? 1.75 : undefined,
            });
          }
        } else {
          for (let i = 0; i < weaponDef.pellets; i++) {
            const ang = p.ang + rnd(-weaponDef.spread * spreadFactor, weaponDef.spread * spreadFactor);
            this.bullets.push({
              x: p.x + Math.cos(ang) * weaponDef.muzzleLength,
              y: p.y + Math.sin(ang) * weaponDef.muzzleLength,
              vx: Math.cos(ang) * weaponDef.bulletSpeed,
              vy: Math.sin(ang) * weaponDef.bulletSpeed,
              life: weaponDef.bulletLife,
              maxLife: weaponDef.bulletLife,
              damage: weaponDef.damage,
              impulse: weaponDef.hitImpulse,
              fromEnemy: false,
              color: weaponDef.color,
              headshotTargetId: headTarget?.enemyId,
              headshotMult: headTarget ? 1.75 : undefined,
            });
          }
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
    this.updateGrenades(dt);
    this.updateHazards(dt);
    this.updateEnemies(dt);
    this.updateFauna(dt);
    this.updateParticles(dt);
    this.updatePickups();
    this.updateInteractionPrompt();
    if (!this.level.isTutorial || this.tutorialStep === 4) {
      this.updateExtraction(dt);
    }

    this.shake *= 0.86;
    this.hurtTimer = Math.max(0, this.hurtTimer - dt);
  }

  private normalizeAngleDiff(target: number, source: number): number {
    let diff = target - source;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return diff;
  }

  private lerpAngle(from: number, to: number, t: number): number {
    return from + this.normalizeAngleDiff(to, from) * t;
  }

  private hasLineOfSightToTarget(tx: number, ty: number): boolean {
    const px = this.player.x;
    const py = this.player.y;
    const dist = Math.hypot(tx - px, ty - py);
    const steps = Math.max(2, Math.min(12, Math.floor(dist / 36)));
    if (this.world.hasRelief) {
      const zA = getTerrainHeight(this.world, px, py) + 18;
      const zB = getTerrainHeight(this.world, tx, ty) + 18;
      for (let i = 1; i < steps; i++) {
        const frac = i / steps;
        const sx = px + (tx - px) * frac;
        const sy = py + (ty - py) * frac;
        const rayZ = zA + (zB - zA) * frac;
        if (getTerrainHeight(this.world, sx, sy) > rayZ - 2) return false;
        if (isPointBlocked(sx, sy, this.world.obstacles, rayZ, this.world)) return false;
      }
      return true;
    }
    for (let i = 1; i < steps; i++) {
      const frac = i / steps;
      const sx = px + (tx - px) * frac;
      const sy = py + (ty - py) * frac;
      if (isPointBlocked(sx, sy, this.world.obstacles)) return false;
    }
    return true;
  }

  private findBestAutoAimTarget(
    maxRange: number,
    preferredAngle?: number,
    maxConeRad?: number,
  ): { x: number; y: number; dist: number; ang: number } | null {
    const p = this.player;
    let best: { x: number; y: number; dist: number; ang: number } | null = null;
    let bestScore = Infinity;

    const consider = (tx: number, ty: number) => {
      const dx = tx - p.x;
      const dy = ty - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRange || dist < 1) return;
      const ang = Math.atan2(dy, dx);
      if (preferredAngle !== undefined && maxConeRad !== undefined) {
        const coneDiff = Math.abs(this.normalizeAngleDiff(ang, preferredAngle));
        if (coneDiff > maxConeRad) return;
        if (!this.hasLineOfSightToTarget(tx, ty)) return;
        const score = coneDiff * 420 + dist;
        if (score < bestScore) {
          bestScore = score;
          best = { x: tx, y: ty, dist, ang };
        }
      } else {
        if (!this.hasLineOfSightToTarget(tx, ty)) return;
        const facingDiff = Math.abs(this.normalizeAngleDiff(ang, p.ang));
        const score = dist + facingDiff * 55;
        if (score < bestScore) {
          bestScore = score;
          best = { x: tx, y: ty, dist, ang };
        }
      }
    };

    for (const e of this.world.enemies) {
      if (e.hp > 0) consider(e.x, e.y);
    }
    for (const f of this.world.fauna) {
      if (f.hostile && f.hp > 0) consider(f.x, f.y);
    }
    return best;
  }

  private updateBullets(dt: number): void {
    const p = this.player;
    for (const b of this.bullets) {
      if (b.fromEnemy) {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (b.z !== undefined && b.vz !== undefined) {
          b.z += b.vz * dt;
        }
        b.life -= dt;
        const groundAtB = getGroundWorldZ(this.world, b.x, b.y);
        if (b.z !== undefined && b.z <= groundAtB + 0.5) {
          b.life = 0;
          this.spawnBurst(b.x, b.y, groundAtB + 2, 4, '#d9986a', true);
        } else if (
          (b.z === undefined || b.z <= groundAtB + 42) &&
          this.tryHitDestructible(b.x, b.y, Math.max(1, Math.round(b.damage * 0.2)))
        ) {
          b.life = 0;
        } else if (isPointBlocked(b.x, b.y, this.world.obstacles, b.z, this.world)) {
          b.life = 0;
          this.spawnBurst(
            b.x,
            b.y,
            b.z !== undefined ? Math.max(groundAtB + 4, b.z) : 16,
            4,
            '#d9986a',
            b.z !== undefined,
          );
        } else if (Math.hypot(b.x - p.x, b.y - p.y) < p.r + 3) {
          const pGroundZ = getGroundWorldZ(this.world, p.x, p.y);
          const localZ = b.z !== undefined ? b.z - pGroundZ : undefined;
          const pMaxZ = (p.crouching ? 24 : 38) + p.jumpZ;
          const pMinZ = p.jumpZ - 4;
          if (localZ === undefined || (localZ >= pMinZ && localZ <= pMaxZ)) {
            b.life = 0;
            if (b.frostSlowSec && b.frostSlowSec > 0) {
              this.frostSlowTimer = Math.max(this.frostSlowTimer, b.frostSlowSec);
            }
            this.damagePlayer(b.damage, 6, 0.3);
          }
        }
        continue;
      }

      // Player bullet substeps for crisp hit detection (supports 3D pitch & terrain relief)
      for (let s = 0; s < 4 && b.life > 0; s++) {
        b.x += (b.vx * dt) / 4;
        b.y += (b.vy * dt) / 4;
        const groundAtB = getGroundWorldZ(this.world, b.x, b.y);
        if (b.z !== undefined && b.vz !== undefined) {
          b.z += (b.vz * dt) / 4;
          if (b.z <= groundAtB + 0.5) {
            b.life = 0;
            this.spawnBurst(b.x, b.y, groundAtB + 2, 4, '#c9c2a0', true);
            break;
          }
        }
        if (
          (b.z === undefined || b.z <= groundAtB + 42) &&
          this.tryHitObjectiveNest(b.x, b.y, b.damage)
        ) {
          b.life = 0;
          break;
        }
        if (
          (b.z === undefined || b.z <= groundAtB + 42) &&
          this.tryHitDestructible(b.x, b.y, Math.max(1, Math.round(b.damage * 0.1)))
        ) {
          b.life = 0;
          break;
        }
        if (isPointBlocked(b.x, b.y, this.world.obstacles, b.z, this.world)) {
          b.life = 0;
          this.spawnBurst(
            b.x,
            b.y,
            b.z !== undefined ? Math.max(groundAtB + 4, b.z) : 16,
            4,
            '#c9c2a0',
            b.z !== undefined,
          );
          this.audio.play('tink', {
            spatial: { x: b.x, y: b.y, family: 'impact' },
          });
          break;
        }
        for (const e of this.world.enemies) {
          const maxHitZ = e.isBoss ? 58 : e.kind === 'tank' ? 48 : 38;
          const enemyGroundZ = getGroundWorldZ(this.world, e.x, e.y);
          const localZ = b.z !== undefined ? b.z - enemyGroundZ : undefined;
          if (localZ !== undefined && (localZ < -4 || localZ > maxHitZ)) continue;
          if (e.hp > 0 && Math.hypot(e.x - b.x, e.y - b.y) < e.r + 4) {
            if (this.level.isTutorial && this.tutorialStep < 3) {
              b.life = 0;
              const burstZ = b.z !== undefined ? Math.max(groundAtB + 6, b.z) : 16;
              this.spawnBurst(b.x, b.y, burstZ, 5, '#ffd966', b.z !== undefined);
              this.audio.play('tink', { spatial: { x: e.x, y: e.y, family: 'impact' } });
              if (this.elapsedSeconds - this.lastTutorialWarnTime >= 2.0) {
                this.lastTutorialWarnTime = this.elapsedSeconds;
                this.onNotify?.(
                  this.tutorialStep === 1
                    ? 'Etapa 1/3: Pule a cerca primeiro com [Espaço]!'
                    : 'Treino de Granada: aperte [G] para eliminar este inimigo com granada!',
                );
              }
              break;
            }
            const headMinZ = e.isBoss ? 42 : e.kind === 'tank' ? 33 : 25;
            const isHeadshot =
              b.headshotTargetId === e.id ||
              (localZ !== undefined && localZ >= headMinZ);

            // Riot shield frontal deflection (headshots or flanking shots bypass shield)
            if (e.kind === 'shield' && !isHeadshot) {
              const incomingAng = Math.atan2(b.y - e.y, b.x - e.x);
              const shieldDiff = Math.abs(this.normalizeAngleDiff(incomingAng, e.ang));
              if (shieldDiff < 1.05) {
                const chipDmg = Math.max(0.18, b.damage * 0.1);
                e.hp -= chipDmg;
                e.alerted = true;
                b.life = 0;
                this.stats.hitsLanded++;
                this.stats.damageDealt += chipDmg;
                const burstZ = b.z !== undefined ? Math.max(groundAtB + 6, b.z) : 18;
                this.spawnBurst(b.x, b.y, burstZ, 6, '#ffd966', b.z !== undefined);
                this.audio.play('tink', { spatial: { x: e.x, y: e.y, family: 'impact' } });
                if (e.hp <= 0) {
                  this.handleEnemyKilled(e.x, e.y, e.r, e.kind);
                }
                break;
              }
            }

            const dmgMult = isHeadshot ? (b.headshotMult ?? 1.75) : 1;
            const actualDmg = b.damage * dmgMult;
            e.hp -= actualDmg;
            e.hitFlash = isHeadshot ? 0.16 : 0.11;
            e.alerted = true;
            const imp = (b.impulse ?? 0.01) * (e.isBoss ? 0.25 : 1.0);
            e.x += b.vx * imp;
            e.y += b.vy * imp;
            b.life = 0;
            this.stats.hitsLanded++;
            this.stats.damageDealt += actualDmg;
            const burstZ = b.z !== undefined ? Math.max(groundAtB + 6, b.z) : 16;
            this.spawnBurst(
              b.x,
              b.y,
              burstZ,
              isHeadshot ? 9 : 6,
              isHeadshot ? '#ffe066' : '#a8322a',
              b.z !== undefined,
            );
            if (isHeadshot) {
              this.spawnBurst(b.x, b.y, burstZ + 4, 5, '#c82820', b.z !== undefined);
            }

            if (e.hp <= 0) {
              this.handleEnemyKilled(e.x, e.y, e.r, e.kind);
            } else {
              this.audio.playConfirm('hit');
            }
            break;
          }
        }
        if (b.life > 0) {
          for (const f of this.world.fauna) {
            const localZ = b.z !== undefined ? b.z - getGroundWorldZ(this.world, f.x, f.y) : undefined;
            if (localZ !== undefined && (localZ < -4 || localZ > 28)) continue;
            if (f.hp > 0 && Math.hypot(f.x - b.x, f.y - b.y) < f.r + 5) {
              f.hp -= b.damage;
              f.hitFlash = 0.12;
              f.alerted = true;
              if (!f.hostile) f.fleeTimer = 2.8;
              const imp = (b.impulse ?? 0.008) * 0.8;
              f.x += b.vx * imp;
              f.y += b.vy * imp;
              b.life = 0;
              this.stats.hitsLanded++;
              this.stats.damageDealt += b.damage;
              this.spawnBurst(
                b.x,
                b.y,
                b.z !== undefined ? Math.max(groundAtB + 4, b.z) : 14,
                6,
                '#a8322a',
                b.z !== undefined,
              );

              if (f.hp <= 0) {
                this.handleFaunaKilled(f.x, f.y, f.r, f.kind);
              } else {
                this.audio.playConfirm('hit');
              }
              break;
            }
          }
        }
      }
      b.life -= dt;
    }

    this.bullets = this.bullets.filter((b) => b.life > 0);
    this.world.enemies = this.world.enemies.filter((e) => e.hp > 0);
    this.world.fauna = this.world.fauna.filter((f) => f.hp > 0);
  }

  private updateGrenades(dt: number): void {
    const ww = this.level.worldSize;
    for (const g of this.grenades) {
      g.fuse -= dt;
      const nextX = g.x + g.vx * dt;
      const nextY = g.y + g.vy * dt;
      const groundAtG = getTerrainHeight(this.world, g.x, g.y);

      if (
        nextX < 10 ||
        nextX > ww - 10 ||
        nextY < 10 ||
        nextY > ww - 10 ||
        (g.z - groundAtG < 36 && isPointBlocked(nextX, nextY, this.world.obstacles, g.z, this.world))
      ) {
        g.vx *= -0.45;
        g.vy *= -0.45;
        g.bounces++;
        this.audio.play('tink', { spatial: { x: g.x, y: g.y, family: 'impact' } });
      } else {
        g.x = nextX;
        g.y = nextY;
      }

      const prevVz = g.vz;
      g.vz -= 520 * dt;
      g.z += (prevVz + g.vz) * 0.5 * dt;
      const groundNow = getTerrainHeight(this.world, g.x, g.y);
      if (g.z <= groundNow + 2) {
        g.z = groundNow + 2;
        if (Math.abs(g.vz) > 45) {
          g.vz = Math.abs(g.vz) * 0.28;
          g.vx *= 0.24;
          g.vy *= 0.24;
          g.bounces++;
          this.audio.play('tink', { spatial: { x: g.x, y: g.y, family: 'impact' } });
        } else {
          g.vz = 0;
          const groundFriction = Math.pow(0.012, dt);
          g.vx *= groundFriction;
          g.vy *= groundFriction;
        }
      }

      if (g.fuse <= 0) {
        this.triggerExplosion(g.x, g.y, 175, 115);
      }
    }
    this.grenades = this.grenades.filter((g) => g.fuse > 0);
    this.world.enemies = this.world.enemies.filter((e) => e.hp > 0);
  }

  private tryHitDestructible(bx: number, by: number, chipDmg: number): boolean {
    for (const br of this.world.barrels) {
      if (br.destroyed) continue;
      if (Math.hypot(bx - br.x, by - br.y) <= br.r + 3) {
        br.hp -= chipDmg;
        this.spawnBurst(bx, by, 14, 5, '#e6c268');
        this.audio.play('tink', { spatial: { x: bx, y: by, family: 'impact' } });
        if (br.hp <= 0) {
          br.destroyed = true;
          this.navField.refreshArea(this.world, br.x, br.y, br.r + 28);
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
        this.audio.play('tink', { spatial: { x: bx, y: by, family: 'impact' } });
        if (v.hp <= 0) {
          v.destroyed = true;
          this.triggerExplosion(v.x, v.y, 175, 110);
        }
        return true;
      }
    }

    return false;
  }

  private areAllObjectivesCompleted(): boolean {
    return this.world.objectives.length === 0 || this.world.objectives.every((o) => o.completed);
  }

  private checkImmediateSectorClear(): void {
    if (this.sectorCleared) return;
    if (!this.areAllObjectivesCompleted()) return;
    if (this.level.hasBoss) {
      if (this.bossSpawned && !this.activeBoss && this.world.enemies.length === 0) {
        this.sectorCleared = true;
        this.audio.play('win');
        this.onNotify?.('Setor liberado! Dirija-se à zona de extração.');
      }
    } else if (this.world.enemies.length === 0) {
      this.sectorCleared = true;
      this.audio.play('win');
      this.onNotify?.('Setor liberado! Dirija-se à zona de extração.');
    }
  }

  private completeNestObjective(obj: MissionObjectiveNode): void {
    if (obj.completed) return;
    obj.completed = true;
    obj.hp = 0;
    this.audio.play('explosion', { spatial: { x: obj.x, y: obj.y, family: 'explosion' } });
    this.spawnBurst(obj.x, obj.y, 22, 24, '#92e854');
    this.spawnBurst(obj.x, obj.y, 16, 14, '#df4b24');
    const nestRoll = Math.random();
    if (nestRoll < 0.45) {
      this.dropPickupSafe(obj.x, obj.y, { kind: 'ammo', amount: 20 });
    } else if (nestRoll < 0.8) {
      const rewardItem: BackpackItemId = Math.random() < 0.5 ? 'bandagem' : 'energetico';
      this.dropPickupSafe(obj.x, obj.y, { kind: 'item', itemId: rewardItem, amount: 1 });
    } else {
      this.dropPickupSafe(obj.x, obj.y, { kind: 'medkit', itemId: 'medkit', amount: 1 });
    }
    const done = this.world.objectives.filter((o) => o.completed).length;
    const total = this.world.objectives.length;
    if (done >= total) {
      this.onNotify?.(`Todos os ninhos biológicos destruídos (${done}/${total})!`);
    } else {
      this.onNotify?.(`Ninho destruído! (${done}/${total})`);
    }
    this.checkImmediateSectorClear();
    this.emitSnapshot();
  }

  private tryHitObjectiveNest(bx: number, by: number, dmg: number): boolean {
    for (const obj of this.world.objectives) {
      if (obj.kind !== 'nest' || obj.completed) continue;
      if (Math.hypot(bx - obj.x, by - obj.y) <= obj.r + 5) {
        obj.hp = Math.max(0, (obj.hp ?? 24) - dmg);
        obj.hitFlash = 0.14;
        this.spawnBurst(bx, by, 14, 5, '#92e854');
        this.audio.playConfirm('hit');
        if (obj.hp <= 0) {
          this.completeNestObjective(obj);
        }
        return true;
      }
    }
    return false;
  }

  private updateHazards(dt: number): void {
    const p = this.player;
    this.acidTickTimer = Math.max(0, this.acidTickTimer - dt);
    for (const h of this.hazards) {
      h.timer -= dt;
      if (h.kind === 'mortar') {
        if (h.timer <= 0 && !h.detonated) {
          h.detonated = true;
          this.audio.play('explosion', { spatial: { x: h.x, y: h.y, family: 'explosion' } });
          this.shake = Math.max(this.shake, 11);
          this.spawnBurst(h.x, h.y, 16, 22, '#ff7a30');
          this.spawnBurst(h.x, h.y, 24, 12, '#4c4640');
          const dp = Math.hypot(p.x - h.x, p.y - h.y);
          if (dp < h.radius) {
            const pDmg = Math.round(26 * (1 - (dp / h.radius) * 0.45));
            if (pDmg > 0) this.damagePlayer(pDmg, 10, 0.34);
          }
          for (const e of this.world.enemies) {
            if (e.hp <= 0 || e.isBoss) continue;
            if (Math.hypot(e.x - h.x, e.y - h.y) < h.radius) {
              e.hp -= 12;
              e.hitFlash = 0.14;
              if (e.hp <= 0) {
                this.handleEnemyKilled(e.x, e.y, e.r, e.kind);
              }
            }
          }
        }
      } else if (h.kind === 'acid' && h.timer > 0) {
        if (
          Math.hypot(p.x - h.x, p.y - h.y) < h.radius &&
          p.jumpZ < 10 &&
          this.acidTickTimer <= 0
        ) {
          this.acidTickTimer = 0.45;
          this.damagePlayer(6, 3, 0.16);
          this.notifyHazardWarning('☢ Poça tóxica — saia da área verde!');
        }
      }
    }
    this.hazards = this.hazards.filter(
      (h) => (h.kind === 'mortar' ? !h.detonated : h.timer > 0),
    );
  }

  private triggerExplosion(
    x: number,
    y: number,
    radius: number,
    damage: number,
    isChain = false,
  ): void {
    this.stats.explosionsTriggered++;
    this.audio.play('explosion', {
      spatial: { x, y, family: 'explosion' },
    });
    this.shake = Math.max(this.shake, 13);
    const [b1, b2, b3] = isChain ? [14, 10, 7] : [22, 16, 12];
    this.spawnBurst(x, y, 16, b1, '#ff9830');
    this.spawnBurst(x, y, 22, b2, '#df4b24');
    this.spawnBurst(x, y, 26, b3, '#44423f');

    for (const obj of this.world.objectives) {
      if (obj.kind !== 'nest' || obj.completed) continue;
      const d = Math.hypot(obj.x - x, obj.y - y);
      if (d < radius + obj.r) {
        const dmg = Math.round(damage * (1 - (d / (radius + obj.r)) * 0.45));
        obj.hp = Math.max(0, (obj.hp ?? 24) - dmg);
        obj.hitFlash = 0.16;
        if (obj.hp <= 0) {
          this.completeNestObjective(obj);
        }
      }
    }

    for (const e of this.world.enemies) {
      if (e.hp <= 0) continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < radius) {
        const falloff = 1 - (d / radius) * 0.55;
        const dmg = Math.round(damage * falloff);
        e.hp -= dmg;
        e.hitFlash = 0.16;
        e.alerted = true;
        this.stats.damageDealt += dmg;
        if (e.hp <= 0) {
          this.handleEnemyKilled(e.x, e.y, e.r, e.kind);
        }
      }
    }

    for (const f of this.world.fauna) {
      if (f.hp <= 0) continue;
      const d = Math.hypot(f.x - x, f.y - y);
      if (d < radius) {
        const falloff = 1 - (d / radius) * 0.55;
        const dmg = Math.round(damage * falloff);
        f.hp -= dmg;
        f.hitFlash = 0.16;
        f.alerted = true;
        if (!f.hostile) f.fleeTimer = 3.0;
        this.stats.damageDealt += dmg;
        if (f.hp <= 0) {
          this.handleFaunaKilled(f.x, f.y, f.r, f.kind);
        }
      }
    }
    if (!isChain) {
      this.world.fauna = this.world.fauna.filter((f) => f.hp > 0);
    }

    const dp = Math.hypot(this.player.x - x, this.player.y - y);
    if (dp < radius * 0.85) {
      const pDmg = Math.round(32 * (1 - (dp / (radius * 0.85)) * 0.6));
      if (pDmg > 0) this.damagePlayer(pDmg, 11, 0.38);
    }

    // Chain-detonate nearby explosive barrels & vehicles (incremental nav refresh per destroyed barrel)
    for (const br of this.world.barrels) {
      if (!br.destroyed && br.explosive && Math.hypot(br.x - x, br.y - y) < radius * 0.78) {
        br.destroyed = true;
        this.navField.refreshArea(this.world, br.x, br.y, br.r + 28);
        this.triggerExplosion(br.x, br.y, 140, 85, true);
      }
    }
    for (const v of this.world.vehicles) {
      if (!v.destroyed && Math.hypot(v.x - x, v.y - y) < radius * 0.78) {
        v.destroyed = true;
        this.triggerExplosion(v.x, v.y, 165, 95, true);
      }
    }
  }

  private handleEnemyKilled(ex: number, ey: number, er: number, kind?: EnemyKind): void {
    this.kills++;
    if (kind) {
      this.stats.enemiesByKind[kind] = (this.stats.enemiesByKind[kind] ?? 0) + 1;
    }
    this.killStreakCount++;
    this.killStreakTimer = 4.5;
    if (this.killStreakCount > this.stats.maxKillStreak) {
      this.stats.maxKillStreak = this.killStreakCount;
    }
    this.blood.push({
      x: ex,
      y: ey,
      r: er * rnd(1.0, 1.55),
      rot: rnd(0, Math.PI * 2),
    });
    if (this.blood.length > 70) this.blood.shift();
    this.spawnBurst(ex, ey, 20, 14, kind === 'bloater' ? '#8ef052' : '#8a2a22');
    this.audio.playConfirm('kill');
    this.audio.play('die', {
      spatial: {
        x: ex,
        y: ey,
        family:
          kind === 'boss_alfa' ||
          kind === 'boss_beta' ||
          kind === 'boss_omega' ||
          kind === 'boss_nemesis'
            ? 'boss'
            : 'enemy',
        occluded: !this.hasLineOfSightToTarget(ex, ey),
      },
    });

    // Bloater toxic acid-spore detonation on death
    if (kind === 'bloater') {
      const blastRad = 135;
      this.audio.play('explosion', { spatial: { x: ex, y: ey, family: 'explosion' } });
      this.shake = Math.max(this.shake, 9);
      this.spawnBurst(ex, ey, 18, 22, '#8ef052');
      this.spawnBurst(ex, ey, 24, 14, '#4ea628');
      const dp = Math.hypot(this.player.x - ex, this.player.y - ey);
      if (dp < blastRad) {
        const dmg = Math.round(24 * (1 - dp / (blastRad * 1.4)));
        if (dmg > 0) this.damagePlayer(dmg, 9, 0.32);
      }
      for (const other of this.world.enemies) {
        if (other.hp <= 0) continue;
        if (Math.hypot(other.x - ex, other.y - ey) < 125) {
          other.hp -= 3.5;
          other.hitFlash = 0.14;
          if (other.hp <= 0) {
            this.handleEnemyKilled(other.x, other.y, other.r, other.kind);
          }
        }
      }
    }

    if (!this.level.isTutorial) {
      if (Math.random() < BALANCE_CONFIG.enemyAmmoDropChance) {
        this.dropPickupSafe(ex, ey, {
          kind: 'ammo',
          amount: BALANCE_CONFIG.enemyAmmoDropAmount,
        });
      }
      if (Math.random() < BALANCE_CONFIG.enemySupplyDropChance) {
        const dropItemId = rollEnemySupplyDrop(this.level.stageIndex);
        this.dropPickupSafe(ex + rnd(-16, 16), ey + rnd(-16, 16), {
          kind: 'item',
          itemId: dropItemId,
          amount: 1,
        });
      }
    } else {
      if (this.tutorialStep === 2) {
        this.tutorialStep = 3;
        this.audio.play('pick_med');
        this.onNotify?.(
          '✅ Etapa 2/4: Alvo destruído com granada! Agora elimine o último inimigo ATIRANDO!',
        );
        const def = ENEMY_DEFS.shambler;
        const nextEnemy: EnemyInstance = {
          id: 2,
          kind: 'shambler',
          x: 740,
          y: 480,
          r: def.radius,
          sc: def.scale,
          hp: 25,
          maxHp: 25,
          speed: 50,
          detectRadius: 480,
          alerted: true,
          hasGrowled: false,
          attackCooldown: 0,
          fireCooldown: 99,
          hitFlash: 0,
          ang: Math.PI,
          wanderTimer: 0,
          wanderAngle: Math.PI,
          wandering: false,
          phase: 0,
          moving: false,
          flankSide: 1,
          flankPhase: 0,
          unstuckTimer: 0,
          unstuckAngle: 0,
          stuckCheckX: 740,
          stuckCheckY: 480,
          stuckElapsed: 0,
          losClear: true,
        };
        this.world.enemies.push(nextEnemy);
        this.spawnBurst(740, 480, 20, 16, '#ffd866');
        this.emitSnapshot();
      } else if (this.tutorialStep === 3) {
        this.tutorialStep = 4;
        this.sectorCleared = true;
        this.audio.play('win');
        this.onNotify?.(
          '✅ Etapa 3/4: Alvo eliminado! Entre na zona verde de extração e aguarde 3s para voltar ao menu.',
        );
        this.emitSnapshot();
      }
    }

    if (this.level.hasBoss) {
      const bossKind = this.level.bossConfig?.kind ?? 'boss_alfa';
      const isBossKill =
        kind === bossKind ||
        kind === 'boss_alfa' ||
        kind === 'boss_beta' ||
        kind === 'boss_omega' ||
        kind === 'boss_nemesis';
      if (isBossKill) {
        this.activeBoss = null;
        this.audio.play('win');
        this.shake = 0.65;
        this.spawnBurst(ex, ey, 35, 45, '#ff3b30');
        this.spawnBurst(ex, ey, 35, 35, '#ffcc00');
        if (this.areAllObjectivesCompleted()) {
          this.sectorCleared = true;
          this.onNotify?.('Chefe aniquilado! Dirija-se à zona de extração para finalizar a fase.');
        } else {
          this.onNotify?.('Chefe aniquilado! Conclua os objetivos restantes para liberar a extração.');
        }
      } else {
        this.commonEnemiesKilledInSector++;
        const triggerKills = this.level.bossSpawnKillCount ?? this.level.enemyCount;
        if (this.commonEnemiesKilledInSector >= triggerKills && !this.bossSpawned) {
          this.spawnBoss();
        }
      }
    }
  }

  private spawnBoss(): void {
    if (this.bossSpawned) return;
    this.bossSpawned = true;
    const cfg = this.level.bossConfig;
    const kind = cfg?.kind ?? 'boss_alfa';
    const bossDef = ENEMY_DEFS[kind] ?? ENEMY_DEFS.boss_alfa;
    const bossSpawnX = cfg?.spawnPos.x ?? (this.world.railHalfW > 0 ? this.world.railX : this.level.worldSize * 0.5);
    const bossSpawnY = cfg?.spawnPos.y ?? 1250;
    const bossHp = cfg?.hp ?? bossDef.maxHp;
    const boss: EnemyInstance = {
      id: 9999,
      kind,
      x: bossSpawnX,
      y: bossSpawnY,
      r: bossDef.radius,
      sc: bossDef.scale,
      hp: bossHp,
      maxHp: bossHp,
      speed: cfg?.speed ?? bossDef.speedRange[0],
      detectRadius: bossDef.detectRadius,
      alerted: true,
      hasGrowled: true,
      attackCooldown: 0,
      fireCooldown: 1.35,
      hitFlash: 0,
      ang: Math.PI,
      wanderTimer: 0,
      wanderAngle: 0,
      wandering: false,
      phase: 0,
      moving: false,
      flankSide: 1,
      flankPhase: 0,
      unstuckTimer: 0,
      unstuckAngle: 0,
      stuckCheckX: bossSpawnX,
      stuckCheckY: bossSpawnY,
      stuckElapsed: 0,
      losClear: false,
      isBoss: true,
      bossName: cfg?.name ?? bossDef.label,
    };
    this.world.enemies.push(boss);
    this.activeBoss = boss;
    this.shake = 0.55;
    this.audio.play('boss_roar', {
      spatial: { x: bossSpawnX, y: bossSpawnY, family: 'boss' },
    });
    this.emitSnapshot();
  }


  private handleFaunaKilled(fx: number, fy: number, fr: number, kind?: FaunaKind): void {
    this.stats.faunaKilled++;
    const meatAmount = rollFaunaMeatDropCount(kind);
    if (meatAmount > 0) {
      this.dropPickupSafe(fx, fy, {
        kind: 'item',
        itemId: 'carne_crua',
        amount: meatAmount,
      });
    }
    this.blood.push({
      x: fx,
      y: fy,
      r: fr * rnd(0.9, 1.35),
      rot: rnd(0, Math.PI * 2),
    });
    if (this.blood.length > 70) this.blood.shift();
    this.spawnBurst(fx, fy, 16, 12, '#8a2a22');
    this.audio.playConfirm('kill');
    this.audio.play('die', {
      spatial: { x: fx, y: fy, family: 'enemy' },
    });
  }

  private spawnReinforcementEnemy(kind: EnemyKind, x: number, y: number): void {
    const def = ENEMY_DEFS[kind] ?? ENEMY_DEFS.shambler;
    const hpMult = this.level.enemyHpMult ?? 1;
    const speedMult = this.level.enemySpeedMult ?? 1;
    const scaleMult = this.level.enemyScaleMult ?? 1;
    const sc = def.scale * scaleMult;
    const enemy: EnemyInstance = {
      id: this.nextDynamicEnemyId++,
      kind,
      x,
      y,
      r: def.radius * scaleMult,
      sc,
      hp: Math.max(1, Math.round(def.maxHp * hpMult)),
      maxHp: Math.max(1, Math.round(def.maxHp * hpMult)),
      speed: rnd(def.speedRange[0], def.speedRange[1]) * speedMult,
      detectRadius: def.detectRadius * 1.4,
      alerted: true,
      hasGrowled: false,
      attackCooldown: 0,
      fireCooldown: rnd(0.5, 1.3),
      hitFlash: 0,
      ang: Math.atan2(this.player.y - y, this.player.x - x),
      wanderTimer: 0,
      wanderAngle: 0,
      wandering: false,
      phase: 0,
      moving: false,
      flankSide: Math.random() < 0.5 ? 1 : -1,
      flankPhase: rnd(0, Math.PI * 2),
      unstuckTimer: 0,
      unstuckAngle: 0,
      stuckCheckX: x,
      stuckCheckY: y,
      stuckElapsed: 0,
      losClear: false,
    };
    this.world.enemies.push(enemy);
    this.enemiesTotal++;
  }

  private updateBossAbility(e: EnemyInstance, dist: number, dt: number): void {
    if (!e.isBoss || !e.alerted) return;
    const p = this.player;

    if (e.kind === 'boss_alfa') {
      if (e.dashTimer && e.dashTimer > 0) {
        e.dashTimer = Math.max(0, e.dashTimer - dt);
        // Smash destructible cover (crates, fences, barrels) in dash path
        let navDirty = false;
        for (let i = this.world.obstacles.length - 1; i >= 0; i--) {
          const o = this.world.obstacles[i];
          if (o.type === 'crate' || o.type === 'fence') {
            if (Math.hypot(e.x - o.x, e.y - o.y) < e.r + Math.max(o.hw, o.hd) + 12) {
              this.spawnBurst(o.x, o.y, 18, 12, '#8b6a46');
              this.audio.play('tink', { spatial: { x: o.x, y: o.y, family: 'impact' } });
              this.world.obstacles.splice(i, 1);
              navDirty = true;
            }
          } else if (o.type === 'barrel' && !o.destroyed) {
            if (Math.hypot(e.x - o.x, e.y - o.y) < e.r + o.r + 12) {
              o.destroyed = true;
              navDirty = true;
              if (o.explosive) this.triggerExplosion(o.x, o.y, 145, 95);
            }
          }
        }
        if (navDirty) {
          this.lastObstacleCount = this.world.obstacles.length;
          this.navField.refreshArea(this.world, e.x, e.y, e.r + 95);
        }
        if (dist < p.r + e.r + 8 && e.attackCooldown <= 0) {
          e.attackCooldown = 0.65;
          this.damagePlayer(26, 11, 0.38);
        }
        return;
      }

      if (e.telegraphTimer && e.telegraphTimer > 0) {
        e.telegraphTimer = Math.max(0, e.telegraphTimer - dt);
        if (e.telegraphTimer <= 0) {
          e.dashTimer = 0.44;
          e.dashAng = e.telegraphAng ?? Math.atan2(p.y - e.y, p.x - e.x);
          this.audio.play('boss_roar', { spatial: { x: e.x, y: e.y, family: 'boss' } });
        }
        return;
      }

      e.abilityCooldown = (e.abilityCooldown ?? 4.2) - dt;
      if (e.abilityCooldown <= 0 && e.losClear && dist < 430 && dist > 85) {
        e.abilityCooldown = 5.4;
        e.telegraphTimer = 0.85;
        e.telegraphAng = Math.atan2(p.y - e.y, p.x - e.x);
      }
      return;
    }

    if (e.kind === 'boss_beta') {
      e.abilityCooldown = (e.abilityCooldown ?? 3.2) - dt;
      if (e.abilityCooldown <= 0 && e.losClear && dist < 590) {
        e.abilityCooldown = 3.8;
        const baseAng = Math.atan2(p.y - e.y, p.x - e.x);
        const projSpeed = 460;
        const eGroundZ = this.world.hasRelief ? getTerrainHeight(this.world, e.x, e.y) : 0;
        const pGroundZ = this.world.hasRelief ? getTerrainHeight(this.world, p.x, p.y) : 0;
        const startZ = eGroundZ + 22;
        const targetZ = pGroundZ + (p.crouching ? 12 : 18) + p.jumpZ;
        const pitch = this.world.hasRelief
          ? Math.max(-0.6, Math.min(0.6, Math.atan2(targetZ - startZ, Math.max(40, dist))))
          : 0;
        const cosP = Math.cos(pitch);
        const sinP = Math.sin(pitch);

        for (const offset of [-0.24, 0, 0.24]) {
          const ang = baseAng + offset;
          this.bullets.push({
            x: e.x + Math.cos(ang) * cosP * 24,
            y: e.y + Math.sin(ang) * cosP * 24,
            z: this.world.hasRelief ? startZ + sinP * 24 : undefined,
            vx: Math.cos(ang) * cosP * projSpeed,
            vy: Math.sin(ang) * cosP * projSpeed,
            vz: this.world.hasRelief ? sinP * projSpeed : undefined,
            life: 1.5,
            maxLife: 1.5,
            damage: 14,
            fromEnemy: true,
            color: '#5ee6ff',
            frostSlowSec: 2.8,
          });
        }
        this.audio.play('efire', { spatial: { x: e.x, y: e.y, family: 'boss' } });
      }
      return;
    }

    if (e.kind === 'boss_omega') {
      if (!e.summonTriggered && e.hp <= e.maxHp * 0.65) {
        e.summonTriggered = true;
        this.audio.play('boss_roar', { spatial: { x: e.x, y: e.y, family: 'boss' } });
        this.onNotify?.('⚠ Alvo Ômega convocou lobos mutantes!');
        for (const sign of [-1, 1]) {
          const sx = Math.max(60, Math.min(this.level.worldSize - 60, e.x + sign * 85));
          const sy = Math.max(60, Math.min(this.level.worldSize - 60, e.y + 45));
          this.world.fauna.push({
            id: this.nextDynamicEnemyId++,
            kind: 'lobo',
            x: sx,
            y: sy,
            r: 13,
            hp: 10,
            maxHp: 10,
            speed: 148,
            ang: Math.atan2(p.y - sy, p.x - sx),
            phase: 0,
            moving: false,
            hostile: true,
            alerted: true,
            wanderAng: 0,
            wanderTimer: 0,
            fleeTimer: 0,
            attackCooldown: 0,
            hitFlash: 0,
            scale: 1.0,
            seed: this.nextDynamicEnemyId * 37,
          });
        }
      }

      e.abilityCooldown = (e.abilityCooldown ?? 3.6) - dt;
      if (e.abilityCooldown <= 0 && dist < 740) {
        e.abilityCooldown = 5.2;
        for (let i = 0; i < 2; i++) {
          const jx = i === 0 ? 0 : rnd(-95, 95);
          const jy = i === 0 ? 0 : rnd(-95, 95);
          this.hazards.push({
            id: this.nextHazardId++,
            kind: 'mortar',
            x: Math.max(50, Math.min(this.level.worldSize - 50, p.x + jx)),
            y: Math.max(50, Math.min(this.level.worldSize - 50, p.y + jy)),
            radius: 85,
            timer: 1.9,
            maxTimer: 1.9,
          });
        }
        this.audio.play('efire', { spatial: { x: e.x, y: e.y, family: 'boss' } });
        this.notifyHazardWarning('⚠ Alvo Ômega lançou morteiros — saia da zona vermelha!');
      }
      return;
    }

    if (e.kind === 'boss_nemesis') {
      if (e.phaseStage !== 2 && e.hp <= e.maxHp * 0.5) {
        e.phaseStage = 2;
        e.speed *= 1.18;
        this.spawnBurst(e.x, e.y, 28, 30, '#c44dff');
        this.audio.play('boss_roar', { spatial: { x: e.x, y: e.y, family: 'boss' } });
        this.onNotify?.('⚠ ALVO NÊMESIS: FASE 2 — FÚRIA TÓXICA E REFORÇOS!');
        const ww = this.level.worldSize;
        this.spawnReinforcementEnemy('runner', Math.max(70, Math.min(ww - 70, e.x - 90)), Math.max(70, Math.min(ww - 70, e.y + 70)));
        this.spawnReinforcementEnemy('shield', Math.max(70, Math.min(ww - 70, e.x + 90)), Math.max(70, Math.min(ww - 70, e.y + 70)));
      }

      e.abilityCooldown = (e.abilityCooldown ?? 3.4) - dt;
      if (e.abilityCooldown <= 0 && dist < 720) {
        const phase2 = e.phaseStage === 2;
        e.abilityCooldown = phase2 ? 3.1 : 4.5;
        const poolCount = phase2 ? 2 : 1;
        for (let i = 0; i < poolCount; i++) {
          const jx = i === 0 ? 0 : rnd(-110, 110);
          const jy = i === 0 ? 0 : rnd(-110, 110);
          this.hazards.push({
            id: this.nextHazardId++,
            kind: 'acid',
            x: Math.max(50, Math.min(this.level.worldSize - 50, p.x + jx)),
            y: Math.max(50, Math.min(this.level.worldSize - 50, p.y + jy)),
            radius: 78,
            timer: 6.5,
            maxTimer: 6.5,
          });
        }
        this.audio.play('efire', { spatial: { x: e.x, y: e.y, family: 'boss' } });
      }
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
          this.audio.play(e.isBoss ? 'boss_roar' : 'growl', {
            spatial: {
              x: e.x,
              y: e.y,
              family: e.isBoss ? 'boss' : 'enemy',
              occluded: !e.losClear,
            },
          });
        },
        { playerStealthed: this.playerStealthed },
      );

      e.x += Math.cos(steering.moveAngle) * steering.speed * dt;
      e.y += Math.sin(steering.moveAngle) * steering.speed * dt;
      e.ang = steering.aimAngle;
      e.moving = steering.speed > 0;
      const prevStep = Math.floor(e.phase / Math.PI);
      e.phase += dt * (steering.speed / 9);
      if (e.moving && dist < 340 && Math.floor(e.phase / Math.PI) !== prevStep) {
        this.audio.play('step', {
          spatial: {
            x: e.x,
            y: e.y,
            family: 'step',
            occluded: !e.losClear,
          },
        });
      }

      if (e.isBoss) {
        this.updateBossAbility(e, dist, dt);
      }

      if (steering.shouldFire) {
        e.fireCooldown -= dt;
        if (e.kind === 'sniper') {
          e.snipeLockTimer = e.fireCooldown <= 0.9 && e.fireCooldown > 0 ? e.fireCooldown : 0;
        }
        if (e.fireCooldown <= 0) {
          e.snipeLockTimer = 0;
          const [minCd, maxCd] = def.fireCooldownRange ?? [1.4, 2.2];
          e.fireCooldown = rnd(minCd, maxCd);
          const jitter = e.kind === 'sniper' ? 0.02 : 0.08;
          const ang = e.ang + rnd(-jitter, jitter);
          const projSpeed = def.projectileSpeed ?? 480;
          if (this.world.hasRelief) {
            const eGroundZ = getTerrainHeight(this.world, e.x, e.y);
            const pGroundZ = getTerrainHeight(this.world, p.x, p.y);
            const startZ = eGroundZ + 18;
            const targetZ = pGroundZ + (p.crouching ? 12 : 18) + p.jumpZ;
            const aimDist = Math.max(40, dist);
            const pitch = Math.max(-0.65, Math.min(0.65, Math.atan2(targetZ - startZ, aimDist)));
            const cosP = Math.cos(pitch);
            const sinP = Math.sin(pitch);
            this.bullets.push({
              x: e.x + Math.cos(ang) * cosP * 20,
              y: e.y + Math.sin(ang) * cosP * 20,
              z: startZ + sinP * 20,
              vx: Math.cos(ang) * cosP * projSpeed,
              vy: Math.sin(ang) * cosP * projSpeed,
              vz: sinP * projSpeed,
              life: 1.5,
              maxLife: 1.5,
              damage: def.projectileDamage ?? 8,
              fromEnemy: true,
              color: e.kind === 'sniper' ? '#ff3838' : '#ff6a4a',
            });
          } else {
            this.bullets.push({
              x: e.x + Math.cos(ang) * 20,
              y: e.y + Math.sin(ang) * 20,
              vx: Math.cos(ang) * projSpeed,
              vy: Math.sin(ang) * projSpeed,
              life: 1.5,
              maxLife: 1.5,
              damage: def.projectileDamage ?? 8,
              fromEnemy: true,
              color: e.kind === 'sniper' ? '#ff3838' : '#ff6a4a',
            });
          }
          this.audio.play('efire', {
            spatial: {
              x: e.x,
              y: e.y,
              family: e.isBoss ? 'boss' : 'enemy',
              occluded: !e.losClear,
            },
          });
        }
      } else if (e.kind === 'sniper') {
        e.snipeLockTimer = 0;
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

  private updateFauna(dt: number): void {
    const p = this.player;
    for (const f of this.world.fauna) {
      f.hitFlash = Math.max(0, f.hitFlash - dt);
      f.attackCooldown = Math.max(0, f.attackCooldown - dt);

      const dx = p.x - f.x;
      const dy = p.y - f.y;
      const dist = Math.hypot(dx, dy);
      const toPlayerAng = Math.atan2(dy, dx);

      let moveSpeed = 0;
      let moveAng = f.ang;

      if (f.hostile) {
        const detectDist = p.sprinting ? 520 : p.crouching ? 310 : 420;
        if (!f.alerted && dist < detectDist) {
          f.alerted = true;
          if (this.growlTimer <= 0) {
            this.growlTimer = 0.6;
            this.audio.play('growl', {
              spatial: { x: f.x, y: f.y, family: 'enemy' },
            });
          }
        }

        if (f.alerted) {
          const flow = this.navField.sampleDirection(f.x, f.y);
          const preferred = dist < 360 || !flow ? toPlayerAng : flow.angle;
          moveAng = this.pickClearAnimalAngle(f.x, f.y, f.r, preferred);
          moveSpeed = f.speed;

          if (dist < p.r + f.r + 6 && f.attackCooldown <= 0) {
            f.attackCooldown = f.kind === 'leao' ? 0.95 : 0.8;
            this.damagePlayer(f.kind === 'leao' ? 16 : 12, 7, 0.32);
            this.audio.play('growl', {
              spatial: { x: f.x, y: f.y, family: 'enemy' },
            });
          }
        } else {
          f.wanderTimer -= dt;
          if (f.wanderTimer <= 0) {
            f.wanderTimer = rnd(1.8, 3.8);
            f.wanderAng = rnd(0, Math.PI * 2);
            f.moving = Math.random() < 0.65;
          }
          if (f.moving) {
            moveAng = this.pickClearAnimalAngle(f.x, f.y, f.r, f.wanderAng);
            f.wanderAng = moveAng;
            moveSpeed = f.speed * 0.35;
          }
        }
      } else {
        if (f.fleeTimer > 0) {
          f.fleeTimer -= dt;
          const awayAng = Math.atan2(f.y - p.y, f.x - p.x);
          moveAng = this.pickClearAnimalAngle(f.x, f.y, f.r, awayAng);
          moveSpeed = f.speed * 1.45;
        } else {
          f.wanderTimer -= dt;
          if (f.wanderTimer <= 0) {
            f.wanderTimer = rnd(2.0, 4.2);
            f.wanderAng = rnd(0, Math.PI * 2);
            f.moving = Math.random() < 0.68;
          }
          if (f.moving) {
            moveAng = this.pickClearAnimalAngle(f.x, f.y, f.r, f.wanderAng);
            f.wanderAng = moveAng;
            moveSpeed = f.speed * 0.52;
          }
        }
      }

      f.moving = moveSpeed > 1;
      if (f.moving) {
        f.x += Math.cos(moveAng) * moveSpeed * dt;
        f.y += Math.sin(moveAng) * moveSpeed * dt;
        f.ang = moveAng;
        f.phase += dt * (moveSpeed / 8.5);
      }

      resolveObstacleCollisions(
        f,
        this.world.obstacles,
        this.level.worldSize,
        this.world.streamY,
        this.world.streamHalfW,
        this.world.bridges,
      );
    }
  }

  private pickClearAnimalAngle(x: number, y: number, r: number, desiredAng: number): number {
    const offsets = [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4, Math.PI * 0.85];
    const probe = r + 18;
    const ww = this.level.worldSize;
    for (const off of offsets) {
      const ang = desiredAng + off;
      const nx = x + Math.cos(ang) * probe;
      const ny = y + Math.sin(ang) * probe;
      if (nx < r + 10 || nx > ww - r - 10 || ny < r + 10 || ny > ww - r - 10) continue;
      const inStreamBand =
        this.world.streamHalfW > 0 &&
        Math.abs(ny - this.world.streamY) < this.world.streamHalfW + r + 8;
      if (inStreamBand && !isOnBridge(nx, ny, this.world.bridges)) continue;
      if (!isPointBlocked(nx, ny, this.world.obstacles, undefined, this.world)) return ang;
    }
    return desiredAng + 0.8;
  }

  private damagePlayer(amount: number, shakeForce: number, hurtFlash: number, isFire = false): void {
    if (this.level.isBaseHub) return;
    const p = this.player;
    const derived = this.getPlayerDerivedStats();
    const effectiveAmount = Math.max(1, Math.round(amount * (1 - derived.damageReduction)));
    const prevHp = p.hp;
    p.hp = this.level.isTutorial
      ? Math.max(25, p.hp - effectiveAmount)
      : Math.max(0, p.hp - effectiveAmount);
    this.stats.damageTaken += effectiveAmount;
    if (isFire) {
      this.stats.fireDamageTaken += effectiveAmount;
    }
    if (p.hp > 0 && p.hp <= 25 && prevHp > 25 && !this.inLowHpState) {
      this.inLowHpState = true;
      this.stats.closeCalls++;
    }
    this.shake = shakeForce;
    this.hurtTimer = hurtFlash;
    this.audio.play('hurt');
    this.spawnBurst(p.x, p.y, 18, 6, '#cf5a3e');
    if (p.hp <= 0) {
      this.finishRun(false);
    }
  }

  private updateParticles(dt: number): void {
    let write = 0;
    for (let i = 0; i < this.particles.length; i++) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.z += pt.vz * dt;
      pt.vz -= 420 * dt;
      const groundZ = getTerrainHeight(this.world, pt.x, pt.y);
      if (pt.z < groundZ) {
        pt.z = groundZ;
        pt.vz = 0;
        pt.vx *= 0.5;
        pt.vy *= 0.5;
      }
      pt.life -= dt;
      if (pt.life > 0) {
        this.particles[write++] = pt;
      }
    }
    this.particles.length = write;
  }

  private updatePickups(): void {
    const p = this.player;
    this.world.pickups = this.world.pickups.filter((k) => {
      if (Math.hypot(k.x - p.x, k.y - p.y) >= 28) return true;
      if (
        this.gameMode === 'base_raid' &&
        k.kind === 'weapon' &&
        k.weaponId &&
        p.inventory.weapons.length >= BASE_MODE_BALANCE.raidWeaponSlots &&
        !p.inventory.weapons.some((weapon) => weapon.defId === k.weaponId)
      ) {
        return true;
      }
      return !this.tryCollectPickup(k);
    });
  }

  private updateInteractionPrompt(): void {
    const p = this.player;
    let prompt = '';
    for (const k of this.world.pickups) {
      if (Math.hypot(k.x - p.x, k.y - p.y) < 54) {
        if (k.kind === 'weapon' && k.weaponId) {
          const needsSwap =
            this.gameMode === 'base_raid' &&
            p.inventory.weapons.length >= BASE_MODE_BALANCE.raidWeaponSlots &&
            !p.inventory.weapons.some((weapon) => weapon.defId === k.weaponId);
          prompt = needsSwap
            ? `[F] Trocar por ${WEAPONS[k.weaponId].name}`
            : `[F] Equipar ${WEAPONS[k.weaponId].name}`;
        } else if (k.kind === 'ammo') {
          prompt = '[F] Coletar munição';
        } else if (k.kind === 'item' && k.itemId && isValidBackpackItemId(k.itemId)) {
          prompt = `[F] Guardar ${getItemDef(k.itemId).name}`;
        } else {
          prompt = '[F] Guardar Kit Médico';
        }
        break;
      }
    }
    if (!prompt) {
      for (const obj of this.world.objectives) {
        if (obj.completed || obj.kind === 'nest') continue;
        if (Math.hypot(p.x - obj.x, p.y - obj.y) < obj.r + 36) {
          const verb =
            obj.kind === 'turbine'
              ? 'Sabotar'
              : obj.kind === 'floodgate'
                ? 'Destravar'
                : 'Ativar';
          prompt = `[F] ${verb} ${obj.label}`;
          break;
        }
      }
    }
    if (!prompt && this.hasItemInBackpack('carne_crua')) {
      const nearFire = this.world.fires.some((f) => Math.hypot(p.x - f.x, p.y - f.y) < 92);
      if (nearFire) {
        prompt = '[F] Assar carne na fogueira';
      }
    }
    if (!prompt) {
      for (const o of this.world.obstacles) {
        if (o.type !== 'crate' || o.isLootCrate === false) continue;
        const key = `${Math.round(o.x)}_${Math.round(o.y)}`;
        if (this.searchedCrates.has(key)) continue;
        if (Math.hypot(p.x - o.x, p.y - o.y) < Math.max(o.hw, o.hd) + 34) {
          prompt = '[F] Vasculhar caixa';
          break;
        }
      }
    }
    if (!prompt && this.level.isBaseHub && this.world.baseStations?.length) {
      for (const st of this.world.baseStations) {
        if (Math.hypot(p.x - st.x, p.y - st.y) < st.r) {
          prompt = st.prompt;
          break;
        }
      }
    }
    if (
      !prompt &&
      !this.level.isBaseHub &&
      this.sectorCleared &&
      !this.level.extractionHoldoutSeconds &&
      Math.hypot(p.x - this.level.extraction.x, p.y - this.level.extraction.y) <
        this.level.extractionRadius
    ) {
      prompt = '[F] Acelerar extração';
    }
    this.interactionPrompt = prompt;
  }

  private spawnHoldoutWave(): void {
    const extX = this.level.extraction.x;
    const extY = this.level.extraction.y;
    const ww = this.level.worldSize;
    const kinds: EnemyKind[] = ['runner', 'shambler', 'shooter'];
    for (let i = 0; i < 3; i++) {
      const ang = rnd(0, Math.PI * 2);
      const dist = rnd(330, 460);
      const sx = Math.max(70, Math.min(ww - 70, extX + Math.cos(ang) * dist));
      const sy = Math.max(70, Math.min(ww - 70, extY + Math.sin(ang) * dist));
      if (isPointBlocked(sx, sy, this.world.obstacles, undefined, this.world)) continue;
      this.spawnReinforcementEnemy(kinds[i % kinds.length], sx, sy);
    }
  }

  private updateExtraction(dt: number): void {
    if (this.level.isBaseHub) return;
    const objectivesDone = this.areAllObjectivesCompleted();
    if (!this.sectorCleared && this.world.enemies.length === 0 && objectivesDone) {
      this.sectorCleared = true;
      this.audio.play('win');
      this.onNotify?.('Setor limpo! Avance até a zona de extração.');
    }

    const dist = Math.hypot(
      this.player.x - this.level.extraction.x,
      this.player.y - this.level.extraction.y,
    );
    if (this.sectorCleared && dist < this.level.extractionRadius) {
      if (this.level.extractionHoldoutSeconds) {
        if (!this.holdoutStarted) {
          this.holdoutStarted = true;
          this.holdoutSpawnTimer = 1.6;
          this.onNotify?.(`⚠ Defenda a extração por ${this.level.extractionHoldoutSeconds}s! Hordas noturnas a caminho!`);
        }
        this.holdoutSpawnTimer -= dt;
        if (
          this.holdoutSpawnTimer <= 0 &&
          this.extractionTimer < this.level.extractionDuration - 3
        ) {
          this.holdoutSpawnTimer = 7.0;
          this.spawnHoldoutWave();
        }
      }

      const prevSec = Math.floor(this.extractionTimer);
      this.extractionTimer += dt;
      if (Math.floor(this.extractionTimer) !== prevSec) {
        this.audio.play('tick');
      }
      if (this.extractionTimer >= this.level.extractionDuration) {
        if (this.level.isTutorial) {
          if (this.sectorTransitioning || this.state !== 'PLAYING') return;
          this.sectorTransitioning = true;
          this.state = 'TRANSITION';
          this.hasActiveRun = false;
          this.backpackOpen = false;
          this.extractionTimer = 0;
          this.sniperScoped = false;
          this.audio.cancelReload();
          this.audio.updateAmbience({
            weather: this.world.weather,
            paused: true,
            silent: true,
            nearFireMeters: 999,
            unseenEnemyMeters: 999,
          });
          this.input.clearInputs();
          this.syncInputPerspective();
          this.audio.play('win');
          this.emitSnapshot();
          this.onNotify?.('✅ Tutorial concluído! Agora você está pronto para iniciar a campanha.');

          const finishReturnToMenu = () => {
            this.previewLevelInMenu(this.campaignSave.currentLevelId);
            this.enterMenu();
          };
          if (this.onFadeToMenu) {
            this.onFadeToMenu(finishReturnToMenu);
          } else {
            finishReturnToMenu();
          }
          return;
        }
        if (this.level.nextLevelId) {
          this.advanceToNextSector(this.level.nextLevelId);
        } else {
          this.finishRun(true);
        }
      }
    } else if (!this.holdoutStarted || !this.level.extractionHoldoutSeconds) {
      this.extractionTimer = Math.max(0, this.extractionTimer - dt * 2);
    } else {
      // Stepping out of Sector 05 holdout drains extraction bar slower so player can kite inside harbor
      this.extractionTimer = Math.max(0, this.extractionTimer - dt * 0.6);
    }
  }

  private advanceToNextSector(nextLevelId: string): void {
    if (this.sectorTransitioning || this.state !== 'PLAYING') return;
    this.sectorTransitioning = true;
    this.state = 'TRANSITION';
    this.hasActiveRun = false;
    this.backpackOpen = false;
    this.extractionTimer = 0;
    this.sniperScoped = false;
    this.audio.cancelReload();
    this.audio.updateAmbience({
      weather: this.world.weather,
      paused: true,
      silent: true,
      nearFireMeters: 999,
      unseenEnemyMeters: 999,
    });
    this.input.clearInputs();
    this.syncInputPerspective();
    this.audio.play('win');

    const completed = new Set(this.campaignSave.completedLevelIds);
    completed.add(this.level.id);
    const unlocked = new Set(this.campaignSave.unlockedLevelIds);
    unlocked.add(this.level.id);
    unlocked.add(nextLevelId);

    this.campaignSave = saveCampaignSave({
      ...this.campaignSave,
      currentLevelId: nextLevelId,
      unlockedLevelIds: Array.from(unlocked),
      completedLevelIds: Array.from(completed),
      carryover: this.createCarryoverSnapshot(
        nextLevelId,
        Math.min(this.player.maxHp, this.player.hp + 20),
        Math.max(this.player.grenades, 1),
      ),
    });
    this.emitSnapshot();

    const proceed = () => {
      this.launchSector(nextLevelId, true);
    };

    const loreId = this.level.interludeLoreId;
    if (loreId && this.onShowLore) {
      this.onShowLore(
        loreId,
        () => proceed(),
        () => this.enterMenu(),
      );
    } else {
      proceed();
    }
  }

  private applyDeathBackpackPenalty(): void {
    const items = this.player.inventory.items;
    if (items.length === 0) return;

    const remaining: typeof items = [];
    let singlesSeen = 0;
    for (const it of items) {
      if (it.quantity > 1) {
        const nextQty = Math.floor(it.quantity * BALANCE_CONFIG.backpack.deathPenaltyKeepRatio);
        if (nextQty > 0) {
          remaining.push({ ...it, quantity: nextQty });
        }
      } else if (it.quantity === 1) {
        singlesSeen++;
        // Keep half of single-item stacks (drop 1st, keep 2nd, drop 3rd, keep 4th...)
        if (singlesSeen % 2 === 0) {
          remaining.push({ ...it });
        }
      }
    }
    this.player.inventory.items = remaining;
  }

  private finishRun(victory: boolean): void {
    if (this.sectorTransitioning) return;
    if (this.bossClearTimer) {
      window.clearTimeout(this.bossClearTimer);
      this.bossClearTimer = 0;
    }

    if (this.tutorialClearTimer) {
      window.clearTimeout(this.tutorialClearTimer);
      this.tutorialClearTimer = 0;
    }

    const isTutorial = Boolean(this.level.isTutorial);
    const isBaseRaid = this.gameMode === 'base_raid' || Boolean(this.level.isExtractionRaid);
    const isFinalCampaignClear = !isTutorial && !isBaseRaid && victory && !this.level.nextLevelId;
    if (isFinalCampaignClear) {
      this.sectorTransitioning = true;
    }
    this.extractionTimer = 0;

    if (isBaseRaid) {
      const zone = getRaidZoneById(this.activeRaidZoneId);
      const derived = this.getPlayerDerivedStats();
      if (victory) {
        let extractedItemCount = 0;
        let scrapExtracted = 0;
        const carriedBackItems: SavedBackpackItem[] = [];

        for (const it of this.player.inventory.items) {
          if (!isValidBackpackItemId(it.id) || it.quantity <= 0) continue;
          const def = getItemDef(it.id);
          const qty = Math.max(1, Math.min(def.maxStack, Math.floor(it.quantity)));
          extractedItemCount += qty;
          if (def.id === 'sucata') {
            scrapExtracted += qty;
          }
          carriedBackItems.push({ id: def.id, quantity: qty });
        }

        const genLevel = this.getBaseModeSave().modules?.generator ?? 1;
        const rigSlots = getRaidBackpackSlotsForLevel(
          this.getBaseModeSave().modules?.tacticalRig ?? 1,
        );
        const creditsEarned = computeRaidCreditsReward(
          this.kills,
          scrapExtracted,
          true,
          genLevel,
        );
        this.persistBaseMode((prev) => {
          prev.credits += creditsEarned;
          const activeWeaponId =
            this.player.inventory.weapons[this.player.inventory.activeWeaponIndex]?.defId ??
            prev.loadout.selectedWeapon;
          prev.loadout = {
            selectedWeapon: activeWeaponId,
            hp: Math.min(derived.maxHp, Math.max(Math.round(this.player.hp), Math.round(derived.maxHp * 0.65))),
            grenades: Math.max(1, this.player.grenades),
            equipment: this.getSanitizedEquipmentSnapshot(),
            backpackItems: carriedBackItems.slice(0, rigSlots),
            weapons: this.player.inventory.weapons.map((w) => {
              const def = WEAPONS[w.defId];
              return {
                defId: w.defId,
                ammoInMag: def.magSize,
                reserveAmmo: Math.max(w.reserveAmmo, def.defaultReserve),
              };
            }),
          };
          prev.metrics = {
            ...prev.metrics,
            runsExtracted: prev.metrics.runsExtracted + 1,
            totalKillsInRaids: prev.metrics.totalKillsInRaids + this.kills,
            totalItemsExtracted: prev.metrics.totalItemsExtracted + extractedItemCount,
            totalScrapExtracted: prev.metrics.totalScrapExtracted + scrapExtracted,
          };
          return prev;
        });

        this.raidDebrief = {
          extracted: true,
          zoneId: zone.id,
          zoneName: zone.name,
          itemsSecuredCount: extractedItemCount,
          scrapGained: scrapExtracted,
          creditsEarned,
          itemsLostCount: 0,
          weaponsLostCount: 0,
          insuredWeaponRecovered: false,
          kills: this.kills,
        };
      } else {
        let lostCarriedCount = 0;
        for (const it of this.player.inventory.items) {
          lostCarriedCount += Math.max(0, it.quantity);
        }
        const eq = this.player.inventory.equipment;
        for (const slot of ['helmet', 'vest', 'gloves', 'boots'] as EquipmentSlot[]) {
          if (eq[slot]) lostCarriedCount += 1;
        }
        const infirmaryLvl = this.getBaseModeSave().modules?.infirmary ?? 1;
        const postKiaHpPct = getInfirmaryPostKiaHpPct(infirmaryLvl);
        const postKiaBaseMaxHp = 100 + getInfirmaryMaxHpBonus(infirmaryLvl);
        const returnHp = Math.max(30, Math.round(postKiaBaseMaxHp * postKiaHpPct));
        const carriedSidearm = this.player.inventory.weapons.find(
          (weapon) => weapon.defId === 'pistola_k9',
        );
        const weaponsLostCount = Math.max(
          0,
          this.player.inventory.weapons.length - (carriedSidearm ? 1 : 0),
        );

        this.persistBaseMode((prev) => {
          const stashedSidearmIndex = prev.weaponStash.findIndex(
            (weapon) => weapon.defId === 'pistola_k9',
          );
          const savedSidearm =
            carriedSidearm ??
            prev.loadout.weapons.find((weapon) => weapon.defId === 'pistola_k9') ??
            (stashedSidearmIndex >= 0 ? prev.weaponStash.splice(stashedSidearmIndex, 1)[0] : null) ??
            {
              defId: 'pistola_k9' as const,
              ammoInMag: WEAPONS.pistola_k9.magSize,
              reserveAmmo: WEAPONS.pistola_k9.defaultReserve,
            };
          prev.loadout = {
            selectedWeapon: prev.loadout.selectedWeapon ?? 'pistola_k9',
            hp: returnHp,
            grenades: BASE_MODE_BALANCE.starterGrenades,
            equipment: {},
            backpackItems: [{ id: 'bandagem', quantity: 1 }],
            weapons: [{ ...savedSidearm }],
          };
          prev.loadout.selectedWeapon = savedSidearm.defId;
          prev.metrics = {
            ...prev.metrics,
            runsFailed: prev.metrics.runsFailed + 1,
            totalKillsInRaids: prev.metrics.totalKillsInRaids + this.kills,
          };
          return prev;
        });

        this.raidDebrief = {
          extracted: false,
          zoneId: zone.id,
          zoneName: zone.name,
          itemsSecuredCount: 0,
          scrapGained: 0,
          creditsEarned: 0,
          itemsLostCount: lostCarriedCount,
          weaponsLostCount,
          insuredWeaponRecovered: true,
          kills: this.kills,
        };
      }
    } else if (!isTutorial) {
      if (victory) {
        const completed = new Set(this.campaignSave.completedLevelIds);
        completed.add(this.level.id);
        const unlocked = new Set(this.campaignSave.unlockedLevelIds);
        unlocked.add(this.level.id);
        this.campaignSave = saveCampaignSave({
          ...this.campaignSave,
          currentLevelId: this.level.id,
          unlockedLevelIds: Array.from(unlocked),
          completedLevelIds: Array.from(completed),
          carryover: null,
        });
      } else {
        const hadItems = this.player.inventory.items.length > 0;
        if (hadItems) {
          this.applyDeathBackpackPenalty();
        }
        const derived = this.getPlayerDerivedStats();
        const safeWeapons = this.player.inventory.weapons.map((w) => {
          const def = WEAPONS[w.defId];
          return {
            defId: w.defId,
            ammoInMag: def.magSize,
            reserveAmmo: Math.max(w.reserveAmmo, def.defaultReserve),
          };
        });
        this.campaignSave = saveCampaignSave({
          ...this.campaignSave,
          currentLevelId: this.level.id,
          carryover: this.createCarryoverSnapshot(
            this.level.id,
            derived.maxHp,
            Math.max(this.player.grenades, 3),
            safeWeapons,
          ),
        });
        if (hadItems) {
          this.onNotify?.('Você caiu! Itens da mochila reduzidos pela metade.');
        }
      }
    }

    const epilogueId = this.level.epilogueLoreId ?? 'epilogue_campaign_part1';
    const hasCreditsScreen = isFinalCampaignClear && Boolean(this.onShowLore);
    this.suppressEndScreen = hasCreditsScreen;
    this.state = victory ? 'VICTORY' : 'GAMEOVER';
    this.hasActiveRun = false;
    this.backpackOpen = false;
    this.baseModal = 'none';
    this.activeUpgradeStation = null;
    this.sniperScoped = false;
    this.audio.cancelReload();
    this.input.clearInputs();
    this.syncInputPerspective();
    this.audio.play(victory ? 'win' : 'lose');
    this.emitSnapshot();

    if (hasCreditsScreen && this.onShowLore) {
      this.onShowLore(
        epilogueId,
        () => this.enterMenu(),
        () => this.startNewCampaign(),
      );
    }
  }

  private dropPickupSafe(
    rawX: number,
    rawY: number,
    payload: Omit<Pickup, 'id' | 'x' | 'y'>,
  ): void {
    const ww = this.level.worldSize;
    const isSpotClean = (cx: number, cy: number): boolean => {
      if (cx < 55 || cx > ww - 55 || cy < 55 || cy > ww - 55) return false;
      const onBridge = this.world.bridges.some(
        (br) => Math.abs(cx - br.x) < br.hw - 8 && Math.abs(cy - br.y) < br.hd,
      );
      if (
        this.world.streamHalfW > 0 &&
        Math.abs(cy - this.world.streamY) < this.world.streamHalfW + 14 &&
        !onBridge
      ) {
        return false;
      }
      if (this.world.pickups.some((pk) => Math.hypot(cx - pk.x, cy - pk.y) < 16)) {
        return false;
      }
      return !isPointBlocked(cx, cy, this.world.obstacles, undefined, this.world);
    };

    let fx = Math.max(60, Math.min(ww - 60, rawX));
    let fy = Math.max(60, Math.min(ww - 60, rawY));
    if (!isSpotClean(fx, fy)) {
      const radii = [18, 30, 44, 60];
      let found = false;
      outer: for (const rad of radii) {
        for (let a = 0; a < 8; a++) {
          const ang = (a / 8) * Math.PI * 2;
          const cx = Math.max(60, Math.min(ww - 60, rawX + Math.cos(ang) * rad));
          const cy = Math.max(60, Math.min(ww - 60, rawY + Math.sin(ang) * rad));
          if (isSpotClean(cx, cy)) {
            fx = cx;
            fy = cy;
            found = true;
            break outer;
          }
        }
      }
      if (!found) {
        // Guaranteed safe fallback near player so dynamic loot is never lost inside solid colliders
        fx = Math.max(60, Math.min(ww - 60, this.player.x + 12));
        fy = Math.max(60, Math.min(ww - 60, this.player.y + 12));
      }
    }

    this.world.pickups.push({
      id: this.nextPickupId++,
      x: fx,
      y: fy,
      ...payload,
    });
  }

  private spawnBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    color: string,
    isWorldZ = false,
  ): void {
    if (!this.settings.particles || count <= 0) return;
    const MAX_SIM_PARTICLES = 500;
    const overflow = this.particles.length + count - MAX_SIM_PARTICLES;
    if (overflow > 0) {
      this.particles.splice(0, Math.min(this.particles.length, overflow));
    }
    const worldZ = isWorldZ ? z : getTerrainHeight(this.world, x, y) + z;
    for (let i = 0; i < count; i++) {
      const ang = rnd(0, Math.PI * 2);
      const spd = rnd(30, 130);
      const maxLife = rnd(0.3, 0.6);
      this.particles.push({
        x,
        y,
        z: worldZ,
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
    this.audio.setMenuMusic(
      this.state === 'INTRO' ? 'intro' : this.state === 'MENU' ? 'menu' : null,
    );
    const { instance: weaponInst, def: weaponDef } = this.getActiveWeapon();
    const medkits =
      this.player.inventory.items.find((it) => it.kind === 'medkit')?.quantity ?? 0;

    const bossInfo =
      this.activeBoss && this.activeBoss.hp > 0
        ? {
            name: this.activeBoss.bossName ?? this.level.bossConfig?.name ?? 'CHEFE',
            hp: this.activeBoss.hp,
            maxHp: this.activeBoss.maxHp,
          }
        : null;

    const triggerKills = this.level.bossSpawnKillCount ?? this.level.enemyCount;
    const bossLabel = this.level.bossConfig?.name ?? 'Chefe';
    let campaignNotice: string | undefined;
    if (this.level.isTutorial) {
      if (this.tutorialStep === 1) {
        campaignNotice = 'Tutorial (1/4): Pule a cerca à frente com [Espaço]';
      } else if (this.tutorialStep === 2) {
        campaignNotice = 'Tutorial (2/4): Jogue uma granada com [G] no inimigo';
      } else if (this.tutorialStep === 3) {
        campaignNotice = 'Tutorial (3/4): Mate o último inimigo ATIRANDO';
      } else {
        campaignNotice = 'Tutorial (4/4): Entre na zona de extração e aguarde 3s';
      }
    } else if (this.level.hasBoss) {
      campaignNotice = !this.bossSpawned
        ? `Elimine os infectados (${Math.min(triggerKills, this.commonEnemiesKilledInSector)}/${triggerKills})`
        : this.activeBoss
          ? `⚠ Aniquile o ${bossLabel} (Chefe)!`
          : undefined;
    }

    const snap: HudSnapshot = {
      state: this.state,
      hasActiveRun: this.hasActiveRun,
      gameMode: this.gameMode,
      isTutorial: Boolean(this.level.isTutorial),
      tutorialStep: this.level.isTutorial ? this.tutorialStep : undefined,
      levelName: this.level.name,
      sectorCode: this.level.sectorCode,
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      stamina: this.player.stamina,
      maxStamina: this.player.maxStamina,
      crouching: this.player.crouching,
      weaponId: weaponDef.id,
      weaponName: weaponDef.name,
      ammoInMag: weaponInst.ammoInMag,
      reserveAmmo: weaponInst.reserveAmmo,
      reloading: this.player.reloadTimer > 0,
      reloadProgress:
        this.player.reloadTimer > 0
          ? 1 - this.player.reloadTimer / this.player.reloadDuration
          : 0,
      swapping: this.player.swapTimer > 0,
      weapons: this.player.inventory.weapons.map((w, idx) => {
        const d = WEAPONS[w.defId];
        return {
          id: w.defId,
          shortName: d.shortName,
          name: d.name,
          ammoType: d.ammoType,
          ammoInMag: w.ammoInMag,
          reserveAmmo: w.reserveAmmo,
          active: idx === this.player.inventory.activeWeaponIndex,
        };
      }),
      selectedLoadoutWeapon: this.settings.selectedWeapon,
      medkits,
      grenades: this.player.grenades,
      enemiesRemaining: this.level.isTutorial
        ? Math.max(0, 2 - this.kills)
        : this.world.enemies.length,
      enemiesTotal: this.enemiesTotal,
      sectorCleared: this.sectorCleared,
      extractionProgress: this.extractionTimer / this.level.extractionDuration,
      elapsedSeconds: this.elapsedSeconds,
      kills: this.kills,
      muted: this.audio.isMuted(),
      currentFps: this.currentFps,
      interactionPrompt: this.interactionPrompt || undefined,
      stats: this.stats,
      settings: this.settings,
      boss: bossInfo,
      campaignNotice,
      stageIndex: this.level.stageIndex,
      firstPerson: this.renderer.firstPerson,
      sniperScoped: this.sniperScoped,
      objectivesCompleted: this.world.objectives.filter((o) => o.completed).length,
      objectivesTotal: this.world.objectives.length,
      activeObjectiveLabel: this.world.objectives.find((o) => !o.completed)?.label,
      holdoutRemaining:
        this.level.extractionHoldoutSeconds && this.sectorCleared && this.holdoutStarted
          ? Math.max(0, Math.ceil(this.level.extractionDuration - this.extractionTimer))
          : undefined,
      holdoutTotal: this.level.extractionHoldoutSeconds,
      isNight: this.level.isNight,
      flashlightOn: this.flashlightOn,
      chilled: this.playerChilled,
      stealthed: this.playerStealthed,
      frostSlow: this.frostSlowTimer > 0,
      staminaBoost: this.staminaBoostTimer > 0,
      adrenalineBoost: this.adrenalineTimer > 0,
      suppressEndScreen: this.suppressEndScreen,
      backpackOpen: this.backpackOpen,
      backpackMaxSlots: this.player.inventory.maxSlots || BALANCE_CONFIG.backpack.defaultMaxSlots,
      equippedGear: (['helmet', 'vest', 'gloves', 'boots'] as EquipmentSlot[]).map((slot) => {
        const eqId = this.player.inventory.equipment[slot];
        if (eqId && isValidBackpackItemId(eqId)) {
          const eqDef = getItemDef(eqId);
          if (eqDef.equipSlot === slot) {
            return {
              slot,
              slotLabel: EQUIPMENT_SLOT_LABELS[slot],
              id: eqDef.id,
              name: eqDef.name,
              bonusLabel: formatEquipmentBonusLabel(eqDef),
              tier: eqDef.tier,
              accentColor: eqDef.accentColor,
            };
          }
        }
        return {
          slot,
          slotLabel: EQUIPMENT_SLOT_LABELS[slot],
          id: null,
          name: 'Vazio',
          bonusLabel:
            slot === 'helmet' || slot === 'vest'
              ? '+Resistência / Vida'
              : slot === 'gloves'
                ? '+Fôlego / Recarga'
                : '+Velocidade',
        };
      }),
      derivedStats: (() => {
        const d = this.getPlayerDerivedStats();
        return {
          maxHp: d.maxHp,
          damageReductionPct: Math.round(d.damageReduction * 100),
          moveSpeedPct: Math.round(d.moveSpeedMult * 100),
          maxStamina: d.maxStamina,
          staminaRegenPct: Math.round(d.staminaRegenMult * 100),
          reloadSpeedPct: Math.round(d.reloadSpeedMult * 100),
        };
      })(),
      backpackItems: this.player.inventory.items
        .filter((it) => isValidBackpackItemId(it.id) && it.quantity > 0)
        .map((it) => {
          const def = getItemDef(it.id as BackpackItemId);
          return {
            id: def.id,
            name: def.name,
            shortLabel: def.shortLabel,
            categoryLabel: def.categoryLabel,
            description: def.description,
            effectLabel: this.getItemEffectLabel(def),
            quantity: it.quantity,
            maxStack: def.maxStack,
            consumable: def.consumable,
            equipSlot: def.equipSlot,
            bonusLabel: def.equipSlot ? formatEquipmentBonusLabel(def) : undefined,
            accentColor: def.accentColor,
          };
        }),
      campaign: (() => {
        const savedLevel = getLevelById(this.campaignSave.currentLevelId);
        const base = this.getBaseModeSave();
        const stashList = base.stash ?? [];
        const stashItemsCount = stashList.reduce((acc, it) => acc + it.quantity, 0);
        const liveScrap = this.player.inventory.items.reduce(
          (acc, it) => (it.id === 'sucata' ? acc + it.quantity : acc),
          0,
        );
        const stashScrap = stashList.reduce(
          (acc, it) => (it.id === 'sucata' ? acc + it.quantity : acc),
          0,
        );
        const carryoverScrap = (this.campaignSave.carryover?.items ?? []).reduce(
          (acc, it) => (it.id === 'sucata' ? acc + it.quantity : acc),
          0,
        );
        return {
          currentLevelId: savedLevel.id,
          currentStageIndex: savedLevel.stageIndex,
          currentSectorCode: savedLevel.sectorCode,
          currentLevelName: savedLevel.name,
          unlockedLevelIds: [...this.campaignSave.unlockedLevelIds],
          completedLevelIds: [...this.campaignSave.completedLevelIds],
          hasSavedProgress: savedLevel.id !== 'sector_01',
          tutorialCompleted: Boolean(this.campaignSave.tutorialCompleted),
          stashItemsCount,
          scrapCount: stashScrap + Math.max(liveScrap, carryoverScrap),
          baseCredits: base.credits,
          baseRunsExtracted: base.metrics.runsExtracted,
          updatedAt: this.campaignSave.updatedAt,
        };
      })(),
      baseMode: ((): BaseModeUiSnapshot => {
        const base = this.getBaseModeSave();
        const modulesMap = base.modules ?? createDefaultBaseModules();
        const stashMaxSlots = Math.max(
          base.stashMaxSlots,
          getStashCapacityForLevel(modulesMap.stash),
        );
        const raidBackpackSlots = getRaidBackpackSlotsForLevel(modulesMap.tacticalRig);
        const stashItems: BaseStashItemView[] = [];
        const weaponStash: BaseStashWeaponView[] = base.weaponStash.map((instance, index) => {
          const def = WEAPONS[instance.defId];
          return {
            index,
            defId: instance.defId,
            name: def.name,
            shortName: def.shortName,
            ammoInMag: instance.ammoInMag,
            reserveAmmo: instance.reserveAmmo,
            ...BASE_WEAPON_ECONOMY[instance.defId],
          };
        });
        const loadoutWeapons: BaseStashWeaponView[] = base.loadout.weapons.map(
          (instance, index) => {
            const def = WEAPONS[instance.defId];
            return {
              index,
              defId: instance.defId,
              name: def.name,
              shortName: def.shortName,
              ammoInMag: instance.ammoInMag,
              reserveAmmo: instance.reserveAmmo,
              ...BASE_WEAPON_ECONOMY[instance.defId],
            };
          },
        );
        let scrapInStash = 0;
        base.stash.forEach((entry, index) => {
          if (!isValidBackpackItemId(entry.id) || entry.quantity <= 0) return;
          const def = getItemDef(entry.id);
          if (def.id === 'sucata') {
            scrapInStash += entry.quantity;
          }
          const econ = ITEM_ECONOMY[def.id];
          stashItems.push({
            index,
            id: def.id,
            name: def.name,
            shortLabel: def.shortLabel,
            categoryLabel: def.categoryLabel,
            description: def.description,
            effectLabel: this.getItemEffectLabel(def),
            quantity: entry.quantity,
            maxStack: def.maxStack,
            consumable: def.consumable,
            equipSlot: def.equipSlot,
            bonusLabel: def.equipSlot ? formatEquipmentBonusLabel(def) : undefined,
            accentColor: def.accentColor,
            sellCredits: econ.sellCredits,
            scrapYield: econ.scrapYield,
          });
        });

        const scrapInBag = this.player.inventory.items.reduce(
          (acc, it) => (it.id === 'sucata' ? acc + Math.max(0, it.quantity) : acc),
          0,
        );
        const scrapTotal = scrapInStash + scrapInBag;

        const modules: BaseModuleUiView[] = BASE_MODULE_ORDER.map((id) => {
          const def = BASE_MODULES[id];
          const lvl = modulesMap[id] ?? 1;
          const isMaxLevel = lvl >= def.maxLevel;
          const { creditsCost, scrapCost } = getModuleUpgradeCost(id, lvl);
          return {
            id,
            name: def.name,
            tag: def.tag,
            description: def.description,
            level: lvl,
            maxLevel: def.maxLevel,
            isMaxLevel,
            currentEffectLabel: formatModuleEffectLabel(id, lvl),
            nextEffectLabel: isMaxLevel ? null : formatModuleEffectLabel(id, lvl + 1),
            upgradeCreditsCost: creditsCost,
            upgradeScrapCost: scrapCost,
            canAfford: !isMaxLevel && base.credits >= creditsCost && scrapTotal >= scrapCost,
            accentColor: def.accentColor,
          };
        });

        const workshopLevel = modulesMap.workshop ?? 1;
        const workshopRecipes: BaseCraftRecipeView[] = BASE_CRAFT_RECIPES.map((r) => {
          const { creditsCost, scrapCost } = getCraftRecipeCost(r, workshopLevel);
          const unlocked = workshopLevel >= r.requiredWorkshopLevel;
          const canAfford = base.credits >= creditsCost && scrapTotal >= scrapCost;
          let canStore = true;
          if (r.targetItemId === 'grenade') {
            canStore = this.player.grenades < 9;
          } else {
            const simStash = base.stash.map((it) => ({ ...it }));
            let rem = scrapCost;
            for (let i = simStash.length - 1; i >= 0 && rem > 0; i--) {
              if (simStash[i].id !== 'sucata') continue;
              const tk = Math.min(simStash[i].quantity, rem);
              simStash[i].quantity -= tk;
              rem -= tk;
              if (simStash[i].quantity <= 0) simStash.splice(i, 1);
            }
            canStore = this.canFitInStashList(simStash, stashMaxSlots, r.targetItemId, r.amount);
          }
          return {
            ...r,
            creditsCost,
            scrapCost,
            unlocked,
            canAfford,
            canStore,
          };
        });

        return {
          credits: base.credits,
          stashMaxSlots,
          raidWeaponSlots: BASE_MODE_BALANCE.raidWeaponSlots,
          weaponStashMaxSlots: BASE_MODE_BALANCE.weaponStashSlots,
          raidBackpackSlots,
          stashItems,
          weaponStash,
          loadoutWeapons,
          scrapTotal,
          scrapInStash,
          scrapInBag,
          modules,
          workshopRecipes,
          raidZones: getRaidZonesForProgress(base.metrics, modulesMap),
          activeModal: this.baseModal,
          upgradeStation: this.activeUpgradeStation
            ? {
                ...this.activeUpgradeStation,
                moduleIds: [...this.activeUpgradeStation.moduleIds],
              }
            : null,
          metrics: { ...base.metrics },
        };
      })(),
      raidDebrief: this.raidDebrief,
    };
    this.lastSnapshot = snap;
    this.onSnapshot(snap);
  }

  public togglePerspective(): void {
    this.renderer.firstPerson = !this.renderer.firstPerson;
    this.firstPersonPitch = 0;
    this.input.consumeMouseDelta();
    this.input.consumeTouchLookDelta();
    this.syncInputPerspective();
    this.audio.play('ui');
    const msg = this.renderer.firstPerson
      ? 'Modo 1ª Pessoa Ativado — Clique para travar mira (Tecla 0)'
      : 'Modo 3ª Pessoa - Isométrico (Tecla 0)';
    this.onNotify?.(msg);
    this.emitSnapshot();
  }
}

import menuBackdropImg from '../assets/images/menu_backdrop_forest_1796849464180.jpg';
import menuCardArsenalImg from '../assets/images/menu_card_arsenal_1796849463868.jpg';
import menuCardBaseImg from '../assets/images/menu_card_base_1796918709904.jpg';
import menuCardCampaignImg from '../assets/images/menu_card_campaign_1796849462904.jpg';
import menuCardContinueImg from '../assets/images/menu_card_continue_1796849462250.jpg';
import menuCardSettingsImg from '../assets/images/menu_card_settings_1796849463279.jpg';
import menuCardTutorialImg from '../assets/images/menu_card_tutorial_1796849463526.jpg';
import type { CampaignLoreScreen } from '../data/campaignLore';
import { getCampaignStageImageUrl } from '../data/campaignVisuals';
import { formatEquipmentBonusLabel, getItemDef } from '../data/items';
import { getItemImageUrl, SURVIVOR_PAPERDOLL_IMAGE } from '../data/itemVisuals';
import { LEVELS } from '../data/levels';
import { getWeaponImageUrl } from '../data/weaponVisuals';
import { WEAPON_ORDER, WEAPONS } from '../data/weapons';
import { WeaponShowcaseRenderer } from '../engine/weaponPreview';
import { OperatorShowcaseRenderer } from '../engine/characterPreview';
import {
  exitAppFullscreen,
  requestAppFullscreen,
  setupFullscreenShortcuts,
  toggleAppFullscreen,
} from '../engine/fullscreen';
import {
  BASE_STATIONS,
  RAID_MAP_POSITIONS,
  RAID_ROUTE_LINKS,
  getWorkshopDiscountRatio,
} from '../data/baseConfig';
import type { CampaignProgressSnapshot, HudSnapshot } from '../types/game';
import type { EquipmentSlot } from '../types/inventory';
import type { BaseModuleId, BaseModuleUiView, RaidZoneId } from '../types/baseMode';
import type { FpsCap, GameSettings, GraphicsQuality, ResolutionScale } from '../types/settings';
import type { WeaponId } from '../types/weapons';

type MenuView = 'main' | 'base' | 'arsenal' | 'campaign' | 'settings';

export interface UiHandlers {
  onSkipIntro: (fullscreen: boolean) => void;
  onToggleMenuMusic: () => boolean;
  onPrimaryMenuAction: () => void;
  onStartTutorial: () => void;
  onStartNewCampaign: () => void;
  onRestartRun: () => void;
  onSelectStage: (levelId: string) => void;
  onResetProgress: () => void;
  onExportSave: () => string;
  onImportSave: (jsonText: string) => boolean;
  onTogglePauseMenu: () => void;
  onToggleMute: () => void;
  onReturnToMenu: () => void;
  onUpdateSettings: (partial: Partial<GameSettings>) => void;
  onSelectWeapon: (weaponId: WeaponId) => void;
  onSelectWeaponSlot: (index: number) => void;
  onTogglePerspective: () => void;
  onToggleBackpack: () => void;
  onUseBackpackItem: (index: number) => void;
  onDiscardBackpackItem: (index: number, discardAll: boolean) => void;
  onUnequipSlot: (slot: EquipmentSlot) => void;
  onEnterBaseMode: () => void;
  onOpenBaseModal: (modal: 'stash' | 'workshop' | 'deploy') => void;
  onCloseBaseModal: () => void;
  onTransferStashToBackpack: (stashIndex: number) => void;
  onTransferBackpackToStash: (bagIndex: number, fullStack?: boolean) => void;
  onUnloadAllToStash: () => void;
  onEquipFromStash: (stashIndex: number) => void;
  onStoreEquippedToStash: (slot: EquipmentSlot) => void;
  onSellStashItem: (stashIndex: number, sellAll?: boolean) => void;
  onDismantleStashItem: (stashIndex: number, dismantleAll?: boolean) => void;
  onSellBaseWeapon: (weaponStashIndex: number) => void;
  onDismantleBaseWeapon: (weaponStashIndex: number) => void;
  onUpgradeBaseModule: (moduleId: BaseModuleId) => void;
  onCraftBaseItem: (recipeId: string) => void;
  onSelectBaseWeapon: (weaponId: WeaponId) => void;
  onEquipBaseWeaponFromStash: (stashIndex: number, loadoutIndex: number) => void;
  onStoreBaseWeapon: (loadoutIndex: number) => void;
  onLaunchBaseRaid: (zoneId: RaidZoneId) => void;
}

export class GameUiController {
  private introEl: HTMLElement;
  private leftMenuEl: HTMLElement;
  private endEl: HTMLElement;
  private hudEl: HTMLElement;
  private objEl: HTMLElement;
  private progEl: HTMLElement;
  private helpEl: HTMLElement;
  private gameHelpText: string;
  private fpsEl: HTMLElement;

  private menuMainView: HTMLElement;
  private menuBaseView: HTMLElement;
  private menuArsenalView: HTMLElement;
  private menuCampaignView: HTMLElement;
  private menuSettingsView: HTMLElement;

  private baseReadinessScrapEl: HTMLElement;
  private baseReadinessSectorsEl: HTMLElement;
  private baseReadinessArsenalEl: HTMLElement;

  private arsenalListEl: HTMLElement;
  private arsenalModeMetaEl: HTMLElement;
  private arsenalLeadEl: HTMLElement;
  private arsenalStartBtn: HTMLButtonElement;
  private menuArsenalBadgeEl: HTMLElement;
  private menuCampaignBadgeEl: HTMLElement;
  private campaignProgressMetaEl: HTMLElement;
  private campaignWeaponLabelEl: HTMLElement;
  private campaignStagesListEl: HTMLElement;
  private campaignStartBtn: HTMLButtonElement;
  private saveExportBtn: HTMLButtonElement;
  private saveImportBtn: HTMLButtonElement;
  private saveImportInput: HTMLInputElement;
  private saveResetBtn: HTMLButtonElement;
  private lastCampaignStagesSig = '';
  private resetConfirmTimer = 0;
  private resetArmed = false;
  private onSelectStage: (levelId: string) => void;
  private weaponCards = new Map<WeaponId, HTMLButtonElement>();
  private weaponPreview: WeaponShowcaseRenderer;
  private previewSlotEl: HTMLElement;
  private previewNameEl: HTMLElement;
  private previewCalEl: HTMLElement;
  private previewRoleEl: HTMLElement;
  private previewAmmoEl: HTMLElement;

  private hpBar: HTMLElement;
  private hpText: HTMLElement;
  private staBar: HTMLElement;
  private weaponText: HTMLElement;
  private ammoText: HTMLElement;
  private weaponSlotsEl: HTMLElement;
  private lastWeaponSlotsSig = '';
  private grenadesText: HTMLElement;
  private stanceText: HTMLElement;
  private promptEl: HTMLElement;
  private infoText: HTMLElement;
  private progFill: HTMLElement;

  private menuDesc: HTMLElement;
  private menuStatusSubtitleEl: HTMLElement;
  private menuPrimaryBtn: HTMLButtonElement;
  private menuPrimaryLabelEl: HTMLElement;
  private menuPrimarySubEl: HTMLElement;
  private menuTutorialBtn: HTMLButtonElement;
  private menuTutorialBadgeEl: HTMLElement;
  private menuStoryProgressEl: HTMLElement;
  private menuHeaderBackBtn: HTMLButtonElement;
  private menuNewCampaignBtn: HTMLButtonElement;
  private menuRestartBtn: HTMLButtonElement;
  private lastStoryProgressSig = '';
  private hudMenuBtn: HTMLButtonElement;
  private hudMuteBtn: HTMLButtonElement;
  private hudPerspectiveBtn: HTMLButtonElement;
  private fpsCrosshairEl: HTMLElement;
  private sniperScopeEl: HTMLElement;
  private sniperScopeMagEl: HTMLElement;
  private scopePos = { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5 };
  private isSniperThirdPersonDesktop = false;

  private endTitle: HTMLElement;
  private endDesc: HTMLElement;
  private endCallout: HTMLElement;
  private endRank: HTMLElement;
  private statKills: HTMLElement;
  private statKillsSub: HTMLElement;
  private statAccuracy: HTMLElement;
  private statAccuracySub: HTMLElement;
  private statDmgDealt: HTMLElement;
  private statStreakSub: HTMLElement;
  private statTime: HTMLElement;
  private statDistanceSub: HTMLElement;
  private statDmgTaken: HTMLElement;
  private statHealed: HTMLElement;
  private statExplosives: HTMLElement;
  private statSupplies: HTMLElement;
  private statFauna: HTMLElement;
  private statCloseCalls: HTMLElement;
  private endReplayBtn: HTMLButtonElement;
  private endMenuBtn: HTMLButtonElement;

  private mobileControlsEl: HTMLElement;
  private touchCrouchBtn: HTMLButtonElement;
  private touchGrenadeBtn: HTMLButtonElement;
  private touchInteractBtn: HTMLButtonElement;
  private touchWeaponBtn: HTMLButtonElement;
  private touchScopeBtn: HTMLButtonElement;
  private touchBackpackBtn: HTMLButtonElement;
  private onSelectWeaponSlot: (index: number) => void;

  // Backpack & Paperdoll Overlay Elements
  private hudBackpackBtn: HTMLButtonElement;
  private backpackOverlayEl: HTMLElement;
  private backpackCapacityEl: HTMLElement;
  private backpackCloseBtn: HTMLButtonElement;
  private backpackHpEl: HTMLElement;
  private backpackStaEl: HTMLElement;
  private backpackGrenEl: HTMLElement;
  private backpackWeaponsRackEl: HTMLElement;
  private backpackBagSubEl: HTMLElement;
  private backpackGridEl: HTMLElement;
  private operatorPreview: OperatorShowcaseRenderer | null = null;
  private backpackPaperdollImgEl: HTMLImageElement;
  private paperdollSlotButtons = new Map<EquipmentSlot, HTMLButtonElement>();
  private statEquipResistEl: HTMLElement;
  private statEquipSpeedEl: HTMLElement;
  private statEquipHpEl: HTMLElement;
  private statEquipStaminaEl: HTMLElement;
  private statEquipReloadEl: HTMLElement;
  private backpackEmptyEl: HTMLElement;
  private backpackDetailEl: HTMLElement;
  private backpackDetailImgEl: HTMLImageElement;
  private backpackDetailCatEl: HTMLElement;
  private backpackDetailQtyEl: HTMLElement;
  private backpackDetailNameEl: HTMLElement;
  private backpackDetailEffectEl: HTMLElement;
  private backpackDetailDescEl: HTMLElement;
  private backpackUseBtn: HTMLButtonElement;
  private backpackDiscardRowEl: HTMLElement;
  private backpackDiscardOneBtn: HTMLButtonElement;
  private backpackDiscardAllBtn: HTMLButtonElement;
  private backpackSelection:
    | { type: 'bag'; index: number }
    | { type: 'equip'; slot: EquipmentSlot } = { type: 'bag', index: 0 };
  private lastBackpackRenderSig = '';
  private lastEquipRenderSig = '';
  private lastHudSnapForBackpack: HudSnapshot | null = null;
  private onUseBackpackItem: (index: number) => void;
  private onDiscardBackpackItem: (index: number, discardAll: boolean) => void;
  private onUnequipSlot: (slot: EquipmentSlot) => void;

  private backpackMobileTab: 'items' | 'operator' = 'items';
  private tabBpItemsBtn: HTMLButtonElement | null = null;
  private tabBpOperatorBtn: HTMLButtonElement | null = null;
  private lastBackpackToggleTs = 0;
  private wasBackpackOpen = false;

  // Boss Health Bar Elements
  private bossBarWrapEl: HTMLElement;
  private bossNameEl: HTMLElement;
  private bossHpValEl: HTMLElement;
  private bossHpFillEl: HTMLElement;

  // Lore Screen Narrative & Credits Elements
  private blackFadeCurtainEl: HTMLElement;
  private loreScreenEl: HTMLElement;
  private loreKickerEl: HTMLElement;
  private loreTitleEl: HTMLElement;
  private loreSubtitleEl: HTMLElement;
  private loreImageWrapEl: HTMLElement;
  private loreImageEl: HTMLImageElement;
  private loreBodyEl: HTMLElement;
  private loreFutureNoteEl: HTMLElement;
  private loreBulletsEl: HTMLElement;
  private loreCreditsEl: HTMLElement;
  private loreStatsEl: HTMLElement;
  private loreStatKillsEl: HTMLElement;
  private loreStatAccEl: HTMLElement;
  private loreStatDmgEl: HTMLElement;
  private loreStatTimeEl: HTMLElement;
  private loreTimerFillEl: HTMLElement;
  private lorePrimaryBtn: HTMLButtonElement;
  private loreSecondaryBtn: HTMLButtonElement;
  private loreAdvanceCallback: (() => void) | null = null;
  private loreSecondaryCallback: (() => void) | null = null;
  private loreAutoAdvanceTimer = 0;
  private loreRevealTimer = 0;
  private menuFadeTimer = 0;
  private loreInputReady = false;

  // Toast feedback
  private toastEl: HTMLElement;
  private toastTimer = 0;

  // Base Mode Stash/Loadout & Deploy Modals, Raid Debrief
  private baseStashOverlayEl: HTMLElement;
  private baseStashCreditsEl: HTMLElement;
  private baseStashCapacityEl: HTMLElement;
  private baseStashEmptyEl: HTMLElement;
  private baseStashGridEl: HTMLElement;
  private baseWeaponStashCountEl: HTMLElement;
  private baseWeaponStashEmptyEl: HTMLElement;
  private baseWeaponStashGridEl: HTMLElement;
  private baseLoadoutWeaponsEl: HTMLElement;
  private baseDerivedSummaryEl: HTMLElement;
  private baseEquipSlotButtons = new Map<EquipmentSlot, HTMLButtonElement>();
  private baseBagCapacityEl: HTMLElement;
  private baseUnloadAllBtn: HTMLButtonElement;
  private baseBagGridEl: HTMLElement;
  private baseInspectorEmptyEl: HTMLElement;
  private baseInspectorDetailEl: HTMLElement;
  private baseDetailImgEl: HTMLImageElement;
  private baseDetailCatEl: HTMLElement;
  private baseDetailQtyEl: HTMLElement;
  private baseDetailNameEl: HTMLElement;
  private baseDetailEffectEl: HTMLElement;
  private baseDetailDescEl: HTMLElement;
  private baseInspectorPrimaryBtn: HTMLButtonElement;
  private baseInspectorSecondaryBtn: HTMLButtonElement;
  private baseInspectorEconRowEl: HTMLElement;
  private baseInspectorSellBtn: HTMLButtonElement;
  private baseInspectorSellAllBtn: HTMLButtonElement;
  private baseInspectorDismantleBtn: HTMLButtonElement;
  private baseActionConfirmOverlayEl: HTMLElement;
  private baseActionConfirmTitleEl: HTMLElement;
  private baseActionConfirmTextEl: HTMLElement;
  private baseActionConfirmBtn: HTMLButtonElement;
  private pendingBaseAction: (() => void) | null = null;
  private baseActionConfirmTrigger: HTMLButtonElement | null = null;
  private tabBaseStashBtn: HTMLButtonElement | null = null;
  private tabBaseLoadoutBtn: HTMLButtonElement | null = null;
  private baseStashMobileTab: 'stash' | 'loadout' = 'stash';
  private baseSelection:
    | { type: 'stash'; index: number }
    | { type: 'bag'; index: number }
    | { type: 'equip'; slot: EquipmentSlot } = { type: 'stash', index: 0 };
  private lastBaseStashSig = '';
  private lastBaseLoadoutSig = '';
  private lastBaseSnap: HudSnapshot | null = null;
  private menuMusicToggleBtns: HTMLButtonElement[] = [];

  private baseWorkshopOverlayEl: HTMLElement;
  private baseWorkshopCreditsEl: HTMLElement;
  private baseWorkshopScrapEl: HTMLElement;
  private baseModulesListEl: HTMLElement;
  private baseCraftSubEl: HTMLElement;
  private baseCraftListEl: HTMLElement;
  private tabBaseModulesBtn: HTMLButtonElement | null = null;
  private tabBaseCraftBtn: HTMLButtonElement | null = null;
  private baseWorkshopMobileTab: 'modules' | 'craft' = 'modules';
  private lastBaseWorkshopSig = '';
  private baseUpgradeOverlayEl: HTMLElement;
  private baseUpgradeTitleEl: HTMLElement;
  private baseUpgradeCreditsEl: HTMLElement;
  private baseUpgradeScrapEl: HTMLElement;
  private baseUpgradeStationsListEl: HTMLElement;
  private baseUpgradeModulesListEl: HTMLElement;
  private baseUpgradeServiceBtn: HTMLButtonElement;
  private lastBaseUpgradeStationSig = '';
  private selectedBaseUpgradeStationId: string | null = null;
  private baseUpgradeOriginStationId: string | null = null;

  private baseDeployOverlayEl: HTMLElement;
  private baseDeployCreditsEl: HTMLElement;
  private baseDeployZonesEl: HTMLElement;
  private baseDeployZoneCodeEl: HTMLElement;
  private baseDeployZoneNameEl: HTMLElement;
  private baseDeployZoneDescEl: HTMLElement;
  private baseDeployUnlockEl: HTMLElement;
  private baseDeployThreatEl: HTMLElement;
  private baseDeployWeaponEl: HTMLElement;
  private baseDeployGearEl: HTMLElement;
  private baseDeployBagEl: HTMLElement;
  private baseDeployLootTagsEl: HTMLElement;
  private baseDeployLaunchBtn: HTMLButtonElement;
  private selectedRaidZoneId: RaidZoneId = 'perimetro_rural';
  private lastBaseDeploySig = '';

  private endRaidSummaryEl: HTMLElement;
  private endRaidCreditsEl: HTMLElement;
  private endRaidLootEl: HTMLElement;
  private endRaidScrapEl: HTMLElement;
  private endRaidSafetyEl: HTMLElement;

  private onSelectBaseWeapon: (weaponId: WeaponId) => void;
  private onOpenBaseModal: (modal: 'stash' | 'workshop' | 'deploy') => void;
  private onTransferStashToBackpack: (stashIndex: number) => void;
  private onTransferBackpackToStash: (bagIndex: number, fullStack?: boolean) => void;
  private onUnloadAllToStash: () => void;
  private onEquipFromStash: (stashIndex: number) => void;
  private onStoreEquippedToStash: (slot: EquipmentSlot) => void;
  private onSellStashItem: (stashIndex: number, sellAll?: boolean) => void;
  private onDismantleStashItem: (stashIndex: number, dismantleAll?: boolean) => void;
  private onSellBaseWeapon: (weaponStashIndex: number) => void;
  private onDismantleBaseWeapon: (weaponStashIndex: number) => void;
  private onUpgradeBaseModule: (moduleId: BaseModuleId) => void;
  private onCraftBaseItem: (recipeId: string) => void;
  private onEquipBaseWeaponFromStash: (stashIndex: number, loadoutIndex: number) => void;
  private onStoreBaseWeapon: (loadoutIndex: number) => void;
  private onEnterBaseMode: () => void;
  private onRestartRun: () => void;

  private settingButtons: HTMLButtonElement[];
  private wasMenuOpen = false;

  constructor(handlers: UiHandlers) {
    this.introEl = this.requireEl('intro-screen');
    this.leftMenuEl = this.requireEl('left-menu');
    this.endEl = this.requireEl('end-screen');
    this.hudEl = this.requireEl('hud');
    this.objEl = this.requireEl('obj');
    this.progEl = this.requireEl('prog');
    this.helpEl = this.requireEl('help');
    this.gameHelpText = this.helpEl.textContent ?? '';
    this.fpsEl = this.requireEl('fps-readout');

    this.menuMainView = this.requireEl('menu-view-main');
    this.menuBaseView = this.requireEl('menu-view-base');
    this.menuArsenalView = this.requireEl('menu-view-arsenal');
    this.menuCampaignView = this.requireEl('menu-view-campaign');
    this.menuSettingsView = this.requireEl('menu-view-settings');

    this.baseReadinessScrapEl = this.requireEl('base-readiness-scrap');
    this.baseReadinessSectorsEl = this.requireEl('base-readiness-sectors');
    this.baseReadinessArsenalEl = this.requireEl('base-readiness-arsenal');

    this.arsenalListEl = this.requireEl('arsenal-list');
    this.arsenalModeMetaEl = this.requireEl('arsenal-mode-meta');
    this.arsenalLeadEl = this.requireEl('arsenal-lead');
    this.arsenalStartBtn = this.requireEl('btn-arsenal-start') as HTMLButtonElement;
    this.menuArsenalBadgeEl = this.requireEl('menu-arsenal-badge');
    this.menuCampaignBadgeEl = this.requireEl('menu-campaign-badge');
    this.campaignProgressMetaEl = this.requireEl('campaign-progress-meta');
    this.campaignWeaponLabelEl = this.requireEl('campaign-weapon-label');
    this.campaignStagesListEl = this.requireEl('campaign-stages-list');
    this.campaignStartBtn = this.requireEl('btn-campaign-start') as HTMLButtonElement;
    this.saveExportBtn = this.requireEl('btn-save-export') as HTMLButtonElement;
    this.saveImportBtn = this.requireEl('btn-save-import') as HTMLButtonElement;
    this.saveImportInput = this.requireEl('input-save-import') as HTMLInputElement;
    this.saveResetBtn = this.requireEl('btn-save-reset') as HTMLButtonElement;
    this.onSelectStage = handlers.onSelectStage;
    this.previewSlotEl = this.requireEl('arsenal-preview-slot');
    this.previewNameEl = this.requireEl('arsenal-preview-name');
    this.previewCalEl = this.requireEl('arsenal-preview-cal');
    this.previewRoleEl = this.requireEl('arsenal-preview-role');
    this.previewAmmoEl = this.requireEl('arsenal-preview-ammo');
    this.weaponPreview = new WeaponShowcaseRenderer(
      this.requireEl('arsenal-preview-canvas') as HTMLCanvasElement,
    );

    this.hpBar = this.requireEl('hp-fill');
    this.hpText = this.requireEl('hp-val');
    this.staBar = this.requireEl('sta-fill');
    this.weaponText = this.requireEl('weapon-name');
    this.ammoText = this.requireEl('ammo');
    this.weaponSlotsEl = this.requireEl('weapon-slots');
    this.grenadesText = this.requireEl('grenades-val');
    this.stanceText = this.requireEl('stance-val');
    this.promptEl = this.requireEl('prompt');
    this.infoText = this.requireEl('info');
    this.progFill = this.requireEl('pf');

    this.menuDesc = this.requireEl('menu-desc');
    this.menuStatusSubtitleEl = this.requireEl('menu-status-subtitle');
    this.menuPrimaryBtn = this.requireEl('btn-menu-primary') as HTMLButtonElement;
    this.menuPrimaryLabelEl = this.requireEl('menu-primary-label');
    this.menuPrimarySubEl = this.requireEl('menu-primary-sub');
    this.menuTutorialBtn = this.requireEl('btn-menu-tutorial') as HTMLButtonElement;
    this.menuTutorialBadgeEl = this.requireEl('menu-tutorial-badge');
    this.menuStoryProgressEl = this.requireEl('menu-story-progress');
    this.menuHeaderBackBtn = this.requireEl('btn-menu-header-back') as HTMLButtonElement;
    this.menuNewCampaignBtn = this.requireEl('btn-menu-new-campaign') as HTMLButtonElement;
    this.menuRestartBtn = this.requireEl('btn-menu-restart') as HTMLButtonElement;
    this.hudMenuBtn = this.requireEl('btn-hud-menu') as HTMLButtonElement;
    this.hudMuteBtn = this.requireEl('btn-hud-mute') as HTMLButtonElement;
    this.hudPerspectiveBtn = this.requireEl('btn-hud-perspective') as HTMLButtonElement;

    (this.requireEl('intro-backdrop-img') as HTMLImageElement).src = menuBackdropImg;
    (this.requireEl('menu-backdrop-img') as HTMLImageElement).src = menuBackdropImg;
    (this.requireEl('menu-card-img-base') as HTMLImageElement).src = menuCardBaseImg;
    (this.requireEl('base-preview-img') as HTMLImageElement).src = menuCardBaseImg;
    (this.requireEl('menu-card-img-primary') as HTMLImageElement).src = menuCardContinueImg;
    (this.requireEl('menu-card-img-tutorial') as HTMLImageElement).src = menuCardTutorialImg;
    (this.requireEl('menu-card-img-campaign') as HTMLImageElement).src = menuCardCampaignImg;
    (this.requireEl('menu-card-img-arsenal') as HTMLImageElement).src = menuCardArsenalImg;
    (this.requireEl('menu-card-img-settings') as HTMLImageElement).src = menuCardSettingsImg;
    this.fpsCrosshairEl = this.requireEl('fps-crosshair');
    this.sniperScopeEl = this.requireEl('sniper-scope');
    this.sniperScopeMagEl = this.requireEl('sniper-scope-mag');

    window.addEventListener(
      'mousemove',
      (e) => {
        this.scopePos.x = e.clientX;
        this.scopePos.y = e.clientY;
        if (this.isSniperThirdPersonDesktop) {
          this.sniperScopeEl.style.setProperty('--scope-x', `${e.clientX}px`);
          this.sniperScopeEl.style.setProperty('--scope-y', `${e.clientY}px`);
        }
      },
      { passive: true },
    );

    this.endTitle = this.requireEl('end-title');
    this.endDesc = this.requireEl('end-desc');
    this.endCallout = this.requireEl('end-callout');
    this.endRank = this.requireEl('end-rank');
    this.statKills = this.requireEl('stat-kills');
    this.statKillsSub = this.requireEl('stat-kills-sub');
    this.statAccuracy = this.requireEl('stat-accuracy');
    this.statAccuracySub = this.requireEl('stat-accuracy-sub');
    this.statDmgDealt = this.requireEl('stat-dmg-dealt');
    this.statStreakSub = this.requireEl('stat-streak-sub');
    this.statTime = this.requireEl('stat-time');
    this.statDistanceSub = this.requireEl('stat-distance-sub');
    this.statDmgTaken = this.requireEl('stat-dmg-taken');
    this.statHealed = this.requireEl('stat-healed');
    this.statExplosives = this.requireEl('stat-explosives');
    this.statSupplies = this.requireEl('stat-supplies');
    this.statFauna = this.requireEl('stat-fauna');
    this.statCloseCalls = this.requireEl('stat-close-calls');
    this.endReplayBtn = this.requireEl('btn-end-replay') as HTMLButtonElement;
    this.endMenuBtn = this.requireEl('btn-end-menu') as HTMLButtonElement;

    this.mobileControlsEl = this.requireEl('mobile-controls');
    this.touchCrouchBtn = this.requireEl('btn-touch-crouch') as HTMLButtonElement;
    this.touchGrenadeBtn = this.requireEl('btn-touch-grenade') as HTMLButtonElement;
    this.touchInteractBtn = this.requireEl('btn-touch-interact') as HTMLButtonElement;
    this.touchWeaponBtn = this.requireEl('btn-touch-weapon') as HTMLButtonElement;
    this.touchScopeBtn = this.requireEl('btn-touch-scope') as HTMLButtonElement;
    this.touchBackpackBtn = this.requireEl('btn-touch-backpack') as HTMLButtonElement;
    this.onSelectWeaponSlot = handlers.onSelectWeaponSlot;

    this.hudBackpackBtn = this.requireEl('btn-hud-backpack') as HTMLButtonElement;
    this.backpackOverlayEl = this.requireEl('backpack-overlay');
    this.backpackCapacityEl = this.requireEl('backpack-capacity');
    this.backpackCloseBtn = this.requireEl('btn-backpack-close') as HTMLButtonElement;
    this.backpackHpEl = this.requireEl('backpack-hp-val');
    this.backpackStaEl = this.requireEl('backpack-sta-val');
    this.backpackGrenEl = this.requireEl('backpack-gren-val');
    this.backpackWeaponsRackEl = this.requireEl('backpack-weapons-rack');
    this.backpackBagSubEl = this.requireEl('backpack-bag-sub');
    this.backpackGridEl = this.requireEl('backpack-grid');
    const opCanvas = document.getElementById('backpack-operator-canvas') as HTMLCanvasElement | null;
    if (opCanvas) {
      try {
        this.operatorPreview = new OperatorShowcaseRenderer(opCanvas);
      } catch {
        this.operatorPreview = null;
      }
    }
    this.backpackPaperdollImgEl = this.requireEl('backpack-paperdoll-img') as HTMLImageElement;
    this.backpackPaperdollImgEl.src = SURVIVOR_PAPERDOLL_IMAGE;
    this.statEquipResistEl = this.requireEl('stat-equip-resist');
    this.statEquipSpeedEl = this.requireEl('stat-equip-speed');
    this.statEquipHpEl = this.requireEl('stat-equip-hp');
    this.statEquipStaminaEl = this.requireEl('stat-equip-stamina');
    this.statEquipReloadEl = this.requireEl('stat-equip-reload');

    const equipSlots: EquipmentSlot[] = ['helmet', 'vest', 'gloves', 'boots'];
    for (const slot of equipSlots) {
      const btn = document.querySelector<HTMLButtonElement>(`[data-equip-slot="${slot}"]`);
      if (btn) {
        this.paperdollSlotButtons.set(slot, btn);
        btn.addEventListener('click', () => {
          this.backpackSelection = { type: 'equip', slot };
          if (this.lastHudSnapForBackpack) {
            this.syncBackpackOverlay(this.lastHudSnapForBackpack);
          }
        });
      }
    }

    this.backpackEmptyEl = this.requireEl('backpack-inspector-empty');
    this.backpackDetailEl = this.requireEl('backpack-inspector-detail');
    this.backpackDetailImgEl = this.requireEl('backpack-detail-img') as HTMLImageElement;
    this.backpackDetailCatEl = this.requireEl('backpack-detail-cat');
    this.backpackDetailQtyEl = this.requireEl('backpack-detail-qty');
    this.backpackDetailNameEl = this.requireEl('backpack-detail-name');
    this.backpackDetailEffectEl = this.requireEl('backpack-detail-effect');
    this.backpackDetailDescEl = this.requireEl('backpack-detail-desc');
    this.backpackUseBtn = this.requireEl('btn-backpack-use') as HTMLButtonElement;
    this.backpackDiscardRowEl = this.requireEl('backpack-discard-row');
    this.backpackDiscardOneBtn = this.requireEl('btn-backpack-discard-one') as HTMLButtonElement;
    this.backpackDiscardAllBtn = this.requireEl('btn-backpack-discard-all') as HTMLButtonElement;
    this.onUseBackpackItem = handlers.onUseBackpackItem;
    this.onDiscardBackpackItem = handlers.onDiscardBackpackItem;
    this.onUnequipSlot = handlers.onUnequipSlot;

    const toggleBp = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      const now = performance.now();
      if (now - this.lastBackpackToggleTs < 240) return;
      this.lastBackpackToggleTs = now;
      handlers.onToggleBackpack();
    };
    this.hudBackpackBtn.addEventListener('click', toggleBp);
    this.touchBackpackBtn.addEventListener('click', toggleBp);
    this.backpackCloseBtn.addEventListener('click', toggleBp);

    this.backpackOverlayEl.addEventListener('click', (e) => {
      if (e.target === this.backpackOverlayEl && performance.now() - this.lastBackpackToggleTs > 320) {
        this.lastBackpackToggleTs = performance.now();
        handlers.onToggleBackpack();
      }
    });

    this.tabBpItemsBtn = document.getElementById('tab-bp-items') as HTMLButtonElement | null;
    this.tabBpOperatorBtn = document.getElementById('tab-bp-operator') as HTMLButtonElement | null;
    if (this.tabBpItemsBtn && this.tabBpOperatorBtn) {
      this.tabBpItemsBtn.addEventListener('click', () => this.setBackpackMobileTab('items'));
      this.tabBpOperatorBtn.addEventListener('click', () => this.setBackpackMobileTab('operator'));
    }
    this.backpackUseBtn.addEventListener('click', () => {
      if (this.backpackSelection.type === 'equip') {
        this.onUnequipSlot(this.backpackSelection.slot);
      } else {
        this.onUseBackpackItem(this.backpackSelection.index);
      }
    });
    this.backpackDiscardOneBtn.addEventListener('click', () => {
      if (this.backpackSelection.type === 'bag') {
        this.onDiscardBackpackItem(this.backpackSelection.index, false);
      }
    });
    this.backpackDiscardAllBtn.addEventListener('click', () => {
      if (this.backpackSelection.type === 'bag') {
        this.onDiscardBackpackItem(this.backpackSelection.index, true);
      }
    });

    // Boss Bar
    this.bossBarWrapEl = this.requireEl('boss-bar-wrap');
    this.bossNameEl = this.requireEl('boss-name');
    this.bossHpValEl = this.requireEl('boss-hp-val');
    this.bossHpFillEl = this.requireEl('boss-hp-fill');

    // Lore & Black Transition Curtain
    this.blackFadeCurtainEl = this.requireEl('black-fade-curtain');
    this.loreScreenEl = this.requireEl('campaign-lore-screen');
    this.loreKickerEl = this.requireEl('lore-kicker');
    this.loreTitleEl = this.requireEl('lore-title');
    this.loreSubtitleEl = this.requireEl('lore-subtitle');
    this.loreImageWrapEl = this.requireEl('lore-image-wrap');
    this.loreImageEl = this.requireEl('lore-image') as HTMLImageElement;
    this.loreBodyEl = this.requireEl('lore-body');
    this.loreFutureNoteEl = this.requireEl('lore-future-note');
    this.loreBulletsEl = this.requireEl('lore-bullets');
    this.loreCreditsEl = this.requireEl('lore-credits');
    this.loreStatsEl = this.requireEl('lore-stats');
    this.loreStatKillsEl = this.requireEl('lore-stat-kills');
    this.loreStatAccEl = this.requireEl('lore-stat-acc');
    this.loreStatDmgEl = this.requireEl('lore-stat-dmg');
    this.loreStatTimeEl = this.requireEl('lore-stat-time');
    this.loreTimerFillEl = this.requireEl('lore-timer-fill');
    this.lorePrimaryBtn = this.requireEl('btn-lore-primary') as HTMLButtonElement;
    this.loreSecondaryBtn = this.requireEl('btn-lore-secondary') as HTMLButtonElement;

    // Toast feedback
    this.toastEl = this.requireEl('toast-feedback');

    // Base Mode UI Elements & Handlers
    this.onSelectBaseWeapon = handlers.onSelectBaseWeapon;
    this.onOpenBaseModal = handlers.onOpenBaseModal;
    this.onTransferStashToBackpack = handlers.onTransferStashToBackpack;
    this.onTransferBackpackToStash = handlers.onTransferBackpackToStash;
    this.onUnloadAllToStash = handlers.onUnloadAllToStash;
    this.onEquipFromStash = handlers.onEquipFromStash;
    this.onStoreEquippedToStash = handlers.onStoreEquippedToStash;
    this.onSellStashItem = handlers.onSellStashItem;
    this.onDismantleStashItem = handlers.onDismantleStashItem;
    this.onSellBaseWeapon = handlers.onSellBaseWeapon;
    this.onDismantleBaseWeapon = handlers.onDismantleBaseWeapon;
    this.onUpgradeBaseModule = handlers.onUpgradeBaseModule;
    this.onCraftBaseItem = handlers.onCraftBaseItem;
    this.onEquipBaseWeaponFromStash = handlers.onEquipBaseWeaponFromStash;
    this.onStoreBaseWeapon = handlers.onStoreBaseWeapon;
    this.onEnterBaseMode = handlers.onEnterBaseMode;
    this.onRestartRun = handlers.onRestartRun;

    this.baseStashOverlayEl = this.requireEl('base-stash-overlay');
    this.baseStashCreditsEl = this.requireEl('base-stash-credits');
    this.baseStashCapacityEl = this.requireEl('base-stash-capacity');
    this.baseStashEmptyEl = this.requireEl('base-stash-empty');
    this.baseStashGridEl = this.requireEl('base-stash-grid');
    this.baseWeaponStashCountEl = this.requireEl('base-weapon-stash-count');
    this.baseWeaponStashEmptyEl = this.requireEl('base-weapon-stash-empty');
    this.baseWeaponStashGridEl = this.requireEl('base-weapon-stash-grid');
    this.baseLoadoutWeaponsEl = this.requireEl('base-loadout-weapons');
    this.baseDerivedSummaryEl = this.requireEl('base-derived-summary');
    for (const slot of ['helmet', 'vest', 'gloves', 'boots'] as EquipmentSlot[]) {
      const btn = document.querySelector<HTMLButtonElement>(`[data-base-equip-slot="${slot}"]`);
      if (btn) {
        this.baseEquipSlotButtons.set(slot, btn);
        btn.addEventListener('click', () => {
          this.baseSelection = { type: 'equip', slot };
          if (this.lastBaseSnap) {
            this.syncBaseStashModal(this.lastBaseSnap);
          }
        });
      }
    }
    this.baseBagCapacityEl = this.requireEl('base-bag-capacity');
    this.baseUnloadAllBtn = this.requireEl('btn-base-unload-all') as HTMLButtonElement;
    this.baseUnloadAllBtn.addEventListener('click', () => this.onUnloadAllToStash());
    this.baseBagGridEl = this.requireEl('base-bag-grid');
    this.baseInspectorEmptyEl = this.requireEl('base-inspector-empty');
    this.baseInspectorDetailEl = this.requireEl('base-inspector-detail');
    this.baseDetailImgEl = this.requireEl('base-detail-img') as HTMLImageElement;
    this.baseDetailCatEl = this.requireEl('base-detail-cat');
    this.baseDetailQtyEl = this.requireEl('base-detail-qty');
    this.baseDetailNameEl = this.requireEl('base-detail-name');
    this.baseDetailEffectEl = this.requireEl('base-detail-effect');
    this.baseDetailDescEl = this.requireEl('base-detail-desc');
    this.baseInspectorPrimaryBtn = this.requireEl('btn-base-inspector-primary') as HTMLButtonElement;
    this.baseInspectorSecondaryBtn = this.requireEl('btn-base-inspector-secondary') as HTMLButtonElement;
    this.baseInspectorEconRowEl = this.requireEl('base-inspector-econ-row');
    this.baseInspectorSellBtn = this.requireEl('btn-base-inspector-sell') as HTMLButtonElement;
    this.baseInspectorSellAllBtn = this.requireEl('btn-base-inspector-sell-all') as HTMLButtonElement;
    this.baseInspectorDismantleBtn = this.requireEl('btn-base-inspector-dismantle') as HTMLButtonElement;
    this.baseActionConfirmOverlayEl = this.requireEl('base-action-confirm-overlay');
    this.baseActionConfirmTitleEl = this.requireEl('base-action-confirm-title');
    this.baseActionConfirmTextEl = this.requireEl('base-action-confirm-text');
    this.baseActionConfirmBtn = this.requireEl('btn-base-action-confirm') as HTMLButtonElement;

    this.requireEl('btn-base-stash-to-workshop').addEventListener('click', () =>
      handlers.onOpenBaseModal('workshop'),
    );
    this.requireEl('btn-base-stash-close').addEventListener('click', () => handlers.onCloseBaseModal());
    this.baseStashOverlayEl.addEventListener('click', (e) => {
      if (e.target === this.baseStashOverlayEl) {
        handlers.onCloseBaseModal();
      }
    });
    this.tabBaseStashBtn = document.getElementById('tab-base-stash') as HTMLButtonElement | null;
    this.tabBaseLoadoutBtn = document.getElementById('tab-base-loadout') as HTMLButtonElement | null;
    this.tabBaseStashBtn?.addEventListener('click', () => this.setBaseStashMobileTab('stash'));
    this.tabBaseLoadoutBtn?.addEventListener('click', () => this.setBaseStashMobileTab('loadout'));

    this.baseInspectorPrimaryBtn.addEventListener('click', () => {
      if (this.baseSelection.type === 'stash') {
        this.onTransferStashToBackpack(this.baseSelection.index);
      } else if (this.baseSelection.type === 'bag') {
        this.onTransferBackpackToStash(this.baseSelection.index);
      } else {
        this.onStoreEquippedToStash(this.baseSelection.slot);
      }
    });
    this.baseInspectorSecondaryBtn.addEventListener('click', () => {
      if (this.baseSelection.type === 'stash') {
        this.onEquipFromStash(this.baseSelection.index);
      } else if (this.baseSelection.type === 'bag') {
        this.onTransferBackpackToStash(this.baseSelection.index, true);
      }
    });
    this.baseInspectorSellBtn.addEventListener('click', () => {
      if (this.baseSelection.type === 'stash') {
        this.onSellStashItem(this.baseSelection.index, false);
      }
    });
    this.baseInspectorSellAllBtn.addEventListener('click', () => {
      if (this.baseSelection.type === 'stash') {
        this.onSellStashItem(this.baseSelection.index, true);
      }
    });
    this.baseInspectorDismantleBtn.addEventListener('click', () => {
      if (this.baseSelection.type !== 'stash') return;
      const item = this.lastBaseSnap?.baseMode?.stashItems[this.baseSelection.index];
      if (!item || item.scrapYield <= 0) return;
      const stashIndex = this.baseSelection.index;
      this.openBaseActionConfirmation(
        'Confirmar desmontagem?',
        `Desmontar 1 unidade de ${item.name} para obter ${item.scrapYield} Sucata? Esta ação não pode ser desfeita.`,
        'Desmontar',
        this.baseInspectorDismantleBtn,
        () => this.onDismantleStashItem(stashIndex, false),
      );
    });
    this.requireEl('btn-base-action-cancel').addEventListener('click', () =>
      this.closeBaseActionConfirmation(),
    );
    this.baseActionConfirmBtn.addEventListener('click', () => {
      const action = this.pendingBaseAction;
      this.closeBaseActionConfirmation();
      action?.();
    });
    this.baseActionConfirmOverlayEl.addEventListener('click', (e) => {
      if (e.target === this.baseActionConfirmOverlayEl) {
        this.closeBaseActionConfirmation();
      }
    });

    this.baseWorkshopOverlayEl = this.requireEl('base-workshop-overlay');
    this.baseWorkshopCreditsEl = this.requireEl('base-workshop-credits');
    this.baseWorkshopScrapEl = this.requireEl('base-workshop-scrap');
    this.baseModulesListEl = this.requireEl('base-modules-list');
    this.baseCraftSubEl = this.requireEl('base-craft-sub');
    this.baseCraftListEl = this.requireEl('base-craft-list');
    this.requireEl('btn-base-workshop-to-stash').addEventListener('click', () =>
      handlers.onOpenBaseModal('stash'),
    );
    this.requireEl('btn-base-workshop-close').addEventListener('click', () => handlers.onCloseBaseModal());
    this.baseWorkshopOverlayEl.addEventListener('click', (e) => {
      if (e.target === this.baseWorkshopOverlayEl) {
        handlers.onCloseBaseModal();
      }
    });
    this.tabBaseModulesBtn = document.getElementById('tab-base-modules') as HTMLButtonElement | null;
    this.tabBaseCraftBtn = document.getElementById('tab-base-craft') as HTMLButtonElement | null;
    this.tabBaseModulesBtn?.addEventListener('click', () => this.setBaseWorkshopMobileTab('modules'));
    this.tabBaseCraftBtn?.addEventListener('click', () => this.setBaseWorkshopMobileTab('craft'));

    this.baseUpgradeOverlayEl = this.requireEl('base-upgrade-overlay');
    this.baseUpgradeTitleEl = this.requireEl('base-upgrade-title');
    this.baseUpgradeCreditsEl = this.requireEl('base-upgrade-credits');
    this.baseUpgradeScrapEl = this.requireEl('base-upgrade-scrap');
    this.baseUpgradeStationsListEl = this.requireEl('base-upgrade-stations-list');
    this.baseUpgradeModulesListEl = this.requireEl('base-upgrade-modules-list');
    this.baseUpgradeServiceBtn = this.requireEl('btn-base-upgrade-service') as HTMLButtonElement;
    this.requireEl('btn-base-upgrade-close').addEventListener('click', () => handlers.onCloseBaseModal());
    this.baseUpgradeStationsListEl.addEventListener('click', (event) => {
      if (!(event.target instanceof Element)) return;
      const button = event.target.closest<HTMLButtonElement>('[data-base-station-id]');
      const stationId = button?.dataset.baseStationId;
      if (!stationId) return;
      this.selectedBaseUpgradeStationId = stationId;
      this.lastBaseUpgradeStationSig = '';
      if (this.lastBaseSnap) this.syncBaseUpgradeStationModal(this.lastBaseSnap);
    });
    this.baseUpgradeOverlayEl.addEventListener('click', (e) => {
      if (e.target === this.baseUpgradeOverlayEl) handlers.onCloseBaseModal();
    });
    this.baseUpgradeServiceBtn.addEventListener('click', () => {
      const station = BASE_STATIONS.find((item) => item.id === this.selectedBaseUpgradeStationId);
      if (station?.serviceModal) this.onOpenBaseModal(station.serviceModal);
    });

    this.baseDeployOverlayEl = this.requireEl('base-deploy-overlay');
    this.baseDeployCreditsEl = this.requireEl('base-deploy-credits');
    this.baseDeployZonesEl = this.requireEl('base-deploy-zones');
    this.baseDeployZoneCodeEl = this.requireEl('base-deploy-zone-code');
    this.baseDeployZoneNameEl = this.requireEl('base-deploy-zone-name');
    this.baseDeployZoneDescEl = this.requireEl('base-deploy-zone-desc');
    this.baseDeployUnlockEl = this.requireEl('base-deploy-unlock');
    this.baseDeployThreatEl = this.requireEl('base-deploy-threat');
    this.baseDeployWeaponEl = this.requireEl('base-deploy-weapon');
    this.baseDeployGearEl = this.requireEl('base-deploy-gear');
    this.baseDeployBagEl = this.requireEl('base-deploy-bag');
    this.baseDeployLootTagsEl = this.requireEl('base-deploy-loot-tags');
    this.baseDeployLaunchBtn = this.requireEl('btn-base-deploy-launch') as HTMLButtonElement;
    this.requireEl('btn-base-deploy-close').addEventListener('click', () => handlers.onCloseBaseModal());
    this.baseDeployOverlayEl.addEventListener('click', (e) => {
      if (e.target === this.baseDeployOverlayEl) {
        handlers.onCloseBaseModal();
      }
    });
    this.requireEl('btn-base-deploy-stash').addEventListener('click', () => handlers.onOpenBaseModal('stash'));
    this.baseDeployLaunchBtn.addEventListener('click', () => {
      handlers.onLaunchBaseRaid(this.selectedRaidZoneId);
    });

    this.endRaidSummaryEl = this.requireEl('end-raid-summary');
    this.endRaidCreditsEl = this.requireEl('end-raid-credits');
    this.endRaidLootEl = this.requireEl('end-raid-loot');
    this.endRaidScrapEl = this.requireEl('end-raid-scrap');
    this.endRaidSafetyEl = this.requireEl('end-raid-safety');

    const bindIntroChoice = (buttonId: string, fullscreen: boolean) => {
      const button = this.requireEl(buttonId) as HTMLButtonElement;
      button.addEventListener('keydown', (event) => {
        if (event.key === ' ' || event.key === 'Enter') {
          event.stopPropagation();
        }
      });
      button.addEventListener('click', () => handlers.onSkipIntro(fullscreen));
    };
    bindIntroChoice('btn-intro-window', false);
    bindIntroChoice('btn-intro-fullscreen', true);
    this.menuMusicToggleBtns = [
      this.requireEl('btn-intro-music-toggle') as HTMLButtonElement,
      this.requireEl('btn-menu-music-toggle') as HTMLButtonElement,
    ];
    for (const button of this.menuMusicToggleBtns) {
      button.addEventListener('click', () => {
        this.setMenuMusicEnabled(handlers.onToggleMenuMusic());
      });
    }

    const fsBtn = this.requireEl('btn-fullscreen-toggle');
    fsBtn.addEventListener('click', () => {
      toggleAppFullscreen();
    });

    const fsOnBtn = document.getElementById('btn-setting-fullscreen-on');
    const fsOffBtn = document.getElementById('btn-setting-fullscreen-off');
    if (fsOnBtn && fsOffBtn) {
      fsOnBtn.addEventListener('click', () => {
        requestAppFullscreen();
      });
      fsOffBtn.addEventListener('click', () => {
        exitAppFullscreen();
      });
    }

    const updateFsUi = (isFs: boolean) => {
      fsBtn.textContent = isFs ? '⛷ Janela [F11]' : '⛶ Tela Cheia [F11]';
      fsBtn.setAttribute('aria-pressed', isFs ? 'true' : 'false');
      if (fsOnBtn && fsOffBtn) {
        fsOnBtn.classList.toggle('is-active', isFs);
        fsOffBtn.classList.toggle('is-active', !isFs);
      }
    };
    setupFullscreenShortcuts(updateFsUi);

    this.menuPrimaryBtn.addEventListener('click', () => handlers.onPrimaryMenuAction());
    this.menuTutorialBtn.addEventListener('click', () => handlers.onStartTutorial());
    this.menuNewCampaignBtn.addEventListener('click', () => handlers.onStartNewCampaign());
    this.menuRestartBtn.addEventListener('click', () => handlers.onRestartRun());
    this.requireEl('btn-menu-base').addEventListener('click', () => {
      this.transitionWithFade(() => handlers.onEnterBaseMode());
    });
    this.requireEl('btn-menu-campaign').addEventListener('click', () => this.setMenuView('campaign'));
    this.requireEl('btn-menu-arsenal').addEventListener('click', () => this.setMenuView('arsenal'));
    this.requireEl('btn-menu-settings').addEventListener('click', () => this.setMenuView('settings'));
    this.menuHeaderBackBtn.addEventListener('click', () => this.setMenuView('main'));
    this.requireEl('btn-base-back').addEventListener('click', () => this.setMenuView('main'));
    this.requireEl('btn-base-enter').addEventListener('click', () => handlers.onEnterBaseMode());
    this.requireEl('btn-base-campaign').addEventListener('click', () => handlers.onPrimaryMenuAction());
    this.requireEl('btn-base-arsenal').addEventListener('click', () => this.setMenuView('arsenal'));
    this.requireEl('btn-campaign-back').addEventListener('click', () => this.setMenuView('main'));
    this.requireEl('btn-arsenal-back').addEventListener('click', () => this.setMenuView('main'));
    this.requireEl('btn-settings-back').addEventListener('click', () => this.setMenuView('main'));
    this.requireEl('btn-campaign-arsenal').addEventListener('click', () => this.setMenuView('arsenal'));
    this.arsenalStartBtn.addEventListener('click', () => handlers.onPrimaryMenuAction());

    this.buildArsenalCards(handlers.onSelectWeapon);

    this.campaignStartBtn.addEventListener('click', () => handlers.onPrimaryMenuAction());

    this.saveExportBtn.addEventListener('click', () => {
      const jsonText = handlers.onExportSave();
      const blob = new Blob([jsonText], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'kazzar-progresso.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      this.showToast('Save JSON exportado!');
    });

    this.saveImportBtn.addEventListener('click', () => {
      this.saveImportInput.click();
    });

    this.saveImportInput.addEventListener('change', async () => {
      const file = this.saveImportInput.files?.[0];
      this.saveImportInput.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        handlers.onImportSave(text);
      } catch {
        this.showToast('Não foi possível ler o arquivo selecionado.');
      }
    });

    this.saveResetBtn.addEventListener('click', () => {
      if (!this.resetArmed) {
        this.resetArmed = true;
        this.saveResetBtn.textContent = 'Confirmar Reset?';
        this.saveResetBtn.classList.add('is-armed');
        if (this.resetConfirmTimer) {
          window.clearTimeout(this.resetConfirmTimer);
        }
        this.resetConfirmTimer = window.setTimeout(() => {
          this.disarmResetButton();
        }, 3500);
        return;
      }
      this.disarmResetButton();
      handlers.onResetProgress();
    });

    this.hudMenuBtn.addEventListener('click', () => handlers.onTogglePauseMenu());
    this.hudMuteBtn.addEventListener('click', () => handlers.onToggleMute());
    this.hudPerspectiveBtn.addEventListener('click', (e) => {
      e.preventDefault();
      handlers.onTogglePerspective();
    });

    this.endReplayBtn.addEventListener('click', () => {
      if (this.lastBaseSnap?.gameMode === 'base_raid') {
        this.onEnterBaseMode();
      } else {
        this.onRestartRun();
      }
    });
    this.endMenuBtn.addEventListener('click', () => handlers.onReturnToMenu());

    // Lore / Credits Button Handlers
    this.lorePrimaryBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.triggerLoreAdvance();
    });
    this.loreSecondaryBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!this.loreInputReady) return;
      const cb = this.loreSecondaryCallback ?? (() => handlers.onReturnToMenu());
      this.completeLoreWithFadeOut(cb);
    });

    // Keyboard advance for Lore screen & 1-4 quick selection in Arsenal
    window.addEventListener('keydown', (e) => {
      if (!this.baseActionConfirmOverlayEl.hidden && e.key === 'Escape') {
        e.preventDefault();
        this.closeBaseActionConfirmation();
        return;
      }
      if (!this.loreScreenEl.hidden || this.blackFadeCurtainEl.classList.contains('is-black')) {
        if (e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault();
          if (this.loreInputReady) {
            this.triggerLoreAdvance();
          }
        }
        return;
      }
      if (!this.leftMenuEl.hidden && !this.menuArsenalView.hidden) {
        if (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4') {
          const weaponId = WEAPON_ORDER[Number(e.key) - 1];
          if (weaponId) {
            e.preventDefault();
            handlers.onSelectWeapon(weaponId);
          }
        }
      }
    });

    this.settingButtons = Array.from(
      document.querySelectorAll<HTMLButtonElement>('[data-setting]'),
    );
    for (const btn of this.settingButtons) {
      btn.addEventListener('click', () => {
        const key = btn.dataset.setting as keyof GameSettings | undefined;
        const val = btn.dataset.value;
        if (!key || val === undefined) return;
        if (key === 'fpsCap') {
          handlers.onUpdateSettings({ fpsCap: Number(val) as FpsCap });
        } else if (key === 'quality') {
          handlers.onUpdateSettings({ quality: val as GraphicsQuality });
        } else if (key === 'resolutionScale') {
          handlers.onUpdateSettings({ resolutionScale: Number(val) as ResolutionScale });
        } else if (
          key === 'shadows' ||
          key === 'particles' ||
          key === 'bloom' ||
          key === 'dynamicLights' ||
          key === 'foliageDetail' ||
          key === 'showFps' ||
          key === 'muted'
        ) {
          handlers.onUpdateSettings({ [key]: val === 'true' });
        }
      });
    }
  }

  private requireEl(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing DOM element #${id}`);
    return el;
  }

  public showToast(msg: string): void {
    if (this.toastTimer) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastEl.classList.remove('is-leaving');
    this.toastEl.textContent = msg;
    this.toastEl.hidden = false;
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.add('is-leaving');
      this.toastTimer = window.setTimeout(() => {
        this.toastEl.hidden = true;
        this.toastEl.classList.remove('is-leaving');
        this.toastTimer = 0;
      }, 180);
    }, 2620);
  }

  public showLore(
    screen: CampaignLoreScreen,
    onAdvance: () => void,
    onSecondary?: () => void,
    snap?: HudSnapshot,
  ): void {
    if (this.loreAutoAdvanceTimer) {
      window.clearTimeout(this.loreAutoAdvanceTimer);
      this.loreAutoAdvanceTimer = 0;
    }
    if (this.loreRevealTimer) {
      window.clearTimeout(this.loreRevealTimer);
      this.loreRevealTimer = 0;
    }

    this.loreAdvanceCallback = onAdvance;
    this.loreSecondaryCallback = onSecondary ?? null;

    const isBlackCentered = true;
    const isCredits = Boolean(screen.isCredits);
    const useTwoSecFadeIn = screen.stage !== 'before_map1';

    this.loreScreenEl.classList.toggle('overlay--lore-black', isBlackCentered);
    this.loreScreenEl.classList.toggle('overlay--lore-credits', isCredits);
    this.loreScreenEl.setAttribute('aria-label', isCredits ? 'Fim de Jogo e Créditos' : 'Transição de Fase');

    this.loreKickerEl.textContent = screen.chapterKicker;
    this.loreTitleEl.textContent = screen.title;
    this.loreSubtitleEl.textContent = screen.subtitle;

    // Optional Artwork Image
    if (screen.imageUrl) {
      this.loreImageEl.src = screen.imageUrl;
      this.loreImageWrapEl.hidden = false;
    } else {
      this.loreImageWrapEl.hidden = true;
    }

    // Paragraphs
    this.loreBodyEl.innerHTML = '';
    for (const p of screen.paragraphs) {
      const pEl = document.createElement('p');
      pEl.textContent = p;
      this.loreBodyEl.appendChild(pEl);
    }

    // Future content notice (Credits)
    if (screen.futureNote) {
      this.loreFutureNoteEl.textContent = screen.futureNote;
      this.loreFutureNoteEl.hidden = false;
    } else {
      this.loreFutureNoteEl.hidden = true;
    }

    // Bullet points
    if (screen.bulletPoints && screen.bulletPoints.length > 0) {
      this.loreBulletsEl.innerHTML = '';
      for (const b of screen.bulletPoints) {
        const bEl = document.createElement('div');
        bEl.className = 'lore-bullet-item';
        bEl.textContent = b;
        this.loreBulletsEl.appendChild(bEl);
      }
      this.loreBulletsEl.hidden = false;
    } else {
      this.loreBulletsEl.hidden = true;
    }

    // Structured Credits Blocks (Sector 05 Final Victory)
    if (screen.creditsBlocks && screen.creditsBlocks.length > 0) {
      this.loreCreditsEl.innerHTML = '';
      for (const block of screen.creditsBlocks) {
        const blockEl = document.createElement('div');
        blockEl.className = 'lore-credits-block';

        const headEl = document.createElement('div');
        headEl.className = 'lore-credits-heading';
        headEl.textContent = block.heading;
        blockEl.appendChild(headEl);

        for (const line of block.lines) {
          const lineEl = document.createElement('div');
          lineEl.className = 'lore-credits-line';
          lineEl.textContent = line;
          blockEl.appendChild(lineEl);
        }

        this.loreCreditsEl.appendChild(blockEl);
      }
      this.loreCreditsEl.hidden = false;
    } else {
      this.loreCreditsEl.hidden = true;
    }

    // Epilogue / Credits KPIs (if available)
    if (screen.stage === 'after_boss' && snap) {
      const mins = Math.floor(snap.elapsedSeconds / 60);
      const secs = Math.floor(snap.elapsedSeconds % 60);
      const acc = snap.stats.shotsFired > 0 ? Math.round((snap.stats.hitsLanded / snap.stats.shotsFired) * 100) : 0;
      this.loreStatKillsEl.textContent = String(snap.kills);
      this.loreStatAccEl.textContent = `${acc}%`;
      this.loreStatDmgEl.textContent = String(Math.round(snap.stats.damageDealt));
      this.loreStatTimeEl.textContent = `${mins}:${String(secs).padStart(2, '0')}`;
      this.loreStatsEl.hidden = false;
    } else {
      this.loreStatsEl.hidden = true;
    }

    // Buttons
    this.lorePrimaryBtn.textContent = screen.actionButtonLabel;
    if (screen.secondaryButtonLabel) {
      this.loreSecondaryBtn.textContent = screen.secondaryButtonLabel;
      this.loreSecondaryBtn.hidden = false;
    } else {
      this.loreSecondaryBtn.hidden = true;
    }

    this.loreTimerFillEl.style.transition = 'none';
    this.loreTimerFillEl.style.width = '0%';

    const revealText = () => {
      this.loreScreenEl.classList.add('is-entering');
      this.loreScreenEl.hidden = false;
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          this.loreScreenEl.classList.remove('is-entering');
        });
      });
      this.loreInputReady = true;

      if (screen.autoAdvanceSeconds && screen.autoAdvanceSeconds > 0) {
        const durMs = screen.autoAdvanceSeconds * 1000;
        this.loreTimerFillEl.style.transition = `width ${screen.autoAdvanceSeconds}s linear`;
        requestAnimationFrame(() => {
          this.loreTimerFillEl.style.width = '100%';
        });
        this.loreAutoAdvanceTimer = window.setTimeout(() => {
          this.triggerLoreAdvance();
        }, durMs);
      }
    };

    if (useTwoSecFadeIn) {
      this.loreInputReady = false;
      this.loreScreenEl.hidden = true;
      this.blackFadeCurtainEl.classList.add('is-black');
      this.loreRevealTimer = window.setTimeout(() => {
        this.loreRevealTimer = 0;
        revealText();
      }, 2000);
    } else {
      this.blackFadeCurtainEl.classList.add('is-black');
      revealText();
    }
  }

  public hideLore(): void {
    if (this.loreAutoAdvanceTimer) {
      window.clearTimeout(this.loreAutoAdvanceTimer);
      this.loreAutoAdvanceTimer = 0;
    }
    if (this.loreRevealTimer) {
      window.clearTimeout(this.loreRevealTimer);
      this.loreRevealTimer = 0;
    }
    if (this.menuFadeTimer) {
      window.clearTimeout(this.menuFadeTimer);
      this.menuFadeTimer = 0;
    }
    this.loreInputReady = false;
    this.loreScreenEl.hidden = true;
    this.loreScreenEl.classList.remove('is-entering', 'overlay--lore-black', 'overlay--lore-credits');
    this.blackFadeCurtainEl.classList.remove('is-black');
    this.loreAdvanceCallback = null;
    this.loreSecondaryCallback = null;
  }

  private completeLoreWithFadeOut(cb: () => void): void {
    if (this.loreAutoAdvanceTimer) {
      window.clearTimeout(this.loreAutoAdvanceTimer);
      this.loreAutoAdvanceTimer = 0;
    }
    if (this.loreRevealTimer) {
      window.clearTimeout(this.loreRevealTimer);
      this.loreRevealTimer = 0;
    }
    this.loreInputReady = false;
    // Keep #black-fade-curtain opaque black while hiding text & initializing the next sector underneath
    this.blackFadeCurtainEl.classList.add('is-black');
    this.loreScreenEl.hidden = true;
    this.loreScreenEl.classList.remove('is-entering', 'overlay--lore-black', 'overlay--lore-credits');
    this.loreAdvanceCallback = null;
    this.loreSecondaryCallback = null;

    cb();

    // Smooth 2s fade-out revealing the newly loaded sector or menu
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        this.blackFadeCurtainEl.classList.remove('is-black');
      });
    });
  }

  public transitionWithFade(onBlackCallback: () => void): void {
    if (this.menuFadeTimer) {
      window.clearTimeout(this.menuFadeTimer);
      this.menuFadeTimer = 0;
    }
    this.blackFadeCurtainEl.classList.add('is-black');
    this.menuFadeTimer = window.setTimeout(() => {
      this.menuFadeTimer = 0;
      onBlackCallback();
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          this.blackFadeCurtainEl.classList.remove('is-black');
        });
      });
    }, 2050);
  }

  public isLoreActive(): boolean {
    return !this.loreScreenEl.hidden || this.blackFadeCurtainEl.classList.contains('is-black');
  }

  private triggerLoreAdvance(): void {
    if (!this.loreInputReady) return;
    if (this.loreAdvanceCallback) {
      const cb = this.loreAdvanceCallback;
      this.completeLoreWithFadeOut(cb);
    }
  }

  private disarmResetButton(): void {
    this.resetArmed = false;
    if (this.resetConfirmTimer) {
      window.clearTimeout(this.resetConfirmTimer);
      this.resetConfirmTimer = 0;
    }
    this.saveResetBtn.textContent = 'Zerar Progresso';
    this.saveResetBtn.classList.remove('is-armed');
  }

  private syncCampaignStagesList(campaign: CampaignProgressSnapshot): void {
    const unlockedCount = campaign.unlockedLevelIds.length;
    const totalCount = LEVELS.length;
    this.menuCampaignBadgeEl.textContent = `${unlockedCount}/${totalCount} FASES`;
    this.campaignProgressMetaEl.textContent = `${unlockedCount}/${totalCount} Desbloqueadas`;

    this.syncStoryProgressBar(campaign);

    const sig = `${campaign.currentLevelId}|${campaign.unlockedLevelIds.join(',')}|${campaign.completedLevelIds.join(',')}`;
    if (sig === this.lastCampaignStagesSig) return;
    this.lastCampaignStagesSig = sig;

    this.campaignStagesListEl.innerHTML = '';
    const unlockedSet = new Set(campaign.unlockedLevelIds);
    const completedSet = new Set(campaign.completedLevelIds);

    LEVELS.forEach((lvl, idx) => {
      const isUnlocked = unlockedSet.has(lvl.id);
      const isCompleted = completedSet.has(lvl.id);
      const isCurrent = campaign.currentLevelId === lvl.id;

      const card = document.createElement('button');
      card.type = 'button';
      card.disabled = !isUnlocked;
      card.className = [
        'campaign-stage-card',
        'campaign-stage-btn',
        isCurrent ? 'is-current' : '',
        isCompleted ? 'is-completed' : '',
        !isUnlocked ? 'is-locked' : '',
      ]
        .filter(Boolean)
        .join(' ');

      const artwork = document.createElement('img');
      artwork.className = 'campaign-stage-art';
      artwork.src = getCampaignStageImageUrl(lvl.stageIndex);
      artwork.alt = `Ilustração de ambientação: ${lvl.name}`;
      artwork.loading = 'lazy';

      const content = document.createElement('div');
      content.className = 'campaign-stage-content';

      const head = document.createElement('div');
      head.className = 'campaign-stage-head';

      const tag = document.createElement('span');
      tag.className = `campaign-stage-tag${lvl.hasBoss ? ' campaign-stage-tag--danger' : ''}`;
      const bossSuffix = lvl.bossConfig ? ` · Chefe: ${lvl.bossConfig.name}` : '';
      tag.textContent = `FASE ${String(lvl.stageIndex).padStart(2, '0')}${bossSuffix}`;

      const status = document.createElement('span');
      if (isCurrent && !isCompleted) {
        status.className = 'campaign-stage-status is-current';
        status.textContent = 'PAROU AQUI';
      } else if (isCurrent && isCompleted) {
        status.className = 'campaign-stage-status is-completed';
        status.textContent = 'ATUAL · CONCLUÍDA';
      } else if (isCompleted) {
        status.className = 'campaign-stage-status is-completed';
        status.textContent = 'CONCLUÍDA';
      } else if (isUnlocked) {
        status.className = 'campaign-stage-status is-unlocked';
        status.textContent = 'DESBLOQUEADA';
      } else {
        status.className = 'campaign-stage-status is-locked';
        status.textContent = 'BLOQUEADA';
      }

      head.append(tag, status);

      const title = document.createElement('strong');
      title.className = 'campaign-stage-name';
      title.textContent = `${lvl.sectorCode} — ${lvl.name}`;

      const desc = document.createElement('p');
      desc.className = 'campaign-stage-desc';
      desc.textContent = lvl.description;

      const cta = document.createElement('span');
      cta.className = 'campaign-stage-cta';
      if (!isUnlocked) {
        const prev = LEVELS[idx - 1];
        cta.textContent = `Conclua o ${prev ? prev.sectorCode : 'setor anterior'} para liberar`;
      } else if (isCurrent && campaign.hasSavedProgress) {
        cta.textContent = 'Continuar desta fase →';
      } else if (isCompleted) {
        cta.textContent = 'Rejogar esta fase →';
      } else {
        cta.textContent = 'Ir direto para esta fase →';
      }

      content.append(head, title, desc, cta);
      card.append(artwork, content);
      if (isUnlocked) {
        card.addEventListener('click', () => this.onSelectStage(lvl.id));
      }
      this.campaignStagesListEl.appendChild(card);
    });
  }

  private syncStoryProgressBar(campaign: CampaignProgressSnapshot): void {
    const sig = `${campaign.currentLevelId}|${campaign.unlockedLevelIds.join(',')}|${campaign.completedLevelIds.join(',')}`;
    if (sig === this.lastStoryProgressSig) return;
    this.lastStoryProgressSig = sig;

    const unlockedSet = new Set(campaign.unlockedLevelIds);
    const completedSet = new Set(campaign.completedLevelIds);
    this.menuStoryProgressEl.innerHTML = '';

    LEVELS.forEach((lvl, idx) => {
      if (idx > 0) {
        const line = document.createElement('div');
        const prevCompleted = completedSet.has(LEVELS[idx - 1].id);
        line.className = `story-progress__line${prevCompleted ? ' is-lit' : ''}`;
        line.setAttribute('aria-hidden', 'true');
        this.menuStoryProgressEl.appendChild(line);
      }

      const isUnlocked = unlockedSet.has(lvl.id);
      const isCompleted = completedSet.has(lvl.id);
      const isCurrent = campaign.currentLevelId === lvl.id;

      const nodeWrap = document.createElement('div');
      nodeWrap.className = 'story-progress__step';

      const segLabel = document.createElement('span');
      segLabel.className = 'story-progress__label';
      segLabel.textContent = lvl.sectorCode.toUpperCase();

      const nodeBtn = document.createElement('button');
      nodeBtn.type = 'button';
      nodeBtn.disabled = !isUnlocked;
      nodeBtn.className = [
        'story-progress__node',
        isCurrent ? 'is-current' : '',
        isCompleted ? 'is-completed' : '',
        isUnlocked && !isCompleted && !isCurrent ? 'is-unlocked' : '',
        !isUnlocked ? 'is-locked' : '',
      ]
        .filter(Boolean)
        .join(' ');
      nodeBtn.title = isUnlocked
        ? `${lvl.sectorCode} — ${lvl.name} (Clique para jogar)`
        : `${lvl.sectorCode} — Bloqueado`;
      nodeBtn.setAttribute(
        'aria-label',
        `${lvl.sectorCode} ${lvl.name}: ${isCompleted ? 'Concluído' : isCurrent ? 'Atual' : isUnlocked ? 'Desbloqueado' : 'Bloqueado'}`,
      );
      if (isUnlocked) {
        nodeBtn.addEventListener('click', () => this.onSelectStage(lvl.id));
      }

      nodeWrap.append(segLabel, nodeBtn);
      this.menuStoryProgressEl.appendChild(nodeWrap);
    });
  }

  private buildArsenalCards(onSelectWeapon: (id: WeaponId) => void): void {
    this.arsenalListEl.innerHTML = '';
    this.weaponCards.clear();

    WEAPON_ORDER.forEach((id, index) => {
      const def = WEAPONS[id];
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'arsenal-card';
      card.dataset.weaponId = id;
      card.setAttribute('role', 'radio');
      card.setAttribute('aria-checked', 'false');

      const extraNote = `${def.magSize} + ${def.defaultReserve} mun. · Tecla [${index + 1}]`;

      card.innerHTML = `
        <div class="arsenal-card__top">
          <div class="arsenal-card__title-row">
            <span class="arsenal-card__num">[${index + 1}]</span>
            <strong class="arsenal-card__name"></strong>
            <span class="arsenal-card__cal tabular"></span>
          </div>
          <span class="arsenal-card__badge">SELECIONAR</span>
        </div>
        <div class="arsenal-card__role"></div>
        <p class="arsenal-card__desc"></p>
        <div class="arsenal-stats">
          <div class="arsenal-stat">
            <span>Dano</span>
            <div class="arsenal-stat-bar"><div style="width:${def.statsRating.damage}%"></div></div>
          </div>
          <div class="arsenal-stat">
            <span>Cadência</span>
            <div class="arsenal-stat-bar"><div style="width:${def.statsRating.fireRate}%"></div></div>
          </div>
          <div class="arsenal-stat">
            <span>Alcance</span>
            <div class="arsenal-stat-bar"><div style="width:${def.statsRating.range}%"></div></div>
          </div>
        </div>
        <div class="arsenal-card__foot tabular"></div>
      `;

      card.querySelector('.arsenal-card__name')!.textContent = def.name;
      card.querySelector('.arsenal-card__cal')!.textContent = def.ammoType.toUpperCase();
      card.querySelector('.arsenal-card__role')!.textContent = def.roleLabel;
      card.querySelector('.arsenal-card__desc')!.textContent = def.description;
      card.querySelector('.arsenal-card__foot')!.textContent = extraNote;

      card.addEventListener('click', () => {
        onSelectWeapon(id);
      });

      this.arsenalListEl.appendChild(card);
      this.weaponCards.set(id, card);
    });
  }

  private syncArsenalCards(selectedId: WeaponId): void {
    for (const [id, card] of this.weaponCards.entries()) {
      const active = id === selectedId;
      card.classList.toggle('is-selected', active);
      card.setAttribute('aria-checked', String(active));
      const badge = card.querySelector('.arsenal-card__badge');
      if (badge) {
        badge.textContent = active ? 'EQUIPADA' : 'SELECIONAR';
      }
    }
    const def = WEAPONS[selectedId] ?? WEAPONS.pistola_k9;
    const slotIdx = Math.max(0, WEAPON_ORDER.indexOf(def.id)) + 1;
    this.menuArsenalBadgeEl.textContent = def.name;
    this.campaignWeaponLabelEl.textContent = def.name;
    this.previewSlotEl.textContent = `[${slotIdx}]`;
    this.previewNameEl.textContent = def.name;
    this.previewCalEl.textContent = def.ammoType.toUpperCase();
    this.previewRoleEl.textContent = def.roleLabel;
    this.previewAmmoEl.textContent = `${def.magSize} + ${def.defaultReserve} mun.`;
    this.weaponPreview.setWeapon(def.id);
  }

  private syncPreviewVisibility(): void {
    const show = !this.leftMenuEl.hidden && !this.menuArsenalView.hidden;
    this.weaponPreview.setVisible(show);
  }

  private setMenuView(view: MenuView): void {
    this.menuMainView.hidden = view !== 'main';
    this.menuBaseView.hidden = view !== 'base';
    this.menuArsenalView.hidden = view !== 'arsenal';
    this.menuCampaignView.hidden = view !== 'campaign';
    this.menuSettingsView.hidden = view !== 'settings';
    this.menuHeaderBackBtn.hidden = view === 'main';
    this.leftMenuEl.classList.toggle('is-subview-open', view !== 'main');
    this.leftMenuEl.classList.toggle('is-settings-open', view === 'settings');
    this.leftMenuEl.classList.toggle('is-arsenal-open', view === 'arsenal');
    this.syncPreviewVisibility();
  }

  public setBackpackMobileTab(tab: 'items' | 'operator'): void {
    this.backpackMobileTab = tab;
    this.tabBpItemsBtn?.classList.toggle('is-active', tab === 'items');
    this.tabBpOperatorBtn?.classList.toggle('is-active', tab === 'operator');
    this.backpackOverlayEl.classList.toggle('tab-operator-active', tab === 'operator');
    this.backpackOverlayEl.classList.toggle('tab-items-active', tab === 'items');
    if (this.operatorPreview && tab === 'operator') {
      this.operatorPreview.setVisible(true);
      this.operatorPreview.resize();
    }
  }

  private syncSettingsButtons(settings: GameSettings): void {
    for (const btn of this.settingButtons) {
      const key = btn.dataset.setting as keyof GameSettings | undefined;
      const val = btn.dataset.value;
      if (!key || val === undefined) continue;
      const isActive = String(settings[key]) === val;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    }
  }

  public setMenuMusicEnabled(enabled: boolean): void {
    const action = enabled ? 'Desligar música' : 'Ligar música';
    for (const button of this.menuMusicToggleBtns) {
      button.textContent = action;
      button.title = action;
      button.setAttribute('aria-label', action);
      button.setAttribute('aria-pressed', String(enabled));
    }
  }

  public update(snap: HudSnapshot): void {
    const isIntro = snap.state === 'INTRO';
    const isMenuOrPaused = snap.state === 'MENU' || snap.state === 'PAUSED';
    const isPlaying = snap.state === 'PLAYING';
    const isEnd = (snap.state === 'VICTORY' || snap.state === 'GAMEOVER') && !snap.suppressEndScreen;

    if (isMenuOrPaused && !this.wasMenuOpen) {
      this.setMenuView('main');
    }
    this.wasMenuOpen = isMenuOrPaused;

    this.introEl.hidden = !isIntro;
    this.leftMenuEl.hidden = !isMenuOrPaused;
    this.endEl.hidden = !isEnd;
    this.syncPreviewVisibility();

    const activeBaseModal = isPlaying ? (snap.baseMode?.activeModal ?? 'none') : 'none';
    const isBaseStashOpen = activeBaseModal === 'stash';
    const isBaseWorkshopOpen = activeBaseModal === 'workshop';
    const isBaseDeployOpen = activeBaseModal === 'deploy';
    const isBaseUpgradeOpen = activeBaseModal === 'upgrade';
    const isBaseModalOpen =
      isBaseStashOpen || isBaseWorkshopOpen || isBaseDeployOpen || isBaseUpgradeOpen;
    const isBackpackOpen = isPlaying && Boolean(snap.backpackOpen) && !isBaseModalOpen;
    const isUiBlockingModal = isBackpackOpen || isBaseModalOpen;
    const isTouch = document.body.classList.contains('is-touch');

    document.body.classList.toggle('is-backpack-open', isBackpackOpen);
    document.body.classList.toggle('is-base-modal-open', isBaseModalOpen);
    document.body.classList.toggle(
      'is-base-mode',
      isPlaying && (snap.gameMode === 'base' || snap.gameMode === 'base_raid'),
    );

    this.backpackOverlayEl.hidden = !isBackpackOpen;
    this.baseStashOverlayEl.hidden = !isBaseStashOpen;
    this.baseWorkshopOverlayEl.hidden = !isBaseWorkshopOpen;
    this.baseDeployOverlayEl.hidden = !isBaseDeployOpen;
    this.baseUpgradeOverlayEl.hidden = !isBaseUpgradeOpen;

    if (isBackpackOpen && !this.wasBackpackOpen) {
      this.lastBackpackToggleTs = performance.now();
      this.setBackpackMobileTab(this.backpackMobileTab);
    }
    this.wasBackpackOpen = isBackpackOpen;
    if (this.operatorPreview) {
      this.operatorPreview.setVisible(isBackpackOpen);
    }

    if (isBaseStashOpen) {
      this.setBaseStashMobileTab(this.baseStashMobileTab);
      this.syncBaseStashModal(snap);
    } else if (isBaseWorkshopOpen) {
      this.setBaseWorkshopMobileTab(this.baseWorkshopMobileTab);
      this.syncBaseWorkshopModal(snap);
    } else if (isBaseDeployOpen) {
      this.syncBaseDeployModal(snap);
    } else if (isBaseUpgradeOpen) {
      this.syncBaseUpgradeStationModal(snap);
    } else {
      this.baseUpgradeOriginStationId = null;
      this.selectedBaseUpgradeStationId = null;
      this.lastBaseUpgradeStationSig = '';
    }

    this.hudEl.hidden = !isPlaying;
    this.objEl.hidden = !isPlaying || isUiBlockingModal || snap.gameMode === 'base';
    this.helpEl.hidden = !isPlaying || isUiBlockingModal;
    this.helpEl.textContent =
      snap.gameMode === 'base_raid'
        ? this.gameHelpText.replace('1-4 armas', '1-2 armas')
        : this.gameHelpText;
    this.hudMenuBtn.hidden = !isPlaying;
    this.hudMenuBtn.textContent = isTouch ? 'Menu' : 'Menu (ESC)';
    this.hudMuteBtn.hidden = !isPlaying;
    this.hudPerspectiveBtn.hidden = !isPlaying;
    this.backpackCloseBtn.textContent = isTouch ? 'Fechar ✕' : 'Fechar [Tab]';
    const isSniperActive = isPlaying && !isUiBlockingModal && snap.weaponId === 'sniper_tatica';
    const isScoped = isSniperActive && Boolean(snap.sniperScoped);
    document.body.classList.toggle('is-sniper-scoped', isScoped);
    this.sniperScopeEl.hidden = !isScoped;
    this.touchScopeBtn.hidden = !isSniperActive;
    this.touchScopeBtn.classList.toggle('is-active', isScoped);

    if (isPlaying) {
      this.hudPerspectiveBtn.textContent = snap.firstPerson ? 'Câm: 1ª Pessoa [0]' : 'Câm: 3ª Pessoa [0]';
      this.hudPerspectiveBtn.classList.toggle('is-active', Boolean(snap.firstPerson));
      this.fpsCrosshairEl.hidden = !snap.firstPerson || isScoped || isUiBlockingModal;
      if (isScoped) {
        this.sniperScopeEl.classList.toggle('is-first-person', Boolean(snap.firstPerson));
        this.sniperScopeEl.classList.toggle('is-third-person', !snap.firstPerson);
        this.sniperScopeMagEl.textContent = snap.firstPerson ? '3.0× · SR-7' : '1.5× · SR-7';
        this.isSniperThirdPersonDesktop =
          !snap.firstPerson && !isTouch;
        if (this.isSniperThirdPersonDesktop) {
          this.sniperScopeEl.style.setProperty('--scope-x', `${this.scopePos.x}px`);
          this.sniperScopeEl.style.setProperty('--scope-y', `${this.scopePos.y}px`);
        } else {
          this.sniperScopeEl.style.setProperty('--scope-x', '50%');
          this.sniperScopeEl.style.setProperty('--scope-y', '50%');
        }
      } else {
        this.isSniperThirdPersonDesktop = false;
      }
    } else {
      this.fpsCrosshairEl.hidden = true;
      this.isSniperThirdPersonDesktop = false;
    }
    this.mobileControlsEl.hidden = !isPlaying || isUiBlockingModal;

    // Dedicated Boss Health Bar Update
    const hasBoss = Boolean(isPlaying && snap.boss);
    document.body.classList.toggle('has-boss', hasBoss);
    if (hasBoss && snap.boss) {
      this.bossBarWrapEl.hidden = false;
      this.bossNameEl.textContent = snap.boss.name;
      const pct = Math.max(0, Math.min(100, (snap.boss.hp / snap.boss.maxHp) * 100));
      this.bossHpValEl.textContent = `${Math.ceil(snap.boss.hp)} / ${snap.boss.maxHp} (${Math.round(pct)}%)`;
      this.bossHpFillEl.style.width = `${pct}%`;
    } else {
      this.bossBarWrapEl.hidden = true;
    }

    this.fpsEl.hidden = !snap.settings.showFps;
    if (snap.settings.showFps) {
      this.fpsEl.textContent = `${snap.currentFps} FPS`;
    }

    this.hudMuteBtn.textContent = snap.muted ? 'Som: Off' : 'Som: On';

    if (isMenuOrPaused) {
      this.syncSettingsButtons(snap.settings);
      this.syncArsenalCards(snap.selectedLoadoutWeapon);
      this.syncCampaignStagesList(snap.campaign);
      this.baseReadinessScrapEl.textContent = `K$ ${snap.campaign.baseCredits ?? 150}`;
      this.baseReadinessSectorsEl.textContent = String(snap.campaign.baseRunsExtracted ?? 0);
      this.baseReadinessArsenalEl.textContent = WEAPONS[snap.selectedLoadoutWeapon]?.name ?? 'Pistola K-9';

      const isPausedRun = snap.state === 'PAUSED' && snap.hasActiveRun;
      this.leftMenuEl.classList.toggle('is-paused-overlay', isPausedRun);

      const tutorialDone = Boolean(snap.campaign.tutorialCompleted);
      this.menuTutorialBtn.classList.toggle('is-recommended', !tutorialDone && !isPausedRun);
      this.menuTutorialBadgeEl.textContent = tutorialDone ? 'CONCLUÍDO · TREINO' : 'RECOMENDADO';

      if (isPausedRun) {
        if (snap.gameMode === 'base') {
          this.menuStatusSubtitleEl.textContent = 'BASE SEGURA PAUSADA';
          this.menuDesc.textContent =
            'Você está no abrigo seguro. Clique em Continuar para voltar à Base ou acesse outras áreas.';
          this.menuPrimaryLabelEl.textContent = 'CONTINUAR';
          this.menuPrimarySubEl.textContent = 'ABRIGO SEGURO';
          this.menuRestartBtn.hidden = true;
        } else if (snap.gameMode === 'base_raid') {
          this.menuStatusSubtitleEl.textContent = 'INCURSÃO EM ANDAMENTO';
          this.menuDesc.textContent =
            'Incursão pausada. Volte ao combate para saquear e extrair vivo até a zona verde.';
          this.menuPrimaryLabelEl.textContent = 'CONTINUAR';
          this.menuPrimarySubEl.textContent = snap.levelName.toUpperCase();
          this.menuRestartBtn.textContent = 'Abortar p/ Base';
          this.menuRestartBtn.hidden = false;
        } else if (snap.isTutorial) {
          this.menuStatusSubtitleEl.textContent = 'TUTORIAL PAUSADO';
          this.menuDesc.textContent =
            'Tutorial pausado. Pressione ESC ou clique em Continuar para retornar ao treino.';
          this.menuPrimaryLabelEl.textContent = 'CONTINUAR';
          this.menuPrimarySubEl.textContent = 'TUTORIAL ATIVO';
          this.menuRestartBtn.textContent = 'Reiniciar Tutorial';
          this.menuRestartBtn.hidden = false;
        } else {
          this.menuStatusSubtitleEl.textContent = `PAUSADO · ${snap.sectorCode.toUpperCase()}`;
          this.menuDesc.textContent =
            'Jogo pausado. Pressione ESC ou clique em Continuar para retornar ao combate.';
          this.menuPrimaryLabelEl.textContent = 'CONTINUAR';
          this.menuPrimarySubEl.textContent = snap.sectorCode.toUpperCase();
          this.menuRestartBtn.textContent = 'Reiniciar setor';
          this.menuRestartBtn.hidden = false;
        }
        this.menuNewCampaignBtn.hidden = true;
        this.campaignStartBtn.textContent = 'Continuar';
        this.arsenalModeMetaEl.textContent = 'Trocar em Combate';
        this.arsenalLeadEl.textContent =
          'Selecione [1], [2], [3] ou [4] para equipar imediatamente e clique em Continuar para retornar ao setor.';
        this.arsenalStartBtn.textContent = 'Continuar';
      } else if (snap.campaign.hasSavedProgress) {
        this.menuStatusSubtitleEl.textContent = `CAMPANHA · ${snap.campaign.currentSectorCode.toUpperCase()}`;
        this.menuDesc.textContent =
          `Progresso salvo no ${snap.campaign.currentSectorCode} (${snap.campaign.currentLevelName}). Retome de onde parou ou selecione qualquer capítulo desbloqueado.`;
        this.menuPrimaryLabelEl.textContent = 'CONTINUAR';
        this.menuPrimarySubEl.textContent = `${snap.campaign.currentSectorCode.toUpperCase()} · ${snap.campaign.currentLevelName.toUpperCase()}`;
        this.menuRestartBtn.textContent = 'Reiniciar setor';
        this.menuNewCampaignBtn.hidden = false;
        this.menuRestartBtn.hidden = true;
        this.campaignStartBtn.textContent = `Continuar · ${snap.campaign.currentSectorCode}`;
        this.arsenalModeMetaEl.textContent = 'Equipamento Inicial';
        this.arsenalLeadEl.textContent =
          'Escolha sua arma inicial. Todas as 4 armas ficam disponíveis durante a partida pelas teclas [1], [2], [3] e [4] ou pelos botões no HUD.';
        this.arsenalStartBtn.textContent = `Continuar · ${snap.campaign.currentSectorCode}`;
      } else {
        this.menuStatusSubtitleEl.textContent = tutorialDone
          ? 'SOBREVIVÊNCIA TÁTICA'
          : 'RECOMENDAÇÃO: FAÇA O TUTORIAL';
        this.menuDesc.textContent = tutorialDone
          ? 'Elimine os infectados do setor, vasculhe suprimentos e alcance o ponto de extração.'
          : 'Novo no perímetro? Recomendamos começar pelo Tutorial ao lado para dominar salto, granada e mira.';
        this.menuPrimaryLabelEl.textContent = 'INICIAR';
        this.menuPrimarySubEl.textContent = 'SETOR 01 · CAMPANHA';
        this.menuRestartBtn.textContent = 'Reiniciar setor';
        this.menuNewCampaignBtn.hidden = true;
        this.menuRestartBtn.hidden = true;
        this.campaignStartBtn.textContent = 'Iniciar Campanha';
        this.arsenalModeMetaEl.textContent = 'Equipamento Inicial';
        this.arsenalLeadEl.textContent =
          'Escolha sua arma inicial. Todas as 4 armas ficam disponíveis durante a partida pelas teclas [1], [2], [3] e [4] ou pelos botões no HUD.';
        this.arsenalStartBtn.textContent = 'Iniciar Campanha';
      }
    }

    if (isPlaying) {
      const hpPct = Math.max(0, Math.min(100, (snap.hp / snap.maxHp) * 100));
      const staPct = Math.max(0, Math.min(100, (snap.stamina / snap.maxStamina) * 100));
      const criticalHealth = snap.hp > 0 && snap.hp <= 25;
      this.hpBar.style.width = `${hpPct}%`;
      this.hpBar.classList.toggle('is-critical', criticalHealth);
      this.hpText.textContent = `${Math.ceil(snap.hp)} / ${snap.maxHp}`;
      this.hpText.classList.toggle('is-critical', criticalHealth);
      this.staBar.style.width = `${staPct}%`;
      this.weaponText.textContent = snap.weaponName;
      this.ammoText.textContent = snap.swapping
        ? 'Trocando…'
        : snap.reloading
          ? 'Recarregando…'
          : `${snap.ammoInMag} / ${snap.reserveAmmo}`;

      const sig = snap.weapons
        .map((w, i) => `${i}:${w.id}:${w.ammoInMag}:${w.reserveAmmo}:${w.active ? 1 : 0}`)
        .join('|');
      if (sig !== this.lastWeaponSlotsSig) {
        this.lastWeaponSlotsSig = sig;
        this.weaponSlotsEl.innerHTML = '';
        snap.weapons.forEach((w, idx) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `weapon-slot-pill${w.active ? ' is-active' : ''}`;
          btn.title = `${w.name} [${idx + 1}]`;
          btn.innerHTML = `<span class="weapon-slot-key">${idx + 1}</span><span>${w.shortName}</span><span class="weapon-slot-ammo tabular">${w.ammoInMag}</span>`;
          btn.addEventListener('click', () => this.onSelectWeaponSlot(idx));
          this.weaponSlotsEl.appendChild(btn);
        });
      }

      const activeWeapon = snap.weapons.find((w) => w.active);
      this.touchWeaponBtn.textContent =
        snap.weapons.length > 1 && activeWeapon ? `Arma: ${activeWeapon.shortName}` : 'Arma';
      this.touchWeaponBtn.disabled = snap.weapons.length <= 1;

      this.grenadesText.textContent = `Granadas: ${snap.grenades}`;
      this.stanceText.textContent = snap.crouching ? 'Agachado' : 'Em pé';
      this.stanceText.classList.toggle('is-crouching', snap.crouching);
      this.hudBackpackBtn.textContent = isTouch
        ? `Mochila: ${snap.backpackItems.length}/${snap.backpackMaxSlots}`
        : `Mochila [Tab]: ${snap.backpackItems.length}/${snap.backpackMaxSlots}`;
      this.hudBackpackBtn.classList.toggle('is-active', Boolean(snap.backpackOpen));
      const bpLabelEl = document.getElementById('btn-touch-backpack-label');
      if (bpLabelEl) {
        bpLabelEl.textContent = `Mochila ${snap.backpackItems.length}/${snap.backpackMaxSlots}`;
      } else {
        this.touchBackpackBtn.textContent = `Moch. ${snap.backpackItems.length}/${snap.backpackMaxSlots}`;
      }
      this.touchBackpackBtn.classList.toggle('is-active', Boolean(snap.backpackOpen));
      this.touchCrouchBtn.classList.toggle('is-active', snap.crouching);
      this.touchGrenadeBtn.textContent = `Gran. ${snap.grenades}`;
      this.touchGrenadeBtn.disabled = snap.grenades <= 0;
      this.touchInteractBtn.classList.toggle('is-highlighted', Boolean(snap.interactionPrompt));

      if (snap.backpackOpen) {
        this.syncBackpackOverlay(snap);
      }

      const baseInfo =
        snap.gameMode === 'base'
          ? 'Abrigo Seguro · Livre de infectados'
          : snap.gameMode === 'base_raid'
            ? `Incursão · Infectados na área: ${snap.enemiesRemaining}`
            : snap.isTutorial
              ? snap.tutorialStep === 4
                ? 'Etapa 4/4 · Zona de extração'
                : `Etapa ${Math.min(4, snap.tutorialStep ?? 1)}/4 · Alvos: ${snap.enemiesRemaining} / ${snap.enemiesTotal}`
              : snap.boss
                ? `${snap.boss.name.toUpperCase()} ATIVO`
                : `Infectados: ${snap.enemiesRemaining} / ${snap.enemiesTotal}`;
      const statusTags: string[] = [];
      if (snap.stealthed) statusTags.push('Furtivo');
      if (snap.staminaBoost) statusTags.push('Vigor+');
      if (snap.adrenalineBoost) statusTags.push('Adrenalina+');
      if (snap.frostSlow) statusTags.push('Congelado');
      else if (snap.chilled) statusTags.push('Frio');
      if (snap.isNight) statusTags.push(snap.flashlightOn ? 'Lanterna ON [L]' : 'Lanterna OFF [L]');
      this.infoText.textContent =
        statusTags.length > 0 ? `${baseInfo} · ${statusTags.join(' · ')}` : baseInfo;

      if (snap.interactionPrompt && !isUiBlockingModal) {
        this.promptEl.textContent = snap.interactionPrompt;
        this.promptEl.hidden = false;
      } else {
        this.promptEl.hidden = true;
      }

      const objTotal = snap.objectivesTotal ?? 0;
      const objDone = snap.objectivesCompleted ?? 0;
      const isHoldout = snap.holdoutRemaining !== undefined;
      this.objEl.classList.toggle('is-holdout', isHoldout);
      if (snap.gameMode === 'base') {
        this.objEl.textContent =
          'Base Segura · Use [F] no Cofre, Oficina/Módulos, Enfermaria e Portão Norte';
      } else if (snap.gameMode === 'base_raid') {
        this.objEl.textContent =
          snap.extractionProgress > 0
            ? 'Extraindo espólio para a Base… aguarde na zona verde'
            : 'Incursão · Saqueie caixas douradas e extraia na Zona Verde (SE)';
      } else if (snap.isTutorial) {
        if (snap.tutorialStep === 1) {
          this.objEl.textContent = 'Tutorial (1/4): Pule a cerca com [Espaço]';
        } else if (snap.tutorialStep === 2) {
          this.objEl.textContent = 'Tutorial (2/4): Jogue uma granada com [G] no inimigo';
        } else if (snap.tutorialStep === 3) {
          this.objEl.textContent = 'Tutorial (3/4): Mate o inimigo atirando';
        } else {
          this.objEl.textContent =
            snap.extractionProgress > 0
              ? 'Extraindo do tutorial… permaneça na zona'
              : 'Tutorial (4/4): Entre na zona de extração e aguarde 3s';
        }
      } else if (isHoldout) {
        this.objEl.textContent = `⚠ DEFENDA A EXTRAÇÃO: ${snap.holdoutRemaining}s`;
      } else if (snap.boss) {
        const objRem = objTotal - objDone;
        this.objEl.textContent =
          objRem > 0
            ? `⚠ ALERTA: Aniquile ${snap.boss.name}! (${objDone}/${objTotal} obj.)`
            : `⚠ ALERTA: Aniquile ${snap.boss.name}!`;
      } else if (objTotal > 0 && objDone < objTotal) {
        this.objEl.textContent = snap.activeObjectiveLabel
          ? `Objetivos: ${objDone}/${objTotal} · ${snap.activeObjectiveLabel}`
          : `Objetivos: ${objDone}/${objTotal}`;
      } else if (snap.sectorCleared) {
        this.objEl.textContent = snap.extractionProgress > 0
          ? 'Extraindo… permaneça na zona'
          : 'Setor limpo · Avance até a zona de extração';
      } else {
        this.objEl.textContent = snap.campaignNotice || `Elimine os ${snap.enemiesTotal} infectados`;
      }

      this.progEl.hidden = snap.extractionProgress <= 0;
      this.progFill.style.width = `${Math.min(100, snap.extractionProgress * 100)}%`;
    } else {
      this.objEl.classList.remove('is-holdout');
      this.progEl.hidden = true;
      this.promptEl.hidden = true;
    }

    if (isEnd) {
      this.lastBaseSnap = snap;
      const won = snap.state === 'VICTORY';
      const st = snap.stats;
      const mins = Math.floor(snap.elapsedSeconds / 60);
      const secs = Math.floor(snap.elapsedSeconds % 60);
      const timeStr = `${mins}:${String(secs).padStart(2, '0')}`;
      const accuracy = st.shotsFired > 0 ? Math.round((st.hitsLanded / st.shotsFired) * 100) : 0;
      const killPct = snap.enemiesTotal > 0 ? snap.kills / snap.enemiesTotal : 0;

      // Calculate tactical rank (S / A / B / C / D) & combat callout
      let score = won ? 50 : 0;
      score += killPct * 30;
      score += Math.min(14, accuracy * 0.22);
      score += Math.max(0, 12 - st.damageTaken / 14);
      if (st.maxKillStreak >= 4) score += 4;
      if (st.cratesSearched >= 2) score += 3;

      let rank = 'D';
      if (won && score >= 86) rank = 'S';
      else if (score >= 70) rank = 'A';
      else if (score >= 50) rank = 'B';
      else if (score >= 30) rank = 'C';

      let callout = won ? 'OPERADOR TÁTICO' : 'BAIXA EM CAMPO';
      if (won) {
        if (accuracy >= 55 && st.damageTaken <= 45) {
          callout = 'FANTASMA DO SETOR';
        } else if (st.explosionsTriggered >= 2 || st.grenadesThrown >= 2) {
          callout = 'ESPECIALISTA EM DEMOLIÇÃO';
        } else if (st.closeCalls > 0 || snap.hp <= 25) {
          callout = 'SOBREVIVENTE NO LIMITE';
        } else if (st.maxKillStreak >= 5) {
          callout = 'FÚRIA IMPLACÁVEL';
        }
      } else {
        if (st.fireDamageTaken >= Math.max(14, st.damageTaken * 0.4)) {
          callout = 'CONSUMIDO PELAS CHAMAS';
        } else if (killPct >= 0.65) {
          callout = 'ÚLTIMA RESISTÊNCIA';
        } else if (st.closeCalls >= 2) {
          callout = 'QUASE ESCAPOU';
        }
      }

      if (snap.gameMode === 'base_raid' && snap.raidDebrief) {
        const rd = snap.raidDebrief;
        this.endRaidSummaryEl.hidden = false;
        this.endRaidSummaryEl.classList.toggle('is-kia', !rd.extracted);
        this.endRaidCreditsEl.textContent = rd.extracted ? `+K$ ${rd.creditsEarned}` : '+K$ 0';
        this.endRaidLootEl.textContent = rd.extracted
          ? `${rd.itemsSecuredCount} ${rd.itemsSecuredCount === 1 ? 'item na mochila' : 'itens na mochila'}`
          : `${rd.itemsLostCount} itens/equip. · ${rd.weaponsLostCount} ${
              rd.weaponsLostCount === 1 ? 'arma perdida' : 'armas perdidas'
            }`;
        this.endRaidScrapEl.textContent = rd.extracted ? `+${rd.scrapGained}` : '0';
        this.endRaidSafetyEl.textContent = rd.extracted
          ? 'Guarde as armas no rack'
          : rd.insuredWeaponRecovered
            ? 'K9 assegurada; Cofre protegido'
            : 'Cofre protegido';

        this.endTitle.textContent = rd.extracted
          ? 'Extração Concluída — Retorno à Base!'
          : 'Baixa em Incursão (KIA)';
        this.endTitle.dataset.outcome = rd.extracted ? 'win' : 'lose';
        this.endCallout.textContent = rd.extracted ? 'EXTRAÇÃO CONFIRMADA' : 'LOADOUT PERDIDO EM CAMPO';
        this.endRank.textContent = rank;
        this.endRank.dataset.rank = rank;
        this.endReplayBtn.textContent = 'Voltar para a Base Segura';
        this.endDesc.textContent = rd.extracted
          ? `Você extraiu de ${rd.zoneName} em ${timeStr} com ${rd.kills} abates. As armas retornam no Loadout; guarde no rack da Base o que não quiser arriscar na próxima Run.`
          : `Você caiu em ${rd.zoneName} após ${timeStr}. Mochila, equipamento e armas levadas foram perdidos; a Pistola K9 assegurada e o Cofre permanecem protegidos.`;
      } else {
        this.endRaidSummaryEl.hidden = true;
        if (snap.isTutorial && won) {
          this.endTitle.textContent = 'Tutorial Concluído!';
          this.endTitle.dataset.outcome = 'win';
          this.endCallout.textContent = 'TREINO BÁSICO COMPLETO';
          this.endRank.textContent = rank;
          this.endRank.dataset.rank = rank;
          this.endReplayBtn.textContent = 'Repetir Tutorial';
          this.endDesc.textContent = `Você pulou a cerca, usou granada [G] e eliminou o alvo atirando em ${timeStr}.`;
        } else {
          this.endTitle.textContent = won ? 'Campanha Concluída — Porto Liberado!' : 'Você caiu em combate';
          this.endTitle.dataset.outcome = won ? 'win' : 'lose';
          this.endCallout.textContent = callout;
          this.endRank.textContent = rank;
          this.endRank.dataset.rank = rank;
          this.endReplayBtn.textContent = snap.isTutorial
            ? 'Repetir Tutorial'
            : won
              ? 'Nova Campanha (Setor 01)'
              : `Tentar novamente (${snap.sectorCode})`;
          this.endDesc.textContent = won
            ? `Setores concluídos com ${Math.ceil(snap.hp)} HP restantes em ${timeStr}.`
            : `${snap.kills} de ${snap.enemiesTotal} infectados abatidos no ${snap.sectorCode} (${timeStr}).`;
        }
      }

      const bossKills =
        (st.enemiesByKind.boss_alfa ?? 0) +
        (st.enemiesByKind.boss_beta ?? 0) +
        (st.enemiesByKind.boss_omega ?? 0) +
        (st.enemiesByKind.boss_nemesis ?? 0);
      this.statKills.textContent = `${snap.kills} / ${snap.enemiesTotal}`;
      const killParts: string[] = [`${st.enemiesByKind.shambler} err.`];
      if ((st.enemiesByKind.runner ?? 0) > 0) killParts.push(`${st.enemiesByKind.runner} corr.`);
      if ((st.enemiesByKind.bloater ?? 0) > 0) killParts.push(`${st.enemiesByKind.bloater} tox.`);
      killParts.push(`${st.enemiesByKind.shooter} atir.`);
      if ((st.enemiesByKind.sniper ?? 0) > 0) killParts.push(`${st.enemiesByKind.sniper} snip.`);
      if ((st.enemiesByKind.shield ?? 0) > 0) killParts.push(`${st.enemiesByKind.shield} esc.`);
      killParts.push(`${st.enemiesByKind.tank} blind.`);
      if (bossKills > 0) killParts.push(`${bossKills} chefe${bossKills > 1 ? 's' : ''}`);
      this.statKillsSub.textContent = killParts.join(' · ');

      this.statAccuracy.textContent = `${accuracy}%`;
      this.statAccuracySub.textContent = `${st.hitsLanded} / ${st.shotsFired} acertos`;

      this.statDmgDealt.textContent = `${Math.round(st.damageDealt)}`;
      this.statStreakSub.textContent = `Sequência máx: ${st.maxKillStreak}x`;

      this.statTime.textContent = timeStr;
      this.statDistanceSub.textContent = `${Math.round(st.distanceMeters)} m percorridos`;

      this.statDmgTaken.textContent =
        st.fireDamageTaken > 0
          ? `${Math.round(st.damageTaken)} HP (${Math.round(st.fireDamageTaken)} fogo)`
          : `${Math.round(st.damageTaken)} HP`;
      this.statHealed.textContent = `+${Math.round(st.healthRestored)} HP (${st.medkitsCollected} kits)`;
      this.statExplosives.textContent = `${st.grenadesThrown} gran. · ${st.explosionsTriggered} expl.`;
      this.statSupplies.textContent = `${st.cratesSearched} caixas · ${st.ammoBoxesCollected} mun.`;
      this.statFauna.textContent = `${st.faunaKilled}`;
      this.statCloseCalls.textContent = `${st.closeCalls}`;
    }
  }

  private syncBackpackOverlay(snap: HudSnapshot): void {
    this.lastHudSnapForBackpack = snap;
    const items = snap.backpackItems;
    const maxSlots = snap.backpackMaxSlots;
    this.backpackCapacityEl.textContent = `${items.length} / ${maxSlots} SLOTS`;
    this.backpackBagSubEl.textContent = `${items.length} de ${maxSlots} ocupados`;
    this.backpackHpEl.textContent = `${Math.ceil(snap.hp)} / ${snap.maxHp}`;
    this.backpackStaEl.textContent = `${Math.ceil(snap.stamina)} / ${snap.maxStamina}`;
    this.backpackGrenEl.textContent = String(snap.grenades);
    if (this.backpackWeaponsRackEl && snap.weapons) {
      this.backpackWeaponsRackEl.innerHTML = snap.weapons
        .map(
          (w) =>
            `<div class="backpack-weapon-chip${w.active ? ' is-active' : ''}"><span class="bw-name">${w.name}</span><span class="bw-ammo tabular">${w.ammoInMag} · +${w.reserveAmmo}</span></div>`,
        )
        .join('');
    }

    if (this.operatorPreview) {
      const eqMap: Partial<Record<EquipmentSlot, string>> = {};
      for (const g of snap.equippedGear) {
        if (g.id) {
          eqMap[g.slot] = g.id;
        }
      }
      this.operatorPreview.updateState(eqMap, snap.weaponId);
    }

    // Derived Tactical Stats on Paperdoll column
    this.statEquipResistEl.textContent = `${snap.derivedStats.damageReductionPct}%`;
    this.statEquipSpeedEl.textContent = `${snap.derivedStats.moveSpeedPct}%`;
    this.statEquipHpEl.textContent = `${snap.derivedStats.maxHp}`;
    this.statEquipStaminaEl.textContent = `${snap.derivedStats.maxStamina} · ${snap.derivedStats.staminaRegenPct}%`;
    this.statEquipReloadEl.textContent = `${snap.derivedStats.reloadSpeedPct}%`;

    // Paperdoll Equipment Slots
    const eqSig = `${this.backpackSelection.type === 'equip' ? this.backpackSelection.slot : ''}|${snap.equippedGear
      .map((g) => `${g.slot}:${g.id ?? ''}`)
      .join(',')}`;

    if (eqSig !== this.lastEquipRenderSig) {
      this.lastEquipRenderSig = eqSig;
      for (const eq of snap.equippedGear) {
        const btn = this.paperdollSlotButtons.get(eq.slot);
        if (!btn) continue;
        const isSelected =
          this.backpackSelection.type === 'equip' && this.backpackSelection.slot === eq.slot;
        btn.classList.toggle('is-equipped', Boolean(eq.id));
        btn.classList.toggle('is-selected', isSelected);
        if (eq.accentColor) {
          btn.style.setProperty('--equip-accent', eq.accentColor);
        } else {
          btn.style.removeProperty('--equip-accent');
        }
        btn.innerHTML = '';
        if (eq.id) {
          const thumbWrap = document.createElement('span');
          thumbWrap.className = 'equip-slot__thumb-wrap';
          const img = document.createElement('img');
          img.className = 'equip-slot__img';
          img.src = getItemImageUrl(eq.id);
          img.alt = eq.name;
          img.referrerPolicy = 'no-referrer';
          thumbWrap.appendChild(img);

          const textWrap = document.createElement('span');
          textWrap.className = 'equip-slot__info';
          const slotEl = document.createElement('span');
          slotEl.className = 'equip-slot__label';
          slotEl.textContent = eq.slotLabel;
          const nameEl = document.createElement('strong');
          nameEl.className = 'equip-slot__name';
          nameEl.textContent = eq.name;
          const bonusEl = document.createElement('span');
          bonusEl.className = 'equip-slot__bonus';
          bonusEl.textContent = eq.bonusLabel;
          textWrap.append(slotEl, nameEl, bonusEl);
          btn.append(thumbWrap, textWrap);
        } else {
          const slotEl = document.createElement('span');
          slotEl.className = 'equip-slot__label';
          slotEl.textContent = eq.slotLabel;
          const emptyEl = document.createElement('span');
          emptyEl.className = 'equip-slot__empty';
          emptyEl.textContent = eq.bonusLabel;
          btn.append(slotEl, emptyEl);
        }
      }
    }

    if (this.backpackSelection.type === 'bag') {
      if (items.length > 0 && this.backpackSelection.index >= items.length) {
        this.backpackSelection = { type: 'bag', index: items.length - 1 };
      }
    }

    const bagSelectedIdx =
      this.backpackSelection.type === 'bag' ? this.backpackSelection.index : -1;
    const sig = `${maxSlots}|${bagSelectedIdx}|${items
      .map((it) => `${it.id}:${it.quantity}`)
      .join(',')}`;

    if (sig !== this.lastBackpackRenderSig) {
      this.lastBackpackRenderSig = sig;
      this.backpackGridEl.innerHTML = '';

      for (let i = 0; i < maxSlots; i++) {
        const item = items[i];
        const slotEl = document.createElement('button');
        slotEl.type = 'button';
        slotEl.setAttribute('role', 'listitem');
        if (item) {
          const isSelected =
            this.backpackSelection.type === 'bag' && this.backpackSelection.index === i;
          slotEl.className = `backpack-slot is-filled${isSelected ? ' is-selected' : ''}`;
          slotEl.style.setProperty('--item-accent', item.accentColor);

          const media = document.createElement('div');
          media.className = 'backpack-slot__media';
          const img = document.createElement('img');
          img.className = 'backpack-slot__img';
          img.src = getItemImageUrl(item.id);
          img.alt = item.name;
          img.referrerPolicy = 'no-referrer';
          const qtyEl = document.createElement('span');
          qtyEl.className = 'backpack-slot__qty tabular';
          qtyEl.textContent = `${item.quantity}/${item.maxStack}`;
          media.append(img, qtyEl);

          const textWrap = document.createElement('div');
          textWrap.className = 'backpack-slot__text';
          const nameEl = document.createElement('span');
          nameEl.className = 'backpack-slot__name';
          nameEl.textContent = item.name;

          const subEl = document.createElement('span');
          subEl.className = 'backpack-slot__sub';
          subEl.textContent = item.equipSlot
            ? item.bonusLabel || item.categoryLabel
            : item.categoryLabel;
          textWrap.append(nameEl, subEl);

          slotEl.append(media, textWrap);
          slotEl.addEventListener('click', () => {
            this.backpackSelection = { type: 'bag', index: i };
            this.syncBackpackOverlay(snap);
          });
        } else {
          slotEl.className = 'backpack-slot is-empty';
          slotEl.disabled = true;
          slotEl.innerHTML = `<span class="backpack-slot__empty-slot">0${i + 1}</span><span class="backpack-slot__empty-label">Vazio</span>`;
        }
        this.backpackGridEl.appendChild(slotEl);
      }
    }

    // Inspector Panel: either Equipped Slot or Bag Item
    if (this.backpackSelection.type === 'equip') {
      const targetSlot = this.backpackSelection.slot;
      const eq = snap.equippedGear.find((g) => g.slot === targetSlot);
      if (!eq || !eq.id) {
        this.backpackEmptyEl.hidden = false;
        this.backpackEmptyEl.textContent = `Slot ${eq?.slotLabel ?? ''} vazio. Colete equipamentos pelo mapa e clique em Equipar na mochila.`;
        this.backpackDetailEl.hidden = true;
        return;
      }
      const def = getItemDef(eq.id);
      this.backpackEmptyEl.hidden = true;
      this.backpackDetailEl.hidden = false;
      this.backpackDetailImgEl.src = getItemImageUrl(def.id);
      this.backpackDetailImgEl.alt = def.name;
      this.backpackDetailCatEl.textContent = def.categoryLabel;
      this.backpackDetailCatEl.style.color = def.accentColor;
      this.backpackDetailQtyEl.textContent = 'Equipado';
      this.backpackDetailNameEl.textContent = def.name;
      this.backpackDetailEffectEl.textContent = formatEquipmentBonusLabel(def);
      this.backpackDetailEffectEl.hidden = false;
      this.backpackDetailDescEl.textContent = def.description;
      this.backpackUseBtn.hidden = false;
      this.backpackUseBtn.disabled = false;
      this.backpackUseBtn.textContent = 'Desequipar';
      this.backpackDiscardRowEl.hidden = true;
      return;
    }

    const selected = items[this.backpackSelection.index];
    if (!selected) {
      this.backpackEmptyEl.hidden = false;
      this.backpackEmptyEl.textContent =
        'Selecione um item na mochila ou um slot do operador para ver detalhes, equipar ou consumir.';
      this.backpackDetailEl.hidden = true;
      return;
    }

    const selectedDef = getItemDef(selected.id);
    const isEquip = Boolean(selected.equipSlot);
    const isHealingItem =
      Boolean(selectedDef.effect?.hp) &&
      !selectedDef.effect?.staminaBoostSec &&
      !selectedDef.effect?.adrenalineSec &&
      !selectedDef.effect?.ammoReserveAll &&
      selectedDef.id !== 'agua_purificada';
    const blockedByFullHp =
      isHealingItem && snap.hp >= snap.maxHp && !snap.frostSlow && !snap.chilled;

    this.backpackEmptyEl.hidden = true;
    this.backpackDetailEl.hidden = false;
    this.backpackDetailImgEl.src = getItemImageUrl(selected.id);
    this.backpackDetailImgEl.alt = selected.name;
    this.backpackDetailCatEl.textContent = selected.categoryLabel;
    this.backpackDetailCatEl.style.color = selected.accentColor;
    this.backpackDetailQtyEl.textContent = `${selected.quantity} / ${selected.maxStack}`;
    this.backpackDetailNameEl.textContent = selected.name;
    this.backpackDetailEffectEl.textContent = selected.effectLabel ?? '';
    this.backpackDetailEffectEl.hidden = !selected.effectLabel;
    this.backpackDetailDescEl.textContent = selected.description;

    if (isEquip) {
      this.backpackUseBtn.hidden = false;
      this.backpackUseBtn.disabled = false;
      this.backpackUseBtn.textContent = 'Equipar';
    } else if (selected.consumable) {
      this.backpackUseBtn.hidden = false;
      this.backpackUseBtn.disabled = blockedByFullHp;
      if (blockedByFullHp) {
        this.backpackUseBtn.textContent = 'Vida Cheia';
      } else if (selected.id === 'caixa_balas') {
        this.backpackUseBtn.textContent = 'Usar Balas';
      } else {
        this.backpackUseBtn.textContent = 'Consumir';
      }
    } else {
      this.backpackUseBtn.hidden = true;
      this.backpackUseBtn.disabled = true;
    }

    this.backpackDiscardRowEl.hidden = false;
    this.backpackDiscardAllBtn.hidden = selected.quantity <= 1;
  }

  private setBaseStashMobileTab(tab: 'stash' | 'loadout'): void {
    this.baseStashMobileTab = tab;
    this.tabBaseStashBtn?.classList.toggle('is-active', tab === 'stash');
    this.tabBaseLoadoutBtn?.classList.toggle('is-active', tab === 'loadout');
    this.baseStashOverlayEl.classList.toggle('tab-base-loadout', tab === 'loadout');
    this.baseStashOverlayEl.classList.toggle('tab-base-stash', tab === 'stash');
  }

  private openBaseActionConfirmation(
    title: string,
    message: string,
    confirmLabel: string,
    trigger: HTMLButtonElement,
    action: () => void,
  ): void {
    this.baseActionConfirmTitleEl.textContent = title;
    this.baseActionConfirmTextEl.textContent = message;
    this.baseActionConfirmBtn.textContent = confirmLabel;
    this.baseActionConfirmTrigger = trigger;
    this.pendingBaseAction = action;
    this.baseActionConfirmOverlayEl.hidden = false;
    this.baseActionConfirmBtn.focus();
  }

  private closeBaseActionConfirmation(): void {
    this.baseActionConfirmOverlayEl.hidden = true;
    this.pendingBaseAction = null;
    const trigger = this.baseActionConfirmTrigger;
    this.baseActionConfirmTrigger = null;
    trigger?.focus();
  }

  private syncBaseStashModal(snap: HudSnapshot): void {
    this.lastBaseSnap = snap;
    const base = snap.baseMode;
    if (!base) return;

    this.baseStashCreditsEl.textContent = `K$ ${base.credits}`;
    this.baseStashCapacityEl.textContent = `${base.stashItems.length} / ${base.stashMaxSlots} SLOTS`;
    this.baseWeaponStashCountEl.textContent =
      `${base.weaponStash.length} / ${base.weaponStashMaxSlots} armas`;
    this.baseBagCapacityEl.textContent = `${snap.backpackItems.length} / ${snap.backpackMaxSlots} SLOTS`;
    this.baseUnloadAllBtn.disabled = snap.backpackItems.length === 0;
    this.baseDerivedSummaryEl.textContent = `HP ${snap.derivedStats.maxHp} · Res ${snap.derivedStats.damageReductionPct}% · Vel ${snap.derivedStats.moveSpeedPct}%`;

    // Clamp active selection bounds
    if (this.baseSelection.type === 'stash') {
      if (base.stashItems.length === 0) {
        if (snap.backpackItems.length > 0) {
          this.baseSelection = { type: 'bag', index: 0 };
        }
      } else if (this.baseSelection.index >= base.stashItems.length) {
        this.baseSelection = { type: 'stash', index: base.stashItems.length - 1 };
      }
    } else if (this.baseSelection.type === 'bag') {
      if (snap.backpackItems.length > 0 && this.baseSelection.index >= snap.backpackItems.length) {
        this.baseSelection = { type: 'bag', index: snap.backpackItems.length - 1 };
      } else if (snap.backpackItems.length === 0 && base.stashItems.length > 0) {
        this.baseSelection = { type: 'stash', index: 0 };
      }
    }

    // Weapon pills
    const weaponSig = `${snap.weaponId}|${snap.weapons.map((w) => `${w.id}:${w.ammoInMag}`).join(',')}`;
    const stashSelIdx = this.baseSelection.type === 'stash' ? this.baseSelection.index : -1;
    const bagSelIdx = this.baseSelection.type === 'bag' ? this.baseSelection.index : -1;
    const eqSelSlot = this.baseSelection.type === 'equip' ? this.baseSelection.slot : '';

    const stashSig = `${stashSelIdx}|${base.stashMaxSlots}|${base.stashItems
      .map((it) => `${it.id}:${it.quantity}`)
      .join(',')}|${base.weaponStash
      .map((weapon) => `${weapon.defId}:${weapon.ammoInMag}:${weapon.reserveAmmo}`)
      .join(',')}`;

    if (stashSig !== this.lastBaseStashSig) {
      this.lastBaseStashSig = stashSig;
      this.baseStashEmptyEl.hidden = base.stashItems.length > 0;
      this.baseStashGridEl.innerHTML = '';
      this.baseWeaponStashEmptyEl.hidden = base.weaponStash.length > 0;
      this.baseWeaponStashGridEl.innerHTML = '';

      for (const item of base.stashItems) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('role', 'listitem');
        const isSel = stashSelIdx === item.index;
        btn.className = `backpack-slot is-filled${isSel ? ' is-selected' : ''}`;
        btn.style.setProperty('--item-accent', item.accentColor);

        const media = document.createElement('div');
        media.className = 'backpack-slot__media';
        const img = document.createElement('img');
        img.className = 'backpack-slot__img';
        img.src = getItemImageUrl(item.id);
        img.alt = item.name;
        img.referrerPolicy = 'no-referrer';
        const qtyEl = document.createElement('span');
        qtyEl.className = 'backpack-slot__qty tabular';
        qtyEl.textContent = `${item.quantity}/${item.maxStack}`;
        media.append(img, qtyEl);

        const textWrap = document.createElement('div');
        textWrap.className = 'backpack-slot__text';
        const nameEl = document.createElement('span');
        nameEl.className = 'backpack-slot__name';
        nameEl.textContent = item.name;
        const subEl = document.createElement('span');
        subEl.className = 'backpack-slot__sub';
        subEl.textContent = item.equipSlot
          ? item.bonusLabel || item.categoryLabel
          : item.categoryLabel;
        textWrap.append(nameEl, subEl);

        btn.append(media, textWrap);
        btn.addEventListener('click', () => {
          this.baseSelection = { type: 'stash', index: item.index };
          this.syncBaseStashModal(snap);
        });
        this.baseStashGridEl.appendChild(btn);
      }

      base.weaponStash.forEach((weapon) => {
        const card = document.createElement('div');
        card.className = 'base-weapon-stash-card';
        card.setAttribute('role', 'listitem');
        const image = document.createElement('img');
        image.className = 'base-weapon-card__image';
        image.src = getWeaponImageUrl(weapon.defId);
        image.alt = `Imagem da ${weapon.name}`;
        image.loading = 'lazy';
        const head = document.createElement('div');
        head.className = 'base-weapon-card__head';
        const name = document.createElement('strong');
        name.className = 'base-weapon-card__name';
        name.textContent = weapon.name;
        const ammo = document.createElement('span');
        ammo.className = 'base-weapon-card__ammo tabular';
        ammo.textContent = `${weapon.ammoInMag} / ${weapon.reserveAmmo}`;
        head.append(name, ammo);
        const actions = document.createElement('div');
        actions.className = 'base-weapon-card__actions';
        for (let slot = 0; slot < base.raidWeaponSlots; slot++) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = slot === 0 ? 'btn-primary btn-compact' : 'btn-secondary btn-compact';
          button.textContent = `Levar no slot ${slot + 1}`;
          button.addEventListener('click', () =>
            this.onEquipBaseWeaponFromStash(weapon.index, slot),
          );
          actions.appendChild(button);
        }
        const economyActions = document.createElement('div');
        economyActions.className = 'base-weapon-card__economy-actions';
        if (weapon.sellCredits > 0) {
          const sellButton = document.createElement('button');
          sellButton.type = 'button';
          sellButton.className = 'btn-secondary btn-compact';
          sellButton.textContent = `Vender · K$ ${weapon.sellCredits}`;
          sellButton.addEventListener('click', () =>
            this.openBaseActionConfirmation(
              'Confirmar venda?',
              `Vender ${weapon.name} por K$ ${weapon.sellCredits}? A munição desta arma não será reembolsada.`,
              'Vender arma',
              sellButton,
              () => this.onSellBaseWeapon(weapon.index),
            ),
          );
          economyActions.appendChild(sellButton);
        }
        if (weapon.scrapYield > 0) {
          const dismantleButton = document.createElement('button');
          dismantleButton.type = 'button';
          dismantleButton.className = 'btn-secondary btn-compact btn-danger-ghost';
          dismantleButton.textContent = `Desmontar · +${weapon.scrapYield} Sucata`;
          dismantleButton.addEventListener('click', () =>
            this.openBaseActionConfirmation(
              'Confirmar desmontagem?',
              `Desmontar ${weapon.name} para obter ${weapon.scrapYield} Sucata? A munição não será recuperável e a ação não pode ser desfeita.`,
              'Desmontar arma',
              dismantleButton,
              () => this.onDismantleBaseWeapon(weapon.index),
            ),
          );
          economyActions.appendChild(dismantleButton);
        }
        if (weapon.sellCredits === 0 && weapon.scrapYield === 0) {
          const protectedLabel = document.createElement('span');
          protectedLabel.className = 'base-weapon-card__protected';
          protectedLabel.textContent = 'K-9 assegurada';
          economyActions.appendChild(protectedLabel);
        }
        card.append(image, head, actions, economyActions);
        this.baseWeaponStashGridEl.appendChild(card);
      });
    }

    const loadoutSig = `${weaponSig}|${bagSelIdx}|${eqSelSlot}|${snap.equippedGear
      .map((g) => `${g.slot}:${g.id ?? ''}`)
      .join(',')}|${base.loadoutWeapons
      .map((weapon) => `${weapon.defId}:${weapon.ammoInMag}:${weapon.reserveAmmo}`)
      .join(',')}|${snap.backpackItems.map((it) => `${it.id}:${it.quantity}`).join(',')}`;

    if (loadoutSig !== this.lastBaseLoadoutSig) {
      this.lastBaseLoadoutSig = loadoutSig;

      this.baseLoadoutWeaponsEl.innerHTML = '';
      for (let index = 0; index < base.raidWeaponSlots; index++) {
        const weapon = base.loadoutWeapons[index];
        const card = document.createElement('div');
        card.className = `base-loadout-weapon-card${snap.weapons[index]?.active ? ' is-active' : ''}`;
        card.setAttribute('role', 'listitem');
        if (weapon) {
          const image = document.createElement('img');
          image.className = 'base-weapon-card__image';
          image.src = getWeaponImageUrl(weapon.defId);
          image.alt = `Imagem da ${weapon.name}`;
          image.loading = 'lazy';
          card.appendChild(image);
        }
        const head = document.createElement('div');
        head.className = 'base-weapon-card__head';
        const name = document.createElement('strong');
        name.className = 'base-weapon-card__name';
        name.textContent = weapon ? `Slot ${index + 1} · ${weapon.shortName}` : `Slot ${index + 1} · vazio`;
        const ammo = document.createElement('span');
        ammo.className = 'base-weapon-card__ammo tabular';
        ammo.textContent = weapon
          ? `${weapon.ammoInMag} / ${weapon.reserveAmmo}`
          : 'Escolha no rack';
        head.append(name, ammo);
        card.appendChild(head);

        if (weapon) {
          const actions = document.createElement('div');
          actions.className = 'base-weapon-card__actions';
          const selectButton = document.createElement('button');
          selectButton.type = 'button';
          selectButton.className = 'btn-secondary btn-compact';
          selectButton.textContent = snap.weapons[index]?.active ? 'Ativa' : 'Usar';
          selectButton.disabled = Boolean(snap.weapons[index]?.active);
          selectButton.addEventListener('click', () => this.onSelectBaseWeapon(weapon.defId));
          const storeButton = document.createElement('button');
          storeButton.type = 'button';
          storeButton.className = 'btn-secondary btn-compact';
          storeButton.textContent = 'Guardar no rack';
          storeButton.disabled = base.loadoutWeapons.length <= 1;
          storeButton.addEventListener('click', () => this.onStoreBaseWeapon(index));
          actions.append(selectButton, storeButton);
          card.appendChild(actions);
        }
        this.baseLoadoutWeaponsEl.appendChild(card);
      }

      // Equipped gear slots
      for (const eq of snap.equippedGear) {
        const btn = this.baseEquipSlotButtons.get(eq.slot);
        if (!btn) continue;
        const isSelected = eqSelSlot === eq.slot;
        btn.classList.toggle('is-equipped', Boolean(eq.id));
        btn.classList.toggle('is-selected', isSelected);
        if (eq.accentColor) {
          btn.style.setProperty('--equip-accent', eq.accentColor);
        } else {
          btn.style.removeProperty('--equip-accent');
        }
        btn.innerHTML = '';
        if (eq.id) {
          const thumbWrap = document.createElement('span');
          thumbWrap.className = 'equip-slot__thumb-wrap';
          const img = document.createElement('img');
          img.className = 'equip-slot__img';
          img.src = getItemImageUrl(eq.id);
          img.alt = eq.name;
          img.referrerPolicy = 'no-referrer';
          thumbWrap.appendChild(img);

          const textWrap = document.createElement('span');
          textWrap.className = 'equip-slot__info';
          const slotEl = document.createElement('span');
          slotEl.className = 'equip-slot__label';
          slotEl.textContent = eq.slotLabel;
          const nameEl = document.createElement('strong');
          nameEl.className = 'equip-slot__name';
          nameEl.textContent = eq.name;
          const bonusEl = document.createElement('span');
          bonusEl.className = 'equip-slot__bonus';
          bonusEl.textContent = eq.bonusLabel;
          textWrap.append(slotEl, nameEl, bonusEl);
          btn.append(thumbWrap, textWrap);
        } else {
          const slotEl = document.createElement('span');
          slotEl.className = 'equip-slot__label';
          slotEl.textContent = eq.slotLabel;
          const emptyEl = document.createElement('span');
          emptyEl.className = 'equip-slot__empty';
          emptyEl.textContent = eq.bonusLabel;
          btn.append(slotEl, emptyEl);
        }
      }

      // Run backpack grid
      this.baseBagGridEl.innerHTML = '';
      for (let i = 0; i < snap.backpackMaxSlots; i++) {
        const item = snap.backpackItems[i];
        const slotEl = document.createElement('button');
        slotEl.type = 'button';
        slotEl.setAttribute('role', 'listitem');
        if (item) {
          const isSel = bagSelIdx === i;
          slotEl.className = `backpack-slot is-filled${isSel ? ' is-selected' : ''}`;
          slotEl.style.setProperty('--item-accent', item.accentColor);

          const media = document.createElement('div');
          media.className = 'backpack-slot__media';
          const img = document.createElement('img');
          img.className = 'backpack-slot__img';
          img.src = getItemImageUrl(item.id);
          img.alt = item.name;
          img.referrerPolicy = 'no-referrer';
          const qtyEl = document.createElement('span');
          qtyEl.className = 'backpack-slot__qty tabular';
          qtyEl.textContent = `${item.quantity}/${item.maxStack}`;
          media.append(img, qtyEl);

          const textWrap = document.createElement('div');
          textWrap.className = 'backpack-slot__text';
          const nameEl = document.createElement('span');
          nameEl.className = 'backpack-slot__name';
          nameEl.textContent = item.name;
          const subEl = document.createElement('span');
          subEl.className = 'backpack-slot__sub';
          subEl.textContent = item.equipSlot ? item.bonusLabel || item.categoryLabel : item.categoryLabel;
          textWrap.append(nameEl, subEl);
          slotEl.append(media, textWrap);
          slotEl.addEventListener('click', () => {
            this.baseSelection = { type: 'bag', index: i };
            this.syncBaseStashModal(snap);
          });
        } else {
          slotEl.className = 'backpack-slot is-empty';
          slotEl.disabled = true;
          slotEl.innerHTML = `<span class="backpack-slot__empty-slot">0${i + 1}</span><span class="backpack-slot__empty-label">Vazio</span>`;
        }
        this.baseBagGridEl.appendChild(slotEl);
      }
    }

    // Inspector panel
    if (this.baseSelection.type === 'equip') {
      this.baseInspectorEconRowEl.hidden = true;
      const targetSlot = this.baseSelection.slot;
      const eq = snap.equippedGear.find((g) => g.slot === targetSlot);
      if (!eq || !eq.id) {
        this.baseInspectorEmptyEl.hidden = false;
        this.baseInspectorEmptyEl.textContent = `Slot ${eq?.slotLabel ?? ''} vazio. Selecione um equipamento no Cofre para vestir antes de sair.`;
        this.baseInspectorDetailEl.hidden = true;
        return;
      }
      const def = getItemDef(eq.id);
      this.baseInspectorEmptyEl.hidden = true;
      this.baseInspectorDetailEl.hidden = false;
      this.baseDetailImgEl.src = getItemImageUrl(def.id);
      this.baseDetailImgEl.alt = def.name;
      this.baseDetailCatEl.textContent = def.categoryLabel;
      this.baseDetailCatEl.style.color = def.accentColor;
      this.baseDetailQtyEl.textContent = 'Equipado';
      this.baseDetailNameEl.textContent = def.name;
      this.baseDetailEffectEl.textContent = formatEquipmentBonusLabel(def);
      this.baseDetailEffectEl.hidden = false;
      this.baseDetailDescEl.textContent = def.description;
      this.baseInspectorPrimaryBtn.hidden = false;
      this.baseInspectorPrimaryBtn.disabled = false;
      this.baseInspectorPrimaryBtn.textContent = 'Guardar no Cofre';
      this.baseInspectorSecondaryBtn.hidden = true;
      return;
    }

    if (this.baseSelection.type === 'bag') {
      this.baseInspectorEconRowEl.hidden = true;
      const item = snap.backpackItems[this.baseSelection.index];
      if (!item) {
        this.baseInspectorEmptyEl.hidden = false;
        this.baseInspectorEmptyEl.textContent =
          'Clique em um item do Cofre para mover para a Mochila, equipar, vender ou desmontar — ou selecione um item da Mochila para guardar no Cofre.';
        this.baseInspectorDetailEl.hidden = true;
        return;
      }
      this.baseInspectorEmptyEl.hidden = true;
      this.baseInspectorDetailEl.hidden = false;
      this.baseDetailImgEl.src = getItemImageUrl(item.id);
      this.baseDetailImgEl.alt = item.name;
      this.baseDetailCatEl.textContent = item.categoryLabel;
      this.baseDetailCatEl.style.color = item.accentColor;
      this.baseDetailQtyEl.textContent = `${item.quantity} / ${item.maxStack}`;
      this.baseDetailNameEl.textContent = item.name;
      this.baseDetailEffectEl.textContent = item.effectLabel ?? '';
      this.baseDetailEffectEl.hidden = !item.effectLabel;
      this.baseDetailDescEl.textContent = item.description;
      this.baseInspectorPrimaryBtn.hidden = false;
      this.baseInspectorPrimaryBtn.disabled = false;
      if (item.quantity > 1) {
        this.baseInspectorPrimaryBtn.textContent = 'Guardar 1 no Cofre';
        this.baseInspectorSecondaryBtn.hidden = false;
        this.baseInspectorSecondaryBtn.disabled = false;
        this.baseInspectorSecondaryBtn.textContent = `Guardar Pilha (${item.quantity})`;
      } else {
        this.baseInspectorPrimaryBtn.textContent = 'Guardar no Cofre';
        this.baseInspectorSecondaryBtn.hidden = true;
      }
      return;
    }

    const stashItem = base.stashItems[this.baseSelection.index];
    if (!stashItem) {
      this.baseInspectorEconRowEl.hidden = true;
      this.baseInspectorEmptyEl.hidden = false;
      this.baseInspectorEmptyEl.textContent =
        'Cofre vazio. Selecione um item da sua Mochila de Saída ou saqueie novas incursões.';
      this.baseInspectorDetailEl.hidden = true;
      return;
    }

    this.baseInspectorEmptyEl.hidden = true;
    this.baseInspectorDetailEl.hidden = false;
    this.baseDetailImgEl.src = getItemImageUrl(stashItem.id);
    this.baseDetailImgEl.alt = stashItem.name;
    this.baseDetailCatEl.textContent = stashItem.categoryLabel;
    this.baseDetailCatEl.style.color = stashItem.accentColor;
    this.baseDetailQtyEl.textContent = `${stashItem.quantity} / ${stashItem.maxStack}`;
    this.baseDetailNameEl.textContent = stashItem.name;
    this.baseDetailEffectEl.textContent = stashItem.effectLabel ?? stashItem.bonusLabel ?? '';
    this.baseDetailEffectEl.hidden = !(stashItem.effectLabel || stashItem.bonusLabel);
    this.baseDetailDescEl.textContent = stashItem.description;
    this.baseInspectorPrimaryBtn.hidden = false;
    this.baseInspectorPrimaryBtn.disabled = false;
    this.baseInspectorPrimaryBtn.textContent = 'Mover para Mochila';
    if (stashItem.equipSlot) {
      this.baseInspectorSecondaryBtn.hidden = false;
      this.baseInspectorSecondaryBtn.disabled = false;
      this.baseInspectorSecondaryBtn.textContent = 'Equipar no Operador';
    } else {
      this.baseInspectorSecondaryBtn.hidden = true;
    }

    this.baseInspectorEconRowEl.hidden = false;
    this.baseInspectorSellBtn.textContent =
      stashItem.quantity > 1
        ? `Vender 1 (+K$ ${stashItem.sellCredits})`
        : `Vender (+K$ ${stashItem.sellCredits})`;
    if (stashItem.quantity > 1) {
      this.baseInspectorSellAllBtn.hidden = false;
      this.baseInspectorSellAllBtn.textContent = `Vender Tudo (+K$ ${stashItem.sellCredits * stashItem.quantity})`;
    } else {
      this.baseInspectorSellAllBtn.hidden = true;
    }
    if (stashItem.scrapYield > 0) {
      this.baseInspectorDismantleBtn.hidden = false;
      this.baseInspectorDismantleBtn.textContent = `Desmontar (+${stashItem.scrapYield} Sucata)`;
    } else {
      this.baseInspectorDismantleBtn.hidden = true;
    }
  }

  private setBaseWorkshopMobileTab(tab: 'modules' | 'craft'): void {
    this.baseWorkshopMobileTab = tab;
    this.tabBaseModulesBtn?.classList.toggle('is-active', tab === 'modules');
    this.tabBaseCraftBtn?.classList.toggle('is-active', tab === 'craft');
    this.baseWorkshopOverlayEl.classList.toggle('tab-base-craft', tab === 'craft');
    this.baseWorkshopOverlayEl.classList.toggle('tab-base-modules', tab === 'modules');
  }

  private syncBaseWorkshopModal(snap: HudSnapshot): void {
    this.lastBaseSnap = snap;
    const base = snap.baseMode;
    if (!base) return;

    this.baseWorkshopCreditsEl.textContent = `K$ ${base.credits}`;
    this.baseWorkshopScrapEl.textContent = `Sucata ${base.scrapTotal}`;
    const workshopMod = base.modules.find((m) => m.id === 'workshop');
    const workshopLvl = workshopMod?.level ?? 1;
    const discountPct = Math.round(getWorkshopDiscountRatio(workshopLvl) * 100);
    this.baseCraftSubEl.textContent = `Oficina Nv. ${workshopLvl} · Desconto ${discountPct}%`;

    const sig = `${base.credits}|${base.scrapTotal}|${snap.grenades}|${base.stashItems.length}/${base.stashMaxSlots}|${base.modules
      .map((m) => `${m.id}:${m.level}`)
      .join(',')}|${base.workshopRecipes.map((r) => `${r.id}:${r.unlocked ? 1 : 0}:${r.canAfford ? 1 : 0}:${r.canStore ? 1 : 0}`).join(',')}`;

    if (sig === this.lastBaseWorkshopSig) return;
    this.lastBaseWorkshopSig = sig;

    this.baseModulesListEl.innerHTML = '';
    for (const mod of base.modules) {
      this.baseModulesListEl.appendChild(this.createBaseModuleUpgradeCard(mod, false));
    }

    this.baseCraftListEl.innerHTML = '';
    for (const rec of base.workshopRecipes) {
      const card = document.createElement('div');
      card.className = `base-craft-card${rec.unlocked ? '' : ' is-locked'}`;
      card.setAttribute('role', 'listitem');
      card.style.setProperty('--craft-accent', rec.accentColor);

      const costParts = [`K$ ${rec.creditsCost}`];
      if (rec.scrapCost > 0) costParts.push(`${rec.scrapCost} Sucata`);
      const costStr = costParts.join(' · ');

      const iconWrap = document.createElement('div');
      iconWrap.className = 'base-craft-card__media';
      const img = document.createElement('img');
      img.className = 'base-craft-card__img';
      img.src = getItemImageUrl(rec.targetItemId);
      img.alt = rec.name;
      img.referrerPolicy = 'no-referrer';
      iconWrap.appendChild(img);

      const info = document.createElement('div');
      info.className = 'base-craft-card__info';
      info.innerHTML = `
        <div class="base-craft-card__head">
          <strong class="base-craft-card__name">${rec.name}</strong>
          <span class="base-craft-card__cat">${rec.categoryLabel}</span>
        </div>
        <p class="base-craft-card__desc">${rec.description}</p>
        <div class="base-craft-card__meta tabular">${costStr}</div>
      `;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        rec.unlocked && rec.canAfford && rec.canStore
          ? 'btn-primary btn-compact base-craft-card__btn'
          : 'btn-secondary btn-compact base-craft-card__btn';
      btn.disabled = !rec.unlocked || !rec.canAfford || !rec.canStore;
      if (!rec.unlocked) {
        btn.textContent = `Oficina Nv. ${rec.requiredWorkshopLevel}`;
      } else if (!rec.canStore) {
        btn.textContent = rec.targetItemId === 'grenade' ? 'Cinto Cheio' : 'Cofre Cheio';
      } else if (!rec.canAfford) {
        btn.textContent = 'Sem Recursos';
      } else {
        btn.textContent = 'Fabricar';
      }
      btn.addEventListener('click', () => this.onCraftBaseItem(rec.id));

      card.append(iconWrap, info, btn);
      this.baseCraftListEl.appendChild(card);
    }
  }

  private createBaseModuleUpgradeCard(
    mod: BaseModuleUiView,
    interactive = true,
  ): HTMLDivElement {
    const card = document.createElement('div');
    card.className = `base-module-card${mod.isMaxLevel ? ' is-max' : ''}`;
    card.setAttribute('role', 'listitem');
    card.style.setProperty('--mod-accent', mod.accentColor);

    const levelPips = Array.from({ length: mod.maxLevel }, (_, idx) => {
      const filled = idx < mod.level;
      return `<span class="base-mod-pip${filled ? ' is-filled' : ''}"></span>`;
    }).join('');
    const costText = interactive
      ? mod.isMaxLevel
        ? 'Infraestrutura no nível máximo'
        : `Custo: K$ ${mod.upgradeCreditsCost} · ${mod.upgradeScrapCost} Sucata`
      : `Evolua em: ${this.getBaseModuleStationLabel(mod.id)} · [F]`;
    const nextText = mod.nextEffectLabel
      ? `${mod.currentEffectLabel} → <strong>${mod.nextEffectLabel}</strong>`
      : `<strong>${mod.currentEffectLabel}</strong>`;

    card.innerHTML = `
      <div class="base-module-card__head">
        <div class="base-module-card__title-group">
          <span class="base-module-card__tag">${mod.tag}</span>
          <strong class="base-module-card__name">${mod.name}</strong>
        </div>
        <div class="base-module-card__level">
          <span class="tabular">Nv. ${mod.level}/${mod.maxLevel}</span>
          <div class="base-mod-pips" aria-hidden="true">${levelPips}</div>
        </div>
      </div>
      <p class="base-module-card__desc">${mod.description}</p>
      <div class="base-module-card__effect">${nextText}</div>
      <div class="base-module-card__foot">
        <span class="base-module-card__cost tabular">${costText}</span>
      </div>
    `;

    if (interactive) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = mod.isMaxLevel || !mod.canAfford
        ? 'btn-secondary btn-compact'
        : 'btn-primary btn-compact';
      button.disabled = mod.isMaxLevel || !mod.canAfford;
      button.textContent = mod.isMaxLevel
        ? 'Nível Máximo'
        : mod.canAfford
          ? `Evoluir p/ Nv. ${mod.level + 1}`
          : 'Faltam Recursos';
      button.addEventListener('click', () => this.onUpgradeBaseModule(mod.id));
      card.querySelector('.base-module-card__foot')?.appendChild(button);
    }
    return card;
  }

  private getBaseModuleStationLabel(moduleId: BaseModuleId): string {
    switch (moduleId) {
      case 'stash':
        return 'Armário & Cofre';
      case 'tacticalRig':
      case 'workshop':
        return 'Bancada de Operações';
      case 'infirmary':
        return 'Posto Médico';
      case 'generator':
        return 'Portão de Incursão';
    }
  }

  private syncBaseUpgradeStationModal(snap: HudSnapshot): void {
    this.lastBaseSnap = snap;
    const base = snap.baseMode;
    const sourceStation = base?.upgradeStation;
    if (!base || !sourceStation) return;

    if (this.baseUpgradeOriginStationId !== sourceStation.id) {
      this.baseUpgradeOriginStationId = sourceStation.id;
      this.selectedBaseUpgradeStationId = sourceStation.id;
      this.lastBaseUpgradeStationSig = '';
    }

    const station =
      BASE_STATIONS.find((item) => item.id === this.selectedBaseUpgradeStationId) ??
      BASE_STATIONS.find((item) => item.id === sourceStation.id);
    if (!station) return;
    this.baseUpgradeTitleEl.textContent = station.label;
    this.baseUpgradeCreditsEl.textContent = `K$ ${base.credits}`;
    this.baseUpgradeScrapEl.textContent = `Sucata ${base.scrapTotal}`;
    this.baseUpgradeServiceBtn.hidden = !station.serviceModal;
    this.baseUpgradeServiceBtn.textContent = station.serviceLabel ?? '';

    const stationModules = station.kind === 'upgrade_terminal'
      ? base.modules
      : base.modules.filter((mod) => station.upgradeModules.includes(mod.id));
    const sig = `${station.id}|${base.credits}|${base.scrapTotal}|${base.modules
      .map((mod) => `${mod.id}:${mod.level}:${mod.canAfford ? 1 : 0}`)
      .join(',')}`;
    if (sig === this.lastBaseUpgradeStationSig) return;
    this.lastBaseUpgradeStationSig = sig;
    this.renderBaseUpgradeStations(base, station.id);
    this.baseUpgradeModulesListEl.replaceChildren(
      ...stationModules.map((mod) => this.createBaseModuleUpgradeCard(mod)),
    );
  }

  private renderBaseUpgradeStations(base: NonNullable<HudSnapshot['baseMode']>, selectedId: string): void {
    const buttons = BASE_STATIONS.map((station) => {
      const modules = station.kind === 'upgrade_terminal'
        ? base.modules
        : station.upgradeModules
          .map((moduleId) => base.modules.find((module) => module.id === moduleId))
          .filter((module): module is BaseModuleUiView => Boolean(module));
      const levels = modules.map((module) => module.level);
      const maxLevel = Math.max(1, ...modules.map((module) => module.maxLevel));
      const highestLevel = Math.max(1, ...levels);
      const lowestLevel = levels.length > 0 ? Math.min(...levels) : 1;
      const levelLabel = station.kind === 'upgrade_terminal'
        ? `${modules.length} módulos · Nv. ${lowestLevel}–${highestLevel}`
        : levels.length > 1
          ? `Níveis ${levels.join(' · ')}/${maxLevel}`
          : `Nível ${highestLevel}/${maxLevel}`;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'base-upgrade-station-btn';
      button.dataset.baseStationId = station.id;
      button.setAttribute('aria-pressed', String(station.id === selectedId));
      button.setAttribute('aria-label', `${station.label}, ${levelLabel}`);

      const name = document.createElement('span');
      name.className = 'base-upgrade-station-btn__name';
      name.textContent = station.label;

      const level = document.createElement('span');
      level.className = 'base-upgrade-station-btn__levels';
      level.textContent = levelLabel;

      const pips = document.createElement('span');
      pips.className = 'base-upgrade-station-btn__pips';
      pips.setAttribute('aria-hidden', 'true');
      for (let i = 0; i < maxLevel; i++) {
        const pip = document.createElement('span');
        const filledLevel = station.kind === 'upgrade_terminal' ? lowestLevel : highestLevel;
        pip.className = `base-upgrade-station-btn__pip${i < filledLevel ? ' is-filled' : ''}`;
        pips.appendChild(pip);
      }

      button.append(name, level, pips);
      return button;
    });
    this.baseUpgradeStationsListEl.replaceChildren(...buttons);
  }

  private syncBaseDeployModal(snap: HudSnapshot): void {
    this.lastBaseSnap = snap;
    const base = snap.baseMode;
    if (!base) return;

    this.baseDeployCreditsEl.textContent = `K$ ${base.credits}`;
    const equippedCount = snap.equippedGear.filter((g) => Boolean(g.id)).length;
    this.baseDeployWeaponEl.textContent = base.loadoutWeapons
      .map((weapon) => weapon.shortName)
      .join(' + ') || 'Sem armas';
    this.baseDeployGearEl.textContent = `${equippedCount} / 4 peças`;
    this.baseDeployBagEl.textContent = `${snap.backpackItems.length} / ${snap.backpackMaxSlots} slots`;

    const sig = `${this.selectedRaidZoneId}|${base.credits}|${base.metrics.runsExtracted}|${base.modules
      .map((module) => `${module.id}:${module.level}`)
      .join(',')}|${base.loadoutWeapons
      .map((weapon) => weapon.defId)
      .join(',')}`;
    if (sig === this.lastBaseDeploySig) return;
    this.lastBaseDeploySig = sig;

    this.renderBaseDeployMap(base.raidZones);

    const activeZone =
      base.raidZones.find((zone) => zone.id === this.selectedRaidZoneId) ??
      base.raidZones[0];
    this.baseDeployZoneCodeEl.textContent = activeZone.code;
    this.baseDeployZoneNameEl.textContent = activeZone.name;
    this.baseDeployZoneDescEl.textContent = activeZone.description;
    this.baseDeployUnlockEl.hidden = activeZone.unlocked;
    this.baseDeployUnlockEl.textContent = activeZone.unlockHint ?? '';
    this.baseDeployThreatEl.textContent = activeZone.threatSummary;
    this.baseDeployLootTagsEl.innerHTML = activeZone.lootHighlights
      .map((tag) => `<span class="base-deploy-loot-tag">${tag}</span>`)
      .join('');
    this.baseDeployLaunchBtn.disabled = !activeZone.unlocked || base.loadoutWeapons.length === 0;
    this.baseDeployLaunchBtn.textContent = !activeZone.unlocked
      ? 'Requisitos não atendidos'
      : base.loadoutWeapons.length === 0
        ? 'Equipe uma arma no Cofre'
        : 'Iniciar Incursão ›';
  }

  private renderBaseDeployMap(zones: NonNullable<HudSnapshot['baseMode']>['raidZones']): void {
    const svgNamespace = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNamespace, 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('class', 'base-deploy-map__routes');
    svg.setAttribute('aria-hidden', 'true');

    const zoneById = new Map(zones.map((zone) => [zone.id, zone]));
    for (const route of RAID_ROUTE_LINKS) {
      const from = RAID_MAP_POSITIONS[route.from];
      const to = RAID_MAP_POSITIONS[route.to];
      const fromZone = zoneById.get(route.from);
      const toZone = zoneById.get(route.to);
      if (!fromZone || !toZone) continue;

      const midX = (from.x + to.x) / 2;
      const midY = (from.y + to.y) / 2 + route.bend;
      const path = document.createElementNS(svgNamespace, 'path');
      const routeState = !fromZone.unlocked
        ? 'is-locked'
        : toZone.unlocked
          ? 'is-open'
          : 'is-next';
      path.setAttribute('d', `M ${from.x} ${from.y} Q ${midX} ${midY} ${to.x} ${to.y}`);
      path.setAttribute(
        'class',
        `base-deploy-map__route ${routeState}${
          route.from === this.selectedRaidZoneId || route.to === this.selectedRaidZoneId
            ? ' is-selected'
            : ''
        }`,
      );
      svg.appendChild(path);
    }

    const nodes = zones.map((zone) => {
      const position = RAID_MAP_POSITIONS[zone.id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.raidZoneId = zone.id;
      const isSelected = zone.id === this.selectedRaidZoneId;
      btn.className = `base-deploy-map__node is-risk-${zone.risk}${
        isSelected ? ' is-selected' : ''
      }${zone.unlocked ? ' is-unlocked' : ' is-locked'}`;
      btn.style.left = `${position.x}%`;
      btn.style.top = `${position.y}%`;
      btn.setAttribute('aria-pressed', String(isSelected));
      btn.setAttribute(
        'aria-label',
        `${zone.name}, ${zone.riskLabel}, ${zone.unlocked ? 'acesso liberado' : zone.unlockHint ?? 'bloqueada'}`,
      );

      const sector = document.createElement('span');
      sector.className = 'base-deploy-map__sector';
      sector.textContent = zone.code;

      const name = document.createElement('strong');
      name.className = 'base-deploy-map__name';
      name.textContent = zone.name;

      const status = document.createElement('span');
      status.className = 'base-deploy-map__status';
      status.textContent = zone.unlocked ? zone.riskLabel : 'BLOQUEADA';

      btn.append(sector, name, status);
      btn.addEventListener('click', () => {
        this.selectedRaidZoneId = zone.id;
        this.lastBaseDeploySig = '';
        if (this.lastBaseSnap) this.syncBaseDeployModal(this.lastBaseSnap);
      });
      return btn;
    });

    this.baseDeployZonesEl.replaceChildren(svg, ...nodes);
  }
}

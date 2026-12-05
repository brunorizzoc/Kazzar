import type { HudSnapshot } from '../types/game';
import type { FpsCap, GameSettings, GraphicsQuality, ResolutionScale } from '../types/settings';

type MenuView = 'main' | 'campaign' | 'settings';

export interface UiHandlers {
  onSkipIntro: () => void;
  onPrimaryMenuAction: () => void;
  onRestartRun: () => void;
  onTogglePauseMenu: () => void;
  onToggleMute: () => void;
  onReturnToMenu: () => void;
  onUpdateSettings: (partial: Partial<GameSettings>) => void;
}

export class GameUiController {
  private introEl: HTMLElement;
  private leftMenuEl: HTMLElement;
  private endEl: HTMLElement;
  private hudEl: HTMLElement;
  private objEl: HTMLElement;
  private progEl: HTMLElement;
  private helpEl: HTMLElement;
  private fpsEl: HTMLElement;

  private menuMainView: HTMLElement;
  private menuCampaignView: HTMLElement;
  private menuSettingsView: HTMLElement;

  private hpBar: HTMLElement;
  private hpText: HTMLElement;
  private staBar: HTMLElement;
  private weaponText: HTMLElement;
  private ammoText: HTMLElement;
  private grenadesText: HTMLElement;
  private stanceText: HTMLElement;
  private promptEl: HTMLElement;
  private infoText: HTMLElement;
  private progFill: HTMLElement;

  private menuDesc: HTMLElement;
  private menuPrimaryBtn: HTMLButtonElement;
  private menuRestartBtn: HTMLButtonElement;
  private hudMenuBtn: HTMLButtonElement;
  private hudMuteBtn: HTMLButtonElement;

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
    this.fpsEl = this.requireEl('fps-readout');

    this.menuMainView = this.requireEl('menu-view-main');
    this.menuCampaignView = this.requireEl('menu-view-campaign');
    this.menuSettingsView = this.requireEl('menu-view-settings');

    this.hpBar = this.requireEl('hp-fill');
    this.hpText = this.requireEl('hp-val');
    this.staBar = this.requireEl('sta-fill');
    this.weaponText = this.requireEl('weapon-name');
    this.ammoText = this.requireEl('ammo');
    this.grenadesText = this.requireEl('grenades-val');
    this.stanceText = this.requireEl('stance-val');
    this.promptEl = this.requireEl('prompt');
    this.infoText = this.requireEl('info');
    this.progFill = this.requireEl('pf');

    this.menuDesc = this.requireEl('menu-desc');
    this.menuPrimaryBtn = this.requireEl('btn-menu-primary') as HTMLButtonElement;
    this.menuRestartBtn = this.requireEl('btn-menu-restart') as HTMLButtonElement;
    this.hudMenuBtn = this.requireEl('btn-hud-menu') as HTMLButtonElement;
    this.hudMuteBtn = this.requireEl('btn-hud-mute') as HTMLButtonElement;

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

    const skipBtn = this.requireEl('btn-skip-intro');
    skipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onSkipIntro();
    });
    this.introEl.addEventListener('click', () => handlers.onSkipIntro());

    this.menuPrimaryBtn.addEventListener('click', () => handlers.onPrimaryMenuAction());
    this.menuRestartBtn.addEventListener('click', () => handlers.onRestartRun());
    this.requireEl('btn-menu-campaign').addEventListener('click', () => this.setMenuView('campaign'));
    this.requireEl('btn-menu-settings').addEventListener('click', () => this.setMenuView('settings'));
    this.requireEl('btn-campaign-back').addEventListener('click', () => this.setMenuView('main'));
    this.requireEl('btn-settings-back').addEventListener('click', () => this.setMenuView('main'));

    this.hudMenuBtn.addEventListener('click', () => handlers.onTogglePauseMenu());
    this.hudMuteBtn.addEventListener('click', () => handlers.onToggleMute());

    this.endReplayBtn.addEventListener('click', () => handlers.onRestartRun());
    this.endMenuBtn.addEventListener('click', () => handlers.onReturnToMenu());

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
        } else if (key === 'shadows' || key === 'particles' || key === 'showFps' || key === 'muted') {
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

  private setMenuView(view: MenuView): void {
    this.menuMainView.hidden = view !== 'main';
    this.menuCampaignView.hidden = view !== 'campaign';
    this.menuSettingsView.hidden = view !== 'settings';
    this.leftMenuEl.classList.toggle('is-settings-open', view === 'settings');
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

  public update(snap: HudSnapshot): void {
    const isIntro = snap.state === 'INTRO';
    const isMenuOrPaused = snap.state === 'MENU' || snap.state === 'PAUSED';
    const isPlaying = snap.state === 'PLAYING';
    const isEnd = snap.state === 'VICTORY' || snap.state === 'GAMEOVER';

    if (isMenuOrPaused && !this.wasMenuOpen) {
      this.setMenuView('main');
    }
    this.wasMenuOpen = isMenuOrPaused;

    this.introEl.hidden = !isIntro;
    this.leftMenuEl.hidden = !isMenuOrPaused;
    this.endEl.hidden = !isEnd;

    this.hudEl.hidden = !isPlaying;
    this.objEl.hidden = !isPlaying;
    this.helpEl.hidden = !isPlaying;
    this.hudMenuBtn.hidden = !isPlaying;
    this.hudMuteBtn.hidden = !isPlaying;
    this.mobileControlsEl.hidden = !isPlaying;

    this.fpsEl.hidden = !snap.settings.showFps;
    if (snap.settings.showFps) {
      this.fpsEl.textContent = `${snap.currentFps} FPS`;
    }

    this.hudMuteBtn.textContent = snap.muted ? 'Som: Off' : 'Som: On';

    if (isMenuOrPaused) {
      this.syncSettingsButtons(snap.settings);
      if (snap.state === 'PAUSED' && snap.hasActiveRun) {
        this.menuDesc.textContent =
          'Jogo pausado. Pressione ESC ou clique em Continuar para fechar o menu.';
        this.menuPrimaryBtn.textContent = 'Continuar';
        this.menuRestartBtn.hidden = false;
      } else {
        this.menuDesc.textContent =
          'Elimine todos os infectados do setor e alcance o ponto de extração. Procure munição perto das construções.';
        this.menuPrimaryBtn.textContent = 'Iniciar';
        this.menuRestartBtn.hidden = true;
      }
    }

    if (isPlaying) {
      const hpPct = Math.max(0, Math.min(100, (snap.hp / snap.maxHp) * 100));
      const staPct = Math.max(0, Math.min(100, (snap.stamina / snap.maxStamina) * 100));
      this.hpBar.style.width = `${hpPct}%`;
      this.hpText.textContent = `${Math.ceil(snap.hp)} / ${snap.maxHp}`;
      this.staBar.style.width = `${staPct}%`;
      this.weaponText.textContent = snap.weaponName;
      this.ammoText.textContent = snap.reloading
        ? 'Recarregando…'
        : `${snap.ammoInMag} / ${snap.reserveAmmo}`;
      this.grenadesText.textContent = `Granadas: ${snap.grenades}`;
      this.stanceText.textContent = snap.crouching ? 'Agachado' : 'Em pé';
      this.stanceText.classList.toggle('is-crouching', snap.crouching);
      this.touchCrouchBtn.classList.toggle('is-active', snap.crouching);
      this.touchGrenadeBtn.textContent = `Gran. ${snap.grenades}`;
      this.touchGrenadeBtn.disabled = snap.grenades <= 0;
      this.touchInteractBtn.classList.toggle('is-highlighted', Boolean(snap.interactionPrompt));
      this.infoText.textContent = `Infectados: ${snap.enemiesRemaining} / ${snap.enemiesTotal}`;

      if (snap.interactionPrompt) {
        this.promptEl.textContent = snap.interactionPrompt;
        this.promptEl.hidden = false;
      } else {
        this.promptEl.hidden = true;
      }

      this.objEl.textContent = snap.sectorCleared
        ? snap.extractionProgress > 0
          ? 'Extraindo… permaneça na zona'
          : 'Setor limpo · Vá até a zona de extração'
        : 'Elimine todos os infectados';
      this.progEl.hidden = snap.extractionProgress <= 0;
      this.progFill.style.width = `${Math.min(100, snap.extractionProgress * 100)}%`;
    } else {
      this.progEl.hidden = true;
      this.promptEl.hidden = true;
    }

    if (isEnd) {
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

      this.endTitle.textContent = won ? 'Extração concluída' : 'Você caiu em combate';
      this.endTitle.dataset.outcome = won ? 'win' : 'lose';
      this.endCallout.textContent = callout;
      this.endRank.textContent = rank;
      this.endRank.dataset.rank = rank;
      this.endDesc.textContent = won
        ? `Setor evacuado com ${Math.ceil(snap.hp)} HP restantes em ${timeStr}.`
        : `${snap.kills} de ${snap.enemiesTotal} infectados abatidos antes da queda (${timeStr}).`;

      this.statKills.textContent = `${snap.kills} / ${snap.enemiesTotal}`;
      this.statKillsSub.textContent = `${st.enemiesByKind.shambler} err. · ${st.enemiesByKind.shooter} atir. · ${st.enemiesByKind.tank} blind.`;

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
}

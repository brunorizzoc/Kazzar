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
  private infoText: HTMLElement;
  private progFill: HTMLElement;

  private menuDesc: HTMLElement;
  private menuPrimaryBtn: HTMLButtonElement;
  private menuRestartBtn: HTMLButtonElement;
  private hudMenuBtn: HTMLButtonElement;
  private hudMuteBtn: HTMLButtonElement;

  private endTitle: HTMLElement;
  private endDesc: HTMLElement;
  private endReplayBtn: HTMLButtonElement;
  private endMenuBtn: HTMLButtonElement;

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
    this.infoText = this.requireEl('info');
    this.progFill = this.requireEl('pf');

    this.menuDesc = this.requireEl('menu-desc');
    this.menuPrimaryBtn = this.requireEl('btn-menu-primary') as HTMLButtonElement;
    this.menuRestartBtn = this.requireEl('btn-menu-restart') as HTMLButtonElement;
    this.hudMenuBtn = this.requireEl('btn-hud-menu') as HTMLButtonElement;
    this.hudMuteBtn = this.requireEl('btn-hud-mute') as HTMLButtonElement;

    this.endTitle = this.requireEl('end-title');
    this.endDesc = this.requireEl('end-desc');
    this.endReplayBtn = this.requireEl('btn-end-replay') as HTMLButtonElement;
    this.endMenuBtn = this.requireEl('btn-end-menu') as HTMLButtonElement;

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
      this.infoText.textContent = `Infectados: ${snap.enemiesRemaining} / ${snap.enemiesTotal}`;

      this.objEl.textContent = snap.sectorCleared
        ? snap.extractionProgress > 0
          ? 'Extraindo… permaneça na zona'
          : 'Setor limpo · Vá até a zona de extração'
        : 'Elimine todos os infectados';
      this.progEl.hidden = snap.extractionProgress <= 0;
      this.progFill.style.width = `${Math.min(100, snap.extractionProgress * 100)}%`;
    } else {
      this.progEl.hidden = true;
    }

    if (isEnd) {
      const won = snap.state === 'VICTORY';
      this.endTitle.textContent = won ? 'Extração concluída' : 'Você caiu em combate';
      this.endTitle.dataset.outcome = won ? 'win' : 'lose';
      const mins = Math.floor(snap.elapsedSeconds / 60);
      const secs = Math.floor(snap.elapsedSeconds % 60);
      this.endDesc.textContent = `${snap.kills} de ${snap.enemiesTotal} infectados eliminados em ${mins}:${String(secs).padStart(2, '0')}.`;
    }
  }
}

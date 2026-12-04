import type { HudSnapshot } from '../types/game';

export interface UiHandlers {
  onSkipIntro: () => void;
  onPrimaryMenuAction: () => void;
  onRestartRun: () => void;
  onTogglePauseMenu: () => void;
  onToggleMute: () => void;
  onReturnToMenu: () => void;
}

export class GameUiController {
  private introEl: HTMLElement;
  private menuEl: HTMLElement;
  private endEl: HTMLElement;
  private hudEl: HTMLElement;
  private objEl: HTMLElement;
  private progEl: HTMLElement;
  private helpEl: HTMLElement;

  private hpBar: HTMLElement;
  private hpText: HTMLElement;
  private staBar: HTMLElement;
  private weaponText: HTMLElement;
  private ammoText: HTMLElement;
  private infoText: HTMLElement;
  private progFill: HTMLElement;

  private menuSubtitle: HTMLElement;
  private menuDesc: HTMLElement;
  private menuPrimaryBtn: HTMLButtonElement;
  private menuRestartBtn: HTMLButtonElement;
  private menuMuteBtn: HTMLButtonElement;
  private hudMenuBtn: HTMLButtonElement;
  private hudMuteBtn: HTMLButtonElement;

  private endTitle: HTMLElement;
  private endDesc: HTMLElement;
  private endReplayBtn: HTMLButtonElement;
  private endMenuBtn: HTMLButtonElement;

  constructor(handlers: UiHandlers) {
    this.introEl = this.requireEl('intro-screen');
    this.menuEl = this.requireEl('menu-screen');
    this.endEl = this.requireEl('end-screen');
    this.hudEl = this.requireEl('hud');
    this.objEl = this.requireEl('obj');
    this.progEl = this.requireEl('prog');
    this.helpEl = this.requireEl('help');

    this.hpBar = this.requireEl('hp-fill');
    this.hpText = this.requireEl('hp-val');
    this.staBar = this.requireEl('sta-fill');
    this.weaponText = this.requireEl('weapon-name');
    this.ammoText = this.requireEl('ammo');
    this.infoText = this.requireEl('info');
    this.progFill = this.requireEl('pf');

    this.menuSubtitle = this.requireEl('menu-subtitle');
    this.menuDesc = this.requireEl('menu-desc');
    this.menuPrimaryBtn = this.requireEl('btn-menu-primary') as HTMLButtonElement;
    this.menuRestartBtn = this.requireEl('btn-menu-restart') as HTMLButtonElement;
    this.menuMuteBtn = this.requireEl('btn-menu-mute') as HTMLButtonElement;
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
    this.menuMuteBtn.addEventListener('click', () => handlers.onToggleMute());
    this.hudMenuBtn.addEventListener('click', () => handlers.onTogglePauseMenu());
    this.hudMuteBtn.addEventListener('click', () => handlers.onToggleMute());

    this.endReplayBtn.addEventListener('click', () => handlers.onRestartRun());
    this.endMenuBtn.addEventListener('click', () => handlers.onReturnToMenu());
  }

  private requireEl(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing DOM element #${id}`);
    return el;
  }

  public update(snap: HudSnapshot): void {
    const isIntro = snap.state === 'INTRO';
    const isMenuOrPaused = snap.state === 'MENU' || snap.state === 'PAUSED';
    const isPlaying = snap.state === 'PLAYING';
    const isEnd = snap.state === 'VICTORY' || snap.state === 'GAMEOVER';

    this.introEl.hidden = !isIntro;
    this.menuEl.hidden = !isMenuOrPaused;
    this.endEl.hidden = !isEnd;

    const showHud = isPlaying || snap.state === 'PAUSED';
    this.hudEl.hidden = !showHud;
    this.objEl.hidden = !isPlaying;
    this.helpEl.hidden = !isPlaying;
    this.hudMenuBtn.hidden = !isPlaying;
    this.hudMuteBtn.hidden = !isPlaying;

    const muteLabel = snap.muted ? 'Som: Desligado' : 'Som: Ligado';
    this.menuMuteBtn.textContent = muteLabel;
    this.hudMuteBtn.textContent = snap.muted ? 'Som: Off' : 'Som: On';

    if (isMenuOrPaused) {
      this.menuSubtitle.textContent = `${snap.sectorCode} · ${snap.levelName}`;
      if (snap.state === 'PAUSED' && snap.hasActiveRun) {
        this.menuDesc.textContent =
          'Jogo pausado. Pressione ESC ou clique em Continuar para voltar à ação.';
        this.menuPrimaryBtn.textContent = 'Continuar';
        this.menuRestartBtn.hidden = false;
      } else {
        this.menuDesc.textContent =
          'Elimine todos os infectados do setor e alcance o ponto de extração. Procure munição e suprimentos perto das construções.';
        this.menuPrimaryBtn.textContent = 'Jogar';
        this.menuRestartBtn.hidden = true;
      }
    }

    if (showHud) {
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
    }

    if (isPlaying) {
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

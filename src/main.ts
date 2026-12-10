import './styles/main.css';
import { getCampaignLore } from './data/campaignLore';
import { KazzarGame } from './engine/game';
import { GameUiController } from './ui/screens';

const canvas = document.getElementById('game-canvas');
if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error('Missing #game-canvas element');
}

let game: KazzarGame;

const ui = new GameUiController({
  onSkipIntro: (fullscreen) => game.skipIntro(fullscreen),
  onToggleMenuMusic: () => game.toggleMenuMusic(),
  onPrimaryMenuAction: () => game.startOrResume(),
  onStartTutorial: () => game.startTutorial(),
  onStartNewCampaign: () => game.startNewCampaign(),
  onRestartRun: () => game.startNewRun(),
  onSelectStage: (levelId) => game.startFromStage(levelId, true),
  onResetProgress: () => game.resetCampaignProgress(),
  onExportSave: () => game.exportCampaignSave(),
  onImportSave: (jsonText) => game.importCampaignSave(jsonText),
  onTogglePauseMenu: () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  },
  onToggleMute: () => game.toggleMute(),
  onReturnToMenu: () => game.enterMenu(),
  onUpdateSettings: (partial) => game.updateSettings(partial),
  onSelectWeapon: (weaponId) => game.setSelectedWeapon(weaponId),
  onSelectWeaponSlot: (index) => game.selectWeaponSlotFromHud(index),
  onTogglePerspective: () => game.togglePerspective(),
  onToggleBackpack: () => game.toggleBackpack(),
  onUseBackpackItem: (index) => game.useBackpackItem(index),
  onDiscardBackpackItem: (index, all) => game.discardBackpackItem(index, all),
  onUnequipSlot: (slot) => game.unequipSlot(slot),
  onEnterBaseMode: () => game.enterBaseMode(),
  onOpenBaseModal: (modal) => game.openBaseModal(modal),
  onCloseBaseModal: () => game.closeBaseModal(),
  onTransferStashToBackpack: (stashIndex) => game.transferStashToBackpack(stashIndex),
  onTransferBackpackToStash: (bagIndex, fullStack) => game.transferBackpackToStash(bagIndex, fullStack),
  onUnloadAllToStash: () => game.transferAllBackpackToStash(),
  onEquipFromStash: (stashIndex) => game.equipFromStash(stashIndex),
  onStoreEquippedToStash: (slot) => game.storeEquippedToStash(slot),
  onSellStashItem: (stashIndex, sellAll) => game.sellStashItem(stashIndex, sellAll),
  onDismantleStashItem: (stashIndex, dismantleAll) => game.dismantleStashItem(stashIndex, dismantleAll),
  onSellBaseWeapon: (weaponStashIndex) => game.sellBaseWeaponFromStash(weaponStashIndex),
  onDismantleBaseWeapon: (weaponStashIndex) => game.dismantleBaseWeaponFromStash(weaponStashIndex),
  onUpgradeBaseModule: (moduleId) => game.upgradeBaseModule(moduleId),
  onCraftBaseItem: (recipeId) => game.craftBaseItem(recipeId),
  onSelectBaseWeapon: (weaponId) => game.selectBasePrimaryWeapon(weaponId),
  onEquipBaseWeaponFromStash: (stashIndex, loadoutIndex) =>
    game.equipBaseWeaponFromStash(stashIndex, loadoutIndex),
  onStoreBaseWeapon: (loadoutIndex) => game.storeBaseWeaponToStash(loadoutIndex),
  onLaunchBaseRaid: (zoneId) => game.launchBaseRaid(zoneId),
});

game = new KazzarGame(
  canvas,
  (snapshot) => {
    ui.update(snapshot);
  },
  (loreId, onAdvance, onSecondary) => {
    const lore = getCampaignLore(loreId);
    if (lore) {
      ui.showLore(lore, onAdvance, onSecondary, game.getLastSnapshot());
    } else {
      onAdvance();
    }
  },
  (message) => {
    ui.showToast(message);
  },
  (onBlack) => {
    ui.transitionWithFade(onBlack);
  },
);

ui.setMenuMusicEnabled(game.isMenuMusicEnabled());
game.startLoop();


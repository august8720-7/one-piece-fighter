import type Phaser from 'phaser';
import { sfx, sfxHudText } from '../../audio/Sfx';
import { SCREEN_W, font, ui } from '../screen';
import { UI } from './MenuList';

/** Entry controls use exactly the battle mixer and preserve saved volume settings. */
export function audioQuickControls(scene: Phaser.Scene, y: number): void {
  const audio = sfx();
  let closed = false;
  const status = scene.add.text(SCREEN_W / 2, y + ui(28), '', { fontFamily: UI.font, fontSize: font(12), color: UI.dim }).setOrigin(0.5).setDepth(10);
  const actions: readonly [string, () => Promise<unknown>][] = [
    ['开启声音', async () => audio.hudState() === 'ready' ? audio.toggleMute() : audio.enableSound()],
    ['试听打击', () => audio.preview()],
    ['重试失败音频', () => audio.retryFailed()],
  ];
  const buttons = actions.map(([label, action], index) => {
    return scene.add.text(SCREEN_W / 2 + ui((index - 1) * 118), y, label, {
      fontFamily: UI.font, fontSize: font(14), color: UI.accent,
      backgroundColor: '#132b3d', padding: { x: ui(10), y: ui(6) },
    }).setOrigin(0.5).setDepth(10).setInteractive({ useHandCursor: true }).on('pointerdown', () => {
      void action().then(() => {
        if (!closed) status.setText(sfxHudText(audio.hudState()));
      }).catch(() => {
        if (!closed) status.setText('声音操作失败，可再次尝试');
      });
    });
  });
  let previous = '';
  const refresh = (): void => {
    const states = [audio.hudState(), audio.hudState('voice'), audio.hudState('music')];
    const version = states.join(',');
    if (version === previous) return;
    previous = version;
    const retry = states.some(state => state?.endsWith('_failed') || state === 'unavailable');
    buttons[0]!.setText(states[0] === 'ready' ? '关闭声音' : '开启声音');
    buttons[2]!.setVisible(retry);
    buttons.forEach((item, index) => item.setX(SCREEN_W / 2 + ui((index - (retry ? 1 : 0.5)) * 118)));
    const labels = ['音效', '人物', '音乐'];
    status.setText(new Set(states).size === 1 ? sfxHudText(states[0]!) :
      states.map((state, i) => `${labels[i]} ${sfxHudText(state)}`).join('   /   '));
    status.setScale(Math.min(1, ui(420) / Math.max(1, status.width)));
  };
  scene.events.on('update', refresh);
  scene.events.once('shutdown', () => {
    closed = true;
    audio.cancelPreview();
    scene.events.off('update', refresh);
  });
  refresh();
}

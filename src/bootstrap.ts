import { startGameEntry } from './entryDefaults';

// Static dependencies of main.ts must see the final URL on their very first evaluation.
void startGameEntry(window, () => import('./main')).catch((error: unknown) => {
  console.error('Game startup failed', error);
  const startup = document.getElementById('startup');
  const message = document.getElementById('startup-message');
  if (startup && message) {
    startup.hidden = false;
    startup.dataset.failed = 'true';
    message.textContent = '游戏没能启动，请检查连接后重试。';
    startup.querySelector('a')?.focus();
  }
});

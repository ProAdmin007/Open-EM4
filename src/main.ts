import './style.css';
import { loadBuiltinContent } from './data';
import { Game } from './game/game';
import { UI } from './ui/ui';
import { loadMods, loadSettings } from './storage';
import { AudioEngine } from './game/audio';
import { mergeContent } from './sim/content';

function main(): void {
  let content = loadBuiltinContent();
  const modErrors: string[] = [];
  for (const m of loadMods()) {
    const r = mergeContent(content, m.pack, m.name);
    content = r.content;
    modErrors.push(...r.errors);
  }
  if (modErrors.length) console.warn('Mod-fouten:\n' + modErrors.join('\n'));

  const game = new Game(content);
  // Safety net: if the WebGL context is lost during start-up (seen with some GPU drivers and software renderers) nothing is
  // drawn any more. When no frame has been produced for a few seconds, reload the page once.
  let lastFrame = -1, stalled = 0;
  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    stalled = game.frame === lastFrame ? stalled + 1 : 0;
    lastFrame = game.frame;
    if (stalled >= 3) {
      try {
        if (sessionStorage.getItem('openrescue.reloaded')) return;
        sessionStorage.setItem('openrescue.reloaded', '1');
      } catch { /* storage unavailable: still reload once per page load below */ }
      location.reload();
    }
  }, 2000);

  const st = loadSettings();
  const audio = new AudioEngine(st.volume, st.muted);
  game.audio = audio;
  const unlock = () => audio.unlock();
  for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, unlock, { capture: true });
  const ui = new UI(game);
  (window as unknown as Record<string, unknown>).__openrescue = { scene: game, ui, audio, get world() { return game.world; } };
}

try {
  main();
} catch (err) {
  console.error(err);
  document.body.insertAdjacentHTML('beforeend', `<pre style="color:#f88;padding:20px">Fout bij starten: ${String(err)}</pre>`);
}

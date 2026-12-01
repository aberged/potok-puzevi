import { render } from 'lit-html';
import { syncGameScreen } from './game/screen';
import { boot } from './store/data';
import { onChange, update } from './store/state';
import { appView } from './views/app';
import { setUi } from './words';

if (import.meta.env.DEV) {
  const { installDevPlayers, seedDevGames, runDevCheck } = await import('./dev-tools');
  const { installDevPotok } = await import('./potok-dev');
  seedDevGames();
  installDevPotok();
  installDevPlayers();
  runDevCheck();
}

// No top-level await below this point: the build wrapper (vite.config.ts) runs
// this code inside a plain function.

const root = document.querySelector<HTMLElement>('#puzevi')!;

function draw() {
  render(appView(), root);
  // The canvas is not lit-html's: the game screen follows the stage on the page.
  syncGameScreen();
}

setUi(document.documentElement.lang);
onChange(draw);
draw();
void boot();

// The clock moves on: tables grow old and games go quiet.
setInterval(() => update((s) => (s.now = Date.now())), 30_000);

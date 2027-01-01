import Phaser from 'phaser';
// Side-effect import: registers every entity type used by level JSON.
import '@/content';

import { GAME } from '@/config/game';
// Side-effect import: registers the M / V keys and unlocks audio on first input.
import '@/systems/Audio';
import { TUNING } from '@/config/physics';
import { selectRenderer } from '@/config/renderer';
import { BootScene, PreloadScene, TitleScene } from '@/scenes/BootScene';
const sceneList: Phaser.Types.Scenes.SceneType[] = [BootScene, PreloadScene, TitleScene];
if (
  import.meta.env.MODE === 'e2e' &&
  new URLSearchParams(location.search).get('regression') === 'physics'
) {
  const { fixtureScenes } = await import('../tests/harness/install');
  sceneList.splice(2, 1, ...fixtureScenes);
}

const renderer = selectRenderer(new URLSearchParams(window.location.search).get('renderer'));

const config: Phaser.Types.Core.GameConfig = {
  type: renderer === 'canvas' ? Phaser.CANVAS : renderer === 'webgl' ? Phaser.WEBGL : Phaser.AUTO,
  // Use elapsed time. Phaser's default smoothing substitutes a guessed delta for long frames.
  fps: { smoothStep: false },
  parent: 'game',
  width: GAME.WIDTH,
  height: GAME.HEIGHT,
  backgroundColor: '#0d1117',
  pixelArt: false,
  antialias: true,
  roundPixels: false,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  physics: {
    default: 'arcade',
    arcade: {
      fps: GAME.FPS,
      gravity: { x: 0, y: TUNING.gravity },
      // Flip this to true to see every collision body. Very useful.
      debug: false,
    },
  },
  scene: sceneList,
};

const game = new Phaser.Game(config);

// The branded boot indicator covers bundle load; once Phaser exists the
// title/menu takes over, so the black-screen gap is gone.
document.getElementById('boot-loading')?.remove();

declare global {
  interface Window {
    /** Exposed for Playwright and for poking at the game in devtools. */
    __DECODIFY__?: Phaser.Game;
  }
}

window.__DECODIFY__ = game;

export default game;

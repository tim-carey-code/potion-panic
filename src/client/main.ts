import Phaser from 'phaser';
import GameScene from './GameScene';
import './style.css';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: 480,
  height: 270,
  backgroundColor: '#201B38',
  pixelArt: true,
  scale: { mode: Phaser.Scale.FIT },
  // Sound comes from sound.ts; Phaser would open a second, idle audio device.
  audio: { noAudio: true },
  scene: [GameScene],
});

// Test hook for the browser smoke test; stripped from production builds.
if (import.meta.env.DEV) Object.assign(window, { game });

import Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import type { Player } from '@/entities/Player';
import type { SignalNetwork } from '@/systems/SignalNetwork';
import type { GameScene } from '@/scenes/GameScene';

export interface SignalBridgeOptions {
  channel: string;
  /** Length in tiles. */
  widthTiles?: number;
}

const THICKNESS = 16;
const PULSE_MS = 300;
const WARN_BLINK_MS = 150;

/**
 * A bridge that exists only while its channel is energized.
 *
 * Visible state and collision are set together in `render()` from the same
 * `SignalNetwork` state: solid whenever it is anything but `off`. Only the top
 * face collides (like a one-way tile) so reappearing never traps the player.
 *
 * Placement: (x, y) is the centre of its first tile; the bridge's top edge
 * lines up with the top of that tile, so a bridge in the ground row sits flush
 * with the floor.
 */
export class SignalBridge extends Phaser.GameObjects.Rectangle {
  declare body: Phaser.Physics.Arcade.StaticBody;

  readonly channel: string;
  readonly bridgeId: string;

  private label: Phaser.GameObjects.Text;
  private bar: Phaser.GameObjects.Rectangle;
  private fullWidth: number;
  private flashMs = 0;
  private lastText = '';

  constructor(scene: GameScene, x: number, y: number, options: SignalBridgeOptions) {
    const width = Math.max(1, Math.round(options.widthTiles ?? 4)) * GAME.TILE_SIZE;
    const top = y - GAME.TILE_SIZE / 2;
    super(scene, x - GAME.TILE_SIZE / 2 + width / 2, top + THICKNESS / 2, width, THICKNESS, 0xffffff);

    this.channel = options.channel;
    this.fullWidth = width;
    this.bridgeId = scene.signals.registerBridge(this, this.channel);

    this.setDepth(DEPTH.platforms);
    scene.add.existing(this);
    scene.physics.add.existing(this, true);
    scene.signals.bridgeGroup.add(this);
    this.body.checkCollision.down = false;
    this.body.checkCollision.left = false;
    this.body.checkCollision.right = false;

    this.label = scene.add
      .text(this.x, top - 6, '', {
        fontFamily: GAME.MONO,
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#0b1220',
        strokeThickness: 3,
      })
      .setOrigin(0.5, 1)
      .setDepth(DEPTH.platforms);
    this.bar = scene.add
      .rectangle(this.x - width / 2, top + THICKNESS + 4, width, 4, 0xffffff)
      .setOrigin(0, 0.5)
      .setDepth(DEPTH.platforms);

    this.once(Phaser.GameObjects.Events.DESTROY, () => {
      this.label.destroy();
      this.bar.destroy();
    });
  }

  pulse(): void {
    this.flashMs = PULSE_MS;
  }

  /** Is this player standing on (or within a few px of) the bridge surface? */
  isOccupiedBy(player: Player): boolean {
    const feet = player.body;
    const bridge = this.body;
    return (
      feet.right > bridge.left + 2 &&
      feet.left < bridge.right - 2 &&
      feet.bottom >= bridge.top - 4 &&
      feet.bottom <= bridge.top + 10
    );
  }

  render(network: SignalNetwork, dtMs: number): void {
    const state = network.state(this.bridgeId);
    const style = network.channelStyle(this.channel);
    const solid = network.isSolid(this.bridgeId);

    // The one place collision changes, right next to the one place the look does.
    this.body.enable = solid;

    const seconds = (network.remainingMs(this.bridgeId) / 1000).toFixed(1);
    let text = `${style.symbol} ${style.label}`;
    let textColor = '#ffffff';
    let barColor = style.color;
    let fillAlpha = 0.95;

    switch (state) {
      case 'off':
        text += '  OFF';
        textColor = '#9fb0c8';
        fillAlpha = 0;
        break;
      case 'on':
        text += `  ${seconds}s`;
        break;
      case 'warning': {
        const bright = Math.floor(network.remainingMs(this.bridgeId) / WARN_BLINK_MS) % 2 === 0;
        text += `  ${seconds}s !`;
        textColor = '#ff8a8a';
        barColor = 0xff6b6b;
        fillAlpha = bright ? 0.95 : 0.35;
        break;
      }
      case 'grace':
        text += '  GRACE: step off';
        textColor = '#ffe08a';
        barColor = 0xffe08a;
        break;
    }

    if (this.flashMs > 0) {
      this.flashMs = Math.max(0, this.flashMs - dtMs);
      fillAlpha = 1;
    }

    this.setFillStyle(state === 'grace' ? 0xffe08a : style.color, fillAlpha);
    this.setStrokeStyle(2, state === 'off' ? style.color : 0xffffff, state === 'off' ? 0.7 : 0.8);

    if (text !== this.lastText) {
      this.lastText = text;
      this.label.setText(text);
    }
    this.label.setColor(textColor);

    const fraction = network.fraction(this.bridgeId);
    this.bar.setVisible(state === 'on' || state === 'warning');
    this.bar.setFillStyle(barColor);
    this.bar.width = this.fullWidth * fraction;
  }
}

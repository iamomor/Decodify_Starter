import Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import type { SignalNetwork } from '@/systems/SignalNetwork';
import type { GameScene } from '@/scenes/GameScene';

export interface SignalRelayOptions {
  channel: string;
  duration?: number;
  range?: number;
  warnMs?: number;
}

const PULSE_MS = 450;

/**
 * A relay pylon. It owns no rules: `SignalNetwork` decides what pressing E
 * does, this class only draws the pylon, its channel tag and the pulse ring.
 */
export class SignalRelay extends Phaser.GameObjects.Container {
  readonly channel: string;
  readonly relayId: string;

  private orb: Phaser.GameObjects.Arc;
  private ring: Phaser.GameObjects.Arc;
  private tag: Phaser.GameObjects.Text;
  private zone: Phaser.GameObjects.Arc;
  private lastTag = '';
  private flashMs = 0;
  private range: number;

  constructor(scene: GameScene, x: number, y: number, options: SignalRelayOptions) {
    super(scene, x, y);
    this.channel = options.channel;
    this.relayId = scene.signals.registerRelay(this, { ...options, x, y });

    const style = scene.signals.network.channelStyle(this.channel);
    this.range = scene.signals.network.rangeOf(this.relayId);

    // The activation range, always faintly visible so the player can see where E works.
    this.zone = scene.add.circle(0, 0, this.range).setStrokeStyle(1, style.color, 0.3);
    this.zone.setFillStyle(style.color, 0.05);

    const base = scene.add.rectangle(0, 4, 16, 26, 0x2b3548).setStrokeStyle(2, style.color, 0.9);
    this.orb = scene.add.circle(0, -12, 8, 0x39435a).setStrokeStyle(2, 0xffffff, 0.8);
    this.ring = scene.add.circle(0, -12, 12).setStrokeStyle(3, style.color, 1).setVisible(false);
    this.ring.setFillStyle(0, 0);
    this.tag = scene.add
      .text(0, -26, `${style.symbol} ${style.label}`, {
        fontFamily: GAME.MONO,
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#0b1220',
        strokeThickness: 3,
      })
      .setOrigin(0.5, 1);

    this.add([this.zone, this.ring, base, this.orb, this.tag]);
    this.setDepth(DEPTH.items);
    scene.add.existing(this);
  }

  pulse(): void {
    this.flashMs = PULSE_MS;
  }

  /** `inRange`: this is the relay E would use right now. */
  render(network: SignalNetwork, dtMs: number, inRange = false): void {
    const style = network.channelStyle(this.channel);
    const status = network.channelStatus(this.channel);
    const active = status.state !== 'off';
    this.orb.setFillStyle(status.state === 'warning' ? 0xff6b6b : active ? style.color : 0x39435a);

    this.zone.setStrokeStyle(inRange ? 2 : 1, style.color, inRange ? 0.9 : 0.3);
    this.zone.setFillStyle(style.color, inRange ? 0.16 : 0.05);

    // Countdown on the relay too: the bridge may be off-screen.
    let text = `${style.symbol} ${style.label}`;
    if (status.state === 'on' || status.state === 'warning') {
      text += `  ${Math.ceil(status.remainingMs / 1000)}s`;
    } else if (status.state === 'grace') {
      text += '  !';
    }
    if (text !== this.lastTag) {
      this.lastTag = text;
      this.tag.setText(text);
    }
    this.tag.setColor(status.state === 'warning' ? '#ff8a8a' : '#ffffff');

    if (this.flashMs > 0) {
      this.flashMs = Math.max(0, this.flashMs - dtMs);
      const t = 1 - this.flashMs / PULSE_MS;
      this.ring.setVisible(this.flashMs > 0);
      this.ring.setRadius(12 + t * (this.range - 12));
      this.ring.setStrokeStyle(3, style.color, 1 - t);
    } else {
      this.ring.setVisible(false);
    }
  }
}

import Phaser from 'phaser';
import { DEPTH, GAME } from '@/config/game';
import { bus } from '@/core/EventBus';
import { audio } from '@/systems/Audio';
import { SignalNetwork, type BridgeState, type RelayOptions } from '@/systems/SignalNetwork';
import type { ChannelInfo } from '../guide/guide';
import type { SignalBridge } from '@/entities/SignalBridge';
import type { SignalRelay } from '@/entities/SignalRelay';
import type { Player } from '@/entities/Player';
import type { GameScene } from '@/scenes/GameScene';

/**
 * Glue between the pure `SignalNetwork` and the Phaser scene: owns the E key,
 * the prompt, and the per-frame sync of bridge visuals and collision.
 *
 * Timing uses the `delta` the scene passes to `update()` — no Phaser timers or
 * tweens — so pausing the scene freezes every bridge, and shutdown has nothing
 * pending to cancel except the key listener, which `destroy()` removes.
 */
export class SignalSystem {
  readonly network = new SignalNetwork();
  readonly bridgeGroup: Phaser.Physics.Arcade.StaticGroup;

  private relays = new Map<string, SignalRelay>();
  private bridges = new Map<string, SignalBridge>();
  private prompt: Phaser.GameObjects.Text;
  private pressed = false;
  private lastStates = new Map<string, BridgeState>();

  constructor(private scene: GameScene) {
    this.bridgeGroup = scene.physics.add.staticGroup();
    this.prompt = scene.add
      .text(0, 0, '[E] Pulse', {
        fontFamily: GAME.MONO,
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#ffffff',
        backgroundColor: '#0b1220dd',
        padding: { x: 6, y: 3 },
      })
      .setOrigin(0.5, 1)
      .setDepth(DEPTH.effects)
      .setVisible(false);

    scene.input.keyboard?.on('keydown-E', this.onKey);
  }

  registerRelay(relay: SignalRelay, options: RelayOptions): string {
    const id = this.network.addRelay(options);
    this.relays.set(id, relay);
    return id;
  }

  registerBridge(bridge: SignalBridge, channel: string): string {
    const id = this.network.addBridge(channel);
    this.bridges.set(id, bridge);
    return id;
  }

  /** Call once per frame while gameplay is running (not while paused/dying). */
  update(deltaMs: number, player: Player): void {
    const dt = Math.min(Math.max(deltaMs, 0), 100);

    const target = this.network.nearestRelay(player.x, player.y);
    if (this.pressed && target) this.activate(target.id);
    else if (this.pressed) this.deny();
    this.pressed = false;

    this.network.update(dt, (bridgeId) => this.bridges.get(bridgeId)?.isOccupiedBy(player) ?? false);
    this.announceChanges();

    for (const [id, relay] of this.relays) relay.render(this.network, dt, id === target?.id);
    for (const bridge of this.bridges.values()) bridge.render(this.network, dt);

    const relay = target ? this.relays.get(target.id) : undefined;
    this.prompt.setVisible(Boolean(relay));
    if (relay) this.prompt.setPosition(relay.x, relay.y - 52);
  }

  /** Bounded state for the Signal Guide. */
  snapshot(player: Player): { nearRelay: boolean; channels: ChannelInfo[] } {
    const channels = new Map<string, ChannelInfo>();
    for (const relay of this.relays.values()) {
      if (channels.has(relay.channel)) continue;
      const status = this.network.channelStatus(relay.channel);
      channels.set(relay.channel, {
        channel: relay.channel,
        state: status.state,
        seconds: Math.ceil(status.remainingMs / 1000),
      });
    }
    return {
      nearRelay: this.network.nearestRelay(player.x, player.y) !== null,
      channels: [...channels.values()],
    };
  }

  /** Sound cues for a bridge about to vanish, and for one that just did. */
  private announceChanges(): void {
    for (const id of this.bridges.keys()) {
      const state = this.network.state(id);
      const before = this.lastStates.get(id) ?? 'off';
      if (state === before) continue;
      this.lastStates.set(id, state);
      if (state === 'warning' && before === 'on') audio.play('warn');
      else if (state === 'off') audio.play('expire');
    }
  }

  /** E with no relay in reach: say why instead of staying silent. */
  private deny(): void {
    if (this.relays.size === 0) return;
    audio.play('deny');
    bus.emit('toast', { text: "No relay in range. Step inside a relay's glowing circle, then press E." });
  }

  destroy(): void {
    this.scene.input.keyboard?.off('keydown-E', this.onKey);
    this.pressed = false;
    this.relays.clear();
    this.bridges.clear();
    this.prompt.destroy();
  }

  private onKey = (event: KeyboardEvent): void => {
    // A key pressed while paused must not fire when the game resumes.
    if (event.repeat || this.scene.scene.isPaused()) return;
    this.pressed = true;
  };

  private activate(relayId: string): void {
    const bridgeIds = this.network.activate(relayId);
    const relay = this.relays.get(relayId);
    relay?.pulse();
    audio.play('pulse');
    for (const id of bridgeIds) this.bridges.get(id)?.pulse();

    if (relay) {
      const style = this.network.channelStyle(relay.channel);
      const seconds = (this.network.remainingMs(bridgeIds[0] ?? '') / 1000).toFixed(0);
      bus.emit('toast', { text: `${style.symbol} Channel ${style.label} energized for ${seconds}s` });
      this.scene.burst(relay.x, relay.y - 12, style.color, 8);
    }
  }
}

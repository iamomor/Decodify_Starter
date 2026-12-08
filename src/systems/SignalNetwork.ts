/**
 * Signal Pulse: the rules, with no Phaser in sight.
 *
 * Relays and bridges are linked by a `channel` string from level data. Pressing
 * E near a relay energizes every bridge on its channel for `duration` ms. The
 * scene feeds this class elapsed time (so pausing the scene freezes it) and an
 * "is the player standing on bridge X?" question (for the grace state).
 *
 * Bridge states:
 *   off      no collision, ghost outline
 *   on       solid, plenty of time
 *   warning  solid, last `warnMs` ms
 *   grace    timer hit zero but the player is still on it: stays solid until
 *            they leave, then closes
 */

export const SIGNAL_DEFAULTS = {
  /** How long a bridge stays energized, ms. */
  duration: 6000,
  /** Expiration warning window, ms. */
  warnMs: 1500,
  /** How close the player must be to a relay to use it, px. */
  range: 96,
} as const;

/** Colour + symbol per channel, so the link is never colour-only. */
export const CHANNEL_STYLES = [
  { color: 0x3ddcff, symbol: '▲' },
  { color: 0xffb454, symbol: '●' },
  { color: 0xff6b9a, symbol: '■' },
  { color: 0xa78bff, symbol: '◆' },
] as const;

export type BridgeState = 'off' | 'on' | 'warning' | 'grace';

export interface RelayOptions {
  channel: string;
  /** Pixel position (relay centre). */
  x: number;
  y: number;
  duration?: number;
  range?: number;
  warnMs?: number;
}

interface Relay {
  id: string;
  channel: string;
  x: number;
  y: number;
  duration: number;
  range: number;
  warnMs: number;
}

interface Bridge {
  id: string;
  channel: string;
  remaining: number;
  total: number;
  warnMs: number;
  state: BridgeState;
}

/** A finite positive number, or the fallback. Level JSON is untrusted. */
function positive(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

export class SignalNetwork {
  private relays: Relay[] = [];
  private bridges = new Map<string, Bridge>();
  private channels: string[] = [];
  private nextId = 0;

  /** Returns the new relay id. */
  addRelay(options: RelayOptions): string {
    const id = `relay-${this.nextId++}`;
    this.touchChannel(options.channel);
    this.relays.push({
      id,
      channel: options.channel,
      x: options.x,
      y: options.y,
      duration: positive(options.duration, SIGNAL_DEFAULTS.duration),
      range: positive(options.range, SIGNAL_DEFAULTS.range),
      warnMs: positive(options.warnMs, SIGNAL_DEFAULTS.warnMs),
    });
    return id;
  }

  /** Returns the new bridge id. */
  addBridge(channel: string): string {
    const id = `bridge-${this.nextId++}`;
    this.touchChannel(channel);
    this.bridges.set(id, { id, channel, remaining: 0, total: 0, warnMs: 0, state: 'off' });
    return id;
  }

  /** The effective activation range of a relay (after defaults), px. */
  rangeOf(relayId: string): number {
    return this.relays.find((r) => r.id === relayId)?.range ?? SIGNAL_DEFAULTS.range;
  }

  hasBridges(channel: string): boolean {
    for (const bridge of this.bridges.values()) if (bridge.channel === channel) return true;
    return false;
  }

  /**
   * The one relay a press of E would use: the closest relay inside its own
   * range that actually has a bridge on its channel. Ties go to the relay
   * placed first in the level.
   */
  nearestRelay(x: number, y: number): { id: string; channel: string; x: number; y: number } | null {
    let best: Relay | null = null;
    let bestDistance = Infinity;
    for (const relay of this.relays) {
      if (!this.hasBridges(relay.channel)) continue;
      const distance = Math.hypot(relay.x - x, relay.y - y);
      if (distance <= relay.range && distance < bestDistance) {
        best = relay;
        bestDistance = distance;
      }
    }
    return best;
  }

  /**
   * Energize the relay's channel. Reactivating always resets the timer to the
   * relay's full duration (never adds to it). Returns the bridges affected.
   */
  activate(relayId: string): string[] {
    const relay = this.relays.find((r) => r.id === relayId);
    if (!relay) return [];

    const hit: string[] = [];
    for (const bridge of this.bridges.values()) {
      if (bridge.channel !== relay.channel) continue;
      bridge.remaining = relay.duration;
      bridge.total = relay.duration;
      bridge.warnMs = relay.warnMs;
      bridge.state = bridge.remaining <= bridge.warnMs ? 'warning' : 'on';
      hit.push(bridge.id);
    }
    return hit;
  }

  /**
   * Advance time. `isOccupied(bridgeId)` is only asked once a timer has run
   * out, to decide between `grace` and `off`.
   */
  update(dtMs: number, isOccupied: (bridgeId: string) => boolean): void {
    const step = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
    for (const bridge of this.bridges.values()) {
      if (bridge.state === 'off') continue;
      bridge.remaining = Math.max(0, bridge.remaining - step);
      if (bridge.remaining > 0) {
        bridge.state = bridge.remaining <= bridge.warnMs ? 'warning' : 'on';
      } else {
        bridge.state = isOccupied(bridge.id) ? 'grace' : 'off';
      }
    }
  }

  state(bridgeId: string): BridgeState {
    return this.bridges.get(bridgeId)?.state ?? 'off';
  }

  /** Collision should exist exactly when this is true. */
  isSolid(bridgeId: string): boolean {
    return this.state(bridgeId) !== 'off';
  }

  remainingMs(bridgeId: string): number {
    return this.bridges.get(bridgeId)?.remaining ?? 0;
  }

  /** 0..1 of the energized time still left (0 when off or in grace). */
  fraction(bridgeId: string): number {
    const bridge = this.bridges.get(bridgeId);
    return bridge && bridge.total > 0 ? bridge.remaining / bridge.total : 0;
  }

  isChannelActive(channel: string): boolean {
    for (const bridge of this.bridges.values()) {
      if (bridge.channel === channel && bridge.state !== 'off') return true;
    }
    return false;
  }

  /** What a relay should show: its channel's most-energized bridge. */
  channelStatus(channel: string): { state: BridgeState; remainingMs: number } {
    let best = { state: 'off' as BridgeState, remainingMs: 0 };
    for (const bridge of this.bridges.values()) {
      if (bridge.channel !== channel || bridge.state === 'off') continue;
      if (best.state === 'off' || bridge.remaining > best.remainingMs) {
        best = { state: bridge.state, remainingMs: bridge.remaining };
      }
    }
    return best;
  }

  channelStyle(channel: string): { color: number; symbol: string; label: string } {
    const index = Math.max(0, this.channels.indexOf(channel));
    const style = CHANNEL_STYLES[index % CHANNEL_STYLES.length];
    return { color: style.color, symbol: style.symbol, label: channel };
  }

  /** Back to the initial state: every bridge off. Relays and links are kept. */
  reset(): void {
    for (const bridge of this.bridges.values()) {
      bridge.remaining = 0;
      bridge.total = 0;
      bridge.state = 'off';
    }
  }

  private touchChannel(channel: string): void {
    if (!this.channels.includes(channel)) this.channels.push(channel);
  }
}

import { describe, expect, it } from 'vitest';
import { SIGNAL_DEFAULTS, SignalNetwork } from '@/systems/SignalNetwork';
import { validateLevel } from '@/utils/validateLevel';

const never = () => false;
const always = () => true;

function build() {
  const net = new SignalNetwork();
  const relayA = net.addRelay({ channel: 'A', x: 100, y: 100, duration: 3000, warnMs: 1000 });
  const relayB = net.addRelay({ channel: 'B', x: 160, y: 100 });
  const bridgeA = net.addBridge('A');
  const bridgeA2 = net.addBridge('A');
  const bridgeB = net.addBridge('B');
  return { net, relayA, relayB, bridgeA, bridgeA2, bridgeB };
}

describe('channel matching', () => {
  it('energizes only bridges on the relay channel', () => {
    const { net, relayA, bridgeA, bridgeA2, bridgeB } = build();
    expect(net.activate(relayA).sort()).toEqual([bridgeA, bridgeA2].sort());
    expect(net.state(bridgeA)).toBe('on');
    expect(net.state(bridgeA2)).toBe('on');
    expect(net.state(bridgeB)).toBe('off');
  });

  it('gives each channel its own colour and symbol', () => {
    const { net } = build();
    const a = net.channelStyle('A');
    const b = net.channelStyle('B');
    expect(a.symbol).not.toBe(b.symbol);
    expect(a.color).not.toBe(b.color);
    expect(a.label).toBe('A');
  });

  it('picks the nearest relay in range, not just any', () => {
    const { net, relayA, relayB } = build();
    expect(net.nearestRelay(110, 100)?.id).toBe(relayA);
    expect(net.nearestRelay(150, 100)?.id).toBe(relayB);
  });

  it('ignores relays out of range and relays with no bridge', () => {
    const { net } = build();
    expect(net.nearestRelay(100 + SIGNAL_DEFAULTS.range + 200, 100)).toBeNull();

    net.addRelay({ channel: 'orphan', x: 500, y: 100 });
    expect(net.nearestRelay(500, 100)).toBeNull();
  });

  it('honours a per-relay range and breaks ties by placement order', () => {
    const net = new SignalNetwork();
    const first = net.addRelay({ channel: 'A', x: 0, y: 0, range: 40 });
    net.addRelay({ channel: 'A', x: 40, y: 0, range: 40 });
    net.addBridge('A');
    expect(net.nearestRelay(20, 0)?.id).toBe(first);
    expect(net.nearestRelay(0, 50)).toBeNull();
  });
});

describe('activation and expiry', () => {
  it('counts down, warns, then closes', () => {
    const { net, relayA, bridgeA } = build();
    net.activate(relayA);
    net.update(1500, never);
    expect(net.state(bridgeA)).toBe('on');
    expect(net.remainingMs(bridgeA)).toBe(1500);

    net.update(600, never);
    expect(net.state(bridgeA)).toBe('warning');
    expect(net.isSolid(bridgeA)).toBe(true);

    net.update(900, never);
    expect(net.state(bridgeA)).toBe('off');
    expect(net.isSolid(bridgeA)).toBe(false);
  });

  it('keeps collision in grace while occupied, closes once the player leaves', () => {
    const { net, relayA, bridgeA } = build();
    net.activate(relayA);
    net.update(5000, always);
    expect(net.state(bridgeA)).toBe('grace');
    expect(net.isSolid(bridgeA)).toBe(true);

    net.update(1000, always);
    expect(net.state(bridgeA)).toBe('grace');

    net.update(16, never);
    expect(net.state(bridgeA)).toBe('off');
    expect(net.isSolid(bridgeA)).toBe(false);
  });

  it('reactivation resets to the full duration instead of adding', () => {
    const { net, relayA, bridgeA } = build();
    net.activate(relayA);
    net.update(2500, never);
    expect(net.state(bridgeA)).toBe('warning');

    net.activate(relayA);
    expect(net.remainingMs(bridgeA)).toBe(3000);
    expect(net.state(bridgeA)).toBe('on');
  });

  it('reactivating during grace restores a normal timer', () => {
    const { net, relayA, bridgeA } = build();
    net.activate(relayA);
    net.update(3500, always);
    expect(net.state(bridgeA)).toBe('grace');

    net.activate(relayA);
    expect(net.state(bridgeA)).toBe('on');
    net.update(3000, never);
    expect(net.state(bridgeA)).toBe('off');
  });

  it('a zero or invalid time step changes nothing (a paused scene sends none)', () => {
    const { net, relayA, bridgeA } = build();
    net.activate(relayA);
    net.update(0, never);
    net.update(-50, never);
    net.update(Number.NaN, never);
    expect(net.remainingMs(bridgeA)).toBe(3000);
  });

  it('falls back to defaults for bad level data', () => {
    const net = new SignalNetwork();
    const id = net.addRelay({ channel: 'A', x: 0, y: 0, duration: -5, range: Number.NaN });
    const bridge = net.addBridge('A');
    net.activate(id);
    expect(net.remainingMs(bridge)).toBe(SIGNAL_DEFAULTS.duration);
    expect(net.nearestRelay(SIGNAL_DEFAULTS.range, 0)?.id).toBe(id);
  });
});

describe('reset', () => {
  it('turns every bridge off but keeps the links', () => {
    const { net, relayA, bridgeA, bridgeB } = build();
    net.activate(relayA);
    net.update(100, never);
    net.reset();

    expect(net.state(bridgeA)).toBe('off');
    expect(net.remainingMs(bridgeA)).toBe(0);
    expect(net.isChannelActive('A')).toBe(false);
    expect(net.state(bridgeB)).toBe('off');

    expect(net.nearestRelay(100, 100)?.id).toBe(relayA);
    net.activate(relayA);
    expect(net.state(bridgeA)).toBe('on');
  });
});

describe('level validation of signal objects', () => {
  const base = {
    id: 't',
    world: 1,
    name: 'T',
    playerStart: { x: 1, y: 1 },
    legend: { '#': 'solid' },
    map: ['....', '....', '####'],
  };

  it('requires a channel on relays and bridges', () => {
    const { errors } = validateLevel({
      ...base,
      objects: [
        { type: 'goal', x: 3, y: 1 },
        { type: 'signal.relay', x: 1, y: 1 },
        { type: 'signal.bridge', x: 2, y: 1, channel: '' },
      ],
    });
    expect(errors.filter((e) => e.includes('channel'))).toHaveLength(2);
  });

  it('warns about a relay with no bridge on its channel', () => {
    const { errors, warnings } = validateLevel({
      ...base,
      objects: [
        { type: 'goal', x: 3, y: 1 },
        { type: 'signal.relay', x: 1, y: 1, channel: 'A' },
        { type: 'signal.bridge', x: 2, y: 1, channel: 'B' },
      ],
    });
    expect(errors).toEqual([]);
    expect(warnings.filter((w) => w.includes('channel'))).toHaveLength(2);
  });
});

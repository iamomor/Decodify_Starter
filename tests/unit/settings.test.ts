import { describe, expect, it } from 'vitest';
import { Settings } from '@/systems/Settings';
import { audio } from '@/systems/Audio';
import { SignalNetwork } from '@/systems/SignalNetwork';

function memory(initial?: string) {
  const map = new Map<string, string>();
  if (initial !== undefined) map.set('decodify.settings.v1', initial);
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

describe('Settings', () => {
  it('starts with sound on and full effects', () => {
    const s = new Settings(memory());
    expect([s.muted, s.reducedFx]).toEqual([false, false]);
  });

  it('toggles and persists', () => {
    const store = memory();
    const s = new Settings(store);
    expect(s.toggleMute()).toBe(true);
    expect(s.toggleReducedFx()).toBe(true);
    const again = new Settings(store);
    expect([again.muted, again.reducedFx]).toEqual([true, true]);
    expect(again.describe()).toContain('sound: OFF');
    expect(again.describe()).toContain('effects: REDUCED');
  });

  it('survives corrupt or missing storage', () => {
    expect(new Settings(memory('{not json')).muted).toBe(false);
    expect(new Settings(memory('{"muted":"yes"}')).muted).toBe(false);
    expect(new Settings(null).toggleMute()).toBe(true);
  });
});

describe('Audio without a browser', () => {
  it('is silent and never throws', () => {
    expect(audio.ready).toBe(false);
    expect(() => audio.play('jump')).not.toThrow();
  });
});

describe('SignalNetwork.channelStatus', () => {
  it('reports the most energized bridge of a channel', () => {
    const net = new SignalNetwork();
    const relay = net.addRelay({ channel: 'A', x: 0, y: 0, duration: 4000, warnMs: 1000 });
    net.addBridge('A');
    expect(net.channelStatus('A')).toEqual({ state: 'off', remainingMs: 0 });
    net.activate(relay);
    expect(net.channelStatus('A')).toEqual({ state: 'on', remainingMs: 4000 });
    net.update(3200, () => false);
    expect(net.channelStatus('A').state).toBe('warning');
    expect(net.channelStatus('B').state).toBe('off');
  });
});

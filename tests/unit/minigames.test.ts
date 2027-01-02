import { describe, expect, it } from 'vitest';
import { SoundTrail } from '../../src/khadok/SoundTrail';
import { StreetRhythm } from '../../src/khadok/streetState';
import en from '../../src/khadok/locales/en.json';
import bn from '../../src/khadok/locales/bn.json';

describe('Step 7 nostalgic mini-games', () => {
  it('kanamachhi locks choices while Saiful taps, then accepts the touch-back', () => {
    const trail = new SoundTrail(new StreetRhythm());
    trail.start();
    trail.listen();
    expect(trail.phase).toBe('listening');
    expect(trail.choose('tin')).toBe('ignored');
    trail.beginInput();
    expect(trail.choose('bell')).toBe('wrong');
    expect(trail.choose('tin')).toBe('practice');
  });
  it('mini-game copy exists in both locales with parity', () => {
    for (const key of ['kanamachhiChant','kanamachhiListen','ekkaWatch','ekkaYourTurn','ekkaWrong','ekkaAnswer'] as const) {
      expect(en[key].length).toBeGreaterThan(3);
      expect(bn[key].length).toBeGreaterThan(3);
    }
    expect(Object.keys(en).length).toBe(Object.keys(bn).length);
    expect(bn.kanamachhiChant).toContain('কানামাছি ভোঁ ভোঁ');
    expect(bn.quizHost).toContain('এক্কা-দোক্কা');
  });
});

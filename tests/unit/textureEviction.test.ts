import { describe, expect, it } from 'vitest';
import { evictableKeys } from '@/khadok/textureEviction';

describe('evictableKeys', () => {
  it('selects only chapter-private prefixes, never shared cast textures', () => {
    const keys = [
      'runner.plate.0',
      'boli.cat',
      'cox.walk',
      'cinema.smoke',
      'khadok.cast.mimo',
      'khadok.market',
      '__DEFAULT',
    ];
    expect(evictableKeys(keys, ['runner.', 'boli.', 'cox.', 'cinema.'])).toEqual([
      'runner.plate.0',
      'boli.cat',
      'cox.walk',
      'cinema.smoke',
    ]);
  });
});

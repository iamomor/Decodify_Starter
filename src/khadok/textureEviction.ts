import type Phaser from 'phaser';

/**
 * Decoded textures used to accumulate chapter over chapter (nothing ever
 * called textures.remove), which risks tab reloads on low-RAM phones.
 * Chapter-private textures are evicted on scene shutdown; every preload
 * already guards with textures.exists(), so re-entering a chapter simply
 * reloads what it needs. Shared cast/market textures are never evicted.
 */
export function evictableKeys(keys: string[], prefixes: string[]): string[] {
  return keys.filter((key) => prefixes.some((prefix) => key.startsWith(prefix)));
}

export function evictTextures(scene: Phaser.Scene, prefixes: string[]): void {
  for (const key of evictableKeys(scene.textures.getTextureKeys(), prefixes)) {
    // __DEFAULT/__MISSING are Phaser internals; prefixes never match them,
    // but stay explicit so a future prefix cannot remove them.
    if (key.startsWith('__')) continue;
    scene.textures.remove(key);
  }
}

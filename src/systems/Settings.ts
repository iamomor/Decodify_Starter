import { bus } from '@/core/EventBus';
import { SETTINGS_KEY } from '@/config/game';
import type { StorageLike } from '@/systems/SaveManager';

export interface SettingsData {
  /** Sound effects off. Toggled with M. */
  muted: boolean;
  /** No particles, camera shake or screen flash. Toggled with V. */
  reducedFx: boolean;
}

function detectStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' && typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/** Honour the OS "reduce motion" preference until the player chooses. */
function prefersReducedMotion(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/**
 * Player preferences: sound and effect strength. Stored apart from the save
 * file so "R resets saved progress" never changes accessibility choices.
 */
export class Settings {
  private data: SettingsData;

  constructor(private storage: StorageLike | null = detectStorage()) {
    this.data = this.load();
  }

  private load(): SettingsData {
    const fallback = { muted: false, reducedFx: prefersReducedMotion() };
    try {
      const raw = this.storage?.getItem(SETTINGS_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw) as Partial<SettingsData>;
      return {
        muted: typeof parsed.muted === 'boolean' ? parsed.muted : fallback.muted,
        reducedFx: typeof parsed.reducedFx === 'boolean' ? parsed.reducedFx : fallback.reducedFx,
      };
    } catch {
      return fallback;
    }
  }

  get muted(): boolean {
    return this.data.muted;
  }

  get reducedFx(): boolean {
    return this.data.reducedFx;
  }

  toggleMute(): boolean {
    return this.set({ muted: !this.data.muted }).muted;
  }

  toggleReducedFx(): boolean {
    return this.set({ reducedFx: !this.data.reducedFx }).reducedFx;
  }

  /** One-line status for menus, e.g. `M sound: ON   V effects: FULL`. */
  describe(): string {
    return `M  sound: ${this.muted ? 'OFF' : 'ON'}     V  effects: ${this.reducedFx ? 'REDUCED' : 'FULL'}`;
  }

  private set(patch: Partial<SettingsData>): SettingsData {
    this.data = { ...this.data, ...patch };
    try {
      this.storage?.setItem(SETTINGS_KEY, JSON.stringify(this.data));
    } catch {
      // Private mode: the choice lasts for this session only.
    }
    bus.emit('settings:changed', { ...this.data });
    return this.data;
  }
}

export const settings = new Settings();

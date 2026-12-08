import { settings } from '@/systems/Settings';

/**
 * Original synthesized sound effects. No audio files, so nothing to license.
 *
 * - The AudioContext is created only after a key press or click (browser
 *   autoplay rules), never at load.
 * - Everything is wrapped so a missing or blocked AudioContext is silent and
 *   never affects gameplay.
 * - M mutes, V toggles reduced effects. Both listeners are registered once.
 */

export type Sfx =
  | 'jump'
  | 'coin'
  | 'stomp'
  | 'hurt'
  | 'spring'
  | 'pulse'
  | 'warn'
  | 'expire'
  | 'deny'
  | 'death'
  | 'win'
  | 'ui';

interface Note {
  /** Start frequency, Hz. */
  f: number;
  /** End frequency; glides from `f` when set. */
  to?: number;
  /** Seconds. */
  d: number;
  /** Delay before the note starts, seconds. */
  at?: number;
  type?: OscillatorType;
  v?: number;
}

const SFX: Record<Sfx, Note[]> = {
  jump: [{ f: 300, to: 560, d: 0.12, type: 'triangle', v: 0.5 }],
  coin: [
    { f: 880, d: 0.06, type: 'square', v: 0.4 },
    { f: 1320, d: 0.12, at: 0.06, type: 'square', v: 0.4 },
  ],
  stomp: [{ f: 240, to: 110, d: 0.1, type: 'square', v: 0.5 }],
  hurt: [{ f: 320, to: 120, d: 0.22, type: 'sawtooth', v: 0.5 }],
  spring: [{ f: 220, to: 880, d: 0.22, type: 'sine', v: 0.6 }],
  pulse: [
    { f: 440, to: 880, d: 0.18, type: 'sine', v: 0.6 },
    { f: 660, to: 1320, d: 0.22, at: 0.08, type: 'sine', v: 0.45 },
  ],
  warn: [
    { f: 660, d: 0.05, type: 'square', v: 0.35 },
    { f: 660, d: 0.05, at: 0.11, type: 'square', v: 0.35 },
  ],
  expire: [{ f: 330, to: 150, d: 0.2, type: 'triangle', v: 0.5 }],
  deny: [{ f: 150, d: 0.09, type: 'square', v: 0.35 }],
  death: [{ f: 420, to: 60, d: 0.5, type: 'sawtooth', v: 0.5 }],
  win: [
    { f: 523, d: 0.14, type: 'sine', v: 0.6 },
    { f: 659, d: 0.14, at: 0.12, type: 'sine', v: 0.6 },
    { f: 784, d: 0.14, at: 0.24, type: 'sine', v: 0.6 },
    { f: 1047, d: 0.3, at: 0.36, type: 'sine', v: 0.6 },
  ],
  ui: [{ f: 600, d: 0.04, type: 'square', v: 0.2 }],
};

const MASTER = 0.18;
/** The same effect never retriggers inside this window, in ms. */
const MIN_GAP_MS = 60;

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private failed = false;
  private last = new Map<Sfx, number>();

  constructor() {
    if (typeof window === 'undefined') return;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('pointerdown', this.unlock);
  }

  /** True once a context exists and is running. */
  get ready(): boolean {
    return this.ctx?.state === 'running';
  }

  play(name: Sfx): void {
    if (settings.muted || this.failed) return;
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || ctx.state !== 'running') return;

    const now = performance.now();
    if (now - (this.last.get(name) ?? -Infinity) < MIN_GAP_MS) return;
    this.last.set(name, now);

    try {
      for (const note of SFX[name]) this.note(ctx, master, note);
    } catch {
      this.failed = true;
    }
  }

  private note(ctx: AudioContext, out: AudioNode, note: Note): void {
    const start = ctx.currentTime + (note.at ?? 0);
    const end = start + note.d;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = note.type ?? 'square';
    osc.frequency.setValueAtTime(note.f, start);
    if (note.to) osc.frequency.exponentialRampToValueAtTime(note.to, end);

    // Short attack and a decay to silence: no clicks.
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(note.v ?? 0.5, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);

    osc.connect(gain).connect(out);
    osc.start(start);
    osc.stop(end + 0.02);
  }

  /** Create or resume the context. Only ever called from a user gesture. */
  private unlock = (): void => {
    if (this.failed) return;
    try {
      if (!this.ctx) {
        const Ctor =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) {
          this.failed = true;
          return;
        }
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.master.gain.value = MASTER;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined);
    } catch {
      this.failed = true;
    }
  };

  private onKeyDown = (event: KeyboardEvent): void => {
    this.unlock();
    if (event.repeat) return;
    if (event.code === 'KeyM') settings.toggleMute();
    else if (event.code === 'KeyV') settings.toggleReducedFx();
  };
}

export const audio = new AudioEngine();

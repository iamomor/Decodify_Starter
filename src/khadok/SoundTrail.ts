import { StreetRhythm } from './streetState';

export const trailSounds = ['tin', 'bell', 'bowl'] as const;
export type TrailSound = (typeof trailSounds)[number];
/** An explicit-action puzzle: no timers, audio recognition or animation gates. */
export class SoundTrail {
  practice: boolean;
  phase: 'ready' | 'listening' | 'input' | 'success' = 'ready';
  feedback: 'intro' | 'wrong' | 'right' | 'practice' | 'round' = 'intro';
  constructor(readonly progress: StreetRhythm) {
    this.practice = progress.round === 0 && progress.hits === 0;
  }
  get sequence(): readonly TrailSound[] {
    if (this.practice) return ['tin'];
    const patterns: readonly (readonly TrailSound[])[] = [
      ['tin', 'bell', 'bowl'],
      ['bowl', 'tin', 'bell', 'tin'],
      ['bell', 'bowl', 'tin', 'bowl', 'bell'],
    ];
    return patterns[Math.min(this.progress.round, 2)].slice(0, this.progress.target);
  }
  get index(): number { return this.practice ? 0 : this.progress.hits; }
  get expected(): TrailSound | undefined { return this.sequence[this.index]; }
  start(): void { if (this.phase === 'ready') this.phase = 'input'; }
  /** Kanamachhi: Saiful taps first; choices stay locked until playback ends. */
  listen(): void { if (this.phase === 'input') this.phase = 'listening'; }
  beginInput(): void { if (this.phase === 'listening') this.phase = 'input'; }
  next(): void {
    if (this.phase !== 'success' || this.progress.complete) return;
    this.phase = 'input';
    this.feedback = 'intro';
  }
  choose(sound: TrailSound): 'ignored' | 'wrong' | 'practice' | 'hit' | 'round' | 'complete' {
    if (this.phase !== 'input' || this.progress.complete) return 'ignored';
    if (sound !== this.expected) {
      if (!this.practice) this.progress.misses++;
      this.feedback = 'wrong';
      return 'wrong';
    }
    if (this.practice) {
      this.practice = false;
      this.phase = 'success';
      this.feedback = 'practice';
      return 'practice';
    }
    const round = this.progress.round;
    this.progress.tap(true); // Retain the established checkpoint schema, never its timing gate.
    this.feedback = 'right';
    if (this.progress.complete) return 'complete';
    if (round !== this.progress.round) {
      this.phase = 'success';
      this.feedback = 'round';
      return 'round';
    }
    return 'hit';
  }
}

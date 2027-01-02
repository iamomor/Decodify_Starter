/**
 * Smart objective chip guidance (Step 6). Pure policy: scenes report
 * player/target positions; this decides direction, distance, fade and
 * hint escalation. Exploration preserved: chip fades while exploring,
 * arrow pulses only after 30s without meaningful progress, ghost
 * trail only after 60s. Progress (objective change, closing distance,
 * explicit note) resets timers. Unknown target = no arrow (fallback).
 */
export const CHIP_FADE_MS = 6000;
export const HINT_PULSE_MS = 30000;
export const HINT_TRAIL_MS = 60000;
export const CLOSE_PX = 90;
const PROGRESS_PX = 60;

export type ChipHint = 'none' | 'pulse' | 'trail';
export interface Guidance {
  arrow: string; // '' when close/unknown
  distanceM: number; // 0 when close/unknown
  faded: boolean;
  hint: ChipHint;
}

export class SmartChip {
  private objectiveAt = 0;
  private lastProgressAt = 0;
  private bestDistance = Infinity;
  private started = false;

  objectiveChanged(now: number): void {
    this.objectiveAt = now;
    this.lastProgressAt = now;
    this.bestDistance = Infinity;
    this.started = true;
  }
  noteProgress(now: number): void {
    this.lastProgressAt = now;
    this.objectiveAt = now;
  }
  update(now: number, player?: {x:number;y:number}, target?: {x:number;y:number}): Guidance {
    if (!this.started) this.objectiveChanged(now);
    let arrow = '', distanceM = 0;
    if (player && target) {
      const dx = target.x - player.x, dy = target.y - player.y;
      const dist = Math.hypot(dx, dy);
      if (this.bestDistance === Infinity) this.bestDistance = dist;
      else if (dist < this.bestDistance - PROGRESS_PX) {
        this.bestDistance = dist;
        this.lastProgressAt = now;
      } else if (dist < this.bestDistance) this.bestDistance = dist;
      if (dist > CLOSE_PX) {
        arrow = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? '→' : '←') : (dy > 0 ? '↓' : '↑');
        distanceM = Math.max(1, Math.round(dist / 50));
      }
    }
    const idle = now - this.lastProgressAt;
    const hint: ChipHint = !arrow ? 'none' : idle >= HINT_TRAIL_MS ? 'trail' : idle >= HINT_PULSE_MS ? 'pulse' : 'none';
    return { arrow, distanceM, faded: now - this.objectiveAt >= CHIP_FADE_MS && hint === 'none', hint };
  }
}

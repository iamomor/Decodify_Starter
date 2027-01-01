/**
 * Step 3 pure policy: tap-advance, deliberate skip, dialogue recap.
 *
 * The overlay owns the DOM; this module decides, so the rules are
 * unit-testable without a browser. A panel is "dialogue" only when it
 * carries story lines, has no interactive content of its own (quiz,
 * settings volume, rhythm beat), is not an excluded system panel
 * (pause/settings/game-over/load-error/recap), and exposes an advance
 * action. Tap-advance can therefore never fire on pause, settings,
 * choices with no advance action, or gameplay.
 */

/** Taps within this window after a panel opens are consumed, not acted on. */
export const DIALOGUE_OPEN_LOCK_MS = 250;
/** Skip requires a deliberate hold of this length (pointer/touch). */
export const SKIP_HOLD_MS = 600;
/** Hard cap on skip-loop advances so a scene bug cannot spin forever. */
export const SKIP_MAX_ADVANCES = 60;
/** Session recap keeps at most this many panels (oldest drop first). */
export const RECAP_MAX_ENTRIES = 200;

export interface PanelShape {
  title: string;
  lineCount: number;
  actionLabels: string[];
  hasContent: boolean;
  hasVolume: boolean;
  hasBeat: boolean;
}

export interface DialogueLabels {
  /** Labels that mean "next line / proceed" in the current language. */
  advance: string[];
  /** Labels that must never be tap-advanced into (retry, resume, ...). */
  blocked: string[];
  /** System panel titles that are never dialogue. */
  excludedTitles: string[];
  /** Existing explicit skip labels; suppresses the hold-to-skip button. */
  skip: string[];
}

/**
 * Index of the action tap-advance runs, or -1 when the panel is not
 * tap-advanceable dialogue. An explicit advance label wins; otherwise
 * a single non-blocked action counts. Multi-action panels without an
 * advance label are choices — tapping must not pick for the player.
 */
export function dialogueAdvanceIndex(shape: PanelShape, labels: DialogueLabels): number {
  if (shape.lineCount === 0 || shape.hasContent || shape.hasVolume || shape.hasBeat) return -1;
  if (labels.excludedTitles.includes(shape.title)) return -1;
  const explicit = shape.actionLabels.findIndex((label) => labels.advance.includes(label));
  if (explicit >= 0) return explicit;
  if (shape.actionLabels.length === 1 && !labels.blocked.includes(shape.actionLabels[0]))
    return 0;
  return -1;
}

export function isDialoguePanel(shape: PanelShape, labels: DialogueLabels): boolean {
  return dialogueAdvanceIndex(shape, labels) >= 0;
}

export function hasExplicitSkip(shape: PanelShape, labels: DialogueLabels): boolean {
  return shape.actionLabels.some((label) => labels.skip.includes(label));
}

/** Open-lock: the tap that opened/advanced into a panel cannot chain. */
export function tapAdvanceAllowed(shownAtMs: number, nowMs: number): boolean {
  return nowMs - shownAtMs >= DIALOGUE_OPEN_LOCK_MS;
}

/**
 * Keyboard advance: Space/Enter only, never with Ctrl/Meta/Alt held
 * (browser/OS shortcuts), never on key-repeat (holding Space must not
 * machine-gun through a conversation), never modifier-only keys.
 */
export function shouldAdvanceKey(event: {
  code: string;
  repeat: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}): boolean {
  if (event.code !== 'Space' && event.code !== 'Enter' && event.code !== 'NumpadEnter')
    return false;
  return !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey;
}

export interface RecapEntry {
  title: string;
  lines: string[];
  /** True when the player skipped past this panel without reading it. */
  skipped: boolean;
}

/**
 * Session-only dialogue history for pause recap. Deliberately not
 * persisted: no save-key change, no migration risk, and a fresh
 * session starts clean. Consecutive duplicates (panel re-renders)
 * collapse; a seen panel later skipped upgrades to skipped only if
 * it was never actually shown — callers record at show time.
 */
export class RecapLog {
  private entries: RecapEntry[] = [];

  record(title: string, lines: string[], skipped: boolean): void {
    if (lines.length === 0) return;
    const last = this.entries.at(-1);
    if (
      last &&
      last.title === title &&
      last.lines.length === lines.length &&
      last.lines.every((line, index) => line === lines[index])
    ) {
      // Re-render of the same panel: keep the stronger "seen" state.
      last.skipped = last.skipped && skipped;
      return;
    }
    this.entries.push({ title, lines: [...lines], skipped });
    if (this.entries.length > RECAP_MAX_ENTRIES)
      this.entries.splice(0, this.entries.length - RECAP_MAX_ENTRIES);
  }

  get size(): number {
    return this.entries.length;
  }

  get skippedCount(): number {
    return this.entries.filter((entry) => entry.skipped).length;
  }

  /** Flat display lines: "Title — line" per story line, in order. */
  displayLines(): string[] {
    return this.entries.flatMap((entry) =>
      entry.lines.map((line) => (entry.title ? `${entry.title} — ${line}` : line)),
    );
  }
}

/**
 * Step 3 pure policy: tap-advance, deliberate skip, dialogue recap.
 *
 * The overlay owns the DOM; this module decides, so the rules are
 * unit-testable without a browser.
 *
 * Classification is explicit metadata, never translated label text:
 * every panel declares a kind and every action declares a kind at the
 * call site. A panel is tap-advanceable dialogue only when it is
 * tagged kind:'dialogue', carries story lines, has no interactive
 * content of its own (quiz, settings volume, rhythm beat), and
 * exposes exactly one advance action. Missing or ambiguous metadata
 * is safe by default: no tap-advance, no hold-skip, and the skip loop
 * stops. Choice panels never tap-pick for the player; task panels
 * (riddles, stamps, practice gates) can never be skipped through, so
 * skipping cannot bypass a required task or duplicate a reward.
 */

/** Taps within this window after a panel opens are consumed, not acted on. */
export const DIALOGUE_OPEN_LOCK_MS = 250;
/** Skip requires a deliberate hold of this length (pointer/touch). */
export const SKIP_HOLD_MS = 600;
/** Hard cap on skip-loop advances so a scene bug cannot spin forever. */
export const SKIP_MAX_ADVANCES = 60;

export type PanelKind = 'dialogue' | 'choice' | 'task' | 'system';
export type ActionKind = 'advance' | 'skip' | 'choice' | 'blocked';

export interface PanelMeta {
  /** Explicit panel kind from the call site; absent means system. */
  kind?: PanelKind;
  lineCount: number;
  /** Explicit action kinds, parallel to the panel's actions. */
  actionKinds: (ActionKind | undefined)[];
  hasContent: boolean;
  hasVolume: boolean;
  hasBeat: boolean;
}

/**
 * Index of the action tap-advance runs, or -1 when the panel is not
 * tap-advanceable dialogue. Requires an explicit dialogue kind and
 * exactly one advance action; anything else (untagged, choice, task,
 * system, ambiguous) never advances from a tap.
 */
export function dialogueAdvanceIndex(meta: PanelMeta): number {
  if (meta.kind !== 'dialogue') return -1;
  if (meta.lineCount === 0 || meta.hasContent || meta.hasVolume || meta.hasBeat) return -1;
  const advances = meta.actionKinds
    .map((kind, index) => (kind === 'advance' ? index : -1))
    .filter((index) => index >= 0);
  return advances.length === 1 ? advances[0] : -1;
}

export function isDialoguePanel(meta: PanelMeta): boolean {
  return dialogueAdvanceIndex(meta) >= 0;
}

export function hasExplicitSkip(meta: PanelMeta): boolean {
  return meta.actionKinds.includes('skip');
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

/**
 * One recap text: the locale key + values when the line came from a
 * locale entry (so recap re-renders in the current language after a
 * mid-session language change), plus the as-shown string as fallback
 * for dynamic text with no locale key.
 */
export interface RecapText {
  key?: string;
  values?: Record<string, string | number>;
  text: string;
}

export interface RecapEntry {
  title: RecapText;
  lines: RecapText[];
  /** True when the player skipped past this panel without reading it. */
  skipped: boolean;
}

const asRecapText = (value: string | RecapText): RecapText =>
  typeof value === 'string' ? { text: value } : value;

/**
 * Session-only dialogue history for pause recap. Deliberately not
 * persisted: no save-key change, no migration risk, and a fresh
 * session starts clean. The complete session history is retained
 * (no silent cap): a full campaign is a few hundred short lines,
 * trivial memory, and silently dropping the opening would break the
 * "skipped story is recoverable" promise. Consecutive duplicates
 * (panel re-renders) collapse; a seen panel later skipped upgrades
 * to skipped only if it was never actually shown — callers record at
 * show time.
 */
export class RecapLog {
  private entries: RecapEntry[] = [];

  record(
    title: string | RecapText,
    lines: (string | RecapText)[],
    skipped: boolean,
  ): void {
    if (lines.length === 0) return;
    const entry: RecapEntry = {
      title: asRecapText(title),
      lines: lines.map(asRecapText),
      skipped,
    };
    const last = this.entries.at(-1);
    if (
      last &&
      last.title.text === entry.title.text &&
      last.lines.length === entry.lines.length &&
      last.lines.every((line, index) => line.text === entry.lines[index].text)
    ) {
      // Re-render of the same panel: keep the stronger "seen" state.
      last.skipped = last.skipped && skipped;
      return;
    }
    this.entries.push(entry);
  }

  /**
   * Record an essential caption line once per session, however often
   * pause/resume/reload/checkpoint restore replays it (Step 4B).
   */
  recordCaption(title: string | RecapText, line: string | RecapText): void {
    const t = asRecapText(title), l = asRecapText(line);
    const dup = this.entries.some(e => e.title.text === t.text &&
      e.lines.some(x => x.text === l.text));
    if (!dup) this.entries.push({ title: t, lines: [l], skipped: false });
  }

  /** New campaign/start-over: previous run's dialogue must not leak. */
  clear(): void {
    this.entries = [];
  }

  get size(): number {
    return this.entries.length;
  }

  get skippedCount(): number {
    return this.entries.filter((entry) => entry.skipped).length;
  }

  /**
   * Flat display lines: "Title — line" per story line, in order.
   * `resolve` renders a RecapText in the current language (locale
   * key when known, as-shown fallback otherwise).
   */
  displayLines(resolve: (text: RecapText) => string = (text) => text.text): string[] {
    return this.entries.flatMap((entry) =>
      entry.lines.map((line) => {
        const title = resolve(entry.title);
        return title ? `${title} — ${resolve(line)}` : resolve(line);
      }),
    );
  }
}

/**
 * The one session recap log. It lives at module level, not on a
 * StreetOverlay instance, so history survives chapter/scene
 * transitions where overlays are destroyed and recreated. Still
 * session-only: a page reload starts clean, no save key involved.
 */
export const sessionRecapLog = new RecapLog();

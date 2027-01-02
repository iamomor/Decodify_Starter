/**
 * Text-surface policy (dialogue simplification Step 1, final corrections).
 *
 * This module is the SINGLE source of truth for which dialogue-related
 * text surfaces are visible. The overlay asks `textSurfaceVisibility()`
 * and applies the result to the DOM; CSS only styles the states the
 * policy sets — it must never hide/show a surface on its own.
 *
 * Policy:
 * - Modal dialogue open: the panel is the ONLY text surface (1).
 * - Gameplay: at most TWO dialogue-related text surfaces at once,
 *   chosen by priority: interaction prompt (essential to act) >
 *   boss cue (combat-critical) > caption (story/task feedback) >
 *   objective chip > tutorial. Lower-priority surfaces are hidden
 *   temporarily, never discarded: they return when a slot frees up.
 * - Captions are classified: `protected` (story, task, hint and
 *   feedback lines from `say()`) are queued and always shown;
 *   `ambient` barks (`sayAmbient()`) may be dropped rather than
 *   interrupt or go stale. Protected dialogue is never silently
 *   discarded.
 */
export type CaptionKind = 'protected' | 'ambient';

/** Step 5 explicit line classification: ambient = non-blocking bubble
 * while the player keeps moving; important = protected caption or
 * modal panel (21 accepted panels frozen). */
export type LineClass = 'ambient' | 'important';
export interface BubbleAnchor { x: number; y: number }
export function bubblePlacement(anchor?: BubbleAnchor): { x: number; y: number; tail: 'left'|'right'|'center' } {
  const x = Math.min(0.66, Math.max(0.34, anchor?.x ?? 0.5));
  const y = Math.min(0.58, Math.max(0.24, anchor?.y ?? 0.42));
  return { x, y, tail: x < 0.38 ? 'left' : x > 0.62 ? 'right' : 'center' };
}

export interface TextSurfaceState {
  panelOpen: boolean;
  objectiveActive: boolean;
  /** Scene-driven suppression (quiz ride / kitchen fight phases). */
  objectiveSuppressed?: boolean;
  captionActive: boolean;
  /** Step 5 ambient bubble: outranks chip so it is never hidden
   * behind prompt+chip; still max 2 surfaces total. */
  bubbleActive?: boolean;
  promptActive: boolean;
  tutorialActive: boolean;
  bossCueActive: boolean;
}

export interface TextSurfaceVisibility {
  panel: boolean;
  objectiveChip: boolean;
  caption: boolean;
  prompt: boolean;
  tutorial: boolean;
  bossCue: boolean;
}

export const MAX_GAMEPLAY_TEXT_SURFACES = 2;

/** Gameplay priority, highest first. The panel outranks everything. */
const GAMEPLAY_PRIORITY = [
  'prompt',
  'bossCue',
  'bubble',
  'caption',
  'objectiveChip',
  'tutorial',
] as const;

export function textSurfaceVisibility(state: TextSurfaceState): TextSurfaceVisibility {
  const visibility: TextSurfaceVisibility = {
    panel: false,
    objectiveChip: false,
    caption: false,
    prompt: false,
    tutorial: false,
    bossCue: false,
  };
  if (state.panelOpen) {
    visibility.panel = true;
    return visibility;
  }
  const active: Record<(typeof GAMEPLAY_PRIORITY)[number], boolean> = {
    prompt: state.promptActive,
    bossCue: state.bossCueActive,
    caption: state.captionActive && !state.bubbleActive,
    bubble: state.bubbleActive === true,
    tutorial: state.tutorialActive,
    objectiveChip: state.objectiveActive && !state.objectiveSuppressed,
  };
  let shown = 0;
  for (const surface of GAMEPLAY_PRIORITY) {
    if (!active[surface] || shown >= MAX_GAMEPLAY_TEXT_SURFACES) continue;
    if (surface === 'bubble') visibility.caption = true;
    else visibility[surface] = true;
    shown += 1;
  }
  return visibility;
}

export function visibleTextSurfaceCount(visibility: TextSurfaceVisibility): number {
  return Object.values(visibility).filter(Boolean).length;
}

/**
 * What to do with a caption request. Protected lines queue behind an
 * open panel so they are never lost; during gameplay the newest line
 * supersedes the showing one immediately (existing feedback timing —
 * e.g. an ambient greeting replacing a checkpoint note). Ambient
 * barks drop behind a panel instead of going stale.
 */
export type CaptionDecision = 'show' | 'queue' | 'drop';

export function captionDecision(
  kind: CaptionKind,
  panelOpen: boolean,
  captionBusy: boolean,
  essential = false,
  showingEssential = false,
): CaptionDecision {
  if (kind === 'ambient') return panelOpen || (captionBusy && showingEssential) ? 'drop' : 'show';
  if (panelOpen) return 'queue';
  // Step 4B: essential narrative is never superseded and queues in
  // order behind another essential line; it may replace ordinary
  // feedback. Ordinary protected feedback keeps its immediacy and
  // supersedes ordinary lines, but queues behind essential ones.
  if (captionBusy && showingEssential) return 'queue';
  return 'show';
}

/**
 * Content-aware caption reading duration (Step 4B).
 * English target <=200 wpm, Bangla <=170 tokens/min, with grapheme
 * and sentence-pause terms so Bangla conjuncts/punctuation count
 * beyond raw characters. Lead-in covers noticing the caption.
 */
export function captionReadingMs(text: string, locale: 'en' | 'bn'): number {
  const clean = text.replace(/\{[^}]+\}/g, '0').trim();
  const words = clean.split(/\s+/).filter(Boolean).length;
  let graphemes = clean.length;
  try {
    graphemes = [...new Intl.Segmenter(locale, { granularity: 'grapheme' }).segment(clean)].length;
  } catch { /* fallback length */ }
  const sentences = (clean.match(/[.!?।…]/g) ?? []).length;
  const perWord = locale === 'bn' ? 355 : 300;
  const perGrapheme = locale === 'bn' ? 62 : 48;
  const ms = 800 + Math.max(words * perWord, graphemes * perGrapheme) + sentences * 220;
  return Math.round(Math.min(14000, Math.max(3000, ms)));
}

/** Back-compat helper: ambient captions only show outside dialogue. */
export function captionAllowed(panelOpen: boolean): boolean {
  return !panelOpen;
}

export interface QueuedCaption {
  text: string;
  portrait?: string;
  kind: CaptionKind;
  /** Remaining display time; preserved when suspended by a panel. */
  remainingMs: number;
  /**
   * Locale source for instruction captions, so the wording can be
   * re-resolved when the player switches between touch and keyboard
   * (Step 2). Story captions leave this unset and never change.
   */
  source?: { key: string; values?: Record<string, string | number> };
  /** Essential narrative: full reading duration, never cut in on. */
  essential?: boolean;
  /** Step 5: ambient line presented as anchored speech bubble. */
  bubble?: boolean;
  anchor?: BubbleAnchor;
}

export const CAPTION_DISPLAY_MS = 6500;
/** A queued protected line may cut in after this long on screen. */
export const CAPTION_MIN_DISPLAY_MS = 1800;

/**
 * FIFO for protected captions. Consecutive duplicates collapse (the
 * same line requested twice in a row is one piece of information);
 * distinct lines are never dropped.
 */
export class CaptionQueue {
  private items: QueuedCaption[] = [];

  get length(): number {
    return this.items.length;
  }

  get pending(): readonly QueuedCaption[] {
    return this.items;
  }

  enqueue(caption: QueuedCaption): void {
    if (this.items.at(-1)?.text === caption.text) return;
    this.items.push(caption);
  }

  /** Put a suspended caption back at the front, ahead of the queue. */
  requeueFront(caption: QueuedCaption): void {
    if (this.items[0]?.text === caption.text) return;
    this.items.unshift(caption);
  }

  shift(): QueuedCaption | undefined {
    return this.items.shift();
  }

  clear(): void {
    this.items = [];
  }
}

/** Short chip label: icon is added by the view; at most `maxWords` words. */
export function objectiveChipLabel(fullText: string, maxWords = 6): string {
  const words = fullText.trim().split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return fullText.trim();
  return words.slice(0, maxWords).join(' ') + '…';
}

export function objectiveNeedsExpand(fullText: string, maxWords = 6): boolean {
  return fullText.trim().split(/\s+/).filter(Boolean).length > maxWords;
}

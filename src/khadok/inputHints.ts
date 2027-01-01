/**
 * Which input the player is actually using right now, for instruction
 * text only (dialogue simplification Step 2: touch HUD cleanup).
 *
 * The stage service (stage.ts) already publishes data-input=coarse|fine
 * from the attached pointers; that decides whether touch controls exist.
 * Hint text needs one more distinction on hybrid devices (touch laptop,
 * tablet with keyboard): the last input the player used wins. A key
 * press shows keyboard hints, a touch shows touch hints, so a phone
 * never reads "Press E" and a keyboard player never loses the key names.
 * Mouse clicks change nothing: mouse players still move with the
 * keyboard, so keyboard hints stay correct for them.
 */

export type HintMode = 'touch' | 'keyboard';

/**
 * Locale keys whose keyboard wording names keys (arrows, A/D, Space,
 * E/Q, Shift, …) and therefore have a touch-worded variant. The variant
 * key is always `<key>Touch` in both locales; the keyboard string is
 * unchanged. Story dialogue lines are deliberately absent: character
 * speech is never rewritten for input mode.
 */
export const TOUCH_HINT_KEYS: Readonly<Record<string, string>> = {
  // Objective chip
  echoObjective: 'echoObjectiveTouch',
  lobbyBell: 'lobbyBellTouch',
  lobbyCarryToShelf: 'lobbyCarryToShelfTouch',
  practiceObjective: 'practiceObjectiveTouch',
  stairsRoute: 'stairsRouteTouch',
  stairsPractice: 'stairsPracticeTouch',
  stairsEcho: 'stairsEchoTouch',
  stairsMeet: 'stairsMeetTouch',
  fishBossGoal: 'fishBossGoalTouch',
  liftGoalTalk: 'liftGoalTalkTouch',
  liftExploreGoal: 'liftExploreGoalTouch',
  roofGoal: 'roofGoalTouch',
  vanishGoal: 'vanishGoalTouch',
  // Caption hints and boss cues
  gateHint: 'gateHintTouch',
  marketClosed: 'marketClosedTouch',
  yardEntry: 'yardEntryTouch',
  noBell: 'noBellTouch',
  lobbyHint: 'lobbyHintTouch',
  lobbyAllDelivered: 'lobbyAllDeliveredTouch',
  practiceInstructions: 'practiceInstructionsTouch',
  kitchenHelp: 'kitchenHelpTouch',
  stairsHelp: 'stairsHelpTouch',
  liftHelp: 'liftHelpTouch',
  runnerHelp: 'runnerHelpTouch',
  fishBossFire: 'fishBossFireTouch',
  ladyOverhead: 'ladyOverheadTouch',
  ladySweep: 'ladySweepTouch',
  // Interaction prompt
  gateActivate: 'gateActivateTouch',
  bellActivate: 'bellActivateTouch',
  // HUD buttons and in-world signs
  sprintAction: 'sprintActionTouch',
  slideAction: 'slideActionTouch',
  vanishAction: 'vanishActionTouch',
  fishFire: 'fishFireTouch',
  liftSenseAction: 'liftSenseActionTouch',
  danceAction: 'danceActionTouch',
  runnerJump: 'runnerJumpTouch',
  runnerShortpounce: 'runnerShortpounceTouch',
  runnerShortecho: 'runnerShortechoTouch',
  runnerShortpunch: 'runnerShortpunchTouch',
  runnerShortvanish: 'runnerShortvanishTouch',
  runnerBabushka: 'runnerBabushkaTouch',
  roofOnwardSign: 'roofOnwardSignTouch',
  roofRestSpot: 'roofRestSpotTouch',
  // Settings controls reference
  settingsControls: 'settingsControlsTouch',
  settingsAbilityControls: 'settingsAbilityControlsTouch',
  // Quiz dock and lift event prompt
  quizUntimed: 'quizUntimedTouch',
  liftEventSway: 'liftEventSwayTouch',
  liftEventCatcam: 'liftEventCatcamTouch',
  liftEventTea: 'liftEventTeaTouch',
  // Non-story instruction / reward panel lines
  trailControls: 'trailControlsTouch',
  formApproved: 'formApprovedTouch',
  bossCompleteReward: 'bossCompleteRewardTouch',
  liftScentReward: 'liftScentRewardTouch',
  // Currently unreferenced instruction keys, covered so a revival
  // cannot reintroduce keyboard text on a phone.
  gateClosed: 'gateClosedTouch',
  rhythmInstructions: 'rhythmInstructionsTouch',
  bossGuard: 'bossGuardTouch',
  fishBossDodge: 'fishBossDodgeTouch',
  bossPhaseTwoGoal: 'bossPhaseTwoGoalTouch',
  bossIntro: 'bossIntroTouch',
};

/** The locale key to render for `key` in the given hint mode. */
export function hintKeyFor(key: string, mode: HintMode): string {
  return mode === 'touch' ? (TOUCH_HINT_KEYS[key] ?? key) : key;
}

let current: HintMode | undefined;
const listeners = new Set<(mode: HintMode) => void>();

function initialMode(): HintMode {
  if (typeof document === 'undefined') return 'keyboard';
  // The stage service publishes data-input before scenes build their HUD;
  // fall back to the same any-pointer query it uses.
  if (document.documentElement.dataset.input === 'coarse') return 'touch';
  if (document.documentElement.dataset.input === 'fine') return 'keyboard';
  return typeof matchMedia !== 'undefined' &&
    matchMedia('(any-pointer: coarse)').matches
    ? 'touch'
    : 'keyboard';
}

export function hintMode(): HintMode {
  current ??= initialMode();
  return current;
}

export function setHintMode(mode: HintMode): void {
  if (current === mode) return;
  current = mode;
  if (typeof document !== 'undefined')
    document.documentElement.dataset.hintMode = mode;
  for (const listener of [...listeners]) listener(mode);
}

/** Subscribe to hint-mode switches; returns the unsubscribe function. */
export function onHintModeChange(listener: (mode: HintMode) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Pure event classification, unit-tested without a DOM. */
export function hintModeForPointerType(pointerType: string): HintMode | undefined {
  return pointerType === 'touch' || pointerType === 'pen' ? 'touch' : undefined;
}

/**
 * Keys that never indicate keyboard gameplay by themselves: modifiers
 * and lock keys are pressed on the way to something else (or by
 * accident), so they must not flip a touch player to keyboard hints.
 */
const MODIFIER_ONLY_KEYS: ReadonlySet<string> = new Set([
  'Shift',
  'Control',
  'Alt',
  'Meta',
  'CapsLock',
  'NumLock',
  'ScrollLock',
  'AltGraph',
  'ContextMenu',
]);

export function hintModeForKey(event: {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
}): HintMode | undefined {
  // Browser/OS shortcuts (Cmd+R, Ctrl+T…) say nothing about how the
  // player moves the cat; plain keys, arrows and Space do.
  if (event.metaKey || event.ctrlKey || event.altKey) return undefined;
  if (!event.key || MODIFIER_ONLY_KEYS.has(event.key)) return undefined;
  return 'keyboard';
}

let tracking = false;

/**
 * Install once: last-used input drives hint wording. Safe to call from
 * every scene/overlay; later calls are no-ops. Also publishes
 * data-hint-mode on <html> so CSS can swap the tutorial/prompt key
 * glyphs without re-rendering.
 */
export function installHintModeTracking(): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.hintMode = hintMode();
  if (tracking) return;
  tracking = true;
  window.addEventListener(
    'keydown',
    (event) => {
      const mode = hintModeForKey(event);
      if (mode) setHintMode(mode);
    },
    { capture: true, passive: true },
  );
  window.addEventListener(
    'pointerdown',
    (event) => {
      const mode = hintModeForPointerType(event.pointerType);
      if (mode) setHintMode(mode);
    },
    { capture: true, passive: true },
  );
  window.addEventListener('touchstart', () => setHintMode('touch'), {
    capture: true,
    passive: true,
  });
  // A coarse pointer appearing/disappearing (foldable, docked tablet)
  // re-seeds the mode; the next key/touch still wins after that.
  matchMedia('(any-pointer: coarse)').addEventListener?.('change', (event) =>
    setHintMode(event.matches ? 'touch' : 'keyboard'),
  );
}

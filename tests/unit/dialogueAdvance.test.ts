import { describe, expect, it } from 'vitest';
import {
  DIALOGUE_OPEN_LOCK_MS,
  RecapLog,
  dialogueAdvanceIndex,
  hasExplicitSkip,
  isDialoguePanel,
  shouldAdvanceKey,
  tapAdvanceAllowed,
  type DialogueLabels,
  type PanelShape,
} from '../../src/khadok/dialogueAdvance';

const labels: DialogueLabels = {
  advance: ['Continue', 'Next line', 'Start chapter'],
  blocked: ['Retry', 'Resume', 'Back to title'],
  excludedTitles: ['Paused', 'Settings', 'Out of hearts', 'Recap'],
  skip: ['Skip opening'],
};

const shape = (over: Partial<PanelShape>): PanelShape => ({
  title: 'Encounter',
  lineCount: 2,
  actionLabels: ['Next line'],
  hasContent: false,
  hasVolume: false,
  hasBeat: false,
  ...over,
});

describe('dialogueAdvanceIndex', () => {
  it('advances dialogue panels via the advance action', () => {
    expect(dialogueAdvanceIndex(shape({}), labels)).toBe(0);
    expect(
      dialogueAdvanceIndex(shape({ actionLabels: ['Skip opening', 'Continue'] }), labels),
    ).toBe(1);
  });

  it('never tap-advances system panels', () => {
    for (const title of labels.excludedTitles)
      expect(isDialoguePanel(shape({ title }), labels)).toBe(false);
  });

  it('never tap-advances content, volume or beat panels', () => {
    expect(isDialoguePanel(shape({ hasContent: true }), labels)).toBe(false);
    expect(isDialoguePanel(shape({ hasVolume: true }), labels)).toBe(false);
    expect(isDialoguePanel(shape({ hasBeat: true }), labels)).toBe(false);
    expect(isDialoguePanel(shape({ lineCount: 0 }), labels)).toBe(false);
  });

  it('does not pick for the player on choice panels', () => {
    expect(
      dialogueAdvanceIndex(shape({ actionLabels: ['Answer A', 'Answer B'] }), labels),
    ).toBe(-1);
  });

  it('single non-blocked action advances; blocked single action does not', () => {
    expect(dialogueAdvanceIndex(shape({ actionLabels: ['Return to street'] }), labels)).toBe(0);
    expect(dialogueAdvanceIndex(shape({ actionLabels: ['Retry'] }), labels)).toBe(-1);
  });

  it('detects an existing explicit skip action', () => {
    expect(hasExplicitSkip(shape({ actionLabels: ['Continue', 'Skip opening'] }), labels)).toBe(
      true,
    );
    expect(hasExplicitSkip(shape({}), labels)).toBe(false);
  });
});

describe('tapAdvanceAllowed (open-lock)', () => {
  it('consumes taps inside the lock window, allows after', () => {
    expect(tapAdvanceAllowed(1000, 1000)).toBe(false);
    expect(tapAdvanceAllowed(1000, 1000 + DIALOGUE_OPEN_LOCK_MS - 1)).toBe(false);
    expect(tapAdvanceAllowed(1000, 1000 + DIALOGUE_OPEN_LOCK_MS)).toBe(true);
  });
});

describe('shouldAdvanceKey', () => {
  const key = (over: Partial<Parameters<typeof shouldAdvanceKey>[0]>) => ({
    code: 'Space',
    repeat: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    ...over,
  });
  it('Space and Enter advance', () => {
    expect(shouldAdvanceKey(key({}))).toBe(true);
    expect(shouldAdvanceKey(key({ code: 'Enter' }))).toBe(true);
  });
  it('modifier-only keys, shortcuts and repeats never advance', () => {
    expect(shouldAdvanceKey(key({ code: 'ShiftLeft' }))).toBe(false);
    expect(shouldAdvanceKey(key({ code: 'ControlLeft' }))).toBe(false);
    expect(shouldAdvanceKey(key({ ctrlKey: true }))).toBe(false);
    expect(shouldAdvanceKey(key({ metaKey: true }))).toBe(false);
    expect(shouldAdvanceKey(key({ altKey: true }))).toBe(false);
    expect(shouldAdvanceKey(key({ repeat: true }))).toBe(false);
  });
});

describe('RecapLog', () => {
  it('records seen and skipped lines in order for pause recap', () => {
    const log = new RecapLog();
    log.record('Intro', ['Line one'], false);
    log.record('Saiful', ['Line two', 'Line three'], true);
    expect(log.size).toBe(2);
    expect(log.skippedCount).toBe(1);
    expect(log.displayLines()).toEqual([
      'Intro — Line one',
      'Saiful — Line two',
      'Saiful — Line three',
    ]);
  });

  it('collapses consecutive re-renders and ignores empty panels', () => {
    const log = new RecapLog();
    log.record('Intro', ['Line'], true);
    log.record('Intro', ['Line'], false);
    log.record('Paused', [], false);
    expect(log.size).toBe(1);
    expect(log.skippedCount).toBe(0);
  });
});

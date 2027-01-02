import { describe, expect, it } from 'vitest';
import {
  DIALOGUE_OPEN_LOCK_MS,
  RecapLog,
  dialogueAdvanceIndex,
  hasExplicitSkip,
  isDialoguePanel,
  sessionRecapLog,
  shouldAdvanceKey,
  tapAdvanceAllowed,
  type PanelMeta,
} from '../../src/khadok/dialogueAdvance';
import { recapTextFor, resolveRecapText, setLanguage, t } from '../../src/khadok/localization';

const meta = (over: Partial<PanelMeta>): PanelMeta => ({
  kind: 'dialogue',
  lineCount: 2,
  actionKinds: ['advance'],
  hasContent: false,
  hasVolume: false,
  hasBeat: false,
  ...over,
});

describe('dialogueAdvanceIndex (explicit metadata, never labels)', () => {
  it('advances tagged dialogue via its single advance action', () => {
    expect(dialogueAdvanceIndex(meta({}))).toBe(0);
    expect(dialogueAdvanceIndex(meta({ actionKinds: ['skip', 'advance'] }))).toBe(1);
    expect(dialogueAdvanceIndex(meta({ actionKinds: ['advance', 'choice'] }))).toBe(0);
  });

  it('untagged panels are safe by default: no tap-advance', () => {
    expect(dialogueAdvanceIndex(meta({ kind: undefined }))).toBe(-1);
    expect(dialogueAdvanceIndex(meta({ actionKinds: [undefined] }))).toBe(-1);
  });

  it('system, choice and task panels never tap-advance or skip through', () => {
    for (const kind of ['system', 'choice', 'task'] as const)
      expect(isDialoguePanel(meta({ kind }))).toBe(false);
    // Task gate with a single action (stamp/practice) cannot be run by tap/skip.
    expect(dialogueAdvanceIndex(meta({ kind: 'task', actionKinds: ['choice'] }))).toBe(-1);
  });

  it('ambiguous metadata never advances', () => {
    expect(dialogueAdvanceIndex(meta({ actionKinds: ['advance', 'advance'] }))).toBe(-1);
    expect(dialogueAdvanceIndex(meta({ actionKinds: ['choice', 'choice'] }))).toBe(-1);
    expect(dialogueAdvanceIndex(meta({ actionKinds: ['blocked'] }))).toBe(-1);
  });

  it('never tap-advances content, volume, beat or empty panels', () => {
    expect(isDialoguePanel(meta({ hasContent: true }))).toBe(false);
    expect(isDialoguePanel(meta({ hasVolume: true }))).toBe(false);
    expect(isDialoguePanel(meta({ hasBeat: true }))).toBe(false);
    expect(isDialoguePanel(meta({ lineCount: 0 }))).toBe(false);
  });

  it('detects an existing explicit skip action by kind', () => {
    expect(hasExplicitSkip(meta({ actionKinds: ['advance', 'skip'] }))).toBe(true);
    expect(hasExplicitSkip(meta({}))).toBe(false);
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

  it('retains the complete session history (no silent 200 cap)', () => {
    const log = new RecapLog();
    for (let i = 0; i < 250; i++) log.record('Chapter', [`Line ${i}`], i % 2 === 0);
    expect(log.size).toBe(250);
    expect(log.displayLines()[0]).toContain('Line 0');
    expect(log.displayLines().at(-1)).toContain('Line 249');
  });

  it('session log is a shared singleton across overlay instances', () => {
    const before = sessionRecapLog.size;
    sessionRecapLog.record('Transition', ['Survives scene change'], false);
    expect(sessionRecapLog.size).toBe(before + 1);
    expect(sessionRecapLog.displayLines().at(-1)).toContain('Survives scene change');
  });
});

describe('recap campaign restart scoping', () => {
  it('clear() drops previous run; recording after clear starts fresh', () => {
    const log = new RecapLog();
    log.record('Saiful', ['Old run line'], false);
    log.clear();
    expect(log.size).toBe(0);
    expect(log.displayLines()).toEqual([]);
    log.record('Mimo', ['New run line'], false);
    expect(log.displayLines()).toEqual(['Mimo — New run line']);
  });
});

describe('recap language re-render', () => {
  it('stores locale keys and re-renders after a language change', () => {
    setLanguage('en');
    const entry = recapTextFor(t('lobbyOpeningOne'));
    expect(entry.key).toBe('lobbyOpeningOne');
    setLanguage('bn');
    expect(resolveRecapText(entry)).toBe(t('lobbyOpeningOne'));
    expect(resolveRecapText(entry)).not.toBe(entry.text);
    setLanguage('en');
  });

  it('recovers interpolation values, including Bangla digits', () => {
    setLanguage('bn');
    const shown = t('fishCollected', { count: 7, total: 11 });
    const entry = recapTextFor(shown);
    expect(entry.key).toBe('fishCollected');
    setLanguage('en');
    expect(resolveRecapText(entry)).toBe(t('fishCollected', { count: 7, total: 11 }));
  });

  it('dynamic text with no locale key keeps the as-shown fallback', () => {
    setLanguage('en');
    const entry = recapTextFor('Synthetic line 42 — not in any locale table');
    expect(entry.key).toBeUndefined();
    setLanguage('bn');
    expect(resolveRecapText(entry)).toBe('Synthetic line 42 — not in any locale table');
    setLanguage('en');
  });
});

describe('Step 4B recap caption dedupe', () => {
  it('essential caption recorded once across pause/resume/reload replays', () => {
    const log = new RecapLog();
    log.recordCaption('Chapter 2', 'Mama: Two hops and you are through!');
    log.recordCaption('Chapter 2', 'Mama: Two hops and you are through!');
    log.recordCaption('Chapter 2', 'Other line');
    expect(log.size).toBe(2);
    expect(log.displayLines().join(' ')).toContain('Two hops');
  });
});

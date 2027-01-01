import { afterEach, describe, expect, it } from 'vitest';
import {
  TOUCH_HINT_KEYS,
  hintKeyFor,
  hintMode,
  hintModeForKey,
  hintModeForPointerType,
  onHintModeChange,
  setHintMode,
} from '@/khadok/inputHints';
import { th } from '@/khadok/localization';
import en from '@/khadok/locales/en.json';
import bn from '@/khadok/locales/bn.json';

const enMessages = en as Record<string, string>;
const bnMessages = bn as Record<string, string>;

afterEach(() => setHintMode('keyboard'));

describe('hintKeyFor', () => {
  it('touch mode selects the touch variant, keyboard keeps the base key', () => {
    expect(hintKeyFor('echoObjective', 'touch')).toBe('echoObjectiveTouch');
    expect(hintKeyFor('echoObjective', 'keyboard')).toBe('echoObjective');
    expect(hintKeyFor('lobbyCarryToShelf', 'touch')).toBe('lobbyCarryToShelfTouch');
  });

  it('keys without a variant pass through in both modes', () => {
    expect(hintKeyFor('streetObjective', 'touch')).toBe('streetObjective');
    expect(hintKeyFor('thought', 'touch')).toBe('thought');
  });
});

describe('touch hint variants', () => {
  it('every variant exists in both locales and locale key sets match', () => {
    expect(Object.keys(bnMessages).sort()).toEqual(Object.keys(enMessages).sort());
    for (const [base, touch] of Object.entries(TOUCH_HINT_KEYS)) {
      expect(enMessages[base], base).toBeTypeOf('string');
      expect(enMessages[touch], touch).toBeTypeOf('string');
      expect(bnMessages[touch], touch).toBeTypeOf('string');
    }
  });

  it('touch wording names no keyboard keys in either locale', () => {
    const keyboardTokens =
      /\b(press|space|shift|esc|keyboard)\b|A \/ D|←|E চাপ|Q চাপ|স্পেস|কিবোর্ড/i;
    for (const touch of Object.values(TOUCH_HINT_KEYS)) {
      expect(enMessages[touch], touch).not.toMatch(keyboardTokens);
      expect(bnMessages[touch], touch).not.toMatch(keyboardTokens);
    }
  });

  it('touch variants keep the placeholders they still use', () => {
    const placeholders = (text: string) =>
      [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]);
    for (const [base, touch] of Object.entries(TOUCH_HINT_KEYS)) {
      for (const messages of [enMessages, bnMessages]) {
        const baseHolders = placeholders(messages[base]);
        for (const holder of placeholders(messages[touch]))
          expect(baseHolders, `${touch} {${holder}}`).toContain(holder);
      }
    }
    expect(enMessages.lobbyCarryToShelfTouch).toContain('{label}');
    expect(enMessages.lobbyCarryToShelfTouch).toContain('{symbol}');
  });
});

describe('hint mode switching', () => {
  it('th() renders touch wording in touch mode, keyboard wording otherwise', () => {
    setHintMode('touch');
    expect(hintMode()).toBe('touch');
    expect(th('echoObjective')).toBe(bnMessages.echoObjectiveTouch);
    expect(th('echoObjective')).not.toMatch(/E|Q/);
    setHintMode('keyboard');
    expect(th('echoObjective')).toBe(bnMessages.echoObjective);
  });

  it('listeners fire once per actual switch and can unsubscribe', () => {
    const seen: string[] = [];
    const off = onHintModeChange((mode) => seen.push(mode));
    setHintMode('touch');
    setHintMode('touch');
    setHintMode('keyboard');
    off();
    setHintMode('touch');
    expect(seen).toEqual(['touch', 'keyboard']);
  });

  it('event classification: touch/pen and plain keys switch, mouse/shortcuts do not', () => {
    expect(hintModeForPointerType('touch')).toBe('touch');
    expect(hintModeForPointerType('pen')).toBe('touch');
    expect(hintModeForPointerType('mouse')).toBeUndefined();
    expect(hintModeForKey({ key: 'ArrowRight' })).toBe('keyboard');
    expect(hintModeForKey({ key: ' ' })).toBe('keyboard');
    expect(hintModeForKey({ key: 'e' })).toBe('keyboard');
    expect(hintModeForKey({ key: 'r', metaKey: true })).toBeUndefined();
    expect(hintModeForKey({ key: 't', ctrlKey: true })).toBeUndefined();
  });

  it('modifier-only keys never flip the hint mode; gameplay keys do', () => {
    for (const key of ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'NumLock', 'ScrollLock'])
      expect(hintModeForKey({ key }), key).toBeUndefined();
    for (const key of ['ArrowLeft', 'ArrowUp', ' ', 'e', 'q', 'a', 'd', 'Enter', 'Escape'])
      expect(hintModeForKey({ key }), key).toBe('keyboard');
  });
});

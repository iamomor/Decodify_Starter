import bn from './locales/bn.json';
import en from './locales/en.json';
import { hintKeyFor, hintMode } from './inputHints';
import type { RecapText } from './dialogueAdvance';

export type Language = 'bn' | 'en';
type Message = keyof typeof en;
type Values = Record<string, string | number>;

const key = 'khadok.language.v1';

function initialLanguage(): Language {
  if (typeof location === 'undefined') return 'bn';
  const selected = new URLSearchParams(location.search).get('lang');
  if (selected === 'bn' || selected === 'en') return selected;
  try { return localStorage.getItem(key) === 'en' ? 'en' : 'bn'; }
  catch { return 'bn'; }
}

export let language = initialLanguage();
if (typeof document !== 'undefined') document.documentElement.lang = language;

export function setLanguage(next: Language): void {
  language = next;
  if (typeof document === 'undefined' || typeof location === 'undefined') return;
  document.documentElement.lang = language;
  const url = new URL(location.href);
  url.searchParams.delete('lang');
  history.replaceState(history.state, '', url);
  try { localStorage.setItem(key, next); } catch { /* Keep the session preference. */ }
}

const banglaDigits = new Intl.NumberFormat('bn-BD', { useGrouping: false });
export function t(message: Message, values: Values = {}): string {
  const localized: Record<Message, string> = language === 'bn' ? bn : en;
  return localized[message].replace(/\{(\w+)\}/g, (token, name: string) => {
    const value = values[name];
    if (value === undefined) return token;
    return typeof value === 'number' && language === 'bn' ? banglaDigits.format(value) : String(value);
  });
}

/**
 * Instruction text for the input the player is using now: keys with a
 * touch variant (see TOUCH_HINT_KEYS) render touch wording in touch
 * mode and the unchanged keyboard wording otherwise. Story dialogue
 * keeps using t() so character speech is never rewritten.
 */
export function th(message: Message, values: Values = {}): string {
  return t(hintKeyFor(message, hintMode()) as Message, values);
}

/**
 * Recap language support: a shown line usually came from t(key), so
 * recover the key (and interpolation values) by matching the string
 * against the current language table. Recap then re-renders in
 * whatever language is active when the player opens it, instead of
 * freezing the language the line was first shown in. Dynamic text
 * with no locale entry (or an ambiguous match whose translations
 * differ) keeps the as-shown string as fallback.
 */

const banglaDigitValues: Record<string, string> = {
  '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4',
  '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9',
};

function parseRecapValue(raw: string): string | number {
  const ascii = raw.replace(/[০-৯]/g, (digit) => banglaDigitValues[digit]);
  return /^-?\d+$/.test(ascii) ? Number(ascii) : raw;
}

interface RecapMatch {
  key: Message;
  values?: Record<string, string | number>;
}

function matchRecapTemplate(template: string, text: string): RecapMatch['values'] | undefined {
  const names: string[] = [];
  const pattern = template
    .split(/(\{\w+\})/g)
    .map((part) => {
      const placeholder = /^\{(\w+)\}$/.exec(part);
      if (placeholder) {
        names.push(placeholder[1]);
        return '(.+?)';
      }
      return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('');
  const match = new RegExp(`^${pattern}$`).exec(text);
  if (!match) return undefined;
  if (names.length === 0) return {};
  const values: Record<string, string | number> = {};
  names.forEach((name, index) => {
    values[name] = parseRecapValue(match[index + 1]);
  });
  return values;
}

export function recapTextFor(text: string): RecapText {
  if (!text) return { text };
  const current: Record<Message, string> = language === 'bn' ? bn : en;
  const other: Record<Message, string> = language === 'bn' ? en : bn;
  const scored: { match: RecapMatch; literal: number; exact: boolean }[] = [];
  for (const key of Object.keys(current) as Message[]) {
    const template = current[key];
    const values = matchRecapTemplate(template, text);
    if (values === undefined) continue;
    const literal = template.replace(/\{\w+\}/g, '').length;
    scored.push({ match: { key, values }, literal, exact: !/\{\w+\}/.test(template) });
  }
  if (scored.length === 0) return { text };
  // Specificity wins: an exact entry beats generic templates like
  // "{count}" that would match any string; among templates the
  // longest literal text must be substantial and unambiguous.
  const exact = scored.filter((entry) => entry.exact);
  const pool = exact.length ? exact : scored.filter((entry) => entry.literal >= 10);
  if (pool.length === 0) return { text };
  const bestLiteral = Math.max(...pool.map((entry) => entry.literal));
  const matches = pool.filter((entry) => entry.literal === bestLiteral).map((entry) => entry.match);
  // Ambiguous only matters if the other language would render the
  // candidates differently; identical renderings are interchangeable.
  const renderings = new Set(
    matches.map((match) =>
      other[match.key].replace(/\{(\w+)\}/g, (token, name: string) =>
        match.values?.[name] === undefined ? token : String(match.values[name]),
      ),
    ),
  );
  if (renderings.size > 1) return { text };
  const [match] = matches;
  return {
    key: match.key,
    ...(match.values && Object.keys(match.values).length ? { values: match.values } : {}),
    text,
  };
}

/** Render a stored recap text in the currently active language. */
export function resolveRecapText(entry: RecapText): string {
  return entry.key ? t(entry.key as Message, entry.values ?? {}) : entry.text;
}

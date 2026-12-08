import { GUIDE_SECTIONS, type GuideSection, type Strategy } from './sections.js';

/**
 * Pure Signal Guide rules: section lookup, the offline strategy picker, request
 * validation and the provider prompt. No Phaser, no network, no `@/` imports:
 * the browser and the serverless function share this file.
 */

export type ChannelState = 'off' | 'on' | 'warning' | 'grace';

export interface ChannelInfo {
  channel: string;
  state: ChannelState;
  /** Whole seconds left on the channel. */
  seconds: number;
}

export interface GuideState {
  /** Deaths in this section since the level was entered. */
  deaths: number;
  /** The player is inside the range of a relay. */
  nearRelay: boolean;
  channels: ChannelInfo[];
}

export interface HintRequest {
  levelId: string;
  sectionId: string;
  state: GuideState;
  /** Strategy ids already shown here, most recent last. */
  shown: string[];
}

const STATES: readonly ChannelState[] = ['off', 'on', 'warning', 'grace'];
export const MAX_CHANNELS = 8;
export const MAX_SHOWN = 3;
export const MAX_DEATHS = 20;

export function hasGuide(levelId: string): boolean {
  return Object.hasOwn(GUIDE_SECTIONS, levelId);
}

export function sectionsOf(levelId: string): GuideSection[] {
  return hasGuide(levelId) ? GUIDE_SECTIONS[levelId] : [];
}

export function sectionById(levelId: string, sectionId: string): GuideSection | undefined {
  return sectionsOf(levelId).find((section) => section.id === sectionId);
}

/** The puzzle section a tile column belongs to, if the level has a guide. */
export function sectionAt(levelId: string, tileX: number): GuideSection | undefined {
  return sectionsOf(levelId).find((section) => tileX >= section.x0 && tileX < section.x1);
}

/** Return the strategy only if `id` is one of this section's authored strategies. */
export function strategyById(section: GuideSection, id: unknown): Strategy | null {
  return typeof id === 'string' ? (section.strategies.find((s) => s.id === id) ?? null) : null;
}

/**
 * The offline pick, and the first hint a player sees. It reads the same state
 * the model would, so "Guide" is already contextual without a network.
 */
export function localStrategy(section: GuideSection, state: GuideState, shown: string[] = []): Strategy {
  const expiring = state.channels.some((c) => c.state === 'warning' || c.state === 'grace');
  const idle = !state.channels.some((c) => c.state !== 'off');
  const wanted: Array<Strategy['cue']> = [];
  if (expiring) wanted.push('warn');
  if (state.nearRelay && idle) wanted.push('near');
  if (state.deaths >= 2) wanted.push('stuck');
  wanted.push('start', 'any');

  const last = shown[shown.length - 1];
  const candidates = wanted.flatMap((cue) => section.strategies.filter((s) => s.cue === cue));
  return candidates.find((s) => s.id !== last) ?? candidates[0] ?? section.strategies[0];
}

/** A stable key for "the same situation", ignoring ticking seconds. */
export function stateSignature(sectionId: string, state: GuideState): string {
  const channels = state.channels.map((c) => `${c.channel}${c.state}`).join(',');
  return `${sectionId}|${Math.min(state.deaths, 3)}|${state.nearRelay ? 1 : 0}|${channels}`;
}

function clampInt(value: unknown, min: number, max: number): number | null {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, Math.round(value)))
    : null;
}

/**
 * Turn untrusted JSON into a bounded `HintRequest`, or `null`. Unknown levels,
 * unknown sections and malformed state are rejected; extra fields are dropped.
 */
export function parseHintRequest(raw: unknown): HintRequest | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const body = raw as Record<string, unknown>;

  const levelId = body.levelId;
  const sectionId = body.sectionId;
  if (typeof levelId !== 'string' || typeof sectionId !== 'string') return null;
  const section = sectionById(levelId, sectionId);
  if (!section) return null;

  const rawState = body.state;
  if (typeof rawState !== 'object' || rawState === null) return null;
  const s = rawState as Record<string, unknown>;

  const deaths = clampInt(s.deaths, 0, MAX_DEATHS);
  if (deaths === null || typeof s.nearRelay !== 'boolean') return null;
  if (!Array.isArray(s.channels) || s.channels.length > MAX_CHANNELS) return null;

  const channels: ChannelInfo[] = [];
  for (const item of s.channels) {
    if (typeof item !== 'object' || item === null) return null;
    const c = item as Record<string, unknown>;
    const seconds = clampInt(c.seconds, 0, 60);
    if (typeof c.channel !== 'string' || !/^[A-Za-z0-9]{1,3}$/.test(c.channel)) return null;
    if (!STATES.includes(c.state as ChannelState) || seconds === null) return null;
    channels.push({ channel: c.channel, state: c.state as ChannelState, seconds });
  }

  const shownRaw = Array.isArray(body.shown) ? body.shown.slice(-MAX_SHOWN) : [];
  const shown = shownRaw.filter((id): id is string => strategyById(section, id) !== null);

  return { levelId, sectionId, state: { deaths, nearRelay: s.nearRelay, channels }, shown };
}

/** The provider prompt. Built here (server side) from authored data only. */
export function buildMessages(
  section: GuideSection,
  req: HintRequest,
): Array<{ role: 'system' | 'user'; content: string }> {
  const channels =
    req.state.channels.length === 0
      ? 'none'
      : req.state.channels
          .map((c) => `${c.channel}:${c.state}${c.state === 'on' || c.state === 'warning' ? ` ${c.seconds}s` : ''}`)
          .join(', ');
  const options = section.strategies.map((s) => `- ${s.id}: ${s.text}`).join('\n');

  return [
    {
      role: 'system',
      content:
        'You are the hint guide of a 2D platformer. Pick the single strategy id from the list that best helps the player in their current state. ' +
        'Never invent an id. Reply with only JSON like {"strategy":"<id>"}.',
    },
    {
      role: 'user',
      content:
        `Puzzle: ${section.name} (level ${req.levelId}).\n` +
        `Player state: deaths here ${req.state.deaths}; near a relay: ${req.state.nearRelay ? 'yes' : 'no'}; signal channels: ${channels}.\n` +
        `Already shown: ${req.shown.length ? req.shown.join(', ') : 'nothing'}.\n` +
        `Strategies:\n${options}`,
    },
  ];
}

/** Find a valid strategy id for `section` in the model's reply, or `null`. */
export function parseStrategyId(text: unknown, section: GuideSection): string | null {
  if (typeof text !== 'string') return null;
  const quoted = /"strategy"\s*:\s*"([^"]{1,40})"/.exec(text);
  const candidate = quoted ? quoted[1] : text.trim().replace(/^["'`]+|["'`.]+$/g, '');
  const exact = strategyById(section, candidate)?.id;
  if (exact || quoted) return exact ?? null;

  // Chatty models wrap the answer in prose. Accept it only when exactly one
  // of this section's ids appears as a whole token, so a guess cannot slip in.
  const found = section.strategies.filter((s) => new RegExp(`(?<![\\w-])${s.id}(?![\\w-])`).test(text));
  return found.length === 1 ? found[0].id : null;
}

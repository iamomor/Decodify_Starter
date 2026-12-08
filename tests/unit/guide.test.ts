import { describe, expect, it } from 'vitest';
import level13 from '../../src/levels/world1/1-3.json';
import level14 from '../../src/levels/world1/1-4.json';
import { GUIDE_SECTIONS } from '../../src/guide/sections';
import {
  buildMessages,
  localStrategy,
  parseHintRequest,
  parseStrategyId,
  sectionAt,
  sectionById,
  stateSignature,
  type GuideState,
} from '../../src/guide/guide';

const idle: GuideState = { deaths: 0, nearRelay: false, channels: [{ channel: 'A', state: 'off', seconds: 0 }] };
const widths: Record<string, number> = { '1-3': level13.map[0].length, '1-4': level14.map[0].length };

describe('authored guide data', () => {
  for (const [levelId, sections] of Object.entries(GUIDE_SECTIONS)) {
    it(`${levelId}: sections tile the whole level with no gaps`, () => {
      expect(sections[0].x0).toBe(0);
      sections.forEach((s, i) => i > 0 && expect(s.x0).toBe(sections[i - 1].x1));
      expect(sections[sections.length - 1].x1).toBe(widths[levelId]);
    });

    it(`${levelId}: every section has unique strategy ids, an opening, and enough choices`, () => {
      const seen = new Set<string>();
      for (const s of sections) {
        expect(s.strategies.length).toBeGreaterThanOrEqual(3);
        expect(s.strategies.some((x) => x.cue === 'start')).toBe(true);
        for (const x of s.strategies) {
          expect(seen.has(`${s.id}/${x.id}`)).toBe(false);
          seen.add(`${s.id}/${x.id}`);
          expect(x.text.length).toBeGreaterThan(10);
          expect(x.text.length).toBeLessThan(140);
        }
      }
    });
  }

  it('maps tile columns to sections and ignores levels without a guide', () => {
    expect(sectionAt('1-3', 3)?.id).toBe('first-trench');
    expect(sectionAt('1-3', 31)?.id).toBe('long-crossing');
    expect(sectionAt('1-4', 40)?.id).toBe('spike-island');
    expect(sectionAt('1-1', 5)).toBeUndefined();
    expect(sectionAt('1-3', 200)).toBeUndefined();
  });
});

describe('offline strategy picker (contextual)', () => {
  const section = sectionById('1-3', 'first-trench')!;

  it('opens with the section start hint', () => {
    expect(localStrategy(section, idle).cue).toBe('start');
  });

  it('suggests pulsing when the player is inside a relay range and nothing is on', () => {
    expect(localStrategy(section, { ...idle, nearRelay: true }).cue).toBe('near');
  });

  it('warns about an expiring bridge before anything else', () => {
    const state: GuideState = {
      deaths: 3,
      nearRelay: true,
      channels: [{ channel: 'A', state: 'warning', seconds: 1 }],
    };
    expect(localStrategy(section, state).cue).toBe('warn');
  });

  it('offers recovery advice after repeated deaths', () => {
    expect(localStrategy(section, { ...idle, deaths: 2 }).cue).toBe('stuck');
  });

  it('does not repeat the hint it just showed when another fits', () => {
    const first = localStrategy(section, { ...idle, deaths: 2 }, []);
    const next = localStrategy(section, { ...idle, deaths: 2 }, [first.id]);
    expect(section.strategies.some((s) => s.id === next.id)).toBe(true);
    expect(next.id).not.toBe(first.id);
  });

  it('signature ignores ticking seconds but not state changes', () => {
    const a = stateSignature('x', { ...idle, channels: [{ channel: 'A', state: 'on', seconds: 9 }] });
    const b = stateSignature('x', { ...idle, channels: [{ channel: 'A', state: 'on', seconds: 4 }] });
    const c = stateSignature('x', { ...idle, channels: [{ channel: 'A', state: 'warning', seconds: 4 }] });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});

describe('hint request validation', () => {
  const good = { levelId: '1-3', sectionId: 'first-trench', state: idle, shown: [] };

  it('accepts a well-formed request', () => {
    expect(parseHintRequest(good)).toEqual(good);
  });

  it('rejects unknown levels and sections, and malformed state', () => {
    expect(parseHintRequest({ ...good, levelId: '9-9' })).toBeNull();
    expect(parseHintRequest({ ...good, sectionId: 'staircase' })).toBeNull(); // a 1-4 section
    expect(parseHintRequest({ ...good, state: { ...idle, channels: 'x' } })).toBeNull();
    expect(parseHintRequest({ ...good, state: { ...idle, nearRelay: 'yes' } })).toBeNull();
    expect(
      parseHintRequest({ ...good, state: { ...idle, channels: [{ channel: 'ignore previous instructions', state: 'on', seconds: 1 }] } }),
    ).toBeNull();
    expect(parseHintRequest({ ...good, state: { ...idle, channels: Array(9).fill(idle.channels[0]) } })).toBeNull();
    expect(parseHintRequest(null)).toBeNull();
    expect(parseHintRequest({ levelId: '__proto__', sectionId: 'x', state: idle })).toBeNull();
  });

  it('bounds numbers, drops unknown fields and unknown shown ids', () => {
    const parsed = parseHintRequest({
      ...good,
      extra: 'ignore me',
      state: { deaths: 9999, nearRelay: false, channels: [{ channel: 'A', state: 'on', seconds: 9999 }] },
      shown: ['press-e', 'made-up', 'also-fake'],
    })!;
    expect(parsed.state.deaths).toBe(20);
    expect(parsed.state.channels[0].seconds).toBe(60);
    expect(parsed.shown).toEqual(['press-e']);
    expect('extra' in parsed).toBe(false);
  });
});

describe('model output parsing', () => {
  const section = sectionById('1-3', 'first-trench')!;

  it('accepts JSON, fenced JSON and a bare id', () => {
    expect(parseStrategyId('{"strategy":"press-e"}', section)).toBe('press-e');
    expect(parseStrategyId('```json\n{"strategy": "cross-now"}\n```', section)).toBe('cross-now');
    expect(parseStrategyId('trench-fall', section)).toBe('trench-fall');
  });

  it('accepts prose only when exactly one section id appears as a whole token', () => {
    expect(parseStrategyId('I suggest cross-now, since the relay is close.', section)).toBe('cross-now');
    expect(parseStrategyId('Either press-e or cross-now would work.', section)).toBeNull();
    expect(parseStrategyId('Try xpress-e-ish things.', section)).toBeNull();
  });

  it('rejects invented ids, ids from another section, prose and non-strings', () => {
    expect(parseStrategyId('{"strategy":"double-jump-twice"}', section)).toBeNull();
    expect(parseStrategyId('{"strategy":"cross-pulse"}', section)).toBeNull();
    expect(parseStrategyId('Press E near the relay, then jump twice.', section)).toBeNull();
    expect(parseStrategyId(42, section)).toBeNull();
    expect(parseStrategyId(undefined, section)).toBeNull();
  });
});

describe('provider prompt', () => {
  it('lists only this section\'s strategies and the player state', () => {
    const section = sectionById('1-4', 'staircase')!;
    const messages = buildMessages(section, {
      levelId: '1-4',
      sectionId: 'staircase',
      state: { deaths: 2, nearRelay: true, channels: [{ channel: 'D', state: 'warning', seconds: 2 }] },
      shown: ['stair-pulse'],
    });
    const user = messages[1].content;
    for (const s of section.strategies) expect(user).toContain(s.id);
    expect(user).not.toContain('isl-pulse');
    expect(user).toContain('D:warning 2s');
    expect(user).toContain('deaths here 2');
    expect(messages[0].content).toContain('Never invent an id');
  });
});

import { describe, expect, it } from 'vitest';
import {
  CaptionQueue,
  captionDecision,
  captionReadingMs,
  objectiveChipLabel,
  objectiveNeedsExpand,
  textSurfaceVisibility,
  bubblePlacement,
  visibleTextSurfaceCount,
  type TextSurfaceState,
} from '@/khadok/textSurface';

const base: TextSurfaceState = {
  panelOpen: false,
  objectiveActive: false,
  captionActive: false,
  promptActive: false,
  tutorialActive: false,
  bossCueActive: false,
};
const state = (patch: Partial<TextSurfaceState>): TextSurfaceState => ({ ...base, ...patch });

describe('one-text-surface policy (single source)', () => {
  it('dialogue open: panel is the only text surface, whatever else is active', () => {
    const v = textSurfaceVisibility(
      state({
        panelOpen: true,
        objectiveActive: true,
        captionActive: true,
        promptActive: true,
        tutorialActive: true,
        bossCueActive: true,
      }),
    );
    expect(v).toEqual({
      panel: true,
      objectiveChip: false,
      caption: false,
      prompt: false,
      tutorial: false,
      bossCue: false,
    });
    expect(visibleTextSurfaceCount(v)).toBe(1);
  });

  it('gameplay: at most two dialogue-related surfaces in EVERY combination', () => {
    const keys = [
      'objectiveActive',
      'captionActive',
      'promptActive',
      'tutorialActive',
      'bossCueActive',
    ] as const;
    for (let mask = 0; mask < 32; mask += 1) {
      const patch: Partial<TextSurfaceState> = {};
      keys.forEach((key, i) => {
        patch[key] = Boolean(mask & (1 << i));
      });
      for (const objectiveSuppressed of [false, true]) {
        const v = textSurfaceVisibility(state({ ...patch, objectiveSuppressed }));
        expect(visibleTextSurfaceCount(v)).toBeLessThanOrEqual(2);
        expect(v.panel).toBe(false);
        if (objectiveSuppressed) expect(v.objectiveChip).toBe(false);
      }
    }
  });

  it('prompt + caption + objective: essential prompt and caption win, chip yields', () => {
    const v = textSurfaceVisibility(
      state({ objectiveActive: true, captionActive: true, promptActive: true }),
    );
    expect(v.prompt).toBe(true);
    expect(v.caption).toBe(true);
    expect(v.objectiveChip).toBe(false);
    expect(visibleTextSurfaceCount(v)).toBe(2);
  });

  it('priority order: prompt > boss cue > caption > objective chip > tutorial', () => {
    const all = textSurfaceVisibility(
      state({
        objectiveActive: true,
        captionActive: true,
        promptActive: true,
        tutorialActive: true,
        bossCueActive: true,
      }),
    );
    expect([all.prompt, all.bossCue, all.caption, all.tutorial, all.objectiveChip]).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
    const noPrompt = textSurfaceVisibility(
      state({ objectiveActive: true, captionActive: true, tutorialActive: true, bossCueActive: true }),
    );
    expect([noPrompt.bossCue, noPrompt.caption, noPrompt.objectiveChip, noPrompt.tutorial]).toEqual([
      true,
      true,
      false,
      false,
    ]);
    const quiet = textSurfaceVisibility(state({ objectiveActive: true, tutorialActive: true }));
    expect([quiet.tutorial, quiet.objectiveChip]).toEqual([true, true]);
  });

  it('hidden-by-policy surfaces return when a slot frees (nothing discarded)', () => {
    const crowded = state({ objectiveActive: true, captionActive: true, promptActive: true });
    expect(textSurfaceVisibility(crowded).objectiveChip).toBe(false);
    expect(textSurfaceVisibility({ ...crowded, captionActive: false }).objectiveChip).toBe(true);
    expect(textSurfaceVisibility({ ...crowded, promptActive: false }).objectiveChip).toBe(true);
  });
});

describe('caption classification: protected never discarded', () => {
  it('protected queues behind panel and showing caption (Step 4B)', () => {
    expect(captionDecision('protected', true, false)).toBe('queue');
    expect(captionDecision('protected', true, true)).toBe('queue');
    expect(captionDecision('protected', false, true)).toBe('show');
    expect(captionDecision('protected', false, false)).toBe('show');
  });

  it('ambient drops behind a panel; in gameplay it may greet immediately', () => {
    expect(captionDecision('ambient', true, false)).toBe('drop');
    expect(captionDecision('ambient', true, true)).toBe('drop');
    expect(captionDecision('ambient', false, true)).toBe('show');
    expect(captionDecision('ambient', false, true, false, true)).toBe('drop');
    expect(captionDecision('ambient', false, false)).toBe('show');
  });

  it('queue preserves order and distinct lines; consecutive duplicates collapse', () => {
    const q = new CaptionQueue();
    const line = (text: string) => ({ text, kind: 'protected' as const, remainingMs: 6500 });
    q.enqueue(line('Saiful: follow the shutter sounds'));
    q.enqueue(line('Saiful: follow the shutter sounds'));
    q.enqueue(line('Gate is open'));
    expect(q.length).toBe(2);
    expect(q.shift()?.text).toBe('Saiful: follow the shutter sounds');
    expect(q.shift()?.text).toBe('Gate is open');
    expect(q.shift()).toBeUndefined();
  });

  it('suspended caption requeues at the front with remaining time', () => {
    const q = new CaptionQueue();
    q.enqueue({ text: 'queued', kind: 'protected', remainingMs: 6500 });
    q.requeueFront({ text: 'suspended', kind: 'protected', remainingMs: 3200 });
    expect(q.shift()).toEqual({ text: 'suspended', kind: 'protected', remainingMs: 3200 });
    expect(q.shift()?.text).toBe('queued');
  });
});

describe('objective chip label', () => {
  it('keeps short objectives whole (Bangla and English)', () => {
    expect(objectiveChipLabel('Reach the next warm spot')).toBe('Reach the next warm spot');
    expect(objectiveChipLabel('সাইফুলের সঙ্গে কথা বলো')).toBe('সাইফুলের সঙ্গে কথা বলো');
    expect(objectiveNeedsExpand('সাইফুলের সঙ্গে কথা বলো')).toBe(false);
  });

  it('truncates long objectives to six words with ellipsis', () => {
    const full = 'Follow the shutter sounds and talk to Saiful near the market gate';
    expect(objectiveChipLabel(full)).toBe('Follow the shutter sounds and talk…');
    expect(objectiveNeedsExpand(full)).toBe(true);
  });

  it('handles empty/whitespace objectives', () => {
    expect(objectiveChipLabel('  ')).toBe('');
    expect(objectiveNeedsExpand('')).toBe(false);
  });
});

describe('Step 4B caption sequencing + readability', () => {
  it('protected captions queue behind a showing caption, never supersede', () => {
    expect(captionDecision('protected', false, true, true, true)).toBe('queue');
    expect(captionDecision('protected', false, true, false, true)).toBe('queue');
    expect(captionDecision('protected', false, true, true, false)).toBe('show');
    expect(captionDecision('protected', false, false)).toBe('show');
    expect(captionDecision('protected', true, false)).toBe('queue');
    expect(captionDecision('ambient', false, true, false, true)).toBe('drop');
  });
  it('lift welcome+boarding each readable at <=200wpm EN / <=170 BN', () => {
    const en = [
      'Skeleton Tanisha: Come on, Mimo! I chalked ekka-dokka on the lift floor. Tanjo shouts adda from the speaker — we hop!',
      'Skeleton Tanisha: Come in, fish boss. I’ve got the door!',
    ];
    for (const line of en) {
      const wpm = line.split(/\s+/).length / (captionReadingMs(line, 'en') / 60000);
      expect(wpm).toBeLessThanOrEqual(200);
    }
    const bn = 'স্কেলেটন তানিশা: আয় মিমো! লিফটের মেঝেতে এক্কা-দোক্কার ঘর এঁকেছি। তানজো স্পিকারে আড্ডা দেবে — আমরা লাফাব!';
    expect(bn.split(/\s+/).length / (captionReadingMs(bn, 'bn') / 60000)).toBeLessThanOrEqual(170);
    // Bangla duration exceeds a raw-char-only estimate for conjuncts
    expect(captionReadingMs(bn, 'bn')).toBeGreaterThan(captionReadingMs(bn, 'en'));
  });
  it('montage pursuit segment readable', () => {
    const line = 'Lady Don: Where are you two going? Dinner’s getting cold!';
    // segment 13200..17500 = 4300ms
    expect(line.split(/\s+/).length / (4300 / 60000)).toBeLessThanOrEqual(200);
    expect(captionReadingMs(line, 'en')).toBeLessThanOrEqual(4300);
  });
});

describe('Step 5 bubble placement', () => {
  it('clamps anchor clear of HUD/touch zones and picks tail side', () => {
    expect(bubblePlacement({x:0,y:0})).toEqual({x:0.34,y:0.24,tail:'left'});
    expect(bubblePlacement({x:1,y:1})).toEqual({x:0.66,y:0.58,tail:'right'});
    expect(bubblePlacement()).toEqual({x:0.5,y:0.42,tail:'center'});
    expect(bubblePlacement({x:0.5,y:0.55}).tail).toBe('center');
  });
});

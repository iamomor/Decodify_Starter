import { describe, expect, it } from 'vitest';
import { computeStageRect, inputMode } from '@/khadok/stage';

describe('computeStageRect', () => {
  it('portrait phone: full-width 16:9 strip in the upper-middle, deck below', () => {
    const r = computeStageRect(390, 844);
    expect(r.orientation).toBe('portrait');
    expect(r).toMatchObject({ x: 0, w: 390, h: 219 });
    // HUD space above, larger control deck below.
    expect(r.y).toBeGreaterThan(100);
    expect(844 - (r.y + r.h)).toBeGreaterThan(r.y);
  });

  it('small portrait phone still fits with a usable deck', () => {
    const r = computeStageRect(320, 568);
    expect(r).toMatchObject({ x: 0, w: 320, h: 180, orientation: 'portrait' });
    expect(r.y + r.h).toBeLessThan(568 - 180);
  });

  it('landscape phone: stage fills height, pillarboxed and centred', () => {
    const r = computeStageRect(844, 390);
    expect(r.orientation).toBe('landscape');
    expect(r.h).toBe(390);
    expect(r.w).toBe(693);
    expect(r.x).toBe(Math.round((844 - 693) / 2));
    expect(r.y).toBe(0);
  });

  it('desktop 16:10: stage fills width, centred vertically', () => {
    const r = computeStageRect(1440, 900);
    expect(r).toMatchObject({ x: 0, w: 1440, h: 810, y: 45, orientation: 'landscape' });
  });

  it('exact 16:9 fills the viewport', () => {
    expect(computeStageRect(1920, 1080)).toMatchObject({ x: 0, y: 0, w: 1920, h: 1080 });
  });

  it('degenerate sizes never produce a zero/negative stage', () => {
    const r = computeStageRect(0, 0);
    expect(r.w).toBeGreaterThan(0);
    expect(r.h).toBeGreaterThan(0);
  });
});

describe('inputMode', () => {
  it('coarse when any pointer is coarse, fine otherwise', () => {
    expect(inputMode(true)).toBe('coarse');
    expect(inputMode(false)).toBe('fine');
  });
});

import {
  createBackGuardController,
  requestPlayDisplay,
  type BackGuardEnv,
  type PlayDisplayEnv,
} from '@/khadok/stage';

describe('requestPlayDisplay outcome handling', () => {
  const base: PlayDisplayEnv = {
    coarse: true,
    isLandscape: () => false,
    timeoutMs: 20,
  };

  it('fine pointer is never hijacked', async () => {
    await expect(requestPlayDisplay({ ...base, coarse: false })).resolves.toBe('not-needed');
  });

  it('already landscape needs nothing', async () => {
    await expect(requestPlayDisplay({ ...base, isLandscape: () => true })).resolves.toBe(
      'landscape',
    );
  });

  it('unsupported API (iPhone Safari) reports unsupported, not a guess', async () => {
    await expect(requestPlayDisplay({ ...base })).resolves.toBe('unsupported');
  });

  it('denied fullscreen reports denied', async () => {
    await expect(
      requestPlayDisplay({
        ...base,
        requestFullscreen: () => Promise.reject(new Error('denied')),
      }),
    ).resolves.toBe('denied');
  });

  it('hung fullscreen promise times out instead of trapping', async () => {
    await expect(
      requestPlayDisplay({ ...base, requestFullscreen: () => new Promise<void>(() => {}) }),
    ).resolves.toBe('denied');
  });

  it('fullscreen with failed landscape lock reports fullscreen-portrait', async () => {
    await expect(
      requestPlayDisplay({
        ...base,
        requestFullscreen: () => Promise.resolve(),
        lockLandscape: () => Promise.reject(new Error('lock failed')),
        waitForLandscape: () => Promise.resolve(false),
      }),
    ).resolves.toBe('fullscreen-portrait');
  });

  it('fullscreen without lock support still reports actual orientation', async () => {
    await expect(
      requestPlayDisplay({
        ...base,
        requestFullscreen: () => Promise.resolve(),
        waitForLandscape: () => Promise.resolve(false),
      }),
    ).resolves.toBe('fullscreen-portrait');
  });

  it('lock that rotates a beat later reports landscape', async () => {
    let landscape = false;
    await expect(
      requestPlayDisplay({
        ...base,
        isLandscape: () => landscape,
        requestFullscreen: () => Promise.resolve(),
        lockLandscape: () => Promise.resolve(),
        waitForLandscape: async () => {
          landscape = true;
          return true;
        },
      }),
    ).resolves.toBe('landscape');
  });
});

describe('back guard lifecycle', () => {
  function fakeHistory() {
    const stack: unknown[] = [null]; // pre-game entry
    let index = 0;
    const popCbs = new Set<(state: unknown) => void>();
    const gestureCbs = new Set<() => void>();
    const env: BackGuardEnv = {
      pushState: (state) => {
        stack.length = index + 1;
        stack.push(state);
        index++;
      },
      back: () => {
        if (index === 0) return;
        index--;
        for (const cb of [...popCbs]) cb(stack[index]);
      },
      currentState: () => stack[index],
      onPop: (cb) => {
        popCbs.add(cb);
        return () => popCbs.delete(cb);
      },
      onGesture: (cb) => {
        gestureCbs.add(cb);
        return () => gestureCbs.delete(cb);
      },
    };
    return {
      env,
      stack,
      get index() {
        return index;
      },
      forward: () => {
        if (index >= stack.length - 1) return;
        index++;
        for (const cb of [...popCbs]) cb(stack[index]);
      },
      gesture: () => {
        for (const cb of [...gestureCbs]) cb();
      },
    };
  }

  it('Back during play pauses and re-arms; Back while paused leaves; resume re-arms', () => {
    const h = fakeHistory();
    const guard = createBackGuardController(h.env);
    let paused = false;
    let pauses = 0;
    const cleanup = guard.install(
      () => paused,
      () => {
        paused = true;
        pauses++;
      },
    );
    expect(h.stack).toHaveLength(2); // pre + guard
    h.env.back(); // Back during play
    expect(pauses).toBe(1);
    expect(h.index).toBe(1); // re-armed guard entry
    h.env.back(); // Back while paused: consumed, player may leave
    expect(pauses).toBe(1);
    expect(h.index).toBe(0);
    paused = false; // resume via button
    h.gesture(); // resume click re-arms
    expect(h.index).toBe(1);
    h.env.back(); // Back after resume pauses again, does not exit
    expect(pauses).toBe(2);
    cleanup();
  });

  it('chapter change replaces callbacks without stacking entries; old cleanup is a no-op', () => {
    const h = fakeHistory();
    const guard = createBackGuardController(h.env);
    let first = 0;
    let second = 0;
    const cleanupFirst = guard.install(
      () => false,
      () => first++,
    );
    const cleanupSecond = guard.install(
      () => false,
      () => second++,
    );
    expect(h.stack).toHaveLength(2); // still one guard entry
    cleanupFirst(); // superseded owner: must not consume the guard
    expect(h.index).toBe(1);
    h.env.back();
    expect(first).toBe(0);
    expect(second).toBe(1);
    cleanupSecond();
  });

  it('return to menu consumes the guard so menu Back is normal', () => {
    const h = fakeHistory();
    const guard = createBackGuardController(h.env);
    const cleanup = guard.install(
      () => false,
      () => {},
    );
    expect(h.index).toBe(1);
    cleanup();
    expect(h.index).toBe(0); // back on the pre-game entry, no stale guard
  });

  it('forward into the guard re-arms without pausing', () => {
    const h = fakeHistory();
    const guard = createBackGuardController(h.env);
    let paused = true;
    let pauses = 0;
    const cleanup = guard.install(
      () => paused,
      () => pauses++,
    );
    h.env.back(); // paused: consumed
    expect(h.index).toBe(0);
    h.forward(); // forward into guard entry
    expect(h.index).toBe(1);
    expect(pauses).toBe(0);
    paused = false;
    h.env.back(); // play again: Back pauses
    expect(pauses).toBe(1);
    cleanup();
  });

  it('adopts a guard entry surviving reload instead of duplicating it', () => {
    const h = fakeHistory();
    h.env.pushState({ khadokPlayGuard: true, id: 7 });
    const guard = createBackGuardController(h.env);
    let pauses = 0;
    const cleanup = guard.install(
      () => false,
      () => pauses++,
    );
    expect(h.stack).toHaveLength(2);
    h.env.back();
    expect(pauses).toBe(1);
    cleanup();
  });
});

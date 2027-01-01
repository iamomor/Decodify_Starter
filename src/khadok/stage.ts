/**
 * Single owner of "where is the game rectangle on this screen".
 *
 * Chapters 1-5 author a fixed 960x540 (16:9) world. Before this module the
 * canvas was FIT-centred by Phaser while the DOM HUD, captions and touch
 * controls were laid out against the full viewport with magic-number offsets,
 * so on a portrait phone the game was a thin strip in the middle quarter of
 * the screen and every DOM layer floated somewhere unrelated to it.
 *
 * The stage service computes the largest 16:9 rect inside the *visible*
 * viewport (visualViewport, so mobile browser chrome is accounted for),
 * publishes it as CSS custom properties (--stage-x/y/w/h, --app-width/height)
 * plus data-orientation / data-input on <html>, and stage.css anchors the
 * canvas, HUD, caption and control deck to those variables. In portrait the
 * stage sits upper-middle and the letterbox below it becomes the control
 * deck; in landscape the stage fills the height and HUD corners are stage
 * corners.
 */

import { installHintModeTracking } from './inputHints';

export interface StageRect {
  x: number;
  y: number;
  w: number;
  h: number;
  orientation: 'portrait' | 'landscape';
}

/** Pure stage math, unit-tested in tests/unit/stage.test.ts. */
export function computeStageRect(appWidth: number, appHeight: number): StageRect {
  const w = Math.max(1, Math.floor(appWidth));
  const h = Math.max(1, Math.floor(appHeight));
  if (h > w) {
    // Portrait: full-width 16:9 strip, upper-middle. The space above holds
    // the HUD bar; the space below is the control deck (caption, skills,
    // touch clusters), so the strip must not be vertically centred.
    const stageH = Math.round((w * 9) / 16);
    return {
      x: 0,
      y: Math.round((h - stageH) * 0.3),
      w,
      h: stageH,
      orientation: 'portrait',
    };
  }
  const scale = Math.min(w / 16, h / 9);
  const stageW = Math.round(16 * scale);
  const stageH = Math.round(9 * scale);
  return {
    x: Math.round((w - stageW) / 2),
    y: Math.round((h - stageH) / 2),
    w: stageW,
    h: stageH,
    orientation: 'landscape',
  };
}

export type InputMode = 'coarse' | 'fine';

/** Coarse when any attached pointer is coarse (phone, tablet, touch laptop). */
export function inputMode(anyCoarse: boolean): InputMode {
  return anyCoarse ? 'coarse' : 'fine';
}

let installed = false;
let current: StageRect = computeStageRect(960, 540);

export function stageRect(): StageRect {
  return current;
}

function visibleSize(): { w: number; h: number } {
  const vv = window.visualViewport;
  // visualViewport tracks the actually-visible area as mobile browser chrome
  // shows/hides; innerWidth/innerHeight track the layout viewport and can
  // leave bottom controls under the URL/gesture bar.
  return {
    w: Math.round(vv?.width ?? window.innerWidth),
    h: Math.round(vv?.height ?? window.innerHeight),
  };
}

/**
 * Install once (from the menu entry). Safe to call repeatedly; later calls
 * just refresh the published rect.
 */
export function installStageService(): void {
  if (typeof window === 'undefined') return;
  // Hint wording follows the last-used input (touch vs keyboard);
  // data-input below still decides whether touch controls exist.
  installHintModeTracking();
  const root = document.documentElement;
  const coarse = window.matchMedia('(any-pointer: coarse)');
  const primaryCoarse = window.matchMedia('(pointer: coarse)');
  let frame = 0;
  const update = () => {
    frame = 0;
    const { w, h } = visibleSize();
    current = computeStageRect(w, h);
    const style = root.style;
    style.setProperty('--app-width', `${w}px`);
    style.setProperty('--app-height', `${h}px`);
    style.setProperty('--stage-x', `${current.x}px`);
    style.setProperty('--stage-y', `${current.y}px`);
    style.setProperty('--stage-w', `${current.w}px`);
    style.setProperty('--stage-h', `${current.h}px`);
    style.setProperty('--deck-top', `${current.y + current.h}px`);
    if (root.dataset.orientation !== current.orientation)
      root.dataset.orientation = current.orientation;
    const mode = inputMode(coarse.matches);
    if (root.dataset.input !== mode) root.dataset.input = mode;
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update);
  };
  update();
  if (installed) return;
  installed = true;
  window.addEventListener('resize', schedule);
  window.addEventListener('orientationchange', schedule);
  window.visualViewport?.addEventListener('resize', schedule);
  window.visualViewport?.addEventListener('scroll', schedule);
  // Input mode can change mid-session (foldable, keyboard attached/detached);
  // re-evaluate instead of sampling once at construction.
  coarse.addEventListener?.('change', schedule);
  primaryCoarse.addEventListener?.('change', schedule);
  document.addEventListener('fullscreenchange', schedule);
}

export type PlayDisplayOutcome =
  | 'landscape'
  | 'fullscreen-portrait'
  | 'denied'
  | 'unsupported'
  | 'not-needed';

export interface PlayDisplayEnv {
  coarse: boolean;
  requestFullscreen?: () => Promise<void>;
  lockLandscape?: () => Promise<void>;
  isLandscape: () => boolean;
  /** Resolve true if landscape arrives within ms (lock applies async). */
  waitForLandscape?: (ms: number) => Promise<boolean>;
  timeoutMs?: number;
}

function withTimeout(promise: Promise<void>, ms: number): Promise<'ok' | 'timeout'> {
  return Promise.race([
    promise.then(() => 'ok' as const),
    new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), ms)),
  ]);
}

function defaultPlayDisplayEnv(): PlayDisplayEnv {
  const el = document.documentElement as HTMLElement & {
    requestFullscreen?: () => Promise<void>;
  };
  const orientation = screen.orientation as ScreenOrientation & {
    lock?: (o: string) => Promise<void>;
  };
  return {
    coarse: document.documentElement.dataset.input === 'coarse',
    requestFullscreen:
      typeof el.requestFullscreen === 'function' && !document.fullscreenElement
        ? () => el.requestFullscreen!()
        : document.fullscreenElement
          ? () => Promise.resolve()
          : undefined,
    lockLandscape:
      typeof orientation.lock === 'function' ? () => orientation.lock!('landscape') : undefined,
    isLandscape: () => window.innerWidth > window.innerHeight,
    waitForLandscape: (ms) =>
      new Promise((resolve) => {
        if (window.innerWidth > window.innerHeight) return resolve(true);
        const timer = setTimeout(() => {
          window.removeEventListener('resize', check);
          resolve(window.innerWidth > window.innerHeight);
        }, ms);
        const check = () => {
          if (window.innerWidth > window.innerHeight) {
            clearTimeout(timer);
            window.removeEventListener('resize', check);
            resolve(true);
          }
        };
        window.addEventListener('resize', check);
      }),
  };
}

/**
 * Landscape-first display request, called from a Play tap (user gesture).
 * Awaits the *actual* outcome: denied fullscreen, a failed/absent landscape
 * lock and unsupported APIs (iPhone Safari) are distinct results, and a
 * hung fullscreen promise times out instead of trapping the player. The
 * caller decides on the rotate gate from this outcome, never from a
 * synchronous support guess. Desktop (fine pointer) is never hijacked.
 */
export async function requestPlayDisplay(env?: PlayDisplayEnv): Promise<PlayDisplayOutcome> {
  if (!env && typeof document === 'undefined') return 'unsupported';
  const e = env ?? defaultPlayDisplayEnv();
  if (!e.coarse) return 'not-needed';
  if (e.isLandscape()) return 'landscape';
  if (!e.requestFullscreen) return 'unsupported';
  const timeout = e.timeoutMs ?? 1500;
  try {
    if ((await withTimeout(e.requestFullscreen(), timeout)) === 'timeout') return 'denied';
  } catch {
    return 'denied';
  }
  if (e.isLandscape()) return 'landscape';
  if (e.lockLandscape) {
    try {
      await withTimeout(e.lockLandscape(), timeout);
    } catch {
      // Lock failed (e.g. not allowed in this context): fall through to the
      // actual-orientation check below; fullscreen alone removes chrome.
    }
  }
  if (e.isLandscape()) return 'landscape';
  // The lock can take effect a beat after its promise settles.
  if (e.waitForLandscape && (await e.waitForLandscape(600))) return 'landscape';
  return 'fullscreen-portrait';
}

/**
 * Rotate gate is needed only when the display request finished and the
 * player is still in portrait on a touch device with no fullscreen at all
 * (unsupported API or denied request — iPhone Safari, in-app browsers).
 * Fullscreen-portrait (lock failed/absent) proceeds straight to the
 * control deck: the player already got chrome-free play, and gating them
 * again would be nagging, not help.
 */
export function needsRotateGate(outcome: PlayDisplayOutcome): boolean {
  if (outcome !== 'denied' && outcome !== 'unsupported') return false;
  if (typeof window === 'undefined') return false;
  if (document.documentElement.dataset.input !== 'coarse') return false;
  return window.innerHeight > window.innerWidth;
}

const GATE_KEY = 'khadok.rotateGate.dismissed.v1';

export function rotateGateDismissed(): boolean {
  try {
    return sessionStorage.getItem(GATE_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Designed rotate gate (Bangla + English) with a portrait escape. Shown at
 * most once per session; auto-dismisses if the player rotates to landscape
 * (resize listener plus a poll, in case a resize event is swallowed).
 * Calls onContinue exactly once; the escape always works, never traps.
 */
export function showRotateGate(
  labels: { title: string; body: string; portrait: string },
  onContinue: () => void,
): void {
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    try {
      sessionStorage.setItem(GATE_KEY, '1');
    } catch {
      // Session-only dismissal is fine.
    }
    window.removeEventListener('resize', check);
    clearInterval(poll);
    gate.remove();
    onContinue();
  };
  const check = () => {
    if (window.innerWidth > window.innerHeight) finish();
  };
  const poll = setInterval(check, 250);
  const gate = document.createElement('div');
  gate.className = 'khadok-rotate-gate';
  gate.setAttribute('role', 'dialog');
  gate.setAttribute('aria-modal', 'true');
  gate.setAttribute('aria-label', labels.title);
  const phone = document.createElement('div');
  phone.className = 'khadok-rotate-phone';
  phone.setAttribute('aria-hidden', 'true');
  const title = document.createElement('h2');
  title.textContent = labels.title;
  const body = document.createElement('p');
  body.textContent = labels.body;
  const escape = document.createElement('button');
  escape.type = 'button';
  escape.textContent = labels.portrait;
  escape.addEventListener('click', finish);
  gate.append(phone, title, body, escape);
  document.body.append(gate);
  window.addEventListener('resize', check);
  escape.focus({ preventScroll: true });
}

/**
 * Android/browser Back should pause the game, not exit it.
 *
 * Lifecycle rules (the old version broke all of these):
 * - One guard total. Installing again (chapter change, runner handoff)
 *   replaces the callbacks instead of pushing another history entry, and
 *   the previous owner's cleanup becomes a no-op.
 * - Back during play pops the guard, pauses, and re-arms.
 * - Back while paused is left alone so the player can leave — but the
 *   guard re-arms on the next resume gesture, so Back after resuming
 *   pauses again instead of exiting.
 * - Forward back into the guard entry just re-arms; no pause/resume.
 * - Cleanup (return to menu) consumes the guard entry silently, so menu
 *   Back behaves normally instead of popping stale guard entries.
 * - A guard entry surviving a reload is adopted, not duplicated.
 */
export interface BackGuardEnv {
  pushState: (state: unknown) => void;
  back: () => void;
  currentState: () => unknown;
  onPop: (cb: (state: unknown) => void) => () => void;
  onGesture: (cb: () => void) => () => void;
}

interface GuardMarker {
  khadokPlayGuard: true;
  id: number;
}

function guardId(state: unknown): number | null {
  const marker = state as Partial<GuardMarker> | null;
  return marker?.khadokPlayGuard === true && typeof marker.id === 'number' ? marker.id : null;
}

export function createBackGuardController(env: BackGuardEnv) {
  let seq = 0;
  let owner = 0;
  let active = false;
  let id = 0;
  let armed = false;
  let consumedWhilePaused = false;
  let suppressUntil = 0;
  let isPaused: () => boolean = () => false;
  let pause: () => void = () => {};
  let offPop: (() => void) | null = null;
  let offGesture: (() => void) | null = null;

  const arm = () => {
    env.pushState({ khadokPlayGuard: true, id } satisfies GuardMarker);
    armed = true;
    consumedWhilePaused = false;
  };

  const onPop = (state: unknown) => {
    if (!active) return;
    if (Date.now() < suppressUntil) {
      suppressUntil = 0;
      return;
    }
    if (guardId(state) === id) {
      // Forward navigation back into the guard entry.
      armed = true;
      consumedWhilePaused = false;
      return;
    }
    armed = false;
    if (isPaused()) {
      // Second Back while paused: let the player leave. Re-arm happens on
      // the resume gesture (see onGesture) if they stay and resume.
      consumedWhilePaused = true;
      return;
    }
    pause();
    try {
      arm();
    } catch {
      // History unavailable (sandboxed iframe): Back keeps default behaviour.
    }
  };

  const onGesture = () => {
    if (!active || !consumedWhilePaused || isPaused()) return;
    try {
      arm();
    } catch {
      // As above.
    }
  };

  return {
    install(nextIsPaused: () => boolean, nextPause: () => void): () => void {
      isPaused = nextIsPaused;
      pause = nextPause;
      const myOwner = ++owner;
      if (!active) {
        active = true;
        const existing = guardId(env.currentState());
        try {
          if (existing !== null) {
            id = existing;
            armed = true;
          } else {
            id = ++seq;
            arm();
          }
        } catch {
          active = false;
          return () => {};
        }
        offPop = env.onPop(onPop);
        offGesture = env.onGesture(onGesture);
      } else if (consumedWhilePaused && !isPaused()) {
        // Chapter change while the guard was consumed: re-arm for the new scene.
        try {
          arm();
        } catch {
          // As above.
        }
      }
      return () => {
        if (!active || owner !== myOwner) return; // superseded by a newer scene
        active = false;
        offPop?.();
        offGesture?.();
        offPop = offGesture = null;
        if (armed && guardId(env.currentState()) === id) {
          // Consume our entry so menu Back is normal again. The resulting
          // popstate is suppressed; the timestamp guards against eating a
          // later, genuine Back if the pop never arrives.
          armed = false;
          suppressUntil = Date.now() + 1000;
          env.back();
        }
        consumedWhilePaused = false;
      };
    },
  };
}

let sharedBackGuard: ReturnType<typeof createBackGuardController> | null = null;

export function installBackGuard(isPaused: () => boolean, pause: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  sharedBackGuard ??= createBackGuardController({
    pushState: (state) => history.pushState(state, ''),
    back: () => history.back(),
    currentState: () => history.state,
    onPop: (cb) => {
      const handler = (event: PopStateEvent) => cb(event.state);
      window.addEventListener('popstate', handler);
      return () => window.removeEventListener('popstate', handler);
    },
    onGesture: (cb) => {
      // click/keyup fire after the resume control's own handler, so
      // isPaused() already reflects the resumed state.
      window.addEventListener('click', cb);
      window.addEventListener('keyup', cb);
      return () => {
        window.removeEventListener('click', cb);
        window.removeEventListener('keyup', cb);
      };
    },
  });
  return sharedBackGuard.install(isPaused, pause);
}

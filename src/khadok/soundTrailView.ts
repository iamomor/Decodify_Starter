import { t } from './localization';
import { settings } from '@/systems/Settings';
import { SoundTrail, trailSounds, type TrailSound } from './SoundTrail';

export const soundName = (sound: TrailSound): string =>
  t(sound === 'tin' ? 'trailTin' : sound === 'bell' ? 'trailBell' : 'trailBowl');
function soundIcon(sound: TrailSound): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 40 40');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('width', '36'); svg.setAttribute('height', '36');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', sound === 'tin'
    ? 'M10 10 Q20 5 30 10 L30 31 Q20 36 10 31 Z M10 10 Q20 15 30 10 M11 20 L29 20 M11 26 L29 26'
    : sound === 'bell'
      ? 'M8 29 L12 23 V17 A8 8 0 0 1 28 17 V23 L32 29 Z M17 33 Q20 39 23 33 M20 9 V5'
      : 'M5 17 H35 Q32 33 20 33 Q8 33 5 17 Z M6 17 Q20 23 34 17');
  path.setAttribute('stroke', 'currentColor'); path.setAttribute('fill', 'none');
  path.setAttribute('stroke-width', '2'); path.setAttribute('stroke-linejoin', 'round');
  svg.append(path); return svg;
}
/** Stall order rotates per latch so memorised positions do not solve it. */
export const stallOrder: readonly (readonly TrailSound[])[] = [
  ['tin', 'bell', 'bowl'],
  ['bell', 'bowl', 'tin'],
  ['bowl', 'tin', 'bell'],
];

/**
 * Saiful's Kanamachhi: Mimo's eyes are tied with a gamchha. Saiful taps the
 * tin, bell and bowl; the player listens, remembers, then touches them back.
 * Practice and the peek hint keep the trail visible for accessibility.
 */
export function soundTrailView(
  trail: SoundTrail,
  choose: (sound: TrailSound) => void,
  advance: () => void,
  assist: () => void,
  playSound: (sound: TrailSound) => void = () => {},
): { element: HTMLElement; refresh: () => void; beginListening: () => void } {
  const element = document.createElement('section');
  element.className = 'khadok-sound-trail khadok-kanamachhi';
  element.setAttribute('aria-label', t('trailTitle'));
  const gamchha = document.createElement('div');
  gamchha.className = 'khadok-gamchha';
  gamchha.setAttribute('aria-hidden', 'true');
  const chant = document.createElement('p');
  chant.className = 'khadok-kanamachhi-chant';
  chant.textContent = t('kanamachhiChant');
  const heading = document.createElement('p');
  const sequence = document.createElement('ol');
  sequence.className = 'khadok-trail-sequence';
  sequence.setAttribute('aria-label', t('trailSequence'));
  const feedback = document.createElement('p');
  feedback.className = 'khadok-trail-feedback';
  feedback.setAttribute('role', 'status');
  feedback.setAttribute('aria-atomic', 'true');
  const choices = document.createElement('div');
  choices.className = 'khadok-trail-choices';
  const buttons = new Map<TrailSound, HTMLButtonElement>();
  for (const sound of trailSounds) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.sound = sound;
    button.append(soundIcon(sound), document.createElement('span'));
    button.onclick = () => choose(sound);
    buttons.set(sound, button);
  }
  const next = document.createElement('button');
  next.type = 'button'; next.className = 'khadok-trail-next';
  const replay = document.createElement('button');
  replay.type = 'button'; replay.className = 'khadok-kanamachhi-replay';
  replay.textContent = t('kanamachhiReplay');
  const hint = document.createElement('button');
  hint.type = 'button'; hint.textContent = t('trailHint');
  let revealed = false;
  let wrongs = 0;
  let lastWrongAt = -1;
  let timers: ReturnType<typeof setTimeout>[] = [];
  const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };
  function beginListening(): void {
    clearTimers();
    trail.listen();
    refresh();
    const stepMs = settings.reducedFx ? 420 : 640;
    trail.sequence.forEach((sound, i) => {
      timers.push(setTimeout(() => {
        if (!element.isConnected || trail.phase !== 'listening') return;
        sequence.querySelectorAll('li').forEach((li, j) =>
          li.classList.toggle('khadok-tapping', j === i));
        buttons.forEach((b, s) => b.classList.toggle('khadok-tapping', s === sound));
        playSound(sound);
      }, 350 + i * stepMs));
    });
    timers.push(setTimeout(() => {
      if (!element.isConnected || trail.phase !== 'listening') return;
      trail.beginInput();
      refresh();
      buttons.get(stallOrder[trail.progress.round % 3][0])?.focus({ preventScroll: true });
    }, 350 + trail.sequence.length * stepMs + 250));
  }
  next.onclick = () => { advance(); if (trail.phase === 'input') beginListening(); };
  replay.onclick = () => { if (trail.phase === 'input') beginListening(); };
  hint.onclick = () => {
    assist();
    revealed = true;
    feedback.textContent = t('trailHintReply', { sound: soundName(trail.expected ?? 'tin') });
    refresh(true);
    buttons.get(trail.expected ?? 'tin')?.focus({ preventScroll: true });
  };
  element.append(gamchha, chant, heading, sequence, feedback, choices, next, replay, hint);
  function refresh(keepFeedback = false): void {
    const listening = trail.phase === 'listening';
    const input = trail.phase === 'input';
    element.dataset.phase = trail.phase;
    heading.textContent = trail.practice ? t('trailPractice') : t('kanamachhiLatch', {
      count: trail.progress.round + 1, total: trail.progress.totalRounds,
    });
    const masked = !trail.practice && !revealed && !listening;
    sequence.replaceChildren(...trail.sequence.map((sound, i) => {
      const item = document.createElement('li');
      const done = i < trail.index;
      const hidden = masked && !done;
      item.append(soundIcon(sound), hidden ? '🐾 ?' : `${done ? '✓ ' : ''}${soundName(sound)}`);
      if (hidden) item.querySelector('svg')?.setAttribute('class', 'khadok-masked-icon');
      if (i === trail.index && input) item.setAttribute('aria-current', 'step');
      item.dataset.done = String(done);
      item.dataset.sound = sound;
      item.dataset.masked = String(hidden);
      return item;
    }));
    if (!keepFeedback) {
      if (trail.feedback === 'wrong' && input && lastWrongAt !== trail.progress.misses) { wrongs++; lastWrongAt = trail.progress.misses; }
      feedback.textContent = listening
        ? t('kanamachhiListen')
        : t(trail.phase === 'success'
          ? trail.feedback === 'practice' ? 'trailPracticeDone' : 'trailLatchDone'
          : trail.feedback === 'wrong' ? (wrongs > 1 ? 'kanamachhiWrongTwo' : 'trailWrong')
            : trail.feedback === 'right' ? 'trailRight' : 'trailInstructions');
    }
    const order = trail.practice ? trailSounds : stallOrder[trail.progress.round % 3];
    choices.replaceChildren(...order.map((sound, index) => {
      const button = buttons.get(sound)!;
      button.setAttribute('aria-keyshortcuts', String(index + 1));
      button.querySelector('span')!.textContent = `${index + 1} · ${soundName(sound)}`;
      button.disabled = !input;
      button.classList.remove('khadok-tapping');
      return button;
    }));
    choices.hidden = !(input || listening);
    replay.hidden = !input;
    hint.hidden = !input;
    next.hidden = input || listening;
    next.disabled = input || listening;
    next.textContent = t(trail.phase === 'ready' ? trail.practice ? 'trailStart' : 'trailResume' : 'trailNext');
    if (trail.phase === 'success') next.focus({ preventScroll: true });
  }
  refresh();
  // Resuming from pause mid-listen replays Saiful's taps from the top.
  if (trail.phase === 'listening') beginListening();
  return { element, refresh, beginListening };
}

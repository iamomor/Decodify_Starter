import arrivalCoughUrl from './audio/mimo-arrival-cough.mp3';
import { t } from './localization';
import fallUrl from './audio/mimo-fall.mp3';
let fallingVoice: HTMLAudioElement | undefined;
let lastFallVoice = -10000;
if (typeof document !== 'undefined') {
  document.addEventListener('keydown', (e) => {
    if (e.code === 'KeyP' || e.code === 'Escape') fallingVoice?.pause();
  });
  document.addEventListener('pointerdown', (e) => {
    const b = (e.target as Element)?.closest?.('button');
    if (b && [t('pause'), t('menuReturn')].includes(b.textContent?.trim() ?? ''))
      fallingVoice?.pause();
  });
}

import crowdUrl from './audio/boli-crowd.mp3';
import { audio } from '@/systems/Audio';
import { settings } from '@/systems/Settings';
import { beatLength, marketBeatPitch, marketScore, midiPitch } from './marketScore';
import { stairScore } from './stairScore';
import { lobbyScore } from './lobbyScore';
import { holdAudioParam } from './audioAutomation';
import { campaignMusic } from './CampaignMusic';
import type { MusicTheme } from './CampaignMusic';

export const mixChannels = ['music', 'ambience', 'effects'] as const;
type Channel = (typeof mixChannels)[number];
type Mix = Record<Channel, number>;

const mixKey = 'khadok.mix.v1';
const defaults: Mix = { music: 0.48, ambience: 0.57, effects: 0.78 };
const levels = { ...defaults };
try {
  const stored = JSON.parse(localStorage.getItem(mixKey) ?? '{}') as Partial<Mix> | null;
  for (const channel of mixChannels) {
    const value = stored?.[channel];
    if (typeof value === 'number' && value >= 0 && value <= 1) levels[channel] = value;
  }
} catch {
  /* Default to the comfortable mix if storage is unavailable. */
}

export class StreetAudio {
  private forcedTheme?: MusicTheme;
  setTheme(theme: MusicTheme) {
    this.forcedTheme = theme;
  }
  private cheers?: HTMLAudioElement;
  private arrivalClip?: HTMLAudioElement;
  arrivalCough() {
    if (settings.muted || !levels.effects || this.arrivalClip) return;
    const clip = (this.arrivalClip = new Audio(arrivalCoughUrl));
    clip.volume = levels.effects * 0.46;
    void clip.play().catch(() => {});
  }
  cheer() {
    if (settings.muted || !levels.effects) return;
    const clip = (this.cheers = new Audio(crowdUrl));
    clip.volume = levels.effects;
    void clip.play().catch(() => {});
  }
  fallVoice() {
    if (settings.muted || !levels.effects || performance.now() - lastFallVoice < 1800) return;
    lastFallVoice = performance.now();
    fallingVoice?.pause();
    fallingVoice = new Audio(fallUrl);
    fallingVoice.volume = levels.effects * 0.78;
    void fallingVoice.play().catch(() => {});
  }
  landingImpact() {
    if (!this.context || !this.drum || settings.muted) return;
    const now = this.context.currentTime;
    this.note(this.drum, 110, 48, now, 0.36, 0.16, 'sine');
    this.note(this.drum, 230, 70, now, 0.16, 0.1, 'triangle');
  }
  rotorCue() {
    if (!this.context || !this.ambience || settings.muted || this.state === 'paused') return;
    const now = this.context.currentTime;
    for (let i = 0; i < 5; i++)
      this.note(this.ambience, 160, 95, now + i * 0.11, 0.08, 0.02, 'triangle');
  }
  private bossMusic = false;
  setBoss(active: boolean): void {
    if (this.bossMusic === active) return;
    this.bossMusic = active;
    this.apply();
  }
  constructor(private readonly theme: 'market' | 'lobby' | 'stairs' = 'market') {}
  private context?: AudioContext;
  private out?: GainNode;
  private music?: GainNode;
  private ambience?: GainNode;
  private drum?: GainNode;
  private readonly scoreNotes = new Map<OscillatorNode, GainNode>();
  private wind?: AudioBufferSourceNode;
  private fan?: OscillatorNode;
  private nextPhrase = 0;
  private nextBird = 0;
  private state: 'intro' | 'playing' | 'dialogue' | 'rhythm' | 'paused' | 'complete' = 'intro';
  private lastMute = settings.muted;

  getLevel(channel: Channel): number {
    return levels[channel];
  }

  setLevel(channel: Channel, level: number): void {
    levels[channel] = Math.max(0, Math.min(1, level));
    try {
      localStorage.setItem(mixKey, JSON.stringify(levels));
    } catch {
      /* Keep session levels. */
    }
    this.apply();
  }

  sync(state: StreetAudio['state']): void {
    if (this.arrivalClip) {
      this.arrivalClip.volume = settings.muted ? 0 : levels.effects * 0.46;
      if (state === 'paused' || document.hidden) this.arrivalClip.pause();
    }
    if (fallingVoice) {
      fallingVoice.volume = settings.muted ? 0 : levels.effects * 0.78;
      if (document.hidden) fallingVoice.pause();
    }

    campaignMusic.sync(
      this,
      this.forcedTheme ?? (this.bossMusic ? 'boss' : 'journey'),
      levels.music,
      settings.muted || state === 'paused',
      state === 'dialogue' || state === 'rhythm',
    );
    if (this.cheers) {
      this.cheers.volume = settings.muted ? 0 : levels.effects;
      if (state === 'paused' || this.cheers.ended) {
        this.cheers.pause();
        this.cheers = undefined;
      }
    }
    if (!this.context) this.open();
    if (!this.context || !this.out || !this.music || !this.ambience) return;
    if (this.state !== state || this.lastMute !== settings.muted) {
      this.fadeScore();
      this.nextPhrase = this.context.currentTime;
      this.state = state;
      this.lastMute = settings.muted;
      this.apply();
    }
    if (settings.muted || state === 'paused') return;
    const now = this.context.currentTime;
    // The user-supplied recordings own the music bus; original effects/ambience stay.
    if (now >= this.nextBird && state === 'playing') {
      this.nextBird = now + 7.5;
      if (this.theme !== 'market') {
        this.note(this.ambience, 760, 710, now, 0.035, 0.028, 'triangle');
        this.note(this.ambience, 710, 680, now + 0.7, 0.035, 0.025, 'triangle');
      } else {
        this.note(this.ambience, 1310, 2180, now, 0.085, 0.04, 'sine');
        this.note(this.ambience, 2010, 1480, now + 0.13, 0.11, 0.035, 'sine');
      }
    }
  }

  private playPhrase(section: keyof typeof marketScore, now: number): void {
    if (!this.music) return;
    const score =
      this.theme === 'stairs' ? stairScore : this.theme === 'lobby' ? lobbyScore : marketScore;
    for (const [offset, midi] of score[section]) {
      const at = now + offset * beatLength;
      const pitch = midiPitch(midi);
      // Flute-like lead with a light plucked octave.
      this.note(
        this.music,
        pitch * 0.991,
        pitch,
        at,
        0.28,
        this.theme !== 'market' ? 0.075 : 0.115,
        'sine',
        true,
      );
      this.note(this.music, pitch * 2, pitch * 2, at, 0.11, 0.035, 'triangle', true);
    }
    const groups = section === 'street' ? [0, 3, 6, 9, 12, 15, 18, 21] : [0, 3, 6, 9, 12];
    for (const [index, offset] of groups.entries()) {
      const at = now + offset * beatLength;
      const pitch = midiPitch(index % 2 ? 45 : 50);
      this.note(this.music, pitch, pitch, at, 0.31, 0.11, 'triangle', true);
      this.note(this.music, 144, index % 2 ? 118 : 66, at, 0.12, 0.075, 'sine', true);
    }
  }

  rhythmCue(round: number, hit: number): void {
    if (!this.context || !this.drum || settings.muted || this.state === 'paused') return;
    const now = this.context.currentTime;
    const pitch = marketBeatPitch(round, hit);
    this.percussion(hit % 2 === 0, now);
    this.note(this.drum, pitch, pitch * 0.997, now, 0.21, 0.09, 'triangle');
    this.note(this.drum, hit % 2 ? 200 : 145, hit % 2 ? 130 : 68, now, 0.12, 0.19, 'sine');
  }

  /** Original dry hand-drum transient; no samples or third-party recording. */
  private percussion(bass: boolean, start: number): void {
    if (!this.context || !this.drum) return;
    const ctx = this.context,
      duration = bass ? 0.12 : 0.065;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duration), ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    let seed = bass ? 31 : 59;
    for (let i = 0; i < samples.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      samples[i] = (seed / 2147483648 - 1) * Math.exp(-i / (samples.length * 0.16));
    }
    const source = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      gain = ctx.createGain();
    source.buffer = buffer;
    filter.type = 'bandpass';
    filter.frequency.value = bass ? 420 : 1450;
    filter.Q.value = 0.6;
    gain.gain.value = bass ? 0.22 : 0.15;
    source.connect(filter).connect(gain).connect(this.drum);
    source.start(start);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  rhythmReply(round: number, hit: number): void {
    if (!this.context || !this.drum || settings.muted || this.state === 'paused') return;
    const now = this.context.currentTime;
    const pitch = marketBeatPitch(round, hit);
    this.note(this.drum, pitch * 2, pitch * 2, now, 0.13, 0.13, 'sine');
    this.note(this.drum, 247, 120, now, 0.095, 0.16, 'triangle');
  }

  /** Kanamachhi stall objects: tin tok, bell ting, bowl thum. */
  trailSound(sound: 'tin' | 'bell' | 'bowl'): void {
    if (!this.context || !this.drum || settings.muted || this.state === 'paused') return;
    const now = this.context.currentTime;
    if (sound === 'tin') this.note(this.drum, 620, 480, now, 0.09, 0.14, 'square');
    else if (sound === 'bell') {
      this.note(this.drum, 1568, 1568, now, 0.35, 0.1, 'sine');
      this.note(this.drum, 2093, 2093, now, 0.22, 0.05, 'sine');
    } else this.note(this.drum, 196, 130, now, 0.22, 0.18, 'sine');
  }

  gateChime(count: number): void {
    if (!this.context || !this.drum || settings.muted) return;
    const now = this.context.currentTime;
    const pitch = midiPitch([62, 65, 69][count] ?? 74);
    this.note(this.drum, pitch, pitch, now, 0.5, 0.18, 'sine');
    this.note(this.drum, pitch * 2.76, pitch * 2.76, now, 0.23, 0.045, 'sine');
  }

  pounce(): void {
    this.interaction('pounce');
  }

  interaction(kind: 'paper' | 'parcel' | 'stamp' | 'wrong' | 'pounce' | 'ring'): void {
    if (!this.context || !this.drum || settings.muted || this.state === 'paused') return;
    const now = this.context.currentTime;
    const [from, to, duration, volume] = {
      paper: [720, 420, 0.07, 0.045],
      parcel: [140, 78, 0.1, 0.15],
      stamp: [105, 45, 0.17, 0.25],
      wrong: [190, 160, 0.12, 0.07],
      pounce: [340, 95, 0.18, 0.13],
      ring: [880, 1100, 0.22, 0.09],
    }[kind];
    this.note(this.drum, from, to, now, duration, volume, kind === 'ring' ? 'sine' : 'triangle');
  }

  private fadeScore(): void {
    if (!this.context) return;
    const now = this.context.currentTime;
    for (const [oscillator, gain] of this.scoreNotes) {
      holdAudioParam(gain.gain, now);
      gain.gain.setTargetAtTime(0, now, 0.02);
      oscillator.stop(now + 0.07);
    }
    this.scoreNotes.clear();
  }

  foot(landed: boolean): void {
    if (!this.context || !this.out || settings.muted) return;
    this.note(
      this.out,
      landed ? 100 : 160,
      62,
      this.context.currentTime,
      landed ? 0.095 : 0.053,
      (landed ? 0.16 : 0.045) * levels.effects,
      'triangle',
    );
  }

  destroy(): void {
    this.arrivalClip?.pause();
    this.arrivalClip = undefined;
    this.cheers?.pause();
    campaignMusic.release(this);
    this.fadeScore();
    this.wind?.stop();
    this.fan?.stop();
    this.fan?.disconnect();
    this.out?.disconnect();
    this.context = undefined;
    audio.setVolume(1);
  }

  private open(): void {
    const context = audio.activeContext;
    if (!context) return;
    this.context = context;
    this.out = context.createGain();
    this.out.connect(context.destination);
    this.music = context.createGain();
    this.ambience = context.createGain();
    this.drum = context.createGain();
    this.drum.connect(this.out);
    this.music.connect(this.out);
    this.ambience.connect(this.out);
    const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const samples = buffer.getChannelData(0);
    let seed = 7145;
    let wind = 0;
    for (let i = 0; i < samples.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      wind = wind * 0.95 + (seed / 2147483648 - 1) * 0.05;
      samples[i] =
        wind *
        (this.theme !== 'market' ? 0.13 : 0.37) *
        Math.min(1, i / 100, (samples.length - i - 1) / 100);
    }
    this.wind = context.createBufferSource();
    this.wind.buffer = buffer;
    this.wind.loop = true;
    this.wind.connect(this.ambience);
    this.wind.start();
    if (this.theme !== 'market') {
      this.fan = context.createOscillator();
      this.fan.frequency.value = 50;
      const hum = context.createGain();
      hum.gain.value = 0.012;
      this.fan.connect(hum).connect(this.ambience);
      this.fan.start();
    }
    this.apply();
  }

  private apply(): void {
    campaignMusic.sync(
      this,
      this.forcedTheme ?? (this.bossMusic ? 'boss' : 'journey'),
      levels.music,
      settings.muted || this.state === 'paused',
      this.state === 'rhythm' || this.state === 'dialogue',
    );
    audio.setVolume(levels.effects);
    if (!this.context || !this.out || !this.music || !this.ambience) return;
    const now = this.context.currentTime;
    this.out.gain.setTargetAtTime(settings.muted || this.state === 'paused' ? 0 : 0.48, now, 0.06);
    this.drum?.gain.setTargetAtTime(levels.effects, now, 0.035);
    this.music.gain.setTargetAtTime(
      levels.music * (this.state === 'rhythm' || this.state === 'dialogue' ? 0.13 : 1),
      now,
      0.12,
    );
    this.ambience.gain.setTargetAtTime(
      levels.ambience * (this.state === 'rhythm' || this.state === 'dialogue' ? 0.34 : 1),
      now,
      0.12,
    );
  }

  private note(
    out: GainNode,
    pitch: number,
    endPitch: number,
    start: number,
    duration: number,
    loudness: number,
    type: OscillatorType,
    score = false,
  ): void {
    const ctx = this.context!;
    const oscillator = ctx.createOscillator();
    const shape = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(pitch, start);
    oscillator.frequency.exponentialRampToValueAtTime(endPitch, start + duration);
    shape.gain.setValueAtTime(0.0001, start);
    shape.gain.linearRampToValueAtTime(loudness, start + 0.016);
    shape.gain.linearRampToValueAtTime(0, start + duration);
    oscillator.connect(shape).connect(out);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.01);
    if (score) this.scoreNotes.set(oscillator, shape);
    oscillator.onended = () => {
      this.scoreNotes.delete(oscillator);
      shape.disconnect();
    };
  }
}

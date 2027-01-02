import endingUrl from './audio/cox-ending-user.mp3';
import journeyUrl from './audio/journey-pets-user.mp3';
import bossUrl from './audio/boss-battle-user.mp3';
import folkUrl from './audio/part-one-folk-user.mp3';
import streetUrl from './audio/part-two-street-user.mp3';
import { audio } from '@/systems/Audio';
import { holdAudioParam } from './audioAutomation';

export type MusicTheme = 'journey' | 'boss' | 'folk' | 'street' | 'ending';
/** One pair of players for the whole campaign; scene changes never stack tracks. */
export class CampaignMusic {
  private owner?: object;
  private tracks?: Partial<Record<MusicTheme, { element: HTMLAudioElement; gain: GainNode }>>;
  private makeTrack?: (
    name: MusicTheme,
    url: string,
  ) => { element: HTMLAudioElement; gain: GainNode };
  private context?: AudioContext;
  private pauseTimer?: ReturnType<typeof setTimeout>;
  private targets = { journey: -1, boss: -1, folk: -1, street: -1, ending: -1 };
  private attempted = { journey: 0, boss: 0, folk: 0, street: 0, ending: 0 };
  private seekTo: Partial<Record<MusicTheme, number>> = {};
  endingDelta(clock: number, delta: number) {
    const song = this.tracks?.ending?.element;
    if (
      !song ||
      song.paused ||
      song.seeking ||
      song.readyState < 3 ||
      clock >= 60000 ||
      this.seekTo.ending !== undefined
    )
      return delta;
    const drift = (song.currentTime - 113) * 1000 - clock;
    // Ease picture timing to the score. A long mute or stalled tab instead needs one seek.
    if (Math.abs(drift) > 2400) {
      this.seek('ending', 113 + clock / 1000);
      return delta;
    }
    return delta * Math.max(0.72, Math.min(1.3, 1 + (drift - delta) / 480));
  }
  seek(theme: MusicTheme, seconds: number) {
    if (Number.isFinite(seconds) && seconds >= 0) {
      this.seekTo[theme] = seconds;
      const element = this.tracks?.[theme]?.element;
      if (element && element.readyState > 0) {
        element.currentTime = seconds % element.duration;
        delete this.seekTo[theme];
      }
    }
  }
  private lastSyncKey = '';
  sync(owner: object, theme: MusicTheme, level: number, paused: boolean, duck = false): void {
    // Scenes call sync every frame; when nothing audible changed and the
    // active track is already playing, skip the per-track DOM/gain work.
    const syncKey = theme + '|' + level + '|' + paused + '|' + duck + '|' + document.hidden;
    const active = this.tracks?.[theme]?.element;
    if (
      syncKey === this.lastSyncKey &&
      this.owner === owner &&
      active &&
      (paused || level <= 0 || !active.paused) &&
      this.seekTo[theme] === undefined &&
      theme !== 'street'
    )
      return;
    this.lastSyncKey = syncKey;
    this.owner = owner;
    if (this.pauseTimer) {
      clearTimeout(this.pauseTimer);
      this.pauseTimer = undefined;
    }
    if (!this.tracks && !this.open()) return;
    if (!this.tracks![theme] && this.makeTrack)
      this.tracks![theme] = this.makeTrack(
        theme,
        theme === 'ending' ? endingUrl : theme === 'folk' ? folkUrl : streetUrl,
      );
    const now = this.context!.currentTime;
    for (const name of Object.keys(this.tracks!) as MusicTheme[]) {
      const track = this.tracks![name]!;
      if (this.seekTo[name] !== undefined && track.element.readyState > 0) {
        track.element.currentTime = this.seekTo[name]! % track.element.duration;
        delete this.seekTo[name];
      }
      const edge =
        name === 'street' && Number.isFinite(track.element.duration)
          ? Math.max(
              0,
              Math.min(
                1,
                track.element.currentTime / 0.35,
                (track.element.duration - track.element.currentTime) / 0.45,
              ),
            )
          : 1;
      const target =
        !paused && !document.hidden && name === theme
          ? Math.min(1, Math.max(0, level)) *
            (name === 'ending'
              ? 0.55
              : name === 'boss'
                ? 0.32
                : name === 'folk'
                  ? 0.22
                  : name === 'street'
                    ? 0.28
                    : 0.26) *
            (duck ? 0.38 : 1) *
            edge
          : 0;
      if (this.targets[name] !== target) {
        holdAudioParam(track.gain.gain, now);
        track.gain.gain.linearRampToValueAtTime(target, now + (edge < 1 ? 0.08 : 0.65));
        this.targets[name] = target;
        track.element.dataset.mixGain = String(target);
      }
      if (
        !paused &&
        level > 0 &&
        !document.hidden &&
        name === theme &&
        track.element.paused &&
        performance.now() - this.attempted[name] > 900
      ) {
        this.attempted[name] = performance.now();
        void track.element.play().catch(() => {
          /* Autoplay failure stays silent and retries on input. */
        });
      }
      // Pause immediately for an explicit pause/mute; otherwise allow the crossfade tail.
      if (paused || level <= 0 || document.hidden) {
        if (!track.element.paused) track.element.pause();
      } else if (target === 0 && !track.element.paused && this.targets[theme] > 0) {
        if (track.element.dataset.retiring !== 'true') {
          track.element.dataset.retiring = 'true';
          setTimeout(() => {
            delete track.element.dataset.retiring;
            if (this.targets[name] === 0) track.element.pause();
          }, 700);
        }
      }
    }
  }
  release(owner: object): void {
    if (this.owner !== owner) return;
    this.lastSyncKey = '';
    this.owner = undefined;
    if (this.tracks && this.context)
      for (const name of Object.keys(this.tracks) as MusicTheme[]) {
        const gain = this.tracks[name]!.gain.gain;
        holdAudioParam(gain, this.context.currentTime);
        gain.setTargetAtTime(0, this.context.currentTime, 0.12);
        this.targets[name] = 0;
      }
    this.pauseTimer = setTimeout(() => {
      if (!this.owner && this.tracks)
        for (const track of Object.values(this.tracks)) track.element.pause();
    }, 700);
  }
  private open(): boolean {
    const context = audio.activeContext;
    if (!context || typeof context.createMediaElementSource !== 'function') return false;
    try {
      const make = (name: MusicTheme, url: string) => {
        const element = new Audio(url);
        element.loop = true;
        element.preload = 'metadata';
        element.hidden = true;
        element.dataset.khadokTrack = name;
        element.setAttribute('aria-hidden', 'true');
        const source = context.createMediaElementSource(element),
          hp = context.createBiquadFilter(),
          bass = context.createBiquadFilter(),
          compressor = context.createDynamicsCompressor(),
          gain = context.createGain();
        hp.type = 'highpass';
        hp.frequency.value = 120;
        hp.Q.value = 0.7;
        bass.type = 'lowshelf';
        bass.frequency.value = 180;
        bass.gain.value = -8;
        compressor.threshold.value = -20;
        compressor.knee.value = 20;
        compressor.ratio.value = 3;
        compressor.attack.value = 0.02;
        compressor.release.value = 0.2;
        gain.gain.value = 0;
        source
          .connect(hp)
          .connect(bass)
          .connect(compressor)
          .connect(gain)
          .connect(context.destination);
        document.body.append(element);
        return { element, gain };
      };
      this.context = context;
      this.makeTrack = make;
      this.tracks = { journey: make('journey', journeyUrl), boss: make('boss', bossUrl) };
      document.addEventListener('visibilitychange', () => {
        if (document.hidden && this.tracks)
          for (const t of Object.values(this.tracks)) t.element.pause();
      });
      return true;
    } catch {
      return false;
    }
  }
}
export const campaignMusic = new CampaignMusic();

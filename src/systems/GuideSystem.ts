import { bus } from '@/core/EventBus';
import { requestHint, type HintFetch } from '@/ai/hintClient';
import {
  hasGuide,
  localStrategy,
  sectionAt,
  sectionById,
  stateSignature,
  strategyById,
  type GuideState,
} from '../guide/guide';
import type { GuideSection } from '../guide/sections';
import type { Player } from '@/entities/Player';
import type { GameScene } from '@/scenes/GameScene';

const TOAST_MS = 7000;
/** Deaths in one section before the guide offers help. */
export const STUCK_DEATHS = 2;
/** Minimum time between provider requests from this browser. */
export const REQUEST_COOLDOWN_MS = 15_000;
/** After a failed request, do not try again for this long. */
const FAILURE_BACKOFF_MS = 45_000;

/** Deaths per `level:section`. Lives across scene restarts, cleared per level. */
const deaths = new Map<string, number>();
let deathsLevel = '';

function deathsKey(levelId: string, sectionId: string): string {
  return `${levelId}:${sectionId}`;
}

/**
 * Signal Guide runtime. H shows an authored hint at once. If a request to
 * /api/hint succeeds and returns a strategy that belongs to the current
 * section, the hint is replaced by that authored text, labelled "AI Guide".
 *
 * Nothing here awaits the network inside the game loop: the request runs in
 * the background, and a response is applied only if nothing has changed since
 * it was sent (`token`).
 */
export class GuideSystem {
  private section?: GuideSection;
  private shown: string[] = [];
  /** Bumped on death, section change, new request and shutdown: stale results are dropped. */
  private token = 0;
  private destroyed = false;
  private offered = new Set<string>();
  private nextRequestAt = 0;
  private cache = new Map<string, { id: string; at: number }>();
  private unavailable = false;
  private tileX = 0;

  constructor(
    private scene: GameScene,
    private fetchHint: HintFetch = requestHint,
    private now: () => number = () => Date.now(),
  ) {
    if (deathsLevel !== scene.levelDef.id) {
      deaths.clear();
      deathsLevel = scene.levelDef.id;
    }
    scene.input.keyboard?.on('keydown-H', this.onKey);
  }

  /** Call every frame while the player is alive. */
  update(player: Player): void {
    if (!hasGuide(this.scene.levelDef.id)) return;
    this.tileX = Math.floor(player.x / this.scene.level.tileSize);
    const section = sectionAt(this.scene.levelDef.id, this.tileX);
    if (section?.id === this.section?.id) return;

    this.section = section;
    this.shown = [];
    this.token += 1;
    if (!section) return;

    const count = this.deathCount(section);
    if (count >= STUCK_DEATHS && !this.offered.has(section.id)) {
      this.offered.add(section.id);
      // After the level's own start hint (shown at 400 ms) so it is not overwritten.
      this.scene.time.delayedCall(900, () => {
        if (!this.destroyed && this.section?.id === section.id) this.say('Stuck here? Press H for a hint.');
      });
    }
  }

  /** The player just died where they stood. */
  onDeath(): void {
    this.token += 1;
    const section = this.section;
    if (!section) return;
    const key = deathsKey(this.scene.levelDef.id, section.id);
    deaths.set(key, (deaths.get(key) ?? 0) + 1);
  }

  /** The level was finished: forget its deaths. */
  onComplete(): void {
    deaths.clear();
  }

  destroy(): void {
    this.destroyed = true;
    this.token += 1;
    this.scene.input.keyboard?.off('keydown-H', this.onKey);
  }

  private deathCount(section: GuideSection): number {
    return deaths.get(deathsKey(this.scene.levelDef.id, section.id)) ?? 0;
  }

  private state(section: GuideSection): GuideState {
    const snap = this.scene.signals.snapshot(this.scene.player);
    return { deaths: this.deathCount(section), nearRelay: snap.nearRelay, channels: snap.channels };
  }

  private say(text: string): void {
    bus.emit('toast', { text, ms: TOAST_MS });
  }

  private onKey = (event: KeyboardEvent): void => {
    if (event.repeat || this.destroyed || this.scene.scene.isPaused()) return;
    this.hint();
  };

  /** Show the authored hint now; maybe ask the model to pick a better one. */
  hint(): void {
    const levelId = this.scene.levelDef.id;
    if (!hasGuide(levelId)) {
      this.say('The Signal Guide helps in the relay levels (1-3 and 1-4).');
      return;
    }
    const section = this.section ?? sectionAt(levelId, this.tileX);
    if (!section) return;

    const state = this.state(section);
    const signature = stateSignature(section.id, state);
    const cached = this.cache.get(signature);
    const cachedStrategy = cached && this.now() - cached.at < REQUEST_COOLDOWN_MS * 2 ? strategyById(section, cached.id) : null;

    // Same situation as a hint we already got: reuse it, no request.
    if (cachedStrategy) {
      this.display('AI Guide', section, cachedStrategy.id);
      return;
    }

    const local = localStrategy(section, state, this.shown);
    this.display('Guide', section, local.id);

    if (this.unavailable || this.now() < this.nextRequestAt) return;
    this.nextRequestAt = this.now() + REQUEST_COOLDOWN_MS;
    this.token += 1;
    void this.askModel(section, state, signature, this.token);
  }

  private display(label: 'Guide' | 'AI Guide', section: GuideSection, id: string): void {
    const strategy = strategyById(section, id);
    if (!strategy) return;
    this.shown = [...this.shown, id].slice(-3);
    this.say(`${label}: ${strategy.text}`);
  }

  private async askModel(section: GuideSection, state: GuideState, signature: string, token: number): Promise<void> {
    const id = await this.fetchHint({
      levelId: this.scene.levelDef.id,
      sectionId: section.id,
      state,
      shown: this.shown,
    });

    // Reject anything that arrived after a death, restart, section change or exit.
    if (this.destroyed || token !== this.token || this.section?.id !== section.id) return;
    const verified = id ? strategyById(sectionById(this.scene.levelDef.id, section.id) ?? section, id) : null;
    if (!verified) {
      if (id === null) this.nextRequestAt = this.now() + FAILURE_BACKOFF_MS;
      return;
    }

    this.cache.set(signature, { id: verified.id, at: this.now() });
    this.display('AI Guide', section, verified.id);
  }
}

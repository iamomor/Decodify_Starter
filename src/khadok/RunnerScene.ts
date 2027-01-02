import planeArt from './art/paper-plane-v2.webp';
import ladyV2 from './art/lady-don-actions-v2.webp';
import ladyGiftV2 from './art/lady-don-reference-v2.webp';
import { pauseFact } from './pauseFact';
import coxWalk from './art/cox-pair-v3.webp';
import coxReact from './art/cox-reactions.webp';
import { BeachWalk } from './BeachWalk';
import { castPortraits } from './castAssets';
import ring from './art/boli-night.webp';
import boxing from './art/boli-mimo.webp';
import Phaser from 'phaser';
import { SCENES } from '@/config/game';
import { settings } from '@/systems/Settings';
import { input } from '@/systems/InputManager';
import { khadokProgress } from './progress';
import { StreetAudio } from './StreetAudio';
import { campaignMusic } from './CampaignMusic';
import { settingsView } from './settingsView';
import { chapterPreferences } from './preferences';
import { language, t, th } from './localization';
import { captionReadingMs } from './textSurface';
import { hintMode } from './inputHints';
import { chasePoint, chasePair } from './runnerCamera';
import { RunnerCinema } from './RunnerCinema';
import { RunnerStreet } from './RunnerStreet';
import {
  RUNNER_SCENE,
  RunnerModel,
  freshRunner,
  CHASE_MS,
  HELICOPTER,
  FLIGHT_MS,
  inPursuit,
  routeSection,
  type HazardKind,
  type RunnerStage,
} from './runnerState';
import cats from './art/runner-cats-v3.webp';
import ladyRun from './art/lady-don-run-v2.webp';
import catActions from './art/runner-actions-v2.webp';
import props from './art/runner-props-v1.webp';
import { chapterOneCast } from './castAssets';
import tukiSide from './art/tuktuki-v2.webp';
import children from './art/runner-children-v1.webp';
import tomtom from './art/runner-tanim-v1.webp';
import helicopter from './art/kuni-cockpit.webp';
import harbour from './art/chittagong-port.webp';
import { volley, pier } from './runnerFlight';
import tanisha from './art/tanisha-lift-v2.webp';
import d0 from './art/runner-roof-v3.webp';
import d1 from './art/runner-home-v3.webp';
import d2 from './art/runner-market-v3.webp';
import d3 from './art/runner-avenue-v3.webp';
import n0 from './art/runner-harbour-v3.webp';
import n1 from './art/runner-rain-v3.webp';
import n2 from './art/runner-night-v3.webp';
import n3 from './art/runner-night-3-v2.webp';
import './runner.css';
import { installBackGuard } from './stage';
import { evictTextures } from './textureEviction';
const plates = [d0, d1, d2, d3, n0, n1, n2, n3, harbour];
type Action = 'left' | 'right' | 'jump' | 'duck' | 'echo' | 'pounce' | 'punch' | 'vanish' | 'kick';
const shortLabels = {
  left: 'runnerShortleft',
  right: 'runnerShortright',
  jump: 'runnerShortjump',
  duck: 'runnerShortduck',
  echo: 'runnerShortecho',
  pounce: 'runnerShortpounce',
  punch: 'runnerShortpunch',
  vanish: 'runnerShortvanish',
  kick: 'boliKick',
} as const;
/** Dedicated perspective presentation; shared Phaser/audio/progression remain. */
export class RunnerScene extends Phaser.Scene {
  model!: RunnerModel;
  private music = new StreetAudio('stairs');
  private root!: HTMLElement;
  private back!: Phaser.GameObjects.Image;
  private previousBack!: Phaser.GameObjects.Image;
  private gfx!: Phaser.GameObjects.Graphics;
  private mimo!: Phaser.GameObjects.Sprite;
  private tuki!: Phaser.GameObjects.Sprite;
  private lady!: Phaser.GameObjects.Sprite;
  private planeInk!: Phaser.GameObjects.Graphics;
  private plane!: Phaser.GameObjects.Image;
  private heli!: Phaser.GameObjects.Image;
  private pool: Phaser.GameObjects.Image[] = [];
  cinema!: RunnerCinema;
  private street!: RunnerStreet;
  private pursuerSide = 0;
  private stats!: HTMLElement;
  private notice!: HTMLElement;
  private caption!: HTMLElement;
  private skip!: HTMLButtonElement;
  private bar!: HTMLProgressElement;
  private pressure!: HTMLProgressElement;
  private actions = new Map<Action, HTMLButtonElement>();
  private modal = false;
  private failedAssets = false;
  private priorSize = { width: 960, height: 540 };
  private accumulator = 0;
  private savedMs = 0;
  private lastStage: RunnerStage = 'montage';
  private lastArt = -1;
  private dissolve = 1;
  private rotorMs = 0;
  private fired = -1;
  private retries = 0;
  private banterMs = 10000;
  private lastOutcomeId = 0;
  private abilityFx = { name: '', remaining: 0 };
  private fishFxMs = 0;
  private captionMs = 0;
  private finaleCheckpoint = -1;
  private ended = false;
  private film?: BeachWalk;
  private cheered = false;
  private endingStarted = false;
  private readonly directions = new Map<number | string, number>();
  private held = 0;
  private swipe?: { x: number; y: number; id: number };
  private direction(source: number | string, value: number) {
    if (value) this.directions.set(source, value);
    else this.directions.delete(source);
    this.held = [...this.directions.values()].at(-1) ?? 0;
  }
  private clearGestures() {
    this.directions.clear();
    this.held = 0;
    this.swipe = undefined;
  }
  private controlLabel(label: string) {
    return hintMode() === 'touch' ? label.split(' · ')[0] : label;
  }
  private ringLayout(w: number, h: number) {
    // Keep the same footing through the arrival, bout and victory cuts.
    const portrait = h >= w;
    const ratio = this.renderScale;
    const rows = portrait && w <= 690 * ratio ? 3 : !portrait && w <= 510 * ratio ? 2 : 1;
    const floor = Math.min(h * (portrait ? 0.69 : 0.775), h - (rows * 54 + 19) * ratio);
    return { floor, unit: Math.min(h, w * 0.95, Math.max(120 * ratio, (floor - 76 * ratio) * 2)) };
  }
  private renderScale = 1;
  private orientation = false;
  private viewport = '';
  constructor() {
    super(RUNNER_SCENE);
  }
  preload() {
    this.failedAssets = false;
    const fail = () => (this.failedAssets = true);
    this.load.on('loaderror', fail);
    this.load.once('complete', () => this.load.off('loaderror', fail));
    RunnerCinema.preload(this);
    if (!this.textures.exists('runner.plane')) this.load.image('runner.plane', planeArt);
    if (!this.textures.exists('boli.gift'))
      this.load.spritesheet('boli.gift', ladyGiftV2, { frameWidth: 887, frameHeight: 887 });
    if (!this.textures.exists('boli.lady.v2'))
      this.load.spritesheet('boli.lady.v2', ladyV2, { frameWidth: 512, frameHeight: 512 });
    if (!this.textures.exists('cox.walk')) this.load.image('cox.walk', coxWalk);
    if (!this.textures.exists('cox.react')) this.load.image('cox.react', coxReact);
    if (!this.textures.exists('boli.ring')) this.load.image('boli.ring', ring);
    if (!this.textures.exists('boli.cat'))
      this.load.spritesheet('boli.cat', boxing, { frameWidth: 512, frameHeight: 512 });

    plates.forEach((url, i) => {
      if (!this.textures.exists('runner.plate.' + i)) this.load.image('runner.plate.' + i, url);
    });
    for (const [key, url, w, h] of [
      ['runner.cats', cats, 384, 480],
      ['runner.children', children, 384, 640],
      ['runner.lady-run', ladyRun, 384, 512],
      ['runner.tanisha', tanisha, 320, 640],
    ] as const)
      if (!this.textures.exists(key))
        this.load.spritesheet(key, url, { frameWidth: w, frameHeight: h });
    if (!this.textures.exists('runner.cat-actions'))
      this.load.spritesheet('runner.cat-actions', catActions, {
        frameWidth: 384,
        frameHeight: 480,
      });
    if (!this.textures.exists('runner.props'))
      this.load.spritesheet('runner.props', props, { frameWidth: 384, frameHeight: 384 });
    if (!this.textures.exists(chapterOneCast.mimo.key))
      this.load.spritesheet(chapterOneCast.mimo.key, chapterOneCast.mimo.url, {
        frameWidth: 384,
        frameHeight: 240,
      });
    if (!this.textures.exists('runner.tuki-side'))
      this.load.spritesheet('runner.tuki-side', tukiSide, { frameWidth: 384, frameHeight: 240 });
    for (const [key, url] of [
      ['runner.tomtom', tomtom],
      ['runner.heli', helicopter],
    ] as const)
      if (!this.textures.exists(key)) this.load.image(key, url);
  }
  create() {
    khadokProgress.refresh();
    if (!khadokProgress.rooftopReached) {
      this.scene.start(SCENES.TITLE);
      return;
    }
    khadokProgress.beginPartTwo();
    this.finaleCheckpoint = -1;
    this.lastStrike = 0;
    this.model = new RunnerModel(khadokProgress.partTwo!, {
      echo: khadokProgress.echoMeow,
      pounce: khadokProgress.pounce,
      punch: khadokProgress.slidePunch,
      vanish: khadokProgress.vanish,
    });
    this.music = new StreetAudio('stairs');
    this.modal = false;
    this.ended = false;
    this.film = undefined;
    this.cheered = false;
    this.arrivalPlayed = false;
    this.endingStarted = false;
    this.clearGestures();
    this.accumulator = this.savedMs = 0;
    this.lastOutcomeId = this.fishFxMs = 0;
    this.abilityFx = { name: '', remaining: 0 };
    this.banterMs = 10000;
    this.rotorMs = 0;
    this.fired = -1;
    this.pursuerSide = this.model.state.lane;
    this.lastStage = this.model.state.stage;
    this.lastArt = -1;
    this.pool = [];
    this.actions.clear();
    campaignMusic.seek(
      this.model.state.stage === 'montage'
        ? 'folk'
        : this.model.state.stage === 'finale'
          ? 'boss'
          : 'street',
      this.model.state.stage === 'finale'
        ? 0
        : this.model.state.stage === 'montage'
          ? this.model.state.clock / 1000 + 0.7
          : (this.model.state.elapsed + this.model.state.clock) / 1000,
    );
    this.priorSize = { width: this.scale.gameSize.width, height: this.scale.gameSize.height };
    this.back = this.add.image(0, 0, 'runner.plate.0').setOrigin(0);
    this.previousBack = this.add.image(0, 0, 'runner.plate.0').setOrigin(0).setVisible(false);
    this.hitInk = this.add.graphics().setDepth(40);
    this.gfx = this.add.graphics().setDepth(5);
    this.mimo = this.add.sprite(0, 0, 'runner.cats', 0).setOrigin(0.5, 0.96).setDepth(30);
    this.tuki = this.add.sprite(0, 0, 'runner.cats', 4).setOrigin(0.5, 0.96).setDepth(29);
    this.lady = this.add.sprite(0, 0, 'runner.lady-run', 0).setOrigin(0.5, 1).setDepth(8);
    this.planeInk = this.add.graphics().setDepth(28);
    this.plane = this.add
      .image(0, 0, 'runner.plane')
      .setOrigin(0.5, 0.7)
      .setDepth(27)
      .setVisible(false);
    this.heli = this.add.image(0, 0, 'runner.heli').setDepth(12);
    this.street = new RunnerStreet(this);
    this.cinema = new RunnerCinema(this);
    this.buildUI();
    this.viewport = '';
    this.resize();
    let resizeFrame = 0;
    const resize = () => {
      const next = innerHeight > innerWidth;
      if (next !== this.orientation && !this.modal) this.pause();
      this.orientation = next;
      if (!resizeFrame) resizeFrame = requestAnimationFrame(() => {
        resizeFrame = 0;
        this.resize();
      });
    };
    this.orientation = innerHeight > innerWidth;
    window.addEventListener('resize', resize);
    const hidden = () => {
      if (document.hidden && !this.modal) this.pause();
    };
    document.addEventListener('visibilitychange', hidden);
    const key = (e: KeyboardEvent) => this.key(e);
    window.addEventListener('keydown', key);
    const release = (e: KeyboardEvent) => {
      if (this.directions.has(e.code)) this.direction(e.code, 0);
    };
    window.addEventListener('keyup', release);
    const down = (e: PointerEvent) => {
      if (this.modal || this.swipe || this.model.state.stage !== 'chase' || this.model.state.takeoff) return;
      if (!(e.target as HTMLElement).closest('button,input,.runner-dialog'))
        this.swipe = { x: e.clientX, y: e.clientY, id: e.pointerId };
    };
    // Act at the threshold, without waiting for the thumb to leave the glass.
    const steer = (e: PointerEvent) => {
      const pointer = this.swipe;
      if (!pointer || pointer.id !== e.pointerId) return;
      const dx = e.clientX - pointer.x,
        dy = e.clientY - pointer.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
      this.swipe = undefined;
      if (Math.abs(dx) > Math.abs(dy)) this.act(dx < 0 ? 'left' : 'right');
      else this.act(dy < 0 ? 'jump' : 'duck');
    };
    const cancel = (e: PointerEvent) => {
      if (this.swipe?.id === e.pointerId) this.swipe = undefined;
      if (this.directions.has(e.pointerId)) this.direction(e.pointerId, 0);
    };
    const up = (e: PointerEvent) => { steer(e); cancel(e); };
    const blur = () => this.clearGestures();
    window.addEventListener('blur', blur);
    window.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', steer);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    const removeBackGuard = installBackGuard(
      () => this.modal,
      () => this.pause(),
    );
    this.events.once('shutdown', () => {
      removeBackGuard();
      evictTextures(this, ['runner.', 'boli.', 'cox.', 'cinema.']);
      this.save();
      this.root.remove();
      this.music.destroy();
      input.releaseAll();
      window.removeEventListener('resize', resize);
      cancelAnimationFrame(resizeFrame);
      window.removeEventListener('keydown', key);
      window.removeEventListener('keyup', release);
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', steer);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('blur', blur);
      this.scale.setGameSize(this.priorSize.width, this.priorSize.height);
    });
    if (this.failedAssets) {
      this.modal = true;
      this.panel(
        t('loadError'),
        [],
        [
          {
            label: t('retry'),
            run: () => {
              const u = new URL(location.href);
              u.searchParams.set('khadok-retry', 'part-two');
              location.replace(u);
            },
          },
          { label: t('menuReturn'), run: () => this.scene.start(SCENES.TITLE) },
        ],
      );
      return;
    }
    if (!this.model.state.takeoff && !inPursuit(this.model.state.elapsed))
      this.say(th(this.model.state.stage === 'finale' ? 'runnerFinaleHelp' : 'runnerHelp'));
    this.paint(0);
    this.save();
  }
  // Cache the static harbour crop once per viewport on Canvas. No resampling
  // of the entire photograph on each frame, and no new textures per retry.
  private prepareHarbour(w: number, h: number) {
    if (this.game.renderer.type !== Phaser.CANVAS || this.failedAssets) return;
    const key = 'runner.harbour.viewport';
    const cache = this.textures.exists(key)
      ? (this.textures.get(key) as Phaser.Textures.CanvasTexture)
      : this.textures.createCanvas(key, w, h);
    if (!cache) return;
    cache.setSize(w, h);
    const source = this.textures.get('runner.plate.8').getSourceImage() as HTMLImageElement;
    const ratio = Math.max(w / source.width, h / source.height);
    const sw = w / ratio,
      sh = h / ratio;
    cache.context.drawImage(
      source,
      (source.width - sw) / 2,
      (source.height - sh) / 2,
      sw,
      sh,
      0,
      0,
      w,
      h,
    );
    cache.refresh();
  }
  private resize() {
    // Render at display density within a bounded Full HD budget.
    const ratio = Math.min(
        window.devicePixelRatio || 1,
        2048 / Math.max(1, innerWidth, innerHeight),
      ),
      w = Math.max(1, Math.round(innerWidth * ratio)),
      h = Math.max(1, Math.round(innerHeight * ratio));
    if (this.viewport === w + 'x' + h) return;
    this.viewport = w + 'x' + h;
    this.renderScale = ratio;
    this.prepareHarbour(w, h);
    this.scale.setGameSize(w, h);
    this.cameras.main
      .setViewport(0, 0, w, h)
      .setBounds(0, 0, w, h)
      .setZoom(1)
      .centerOn(w / 2, h / 2);
  }
  private button(label: string, run: () => void) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.onclick = run;
    return b;
  }
  private buildUI() {
    this.root = document.createElement('main');
    this.root.className = 'khadok-runner';
    this.root.lang = language;
    this.root.setAttribute('aria-label', t('partTwoTitle'));
    const hud = document.createElement('header');
    hud.className = 'runner-hud';
    this.stats = document.createElement('span');
    this.bar = document.createElement('progress');
    this.bar.max = CHASE_MS;
    this.bar.setAttribute('aria-label', t('runnerProgress'));
    this.pressure = document.createElement('progress');
    this.pressure.max = 100;
    this.pressure.setAttribute('aria-label', t('runnerPressure'));
    const progressLabel = document.createElement('label');
    progressLabel.textContent = t('runnerProgressShort');
    progressLabel.append(this.bar);
    const pressureLabel = document.createElement('label');
    pressureLabel.textContent = t('runnerPressureShort');
    pressureLabel.append(this.pressure);
    hud.append(
      this.stats,
      progressLabel,
      pressureLabel,
      this.button(t('pause'), () => this.pause()),
    );
    this.notice = document.createElement('p');
    this.notice.className = 'runner-warning';
    this.notice.setAttribute('role', 'status');
    this.caption = document.createElement('p');
    this.caption.className = 'runner-caption';
    this.caption.setAttribute('role', 'status');
    const dock = document.createElement('nav');
    dock.className = 'runner-controls';
    dock.setAttribute('aria-label', t('movement'));
    for (const [a, label] of [
      ['left', 'runnerLeft'],
      ['right', 'runnerRight'],
      ['jump', 'runnerJump'],
      ['duck', 'runnerDuck'],
      ['echo', 'echo'],
      ['pounce', 'sprintAction'],
      ['punch', 'slideAction'],
      ['vanish', 'vanishAction'],
      ['kick', 'boliKick'],
    ] as const) {
      const b = this.button(this.controlLabel(th(shortLabels[a])), () => {});
      b.setAttribute('aria-label', th(label));
      b.title = th(label);
      b.dataset.action = a;
      b.onpointerdown = (e) => {
        e.preventDefault();
        if (this.model.state.stage === 'finale' && (a === 'left' || a === 'right')) {
          this.direction(e.pointerId, a === 'left' ? -1 : 1);
          b.setPointerCapture(e.pointerId);
        }
        this.act(a);
      };
      if (a === 'left' || a === 'right')
        b.onlostpointercapture = (e) => {
          this.direction(e.pointerId, 0);
        };
      b.onclick = (e) => {
        if (e.detail === 0) this.act(a);
      };
      dock.append(b);
      this.actions.set(a, b);
    }
    this.skip = this.button(t('skipScene'), () => {
      if (!this.modal) {
        this.model.skip();
        this.stageChanged();
        this.save();
      }
    });
    this.skip.className = 'runner-skip';
    this.root.append(hud, this.notice, this.caption, dock, this.skip);
    document.getElementById('game')!.append(this.root);
  }
  private key(e: KeyboardEvent) {
    if (e.repeat) return;
    if (
      (e.target as HTMLElement).matches('input,select,textarea') ||
      ((e.code === 'Space' || e.code === 'Enter') && (e.target as HTMLElement).matches('button'))
    )
      return;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      e.preventDefault();
      if (this.modal && !this.ended) this.resume();
      else this.pause();
      return;
    }
    if (this.modal) return;
    if (this.model.state.stage === 'finale') {
      const action = (
        { KeyJ: 'echo', KeyK: 'kick', KeyL: 'duck', Space: 'duck' } as Record<string, Action>
      )[e.code];
      if (action) {
        e.preventDefault();
        this.act(action);
        return;
      }
    }
    const map: Record<string, Action> = {
      ArrowLeft: 'left',
      KeyA: 'left',
      ArrowRight: 'right',
      KeyD: 'right',
      ArrowUp: 'jump',
      Space: 'jump',
      KeyW: 'jump',
      ArrowDown: 'duck',
      KeyS: 'duck',
      KeyQ: 'echo',
      ShiftLeft: 'pounce',
      ShiftRight: 'pounce',
      KeyX: 'pounce',
      KeyF: 'punch',
      KeyV: 'vanish',
    };
    if (e.code === 'Enter') {
      this.model.skip();
      this.stageChanged();
      return;
    }
    if (this.model.state.stage === 'finale' && ['left', 'right'].includes(map[e.code]))
      this.direction(e.code, map[e.code] === 'left' ? -1 : 1);
    if (map[e.code]) {
      e.preventDefault();
      this.act(map[e.code]);
    }
  }
  private act(a: Action) {
    if (this.modal || this.model.failed) return;
    if (this.model.state.stage === 'finale') {
      const f = this.model.fight;
      if (a === 'jump') {
        if (f.leap()) this.music.pounce();
        return;
      }
      if (a === 'left' || a === 'right') f.stepToward(a === 'left' ? -1 : 1);
      else if (
        f.act(
          (
            {
              echo: 'jab',
              kick: 'kick',
              duck: 'guard',
              pounce: 'dash',
              punch: 'slide',
              vanish: 'vanish',
            } as const
          )[a],
        )
      )
        this.music.interaction(a === 'pounce' || a === 'vanish' ? 'pounce' : 'paper');
      return;
    }
    let ok = false;
    if (a === 'left' || a === 'right') {
      this.model.lane(a === 'left' ? -1 : 1);
      ok = true;
    } else if (a === 'jump') ok = this.model.jump();
    else if (a === 'duck') ok = this.model.duck();
    else if (a === 'kick') return;
    else ok = this.model.ability(a);
    if (ok) {
      if (['echo', 'pounce', 'punch', 'vanish'].includes(a))
        this.abilityFx = { name: a, remaining: 550 };
      if (a === 'echo' || a === 'vanish') this.music.gateChime(a === 'vanish' ? 2 : 1);
      else if (a === 'pounce') this.music.pounce();
      else if (a === 'left' || a === 'right') this.music.foot(false);
      else this.music.interaction(a === 'punch' ? 'stamp' : 'paper');
      if (this.model.feedback === 'needDuo') this.say(t('runnerNeedDuo'));
    }
  }
  override update(_time: number, delta: number) {
    if (!this.model || this.failedAssets) return;
    const stage = this.model.state.stage;
    if (stage === 'ending' && !this.endingStarted) {
      this.endingStarted = true;
      campaignMusic.seek('ending', 113 + this.model.state.clock / 1000);
    }
    this.music.setTheme(
      stage === 'montage'
        ? 'folk'
        : stage === 'finale' || (stage === 'chase' && inPursuit(this.model.state.elapsed))
          ? 'boss'
          : stage === 'ending'
            ? 'ending'
            : 'street',
    );
    const aerialReveal =
      stage === 'chase' &&
      this.model.state.elapsed >= HELICOPTER.start - 4000 &&
      this.model.state.elapsed < HELICOPTER.start + 2000;
    this.music.sync(
      this.modal ? 'paused' : stage === 'rescue' || aerialReveal ? 'dialogue' : 'playing',
    );
    if (this.modal) return;
    const frameMs = Math.min(100, Math.max(0, delta));
    this.accumulator +=
      stage === 'ending' ? campaignMusic.endingDelta(this.model.state.clock, frameMs) : frameMs;
    while (this.accumulator >= 20) {
      this.accumulator -= 20;
      if (stage === 'finale' && this.held) this.model.fight.stepToward(this.held);
      this.model.step(20);
      this.savedMs += 20;
      this.captionMs = Math.max(0, this.captionMs - 20);
      this.banterMs -= 20;
      this.rotorMs -= 20;
      this.abilityFx.remaining = Math.max(0, this.abilityFx.remaining - 20);
      this.fishFxMs = Math.max(0, this.fishFxMs - 20);
    }
    this.stageChanged();
    if (this.model.failed) {
      this.modal = true;
      this.save();
      this.panel(
        t('runnerRetryTitle'),
        [
          t(
            inPursuit(this.model.state.elapsed)
              ? this.retries++ % 2
                ? 'runnerRetryClip'
                : 'runnerRetryAir'
              : this.model.state.stage === 'finale'
                ? 'runnerRetryDuo'
                : 'runnerRetryLine',
          ),
        ],
        [
          {
            label: t('retryCheckpoint'),
            run: () => {
              this.lastStrike = 0;
              this.held = 0;
              this.model.retry();
              this.captionMs = this.fishFxMs = this.abilityFx.remaining = this.rotorMs = 0;
              this.fired = -1;
              this.lastOutcomeId = this.model.outcomeId;
              this.paint(0);
              this.resume();
              this.save();
            },
          },
          { label: t('menuReturn'), run: () => this.scene.start(SCENES.TITLE) },
        ],
      );
      return;
    }
    if (this.model.outcomeId !== this.lastOutcomeId) {
      this.lastOutcomeId = this.model.outcomeId;
      const outcome = this.model.lastOutcome;
      if (outcome === 'takeoff') {
        this.music.interaction('paper');
        this.music.landingImpact();
        if (!settings.reducedFx) this.cameras.main.shake(220, 0.004);
        this.save();
        this.say(t('runnerFly'));
        this.banterMs = 9000;
      } else if (outcome === 'landing') {
        this.music.landingImpact();
        this.say(t('runnerLand'));
        this.save();
      } else if (outcome === 'fish' || outcome === 'bonus') {
        this.music.interaction('parcel');
        this.fishFxMs = 650;
      } else if (
        ['box', 'arch', 'foam', 'pulse', 'tanim', 'shehzad', 'sayhan', 'babushka'].includes(outcome)
      ) {
        this.say(t('runnerOops'));
        this.music.interaction('wrong');
      }
    }
    const s = this.model.state;
    if (
      s.stage === 'chase' &&
      s.elapsed >= HELICOPTER.start - 4000 &&
      s.elapsed < HELICOPTER.end &&
      this.rotorMs <= 0
    ) {
      this.music.rotorCue();
      this.rotorMs = 550;
    }
    if (
      !s.takeoff &&
      !inPursuit(s.elapsed) &&
      this.banterMs <= 0 &&
      s.stage === 'chase' &&
      chapterPreferences().captions
    ) {
      this.say(
        t(
          (
            [
              'runnerBanter1',
              'runnerBanter2',
              'runnerBanter3',
              'runnerBanter4',
              'runnerBanter5',
              'runnerBanter6',
              'runnerBanter7',
              'runnerBanter8',
              'runnerBanter9',
              'runnerBanter10',
              'runnerBanter11',
              'runnerBanter12',
            ] as const
          )[
            ([0, 1, 4, 8, 6, 10, 9][routeSection(s.elapsed).art] +
              ((Math.floor(s.elapsed / 16000) + s.seed) % 2)) %
              12
          ],
        ),
      );
      this.banterMs = 16000;
    }
    if (this.savedMs >= 1000) {
      this.savedMs = 0;
      this.save();
    }
    if (s.stage === 'finale' && this.finaleCheckpoint !== s.bossPhase) {
      this.finaleCheckpoint = s.bossPhase;
      this.save();
      this.say(t('runnerFinaleHelp'));
    }
    this.paint(delta);
    if (s.stage === 'ending' && s.clock >= 60000 && !this.ended) {
      this.ended = true;
      this.save();
      this.modal = true;
      this.panel(
        t('runnerEndingTitle'),
        [t('runnerEndingLine'), t('runnerMeatResolved')],
        [
          {
            label: t('coxReplay'),
            run: () => {
              this.ended = false;
              this.endingStarted = false;
              this.model.state.clock = 0;
              this.film?.el.remove();
              this.music.cheer();
              this.film = undefined;
              this.resume();
              this.save();
            },
          },
          { label: t('runnerRestartRun'), run: () => this.restartRun() },
          { label: t('menuReturn'), run: () => this.scene.start(SCENES.TITLE) },
        ],
      );
    }
  }
  private stageChanged() {
    const s = this.model.state;
    if (s.stage === this.lastStage) return;
    this.clearGestures();
    this.lastStage = s.stage;
    if (s.stage === 'finale') campaignMusic.seek('boss', 0);
    this.banterMs = 12000;
    this.save();
    this.say(
      th(
        s.stage === 'chase'
          ? 'runnerHelp'
          : s.stage === 'rescue'
            ? 'runnerRescueLine'
            : s.stage === 'finale'
              ? 'runnerFinaleHelp'
              : s.stage === 'ending'
                ? 'runnerEndingLine'
                : 'runnerLaunchLine',
      ),
    );
  }
  private say(text: string) {
    this.setText(this.caption, text);
    this.captionMs = captionReadingMs(text, language);
  }
  private setText(node: HTMLElement, text: string) {
    if (node.textContent !== text) node.textContent = text;
  }
  private point(lane: number, z: number) {
    if (this.model && ['chase', 'intro'].includes(this.model.state.stage))
      return chasePoint(this.scale.gameSize.width, this.scale.gameSize.height, lane, z, 0, this.renderScale);
    const w = this.scale.gameSize.width,
      h = this.scale.gameSize.height,
      p = Math.max(0, Math.min(1, z)),
      depth = p * p;
    return {
      x: w / 2 + lane * w * 0.29 * (0.12 + 0.88 * depth),
      y: h * 0.5 + depth * h * 0.38,
      scale: 0.14 + 0.86 * depth,
    };
  }
  private poolImage(index: number, key: string, frame: number | string = 0) {
    let image = this.pool[index];
    if (!image) {
      image = this.add.image(0, 0, key, frame).setOrigin(0.5, 1);
      this.pool[index] = image;
    }
    image.setVisible(true).setTexture(key, frame).setOrigin(0.5, 1).setAngle(0);
    return image;
  }
  private paint(delta: number) {
    const s = this.model.state,
      m = this.model,
      w = this.scale.gameSize.width,
      h = this.scale.gameSize.height,
      reduced = settings.reducedFx,
      prefs = chapterPreferences(),
      fx = prefs.effects && !reduced;
    if (this.root.dataset.stage !== s.stage) this.root.dataset.stage = s.stage;
    const cinematic = ['montage', 'intro', 'rescue', 'ending'].includes(s.stage);
    if (s.stage === 'ending') this.setText(this.skip, t('coxClose'));
    if (this.skip.hidden === cinematic) this.skip.hidden = !cinematic;
    if (this.root.dataset.cinematic !== String(cinematic))
      this.root.dataset.cinematic = String(cinematic);
    if (s.stage === 'montage') {
      if (!this.cinema.root.visible) {
        for (const sprite of [this.back, this.mimo, this.tuki, this.lady, this.heli, this.plane])
          sprite.setVisible(false);
        for (const button of this.actions.values()) button.hidden = true;
        this.setText(this.notice, '');
      }
      this.cinema.paint(s.clock, w, h, reduced);
      this.setText(
        this.caption,
        t(
          s.clock < 4600
            ? 'cinemaHunger'
            : s.clock < 10800
              ? 'cinemaTrouble'
              : s.clock < 13200
                ? 'cinemaTogether'
                : 'cinemaPursuit',
        ),
      );
      this.caption.hidden = !prefs.captions;
      return;
    }
    if (this.cinema.root.visible) {
      this.cinema.setVisible(false);
      this.back.setVisible(true);
      this.mimo.setVisible(true);
      this.tuki.setVisible(true);
    }
    if (['rescue', 'finale', 'ending'].includes(s.stage)) {
      this.plane.setVisible(false);
      this.planeInk.clear();
      if (s.stage !== 'ending' || s.clock < 9600 || !this.film) this.paintRing(w, h, reduced, fx);
      if (s.stage === 'ending' && s.clock >= 8000) {
        this.caption.hidden = true;
        this.film ??= new BeachWalk(this.root, {
          pair: this.textures.get('cox.walk').getSourceImage() as HTMLImageElement,
          reactions: this.textures.get('cox.react').getSourceImage() as HTMLImageElement,
        });
        this.film.draw(s.clock, reduced);
      }
      return;
    }
    if (Math.floor(this.bar.value / 250) !== Math.floor(s.elapsed / 250))
      this.bar.value = s.elapsed;
    if (this.pressure.value !== Math.round(s.pressure))
      this.pressure.value = Math.round(s.pressure);
    this.setText(
      this.stats,
      t('runnerFish', { count: khadokProgress.snapshot.bestFish + s.fish }) +
        (this.fishFxMs > 0
          ? '  ' + t('runnerFishGain', { count: m.lastOutcome === 'bonus' ? 6 : 3 })
          : ''),
    );
    let noticeText = '';
    const hideCaption = !prefs.captions || this.captionMs === 0;
    if (this.caption.hidden !== hideCaption) this.caption.hidden = hideCaption;
    const flight = s.stage === 'chase' && !!s.takeoff;
    const aerial = s.stage === 'chase' && inPursuit(s.elapsed);
    const altitude = flight
      ? reduced
        ? 1
        : Math.min(
            1,
            (s.elapsed - s.takeoff!) / 1500,
            (FLIGHT_MS - (s.elapsed - s.takeoff!)) / 2500,
          )
      : 0;
    const art = flight || aerial ? 8 : routeSection(s.elapsed).art;
    if (art !== this.lastArt) {
      if (this.lastArt >= 0) {
        this.previousBack.setTexture(this.back.texture.key).setVisible(true).setAlpha(1);
        this.dissolve = 0;
      }
      this.back.setTexture(
        aerial && !flight && this.textures.exists('runner.harbour.viewport')
          ? 'runner.harbour.viewport'
          : 'runner.plate.' + art,
      );
      this.lastArt = art;
    }
    this.dissolve = Math.min(1, this.dissolve + (reduced ? 1 : Math.min(100, delta) / 1600));
    this.previousBack.setAlpha(1 - this.dissolve).setVisible(this.dissolve < 1);
    for (const b of [this.back, this.previousBack]) {
      if (!b.visible) continue;
      const drift = flight && b.texture.key === 'runner.plate.8' && !reduced;
      const ratio =
        Math.max(w / b.frame.width, h / b.frame.height) *
        (drift ? 1.05 + 0.04 * Math.sin(s.elapsed / 14500) : 1);
      b.setDisplaySize(b.frame.width * ratio, b.frame.height * ratio).setPosition(
        (w - b.displayWidth) * (drift ? 0.5 + 0.09 * Math.sin(s.elapsed / 10500) : 0.5),
        (h - b.displayHeight) / 2,
      );
    }
    this.gfx.clear();
    this.pool.forEach((o) => o.setVisible(false));
    let used = 0;
    this.street.hide();
    if (!flight && !aerial)
      this.street.paint(
        this.gfx,
        (lane, z) => this.point(lane, z),
        w,
        h,
        s.stage === 'intro' ? s.clock * 0.25 : 1125 + s.elapsed,
        art,
      );
    if (flight) {
      this.gfx.fillStyle(0x071d34, 0.18).fillRect(0, 0, w, h);
      if (!reduced)
        for (let i = 0; i < 32; i++) {
          const z = ((i * 191 + s.elapsed * 0.0006) % 32) / 32;
          const x = w * (0.5 + (((i * 73) % 37) / 37 - 0.5) * z * 1.8);
          this.gfx
            .lineStyle(2, 0xd8f6ff, z * 0.5)
            .lineBetween(x, h * (0.3 + 0.7 * z), x + (x - w * 0.5) * 0.05, h * (0.3 + 0.74 * z));
        }
    }
    const pair = chasePair(w, h, flight && !reduced ? m.x * (1 - altitude) : m.x, this.renderScale);
    if (aerial && !flight) pier(this.gfx, w, h, pair.laneWidth, s.elapsed);
    const hero = pair.mimo, friendX = pair.tuki.x;
    const run = s.stage === 'chase';
    const gait = m.pounce.active ? 3 : Math.floor((run ? s.elapsed : s.clock) / 85) % 4;
    const jump =
      m.jumpHeight * (flight ? h * 0.14 : Math.max(h * 0.11, w * 0.15)) + altitude * h * 0.2;
    this.planeInk.clear();
    this.plane.setVisible(flight);
    if (flight) {
      const width = pair.laneWidth * (0.8 + altitude * 0.65);
      this.plane
        .setPosition((pair.mimo.x + pair.tuki.x) / 2, hero.y - jump)
        .setDisplaySize(width, (width * this.plane.frame.height) / this.plane.frame.width)
        .setAngle(reduced ? 0 : Math.sin(s.elapsed / 460) * 2.5);
    }
    if (flight) {
      this.planeInk
        .fillStyle(0x3a4037, 0.19)
        .fillEllipse(pair.mimo.x, hero.y - jump, pair.catWidth * 0.65, pair.catWidth * 0.14)
        .fillEllipse(pair.tuki.x, pair.tuki.y - jump, pair.catWidth * 0.52, pair.catWidth * 0.12);
    }
    if (flight && !reduced) {
      const age = s.elapsed - s.takeoff!;
      const launch = Math.max(0, 1 - age / 4200);
      this.gfx.fillStyle(0xffd798, launch * 0.14).fillRect(0, 0, w, h);
      for (let i = 0; i < 12; i++) {
        const t = (s.elapsed / 310 + i / 12) % 1;
        this.gfx
          .fillStyle(i % 2 ? 0xffc46c : 0xffefd0, (1 - t) * 0.55)
          .fillEllipse(
            w * 0.5 + Math.sin(i * 2.4) * w * 0.05 * t,
            hero.y - jump + h * (0.05 + t * 0.28),
            w * (0.008 + 0.015 * t),
            h * (0.025 + 0.05 * t),
          );
      }
    }
    const catWidth = pair.catWidth;
    const stride = run && !flight && !reduced && !m.jumpMs && !m.duckMs ? catWidth * 0.034 : 0;
    const beat = ((s.elapsed + this.accumulator) * Math.PI) / 170;
    const friendY = pair.tuki.y;
    this.gfx
      .fillStyle(0x112820, 0.23)
      .fillEllipse(hero.x, hero.y + 2 - (flight ? jump : 0), catWidth * 0.7, catWidth * 0.18)
      .fillEllipse(
        friendX,
        friendY + 2 - (flight ? jump : 0),
        catWidth * 0.65,
        catWidth * 0.16,
      );
    this.mimo
      .setPosition(hero.x, hero.y - jump - stride * Math.sin(beat) ** 2)
      .setAngle(reduced ? 0 : (s.lane - m.x) * 2)
      .setAlpha(m.vanish.active ? 0.35 : 1);
    this.tuki
      .setPosition(friendX, friendY - jump * (flight ? 1 : 0.75) - stride * Math.cos(beat) ** 2)
      .setAngle(reduced ? 0 : (s.lane - m.x) * 2)
      .setAlpha(m.vanish.active ? 0.35 : 1);
    this.mimo
      .setTexture(
        flight || m.jumpMs || m.duckMs ? 'runner.cat-actions' : 'runner.cats',
        flight ? 1 : m.jumpMs ? 0 : m.duckMs ? 1 : gait,
      )
      .setDisplaySize(catWidth, catWidth * 1.25);
    this.tuki
      .setTexture(
        flight || m.jumpMs || m.duckMs ? 'runner.cat-actions' : 'runner.cats',
        flight ? 3 : m.jumpMs ? 2 : m.duckMs ? 3 : 4 + ((gait + 1) % 4),
      )
      .setDisplaySize(
        ((catWidth * 5) / 6),
        ((catWidth * 25) / 24),
      );
    if (m.duckMs && !flight) {
      this.mimo.setDisplaySize(catWidth * 1.16, catWidth * 0.7).setY(hero.y + catWidth * 0.06);
      this.tuki.setDisplaySize(catWidth * 0.98, catWidth * 0.59).setY(friendY + catWidth * 0.04);
      if (!reduced)
        this.gfx
          .lineStyle(2, 0xe4cfaa, 0.4)
          .lineBetween(hero.x - catWidth * 0.5, hero.y, hero.x + catWidth * 0.4, hero.y);
    }
    this.lady.setVisible(run && !flight && !aerial);
    if (s.stage === 'chase') {
      const approach = s.pressure / 100;
      const size = Math.min(h * (0.48 + approach * 0.08), w * (0.65 + approach * 0.08));
      this.pursuerSide +=
        (m.x - this.pursuerSide) * (1 - Math.exp(-Math.min(100, Math.max(0, delta)) / 360));
      this.lady
        .setTexture('runner.lady-run', 4 + (reduced ? 0 : Math.floor(s.elapsed / 90) % 4))
        .setOrigin(0.5, 1)
        .setPosition(
          w / 2 +
            this.pursuerSide * pair.laneWidth +
            (reduced ? 0 : Math.sin(s.elapsed / 57) * size * 0.013),
          h * (h > w ? 1.2 : 1.28) - h * approach * 0.045,
        )
        .setDisplaySize(size * 0.75, size)
        .setDepth(28)
        .setAngle(reduced ? 0 : (m.x - this.pursuerSide) * 6)
        .setAlpha(1);
    }
    if (this.abilityFx.remaining > 0 && !cinematic) {
      const p = 1 - this.abilityFx.remaining / 550;
      const radius = w * (0.04 + (reduced ? 0.03 : p * 0.14));
      this.gfx.lineStyle(3, this.abilityFx.name === 'punch' ? 0xffd38b : 0xb9e4c9, 1 - p);
      this.gfx.strokeEllipse(hero.x, hero.y, radius * 2, radius * 0.6);
      if (fx && this.abilityFx.name === 'pounce') {
        for (const side of [-1, 1])
          this.gfx.lineBetween(
            hero.x + side * w * 0.045,
            hero.y + h * 0.035,
            hero.x + side * w * 0.06,
            hero.y + h * 0.1 * (1 - p),
          );
      }
    }
    if (s.stage === 'intro') {
      noticeText = t('partTwoTitle');
      this.setText(this.caption, t('runnerLaunchLine'));
      this.caption.hidden = !prefs.captions;
    } else if (s.stage === 'chase') {
      noticeText = t(aerial ? 'runnerAir' : flight ? 'runnerGlide' : routeSection(s.elapsed).key);
      for (const row of m.upcoming()) {
        const remaining = row.at - s.elapsed,
          z = 0.91 * (1 - remaining / 7000);
        if (z < 0 || z > 1.04) continue;
        if (row.gap || aerial || row.helicopter) continue;
        if (row.plane && !flight) {
          const p = this.point(row.safe, z);
          const width = w * 0.14 * p.scale;
          this.poolImage(used++, 'runner.plane', '__BASE')
            .setOrigin(0.5, 0.7)
            .setPosition(p.x, p.y)
            .setDisplaySize(width, width * 0.92)
            .setAngle(reduced ? 0 : Math.sin(s.elapsed / 320) * 7)
            .setDepth(12 + p.scale * 14);
          if (remaining < 4200 && remaining > 0) noticeText = t('runnerPlane');
          continue;
        }
        if (flight) continue;
        if (!flight)
          for (const hazard of row.lanes) {
            const shift =
              hazard.fromLane === undefined
                ? hazard.lane
                : hazard.fromLane +
                  (hazard.lane - hazard.fromLane) *
                    Phaser.Math.Clamp((7000 - remaining) / 3800, 0, 1);
            const p = this.point(shift, z);
            if (hazard.fromLane !== undefined && remaining > 3000) {
              const end = this.point(hazard.lane, z);
              this.gfx.lineStyle(2, 0xffdb8e, 0.7).lineBetween(p.x, p.y, end.x, end.y);
              this.gfx
                .fillStyle(0xffdb8e, 0.9)
                .fillTriangle(end.x, end.y, end.x - 5, end.y - 8, end.x + 5, end.y - 8);
            }
            if (!m.resolved.has(row.id))
              this.drawHazard(hazard.kind, p.x, p.y, p.scale, used++, remaining);
            else if (['babushka', 'shehzad', 'sayhan'].includes(hazard.kind))
              this.drawHazard(
                hazard.kind,
                p.x + (hazard.lane >= 0 ? 1 : -1) * w * 0.18 * p.scale,
                p.y,
                p.scale,
                used++,
                remaining,
              );
          }
        const fish = this.point(row.fishLane, z);
        if (flight) fish.y -= (h * 0.065 * altitude * z) / 0.91;
        if (row.bonus && !s.collected?.includes(row.id) && !m.resolved.has(row.id)) {
          const radius = w * fish.scale * 0.04;
          this.gfx
            .fillStyle(0xffc345, 0.4)
            .fillCircle(fish.x, fish.y - radius / 2, radius)
            .lineStyle(Math.max(1, radius * 0.09), 0xffefaa)
            .strokeCircle(fish.x, fish.y - radius / 2, radius);
        }
        if (!s.collected?.includes(row.id) && !m.resolved.has(row.id))
          this.poolImage(used++, 'runner.props', 5)
            .setPosition(fish.x, fish.y - 8 * fish.scale)
            .setDisplaySize(w * 0.047 * fish.scale, w * 0.047 * fish.scale)
            .setDepth(12 + fish.scale * 15);
        if (!flight && remaining < 2600 && remaining > 100 && !m.resolved.has(row.id)) {
          const threat = row.lanes.find((hazard) => hazard.lane === s.lane);
          noticeText = threat
            ? th(this.hazardLabel(threat.kind))
            : row.bonus
              ? t('runnerDouble')
              : t(routeSection(s.elapsed).key);
        }
      }
    }
    if (!aerial) this.cameras.main.setScroll(0, 0);
    this.heli.setVisible(aerial);
    if (aerial) {
      const reveal = Math.max(0, 1 - Math.abs(s.elapsed - HELICOPTER.start) / 3400);
      if (!reduced && reveal > 0) {
        this.cameras.main.setScroll(
          Math.sin(s.elapsed * 0.037) * 4 * reveal,
          Math.cos(s.elapsed * 0.029) * 3 * reveal,
        );
        for (let i = 0; i < 6; i++) {
          const rise = (s.elapsed * 0.002 + i * 0.37) % 1;
          this.gfx
            .fillStyle(i % 2 ? 0xd78642 : 0xffca77, (1 - rise) * reveal * 0.45)
            .fillEllipse((w * i) / 5, h * (1 - rise * 0.17), w * 0.035, h * 0.09);
        }
      } else this.cameras.main.setScroll(0, 0);
      const u = (s.elapsed - HELICOPTER.start) / 1000,
        arrival = reduced ? 1 : Math.min(1, Math.max(0, (u + 4) / 2.5)),
        hx = w * 0.5 + (reduced ? 0 : Math.sin(u * 0.3) * w * 0.16 + (1 - arrival) ** 2 * w * 0.7),
        hy = h * (h > w ? 0.32 : 0.31),
        size = Math.min(w * 0.31, h * 0.29);
      this.heli
        .setAngle(reduced ? 0 : Math.cos(u * 0.3) * 3)
        .setPosition(hx, hy)
        .setDisplaySize(size, size)
        .setAlpha(arrival);

      this.gfx.lineStyle(
        3,
        0xd6e9d8,
        0.7 * arrival * Math.min(1, (HELICOPTER.end - s.elapsed) / 1200),
      );
      const angle = reduced ? 0 : s.elapsed * 0.025;
      this.gfx.lineBetween(
        hx - Math.cos(angle) * size * 0.88,
        hy - size * 0.48 - Math.sin(angle) * h * 0.012,
        hx + Math.cos(angle) * size * 0.88,
        hy - size * 0.48 + Math.sin(angle) * h * 0.012,
      );
      if (fx)
        this.gfx
          .fillStyle(0xffe9b2, 0.065)
          .fillTriangle(
            hx,
            hy,
            w * 0.3 + Math.sin(u) * w * 0.1,
            h * 0.87,
            w * 0.6 + Math.sin(u) * w * 0.1,
            h * 0.87,
          );
      for (const row of m.upcoming()) {
        if (!row.helicopter || m.resolved.has(row.id)) continue;
        if (row.at - s.elapsed <= 1350 && row.at > s.elapsed && this.fired !== row.id) {
          this.fired = row.id;
          this.music.interaction('pounce');
        }
        const launchTime = (row.at - 1350 - HELICOPTER.start) / 1000;
        const launchX = w * (0.5 + (reduced ? 0 : 0.16 * Math.sin(launchTime * 0.3)));
        row.lanes.forEach((target, index) => {
          const p = this.point(target.lane, 0.91);
          volley(
            this.gfx,
            launchX,
            hy,
            size,
            p.x,
            p.y - altitude * h * 0.065,
            pair.laneWidth,
            row.at - s.elapsed,
            index === 0 ? -1 : 1,
            reduced,
          );
        });
      }
      if (s.elapsed < HELICOPTER.start) noticeText = t('runnerHeliReveal');
      if (s.elapsed > HELICOPTER.end - 1200) {
        this.heli.setAlpha((HELICOPTER.end - s.elapsed) / 1200);
        if (flight) noticeText = t('runnerLand');
      }
    }
    this.setText(this.notice, noticeText);
    if (fx && art === 5) {
      this.gfx.lineStyle(1, 0xc0d6dd, 0.35);
      for (let i = 0; i < 28; i++) {
        const x = (i * 83) % w,
          y = (i * 137 + s.elapsed * 0.2) % h;
        this.gfx.lineBetween(x, y, x - 4, y + 14);
      }
    }
    for (const [a, b] of this.actions) {
      const ability = ['echo', 'pounce', 'punch', 'vanish'].includes(a);
      const locked = ability && !m.unlocked[a as keyof typeof m.unlocked];
      const hidden = cinematic || flight || locked || a === 'kick';
      if (b.hidden !== hidden) b.hidden = hidden;
      const cd =
        a === 'echo'
          ? m.echoCooldown
          : a === 'pounce'
            ? m.pounce.cooldownMs
            : a === 'punch'
              ? m.punch.cooldownMs
              : a === 'vanish'
                ? m.vanish.cooldownMs
                : 0;
      if (b.disabled !== (ability && cd > 0)) b.disabled = ability && cd > 0;
      const seconds = cd > 0 ? t('runnerCooldown', { seconds: Math.ceil(cd / 1000) }) : '';
      if (b.dataset.seconds !== seconds) b.dataset.seconds = seconds;
      if (b.getAttribute('aria-disabled') !== String(b.disabled))
        b.setAttribute('aria-disabled', String(b.disabled));
    }
  }
  private hazardLabel(kind: HazardKind) {
    return (
      {
        box: 'runnerBox',
        arch: 'runnerArch',
        echo: 'runnerEcho',
        magic: 'runnerMagic',
        tanim: 'runnerTanim',
        shehzad: 'runnerShehzad',
        sayhan: 'runnerSayhan',
        babushka: 'runnerBabushka',
        foam: 'runnerFoam',
      } as const
    )[kind];
  }
  private drawHazard(
    kind: HazardKind,
    x: number,
    y: number,
    scale: number,
    index: number,
    remaining: number,
  ) {
    const w = this.scale.gameSize.width,
      size = w * 0.12 * scale;
    this.gfx.lineStyle(2, 0xffd38b, 0.8).strokeEllipse(x, y, size * 1.3, size * 0.22);
    if (['tanim', 'shehzad', 'sayhan', 'babushka'].includes(kind)) {
      const key = kind === 'tanim' ? 'runner.tomtom' : 'runner.children',
        frame =
          kind === 'tanim'
            ? 0
            : (kind === 'shehzad' ? 0 : kind === 'sayhan' ? 1 : 2) + (remaining < 2200 ? 3 : 0);
      const image = this.poolImage(index, key, frame);
      image
        .setPosition(
          x +
            (settings.reducedFx
              ? 0
              : Math.sin(remaining * 0.003) * (kind === 'sayhan' ? size * 0.2 : size * 0.07)),
          y - (settings.reducedFx ? 0 : Math.abs(Math.sin(remaining * 0.008)) * size * 0.025),
        )
        .setAngle(
          settings.reducedFx ? 0 : Math.sin(remaining * 0.003) * (kind === 'tanim' ? 3 : 1.5),
        )
        .setDisplaySize(
          kind === 'tanim' ? size * 2.2 : size * 1.65,
          kind === 'tanim' ? size * 2.2 : size * 2.75,
        )
        .setDepth(10 + scale * 15);
    } else {
      const frame =
        kind === 'arch' ? 1 : kind === 'echo' ? 2 : kind === 'magic' ? 3 : kind === 'foam' ? 4 : 0;
      this.poolImage(index, 'runner.props', frame)
        .setPosition(x, y - (kind === 'foam' ? Math.max(0, remaining - 800) * 0.012 : 0))
        .setDisplaySize(size * 1.2, size * 1.2)
        .setDepth(10 + scale * 15);
    }
  }

  private hitInk!: Phaser.GameObjects.Graphics;
  private lastStrike = 0;
  private arrivalPlayed = false;
  private ringWidth = 0;
  private ringHeight = 0;
  private paintRing(w: number, h: number, reduced: boolean, fx: boolean) {
    const s = this.model.state,
      f = this.model.fight,
      intro = s.stage === 'rescue',
      end = s.stage === 'ending',
      won = end || !!f.victory;
    if (intro) {
      this.paintArenaArrival(w, h, reduced);
      return;
    }
    if (this.back.texture.key !== 'boli.ring' || w !== this.ringWidth || h !== this.ringHeight) {
      this.ringWidth = w;
      this.ringHeight = h;
      const scale = Math.max(
        w / this.textures.get('boli.ring').get().width,
        h / this.textures.get('boli.ring').get().height,
      );
      this.back.setTexture('boli.ring').setScale(scale);
      this.back.setPosition((w - this.back.displayWidth) / 2, (h - this.back.displayHeight) * 0.78);
      this.previousBack.setVisible(false);
      this.cinema.setVisible(false);
      this.heli.setVisible(false);
      this.street.hide();
      this.pool.forEach((i) => i.setVisible(false));
    }
    const g = this.gfx.clear(),
      { floor, unit } = this.ringLayout(w, h);
    const time = intro || end ? s.clock : f.time,
      breath = reduced ? 0 : Math.sin(time / 170);
    const span = Math.min(w, unit * 1.18),
      offset = ((w - span) * (f.cat + f.lady)) / 2;
    // Ease from the actual finishing positions into the two-shot, even at the ring edges.
    const settle = end ? 1 : Phaser.Math.Easing.Sine.InOut(Phaser.Math.Clamp((f.victory - 360) / 1120, 0, 1));
    const approach = end ? Phaser.Math.Easing.Sine.InOut(Phaser.Math.Clamp((s.clock - 3000) / 1950, 0, 1)) : 0;
    const cat = Phaser.Math.Linear(offset + span * f.cat, w * 0.5 - unit * (0.205 - 0.075 * approach), settle),
      lady = Phaser.Math.Linear(offset + span * f.lady, w * 0.5 + unit * 0.17, settle),
      friend = Phaser.Math.Linear(offset + span * f.follower, w * 0.5 - unit * (0.37 - 0.03 * approach), settle);
    const ink = this.hitInk.clear();
    if (f.assist > 0 && fx && !won) {
      for (let i = 0; i < 8; i++) {
        const p = (1800 - f.assist - i * 38) / 770;
        if (p < 0 || p > 1) continue;
        const x = friend + (cat - friend) * p,
          y = floor - unit * (0.15 + 0.21 * 4 * p * (1 - p));
        ink.fillStyle(0xa8ffce, 1 - i / 9).fillCircle(x, y, unit * (0.014 - i * 0.001));
      }
    }
    const leapHeight = f.jumpHeight * unit * 0.2;
    if (f.move === 'guard')
      ink
        .lineStyle(f.perfectGuard ? 5 : 3, f.perfectGuard ? 0xffdf96 : 0x9ce0c1, 0.9)
        .beginPath()
        .arc(cat, floor - leapHeight - unit * 0.11, unit * 0.14, -1.1, 0.55)
        .strokePath();
    const swing = f.recovery > 280,
      walk = f.walk > 0 && !f.move && !f.hurt;
    const pose = won
      ? 0
      : intro
        ? 5
        : f.hurt
          ? 4
          : f.move === 'kick' && f.age > 120
            ? 2
            : f.move === 'jab' && f.age > 50
              ? 1
              : f.move === 'slide' || f.move === 'dash'
                ? 3
                : 0;
    const foot = [0.91, 0.91, 0.82, 0.71, 0.87, 0.65][pose];
    const lift =
      !reduced && pose === 2
        ? Math.sin(Math.min(1, (f.age - 120) / 470) * Math.PI) * unit * 0.09
        : 0;
    const size = unit * (pose === 3 || pose === 5 ? 0.31 : 0.266);
    const catY = floor - lift - leapHeight;
    g.fillStyle(0x281606, 0.37);
    for (const [x, y, r] of [
      [cat, floor, 0.205 - 0.08 * f.jumpHeight],
      [friend, floor - unit * 0.06, 0.15],
      [lady, floor, 0.24],
    ])
      g.fillEllipse(x, y, r * unit, unit * 0.035);
    this.mimo
      .setVisible(true)
      .setAngle(0)
      .setAlpha(f.move === 'vanish' ? 0.22 : 1);
    if ((walk && !won && !f.jumpMs) || (end && s.clock >= 3000))
      this.mimo
        .setTexture(
          chapterOneCast.mimo.key,
          end ? (approach === 1 || reduced ? 0 : 2 + (Math.floor(approach * 8) % 4)) : 2 + (Math.floor(time / 85) % 4),
        )
        .setFlipX(!end && f.direction < 0)
        .setOrigin(0.5, 0.96)
        .setDisplaySize(unit * 0.26, unit * 0.1625)
        .setPosition(cat, floor);
    else
      this.mimo
        .setFlipX(f.move === 'dash' && f.retreat)
        .setTexture('boli.cat', pose)
        .setOrigin(0.5, foot)
        .setDisplaySize(size, size * (1 + breath * (intro ? 0.035 : 0.012)))
        .setPosition(
          cat +
            (!reduced && (pose === 1 || pose === 2)
              ? unit * 0.048 * Math.sin((Math.PI * f.age) / (pose === 1 ? 320 : 590))
              : 0),
          catY,
        );
    this.tuki
      .setTexture(
        'runner.tuki-side',
        end
          ? (approach > 0 && approach < 1 && !reduced ? 1 + Math.floor(approach * 6) % 2 : 0)
          : f.assist > 1200
            ? 2
            : !won && Math.abs(Math.min(0.34, f.cat - 0.15) - f.follower) > 0.028
              ? 1
              : 0,
      )
      .setOrigin(0.5, 0.96)
      .setAngle(0)
      .setAlpha(1)
      .setPosition(
        friend,
        floor -
          unit *
            (0.06 +
              (!reduced && f.assist > 1200
                ? 0.085 * Math.sin((Math.PI * (1800 - f.assist)) / 600)
                : 0)),
      )
      .setDisplaySize(unit * 0.2, unit * (0.125 + breath * 0.002));
    this.lady
      .setVisible(true)
      .setTexture(
        'boli.lady.v2',
        won ? (end && s.clock > 2200 ? 0 : 5) : f.stagger ? 4 : swing ? 2 : f.warning ? (f.heavy ? 3 : 1) : 0,
      )
      .setOrigin(0.5, 0.955)
      .setAlpha(1)
      .setAngle(0)
      .setPosition(lady - (swing ? unit * 0.06 : 0), floor)
      .setDisplaySize(unit * 0.5, unit * (0.5 + breath * (intro ? 0.009 : 0.003)));
    if (end && s.clock > 4800) {
      this.lady
        .setTexture('boli.gift', 1)
        .setPosition(lady, floor)
        .setDisplaySize(unit * 0.4, unit * 0.4);
    }
    if (f.victory && !end && !this.cheered) {
      this.cheered = true;
      this.music.cheer();
    }
    if (!reduced && !intro && !won) {
      if (f.move === 'kick')
        this.mimo.setAngle(
          (f.style === 'wheel' ? -24 : f.style === 'rising' ? -16 : 9) *
            Math.sin(Math.PI * Math.min(1, f.age / 590)),
        );
      if (f.move === 'jab')
        this.mimo.setAngle((f.style === 'hook' ? -17 : 9) * Math.sin((Math.PI * f.age) / 320));
      if (f.move === 'guard') this.mimo.setAngle(-9);
      if (f.stagger) this.lady.setAngle((6 * f.stagger) / 160);
      if (f.warning && f.feint && f.next > 400) this.lady.setFrame(3);
      if (!f.warning && !f.stagger && !swing && f.gap > 0.15)
        this.lady.y -= Math.abs(Math.sin(time / 98)) * unit * 0.009;
    }
    if (!won && fx && ['jab', 'kick', 'slide'].includes(f.move)) {
      const duration = f.move === 'jab' ? 320 : f.move === 'kick' ? 590 : 620;
      const strike = Math.sin(Math.PI * Math.min(1, f.age / duration));
      if (strike > 0.25)
        ink
          .lineStyle(f.move === 'kick' ? 4 : 3, 0xffe4b6, strike * 0.48)
          .beginPath()
          .arc(
            cat + unit * 0.05,
            catY - unit * (f.move === 'kick' ? 0.16 : 0.12),
            unit * (f.move === 'kick' ? 0.14 : 0.1),
            -1.2,
            -1.2 + strike * 1.65,
          )
          .strokePath();
    }
    if (!intro && !won && f.warning) {
      const x = lady - span * f.reach;
      g.lineStyle(4, 0xffcf83, 0.95)
        .lineBetween(x, floor + 5, lady, floor + 5)
        .lineStyle(6, 0xa73221)
        .lineBetween(lady, floor + 5, lady - span * f.reach * (1 - f.next / 850), floor + 5);
    }
    if (f.serial !== this.lastStrike) {
      this.lastStrike = f.serial;
      this.music.interaction(
        f.hit === 'guard'
          ? 'ring'
          : f.hit === 'miss'
            ? 'paper'
            : f.hit === 'cat'
              ? 'wrong'
              : 'stamp',
      );
    }
    if (fx && !won && !intro) {
      for (const [x, y, loss] of [
        [cat, catY - unit * 0.097, 100 - f.life],
        [lady, floor - unit * 0.24, 120 - f.hp],
      ]) {
        if (x === cat && (walk || pose !== 0 || f.move === 'vanish')) continue;
        for (let i = 0; i < Math.floor(loss / 36); i++) {
          const start = x + i * unit * 0.009;
          ink
            .lineStyle(Math.max(1, unit * 0.003), 0xa43832, 0.86)
            .lineBetween(start, y, start - unit * 0.009, y + unit * 0.016);
        }
      }
    }
    if (fx && !won && f.impact && f.hit !== 'miss') {
      const p = 1 - f.impact / 250,
        x = f.hit !== 'lady' ? cat : lady - unit * 0.05,
        y = catY - unit * 0.15;
      for (let i = 0; i < 10; i++) {
        const a = i * 2.4;
        ink
          .fillStyle(f.hit === 'guard' ? 0xffdf96 : 0x922624, 1 - p)
          .fillCircle(
            x + Math.cos(a) * unit * 0.11 * p,
            y + unit * (Math.sin(a) * 0.1 * p + 0.08 * p * p),
            unit * 0.005,
          );
      }
    }
    if (fx && !won)
      for (const [x, loss] of [
        [cat, 100 - f.life],
        [lady, 120 - f.hp],
      ])
        for (let i = 0; i < Math.floor(loss / 30); i++)
          g.fillStyle(0x88261c, 0.8).fillEllipse(
            x + (i - 1) * unit * 0.012,
            floor + unit * (0.018 + 0.01 * (i % 2)),
            unit * 0.013,
            unit * 0.006,
          );
    const labels = this.root.querySelectorAll('.runner-hud label');
    const health = [
      [this.bar, f.life, 100, 'boliMimo'],
      [this.pressure, f.hp, 120, 'boliLady'],
    ] as const;
    health.forEach(([bar, value, max, key], i) => {
      if (bar.max !== max) bar.max = max;
      if (bar.value !== value) bar.value = value;
      const label = t(key) + ' · ' + t('boliHealth', { count: value });
      if (labels[i].firstChild!.nodeValue !== label) {
        labels[i].firstChild!.nodeValue = label;
        bar.setAttribute('aria-label', t(key));
      }
    });
    if (this.notice.hidden !== end) this.notice.hidden = end;
    this.setText(
      this.notice,
      t(
        intro
          ? 'runnerRescueTitle'
          : won
            ? 'boliWin'
            : f.warning
              ? f.next <= f.guardWindow
                ? 'boliBlockNow'
                : f.heavy
                  ? 'boliHeavy'
                  : f.rush
                    ? 'coxRush'
                    : f.feint
                      ? 'coxFeint'
                      : 'boliSweep'
              : f.perfectGuard
                ? 'arenaPerfectGuard'
                : f.counter
                  ? 'boliCounter'
                  : f.gap > 0.177
                    ? 'boliClose'
                    : 'boliCombo',
      ),
    );
    if (!intro && !won && !f.warning && !f.counter && f.chain > 0 && f.combo >= 2)
      this.setText(this.notice, t('coxCombo', { count: f.combo }));
    const hideCaption =
      !chapterPreferences().captions || (!intro && !end && !f.assist && this.captionMs === 0);
    if (this.caption.hidden !== hideCaption) this.caption.hidden = hideCaption;
    if (intro)
      this.setText(this.caption, t(s.clock < 6000 ? 'runnerRescueLine' : 'runnerRescueAfter'));
    if (end || f.assist > 0) {
      this.setText(this.caption, t(end ? (s.clock < 2400 ? 'arenaYield' : s.clock < 4800 ? 'arenaRespect' : s.clock < 6500 ? 'coxGift' : 'coxReply') : 'coxAssist'));
    } else if (!intro && this.captionMs > 0 && f.helped)
      this.setText(this.caption, t('runnerFinaleHelp'));
    const keys = {
      echo: 'boliJab',
      jump: 'arenaJump',
      duck: 'boliGuard',
      pounce: 'runnerShortpounce',
      punch: 'runnerShortpunch',
      vanish: 'runnerShortvanish',
      left: 'runnerShortleft',
      right: 'runnerShortright',
      kick: 'boliKick',
    } as const;
    for (const [a, b] of this.actions) {
      const visible = !intro && !won;
      if (b.hidden === visible) b.hidden = !visible;
      if (!visible) continue;
      const label = th(keys[a]);
      const accessible = a === 'left' ? t('runnerLeft') : a === 'right' ? t('runnerRight') : label;
      this.setText(b, this.controlLabel(label));
      if (b.title !== label) b.title = label;
      if (b.getAttribute('aria-label') !== accessible) b.setAttribute('aria-label', accessible);
      const cd =
        a === 'vanish'
          ? f.cooldown.vanish
          : a === 'pounce'
            ? f.cooldown.dash
            : a === 'punch'
              ? f.cooldown.slide
              : 0;
      const locked = cd > 0 || (a === 'jump' && (!!f.jumpMs || f.move === 'slide')) ||
        (a === 'punch' && !!f.jumpMs);
      if (b.disabled !== locked) b.disabled = locked;
      if (b.hasAttribute('aria-disabled')) b.removeAttribute('aria-disabled');
      const seconds = cd ? String(Math.ceil(cd / 1000)) : '';
      if (b.dataset.seconds !== seconds) b.dataset.seconds = seconds;
    }
  }
  private paintArenaArrival(w: number, h: number, reduced: boolean) {
    const clock = this.model.state.clock,
      { floor, unit } = this.ringLayout(w, h);
    const blend = Phaser.Math.Clamp((clock - 1900) / 1800, 0, 1);
    this.cinema.setVisible(false);
    this.heli.setVisible(false);
    this.street.hide();
    this.pool.forEach((i) => i.setVisible(false));
    const plate = (image: Phaser.GameObjects.Image, key: string, alpha: number) => {
      image
        .setTexture(key, '__BASE')
        .setVisible(alpha > 0)
        .setAlpha(alpha);
      const fit = Math.max(w / image.frame.width, h / image.frame.height);
      image
        .setDisplaySize(image.frame.width * fit, image.frame.height * fit)
        .setPosition((w - image.displayWidth) / 2, (h - image.displayHeight) * 0.78);
    };
    plate(this.back, 'runner.plate.6', 1);
    plate(this.previousBack, 'boli.ring', blend);
    const walk = Phaser.Math.Easing.Sine.Out(Math.min(1, clock / 2400));
    const span = Math.min(w, unit * 1.18),
      offset = ((w - span) * (this.model.fight.cat + this.model.fight.lady)) / 2;
    const ready = Phaser.Math.Clamp((clock - 9700) / 1800, 0, 1);
    const catX = Phaser.Math.Linear(
        w * (0.13 + walk * 0.2),
        offset + span * this.model.fight.cat,
        ready,
      ),
      friendX = Phaser.Math.Linear(
        catX - unit * 0.16,
        offset + span * this.model.fight.follower,
        ready,
      );
    const cough =
      !reduced && clock > 2500 && clock < 5700
        ? Math.max(0, Math.sin((clock - 2500) / 210)) *
          Math.sin((Math.min(1, (clock - 2500) / 350) * Math.PI) / 2)
        : 0;
    const ink = this.gfx.clear();
    this.hitInk.clear();
    ink
      .fillStyle(0x1e2319, 0.28)
      .fillEllipse(catX, floor, unit * 0.17, unit * 0.025)
      .fillEllipse(friendX, floor - unit * 0.06 * ready, unit * 0.14, unit * 0.022);
    if (clock < 2400)
      this.mimo
        .setTexture(chapterOneCast.mimo.key, reduced ? 0 : 2 + (Math.floor(walk * 14) % 4))
        .setOrigin(0.5, 0.96)
        .setDisplaySize(unit * 0.26, unit * 0.1625);
    else
      this.mimo
        .setTexture('boli.cat', clock >= 10700 ? 0 : 5)
        .setOrigin(0.5, clock >= 10700 ? 0.91 : 0.65)
        .setDisplaySize(
          unit * (clock >= 10700 ? 0.266 : 0.28),
          unit * ((clock >= 10700 ? 0.266 : 0.28) - cough * 0.009),
        );
    this.mimo
      .setVisible(true)
      .setFlipX(false)
      .setAlpha(1)
      .setAngle(cough * 3)
      .setPosition(catX, floor + cough * unit * 0.006);
    this.tuki
      .setVisible(true)
      .setTexture('runner.tuki-side', clock < 2500 ? 1 + (Math.floor(walk * 12) % 2) : 5)
      .setOrigin(0.5, 0.96)
      .setDisplaySize(unit * 0.22, unit * 0.1375)
      .setPosition(friendX, floor - unit * 0.06 * ready)
      .setFlipX(false)
      .setAngle(0)
      .setAlpha(1);
    if (clock >= 2500 && clock < 6200 && !this.arrivalPlayed) {
      this.arrivalPlayed = true;
      this.music.arrivalCough();
    }
    const enter = Phaser.Math.Easing.Sine.InOut(Phaser.Math.Clamp((clock - 6200) / 2300, 0, 1));
    const ladyX = Phaser.Math.Linear(
      w * (1.12 - enter * 0.39),
      offset + span * this.model.fight.lady,
      ready,
    );
    this.lady
      .setVisible(clock >= 6200)
      .setAlpha(1)
      .setAngle(0)
      .setPosition(ladyX, floor);
    if (enter < 1)
      this.lady
        .setTexture('runner.lady-run', reduced ? 0 : Math.floor(clock / 110) % 4)
        .setOrigin(0.5, 1)
        .setDisplaySize(unit * 0.38, unit * 0.51);
    else
      this.lady
        .setTexture('boli.lady.v2', clock > 9800 ? 1 : 0)
        .setOrigin(0.5, 0.955)
        .setDisplaySize(unit * 0.5, unit * 0.5);
    if (clock >= 6200)
      ink.fillStyle(0x24190f, 0.25).fillEllipse(ladyX, floor, unit * 0.2, unit * 0.03);
    if (cough > 0)
      for (let i = 0; i < 3; i++)
        ink
          .fillStyle(0xd7c8ac, cough * 0.1)
          .fillCircle(
            catX + unit * (0.09 + i * 0.018),
            floor - unit * (0.11 + i * 0.018),
            unit * (0.006 + i * 0.002),
          );
    this.setText(
      this.notice,
      t(
        clock < 2400
          ? 'arenaArrivalRoad'
          : clock < 6200
            ? 'arenaArrivalRest'
            : clock < 9500
              ? 'arenaArrivalLady'
              : 'arenaArrivalReady',
      ),
    );
    this.setText(
      this.caption,
      t(
        clock < 2500
          ? 'arenaArrivalBreath'
          : clock < 6200
            ? 'arenaArrivalTuki'
            : clock < 9500
              ? 'arenaArrivalChallenge'
              : 'arenaArrivalReply',
      ),
    );
    const hide = !chapterPreferences().captions;
    if (this.caption.hidden !== hide) this.caption.hidden = hide;
    for (const button of this.actions.values()) if (!button.hidden) button.hidden = true;
    const bar = h * (h > w ? 0.035 : 0.045);
    ink
      .fillStyle(0x091a15, 0.95)
      .fillRect(0, 0, w, bar)
      .fillRect(0, h - bar, w, bar);
    // The next frame returns to the arena renderer, so it must rebuild its backdrop.
    this.ringWidth = 0;
    this.ringHeight = 0;
  }
  private save() {
    if (this.model) khadokProgress.savePartTwo(this.model.checkpoint());
  }
  private panel(
    title: string,
    lines: string[],
    actions: { label: string; run: () => void }[],
    content?: HTMLElement,
  ) {
    this.clearGestures();
    this.root.querySelector('.runner-dialog')?.remove();
    const overlay = document.createElement('section');
    overlay.className = 'runner-dialog';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    const card = document.createElement('div');
    card.className = 'runner-card';
    const heading = document.createElement('h2');
    heading.id = 'runner-dialog-title';
    overlay.setAttribute('aria-labelledby', heading.id);
    heading.textContent = title;
    if (this.model.failed) {
      card.classList.add('runner-retry');
      if (settings.reducedFx) card.classList.add('still');
      const portrait = document.createElement('img');
      portrait.src = castPortraits.mimo;
      portrait.alt = '';
      const badge = document.createElement('strong');
      badge.textContent = t('runnerSavedCatch', {
        count: khadokProgress.snapshot.bestFish + this.model.state.fish,
      });
      card.append(portrait, badge);
    }
    card.append(heading);
    if (title === t('paused')) card.append(pauseFact());
    for (const line of lines) {
      const p = document.createElement('p');
      p.textContent = line;
      card.append(p);
    }
    if (this.model.failed) {
      const tip = document.createElement('small');
      tip.textContent = th(
        this.model.state.stage === 'finale'
          ? 'runnerFinaleHelp'
          : inPursuit(this.model.state.elapsed)
            ? 'runnerAir'
            : 'runnerHelp',
      );
      card.append(tip);
    }
    if (content) card.append(content);
    const nav = document.createElement('nav');
    for (const a of actions) nav.append(this.button(a.label, a.run));
    if (title === t('paused')) {
      const mute = this.button(t(settings.muted ? 'unmute' : 'mute'), () => {
        settings.toggleMute();
        mute.textContent = t(settings.muted ? 'unmute' : 'mute');
        mute.setAttribute('aria-pressed', String(settings.muted));
      });
      mute.className = 'khadok-pause-mute';
      mute.setAttribute('aria-pressed', String(settings.muted));
      nav.append(mute);
    }
    card.append(nav);
    overlay.append(card);
    this.root.append(overlay);
    this.root.dataset.modal = 'true';
    overlay.onkeydown = (e) => {
      if (e.key === 'Tab') {
        const nodes = [...overlay.querySelectorAll<HTMLElement>('button:not([disabled]),input')],
          i = nodes.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        nodes[(i + (e.shiftKey ? -1 : 1) + nodes.length) % nodes.length]?.focus();
      }
    };
    nav.querySelector('button')?.focus({ preventScroll: true });
    card.scrollTop = 0;
    if (content) content.scrollTop = 0;
    // Touch browsers may suppress click while a nearby scroller is settling.
    // Footer actions stay outside that scroller and activate once on release.
    for (const b of nav.querySelectorAll('button')) {
      let start: {id:number;x:number;y:number}|undefined;
      const activate = b.onclick;
      b.onpointerdown = e => {
        if (e.pointerType !== 'touch') return;
        start = {id:e.pointerId,x:e.clientX,y:e.clientY};
        b.setPointerCapture(e.pointerId);
      };
      b.onpointerup = e => {
        if (!start || start.id !== e.pointerId) return;
        const moved = Math.hypot(e.clientX-start.x,e.clientY-start.y);
        start = undefined;
        if (moved < 15) {
          e.preventDefault();
          const swallow = (click: MouseEvent) => {
            if (click.detail) { click.preventDefault(); click.stopImmediatePropagation(); }
            window.removeEventListener('click', swallow, true);
          };
          window.addEventListener('click', swallow, true);
          setTimeout(() => window.removeEventListener('click', swallow, true), 500);
          activate?.call(b,e as unknown as PointerEvent);
        }
      };
      b.onpointercancel = () => { start = undefined; };
      b.onclick = e => { if (!e.detail || e.pointerType !== 'touch') activate?.call(b,e); };
    }
  }
  private restartRun() {
    this.model = new RunnerModel(freshRunner(), {
      echo: khadokProgress.echoMeow,
      pounce: khadokProgress.pounce,
      punch: khadokProgress.slidePunch,
      vanish: khadokProgress.vanish,
    });
    this.save();
    this.scene.restart();
  }
  private retryRunCheckpoint() {
    this.model.retry();
    this.lastStrike = 0;
    this.held = 0;
    this.cheered = false;
    this.fired = -1;
    this.accumulator = 0;
    this.resume();
    this.save();
  }
  private pause() {
    this.held = 0;
    if (this.modal) return;
    this.modal = true;
    input.releaseAll();
    this.accumulator = 0;
    this.save();
    this.panel(
      t('paused'),
      [],
      [
        { label: t('resume'), run: () => this.resume() },
        ...(['chase', 'finale'].includes(this.model.state.stage)
          ? [{ label: t('retryCheckpoint'), run: () => this.retryRunCheckpoint() }]
          : []),
        { label: t('runnerRestartRun'), run: () => this.restartRun() },
        { label: t('pauseSettings'), run: () => this.settingsPanel() },
        { label: t('menuReturn'), run: () => this.scene.start(SCENES.TITLE) },
      ],
    );
  }
  private settingsPanel() {
    this.refreshLabels();
    this.panel(
      t('settings'),
      [],
      [
        {
          label: t('backToPause'),
          run: () => {
            this.modal = false;
            this.pause();
          },
        },
      ],
      settingsView(this.music, () => this.settingsPanel()),
    );
  }
  private refreshLabels() {
    this.root.lang = language;
    const labels = {
      left: 'runnerLeft',
      right: 'runnerRight',
      jump: 'runnerJump',
      duck: 'runnerDuck',
      echo: 'echo',
      pounce: 'sprintAction',
      punch: 'slideAction',
      vanish: 'vanishAction',
      kick: 'boliKick',
    } as const;
    for (const [action, button] of this.actions) {
      this.setText(button, this.controlLabel(th(shortLabels[action])));
      button.setAttribute('aria-label', th(labels[action]));
      button.title = th(labels[action]);
    }
    this.root.querySelector('.runner-controls')?.setAttribute('aria-label', t('movement'));
    const pause = this.root.querySelector<HTMLElement>('.runner-hud>button');
    if (pause) this.setText(pause, t('pause'));
    this.setText(this.skip, t('skipScene'));
    const labelsInHud = this.root.querySelectorAll('.runner-hud label');
    [t('runnerProgressShort'), t('runnerPressureShort')].forEach((text, i) => {
      const node = labelsInHud[i]?.firstChild;
      if (node?.nodeType === Node.TEXT_NODE && node.nodeValue !== text) node.nodeValue = text;
    });
    this.bar.setAttribute('aria-label', t('runnerProgress'));
    this.pressure.setAttribute('aria-label', t('runnerPressure'));
    this.captionMs = 0;
  }
  private resume() {
    if (this.ended || this.model.failed || this.failedAssets) return;
    this.modal = false;
    this.root.querySelector('.runner-dialog')?.remove();
    delete this.root.dataset.modal;
    input.releaseAll();
    this.accumulator = 0;
    this.game.canvas.tabIndex = -1;
    this.game.canvas.focus({ preventScroll: true });
  }
}

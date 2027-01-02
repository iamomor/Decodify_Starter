import { evictTextures } from './textureEviction';
import { sceneHandoff, reloadChapter } from './sceneHandoff';
import Phaser from 'phaser';
import { GameScene } from '@/scenes/GameScene';
import { SCENES } from '@/config/game';
import { input } from '@/systems/InputManager';
import { settings } from '@/systems/Settings';
import { audio } from '@/systems/Audio';
import { MovingPlatform } from '@/entities/MovingPlatform';
import { fourthChapter } from './campaign';
import { KhadokPlayer, PLAYER_SPEC } from './KhadokPlayer';
import { StreetOverlay, type PanelAction } from './StreetOverlay';
import type { PanelKind } from './dialogueAdvance';
import { StreetAudio } from './StreetAudio';
import { InteractionInput } from './interactionInput';
import { ThreeHearts } from './campaignStats';
import { khadokProgress } from './progress';
import {
  freshLift,
  LIFT_SCENE,
  LiftRide,
  acceptLiftSymbol,
  type LiftCheckpoint,
} from './liftState';
import { t, th, language } from './localization';
import {
  makeLiftQuiz,
  stepLiftQuiz,
  answerLiftQuiz,
  liftQuestions,
  liftPhaseDuration,
  type LiftEvent,
} from './liftQuiz';
import { settingsView } from './settingsView';
import { chapterOneCast } from './castAssets';
import { makeLobbySurfaces } from './lobbyArt';
import { installLobbyResolution } from './lobbyPresentation';
import { catPose } from './catPose';
import { getDifficulty } from './difficulty';
import { chapterPreferences } from './preferences';
import { pounceKey } from './pounce';
import backdrop from './art/lift-foyer-v1.webp';
import iftee from './art/ifti-homely-v2.webp';
import tanishaAtlas from './art/tanisha-lift-v2.webp';
import './lobby.css';

/** Fictional lift room: a readable intercom puzzle, ride encounter and fifth-floor payoff. */
export class LiftScene extends GameScene {
  private ui!: StreetOverlay;
  private music = new StreetAudio('lobby');
  private state: LiftCheckpoint = freshLift();
  private health = new ThreeHearts();
  private modal = false;
  private paused = false;
  private view: 'world' | 'pause' | 'settings' = 'world';
  private reopen?: () => void;
  private previous?: () => void;
  private keys = new InteractionInput();
  private cat!: Phaser.GameObjects.Sprite;
  private crate!: Phaser.GameObjects.Container;
  private doors: Phaser.GameObjects.Rectangle[] = [];
  private doorPanels: Phaser.GameObjects.Image[] = [];
  private doorSlide = 0;
  private floorLabel!: Phaser.GameObjects.Text;
  private cabin!: Phaser.GameObjects.Graphics;
  private cameo?: Phaser.GameObjects.Image;
  private sparkle!: Phaser.GameObjects.Star;
  private ride = new LiftRide();
  private distance = 0;
  private saveMs = 0;
  private trip = 0;
  private senseMs = 0;
  private scentTrail?: Phaser.GameObjects.Graphics;
  private failed = false;
  private tanisha?: Phaser.GameObjects.Image;
  private quizDock?: HTMLElement;
  private quizSignature = '';
  private travelLight?: Phaser.GameObjects.Graphics;
  private quizFeedback = '';
  private readonly missedSlots = new Set<number>();
  private quizMotion = 0;
  private hopStep = 0;
  private hopWatch = -1;
  private hopMs = 0;
  private hopRound = -1;
  private hopHintCell = 0;
  private cutaway!: Phaser.GameObjects.Graphics;
  private speakerLight!: Phaser.GameObjects.Arc;
  private eventButton?: HTMLButtonElement;
  constructor() {
    super(LIFT_SCENE);
  }
  protected override createWorldPlayer(x: number, y: number) {
    return new KhadokPlayer(this, x, y, PLAYER_SPEC);
  }
  preload() {
    this.failed = false;
    const fail = () => {
      this.failed = true;
    };
    this.load.on('loaderror', fail);
    this.load.once('complete', () => this.load.off('loaderror', fail));
    if (!this.textures.exists('khadok.lift.back')) this.load.image('khadok.lift.back', backdrop);
    if (!this.textures.exists('khadok.lift.tanisha.v2'))
      this.load.spritesheet('khadok.lift.tanisha.v2', tanishaAtlas, {
        frameWidth: 320,
        frameHeight: 640,
      });
    if (!this.textures.exists('khadok.lift.iftee'))
      this.load.spritesheet('khadok.lift.iftee', iftee, { frameWidth: 320, frameHeight: 640 });
    if (!this.textures.exists(chapterOneCast.mimo.key))
      this.load.spritesheet(chapterOneCast.mimo.key, chapterOneCast.mimo.url, {
        frameWidth: 384,
        frameHeight: 240,
      });
  }
  override create(data: { loading?: { element: HTMLElement } } = {}) {
    data.loading?.element.remove();
    khadokProgress.refresh();
    if (!khadokProgress.liftUnlocked) {
      this.scene.start(SCENES.TITLE);
      return;
    }
    this.modal = false;
    this.kitchenOpening = false;
    this.paused = false;
    this.view = 'world';
    this.reopen = undefined;
    this.previous = undefined;
    this.keys = new InteractionInput();
    this.distance = 0;
    this.saveMs = 0;
    this.trip = 0;
    this.senseMs = 0;
    this.ride = new LiftRide();
    this.doors = [];
    this.doorPanels = [];
    this.doorSlide = 0;
    this.state = khadokProgress.lift ?? freshLift();
    this.quizDock = undefined;
    this.quizSignature = '';
    this.quizFeedback = '';
    this.missedSlots.clear();
    this.quizMotion = 0;
    this.hopStep = 0; this.hopWatch = -1; this.hopMs = 0; this.hopRound = -1; this.hopHintCell = 0;
    if (this.state.stage < 3 && !this.state.quiz) {
      let previous: number[] | undefined;
      try {
        previous =
          JSON.parse(localStorage.getItem('khadok.lift-last-deck.v1') ?? 'null') ?? undefined;
      } catch {}
      this.state.quiz = makeLiftQuiz(Math.random, previous);
      if (this.state.stage >= 1) {
        this.state.quiz.answered = Math.min(3, this.state.waves);
        this.state.quiz.phase =
          this.state.quiz.answered === 3
            ? 'arrival'
            : this.state.stage === 2
              ? 'travel'
              : 'boarding';
      }
    }
    // Replays and imported checkpoints can already contain a deck.
    if (this.state.quiz) {
      try {
        localStorage.setItem('khadok.lift-last-deck.v1', JSON.stringify(this.state.quiz.order));
      } catch { /* The quiz also works without persistent storage. */ }
    }
    this.health = new ThreeHearts(this.state.lives);
    this.music = new StreetAudio('lobby');
    this.ui = new StreetOverlay(
      {
        interact: { label: t('interact'), run: () => this.interact() },
        hint: { label: t('hint'), run: () => this.ui.sayKey('liftHelp') },
        pause: { label: t('pause'), run: () => this.pause() },
        echo: { label: t('echo'), run: () => this.echo() },
      },
      t('chapterFour'),
      true,
    );
    this.ui.root.classList.add('khadok-lobby', 'khadok-lift');
    this.ui.setBackdrop(backdrop);
    if (this.failed) {
      this.ui.showPanel(
        t('loadError'),
        [],
        [
          {
            label: t('retry'),
            run: () => {
              const u = new URL(location.href);
              u.searchParams.set('khadok-retry', 'lift');
              location.replace(u);
            },
          },
          { label: t('menuReturn'), run: () => this.scene.start(SCENES.TITLE) },
        ],
      );
      this.events.once('shutdown', () => this.ui.destroy());
      return;
    }
    this.resetWorld(fourthChapter);
    this.buildWorld(fourthChapter.playerStart, makeLobbySurfaces(this), false);
    this.player.body.reset(this.state.position.x, this.state.position.y);
    this.player.setVisible(false);
    const p = this.player as KhadokPlayer;
    p.pounce.cooldownMs = this.state.pounceCooldown;
    p.slide.cooldownMs = this.state.slideCooldown;
    for (const child of this.children.list)
      if (
        child instanceof Phaser.GameObjects.Image &&
        (child.texture.key.startsWith('khadok.lobby.floor') || child.texture.key === 'goal')
      )
        child.setVisible(false);
    this.add.image(0, -18, 'khadok.lift.back').setOrigin(0).setDisplaySize(1280, 540).setDepth(-30);
    this.cabin = this.add.graphics().setDepth(-8);
    this.drawCabin(0);
    if (!this.textures.exists('khadok.lift.metal')) {
      const texture = this.textures.createCanvas('khadok.lift.metal', 128, 512)!;
      const ctx = texture.getContext(),
        gradient = ctx.createLinearGradient(0, 0, 128, 0);
      for (const [stop, color] of [
        [0, '#514023'],
        [0.12, '#957548'],
        [0.35, '#ac905c'],
        [0.46, '#c4a76e'],
        [0.52, '#d5bb81'],
        [0.58, '#b79a64'],
        [0.9, '#997a48'],
        [1, '#604b2a'],
      ] as const)
        gradient.addColorStop(stop, color);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 128, 512);
      ctx.strokeStyle = '#f9e7b50b';
      for (let x = 1; x < 128; x += 2) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 512);
        ctx.stroke();
      }
      texture.refresh();
    }
    const clip = this.make.graphics({ x: 0, y: 0 }, false);
    clip.fillStyle(0xffffff).fillRect(610, 148, 440, 300);
    const mask = clip.createGeometryMask();
    for (const x of [720, 940]) {
      const door = this.add
        .rectangle(x, 298, 220, 300, 0, 0)
        .setStrokeStyle(2, 0xe6d6b1)
        .setDepth(40)
        .setMask(mask);
      this.doors.push(door);
      this.doorPanels.push(
        this.add
          .image(x, 298, 'khadok.lift.metal')
          .setDisplaySize(220, 300)
          .setDepth(39)
          .setMask(mask),
      );
    }
    this.events.once('shutdown', () => {
      mask.destroy();
      clip.destroy();
    });
    this.floorLabel = this.add
      .text(830, 78, t('liftFloorThree'), {
        fontFamily: 'Noto Sans Bengali, sans-serif',
        fontSize: '22px',
        backgroundColor: '#172c29',
        color: '#ffe1a0',
        padding: { x: 12, y: 7 },
      })
      .setOrigin(0.5)
      .setDepth(26);
    // Recessed brass intercom on the lift jamb; no floating shelf-sized label.
    const intercom = this.add.graphics().setDepth(27);
    intercom.fillStyle(0x201c13, 0.7).fillRoundedRect(1061, 268, 29, 78, 3);
    intercom.fillStyle(0x7c6039).fillRoundedRect(1060, 266, 28, 78, 3);
    intercom.fillStyle(0xc6a76b).fillRoundedRect(1062, 268, 24, 74, 2);
    intercom.lineStyle(1, 0xf1d69b, 0.75).strokeRoundedRect(1062, 268, 24, 74, 2);
    intercom.fillStyle(0x2a3029).fillRoundedRect(1067, 278, 14, 24, 2);
    for (let y = 281; y < 301; y += 4)
      intercom.lineStyle(1, 0x8d825e).lineBetween(1068, y, 1080, y);
    for (const y of [272, 338])
      for (const x of [1066, 1082]) {
        intercom.fillStyle(0x5d4a2c).fillCircle(x, y, 1);
      }
    intercom.fillStyle(0x56452e).fillCircle(1074, 321, 6);
    intercom.lineStyle(1, 0xe4c689).strokeCircle(1074, 321, 6);
    this.speakerLight = this.add.circle(1074, 310, 2, 0x97ba8d).setDepth(28);
    this.cutaway = this.add.graphics().setDepth(50);
    this.cameo = this.add
      .image(1130, 456, 'khadok.lift.iftee', 2)
      .setOrigin(0.5, 1)
      .setScale(248 / 640)
      .setDepth(25)
      .setVisible(this.state.stage === 3);
    this.cat = this.add
      .sprite(p.x, p.y + 13, chapterOneCast.mimo.key)
      .setOrigin(0.5, 0.96)
      .setScale(0.2)
      .setDepth(30);
    this.tanisha = this.add
      .image(this.state.quiz?.phase === 'boarding' ? 620 : 955, 457, 'khadok.lift.tanisha.v2', 0)
      .setOrigin(0.5, 1)
      .setScale(228 / 640)
      .setDepth(29);
    this.travelLight = this.add.graphics().setDepth(26);
    this.add
      .ellipse(p.x, p.y + 13, 42, 6, 0x253325, 0.18)
      .setDepth(29)
      .setData('shadow', true);
    const box = this.add.rectangle(0, 0, 52, 38, 0xa87e53).setStrokeStyle(3, 0xead5a6);
    const handle = this.add.graphics().lineStyle(3, 0x6b5138).strokeRect(-12, -29, 24, 12);
    const badge = this.add
      .text(0, 0, 'F', { fontFamily: 'sans-serif', fontSize: '18px', color: '#fff5d5' })
      .setOrigin(0.5);
    const wheels = [-17, 17].map((x) => this.add.circle(x, 23, 6, 0x293d34));
    this.crate = this.add.container(1000, 424, [box, handle, badge, ...wheels]).setDepth(28);
    this.sparkle = this.add
      .star(780, 308, 5, 5, 12, 0xf3d492)
      .setStrokeStyle(2, 0xfff2d8)
      .setDepth(28)
      .setVisible(!this.state.keepsake && !this.state.quiz);
    this.scentTrail = this.add.graphics().setDepth(33);
    if (!this.state.quiz)
      new MovingPlatform(this, 745, 349, { dx: 2, dy: 0, speed: 35 }).setTint(0xcfc2a0);
    for (const x of [48, 1232]) {
      const edge = this.add.rectangle(x, 270, 32, 540, 0, 0);
      this.physics.add.existing(edge, true);
      this.level.solids.add(edge);
    }
    this.ui.addPounce(() => this.pounce());
    this.ui.addSlidePunch(() => this.slide());
    this.ui.updateLives(this.health.remaining);
    this.ui.setEchoAvailable(true);
    this.ui.addScent(() => this.sense());
    this.bind();
    this.events.once('shutdown', installLobbyResolution(this));
    this.cameras.main.setBounds(0, 0, 1280, 544).centerOn(p.x, p.y - 130);
    this.events.once('shutdown', () => {
      input.releaseAll();
      this.eventButton?.remove();
      this.ui.destroy();
      this.music.destroy();
      evictTextures(this, ['khadok.lift.']);
    });
    this.objective();
    this.save();
    if (this.health.remaining === 0) this.gameOver();
    else if (this.state.stage === 3) this.completion();
    else if (this.state.quiz) {
      if (this.state.quiz.phase === 'boarding' && this.state.stage === 0) {
        // Step 4B: goal stays on the objective chip (+ recap);
        // welcome then boarding queue as essential captions, each
        // with full reading time. Ride begins at once.
        this.beginQuizRide(true, false);
        this.ui.recordCaption(
          t('quizRideGoal', { count: this.state.quiz.answered }), t('chapterFour'));
        this.ui.sayEssential(t('quizLiftWelcome'), t('chapterFour'));
        this.ui.sayEssential(t('quizTanishaBoarding'), t('chapterFour'));
      }
      else this.beginQuizRide(false);
    } else if (this.state.stage === 2) {
      this.player.body.reset(610, 435);
      this.cameras.main.stopFollow();
      this.cameras.main.centerOn(720, 285);
      this.ui.say(t('liftRideIntro'));
    } else if (this.state.stage === 1) {
      if (this.state.symbols === 3) this.board();
      else this.symbols();
    } else
      this.show(
        t('chapterFour'),
        [t('liftArrival')],
        [{ label: t('liftEnter'), kind: 'advance', run: () => this.close() }],
        'dialogue',
      );
  }
  private drawCabin(offset: number) {
    const g = this.cabin;
    g.clear();
    if (offset > 0)
      for (let y = 0; y < 300; y += 100) {
        const top = 158 + ((y + offset) % 275);
        g.fillStyle(0xffe2ac, 0.035).fillRect(622, top, 415, 4);
      }
  }
  private bind() {
    const keyboard = this.input.keyboard;
    const bind = (key: string, run: () => void) => {
      const fn = (e: KeyboardEvent) => {
        if (this.keys.accept(e)) run();
      };
      keyboard?.on('keydown-' + key, fn);
      this.events.once('shutdown', () => keyboard?.off('keydown-' + key, fn));
    };
    bind('E', () => this.interact());
    for (const [index, key] of ['ONE','TWO','THREE','FOUR','FIVE','SIX','SEVEN','EIGHT'].entries())
      bind(key, () => {
        if (!this.modal) this.chooseHop(index + 1);
      });
    bind('F', () => this.slide());
    bind('Q', () => this.echo());
    bind('G', () => this.sense());
    bind('H', () => this.ui.sayKey('liftHelp'));
    bind('P', () => this.pause());
    bind('ESC', () => {
      if (this.view === 'settings') this.pausePanel();
      else if (this.paused) this.resume();
      else if (this.modal && this.health.remaining === 0) this.scene.start(SCENES.TITLE);
      else if (this.modal) this.close();
      else this.pause();
    });
    bind('R', () => {
      if (this.health.remaining === 0) this.retry();
      else {
        this.save();
        this.scene.restart();
      }
    });
    for (const k of ['SHIFT', 'X'])
      bind(k, () => {
        if (pounceKey() === k) this.pounce();
      });
  }
  override update(time: number, delta: number) {
    if (this.failed || !this.ui) return;
    this.ui.tick(delta);
    this.music.sync(this.paused ? 'paused' : this.modal ? 'dialogue' : 'playing');
    if (this.modal) return;
    if (this.state.quiz && this.state.stage < 3) {
      this.updateQuizRide(time, delta);
      return;
    }
    const oldX = this.player.x,
      elapsed = this.advanceWorld(time, delta),
      p = this.player as KhadokPlayer;
    this.health.step(elapsed);
    this.distance += Math.abs(p.x - oldX);
    this.cat
      .setPosition(p.x, p.y + 13)
      .setFlipX(p.flipX)
      .setFrame(
        p.slide.active
          ? 9
          : catPose(
              p.body.blocked.down,
              p.body.velocity.x,
              p.body.velocity.y,
              this.distance,
              time,
              p.pounce.active,
            ),
      );
    this.cat.setAlpha(
      this.health.invulnerableMs > 0 && Math.floor(time / 110) % 2 === 0 ? 0.45 : 1,
    );
    const shadow = this.children.list.find((o) => o.getData('shadow')) as
      Phaser.GameObjects.Ellipse | undefined;
    shadow?.setPosition(p.x, p.y + 13);
    this.ui.updatePounce(true, p.pounce.cooldownMs);
    this.ui.updateSlidePunch(true, p.slide.cooldownMs);
    const target = this.state.stage >= 1 ? 1 : 0;
    this.doorSlide += (target - this.doorSlide) * Math.min(1, elapsed / 160);
    this.doors.forEach((d, i) => {
      const x = (i === 0 ? 720 : 940) + (i === 0 ? -1 : 1) * 220 * this.doorSlide;
      d.setX(x);
      this.doorPanels[i].setX(x);
    });
    this.crate.setVisible(this.state.stage === 2 && this.ride.wait === 0);
    if (this.state.stage === 2) {
      this.trip += elapsed;
      this.drawCabin(settings.reducedFx ? 0 : this.trip * 0.035);
      this.floorLabel.setText(t('liftFloorMoving', { count: Math.min(5, 3 + this.state.waves) }));
      this.ride.step(
        elapsed,
        chapterPreferences().assisted || getDifficulty() === 'relaxed'
          ? 100
          : getDifficulty() === 'hard'
            ? 190
            : 145,
      );
      this.crate.setPosition(this.ride.x, 424);
      const distance = Math.abs(p.x - this.ride.x);
      if (this.ride.wait === 0 && distance < 90 && p.slide.active) {
        this.state.waves++;
        this.ride.reset();
        this.music.interaction('parcel');
        this.burst(p.x + 35, 420, 0xd5be87, 8);
        this.ui.say(t('liftPunchSuccess', { count: this.state.waves }));
        this.save();
        this.objective();
        if (this.state.waves === 3) {
          this.state.stage = 3;
          this.save();
          this.completion();
          return;
        }
      } else if (this.ride.wait === 0 && distance < 38 && p.body.bottom > 405) {
        this.damage();
        this.ride.reset();
        if (this.modal) return;
      }
    }
    if (!this.state.keepsake && Math.hypot(p.x - this.sparkle.x, p.y - this.sparkle.y) < 35) {
      this.state.keepsake = true;
      this.sparkle.setVisible(false);
      this.music.gateChime(1);
      this.ui.say(t('liftKeepsake'));
      this.save();
    }
    this.senseMs = Math.max(0, this.senseMs - elapsed);
    if (this.senseMs > 0) this.doors.forEach((d) => d.setStrokeStyle(4, 0xffdc89));
    else this.doors.forEach((d) => d.setStrokeStyle(3, 0xe6d6b1));
    this.scentTrail?.clear();
    if (this.senseMs > 0) {
      this.scentTrail?.fillStyle(0xf5d991, 0.85);
      for (let i = 0; i < 6; i++)
        this.scentTrail?.fillCircle(940 + i * 40, 399 - Math.sin(i * 0.6) * 32, 4 + i * 0.25);
      this.scentTrail?.fillTriangle(1180, 392, 1168, 383, 1168, 401);
    }
    this.ui.setInteractionPrompt(
      this.state.stage < 2 && Math.abs(p.x - 410) < 145
        ? t('liftTalk')
        : this.state.stage === 3 && p.x > 950
          ? t('enterKitchen')
          : undefined,
    );
    if (p.body.blocked.down && Math.abs(p.y - 435) < 4) this.state.position = { x: p.x, y: p.y };
    this.saveMs += elapsed;
    if (this.saveMs > 1400) {
      this.saveMs = 0;
      this.save();
    }
  }
  private beginQuizRide(reset = true, announceGoal = true) {
    if (!this.state.quiz) return;
    if (reset) {
      this.state.quiz.phase = 'boarding';
      this.state.quiz.elapsed = 0;
    }
    this.state.stage = 2;
    this.state.symbols = 3;
    this.player.body.reset(this.state.quiz.phase === 'boarding' ? 420 : 780, 435);
    this.player.body.setVelocity(0, 0);
    this.cameras.main.stopFollow();
    this.cameras.main.centerOn(830, 285);
    this.close();
    this.save();
    if (announceGoal)
      this.ui.sayEssential(
        t('quizRideGoal', { count: this.state.quiz.answered }), t('chapterFour'));
    this.objective();
  }
  private updateQuizRide(time: number, delta: number) {
    const q = this.state.quiz!;
    const ms = Math.min(100, Math.max(0, delta));
    this.quizMotion += ms;
    const changed = stepLiftQuiz(q, ms, settings.reducedFx);
    const boarding = q.phase === 'boarding',
      arriving = q.phase === 'arrival' || q.phase === 'done';
    const openingMs = settings.reducedFx ? 100 : 350;
    const progress = boarding
      ? Phaser.Math.Clamp(
          (q.elapsed - openingMs) /
            ((settings.reducedFx ? 350 : liftPhaseDuration.boarding) - openingMs),
          0,
          1,
        )
      : 1;
    const x = boarding ? 420 + 360 * Phaser.Math.Easing.Sine.InOut(progress) : 780;
    this.player.body.reset(x, 435);
    this.player.body.setVelocity(0, 0);
    if (input.consumeJump()) this.steadyEvent();
    input.releaseAll();
    const event = q.events?.[q.answered] ?? 'signal';
    const settled = q.eventDone?.includes(q.answered) ?? false;
    const envelope =
      q.phase === 'travel'
        ? Math.sin(Math.PI * Math.min(1, q.elapsed / liftPhaseDuration.travel))
        : 0;
    const sway = settings.reducedFx
      ? 0
      : Math.sin(q.elapsed * 0.023) * envelope * (event === 'sway' && !settled ? 2.5 : 0.35);
    this.cat
      .setPosition(x, 448 + sway)
      .setFlipX(false)
      .setFrame(
        boarding
          ? 2 + (Math.floor(this.quizMotion / 120) % 4)
          : event === 'sway' && q.phase === 'travel'
            ? 6
            : time % 4800 > 4620
              ? 1
              : 0,
      )
      .setAngle(0)
      .setAlpha(1);
    const shadow = this.children.list.find((o) => o.getData('shadow')) as
      Phaser.GameObjects.Ellipse | undefined;
    shadow?.setPosition(x, 448).setScale(boarding ? 1 : 1 - Math.abs(sway) * 0.025);
    this.tanisha
      ?.setPosition(
        boarding ? 620 + 335 * Phaser.Math.Easing.Sine.InOut(progress) : 955,
        457 +
          sway -
          (boarding && !settings.reducedFx ? Math.abs(Math.sin(progress * Math.PI * 4)) * 1.2 : 0),
      )
      .setFrame(
        boarding
          ? Math.floor(progress * 6) % 2 === 0
            ? 1
            : 0
          : q.phase === 'question'
            ? 2
            : q.phase === 'travel' &&
                ((event === 'sway' && !settled) || (event === 'catcam' && settled))
              ? 3
              : 0,
      )
      .setAngle(
        settings.reducedFx
          ? 0
          : boarding
            ? Math.sin(this.quizMotion * 0.012) * 1.2
            : Math.sin(this.quizMotion * 0.002) * 0.35,
      );
    this.crate.setVisible(false);
    this.sparkle.setVisible(false);
    const inside = q.phase === 'question' || q.phase === 'travel';
    const closeDuration = settings.reducedFx ? 350 : liftPhaseDuration.closing,
      openDuration = settings.reducedFx ? 350 : liftPhaseDuration.arrival;
    this.doorSlide = boarding
      ? Phaser.Math.Easing.Sine.InOut(Math.min(1, q.elapsed / openingMs))
      : q.phase === 'done'
        ? 1
        : q.phase === 'closing'
          ? 1 - Phaser.Math.Easing.Sine.InOut(Math.min(1, q.elapsed / closeDuration))
          : q.phase === 'arrival'
            ? Phaser.Math.Easing.Sine.InOut(Math.min(1, q.elapsed / openDuration))
            : 0;
    this.doors.forEach((d, i) => {
      const px = (i === 0 ? 720 : 940) + (i === 0 ? -1 : 1) * 220 * this.doorSlide;
      d.setX(px).setVisible(!inside);
      this.doorPanels[i].setX(px).setAlpha(1).setVisible(!inside);
    });
    // Brief warm cut between the closed exterior doors and the interior view.
    this.cutaway.clear();
    if (!settings.reducedFx) {
      const fade =
        q.phase === 'closing'
          ? Math.max(0, (q.elapsed / closeDuration - 0.72) / 0.28)
          : q.phase === 'travel' && q.answered === 0
            ? Math.max(0, 1 - q.elapsed / 260)
            : 0;
      if (fade > 0)
        this.cutaway.fillStyle(0x1b241d, Math.min(1, fade)).fillRect(610, 148, 440, 300);
    }
    this.speakerLight.setAlpha(
      q.phase === 'question'
        ? settings.reducedFx
          ? 0.8
          : 0.65 + 0.35 * Math.sin(time * 0.004)
        : 0.45,
    );
    this.updateRideEvent(event, settled);
    this.drawCabin(q.phase === 'travel' && !settings.reducedFx ? this.quizMotion * 0.06 : 0);
    const light = this.travelLight!;
    light.clear();
    if (q.phase === 'travel' && !settings.reducedFx) {
      light.fillStyle(0xffdda6, 0.16);
      for (let i = 0; i < 4; i++) {
        const y = 155 + ((this.quizMotion * 0.09 + i * 80) % 260);
        light.fillRect(610, y, 9, 35);
        light.fillRect(1038, y, 9, 35);
      }
      light.lineStyle(2, 0xe0c997, 0.45);
      for (let i = 0; i < 3; i++) {
        const y = 170 + ((this.quizMotion * 0.07 + i * 95) % 250);
        light.lineBetween(570, y, 570, y + 20);
      }
    }
    this.floorLabel.setText(
      t(arriving ? 'liftFloorFive' : q.phase === 'question' ? 'quizFloorStop' : 'quizFloorUp', {
        count: Math.min(5, 3 + q.answered),
      }),
    );
    this.ui.root.dataset.quizRide = 'true';
    this.ui.root.dataset.quizPhase = q.phase;
    this.ui.setInteractionPrompt(undefined);
    this.ui.setEchoAvailable(false);
    this.ui.updatePounce(false, 0);
    this.ui.updateSlidePunch(false, 0);
    if (changed) {
      this.quizSignature = '';
      if (q.phase === 'question') this.ui.clearCaption();
      if (q.phase !== 'done') this.save();
      this.objective();
      this.music.gateChime(Math.min(2, q.answered));
    }
    if (q.phase === 'question') {
      if (this.hopRound !== q.answered) {
        this.hopRound = q.answered; this.hopStep = 0; this.hopWatch = 0; this.hopMs = 0; this.hopHintCell = 0;
        this.quizFeedback = t('ekkaWatch');
      } else if (this.hopWatch >= 0) {
        this.hopMs += ms;
        const stepMs = settings.reducedFx ? 420 : 560;
        if (this.hopMs >= stepMs) {
          this.hopMs = 0;
          this.hopWatch++;
          if (this.hopWatch >= this.hopSequence().length) {
            this.hopWatch = -2;
            if (!this.quizFeedback || this.quizFeedback === t('ekkaWatch'))
              this.quizFeedback = t('ekkaYourTurn');
          }
          this.quizSignature = '';
        }
      }
      this.renderQuiz();
    }
    else this.hideQuiz();
    if (q.phase === 'done') {
      this.state.stage = 3;
      this.state.waves = 3;
      this.state.position = { x: 780, y: 435 };
      this.ui.root.dataset.quizRide = 'false';
      this.save();
      this.completion();
      return;
    }
    this.saveMs += ms;
    if (this.saveMs > 1000) {
      this.saveMs = 0;
      this.state.position = { x: 780, y: 435 };
      this.save();
    }
  }
  /** Ekka-dokka hop patterns per floor; rotated by the adda deck for variety. */
  private hopSequence(): number[] {
    const q = this.state.quiz!;
    const patterns = [[1, 2, 1, 2], [1, 2, 3, 2, 4], [1, 2, 3, 4, 6, 7]];
    const offset = q.order[q.answered] % 2;
    return patterns[Math.min(q.answered, 2)].map((cell) => ((cell - 1 + offset) % 8) + 1);
  }
  private renderQuiz() {
    const q = this.state.quiz;
    if (!q || q.phase !== 'question' || this.modal) return;
    const sequence = this.hopSequence();
    const signature = [language, q.order.join(','), q.answered, this.hopWatch, this.hopStep,
      this.hopHintCell, this.quizFeedback].join('|');
    if (this.quizDock && this.quizSignature === signature) return;
    const focusedCell = (document.activeElement as HTMLElement | null)?.dataset.hopCell;
    const focusedHint = document.activeElement?.classList.contains('khadok-quiz-hint');
    this.hideQuiz();
    this.quizSignature = signature;
    const question = liftQuestions[q.order[q.answered]],
      dock = document.createElement('section');
    dock.className = 'khadok-lift-quiz khadok-ekka';
    dock.classList.toggle('still', settings.reducedFx);
    dock.setAttribute('role', 'region');
    dock.setAttribute('aria-label', t('quizHost'));
    dock.lang = language;
    const top = document.createElement('div');
    top.className = 'khadok-quiz-header';
    const host = document.createElement('span');
    host.textContent = t('quizHost');
    host.className = 'khadok-quiz-speaker';
    const count = document.createElement('span');
    count.textContent = t('ekkaRound', { count: q.answered + 1, total: 3 });
    top.append(host, count);
    const title = document.createElement('h2');
    title.textContent = question.question[language];
    title.id = 'khadok-lift-question';
    dock.setAttribute('aria-labelledby', title.id);
    // Chalk ekka-dokka court: single cells, a pair, then singles to the top.
    const court = document.createElement('div');
    court.className = 'khadok-ekka-court';
    court.setAttribute('role', 'group');
    court.setAttribute('aria-label', t('quizHost'));
    const watching = this.hopWatch >= 0;
    const watchCell = watching ? sequence[this.hopWatch] : 0;
    for (let cell = 8; cell >= 1; cell--) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'khadok-ekka-cell';
      button.dataset.hopCell = String(cell);
      button.dataset.cell = String(cell);
      button.setAttribute('aria-label', t('ekkaCell', { count: cell }));
      button.setAttribute('aria-keyshortcuts', String(cell));
      button.textContent = String(cell);
      if (cell === watchCell) button.classList.add('khadok-ekka-watch');
      if (cell === this.hopHintCell && !watching) button.classList.add('khadok-ekka-hintcell');
      const doneCount = sequence.slice(0, this.hopStep).filter((c) => c === cell).length;
      if (doneCount && !watching) {
        button.classList.add('khadok-ekka-done');
        button.textContent = `${cell} 🐾`;
      }
      button.disabled = watching;
      button.addEventListener('click', () => this.chooseHop(cell));
      court.append(button);
    }
    const feedback = document.createElement('p');
    feedback.className = 'khadok-quiz-feedback';
    feedback.setAttribute('role', 'status');
    feedback.setAttribute('aria-atomic', 'true');
    feedback.textContent = this.quizFeedback;
    feedback.hidden = !this.quizFeedback;
    const hint = document.createElement('button');
    hint.type = 'button';
    hint.className = 'khadok-quiz-hint';
    hint.textContent = t('quizTanishaHint');
    hint.onclick = () => {
      this.hopHintCell = sequence[this.hopStep] ?? 0;
      this.quizFeedback = t('quizHintSpeaker') + ' ' + question.hint[language];
      this.tanisha?.setFrame(2);
      this.quizSignature = '';
      this.renderQuiz();
    };
    const replay = document.createElement('button');
    replay.type = 'button';
    replay.className = 'khadok-ekka-replay';
    replay.textContent = t('ekkaReplay');
    replay.disabled = watching;
    replay.onclick = () => {
      this.hopStep = 0; this.hopWatch = 0; this.hopMs = 0; this.hopHintCell = 0;
      this.quizFeedback = t('ekkaWatch');
      this.quizSignature = '';
      this.renderQuiz();
    };
    const footer = document.createElement('div');
    footer.className = 'khadok-quiz-footer';
    const controls = document.createElement('small');
    controls.textContent = th('ekkaControls');
    footer.append(hint, replay, controls);
    dock.append(top, title, court, feedback, footer);
    this.ui.root.append(dock);
    this.quizDock = dock;
    if (focusedCell !== undefined)
      dock.querySelector<HTMLButtonElement>(`[data-hop-cell="${focusedCell}"]`)
        ?.focus({ preventScroll: true });
    else if (focusedHint)
      dock.querySelector<HTMLButtonElement>('.khadok-quiz-hint')?.focus({ preventScroll: true });
  }
  private updateQuizFeedback() {
    this.quizSignature = '';
    this.renderQuiz();
  }
  private chooseHop(cell: number) {
    const q = this.state.quiz;
    if (!q || this.modal || q.phase !== 'question' || this.hopWatch >= 0) return;
    const sequence = this.hopSequence();
    if (cell !== sequence[this.hopStep]) {
      this.quizFeedback = t('ekkaWrong');
      this.music.interaction('wrong');
      this.tanisha?.setFrame(3);
      this.hopStep = 0;
      this.hopWatch = 0;
      this.hopMs = 0;
      this.hopHintCell = 0;
      this.updateQuizFeedback();
      return;
    }
    this.hopStep++;
    this.hopHintCell = 0;
    this.music.interaction('ring');
    if (this.hopStep < sequence.length) {
      this.quizFeedback = t('ekkaRight');
      this.updateQuizFeedback();
      return;
    }
    const question = liftQuestions[q.order[q.answered]];
    const correctSlot = q.choices[q.answered].indexOf(0);
    if (!answerLiftQuiz(q, correctSlot)) return;
    this.quizFeedback = '';
    this.missedSlots.clear();
    this.hopStep = 0;
    this.hopWatch = -1;
    this.hopRound = -1;
    this.state.waves = q.answered;
    this.hideQuiz();
    this.music.gateChime(q.answered - 1);
    this.save();
    this.objective();
    this.ui.say(
      t((['quizCorrect', 'quizCorrectTwo', 'quizCorrectThree'] as const)[(q.answered - 1) % 3]) +
        ' ' + t('ekkaAnswer', { answer: question.answers[0][language] }),
    );
  }
  private hideQuiz() {
    this.quizDock?.remove();
    this.quizDock = undefined;
    this.quizSignature = '';
  }
  private updateRideEvent(event: LiftEvent, settled: boolean) {
    const q = this.state.quiz!;
    if (q.phase !== 'travel' || this.modal) {
      this.eventButton?.remove();
      this.eventButton = undefined;
      return;
    }
    if (!this.eventButton) {
      this.eventButton = document.createElement('button');
      this.eventButton.className = 'khadok-lift-event';
      this.eventButton.setAttribute('aria-live', 'polite');
      this.eventButton.onclick = () => this.steadyEvent();
      this.ui.root.append(this.eventButton);
    }
    this.eventButton.dataset.liftEvent = event;
    this.eventButton.dataset.settled = String(settled);
    const label = th(
      settled
        ? 'liftEventSafe'
        : event === 'sway'
          ? 'liftEventSway'
          : event === 'signal'
            ? 'liftEventSignal'
            : event === 'catcam'
              ? 'liftEventCatcam'
              : 'liftEventTea',
    );
    if (this.eventButton.textContent !== label) this.eventButton.textContent = label;
    this.eventButton.disabled = settled;
  }
  private steadyEvent() {
    const q = this.state.quiz;
    if (this.modal || !q || q.phase !== 'travel' || q.eventDone?.includes(q.answered)) return;
    q.eventDone = [...(q.eventDone ?? []), q.answered];
    this.music.interaction('ring');
    this.ui.clearCaption();
    this.save();
  }
  private replayQuiz() {
    const previous = this.state.quiz?.order;
    this.state = {
      ...freshLift(),
      keepsake: this.state.keepsake,
      quiz: makeLiftQuiz(Math.random, previous),
    };
    this.health.refill();
    this.save();
    this.scene.restart();
  }
  private pounce() {
    if (
      !this.modal &&
      !(this.state.quiz && this.state.stage < 3) &&
      (this.player as KhadokPlayer).requestPounce()
    ) {
      this.music.pounce();
      this.save();
    }
  }
  private slide() {
    if (
      !this.modal &&
      !(this.state.quiz && this.state.stage < 3) &&
      (this.player as KhadokPlayer).requestSlidePunch()
    ) {
      this.music.pounce();
      this.save();
    }
  }
  private echo() {
    if (!this.modal && !this.state.quiz && this.state.stage === 2 && this.ride.echo()) {
      audio.play('echo-meow');
      this.music.gateChime(0);
      this.ui.say(t('liftEchoPause'));
    }
  }
  private sense() {
    if (!this.modal && khadokProgress.scentSense) {
      this.senseMs = 4500;
      this.music.gateChime(1);
      this.ui.say(t('liftScentClue'));
    }
  }
  private interact() {
    if (this.modal) return;
    if (this.state.quiz && this.state.stage < 3) {
      if (this.state.quiz.phase === 'question') this.renderQuiz();
      return;
    }
    if (this.state.stage === 3) {
      if (this.player.x > 950) void this.enterKitchen();
      else this.sense();
      return;
    }
    if (this.state.stage < 2 && Math.abs(this.player.x - 410) < 145) {
      if (this.state.stage === 0) this.riddle();
      else this.symbols();
    }
  }
  private riddle() {
    this.show(
      t('liftIntercom'),
      [t('liftRiddle')],
      [
        {
          label: t('liftWrongStairs'),
          run: () => {
            this.music.interaction('wrong');
            this.ui.say(t('liftRiddleHint'));
          },
        },
        {
          label: t('liftAnswer'),
          run: () => {
            this.state.stage = 1;
            this.save();
            this.symbols();
          },
        },
        {
          label: t('liftWrongBus'),
          run: () => {
            this.music.interaction('wrong');
            this.ui.say(t('liftRiddleHint'));
          },
        },
      ],
      'task',
    );
  }
  private symbols() {
    const keys = ['liftCircle', 'liftDiamond', 'liftStar'] as const;
    this.show(
      t('liftSymbols'),
      [t('liftSymbolOrder'), t('liftSymbolProgress', { count: this.state.symbols })],
      [
        ...keys.map((key, index) => ({
          label: t(key),
          run: () => {
            if (acceptLiftSymbol(this.state, index)) {
              this.music.gateChime(this.state.symbols - 1);
              this.save();
              if (this.state.symbols === 3) this.board();
              else this.symbols();
            } else {
              this.music.interaction('wrong');
              this.ui.say(t('liftWrongSymbol'));
            }
          },
        })),
        { label: t('liftReadAgain'), run: () => this.ui.say(t('liftSymbolOrder')) },
      ],
      'task',
    );
  }
  private board() {
    this.show(
      t('liftReady'),
      [t('liftRideIntro')],
      [
        {
          label: t('liftBoard'),
          kind: 'advance',
          run: () => {
            this.state.stage = 2;
            this.state.position = { x: 610, y: 435 };
            this.player.body.reset(610, 435);
            this.cameras.main.stopFollow();
            this.cameras.main.centerOn(720, 285);
            this.ride.reset();
            this.close();
            this.save();
            this.objective();
          },
        },
      ],
      'dialogue',
    );
  }
  private completion() {
    this.ui.root.dataset.completion = 'lift';
    this.doors.forEach((d) => d.setVisible(false));
    this.doorPanels.forEach((d) => d.setVisible(false));
    this.cutaway.clear();
    this.hideQuiz();
    this.ui.root.dataset.quizRide = 'false';
    this.tanisha?.setFrame(0).setPosition(955, 457).setAngle(0);
    this.cameo?.setVisible(true);
    this.floorLabel.setText(t('liftFloorFive'));
    this.crate.setVisible(false);
    this.save();
    this.ui.updateLives(this.health.remaining);
    this.show(
      t('liftComplete'),
      [t(this.state.quiz ? 'quizArrivedTogether' : 'liftIfteeLine'), th('liftScentReward')],
      [
        { label: t('enterKitchen'), run: () => void this.enterKitchen() },
        {
          label: t('liftExplore'),
          run: () => {
            this.close();
            this.objective();
          },
        },
        { label: t('quizReplay'), run: () => this.replayQuiz() },
        { label: t('menuReturn'), run: () => this.scene.start(SCENES.TITLE) },
      ],
      'choice',
    );
  }
  private objective() {
    this.ui.root.dataset.liftStage = String(this.state.stage);
    if (this.state.quiz && this.state.stage < 3) {
      this.ui.updateObjective(t('quizRideGoal', { count: this.state.quiz.answered }));
      return;
    }
    this.ui.updateObjectiveKey(
      this.state.stage === 0
        ? 'liftGoalTalk'
        : this.state.stage === 1
          ? 'liftSymbolOrder'
          : this.state.stage === 2
            ? 'liftRideGoal'
            : 'liftExploreGoal',
      { count: this.state.waves },
    );
    this.ui.updateCollectibles(this.state.keepsake ? t('liftKeepsakeSaved') : '');
  }
  private kitchenOpening = false;
  private async enterKitchen() {
    if (this.kitchenOpening) return;
    this.kitchenOpening = true;
    this.save();
    input.releaseAll();
    this.ui.clearMovement();
    if (!khadokProgress.beginKitchen()) {
      this.kitchenOpening = false;
      this.ui.say(t('loadError'));
      return;
    }
    this.show(t('chapterFive'), [t('kitchenTransition')], []);
    try {
      const { KitchenScene } = await import('./KitchenScene');
      const { KITCHEN_SCENE } = await import('./kitchenState');
      if (!this.scene.isActive()) return;
      if (!this.scene.manager.keys[KITCHEN_SCENE])
        this.scene.manager.add(KITCHEN_SCENE, KitchenScene);
      sceneHandoff(this, KITCHEN_SCENE, t('chapterFive'));
      this.scene.start(KITCHEN_SCENE);
    } catch {
      this.kitchenOpening = false;
      this.show(
        t('loadError'),
        [],
        [
          { label: t('retry'), run: () => reloadChapter('KhadokKitchen') },
          { label: t('menuReturn'), run: () => this.scene.start(SCENES.TITLE) },
        ],
      );
    }
  }
  private damage(force = false) {
    if (!this.health.hurt(force)) return;
    this.ui.updateLives(this.health.remaining);
    this.music.interaction('wrong');
    this.save();
    if (this.health.remaining === 0) this.gameOver();
    else this.ui.say(t('liftHurt'));
  }
  private gameOver() {
    this.show(
      t('bossGameOver'),
      [t('liftRetryLine')],
      [
        { label: t('retryCheckpoint'), run: () => this.retry() },
        { label: t('menuReturn'), run: () => this.scene.start(SCENES.TITLE) },
      ],
    );
    this.ui.setExitAction(() => this.scene.start(SCENES.TITLE));
    this.ui.showDeathCard();
  }
  private retry() {
    this.health.refill();
    this.state.position = { x: this.state.stage === 2 ? 610 : 130, y: 435 };
    this.state.pounceCooldown = this.state.slideCooldown = 0;
    this.save();
    this.scene.restart();
  }
  protected override onHardLanding(): void {
    this.music.fallVoice();
    this.damage(true);
  }
  protected override onFall() {
    this.music.fallVoice();
    this.damage(true);
    if (this.health.remaining === 0) return;
    input.releaseAll();
    (this.player as KhadokPlayer).cancelAbilities();
    this.player.body.reset(this.state.position.x, this.state.position.y);
    this.player.body.setVelocity(0, 0);
  }
  private save() {
    if (!this.player) return;
    const p = this.player as KhadokPlayer;
    this.state.lives = this.health.remaining;
    this.state.pounceCooldown = p.pounce.cooldownMs;
    this.state.slideCooldown = p.slide.cooldownMs;
    khadokProgress.saveLift(this.state);
  }
  private show(
    title: string,
    lines: string[],
    actions: PanelAction[],
    kind: PanelKind = 'system',
  ) {
    this.eventButton?.remove();
    this.eventButton = undefined;
    this.hideQuiz();
    this.modal = true;
    this.tweens.pauseAll();
    input.releaseAll();
    (this.player as KhadokPlayer).cancelAbilities();
    this.player.body.setVelocity(0, 0);
    this.reopen = () => this.show(title, lines, actions, kind);
    this.ui.setExitAction(title === t('liftComplete') ? undefined : () => this.close());
    this.ui.showPanel(title, lines, actions, { kind });
  }
  private close() {
    delete this.ui.root.dataset.completion;
    if (this.health.remaining === 0) {
      this.gameOver();
      return;
    }
    this.modal = false;
    this.paused = false;
    this.view = 'world';
    this.tweens.resumeAll();
    input.releaseAll();
    this.ui.clearMovement();
    this.ui.hidePanel(this.game.canvas);
    this.objective();
  }
  private pause() {
    if (this.paused) {
      this.resume();
      return;
    }
    this.previous = this.modal ? this.reopen : undefined;
    this.paused = true;
    this.save();
    this.pausePanel();
  }
  private pausePanel() {
    this.view = 'pause';
    this.show(
      t('paused'),
      [],
      [
        { label: t('resume'), run: () => this.resume() },
        { label: t('restart'), run: () => this.scene.restart() },
        { label: t('pauseSettings'), run: () => this.settingsPanel() },
        { label: t('menuReturn'), run: () => this.scene.start(SCENES.TITLE) },
      ],
    );
  }
  private resume() {
    const previous = this.previous;
    this.previous = undefined;
    this.paused = false;
    if (previous) previous();
    else this.close();
  }
  private settingsPanel() {
    this.view = 'settings';
    this.ui.showPanel(t('settings'), [], [{ label: t('back'), run: () => this.pausePanel() }], {
      content: settingsView(this.music, () => {
        this.quizFeedback = '';
        this.ui.refreshLanguage(t('chapterFour'));
        this.objective();
        this.settingsPanel();
      }),
    });
  }
}

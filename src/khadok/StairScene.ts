import { evictTextures } from './textureEviction';
import { sceneHandoff, reloadChapter } from './sceneHandoff';
import Phaser from 'phaser';
import { GameScene } from '@/scenes/GameScene';
import { DEPTH, SCENES } from '@/config/game';
import { input } from '@/systems/InputManager';
import { settings } from '@/systems/Settings';
import { audio } from '@/systems/Audio';
import { MovingPlatform } from '@/entities/MovingPlatform';
import { thirdChapter } from './campaign';
import { chapterOneCast } from './castAssets';
import { KhadokPlayer, PLAYER_SPEC } from './KhadokPlayer';
import { catPose } from './catPose';
import { StreetOverlay, type PanelAction } from './StreetOverlay';
import type { PanelKind } from './dialogueAdvance';
import { StreetAudio } from './StreetAudio';
import { settingsView } from './settingsView';
import { t, th } from './localization';
import { khadokProgress } from './progress';
import { freshStairCheckpoint, type StairCheckpoint } from './stairState';
import {
  STAIR_SCENE,
  stairPlatforms,
  stairLandings,
  stairAnchor,
  stairSurface,
} from './stairCourse';
import { makeLobbySurfaces } from './lobbyArt';
import { installLobbyResolution } from './lobbyPresentation';
import { pounceKey } from './pounce';
import { InteractionInput } from './interactionInput';
import { chapterPreferences } from './preferences';
import { getDifficulty } from './difficulty';
import { ProximityDialogue } from './proximity';
import wall from './art/stairs-wall-v1.webp';
import shaonAtlas from './art/shaon-stairs-v1.webp';
import shaonWelcome from './art/shaon-stairs-portrait-0.webp';
import shaonCoach from './art/shaon-stairs-portrait-1.webp';
import shaonProud from './art/shaon-stairs-portrait-2.webp';
import shaonThrows from './art/shaon-arena-v2.webp';
import { FadingSteps, fadingStepIndices } from './FadingSteps';
import { LIFT_SCENE } from './liftState';
import { ThreeHearts } from './campaignStats';
import { SummitEncounter } from './SummitEncounter';
import './lobby.css';

/** Chapter-specific orchestration, retaining the approved world/controller/UI. */
export class StairScene extends GameScene {
  private get assisted() {
    return chapterPreferences().assisted || getDifficulty() === 'relaxed';
  }
  private ui!: StreetOverlay;
  private soundscape = new StreetAudio('stairs');
  private state: StairCheckpoint = freshStairCheckpoint();
  private cat!: Phaser.GameObjects.Sprite;
  private shadow!: Phaser.GameObjects.Ellipse;
  private modal = false;
  private paused = false;
  private reopen?: () => void;
  private previousModal?: () => void;
  private eventsInput = new InteractionInput();
  private distance = 0;
  private lastGrounded = false;
  private saved = 0;
  private rings: Phaser.GameObjects.Arc[] = [];
  private flags: Phaser.GameObjects.Triangle[] = [];
  private bells: Phaser.GameObjects.Arc[] = [];
  private tokens: Phaser.GameObjects.Arc[] = [];
  private toy!: Phaser.GameObjects.Arc;
  private shaon?: Phaser.GameObjects.Image;
  private failed = false;
  private proximity = new ProximityDialogue();
  private view: 'world' | 'pause' | 'settings' | 'chapterFour' = 'world';
  private ribbon?: Phaser.GameObjects.Container;
  private toyLabels: Phaser.GameObjects.Text[] = [];
  private hostLabel?: Phaser.GameObjects.Text;
  private health = new ThreeHearts();
  private encounter?: SummitEncounter;
  private fireKey?: Phaser.Input.Keyboard.Key;
  private fadingSteps?: FadingSteps;
  private firePoseMs = 0;
  private liftOpening = false;
  private knockoutMotionMs = 0;
  constructor() {
    super(STAIR_SCENE);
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
    if (!this.textures.exists('khadok.stairs.wall')) this.load.image('khadok.stairs.wall', wall);
    if (!this.textures.exists('khadok.stairs.shaon'))
      this.load.spritesheet('khadok.stairs.shaon', shaonAtlas, {
        frameWidth: 320,
        frameHeight: 640,
      });
    if (!this.textures.exists('khadok.shaon.throw'))
      this.load.spritesheet('khadok.shaon.throw', shaonThrows, {
        frameWidth: 640,
        frameHeight: 640,
      });
    if (!this.textures.exists(chapterOneCast.mimo.key))
      this.load.spritesheet(chapterOneCast.mimo.key, chapterOneCast.mimo.url, {
        frameWidth: 384,
        frameHeight: 240,
      });
  }
  override create(data: { loading?: { element: HTMLElement }; portalArrival?: boolean } = {}) {
    data.loading?.element.remove();
    if (!khadokProgress.pounce) {
      this.scene.start(SCENES.TITLE);
      return;
    }
    if (this.failed) {
      const retry = () => {
        const url = new URL(location.href);
        url.searchParams.set('khadok-retry', 'stairs');
        location.replace(url);
      };
      this.ui = new StreetOverlay(
        {
          interact: { label: t('retry'), run: retry },
          hint: { label: t('hint'), run: () => {} },
          pause: { label: t('back'), run: () => this.scene.start(SCENES.TITLE) },
          echo: { label: t('echo'), run: () => {} },
        },
        t('chapterThree'),
        true,
      );
      this.ui.showPanel(
        t('loadError'),
        [],
        [
          { label: t('retry'), run: retry },
          { label: t('back'), run: () => this.scene.start(SCENES.TITLE) },
        ],
      );
      this.events.once('shutdown', () => this.ui.destroy());
      return;
    }
    this.state = khadokProgress.stairs ?? freshStairCheckpoint();
    this.health = new ThreeHearts(this.state.lives);
    this.encounter = undefined;
    this.firePoseMs = 0;
    this.liftOpening = false;
    this.knockoutMotionMs = 0;
    if (this.state.boss?.defeated) this.state.stage = 8;
    this.modal = false;
    this.paused = false;
    this.reopen = undefined;
    this.previousModal = undefined;
    this.distance = 0;
    this.proximity = new ProximityDialogue();
    this.view = 'world';
    this.saved = 0;
    this.rings = [];
    this.flags = [];
    this.bells = [];
    this.tokens = [];
    this.toyLabels = [];
    this.eventsInput = new InteractionInput();
    this.soundscape = new StreetAudio('stairs');
    this.resetWorld(thirdChapter);
    this.buildWorld(thirdChapter.playerStart, makeLobbySurfaces(this), !settings.reducedFx);
    // The shared map owns collisions; the native marble artwork owns surfaces.
    for (const child of this.children.list) {
      if (
        child instanceof Phaser.GameObjects.Image &&
        child.texture.key.startsWith('khadok.lobby.floor')
      )
        child.setVisible(false);
    }
    this.player.body.reset(this.state.position.x, this.state.position.y);
    this.player.setVisible(false);
    (this.player as KhadokPlayer).pounce.cooldownMs = this.state.cooldown;
    (this.player as KhadokPlayer).slide.cooldownMs = this.state.slideCooldown ?? 0;
    // Decorative plates and railing are behind the exact authored collision tops.
    for (let y = 0; y < 2560; y += 683)
      for (const x of [0, 1024]) {
        const plate = this.add
          .image(x, y, 'khadok.stairs.wall', '__BASE')
          .setOrigin(0)
          .setDisplaySize(1024, 683)
          .setDepth(-20);
        const render = plate.willRender.bind(plate);
        plate.willRender = (c) =>
          render(c) &&
          c.worldView.bottom >= y &&
          c.worldView.y <= y + 683 &&
          c.worldView.right >= x &&
          c.worldView.x <= x + 1024;
      }
    const g = this.add.graphics().setDepth(DEPTH.tiles + 1);
    for (const p of stairPlatforms) {
      if (fadingStepIndices().some((i) => stairPlatforms[i] === p)) continue;
      g.fillStyle(0xc8b992).fillRect(p.x, p.y, p.width, 20);
      g.fillStyle(0xf4e9cd).fillRect(p.x, p.y, p.width, 4);
      g.lineStyle(1, 0x8e8c78, 0.5);
      g.lineBetween(p.x, p.y + 15, p.x + p.width, p.y + 15);
      for (let k = 24; k < p.width; k += 58)
        g.lineBetween(p.x + k, p.y + 5, p.x + k + 18, p.y + 10);
    }
    const wallTexture = this.textures.get('khadok.stairs.wall');
    if (!wallTexture.has('marble')) wallTexture.add('marble', 0, 80, 850, 1370, 150);
    for (const p of stairPlatforms.filter(
      (p) => !fadingStepIndices().some((i) => stairPlatforms[i] === p),
    ))
      this.add
        .image(p.x, p.y + 4, 'khadok.stairs.wall', 'marble')
        .setOrigin(0)
        .setDisplaySize(p.width, 18)
        .setDepth(DEPTH.tiles + 2);
    this.fadingSteps = new FadingSteps(this, 73);
    // Optional floating toy benches reuse the tested rider/collision adapter.
    new MovingPlatform(this, 870, 1765, { dx: 3, dy: -2, speed: 45 }).setTint(0xdacba4);
    new MovingPlatform(this, 1090, 1020, { dx: -3, dy: -2, speed: 40 }).setTint(0xdacba4);
    const rail = this.add.graphics().setDepth(DEPTH.background + 1);
    for (let f = 0; f < 5; f++) {
      const left = f % 2 ? 416 : 416,
        right = 1568,
        base = 2400 - f * 384;
      rail.lineStyle(4, 0x6d827b);
      rail.lineBetween(left, base - (f % 2 ? 384 : 0) - 75, right, base - (f % 2 ? 0 : 384) - 75);
      rail.lineStyle(1, 0xe4ede1);
      rail.lineBetween(left, base - (f % 2 ? 384 : 0) - 77, right, base - (f % 2 ? 0 : 384) - 77);
      for (let i = 0; i < 7; i++) {
        const x = 416 + i * 192,
          y = base - (f % 2 ? (6 - i) * 64 : i * 64);
        rail.lineStyle(3, 0x82958b);
        rail.lineBetween(x, y - 70, x, y - 9);
      }
    }
    this.shadow = this.add
      .ellipse(this.player.x, this.player.y + 16, 46, 7, 0x253325, 0.27)
      .setDepth(DEPTH.player - 1);
    this.cat = this.add
      .sprite(this.player.x, this.player.y + 13, chapterOneCast.mimo.key)
      .setOrigin(0.5, 0.96)
      .setScale(0.2)
      .setDepth(DEPTH.player);
    // A sealed entrance has an actual wall, and the high course is fully bounded.
    for (const x of [32, 2016]) {
      const edge = this.add.rectangle(x, 1280, 32, 2560, 0, 0);
      this.physics.add.existing(edge, true);
      this.level.solids.add(edge);
    }
    this.add
      .ellipse(150, 2370, 76, 118, 0x3b6458)
      .setStrokeStyle(7, 0xd2bd8d)
      .setDepth(DEPTH.background + 2);
    const ringPositions = [
      { x: 600, y: 2360 },
      { x: 1110, y: 584 },
    ];
    for (const p of ringPositions)
      this.rings.push(
        this.add
          .circle(p.x, p.y, 26, 0xe6b977, 0.12)
          .setStrokeStyle(4, 0xe6b977)
          .setDepth(DEPTH.items),
      );
    for (const p of [
      { x: 540, y: 1544 },
      { x: 924, y: 1416 },
      { x: 1308, y: 1288 },
    ])
      this.flags.push(
        this.add
          .triangle(p.x, p.y, 0, 0, 28, 0, 14, 30, 0xd0a558)
          .setStrokeStyle(2, 0xfff2d8)
          .setDepth(DEPTH.items),
      );
    for (const [i, p] of [
      { x: 1740, y: 1980 },
      { x: 1460, y: 1142 },
      { x: 700, y: 886 },
      { x: 1740, y: 438 },
    ].entries()) {
      this.bells.push(
        this.add.circle(p.x, p.y, 18, 0x416c60).setStrokeStyle(3, 0xe6b977).setDepth(DEPTH.items),
      );
      this.toyLabels.push(
        this.add
          .text(p.x, p.y, t('stairsToyNumber', { count: i === 0 || i === 3 ? 1 : i }), {
            fontFamily: 'Noto Sans Bengali, sans-serif',
            fontSize: '19px',
            color: '#fff2d8',
          })
          .setOrigin(0.5)
          .setDepth(DEPTH.items + 1),
      );
    }
    for (const [i, p] of stairLandings.slice(1).entries())
      this.tokens.push(
        this.add
          .circle(p.x + (i % 2 ? -120 : 120), p.y - 55, 8, 0xf2d39c)
          .setStrokeStyle(2, 0x6f8a67)
          .setDepth(DEPTH.items),
      );
    this.toy = this.add
      .circle(950, 1384, 14, 0xb88d77)
      .setStrokeStyle(3, 0xffefd4)
      .setDepth(DEPTH.items);
    const medal = this.add.circle(0, 0, 22, 0xe6b977).setStrokeStyle(4, 0xfff2d8);
    const tail1 = this.add.triangle(-11, 25, 0, 0, 18, 0, 9, 34, 0x8ba58c);
    const tail2 = this.add.triangle(11, 25, 0, 0, 18, 0, 9, 34, 0x8ba58c);
    const star = this.add.star(0, 0, 5, 7, 15, 0x526d58);
    this.ribbon = this.add.container(1860, 425, [tail1, tail2, medal, star]).setDepth(DEPTH.items);
    this.hostLabel = this.add
      .text(1880, 230, t('stairsHost'), {
        fontFamily: 'Noto Sans Bengali, sans-serif',
        fontSize: '20px',
        backgroundColor: '#182c29',
        color: '#fff2d8',
        padding: { x: 10, y: 6 },
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.npcs);
    this.add.ellipse(1889, 480, 65, 8, 0x253325, 0.28).setDepth(DEPTH.npcs - 1);
    this.shaon = this.add
      .image(1880, 488, 'khadok.stairs.shaon')
      .setOrigin(0.5, 1)
      .setScale(248 / 640)
      .setDepth(DEPTH.npcs)
      .setTint(0xfff2df);
    this.ui = new StreetOverlay(
      {
        interact: { label: t('interact'), run: () => this.interact() },
        hint: { label: t('hint'), run: () => this.ui.sayKey('stairsHelp') },
        pause: { label: t('pause'), run: () => this.pause() },
        echo: { label: t('echo'), run: () => this.echo() },
      },
      t('chapterThree'),
      true,
    );
    this.ui.addPounce(() => this.pounce());
    this.ui.addSlidePunch(() => this.slide());
    this.ui.addFishFire(() => this.fireFish());
    this.ui.updateLives(this.health.remaining);
    this.encounter = new SummitEncounter(
      this,
      this.player as KhadokPlayer,
      this.shaon,
      this.state.boss,
      {
        hurt: () => this.takeHit(),
        landed: () => this.soundscape.landingImpact(),
        thrown: () => this.soundscape.interaction('pounce'),
        hit: () => {
          this.soundscape.interaction('stamp');
          if ((this.encounter?.model.hp ?? 0) % 2 === 1)
            this.ui.say(
              t(
                ['arenaHit0', 'arenaHit1', 'arenaHit2'][(this.encounter?.model.hp ?? 0) % 3] as
                  'arenaHit0' | 'arenaHit1' | 'arenaHit2',
              ),
            );
        },
        won: () => {
          khadokProgress.unlockSlidePunch();
          this.state.stage = 8;
          this.save();
          this.ending();
        },
        changed: () => this.save(),
      },
    );
    this.ui.root.classList.add('khadok-lobby');
    this.ui.setBackdrop(wall);
    this.bind();
    this.events.once('shutdown', installLobbyResolution(this));
    this.cameras.main.setBounds(0, 0, 2048, 2560);
    this.cameras.main.centerOn(this.player.x, this.player.y - 120);
    this.save();
    this.drawState();
    this.objective();
    if (this.health.remaining === 0) this.gameOver();
    else if (this.state.stage === 8) this.ending();
    else if (this.state.boss?.started || this.atSummit()) this.bossIntro();
    else
      this.show(
        t('chapterThree'),
        [t('stairsArrival'), th('stairsRoute')],
        [
          {
            label: t('stairsEnter'),
            kind: 'advance',
            run: () => {
              if (this.state.stage === 0) this.state.stage = 1;
              this.close();
              this.save();
              this.objective();
            },
          },
        ],
        undefined,
        'dialogue',
      );
    this.events.once('shutdown', () => {
      this.tweens.resumeAll();
      input.releaseAll();
      this.ui.destroy();
      this.soundscape.destroy();
      evictTextures(this, ['khadok.stairs.', 'khadok.shaon.']);
    });
  }
  private bind() {
    const keyboard = this.input.keyboard;
    const bind = (name: string, run: () => void) => {
      const handler = (event: KeyboardEvent) => {
        if (this.eventsInput.accept(event)) run();
      };
      keyboard?.on('keydown-' + name, handler);
      this.events.once('shutdown', () => keyboard?.off('keydown-' + name, handler));
    };
    bind('E', () => this.interact());
    bind('Q', () => this.echo());
    bind('F', () => this.slide());
    this.fireKey = keyboard?.addKey('J', false);
    bind('H', () => this.ui.sayKey('stairsHelp'));
    bind('P', () => this.pause());
    bind('ESC', () => {
      if (this.liftOpening) return;
      if (this.view === 'settings') this.showPause();
      else if (this.paused) this.resume();
      else if (this.modal && this.health.remaining === 0) this.scene.start(SCENES.TITLE);
      else if (this.modal) this.close();
      else this.pause();
    });
    bind('R', () => {
      if (this.health.remaining === 0) {
        this.retryBoss();
        return;
      }
      this.save();
      this.scene.restart();
    });
    for (const key of ['SHIFT', 'X'])
      bind(key, () => {
        if (pounceKey() === key) this.pounce();
      });
  }
  override update(time: number, delta: number) {
    if (this.failed || !this.ui) return;
    this.ui.tick(delta);
    if (
      this.knockoutMotionMs > 0 &&
      this.modal &&
      !this.paused &&
      this.view === 'world' &&
      !settings.reducedFx
    ) {
      this.knockoutMotionMs = Math.min(1200, this.knockoutMotionMs + Math.min(delta, 100));
      const phase = this.knockoutMotionMs / 1200;
      this.shaon?.setAngle(Math.sin(phase * Math.PI) * 3);
      if (this.cat) {
        this.cat
          .setFrame(0)
          .setPosition(this.player.x, this.player.y + 13 - Math.sin(phase * Math.PI) * 4);
      }
    }
    this.soundscape.sync(
      this.paused
        ? 'paused'
        : this.modal
          ? 'dialogue'
          : this.state.stage === 8
            ? 'complete'
            : 'playing',
    );
    if (this.modal) return;
    const oldX = this.player.x,
      wasPouncing = (this.player as KhadokPlayer).pounce.active;
    const elapsed = this.advanceWorld(time, delta);
    const p = this.player as KhadokPlayer;
    this.health.step(elapsed);
    this.firePoseMs = Math.max(0, this.firePoseMs - elapsed);
    this.fadingSteps?.step(elapsed, p.x, p.y, p.body.blocked.down, () =>
      this.ui.say(t('stairsStepWarning')),
    );
    this.ui.updateSlidePunch(
      khadokProgress.slidePunch && this.state.boss?.defeated === true,
      p.slide.cooldownMs,
    );
    if (this.fireKey?.isDown) this.fireFish();
    this.encounter?.step(elapsed);
    this.ui.updateFishFire(
      this.encounter?.active === true,
      this.encounter?.model.fireCooldown ?? 0,
    );
    if (this.modal) return;
    if (this.encounter?.active) this.ui.updateBoss(this.encounter.model.hp, this.encounter.cue());
    this.distance += Math.abs(this.player.x - oldX);
    this.cat
      .setPosition(p.x, p.y + 13)
      .setFrame(
        catPose(
          p.body.blocked.down,
          p.body.velocity.x,
          p.body.velocity.y,
          this.distance,
          time,
          p.pounce.active || p.slide.active,
        ),
      )
      .setFlipX(p.flipX);
    if (this.firePoseMs > 0) {
      this.cat.setFrame(8).setFlipX(false);
      if (!settings.reducedFx) this.cat.setAngle(-8 * Math.sin((this.firePoseMs / 220) * Math.PI));
    } else this.cat.setAngle(0);
    if (p.slide.active) this.cat.setFrame(9);
    this.cat.setAlpha(
      this.health.invulnerableMs > 0 && Math.floor(time / 100) % 2 === 0 ? 0.45 : 1,
    );
    this.shadow.setPosition(p.x, p.y + 13).setAlpha(p.body.blocked.down ? 0.27 : 0.1);
    if (
      p.body.blocked.down &&
      (!this.lastGrounded ||
        Math.floor(this.distance / 35) !== Math.floor((this.distance - Math.abs(p.x - oldX)) / 35))
    )
      this.soundscape.foot(!this.lastGrounded);
    this.lastGrounded = p.body.blocked.down;
    const camera = this.cameras.main;
    if (!settings.reducedFx) {
      const ease = Math.min(1, delta * 0.004);
      camera.setFollowOffset(
        camera.followOffset.x + (-p.direction * 50 - camera.followOffset.x) * ease,
        camera.followOffset.y + (85 - camera.followOffset.y) * ease,
      );
    } else camera.setFollowOffset(0, 0);
    this.ui.updatePounce(true, p.pounce.cooldownMs);
    if (!this.encounter?.active && !this.state.boss?.defeated)
      this.shaon?.setFrame(this.state.stage >= 8 ? 2 : this.state.stage >= 5 ? 1 : 0);
    this.ui.setEchoAvailable(this.encounter?.active === true);
    const nearby = this.proximity.update(
      [{ id: 'shaon', distance: Math.hypot(p.x - 1880, p.y - 467) }],
      110,
      150,
    );
    this.ui.setAmbientTarget(nearby);
    if (
      !this.encounter?.active &&
      nearby &&
      this.ui.canShowAmbient &&
      this.proximity.canSpeak(nearby, time)
    )
      this.ui.sayAmbient(t('stairsAmbient'), nearby, shaonWelcome, { x: (1880 - this.cameras.main.scrollX) / 960, y: 0.5 });
    if (p.y > this.state.position.y + 240) {
      this.onFall();
      return;
    }
    if (p.body.blocked.down && stairSurface(p.x, p.y) && !this.fadingSteps?.isUnstable(p.x, p.y))
      this.state.position = { x: p.x, y: p.y };
    this.saved += Math.min(delta, 100);
    if (this.saved > 1400) {
      this.saved = 0;
      this.save();
    }
    this.toy.x =
      950 +
      Math.sin(time * (this.assisted ? 0.0006 : getDifficulty() === 'hard' ? 0.0015 : 0.0012)) *
        110;
    if (Math.hypot(p.x - this.toy.x, p.y - this.toy.y) < 26 && Math.abs(p.body.velocity.x) > 40) {
      p.body.setVelocityX(0);
      this.ui.sayKey('stairsHelp');
    }
    this.tokens.forEach((token, i) => {
      if (!(this.state.tokens & (1 << i)) && Math.hypot(p.x - token.x, p.y - token.y) < 40) {
        this.state.tokens |= 1 << i;
        this.soundscape.interaction('ring');
        this.ui.say(t('stairsToken'));
        this.save();
        this.drawState();
      }
    });
    const ring =
      this.state.stage === 1 ? this.rings[0] : this.state.stage === 7 ? this.rings[1] : undefined;
    if (
      ring &&
      (wasPouncing || p.pounce.active) &&
      Math.abs(p.x - ring.x) < (this.assisted ? 100 : getDifficulty() === 'hard' ? 55 : 70) &&
      Math.abs(p.y - ring.y) < 90
    ) {
      if (this.state.stage === 1) this.state.stage = 2;
      else this.state.finalPounce = true;
      this.soundscape.gateChime(1);
      this.save();
      this.drawState();
      this.objective();
    }
    if (this.state.stage === 2 && p.x > 1580 && p.y < 2050) {
      this.state.stage = 3;
      this.save();
      this.objective();
    }
    if (this.encounter?.active) this.ui.setInteractionPrompt(undefined);
    else if (this.state.stage === 4 && p.x < 400 && p.y < 1690) {
      this.ui.setInteractionPrompt(t('stairsTalk'));
    } else if (this.atSummit() && this.state.stage < 8 && !this.state.boss?.defeated) {
      this.bossIntro();
      this.ui.setInteractionPrompt(undefined);
    } else this.ui.setInteractionPrompt(undefined);
    if (this.state.stage === 5)
      this.flags.forEach((flag, i) => {
        if (
          !(this.state.slalom & (1 << i)) &&
          Math.hypot(p.x - flag.x, p.y - flag.y) <
            (this.assisted ? 95 : getDifficulty() === 'hard' ? 52 : 65)
        ) {
          this.state.slalom |= 1 << i;
          this.soundscape.interaction('ring');
          if (this.state.slalom === 7) this.state.stage = 6;
          this.save();
          this.drawState();
          this.objective();
        }
      });
    if (this.state.stage === 7 && this.state.finalEcho && this.state.finalPounce) this.objective();
  }
  private pounce() {
    if (!this.modal && (this.player as KhadokPlayer).requestPounce()) {
      this.soundscape.pounce();
      this.save();
    }
  }
  private slide() {
    if (this.modal || !this.state.boss?.defeated) return;
    if ((this.player as KhadokPlayer).requestSlidePunch()) {
      this.soundscape.pounce();
      this.ui.say(t('slideCaption'));
      this.save();
      this.burst(this.player.x, this.player.y + 12, 0xe6b977, 5);
    }
  }
  private bossIntro() {
    if (!this.encounter || this.encounter.active || this.encounter.model.phase === 'defeated')
      return;
    if (!this.state.boss?.started) this.health.refill();
    this.ui.updateLives(this.health.remaining);
    this.state.position = { x: 1450, y: 467 };
    // Reaching the summit is sufficient. Old optional toy flags never block combat.
    this.state.stage = 7;
    this.state.slalom = 7;
    this.state.bells = 2;
    this.encounter.begin();
    this.soundscape.setBoss(true);
    this.hostLabel?.setVisible(false);
    this.ribbon?.setVisible(false);
    for (const o of [...this.rings, ...this.flags, ...this.bells, ...this.toyLabels])
      o.setVisible(false);
    const lights = this.add.graphics().setDepth(-5);
    lights
      .fillStyle(0xffd58b, 0.055)
      .fillTriangle(1440, 150, 1310, 480, 1580, 480)
      .fillTriangle(1870, 150, 1720, 480, 2000, 480);
    lights.lineStyle(2, 0xd9b577, 0.55).lineBetween(1320, 478, 1980, 478);
    this.close();
    this.save();
    this.objective();
    this.ui.updateBoss(this.encounter.model.hp, this.encounter.cue());
    this.ui.updateFishFire(true, this.encounter.model.fireCooldown);
    this.ui.say(t(khadokProgress.snapshot.bestFish > 0 ? 'fishBossIntro' : 'fishBossLoan'));
  }
  private atSummit() {
    return this.player.x > 1400 && this.player.y > 250 && this.player.y < 510;
  }
  private fireFish() {
    if (this.modal || !this.encounter?.active) return;
    if (this.encounter.fire()) {
      this.soundscape.interaction('pounce');
      this.firePoseMs = 220;
    }
  }
  private takeHit(force = false) {
    if (!this.health.hurt(force)) return;
    (this.player as KhadokPlayer).cancelAbilities();
    this.ui.updateLives(this.health.remaining);
    this.soundscape.interaction('wrong');
    this.save();
    if (this.health.remaining === 0) this.gameOver();
    else this.ui.say(t('bossHurt'));
  }
  private gameOver() {
    this.encounter?.stop();
    this.cat?.setAlpha(1);
    this.ui.updateLives(0);
    this.show(
      t('bossGameOver'),
      [t('bossRetryLine')],
      [
        {
          label: this.state.boss?.started ? t('bossRetry') : t('retryCheckpoint'),
          run: () => this.retryBoss(),
        },
        { label: t('menuReturn'), run: () => this.scene.start(SCENES.TITLE) },
      ],
    );
    this.ui.showDeathCard();
    this.ui.setExitAction(() => this.scene.start(SCENES.TITLE));
  }
  private retryBoss() {
    this.health.refill();
    this.ui.updateLives(3);
    const player = this.player as KhadokPlayer;
    player.cancelAbilities();
    player.pounce.cooldownMs = player.slide.cooldownMs = 0;
    if (this.state.boss?.started && this.encounter) {
      this.encounter.model.hp = this.state.boss.hp <= 3 ? 3 : 6;
      this.encounter.model.phase = 'idle';
      this.encounter.model.echoCooldown = 0;
      this.encounter.begin();
    } else this.player.body.reset(this.state.position.x, this.state.position.y);
    this.close();
    this.save();
    this.objective();
  }
  private echo() {
    if (this.modal) return;
    audio.play('echo-meow');
    if (this.encounter?.active) {
      if (this.encounter.echo()) {
        this.soundscape.gateChime(0);
        this.save();
      }
      return;
    }
    const p = this.player;
    const reach = this.assisted ? 150 : 110;
    const nearest = this.bells.findIndex((b) => Math.hypot(b.x - p.x, b.y - p.y) < reach);
    if (nearest < 0) return;
    if (nearest === 0 && this.state.stage === 3) this.state.stage = 4;
    else if (this.state.stage === 6 && nearest === this.state.bells + 1) {
      this.state.bells++;
      if (this.state.bells === 2) this.state.stage = 7;
    } else if (this.state.stage === 7 && nearest === 3) this.state.finalEcho = true;
    else {
      this.ui.say(t('stairsWrong'));
      return;
    }
    this.soundscape.gateChime(2);
    this.save();
    this.drawState();
    this.objective();
  }
  private interact() {
    if (this.modal) return;
    if (this.encounter?.active) {
      this.fireFish();
      return;
    }
    if (this.state.stage === 4 && Math.hypot(this.player.x - 220, this.player.y - 1616) < 150) {
      this.show(
        t('stairsHost'),
        [t('bossClimb'), t('stairsReply')],
        [
          {
            label: t('stairsStart'),
            kind: 'advance',
            run: () => {
              this.state.stage = 5;
              this.close();
              this.save();
              this.objective();
            },
          },
        ],
        shaonCoach,
        'dialogue',
      );
      return;
    }
    if (this.atSummit()) {
      this.bossIntro();
    }
  }
  private drawState() {
    this.rings.forEach((r, i) =>
      r.setStrokeStyle(
        4,
        (i === 0 ? this.state.stage >= 2 : this.state.finalPounce) ? 0xaad9a0 : 0xe6b977,
      ),
    );
    this.flags.forEach((f, i) => f.setVisible(!(this.state.slalom & (1 << i))));
    this.tokens.forEach((f, i) => f.setVisible(!(this.state.tokens & (1 << i))));
    this.bells.forEach((b, i) =>
      b.setFillStyle(
        (i === 0 ? this.state.stage >= 4 : i === 3 ? this.state.finalEcho : this.state.bells >= i)
          ? 0x91b68a
          : 0x416c60,
      ),
    );
    this.ui.updateCollectibles(
      t('stairsKeepsakes', {
        count: this.state.tokens.toString(2).replace(/0/g, '').length,
        total: 5,
      }),
    );
  }
  private objective() {
    if (this.encounter?.active) {
      this.ui.updateObjectiveKey('fishBossGoal');
      return;
    }
    const keys = [
      'stairsRoute',
      'stairsPractice',
      'stairsRoute',
      'stairsEcho',
      'stairsMeet',
      'stairsSlalom',
      'stairsBells',
      'stairsFinal',
      'stairsRibbon',
    ] as const;
    this.ui.updateObjectiveKey(
      this.state.stage === 7 && this.state.finalPounce && this.state.finalEcho
        ? 'fishSummitGoal'
        : keys[this.state.stage],
      { count: this.state.bells },
    );
  }
  private save() {
    this.state.cooldown = (this.player as KhadokPlayer).pounce.cooldownMs;
    this.state.slideCooldown = (this.player as KhadokPlayer).slide.cooldownMs;
    this.state.lives = this.health.remaining;
    if (this.encounter?.active || this.encounter?.model.phase === 'defeated')
      this.state.boss = this.encounter.model.snapshot(khadokProgress.slidePunch);
    khadokProgress.saveStairs(this.state);
  }
  private show(
    title: string,
    lines: string[],
    actions: PanelAction[],
    portrait?: string,
    kind: PanelKind = 'system',
  ) {
    this.modal = true;
    this.tweens.pauseAll();
    input.releaseAll();
    this.player.body.setVelocity(0, 0);
    (this.player as KhadokPlayer).cancelAbilities();
    const reopen = () => this.show(title, lines, actions, portrait, kind);
    this.reopen = reopen;
    this.ui.setExitAction(() => this.close());
    this.ui.showPanel(title, lines, actions, { portrait, kind });
  }
  private close() {
    if (this.liftOpening) return;
    if (this.view === 'chapterFour') {
      this.ending();
      return;
    }
    if (this.health.remaining === 0) {
      this.gameOver();
      return;
    }
    if (this.state.stage === 0) {
      this.state.stage = 1;
      this.save();
      this.objective();
    }
    this.view = 'world';
    this.modal = false;
    this.tweens.resumeAll();
    this.paused = false;
    this.reopen = undefined;
    input.releaseAll();
    this.ui.clearMovement();
    this.ui.hidePanel(this.game.canvas);
  }
  private pause() {
    if (this.paused) {
      this.resume();
      return;
    }
    this.previousModal = this.modal ? this.reopen : undefined;
    this.save();
    this.paused = true;
    this.showPause();
  }
  private showPause() {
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
    const reopen = this.previousModal;
    this.previousModal = undefined;
    this.paused = false;
    if (reopen) reopen();
    else this.close();
  }
  private settingsPanel() {
    this.view = 'settings';
    const redraw = () => {
      this.ui.refreshLanguage(t('chapterThree'));
      this.hostLabel?.setText(t('stairsHost'));
      this.toyLabels.forEach((label, i) =>
        label.setText(t('stairsToyNumber', { count: i === 0 || i === 3 ? 1 : i })),
      );
      this.objective();
      this.settingsPanel();
    };
    this.ui.showPanel(
      t('settings'),
      [],
      [
        {
          label: t('back'),
          run: () => {
            this.showPause();
          },
        },
      ],
      { content: settingsView(this.soundscape, redraw) },
    );
  }
  private ending() {
    this.soundscape.setBoss(false);
    this.view = 'world';
    this.ui.updateBoss(undefined);
    this.ui.updateFishFire(false, 0);
    this.encounter?.stop();
    this.soundscape.gateChime(3);
    this.show(
      t(this.state.boss?.defeated ? 'bossDefeated' : 'stairsRibbon'),
      [
        t(this.state.boss?.defeated ? 'bossWon' : 'stairsEnding'),
        ...(this.state.boss?.defeated ? [th('bossCompleteReward')] : []),
      ],
      [
        ...(this.state.boss?.defeated
          ? [{ label: t('chapterFourGo'), run: () => this.chapterFourTransition() }]
          : []),
        ...(!this.state.boss
          ? [
              {
                label: t('bossChallenge'),
                run: () => {
                  this.state.stage = 7;
                  this.state.position = { x: 1640, y: 467 };
                  this.state.lives = 3;
                  this.health.refill();
                  this.encounter?.stop();
                  this.encounter = undefined;
                  this.save();
                  this.scene.restart();
                },
              },
            ]
          : []),
        {
          label: t('replay'),
          run: () => {
            const tokens = this.state.tokens;
            this.state = freshStairCheckpoint();
            this.state.tokens = tokens;
            this.health.refill();
            this.encounter?.stop();
            this.encounter = undefined;
            this.save();
            this.scene.restart();
          },
        },
        { label: t('menuReturn'), run: () => this.scene.start(SCENES.TITLE) },
      ],
      this.state.boss?.defeated ? undefined : shaonProud,
      'choice',
    );
    if (this.state.boss?.defeated) {
      this.shaon?.setTexture('khadok.shaon.throw', 2).setAngle(0).clearTint();
      this.knockoutMotionMs = 1;
      this.ui.showKnockout();
    }
  }
  private async chapterFourTransition() {
    if (this.liftOpening || !khadokProgress.liftUnlocked) return;
    this.liftOpening = true;
    this.modal = true;
    this.ui.clearMovement();
    input.releaseAll();
    this.player.body.setVelocity(0, 0);
    this.soundscape.gateChime(2);
    this.ui.setExitAction(undefined);
    this.ui.showPanel(t('chapterFourArrival'), [t('liftHandoff')], []);
    try {
      const [{ LiftScene }] = await Promise.all([
        import('./LiftScene'),
        new Promise((resolve) => setTimeout(resolve, settings.reducedFx ? 100 : 650)),
      ]);
      if (!this.scene.isActive()) return;
      if (!this.scene.manager.keys[LIFT_SCENE]) this.scene.manager.add(LIFT_SCENE, LiftScene);
      khadokProgress.beginLift();
      sceneHandoff(this, LIFT_SCENE, t('chapterFour'));
      this.scene.start(LIFT_SCENE, { portalArrival: true });
    } catch {
      this.liftOpening = false;
      this.show(
        t('loadError'),
        [t('liftRetryHandoff')],
        [
          { label: t('retry'), run: () => reloadChapter('KhadokLift') },
          { label: t('returnReward'), run: () => this.ending() },
        ],
      );
    }
  }
  protected override onHardLanding(): void {
    this.soundscape.fallVoice();
    this.takeHit(true);
    if (!settings.reducedFx) this.cameras.main.shake(150, 0.004);
  }
  protected override onFall() {
    this.soundscape.fallVoice();
    this.takeHit(true);
    if (this.health.remaining === 0) return;
    input.releaseAll();
    (this.player as KhadokPlayer).cancelAbilities();
    this.player.body.reset(this.state.position.x, this.state.position.y);
    this.player.body.setVelocity(0, 0);
    this.cameras.main.centerOn(this.player.x, this.player.y - 100);
    this.ui.say(t('stairsRecover'));
  }
}

import Phaser from 'phaser';
import { catPose } from './catPose';
import { ProximityDialogue } from './proximity';
import { KhadokPlayer, PLAYER_SPEC } from './KhadokPlayer';
import { pounceKey } from './pounce';
import { DEPTH, SCENES } from '@/config/game';
import { GameScene } from '@/scenes/GameScene';
import { audio } from '@/systems/Audio';
import { input } from '@/systems/InputManager';
import { settings } from '@/systems/Settings';
import { firstChapter, KHADOK_SCENE, LOBBY_SCENE } from './campaign';
import { khadokProgress } from './progress';
import { MARKET_TEXTURE, marketElevation, YARD_TEXTURE, yardElevation } from './artAssets';
import { marketMaterials } from './marketMaterials';
import { chapterOneCast as castAssets, castPortraits, saifulExpressions } from './castAssets';
import { SoundTrail, trailSounds, type TrailSound } from './SoundTrail';
import { soundTrailView, stallOrder } from './soundTrailView';
import { chapterPreferences } from './preferences';
import { settingsView } from './settingsView';
import { chapterLoading } from './chapterLoading';
import { streetFoundation } from './streetFoundation';
import { drawCast, drawFish, drawMimo, makeStreetSurfaces, streetBackdrop } from './streetArt';
import { StreetOverlay } from './StreetOverlay';
import { language, t, th } from './localization';
import { getDifficulty } from './difficulty';
import { marketDialogue, type MarketConversation } from './marketDialogue';
import { mixChannels, StreetAudio } from './StreetAudio';
import {
  brassGateTile,
  fishTrail,
  localCatTile,
  saifulTile,
  streetCheckpoints,
  yardBells,
  yardCheckpoints,
  yardFish,
  StreetRhythm,
  StreetRun,
  writeStreetCheckpoint,
  type StreetCheckpoint,
} from './streetState';

interface LoadingView {
  element: HTMLElement;
  progress: HTMLProgressElement;
}

const pickups = [...fishTrail, ...yardFish];
const checkpoints = [...streetCheckpoints, ...yardCheckpoints];

type Mode = 'intro' | 'playing' | 'dialogue' | 'rhythm' | 'paused' | 'respawning' | 'gameover' | 'complete';

export class KhadokScene extends GameScene {
  private run!: StreetRun;
  private ui!: StreetOverlay;
  private proximity = new ProximityDialogue();
  private detailedCat = false;
  private foliage: Phaser.GameObjects.Image[] = [];
  private signs: { view: Phaser.GameObjects.Text; key: Parameters<typeof t>[0] }[] = [];
  private gaitDistance = 0;
  private priorCatX = 0;
  private cat?: Phaser.GameObjects.Sprite;
  private tokens: Phaser.GameObjects.Image[] = [];
  private backdrop: Phaser.GameObjects.TileSprite[] = [];
  private yard?: Phaser.GameObjects.Image;
  private market?: Phaser.GameObjects.Image;
  private shadow?: Phaser.GameObjects.Ellipse;
  private openingTimer?: Phaser.Time.TimerEvent;
  private shopkeeper?: Phaser.GameObjects.Image;
  private rhythm = new StreetRhythm();
  private trail = new SoundTrail(this.rhythm);
  private trailView?: ReturnType<typeof soundTrailView>;
  private handledStreetKeys = new WeakSet<KeyboardEvent>();
  private mode: Mode = 'intro';
  private conversation: { name: MarketConversation; index: number } | undefined;
  private resumeMode: 'playing' | 'rhythm' | 'dialogue' = 'playing';
  private untimed = false;
  private streetAudio = new StreetAudio();
  private wasGrounded = false;
  private landingUntil = 0;
  private saifulMoodUntil = 0;
  private lastGait = 0;
  private gate?: Phaser.GameObjects.Rectangle;
  private gateLeaf?: Phaser.GameObjects.Graphics;
  private gatePassage?: Phaser.GameObjects.Text;
  private marketShutter?: Phaser.GameObjects.Rectangle;
  private shutterArt?: Phaser.GameObjects.Container;
  private yardDoor?: Phaser.GameObjects.Rectangle;
  private bells: Phaser.GameObjects.Arc[] = [];
  private handcart?: Phaser.GameObjects.Container;
  private cartElapsed = 0;
  private cartTouched = false;
  private shutterHintShown = false;
  private tutorialVisible = false;
  private resonator?: Phaser.GameObjects.Arc;
  private cueWasOpen = false;
  private usedUntimed = false;
  private birds!: Phaser.GameObjects.Graphics;
  private portalLoading = false;
  private portalEpoch = 0;
  private portalProceed?: () => void;
  private checkpointRestartPending = false;

  constructor() {
    super(KHADOK_SCENE);
  }

  override burst(x: number, y: number, tint: number, quantity: number): void {
    if (chapterPreferences().effects) super.burst(x, y, tint, quantity);
  }

  protected override createWorldPlayer(x: number, y: number): KhadokPlayer {
    return new KhadokPlayer(this, x, y, PLAYER_SPEC);
  }

  private pounce():void { /* Pounce is introduced in Chapter 2. */ }
  private slide():void { /* Slide Punch belongs to the Shaon reward. */ }

  preload(): void {
    const loading = (this.sys.settings.data as { loading?: LoadingView }).loading;
    if (loading) {
      const updateProgress = (value: number) => {
        loading.progress.value = value;
      };
      this.load.on('progress', updateProgress);
      this.load.once('complete', () => this.load.off('progress', updateProgress));
    }
    if (!this.textures.exists(YARD_TEXTURE)) this.load.image(YARD_TEXTURE, yardElevation);
    if (!this.textures.exists(MARKET_TEXTURE)) this.load.image(MARKET_TEXTURE, marketElevation);
    for (const asset of Object.values(marketMaterials)) {
      if (!this.textures.exists(asset.key)) this.load.image(asset.key, asset.url);
    }
    const { mimo, saiful, localCat } = castAssets;
    if (!this.textures.exists(mimo.key))
      this.load.spritesheet(mimo.key, mimo.url, { frameWidth: 384, frameHeight: 240 });
    if (!this.textures.exists(saiful.key))
      this.load.spritesheet(saiful.key, saiful.url, { frameWidth: 320, frameHeight: 640 });
    for (const asset of [localCat]) {
      if (!this.textures.exists(asset.key)) this.load.image(asset.key, asset.url);
    }
  }

  override create(
    data: { levelId?: string; checkpoint?: StreetCheckpoint; loading?: LoadingView; respawn?: boolean } = {},
  ): void {
    data.loading?.element.remove();
    this.checkpointRestartPending = false;
    this.resumeMode = 'playing';
    if (data.respawn) input.releaseAll();
    this.portalEpoch++;
    this.portalLoading = false;
    this.portalProceed = undefined;
    this.run = new StreetRun(data.checkpoint);
    this.conversation = undefined;
    this.streetAudio = new StreetAudio();
    this.wasGrounded = false;
    this.lastGait = 0;
    this.rhythm = new StreetRhythm(getDifficulty(), data.checkpoint?.rhythm);
    this.trail = new SoundTrail(this.rhythm);
    this.trailView = undefined;
    this.untimed = chapterPreferences().assisted;
    this.usedUntimed = this.untimed || data.checkpoint?.rhythm?.assisted === true;
    this.proximity = new ProximityDialogue();
    this.cueWasOpen = false;
    this.mode = data.checkpoint ? 'playing' : 'intro';
    for (const key of Object.values({ ...castAssets, ...marketMaterials }).map(
      (asset) => asset.key,
    )) {
      if (this.textures.exists(key))
        this.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
    }
    this.resetWorld(firstChapter);
    this.buildWorld(this.run.checkpoint.tile, makeStreetSurfaces(this), !data.respawn && this.run.lives > 0 && !settings.reducedFx);
    if (data.respawn || this.run.lives === 0) this.cameras.main.centerOn(this.player.x, this.player.y);
    this.cameras.main.roundPixels = false;
    streetFoundation(this);
    this.backdrop = [];
    if (this.textures.exists(MARKET_TEXTURE)) {
      this.market = this.add
        .image(0, -1, MARKET_TEXTURE)
        .setOrigin(0)
        .setScrollFactor(0)
        .setDisplaySize(1485, 495)
        .setDepth(DEPTH.background);
      this.add
        .rectangle(0, 511, 960, 29, 0x323735)
        .setOrigin(0)
        .setScrollFactor(0)
        .setDepth(DEPTH.hills);
    } else this.backdrop = streetBackdrop(this);
    if (this.market && this.textures.exists(YARD_TEXTURE)) {
      this.yard = this.add
        .image(0, -1, YARD_TEXTURE)
        .setOrigin(0)
        .setScrollFactor(0)
        .setDisplaySize(1503, 501)
        .setDepth(DEPTH.background + 1)
        .setAlpha(0);
    }
    this.bells = [];
    this.cartElapsed = 0;
    this.cartTouched = false;
    this.shutterHintShown = false;
    this.tutorialVisible = false;
    this.buildStreetProps();
    this.birds = this.add
      .graphics()
      .setScrollFactor(0)
      .setDepth(DEPTH.clouds - 1);
    this.birds.lineStyle(2, 0x786954, 0.65);
    for (const [x, y] of [
      [0, 0],
      [24, 12],
      [48, -8],
    ]) {
      this.birds
        .beginPath()
        .moveTo(x, y)
        .lineTo(x + 7, y + 3)
        .lineTo(x + 14, y)
        .strokePath();
    }
    this.birds.setVisible(!settings.reducedFx);
    this.ui = new StreetOverlay(
      {
        interact: { label: t('interact'), run: () => this.interact() },
        hint: { label: t('hint'), run: () => this.hint() },
        pause: { label: t('pause'), run: () => this.pauseStreet() },
        echo: { label: t('echo'), run: () => this.echoMeow() },
      },
      t('chapter'),
      true,
    );
    this.ui.setEchoAvailable(this.run.solvedRhythm || khadokProgress.echoMeow);
    this.ui.addPounce(() => this.pounce());
    this.ui.addSlidePunch(()=>this.slide());
    this.ui.updatePounce(false,0);
    this.updateObjective();
    this.ui.updateFish(this.run.fish.size, pickups.length);
    this.ui.updateLives(this.run.lives);
    this.bindStreetInput();
    this.events.once('shutdown', () => {
      this.ui.destroy();
      this.cat = undefined;
      this.market = undefined;
      this.yard = undefined;
      this.shadow = undefined;
      this.shopkeeper = undefined;
      this.openingTimer = undefined;
      this.gate = undefined;
      this.gateLeaf = undefined;
      this.gatePassage = undefined;
      this.resonator = undefined;
      this.marketShutter = undefined;
      this.shutterArt = undefined;
      this.yardDoor = undefined;
      this.handcart = undefined;
      this.streetAudio.destroy();
    });

    if (this.run.lives === 0) this.showGameOver();
    else if (this.mode === 'intro') this.showIntro(0);
    else {
      this.ui.hidePanel(this.game.canvas);
      this.ui.say(t('restored'));
    }
  }

  override update(time: number, delta: number): void {
    this.ui?.tick(delta);
    this.streetAudio.sync(this.mode === 'respawning' || this.mode === 'gameover' ? 'paused' : this.mode);
    if (this.mode === 'rhythm') {
      return;
    }
    if (this.mode === 'intro' && !settings.reducedFx) {
      this.birds.setPosition(430 + ((time * 0.025) % 500), 107);
      if (this.backdrop[0]) this.backdrop[0].tilePositionX += Math.min(delta, 32) * 0.004;
      return;
    }
    if (this.mode !== 'playing') return;

    this.advanceWorld(time, delta);
    this.ui.updatePounce(false,0);
    this.ui.updateSlidePunch(false,0);
    if (this.mode !== 'playing') return;
    this.updateStreetObstacles(delta);
    const talkTarget = this.nearbySpeaker();
    // Step 6 smart chip target: Saiful -> gate resonator -> yard exit.
    this.ui.updateGuidance(
      { x: this.player.x, y: this.player.y },
      !this.run.solvedRhythm
        ? this.level.tileToWorld(saifulTile.x, saifulTile.y)
        : !this.run.gateOpened && this.resonator
          ? { x: this.resonator.x, y: this.resonator.y }
          : this.level.goal
            ? { x: this.level.goal.x, y: this.level.goal.y }
            : undefined,
    );
    const gateNear = Boolean(this.resonator && this.near(this.resonator, 140));
    this.ui.root.toggleAttribute('data-gate-cue', gateNear);
    const echoNear =
      gateNear ||
      this.bells.some((bell) => this.near(bell, 130));
    this.ui.setEchoAvailable(
      Boolean(echoNear && (this.run.solvedRhythm || khadokProgress.echoMeow)),
    );
    for (const [i, plant] of this.foliage.entries())
      plant.setRotation(settings.reducedFx ? 0 : Math.sin(time * 0.0008 + i) * 0.008);
    if (this.resonator && this.near(this.resonator, 140) && !this.run.gateOpened) {
      this.ui.setInteractionPrompt(th(this.run.solvedRhythm ? 'gateActivate' : 'gateLearn'));
      this.resonator.setStrokeStyle(3, this.run.solvedRhythm ? 0xffe0a0 : 0x3e3326);
    } else if (this.nearbyYardBell() >= 0) this.ui.setInteractionPrompt(th('bellActivate'));
    else this.ui.setTalkTarget(talkTarget);
    this.ui.setAmbientTarget(talkTarget);
    if (talkTarget && this.ui.canShowAmbient && this.proximity.canSpeak(talkTarget, time)) {
      this.ui.sayAmbient(
        t(
          talkTarget === 'cat'
            ? 'catLine'
            : this.run.solvedRhythm
              ? 'saifulAmbient'
              : 'saifulGreets',
        ),
        talkTarget,
        talkTarget === 'cat' ? castPortraits.localCat : saifulExpressions[0],
        this.speakerAnchor(talkTarget),
      );
    }
    if (this.tutorialVisible && this.player.x >= 405) {
      this.tutorialVisible = false;
      this.ui.setTutorialVisible(false);
    }
    this.birds
      .setVisible(!settings.reducedFx && chapterPreferences().effects)
      .setPosition(((time * 0.025) % 1020) - 60, 107);
    if (!settings.reducedFx) this.lookAhead(delta);
    if (this.market) {
      const camera = this.cameras.main;
      const gate = this.level.tileToWorld(brassGateTile.x, brassGateTile.y).x;
      const transition = gate - camera.width / 2;
      const progress = Math.min(1, Math.max(0, camera.scrollX / transition));
      this.market.x = -Math.max(0, this.market.displayWidth - camera.width) * progress;
      if (this.yard) {
        const range = this.level.widthPx - camera.width - transition;
        const yardProgress = Math.min(1, Math.max(0, (camera.scrollX - transition) / range));
        this.yard.x = -(this.yard.displayWidth - camera.width) * yardProgress;
        this.yard.alpha = Math.min(1, Math.max(0, (camera.scrollX - transition + 240) / 480));
      }
    }
    for (const [index, layer] of this.backdrop.entries()) {
      layer.tilePositionX = settings.reducedFx
        ? 0
        : this.cameras.main.scrollX * (index === 0 ? 0.14 : 0.42);
    }
    if (this.cat && this.shadow) {
      const grounded = this.player.body.blocked.down;
      const frame = Number(this.player.frame.name) || 0;
      const idle = Math.abs(this.player.body.velocity.x) < 12 && grounded;
      if (grounded && !this.wasGrounded) this.landingUntil = time + 80;
      this.gaitDistance += Math.abs(this.player.x - this.priorCatX);
      this.priorCatX = this.player.x;
      const gait = idle ? 0 : 1 + (Math.floor(this.gaitDistance / 18) % 2);
      if (grounded && time > 120) {
        if (!this.wasGrounded) this.streetAudio.foot(true);
        else if (gait === 1 && this.lastGait === 2) this.streetAudio.foot(false);
      }
      this.wasGrounded = grounded;
      this.lastGait = gait;
      const pouncing = (this.player as KhadokPlayer).pounce.active;
      const pose = this.detailedCat
        ? !pouncing && grounded && time < this.landingUntil
          ? 9
          : catPose(
              grounded,
              this.player.body.velocity.x,
              this.player.body.velocity.y,
              this.gaitDistance,
              time,
              pouncing,
            )
        : frame;
      const scale = this.detailedCat ? 0.2 : 0.53;
      this.cat
        .setPosition(this.player.x, this.player.y + 13)
        .setFrame(pose)
        .setFlipX(this.player.flipX)
        .setScale(scale)
        .setAngle(0);
      if((this.player as KhadokPlayer).slide.active)this.cat.setFrame(9);
      this.shadow.setPosition(this.player.x + 2, this.player.y + 13).setVisible(grounded);
    }
    if (this.mode !== 'playing') return;
    this.collectFish();
    if (this.player.body.blocked.down) {
      for (const tile of checkpoints) {
        const marker = this.level.tileToWorld(tile.x, tile.y);
        if (this.near(marker, 23) && this.run.reachCheckpoint(tile)) {
          writeStreetCheckpoint(this.run.checkpoint);
          audio.play('ui');
          this.ui.say(t('saved'));
        }
      }
    }
  }

  protected override onHardLanding():void{this.onFall();}
  protected override onFall(): void {
    if (this.mode !== 'playing' || this.checkpointRestartPending) return;
    this.streetAudio.fallVoice();
    this.run.loseLife();
    writeStreetCheckpoint(this.run.checkpoint);
    this.ui.updateLives(this.run.lives);
    if (this.run.lives === 0) this.showGameOver();
    else this.restoreCheckpoint();
  }

  private showGameOver(): void {
    this.mode = 'gameover';
    this.dying = true;
    input.releaseAll();
    this.ui.clearMovement();
    (this.player as KhadokPlayer).cancelAbilities();
    const tile = this.run.checkpoint.tile;
    const spawn = this.level.tileToWorld(tile.x, tile.y);
    this.player.body.reset(spawn.x, spawn.y);
    this.player.body.stop();
    this.cat?.setPosition(spawn.x, spawn.y + 13).setVisible(true).setAlpha(1).setFrame(0);
    this.shadow?.setPosition(spawn.x + 2, spawn.y + 13).setVisible(true);
    this.cameras.main.stopFollow();
    this.cameras.main.centerOn(spawn.x, spawn.y);
    this.ui.updateLives(0);
    this.ui.showPanel(t('outOfHearts'), [t('checkpointSafe')], [
      { label: t('retryCheckpoint'), run: () => this.retryAfterGameOver() },
      { label: t('menuReturn'), run: () => this.scene.start(SCENES.TITLE) },
    ]);
  }

  private retryAfterGameOver(): void {
    if (this.mode !== 'gameover' || this.checkpointRestartPending) return;
    this.run.refillLives();
    writeStreetCheckpoint(this.run.checkpoint);
    this.restoreCheckpoint();
  }

  private buildStreetProps(): void {
    this.foliage = [];
    this.signs = [];
    this.detailedCat = this.textures.exists(castAssets.mimo.key);
    const mimo = this.detailedCat ? castAssets.mimo.key : drawMimo(this);
    this.gaitDistance = 0;
    this.priorCatX = this.player.x;
    if (mimo) {
      this.player.setVisible(false);
      this.shadow = this.add
        .ellipse(this.player.x + 2, this.player.y + 13, 31, 5, 0x1b2521, 0.37)
        .setDepth(DEPTH.player - 1);
      this.cat = this.add
        .sprite(this.player.x, this.player.y + 13, mimo, 0)
        .setOrigin(0.5, this.detailedCat ? 0.96 : 0.94)
        .setScale(this.detailedCat ? 0.2 : 0.53)
        .setDepth(DEPTH.player);
    }
    const fish = drawFish(this);
    const hasLocal = this.textures.exists(castAssets.localCat.key);
    const hasSaiful = this.textures.exists(castAssets.saiful.key);
    const fallback = hasLocal && hasSaiful ? {} : drawCast(this);
    this.tokens = pickups.map((tile, index) => {
      const { x, y } = this.level.tileToWorld(tile.x, tile.y);
      return this.add
        .image(x, y, fish ?? '__WHITE')
        .setDepth(DEPTH.items)
        .setScale(fish ? 0.72 : 0.48)
        .setVisible(!this.run.fish.has(index));
    });
    const local = this.level.tileToWorld(localCatTile.x, localCatTile.y);
    const saiful = this.level.tileToWorld(saifulTile.x, saifulTile.y);
    const localArt = hasLocal ? castAssets.localCat.key : fallback.local;
    const saifulArt = hasSaiful ? castAssets.saiful.key : fallback.saiful;
    if (localArt) {
      this.add.ellipse(local.x, local.y + 15, 26, 5, 0x1b2521, 0.42).setDepth(DEPTH.npcs - 1);
      const spr = this.add
        .image(local.x, local.y + 16, localArt)
        .setOrigin(0.5, 1)
        .setDepth(DEPTH.npcs);
      if (hasLocal) spr.setScale(0.34);
    }
    if (saifulArt) {
      this.add.ellipse(saiful.x + 3, saiful.y + 15, 35, 6, 0x1b2521, 0.42).setDepth(DEPTH.npcs - 1);
      this.shopkeeper = this.add
        .image(saiful.x, saiful.y + 16, saifulArt)
        .setOrigin(0.5, 1)
        .setDepth(DEPTH.npcs);
      if (hasSaiful) this.shopkeeper.setScale(0.18);
    }
    const props = this.add.graphics().setDepth(DEPTH.npcs - 1);
    const pavement = 14 * this.level.tileSize;
    this.buildNeighbourhoodDetails(pavement);
    // Drain channels mark the two intentional gaps without adding collision.
    for (const [tile, width] of [
      [33, 64],
      [64, 64],
      [115, 96],
      [143, 96],
    ]) {
      const x = tile * this.level.tileSize;
      const drain = this.add.graphics().setDepth(DEPTH.tiles - 1);
      drain.fillStyle(0x212e2b).fillRect(x, pavement, width, 96);
      drain.fillStyle(0x455f55).fillRect(x + 5, pavement + 45, width - 10, 4);
      drain.fillStyle(0x797f64, 0.55).fillRect(x + 16, pavement + 49, 33, 2);
    }
    for (const tile of checkpoints) {
      const { x } = this.level.tileToWorld(tile.x, tile.y);
      props.fillStyle(0x70564a).fillRect(x - 2, pavement - 40, 4, 40);
      if (!this.marketProp('bell', x, pavement - 25, 34)) {
        props.fillStyle(0x345b51).fillRoundedRect(x - 16, pavement - 51, 32, 23, 4);
        props.lineStyle(2, 0xf2cf88).strokeCircle(x, pavement - 39, 6);
      }
    }
    for (const [index, x] of [201, 790, 1245, 1779, 2309, 3088, 3515, 4744].entries()) {
      const plant = this.marketProp('plant', x, pavement, index % 3 === 0 ? 52 : 41);
      props.fillStyle(0x17231d, 0.38).fillEllipse(x, pavement, 33, 5);
      if (plant) {
        plant.setFlipX(index % 2 === 1).setDepth(DEPTH.npcs - 1);
        this.foliage.push(plant);
      } else {
        props.fillStyle(0x9b5b45).fillRoundedRect(x - 9, pavement - 13, 18, 13, 3);
        props.fillStyle(0x6d923f).fillEllipse(x, pavement - 20, 19, 19);
      }
    }
    // Brackets and ropes explain the one-way shelves. They remain decorative.
    const framing = this.add.graphics().setDepth(DEPTH.tiles - 1);
    for (const [rowIndex, row] of firstChapter.map.entries()) {
      for (const span of row.matchAll(/=+/g)) {
        const edge = span.index * this.level.tileSize;
        const width = span[0].length * this.level.tileSize;
        const top = rowIndex * this.level.tileSize;
        const depth = pavement - top;
        const onTimber = this.textures.exists(marketMaterials.timber.key);
        for (const offset of [8, width - 9]) {
          const postX = edge + offset;
          framing.fillStyle(0x352d25, 0.9).fillRect(postX - 2, top + 8, 7, depth - 8);
          framing.fillStyle(0x695142, 0.8).fillEllipse(postX + 1, pavement - 1, 19, 5);
          if (onTimber)
            this.add
              .image(postX + 1, top + (depth + 8) / 2, marketMaterials.timber.key)
              .setDisplaySize(depth - 8, 5)
              .setAngle(90)
              .setTint(0x8b7761)
              .setDepth(DEPTH.tiles - 0.5);
          framing.fillStyle(0xaa9278, 0.86).fillCircle(postX + 1, top + 13, 2);
        }
        framing.lineStyle(4, 0x4b3b2e, 0.87);
        framing.lineBetween(edge + 9, top + 42, edge + 39, top + 11);
        framing.lineBetween(edge + width - 10, top + 42, edge + width - 40, top + 11);
        framing.lineStyle(1, 0xb39170, 0.65);
        framing.lineBetween(edge + 10, top + 42, edge + 40, top + 11);
        framing.lineBetween(edge + width - 10, top + 42, edge + width - 40, top + 11);
      }
    }
    // A small drum station identifies Saiful's challenge before the panel opens.
    const drumX = saiful.x + 37;
    props.fillStyle(0x232e2a, 0.5).fillEllipse(drumX, pavement - 1, 38, 6);
    if (!this.marketProp('dhol', drumX, pavement, 38)) {
      props.fillStyle(0x654736).fillRoundedRect(drumX - 13, pavement - 23, 26, 22, 5);
      props.fillStyle(0xe6c499).fillEllipse(drumX, pavement - 23, 22, 6);
    }
    this.drawStreetSign('cat', local.x, local.y - 31);
    this.drawStreetSign('saiful', saiful.x, saiful.y - (hasSaiful ? 102 : 82));
    const exit = this.level.goal!;
    exit.setVisible(false);
    const goal = this.level.tileToWorld(brassGateTile.x, brassGateTile.y);
    this.buildMarketShutter(saiful.x + 126, pavement);
    this.buildYard(props, exit.x, pavement);
    props.fillStyle(0x79574b).fillRoundedRect(goal.x - 46, pavement - 121, 92, 122, 45);
    props.fillStyle(0xd5a972).fillRoundedRect(goal.x - 38, pavement - 114, 76, 115, 40);
    props.fillStyle(0x142e29).fillRoundedRect(goal.x - 29, pavement - 104, 58, 104, 29);
    props.fillStyle(0xb9a078).fillRect(goal.x - 29, pavement - 4, 58, 4);
    this.gatePassage = this.drawStreetSign('gateOpenPath', goal.x, pavement - 43)
      .setVisible(this.run.gateOpened);
    if (!this.run.gateOpened) {
      this.gateLeaf = this.add.graphics().setPosition(goal.x, pavement).setDepth(DEPTH.npcs - 1);
      this.gateLeaf.fillStyle(0x47645c).fillRoundedRect(-29, -104, 58, 104, 29);
      this.gateLeaf.lineStyle(1, 0x718c77).lineBetween(0, -96, 0, -5);
      this.gateLeaf.fillStyle(0xd5a972).fillCircle(-5, -42, 3).fillCircle(5, -42, 3);
    }
    this.drawStreetSign('gate', goal.x, pavement - 123);
    this.resonator = this.add
      .circle(goal.x - 88, pavement - 34, 10, this.run.gateOpened ? 0x72a18a : 0xc59152)
      .setStrokeStyle(2, 0x3e3326)
      .setDepth(DEPTH.npcs);
    props.fillStyle(0x503c2e).fillRect(goal.x - 91, pavement - 35, 6, 35);
    props.lineStyle(1, 0xd7bc81).strokeCircle(goal.x - 88, pavement - 34, 5);
    if (!this.run.gateOpened) {
      this.gate = this.add
        .rectangle(goal.x - 28, pavement - 65, 13, 130, 0xa66e47)
        .setDepth(DEPTH.items);
      this.physics.add.existing(this.gate, true);
      this.level.solids.add(this.gate);
    }
    this.physics.add.overlap(this.player, exit, () => this.finish());
  }

  private buildNeighbourhoodDetails(pavement: number): void {
    // Architectural dressing follows the full route; every shape is non-colliding.
    const details = this.add.graphics().setDepth(DEPTH.background + 3);
    for (const [index, x] of [510, 1440, 1900, 2460, 2990, 3650, 4590, 4940].entries()) {
      // Recessed rainwater pipe, masonry joints and a small doorstep shadow.
      details.fillStyle(0x162e29, 0.23).fillRect(x + 3, 170, 6, pavement - 170);
      details.lineStyle(3, 0x7b7960, 0.65).lineBetween(x, 168, x, pavement - 5);
      details.lineStyle(1, 0xc0b28b, 0.55).lineBetween(x - 1, 171, x - 1, pavement - 9);
      for (const y of [240, 340])
        details.lineStyle(2, 0x3f4b3e, 0.7).lineBetween(x - 4, y, x + 4, y);
      details.fillStyle(0x14271f, 0.13).fillEllipse(x + 12, pavement - 2, 42, 5);
      if (index % 2 === 0) {
        details.lineStyle(1, 0x3a493a, 0.5).lineBetween(x - 80, 190, x + 70, 202);
        for (let n = 0; n < 3; n++) {
          details
            .fillStyle([0x637b72, 0x9b7459, 0xb2a07a][n], 0.65)
            .fillRect(x - 48 + n * 28, 194 + n * 2, 18, 25 + n * 4);
        }
      }
    }
    // Warm shop light connects Saiful's drum, counter and shutter area.
    details.fillStyle(0xf3ce8c, 0.055).fillEllipse(2670, 340, 290, 210);
    details.fillStyle(0x1a2921, 0.12).fillEllipse(2670, pavement - 1, 185, 8);
  }

  private buildMarketShutter(x: number, pavement: number): void {
    const wood = this.add.graphics();
    wood.fillStyle(0x322c22).fillRect(-23, -355, 7, 356);
    wood.fillStyle(0x322c22).fillRect(16, -355, 7, 356);
    wood.fillStyle(0x97714d).fillRect(-22, -352, 2, 352);
    wood.fillStyle(0x97714d).fillRect(17, -352, 2, 352);
    wood.setPosition(x, pavement).setDepth(DEPTH.tiles - 1);
    if (this.run.solvedRhythm) return;
    const sign = this.drawStreetSign('marketShutter', x, pavement - 162);
    this.marketShutter = this.add
      .rectangle(x, pavement - 155, 38, 310, 0x40615a, 0)
      .setDepth(DEPTH.tiles);
    this.physics.add.existing(this.marketShutter, true);
    this.level.solids.add(this.marketShutter);
    const shutter = this.add.graphics();
    shutter.fillStyle(0x254743).fillRect(-17, -300, 34, 300);
    for (let y = -298; y < 0; y += 7) {
      shutter.fillStyle(0x6a8274).fillRect(-16, y, 32, 2);
      shutter.fillStyle(0x162a28).fillRect(-16, y + 5, 32, 1);
    }
    shutter.fillStyle(0xaa6c47).fillRect(-17, -11, 34, 10);
    shutter.fillStyle(0xe9c180).fillRect(-8, -9, 16, 3);
    const leaves: Phaser.GameObjects.GameObject[] = [shutter];
    if (this.textures.exists(marketMaterials.metal.key)) {
      leaves.push(
        this.add
          .tileSprite(0, -155, 30, 277, marketMaterials.metal.key)
          .setTileScale(0.68, 0.58)
          .setTint(0x76928a),
      );
    }
    leaves.push(sign.setPosition(0, -162));
    this.shutterArt = this.add.container(x, pavement, leaves).setDepth(DEPTH.tiles);
  }

  private buildYard(props: Phaser.GameObjects.Graphics, exitX: number, pavement: number): void {
    for (const [index, tile] of yardBells.entries()) {
      const point = this.level.tileToWorld(tile.x, tile.y);
      const color = this.run.bells & (1 << index) ? 0x75b99a : 0xd8a345;
      const bell = this.add
        .circle(point.x, point.y, 12, color)
        .setStrokeStyle(2, 0xffdc89)
        .setDepth(DEPTH.npcs);
      this.bells.push(bell);
      props.lineStyle(2, 0x654b36).lineBetween(point.x, point.y - 48, point.x, point.y - 11);
      props.fillStyle(0x654b36).fillRect(point.x - 15, point.y - 51, 30, 5);
      this.drawStreetSign(index === 0 ? 'upperBell' : 'lowerBell', point.x, point.y - 35);
    }
    props.fillStyle(0x654e3d).fillRoundedRect(exitX - 63, pavement - 143, 126, 144, 48);
    props.fillStyle(0xb8a27a).fillRoundedRect(exitX - 52, pavement - 134, 104, 135, 40);
    props.fillStyle(0x1c3b34).fillRoundedRect(exitX - 40, pavement - 124, 80, 125, 35);
    this.drawStreetSign('yardArch', exitX, pavement - 151);
    if (this.run.bellsRung < yardBells.length) {
      this.yardDoor = this.add
        .rectangle(exitX - 34, pavement - 106, 26, 212, 0x496052)
        .setDepth(DEPTH.items);
      this.physics.add.existing(this.yardDoor, true);
      this.level.solids.add(this.yardDoor);
    }
    const cart = this.add.graphics();
    cart.fillStyle(0x1f281f, 0.42).fillEllipse(0, 0, 66, 7);
    cart.fillStyle(0x2c271f).fillCircle(-20, -6, 8).fillCircle(20, -6, 8);
    cart.fillStyle(0x8c7655).fillCircle(-20, -6, 3).fillCircle(20, -6, 3);
    cart.fillStyle(0x41372a).fillRoundedRect(-31, -26, 62, 17, 3);
    cart.fillStyle(0xb28652).fillRect(-26, -29, 53, 9);
    cart.fillStyle(0xd7a661).fillRect(-21, -43, 30, 14);
    cart.lineStyle(2, 0x795936).lineBetween(-14, -42, -14, -29).lineBetween(2, -42, 2, -29);
    cart.fillStyle(0xd5b464).fillCircle(-26, -26, 3).fillCircle(26, -26, 3);
    const image = this.marketProp('cart', 0, 0, 79);
    if (image) {
      cart.clear();
      cart.fillStyle(0x15241e, 0.48).fillEllipse(0, 0, 70, 7);
    }
    this.handcart = this.add
      .container(4380, pavement, image ? [cart, image] : [cart])
      .setDepth(DEPTH.npcs);
  }

  private marketProp(
    name: 'plant' | 'dhol' | 'cart' | 'bell',
    x: number,
    y: number,
    size: number,
  ): Phaser.GameObjects.Image | undefined {
    const key = marketMaterials[name].key;
    if (!this.textures.exists(key)) return;
    return this.add
      .image(x, y, key)
      .setOrigin(0.5, 1)
      .setDisplaySize(size, size)
      .setDepth(DEPTH.npcs);
  }

  private updateStreetObstacles(delta: number): void {
    if (
      this.marketShutter &&
      !this.shutterHintShown &&
      Math.abs(this.player.x - this.marketShutter.x) < 52
    ) {
      this.shutterHintShown = true;
      this.ui.sayKey('marketClosed', undefined, castPortraits.saiful);
    }
    if (!this.handcart || !this.run.gateOpened) return;
    this.cartElapsed += Math.min(delta, 100);
    const phase = this.cartElapsed / (getDifficulty() === 'hard' ? 780 : 1120);
    this.handcart.x = 4380 + Math.sin(phase) * 59;
    const inReach =
      Math.abs(this.player.x - this.handcart.x) < 35 && this.player.y > this.handcart.y - 47;
    if (inReach && !this.cartTouched) {
      this.player.body.setVelocityX(this.player.x < this.handcart.x ? -150 : 150);
      this.player.body.setVelocityY(-165);
      this.ui.say(t('cartHint'));
      audio.play('deny');
    }
    this.cartTouched = inReach;
  }

  private drawStreetSign(
    key: Parameters<typeof t>[0],
    x: number,
    y: number,
  ): Phaser.GameObjects.Text {
    const view = this.add
      .text(x, y, t(key), {
        fontFamily: language === 'bn' ? 'Noto Sans Bengali' : 'system-ui',
        fontSize: '15px',
        resolution: 3,
        fontStyle: 'bold',
        color: '#fff3d7',
        backgroundColor: '#49362b',
        padding: { x: 7, y: 3 },
      })
      .setOrigin(0.5)
      .setDepth(DEPTH.npcs + 1);
    this.signs.push({ view, key });
    return view;
  }

  private near(point: { x: number; y: number }, distance: number): boolean {
    return Math.hypot(this.player.x - point.x, this.player.y - point.y) <= distance;
  }

  private collectFish(): void {
    for (const [index, token] of this.tokens.entries()) {
      if (!token.visible || !this.near(token, 26)) continue;
      this.run.fish.add(index);
      token.setVisible(false);
      audio.play('coin');
      this.burst(token.x, token.y, 0xffcc76, 5);
      this.ui.updateFish(this.run.fish.size, pickups.length);
    }
  }

  private bindStreetInput(): void {
    const keys = this.input.keyboard;
    const bind = (key: string, run: () => void) => {
      const eventName = 'keydown-' + key;
      const handler = (event: KeyboardEvent) => {
        // Phaser may revisit a queued DOM event across a focus/scene update.
        // A single physical press must never advance two dialogue states or exit then pause.
        if (event.repeat || this.handledStreetKeys.has(event)) return;
        this.handledStreetKeys.add(event);
        run();
      };
      keys?.on(eventName, handler);
      this.events.once('shutdown', () => keys?.off(eventName, handler));
    };
    bind('E', () => this.interact());
    bind('F',()=>this.slide());
    for (const i of [0, 1, 2]) {
      // Keys follow the visible stall position, which rotates per latch.
      const pick = () => this.chooseTrailSound(
        (this.trail.practice ? trailSounds : stallOrder[this.rhythm.round % 3])[i]);
      bind(['ONE', 'TWO', 'THREE'][i], pick);
      bind('NUMPAD_' + ['ONE', 'TWO', 'THREE'][i], pick);
    }
    bind('H', () => this.hint());
    bind('Q', () => this.echoMeow());
    for (const key of ['SHIFT', 'X'] as const)
      bind(key, () => {
        if (pounceKey() === key) this.pounce();
      });
    bind('ESC', () => {
      if (this.mode === 'gameover') this.scene.start(SCENES.TITLE);
      else if (this.mode === 'paused' && this.ui.root.dataset.view === 'settings') this.showPause();
      else if (this.mode === 'rhythm') this.leaveSoundTrail();
      else if (this.mode === 'dialogue') this.leaveMarketTalk();
      else this.pauseStreet();
    });
    bind('P', () => this.pauseStreet());
    bind('R', () => {
      if (this.mode === 'gameover') this.retryAfterGameOver();
      else if (this.mode === 'playing' || this.mode === 'rhythm' || this.mode === 'dialogue')
        this.restoreCheckpoint();
    });
  }

  private showIntro(index: number): void {
    this.openingTimer?.remove();
    this.openingTimer = undefined;
    if (index === 0) audio.play('street-open');
    // Step 4: one opening card (scene, scent, thought, controls).
    const lines = [t('wide'), t('thought')];
    this.ui.showPanel(
      t('chapter'),
      lines,
      [
        {
          label: t('startChapter'),
          kind: 'advance',
          run: () => this.startPlay(),
        },
        { label: t('skip'), kind: 'skip', run: () => this.startPlay() },
      ],
      {
        shot: 0,
        feastPortrait: false,
        kind: 'dialogue',
      },
    );
  }

  private startPlay(): void {
    this.openingTimer?.remove();
    this.openingTimer = undefined;
    this.mode = 'playing';
    this.ui.hidePanel(this.game.canvas);
    this.tutorialVisible = true;
    this.ui.setTutorialVisible(true);
    this.ui.say(t('fishThought'));
  }

  private speakerAnchor(id: 'saiful' | 'cat'): { x: number; y: number } {
    const tile = id === 'saiful' ? saifulTile : localCatTile;
    const w = this.level.tileToWorld(tile.x, tile.y);
    return { x: (w.x - this.cameras.main.scrollX) / 960, y: 0.55 };
  }

  private nearbySpeaker(): 'saiful' | 'cat' | undefined {
    return this.proximity.update([
      {
        id: 'saiful',
        distance: Phaser.Math.Distance.Between(
          this.player.x,
          this.player.y,
          ...(Object.values(this.level.tileToWorld(saifulTile.x, saifulTile.y)) as [
            number,
            number,
          ]),
        ),
      },
      {
        id: 'cat',
        distance: Phaser.Math.Distance.Between(
          this.player.x,
          this.player.y,
          ...(Object.values(this.level.tileToWorld(localCatTile.x, localCatTile.y)) as [
            number,
            number,
          ]),
        ),
      },
    ]) as 'saiful' | 'cat' | undefined;
  }

  private interact(): void {
    if (this.mode === 'gameover') {
      this.retryAfterGameOver();
      return;
    }
    if (this.mode === 'dialogue') {
      this.advanceMarketTalk();
      return;
    }
    if (this.mode === 'rhythm') {
      this.advanceSoundTrail();
      return;
    }
    if (this.mode !== 'playing') return;
    const speaker = this.nearbySpeaker();
    if (speaker === 'cat') {
      this.run.helpedLocalCat = true;
      this.ui.sayAmbient(t('catLine'), 'cat', castPortraits.localCat, this.speakerAnchor('cat'));
      audio.play('ui');
    } else if (speaker === 'saiful') {
      if (this.run.solvedRhythm)
        this.ui.sayAmbient(t('saifulAmbient'), 'saiful', saifulExpressions[4], this.speakerAnchor('saiful'));
      else this.startMarketTalk('greeting');
    } else if (this.resonator && this.near(this.resonator, 140)) {
      if (this.run.gateOpened) this.ui.sayKey('yardEntry');
      else if (this.run.solvedRhythm) this.echoMeow();
      else this.ui.say(t('gateLearn'));
    } else if (this.nearbyYardBell() >= 0) this.echoMeow();
    else this.ui.say(t('moveCloser'));
  }

  private startMarketTalk(name: MarketConversation): void {
    input.releaseAll();
    (this.player as KhadokPlayer).cancelAbilities();
    this.player.body.setVelocity(0, 0);
    this.mode = 'dialogue';
    this.conversation = { name, index: 0 };
    this.showMarketLine();
  }

  private showMarketLine(): void {
    const conversation = this.conversation;
    if (!conversation) return;
    const lines = marketDialogue[conversation.name];
    const turn = lines[conversation.index];
    const isLast = true; // Step 4: exchange shown whole on one card
    const speaker =
      turn.speaker === 'saiful' ? t('saiful') + ' · ' + t('marketKeeper') : t('mimoThinking');
    // Step 4: whole exchange on one card; speaker named per line.
    const panelLines =
      conversation.index === 0 && lines.length > 1
        ? lines.map(
            (entry) =>
              (entry.speaker === 'saiful' ? t('saiful') : t('speakerMimo')) + ': ' + t(entry.line),
          )
        : [speaker, t(turn.line)];
    this.ui.showPanel(
      t('encounter'),
      panelLines,
      [
        {
          label: t(
            !isLast ? 'nextLine' : conversation.name === 'greeting' ? 'tryRhythm' : 'returnStreet',
          ),
          kind: 'advance',
          run: () => this.advanceMarketTalk(),
        },
        ...(!isLast || conversation.name === 'greeting'
          ? [{ label: t('returnStreet'), kind: 'choice' as const, run: () => this.leaveMarketTalk() }]
          : []),
      ],
      {
        kind: 'dialogue',
        speaker: turn.speaker,
        expression: conversation.name === 'success' ? 5 : conversation.index < 2 ? 0 : 1,
      },
    );
    this.setSaifulMood(conversation.name === 'success' ? 5 : conversation.index < 2 ? 0 : 1);
  }

  private advanceMarketTalk(): void {
    const conversation = this.conversation;
    if (!conversation) return;
    // Step 4: exchange shown whole; advance leaves the conversation.
    if (false) {
      this.showMarketLine();
    } else {
      this.leaveMarketTalk();
      if (conversation.name === 'greeting') this.showRhythm();
    }
  }

  private leaveMarketTalk(): void {
    this.conversation = undefined;
    this.mode = 'playing';
    input.releaseAll();
    this.ui.hidePanel(this.game.canvas);
  }

  private nearbyYardBell(): number {
    if (!this.run.gateOpened) return -1;
    return this.bells.findIndex(
      (bell, i) => !(this.run.bells & (1 << i)) && this.near(bell, i === 0 ? 66 : 88),
    );
  }

  private echoMeow(): void {
    if (this.mode !== 'playing' || (!this.run.solvedRhythm && !khadokProgress.echoMeow)) return;
    audio.play('echo-meow');
    if (
      this.run.solvedRhythm &&
      !this.run.gateOpened &&
      this.resonator &&
      this.near(this.resonator, 140)
    ) {
      this.run.unlockGate();
      writeStreetCheckpoint(this.run.checkpoint);
      this.raiseDoor(this.gate);
      this.gate = undefined;
      const leaf = this.gateLeaf;
      this.gateLeaf = undefined;
      if (leaf) {
        if (settings.reducedFx) leaf.destroy();
        else this.tweens.add({ targets: leaf, y: leaf.y - 120, alpha: 0, duration: 340,
          ease: 'Sine.easeOut', onComplete: () => leaf.destroy() });
      }
      this.gatePassage?.setVisible(true);
      this.streetAudio.gateChime(0);
      this.resonator.setFillStyle(0x72a18a);
      this.updateObjective();
      this.ui.say(t('gateResponds'));
    } else if (this.run.gateOpened) {
      const index = this.nearbyYardBell();
      if (index >= 0 && this.run.ringBell(index)) {
        this.bells[index].setFillStyle(0x75b99a);
        this.streetAudio.gateChime(this.run.bellsRung);
        writeStreetCheckpoint(this.run.checkpoint);
        if (this.run.bellsRung === yardBells.length) {
          this.raiseDoor(this.yardDoor);
          this.yardDoor = undefined;
          this.ui.say(t('yardExit'));
        } else this.ui.say(t('yardBell', { count: this.run.bellsRung, total: yardBells.length }));
        this.updateObjective();
      } else {
        // A repeat call can sound without replacing the nearby puzzle’s result caption.
        const nearGate = this.resonator && this.near(this.resonator, 140);
        const nearRungBell = this.bells.some(
          (bell, i) => Boolean(this.run.bells & (1 << i)) && this.near(bell, i === 0 ? 66 : 88),
        );
        if (!nearGate && !nearRungBell) this.ui.say(t('echoLine'));
      }
    } else this.ui.say(t('echoLine'));
    this.burst(this.player.x + this.player.direction * 10, this.player.y - 12, 0xffce7b, 8);
  }

  private raiseDoor(door?: Phaser.GameObjects.Rectangle): void {
    if (!door) return;
    this.physics.world.disable(door);
    if (settings.reducedFx) {
      door.destroy();
      return;
    }
    this.tweens.add({
      targets: door,
      y: door.y - door.height,
      alpha: 0.12,
      duration: 340,
      ease: 'Sine.easeOut',
      onComplete: () => door.destroy(),
    });
  }

  private hint(): void {
    if (this.mode !== 'playing') return;
    if (this.run.gateOpened) {
      this.ui.say(t(this.run.bellsRung === yardBells.length ? 'yardExit' : 'yardHint'));
    } else this.ui.sayKey(this.run.solvedRhythm ? 'gateHint' : 'streetHint');
  }

  private showRhythm(): void {
    this.mode = 'rhythm';
    input.releaseAll();
    this.player.body.setVelocity(0, 0);
    this.trailView = soundTrailView(
      this.trail,
      (sound) => this.chooseTrailSound(sound),
      () => this.advanceSoundTrail(),
      () => { this.usedUntimed = true; this.saveRhythm(); },
      (sound) => this.streetAudio.trailSound(sound),
    );
    this.ui.showPanel(
      t('trailTitle'),
      [th('trailControls')],
      [
        { label: t('returnStreet'), run: () => this.leaveSoundTrail() },
      ],
      { content: this.trailView.element, portrait: saifulExpressions[1], kind: 'task' },
    );
  }

  private leaveSoundTrail(): void {
    if (this.mode !== 'rhythm') return;
    this.trail.beginInput();
    this.saveRhythm();
    this.mode = 'playing';
    input.releaseAll();
    this.ui.hidePanel(this.game.canvas);
  }

  private advanceSoundTrail(): void {
    if (this.mode !== 'rhythm') return;
    if (this.trail.phase === 'ready') this.trail.start();
    else this.trail.next();
    if (this.trail.phase === 'input') this.trailView?.beginListening();
    else this.trailView?.refresh();
  }

  private setSaifulMood(frame: number, hold = 0): void {
    if (!hold && this.time.now < this.saifulMoodUntil) return;
    this.saifulMoodUntil = this.time.now + hold;
    this.shopkeeper?.setFrame(frame).setRotation(0);
    if (this.mode === 'rhythm') this.ui.setPanelPortrait(saifulExpressions[frame]);
  }
  private saveRhythm(): void {
    const { round, hits, misses } = this.rhythm;
    this.run.saveRhythm({ round, hits, misses, assisted: this.usedUntimed });
    this.run.reachCheckpoint(streetCheckpoints[2]);
    writeStreetCheckpoint(this.run.checkpoint);
  }
  private chooseTrailSound(sound: TrailSound): void {
    if (this.mode !== 'rhythm') return;
    const { round, hits } = this.rhythm;
    const response = this.trail.choose(sound);
    if (response === 'ignored') return;
    this.saveRhythm();
    if (response === 'practice') {
      this.streetAudio.rhythmReply(0, 0);
      this.setSaifulMood(4, 400);
      this.trailView?.refresh();
      return;
    }
    if (response === 'wrong') {
      this.setSaifulMood(3, 750);
      this.streetAudio.interaction('wrong');
      this.trailView?.refresh();
      return;
    }
    this.streetAudio.rhythmReply(round, hits);
    this.setSaifulMood(4, 400);
    if (!this.rhythm.complete) {
      this.trailView?.refresh();
      return;
    }
    this.run.solvedRhythm = true;
    this.run.mastered = !this.usedUntimed && this.rhythm.misses === 0;
    this.run.reachCheckpoint(saifulTile);
    writeStreetCheckpoint(this.run.checkpoint);
    this.shopkeeper?.setRotation(0);
    this.marketShutter?.destroy();
    this.marketShutter = undefined;
    if (this.shutterArt && !settings.reducedFx) {
      this.tweens.add({
        targets: this.shutterArt,
        y: this.shutterArt.y - 320,
        duration: 420,
        ease: 'Cubic.easeIn',
        onComplete: () => {
          this.shutterArt?.destroy();
          this.shutterArt = undefined;
        },
      });
    } else {
      this.shutterArt?.destroy();
      this.shutterArt = undefined;
    }
    this.ui.setEchoAvailable(true);
    audio.play('echo-meow');
    this.updateObjective();
    this.startMarketTalk('success');
    this.burst(this.player.x, this.player.y - 18, 0xffce7b, 12);
  }

  private updateObjective(): void {
    if (this.run.gateOpened) {
      this.ui.updateObjective(
        this.run.bellsRung === yardBells.length
          ? t('yardExit')
          : t('yardObjective', { count: this.run.bellsRung, total: yardBells.length }),
      );
    } else this.ui.updateObjectiveKey(this.run.solvedRhythm ? 'echoObjective' : 'streetObjective');
  }

  private pauseStreet(): void {
    if (this.mode === 'paused') {
      this.unpause();
      return;
    }
    if (this.mode !== 'playing' && this.mode !== 'rhythm' && this.mode !== 'dialogue') return;
    this.resumeMode = this.mode;
    this.mode = 'paused';
    input.releaseAll();
    (this.player as KhadokPlayer).cancelAbilities();
    this.player.body.setVelocity(0, 0);
    this.showPause();
  }

  private showPause(): void {
    this.ui.root.dataset.view = 'pause';
    this.ui.showPanel(
      t('paused'),
      [],
      [
        { label: t('resume'), run: () => this.unpause() },
        { label: t('restart'), run: () => this.restoreCheckpoint() },
        { label: t('pauseSettings'), run: () => this.showSettings() },
        { label: t('menuReturn'), run: () => this.scene.start(SCENES.TITLE) },
      ],
    );
  }

  private showSettings(): void {
    this.ui.root.dataset.view = 'settings';
    const previousAssistance = chapterPreferences().assisted;
    const view = settingsView(
      this.streetAudio,
      (languageChanged) => {
        if (previousAssistance !== chapterPreferences().assisted)
          this.untimed = chapterPreferences().assisted;
        this.usedUntimed ||= this.untimed;
        if (languageChanged) {
          this.ui.refreshLanguage();
          this.updateObjective();
          this.ui.updateFish(this.run.fish.size, pickups.length);
          this.ui.updateLives(this.run.lives);
          const refresh = () => {
            for (const { view, key } of this.signs)
              if (view.active)
                view
                  .setText(t(key))
                  .setFontFamily(language === 'bn' ? 'Noto Sans Bengali' : 'system-ui');
          };
          refresh();
          if (language === 'bn')
            void document.fonts.load('600 13px "Noto Sans Bengali"', 'সাইফুল').then(refresh);
        }
        this.showSettings();
      },
      true,
    );
    this.ui.showPanel(
      t('settings'),
      [],
      [
        ...(this.resumeMode === 'playing'
          ? [
              {
                label: t('hint'),
                run: () => {
                  this.unpause();
                  this.hint();
                },
              },
            ]
          : []),
        { label: t('settingsBack'), run: () => this.showPause() },
      ],
      { volume: view },
    );
  }

  private unpause(): void {
    delete this.ui.root.dataset.view;
    input.releaseAll();
    if (this.resumeMode === 'dialogue' && this.conversation) {
      this.mode = 'dialogue';
      this.showMarketLine();
      return;
    }
    if (this.resumeMode === 'rhythm') {
      this.showRhythm();
      return;
    }
    this.mode = 'playing';
    this.ui.hidePanel(this.game.canvas);
  }

  private restoreCheckpoint(): void {
    if (this.checkpointRestartPending) return;
    this.checkpointRestartPending = true;
    const checkpoint = this.run.checkpoint;
    this.mode = 'respawning';
    this.dying = true;
    this.openingTimer?.remove();
    this.openingTimer = undefined;
    input.releaseAll();
    this.ui.clearMovement();
    (this.player as KhadokPlayer).cancelAbilities();
    this.player.body.stop();
    this.cameras.main.stopFollow();
    this.scene.restart({ checkpoint, respawn: true });
  }

  private async enterLobby(delay = 0): Promise<void> {
    if (this.portalLoading || this.mode !== 'complete') return;
    this.portalLoading = true;
    const epoch = this.portalEpoch;
    let loading: ReturnType<typeof chapterLoading> | undefined;
    try {
      const pause = new Promise<void>((resolve) => {
        let done = false;
        const timer = this.time.delayedCall(delay, () => {
          if (!done) {
            done = true;
            resolve();
          }
        });
        this.portalProceed = () => {
          if (!done) {
            done = true;
            timer.remove();
            resolve();
          }
        };
      });
      const [{ LobbyScene }] = await Promise.all([import('./LobbyScene'), pause]);
      if (!this.scene.isActive() || this.mode !== 'complete' || epoch !== this.portalEpoch) return;
      if (!this.scene.manager.keys[LOBBY_SCENE]) this.scene.manager.add(LOBBY_SCENE, LobbyScene);
      loading = chapterLoading(2);
      document.getElementById('game')?.append(loading.element);
      this.scene.start(LOBBY_SCENE, { portalArrival: true, loading });
    } catch {
      if (epoch !== this.portalEpoch || !this.scene.isActive()) return;
      loading?.element.remove();
      this.portalLoading = false;
      this.ui.showPanel(
        t('loadError'),
        [],
        [
          {
            label: t('retry'),
            run: () => {
              const retry = new URL(location.href);
              retry.searchParams.set('khadok-retry', 'lobby');
              location.replace(retry);
            },
          },
          { label: t('back'), run: () => this.scene.start(SCENES.TITLE) },
        ],
      );
    }
  }

  private finish(): void {
    if (
      this.mode !== 'playing' ||
      !this.run.solvedRhythm ||
      !this.run.gateOpened ||
      this.run.bellsRung !== yardBells.length
    )
      return;
    this.mode = 'complete';
    this.player.body.setVelocity(0, 0);
    this.player.body.enable = false;
    (this.player as KhadokPlayer).cancelAbilities();
    input.releaseAll();
    const durable=khadokProgress.completeChapterOne(this.run.fish.size, this.run.helpedLocalCat, true);
    // Never discard the earlier durable checkpoint if the reward write fails.
    if(durable) writeStreetCheckpoint(null);
    this.streetAudio.gateChime(3);
    this.ui.showPanel(
      t('chapterOneComplete'),
      [
        t('echoRewardShort'),
        t('fishCollected', { count: this.run.fish.size, total: pickups.length }),
        ...(this.run.mastered ? [t('mastered')] : []),
        ...(this.run.fish.size === pickups.length ? [t('allFish')] : []),
        t('nextChapterLabel', { chapter: t('chapterTwo') }),
        t('portalTransition'),
        ...(!durable?[t('saveSessionOnly')]:[]),
      ],
      [{ label: t('skip'), kind: 'advance', run: () => this.portalProceed?.() }],
      { reward: true, kind: 'dialogue' },
    );
    if (!settings.reducedFx) this.cameras.main.fadeOut(650, 24, 44, 41);
    void this.enterLobby(settings.reducedFx ? 250 : 1100);
  }
}

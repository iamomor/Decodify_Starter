import { sceneHandoff, reloadChapter } from './sceneHandoff';
import Phaser from 'phaser';
import { catPose } from './catPose';
import { ProximityDialogue } from './proximity';
import { DEPTH, SCENES } from '@/config/game';
import { GameScene } from '@/scenes/GameScene';
import { audio } from '@/systems/Audio';
import { input } from '@/systems/InputManager';
import { settings } from '@/systems/Settings';
import { LOBBY_SCENE, secondChapter } from './campaign';
import { STAIR_SCENE } from './stairCourse';
import { ThreeHearts } from './campaignStats';
import { chapterOneCast as castAssets } from './castAssets';
import { t, th, language } from './localization';
import { khadokProgress } from './progress';
import { StreetOverlay } from './StreetOverlay';
import { StreetAudio } from './StreetAudio';
import { settingsView } from './settingsView';
import { chapterPreferences } from './preferences';
import { getDifficulty } from './difficulty';
import {
  lobbyStorage,
  readLobbyCheckpoint,
  writeLobbyCheckpoint,
  validLobbyPosition,
} from './lobbyState';
import { makeLobbySurfaces } from './lobbyArt';
import { marketMaterials } from './marketMaterials';
import { KhadokPlayer, PLAYER_SPEC } from './KhadokPlayer';
import { pounceKey, switchPounceKey } from './pounce';
import { LobbyChallenges } from './lobbyChallenges';
import { InteractionInput } from './interactionInput';
import { lobbyChallengeView } from './lobbyChallengeView';
import { lobbyHopscotch } from './lobbyHopscotch';
import { installLobbyResolution, buildLobbyArchitecture, LOBBY_SCALE } from './lobbyPresentation';
import chamber from './art/lobby-edition-hd.webp';
import keeperWelcome from './art/keeper-homely-portrait-0.webp';
import keeperThinking from './art/keeper-homely-portrait-1.webp';
import keeperProud from './art/keeper-homely-portrait-2.webp';
import iftiWelcome from './art/ifti-homely-portrait-0.webp';
import iftiThinking from './art/ifti-homely-portrait-1.webp';
import iftiProud from './art/ifti-homely-portrait-2.webp';
import './lobby.css';
import keeper from './art/keeper-homely-v2.webp';
import ifti from './art/ifti-homely-v2.webp';
import parcelPhoto from './art/lobby-parcel.webp';
import sortingShelf from './art/lobby-shelf.webp';
import grille from './art/lobby-grille.webp';

type LoadingView = { element: HTMLElement; progress: HTMLProgressElement };
type Target = { x: number; label: () => string; run: () => void };
const assets = {
  chamber,
  keeper,
  ifti,
  parcel: parcelPhoto,
  shelf: sortingShelf,
  grille,
  mimo: castAssets.mimo.url,
  bell: marketMaterials.bell.url,
  keeperWelcome,
  keeperThinking,
  keeperProud,
  iftiWelcome,
  iftiThinking,
  iftiProud,
};
const texture = (name: keyof typeof assets): string => 'khadok.lobby.' + name;
const floor = 448;
const portraits = {
  keeper: [keeperWelcome, keeperThinking, keeperProud],
  ifti: [iftiWelcome, iftiThinking, iftiProud],
};
const practicePoints = [2470, 2750, 3030];
const bonusLedges = [
  { x: 1040, y: 380 },
  { x: 1280, y: 330 },
  { x: 1510, y: 280 },
];
const parcels = [
  { label: 'parcelCloth', pickup: 960, shelf: 1450, color: 0x956059 },
  { label: 'parcelTea', pickup: 1130, shelf: 1690, color: 0x597a59 },
  { label: 'parcelBooks', pickup: 1300, shelf: 1570, color: 0x49677d },
] as const;

export class LobbyScene extends GameScene {
  private health = new ThreeHearts();
  private ui!: StreetOverlay;
  private streetAudio = new StreetAudio('lobby');
  private puzzles = new LobbyChallenges();
  private practice = false;
  private practiceHits = 0;
  private rings: Phaser.GameObjects.Arc[] = [];
  private npcs: Phaser.GameObjects.Image[] = [];
  private practiceBarrier?: Phaser.GameObjects.Rectangle;
  private motes!: Phaser.GameObjects.Container;
  private shadow!: Phaser.GameObjects.Ellipse;
  private gait = 0;
  private grounded = false;
  private landingUntil = 0;
  private targets: Target[] = [];
  private proximity = new ProximityDialogue();
  private dialog = true;
  private paused = false;
  private completed = false;
  private paperwork = false;
  private opened = false;
  private carried: number | undefined;
  private sorted = new Set<number>();
  private packageArt: Phaser.GameObjects.Container[] = [];
  private carriedArt?: Phaser.GameObjects.Container;
  private settleParcel?: () => void;
  private barrier?: Phaser.GameObjects.Rectangle;
  private barrierArt?: Phaser.GameObjects.Image;
  private bell?: Phaser.GameObjects.Image;
  private cat!: Phaser.GameObjects.Sprite;
  private chamber!: Phaser.GameObjects.Image;
  private gaitDistance = 0;
  private localizedSigns: { view: Phaser.GameObjects.Text; key: Parameters<typeof t>[0] }[] = [];
  private postcards = 0;
  private bonusArt: Phaser.GameObjects.Image[] = [];
  private inspectorHint = false;
  private lastSafePosition?: { x: number; y: number };
  private autosaveElapsed = 0;
  private failedAssets: string[] = [];
  private interactionInput = new InteractionInput();
  private activeModal?: () => void;
  private pausedModal?: () => void;
  private rewardPending = false;

  override burst(x: number, y: number, tint: number, quantity: number): void {
    if (chapterPreferences().effects) super.burst(x, y, tint, quantity);
  }

  constructor() {
    super(LOBBY_SCENE);
  }

  protected override createWorldPlayer(x: number, y: number): KhadokPlayer {
    return new KhadokPlayer(this, x, y, PLAYER_SPEC);
  }

  private pounce(): void {
    if (this.dialog) return;
    if ((this.player as KhadokPlayer).requestPounce()) {
      this.streetAudio.pounce();
      this.burst(this.player.x - this.player.direction * 12, this.player.y + 10, 0xe6b977, 5);
      this.ui.say(t('pounceCaption'));
      this.saveCheckpoint();
    } else if (!khadokProgress.pounce) this.ui.say(t('pounceLocked'));
  }
  private slide(): void {
    /* The inspector does not grant Slide Punch. */
  }

  preload(): void {
    this.failedAssets = [];
    const failed = (file: { key: string }) => this.failedAssets.push(file.key);
    this.load.on('loaderror', failed);
    this.load.once('complete', () => this.load.off('loaderror', failed));
    this.events.once('shutdown', () => this.load.off('loaderror', failed));
    const loading = (this.sys.settings.data as { loading?: LoadingView })?.loading;
    if (loading) {
      const report = (value: number) => {
        loading.progress.value = value;
      };
      this.load.on('progress', report);
      this.load.once('complete', () => this.load.off('progress', report));
    }
    for (const [name, url] of Object.entries(assets) as [keyof typeof assets, string][]) {
      const key = name === 'mimo' ? castAssets.mimo.key : texture(name);
      if (this.textures.exists(key)) continue;
      if (name === 'mimo') this.load.spritesheet(key, url, { frameWidth: 384, frameHeight: 240 });
      else if (name === 'keeper' || name === 'ifti')
        this.load.spritesheet(key, url, { frameWidth: 320, frameHeight: 640 });
      else this.load.image(key, url);
    }
  }

  override create(
    data: { levelId?: string; loading?: LoadingView; portalArrival?: boolean } = {},
  ): void {
    data.loading?.element.remove();
    if (this.failedAssets.length) {
      const root = document.createElement('section');
      root.className = 'khadok-loading';
      root.setAttribute('role', 'alert');
      const title = document.createElement('h1');
      title.textContent = t('loadError');
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = t('retry');
      retry.onclick = () => {
        const url = new URL(location.href);
        url.searchParams.set('khadok-retry', 'lobby');
        location.replace(url);
      };
      root.append(title, retry);
      document.getElementById('game')?.append(root);
      retry.focus();
      this.events.once('shutdown', () => root.remove());
      return;
    }
    if (!khadokProgress.echoMeow) {
      this.scene.start(SCENES.TITLE);
      return;
    }
    this.streetAudio = new StreetAudio('lobby');
    this.puzzles = new LobbyChallenges();
    this.rings = [];
    this.npcs = [];
    this.gait = 0;
    this.gaitDistance = 0;
    this.localizedSigns = [];
    this.bonusArt = [];
    this.inspectorHint = false;
    this.grounded = false;
    this.targets = [];
    this.packageArt = [];
    this.sorted.clear();
    this.carried = undefined;
    this.carriedArt = undefined;
    this.settleParcel = undefined;
    this.paperwork = false;
    this.opened = false;
    this.dialog = true;
    this.paused = false;
    this.completed = false;
    this.activeModal = this.pausedModal = undefined;
    this.rewardPending = false;
    this.stairLoading = false;
    const checkpoint = readLobbyCheckpoint(lobbyStorage());
    this.health = new ThreeHearts(checkpoint?.lives);
    const portalArrival =
      !checkpoint && (data.portalArrival === true || khadokProgress.pendingPortal);
    this.autosaveElapsed = 0;
    this.lastSafePosition = undefined;
    this.postcards = checkpoint?.postcards ?? 0;
    this.paperwork = checkpoint?.paperwork ?? false;
    this.sorted = new Set(checkpoint?.sorted);
    this.puzzles.formStep = checkpoint?.formStep ?? (this.paperwork ? 2 : 0);
    this.puzzles.inspection = checkpoint?.inspection ?? 0;
    this.puzzles.prepared = checkpoint?.prepared ?? 0;
    this.practice = checkpoint?.practice === true && khadokProgress.pounce;
    this.practiceHits = checkpoint?.practiceHits ?? 0;
    this.resetWorld(secondChapter);
    for (const key of [castAssets.mimo.key, texture('keeper'), texture('ifti'), texture('bell')]) {
      this.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
    }
    this.buildWorld(secondChapter.playerStart, makeLobbySurfaces(this), !settings.reducedFx);
    for (const child of this.children.list)
      if (
        child instanceof Phaser.GameObjects.Image &&
        child.texture.key.startsWith('khadok.lobby.floor-')
      )
        child.setVisible(false);
    this.cameras.main.roundPixels = false;
    this.player.body.setCollideWorldBounds(true);
    // Physical walls remain effective with the shared swept movement controller.
    const entranceWall = this.add.rectangle(52, 260, 32, 600, 0x293f36, 0);
    this.physics.add.existing(entranceWall, true);
    this.level.solids.add(entranceWall);
    const farWall = this.add.rectangle(this.level.widthPx + 8, 260, 32, 600, 0x293f36, 0);
    this.physics.add.existing(farWall, true);
    this.level.solids.add(farWall);
    this.chamber = buildLobbyArchitecture(this, texture('chamber'), this.level.widthPx);
    const releaseResolution = installLobbyResolution(this);
    this.events.once('shutdown', releaseResolution);
    this.cameras.main.setBackgroundColor(0x23261c);
    this.player.setVisible(false);
    this.shadow = this.add
      .ellipse(this.player.x, floor, 45, 7, 0x18251b, 0.28)
      .setDepth(DEPTH.player - 1);
    this.cat = this.add
      .sprite(this.player.x, this.player.y + 13, castAssets.mimo.key, 0)
      .setOrigin(0.5, 0.96)
      .setScale(0.2)
      .setDepth(DEPTH.player);
    this.buildStations();
    this.buildBonusRoute();
    this.buildAtmosphere();
    if (checkpoint?.opened) this.openGate(false);
    for (const index of this.sorted)
      this.packageArt[index].setPosition(parcels[index].shelf, floor - 8);
    if (checkpoint?.carried !== undefined) this.pickUp(checkpoint.carried, false);
    // Authored safe anchors keep a resumed player on the correct side of the grille.
    if (this.opened)
      this.player.setPosition(this.sorted.size === parcels.length ? 1950 : 930, this.player.y);
    (this.player as KhadokPlayer).pounce.cooldownMs = checkpoint?.pounceCooldown ?? 0;
    if (this.practice) {
      this.practiceBarrier?.destroy();
      this.practiceBarrier = undefined;
      this.player.setPosition(2360, this.player.y);
    }
    if (checkpoint?.position)
      this.player.body.reset(Math.max(90, checkpoint.position.x), checkpoint.position.y);
    else if (portalArrival) this.player.body.reset(112, 432);
    this.lastSafePosition = { x: Math.round(this.player.x), y: Math.round(this.player.y) };
    this.ui = new StreetOverlay(
      {
        interact: { label: t('interact'), run: () => this.interact() },
        echo: { label: t('echo'), run: () => this.echo() },
        hint: { label: t('hint'), run: () => this.hint() },
        pause: { label: t('pause'), run: () => this.pause() },
      },
      t('chapterTwo'),
      true,
    );
    this.ui.setEchoAvailable(false);
    this.ui.root.classList.add('khadok-lobby');
    this.ui.setBackdrop(chamber);
    this.ui.root.style.setProperty('--lobby-plate', `url(${chamber})`);
    this.ui.addPounce(() => this.pounce());
    this.ui.addSlidePunch(() => this.slide());
    if (chapterPreferences().assisted || getDifficulty() === 'relaxed') this.ui.sayKey('lobbyHint');
    this.ui.updatePounce(khadokProgress.pounce, (this.player as KhadokPlayer).pounce.cooldownMs);
    this.bindControls();
    this.ui.updateLives(this.health.remaining);
    this.objective();
    this.showArrival(Boolean(checkpoint));
    if (this.health.remaining === 0) this.healthRecovery();
    this.ui.root.dataset.lobbyOpening = 'true';
    // Establish the Chapter 2 resume point before acknowledging the atomic
    // completion/handoff intent. A reload during loading still targets Chapter 2.
    if (this.saveCheckpoint() && khadokProgress.pendingPortal) khadokProgress.acknowledgePortal();
    if (portalArrival) {
      input.releaseAll();
      this.cameras.main.centerOn(112, 270);
      this.opening(0);
    }
    this.events.once('shutdown', () => {
      // An interrupted placement retains the carried checkpoint. No tween may
      // finish against a destroyed scene or award the parcel twice.
      this.settleParcel = undefined;
      this.ui.destroy();
      this.streetAudio.destroy();
    });
  }

  override update(time: number, delta: number): void {
    if (this.failedAssets.length) return;
    this.ui?.tick(delta);
    this.streetAudio.sync(
      this.paused ? 'paused' : this.completed ? 'complete' : this.dialog ? 'dialogue' : 'playing',
    );
    if (this.dialog) return;
    // Step 6 smart chip target by task phase; unknown = no arrow.
    this.ui.updateGuidance(
      { x: this.player.x, y: this.player.y },
      this.practice ? undefined
        : !this.paperwork ? { x: 340, y: this.player.y }
        : !this.opened ? { x: 686, y: this.player.y }
        : this.carried !== undefined ? { x: parcels[this.carried].shelf, y: this.player.y }
        : this.sorted.size < parcels.length
          ? { x: parcels.find((_, i) => !this.sorted.has(i))!.pickup, y: this.player.y }
          : { x: 2050, y: this.player.y },
    );
    const previousX = this.player.x;
    const wasPouncing = (this.player as KhadokPlayer).pounce.active;
    const oldCooldown = (this.player as KhadokPlayer).pounce.cooldownMs;
    this.advanceWorld(time, delta);
    const position = { x: Math.round(this.player.x), y: Math.round(this.player.y) };
    if (
      this.player.body.blocked.down &&
      validLobbyPosition({ opened: this.opened, practice: this.practice }, position)
    )
      this.lastSafePosition = position;
    this.autosaveElapsed += Math.min(delta, 100);
    if (this.autosaveElapsed >= 1500) {
      this.autosaveElapsed = 0;
      this.saveCheckpoint();
    }
    const pounce = (this.player as KhadokPlayer).pounce;
    if (oldCooldown > 0 && pounce.cooldownMs === 0) this.saveCheckpoint();
    this.ui.updatePounce(khadokProgress.pounce, pounce.cooldownMs);
    this.ui.updateSlidePunch(false, 0);
    if (!settings.reducedFx) this.lookAhead(delta);
    const walking = Math.abs(this.player.body.velocity.x) > 12;
    this.gaitDistance += Math.abs(this.player.x - previousX);
    const grounded = this.player.body.blocked.down;
    if (grounded && !this.grounded) this.landingUntil = time + 80;
    const frame =
      !pounce.active && grounded && time < this.landingUntil
        ? 9
        : catPose(
            grounded,
            this.player.body.velocity.x,
            this.player.body.velocity.y,
            this.gaitDistance,
            time,
            pounce.active,
          );
    this.cat
      .setPosition(this.player.x, this.player.y + 13)
      .setFrame(frame)
      .setFlipX(this.player.flipX)
      .setScale(0.2);
    if ((this.player as KhadokPlayer).slide.active) this.cat.setFrame(9);
    this.shadow
      .setPosition(this.player.x, grounded ? this.player.y + 16 : floor)
      .setScale(grounded ? 1 : 0.65)
      .setAlpha(grounded ? 0.28 : 0.15);
    if (grounded && (!this.grounded || (walking && frame === 2 && this.gait !== 2)))
      this.streetAudio.foot(!this.grounded);
    this.grounded = grounded;
    this.gait = frame;
    this.motes
      .setVisible(!settings.reducedFx && chapterPreferences().effects)
      .setX(Math.sin(time * 0.0003) * 9);
    this.npcs.forEach((npc, index) => {
      npc.setFrame(
        index === 0
          ? this.paperwork
            ? 2
            : !settings.reducedFx && time % 7200 < 600
              ? 1
              : 0
          : this.puzzles.inspection === 3
            ? 2
            : !settings.reducedFx && time % 8300 < 600
              ? 1
              : 0,
      );
    });
    if (this.practice && (wasPouncing || pounce.active)) {
      practicePoints.forEach((x, index) => {
        if (this.practiceHits & (1 << index) || this.player.y < floor - 85) return;
        if (
          Math.min(previousX, this.player.x) <= x + 32 &&
          Math.max(previousX, this.player.x) >= x - 32
        ) {
          this.practiceHits |= 1 << index;
          this.rings[index].setStrokeStyle(4, 0xb9e2ab).setFillStyle(0x72936b, 0.3);
          this.streetAudio.interaction('ring');
          this.ui.say(t('practiceRing'));
          this.saveCheckpoint();
          this.objective();
          if (this.practiceHits === 7) this.finishPractice();
        }
      });
    }
    if (!this.settleParcel)
      this.carriedArt?.setPosition(this.player.x + 18 * this.player.direction, this.player.y + 11);
    this.ui.setInteractionPrompt(this.nearest()?.label());
    const resonator = bonusLedges[2];
    this.ui.setEchoAvailable(
      !this.practice &&
        ((!this.opened && Math.abs(this.player.x - 686) < 110) ||
          Math.hypot(this.player.x - resonator.x, this.player.y - (resonator.y - 28)) < 105),
    );
    this.bonusArt.forEach((art, index) => {
      if (index === 2 || this.postcards & (1 << index)) return;
      if (Phaser.Math.Distance.Between(this.player.x, this.player.y, art.x, art.y) < 36)
        this.collectPostcard(index);
    });
    const ambient = this.proximity.update([
      { id: 'keeper', distance: Math.hypot(this.player.x - 340, this.player.y - (floor - 16)) },
      { id: 'ifti', distance: Math.hypot(this.player.x - 2050, this.player.y - (floor - 16)) },
    ]);
    this.ui.setAmbientTarget(ambient);
    if (ambient && this.ui.canShowAmbient && this.proximity.canSpeak(ambient, time))
      this.ui.sayAmbient(
        t(ambient === 'keeper' ? 'lobbyAmbient' : 'iftiAmbient'),
        ambient,
        portraits[ambient as 'keeper' | 'ifti'][0],
        { x: ((ambient === 'keeper' ? 340 : 2050) - this.cameras.main.scrollX) / 960, y: 0.55 },
      );
  }

  private bindControls(): void {
    const keyboard = this.input.keyboard;
    const actions = {
      E: () => this.interact(),
      F: () => this.slide(),
      Q: () => this.echo(),
      H: () => this.hint(),
      ESC: () => this.escapePanel(),
      P: () => this.pause(),
      R: () => {
        if (!this.completed) {
          this.saveCheckpoint();
          this.scene.restart();
        }
      },
    };
    for (const [key, run] of Object.entries(actions)) {
      const event = 'keydown-' + key;
      const handler = (press: KeyboardEvent) => {
        if (this.interactionInput.accept(press)) run();
      };
      keyboard?.on(event, handler);
      this.events.once('shutdown', () => keyboard?.off(event, handler));
    }
    for (const key of ['SHIFT', 'X'] as const) {
      const handler = (press: KeyboardEvent) => {
        if (this.interactionInput.accept(press) && pounceKey() === key) this.pounce();
      };
      keyboard?.on('keydown-' + key, handler);
      this.events.once('shutdown', () => keyboard?.off('keydown-' + key, handler));
    }
  }

  private sign(text: string, x: number, y: number, key?: Parameters<typeof t>[0]): void {
    const view = this.add
      .text(x, y, text, {
        fontFamily: language === 'bn' ? 'Noto Sans Bengali' : 'system-ui',
        fontSize: '45px',
        color: '#fff1d2',
        backgroundColor: '#263b31',
        padding: { x: 21, y: 12 },
        resolution: 1,
      })
      .setOrigin(0.5)
      .setScale(1 / 3)
      .setDepth(DEPTH.npcs + 1);
    if (key) this.localizedSigns.push({ view, key });
  }

  private buildStations(): void {
    this.level.goal?.setVisible(false);
    // The reverse face of the street's brass portal, behind the lobby arrival.
    const entrance = this.add.graphics().setDepth(DEPTH.background + 2);
    entrance.fillStyle(0x293f36, 0.9).fillRoundedRect(70, floor - 105, 58, 105, 28);
    entrance.lineStyle(4, 0xd5a972, 0.9).strokeRoundedRect(70, floor - 105, 58, 105, 28);
    entrance.lineStyle(2, 0xa48b65).lineBetween(99, floor - 96, 99, floor - 4);
    entrance.lineStyle(4, 0x8d7250).lineBetween(78, floor - 47, 120, floor - 47);
    this.sign(t('arrivalClosed'), 112, floor - 120);
    this.person(340, 'keeper');
    this.sign(t('keeper'), 340, floor - 78, 'keeper');
    this.targets.push({ x: 340, label: () => t('talkKeeper'), run: () => this.intake() });
    const mount = this.add.graphics().setDepth(DEPTH.items);
    mount.fillStyle(0x394839, 1).fillRoundedRect(655, floor - 96, 62, 62, 5);
    mount.lineStyle(3, 0xc3995d).strokeRoundedRect(655, floor - 96, 62, 62, 5);
    mount.lineStyle(4, 0x776443).lineBetween(662, floor - 91, 710, floor - 91);
    mount.lineBetween(686, floor - 91, 686, floor - 65);
    this.bell = this.add
      .image(686, floor - 48, texture('bell'))
      .setDisplaySize(43, 43)
      .setDepth(DEPTH.npcs);
    this.targets.push({ x: 686, label: () => t('lobbyCallBell'), run: () => this.echo() });
    this.barrier = this.add.rectangle(828, floor - 115, 28, 230, 0x71644c, 0);
    this.barrierArt = this.add
      .image(828, floor, texture('grille'))
      .setOrigin(0.5, 1)
      .setDisplaySize(49, 230)
      .setDepth(DEPTH.items);
    this.physics.add.existing(this.barrier, true);
    this.level.solids.add(this.barrier);

    for (const [index, parcel] of parcels.entries()) {
      this.packageArt.push(this.parcelProp(index, parcel.pickup, floor));
      this.targets.push({
        x: parcel.pickup,
        label: () => t('takeParcel', { label: t(parcel.label) }),
        run: () => this.pickUp(index),
      });
      this.add
        .image(parcel.shelf, floor, texture('shelf'))
        .setOrigin(0.5, 1)
        .setDisplaySize(108, 55)
        .setDepth(DEPTH.tiles);
      this.add.ellipse(parcel.shelf, floor + 2, 122, 12, 0x30251b, 0.22).setDepth(DEPTH.tiles - 1);
      this.sign(['◆', '●', '✦'][index], parcel.shelf, floor - 18);
      this.targets.push({
        x: parcel.shelf,
        label: () => t('shelveParcel', { label: t(parcel.label) }),
        run: () => this.deliver(index),
      });
    }
    this.person(2050, 'ifti');
    this.sign(t('ifti'), 2050, floor - 78, 'ifti');
    this.targets.push({ x: 2050, label: () => t('inspectParcels'), run: () => this.inspect() });
    this.practiceBarrier = this.add
      .rectangle(2250, floor - 110, 24, 220, 0x605e40, 0.9)
      .setDepth(DEPTH.items);
    this.physics.add.existing(this.practiceBarrier, true);
    this.level.solids.add(this.practiceBarrier);
    this.targets.push({
      x: 2860,
      label: () => t('stairsNext'),
      run: () => {
        if (this.practice) this.finishPractice();
        else this.ui.say(t('inspectWait'));
      },
    });
    this.sign(t('stairsNext'), 2860, floor - 100, 'stairsNext');
    this.sign(t('practiceSign'), 2640, floor - 115, 'practiceSign');
    practicePoints.forEach((x, index) => {
      this.add.ellipse(x, floor - 1, 105, 8, 0x393e28, 0.3).setDepth(DEPTH.tiles);
      const ring = this.add
        .circle(x, floor - 30, 29, 0xd4bd74, 0.12)
        .setStrokeStyle(3, 0xe8d394)
        .setDepth(DEPTH.items);
      if (this.practiceHits & (1 << index)) ring.setStrokeStyle(4, 0xb9e2ab);
      this.rings.push(ring);
      this.sign(String(index + 1), x, floor - 78);
    });
  }

  private buildAtmosphere(): void {
    // Decorative depth, independent of the flat collision surface and reference floor plan.
    this.add
      .rectangle(0, 487, this.level.widthPx, 25, 0x9b8763, 0.3)
      .setOrigin(0)
      .setDepth(DEPTH.tiles);
    this.motes = this.add
      .container(0, 0)
      .setScrollFactor(0.15)
      .setDepth(DEPTH.background + 1);
    for (let i = 0; i < 7; i++)
      this.motes.add(this.add.circle(350 + i * 31, 160 + i * 23, 1.3, 0xffe1a2, 0.16));
    this.add
      .rectangle(580, 80, 135, 380, 0xf9dfa1, 0.035)
      .setRotation(0.28)
      .setDepth(DEPTH.background + 1);
  }

  private buildBonusRoute(): void {
    bonusLedges.forEach(({ x, y }, index) => {
      const support = this.add.graphics().setDepth(DEPTH.oneway);
      // Slim wall-mounted timber ledge, not another open parcel crate.
      support.fillStyle(0x241b14, 0.22).fillEllipse(x, y + 18, 136, 12);
      support.fillStyle(0x584332).fillRect(x - 64, y, 128, 11);
      support.fillStyle(0xc29a62).fillRect(x - 64, y, 128, 3);
      support.lineStyle(1, 0xe9c58a, 0.55).lineBetween(x - 59, y + 4, x + 59, y + 4);
      for (const side of [-1, 1]) {
        support.lineStyle(4, 0x463d31).lineBetween(x + side * 47, y + 11, x + side * 47, y + 39);
        support.lineBetween(x + side * 47, y + 39, x + side * 17, y + 11);
        support.fillStyle(0xe2bd7a).fillCircle(x + side * 47, y + 14, 1.5);
      }
      const ledge = this.add.rectangle(x, y + 4, 124, 8, 0, 0);
      this.physics.add.existing(ledge, true);
      const body = ledge.body as Phaser.Physics.Arcade.StaticBody;
      body.checkCollision.down = body.checkCollision.left = body.checkCollision.right = false;
      this.level.oneways.add(ledge);
      const art = this.add
        .image(x, y - 28, texture('bell'))
        .setDisplaySize(27, 27)
        .setDepth(DEPTH.items);
      art.setVisible(!(this.postcards & (1 << index)));
      this.bonusArt.push(art);
    });
    this.sign('✦', 1510, 225);
  }

  private collectPostcard(index: number): void {
    this.postcards |= 1 << index;
    this.bonusArt[index]?.setVisible(false);
    this.streetAudio.interaction('ring');
    this.burst(this.player.x, this.player.y, 0xe6b977, 6);
    this.ui.say(t('bonusCollected'));
    this.objective();
    this.saveCheckpoint();
  }

  private person(x: number, name: 'keeper' | 'ifti'): void {
    this.add.ellipse(x + 9, floor, 70, 8, 0x17261e, 0.32).setDepth(DEPTH.npcs - 1);
    const image = this.add.image(x, floor, texture(name)).setOrigin(0.5, 1).setDepth(DEPTH.npcs);
    image.setScale(LOBBY_SCALE.humanFrameHeight / image.height).setTint(0xffefd4);
    this.npcs.push(image);
  }

  private parcelProp(index: number, x: number, y: number): Phaser.GameObjects.Container {
    const ink = this.add.graphics();
    ink.fillStyle(0x262721, 0.36).fillEllipse(0, 0, 49, 6);
    const box = this.add.image(0, 0, texture('parcel')).setOrigin(0.5, 1).setDisplaySize(53, 37);
    const tag = this.add.rectangle(9, -13, 10, 7, parcels[index].color);
    const symbol = this.add.text(-15, -29, ['◆', '●', '✦'][index], {
      fontSize: '15px',
      color: '#fff2d8',
      backgroundColor: '#182c29',
    });
    return this.add.container(x, y, [ink, box, tag, symbol]).setDepth(DEPTH.npcs);
  }

  private nearest(): Target | undefined {
    const reach = getDifficulty() === 'relaxed' || chapterPreferences().assisted ? 84 : 72;
    if (this.player.y < floor - 66) return undefined;
    return this.targets
      .filter((point) => Math.abs(this.player.x - point.x) <= reach)
      .sort((a, b) => Math.abs(this.player.x - a.x) - Math.abs(this.player.x - b.x))[0];
  }

  private interact(): void {
    if (this.dialog || this.settleParcel) return;
    const target = this.nearest();
    if (target) target.run();
    else this.ui.say(t('noTarget'));
  }

  private intake(): void {
    this.beginModal(() => this.intake());
    this.streetAudio.interaction('paper');
    const step = this.puzzles.formStep;
    this.npcs[0]?.setFrame(step >= 2 ? 2 : step);
    this.ui.setExitAction(() => this.closePanel());
    if (step >= 2) {
      // Step 4: approval is a caption, not a modal; the objective chip
      // already carries the bell instruction (lobbyBell).
      this.closePanel();
      this.ui.sayEssential(t('keeperPaperwork'), t('chapterTwo'));
      this.objective();
      return;
    }
    this.ui.showPanel(t('keeper'), step === 0 ? [t('hopscotchIntro')] : [], [], {
      portrait: portraits.keeper[step === 0 ? 0 : 1],
      content: lobbyHopscotch(step, (answer) => {
        if (!this.puzzles.answerForm(answer)) {
          this.wrongAnswer(() => this.intake(), 'formHint');
          return;
        }
        this.paperwork = this.puzzles.formStep === 2;
        this.streetAudio.interaction('ring');
        this.saveCheckpoint();
        this.intake();
      }),
    });
  }

  private wrongAnswer(
    retry: () => void,
    hint: 'formHint' | 'handlingHint' | 'inspectionHint',
  ): void {
    this.beginModal(() => this.wrongAnswer(retry, hint));
    this.streetAudio.interaction('wrong');
    this.ui.setExitAction(() => this.closePanel());
    this.ui.showPanel(t('tryAgain'), [t(hint)], [{ label: t('retry'), run: retry }], {
      portrait: hint === 'formHint' ? keeperThinking : iftiThinking,
    });
  }

  private opening(_index: number): void {
    this.ui.root.dataset.lobbyOpening = 'true';
    this.beginModal(() => this.opening(0));
    this.streetAudio.interaction('paper');
    // Step 4: one card, both character lines (was two sequential panels).
    this.ui.showPanel(
      t('chapterTwo'),
      [t('lobbyOpeningOne'), t('lobbyOpeningTwo')],
      [
        { label: t('lobbyStart'), kind: 'advance', run: () => this.closePanel() },
        { label: t('skip'), kind: 'skip', run: () => this.closePanel() },
      ],
      { portrait: keeperWelcome, kind: 'dialogue' },
    );
  }

  private showArrival(resumed: boolean): void {
    this.beginModal(() => this.showArrival(resumed));
    this.ui.showPanel(
      t('chapterTwo'),
      [t(resumed ? 'lobbyResume' : 'lobbyIntro'), t('lobbyOpeningThought')],
      [
        { label: t('lobbyStart'), kind: 'advance', run: () => this.closePanel() },
        { label: t('lobbyReplayIntro'), kind: 'choice', run: () => this.opening(0) },
      ],
      { portrait: keeperWelcome, kind: 'dialogue' },
    );
  }

  private echo(): void {
    if (this.dialog) return;
    audio.play('echo-meow');
    const resonator = bonusLedges[2];
    if (
      !(this.postcards & 4) &&
      Math.hypot(this.player.x - resonator.x, this.player.y - (resonator.y - 28)) < 105
    ) {
      this.collectPostcard(2);
      this.streetAudio.gateChime(2);
      return;
    }
    if (this.opened) {
      this.ui.say(t('echoLine'));
      return;
    }
    if (!this.paperwork || !this.bell || Math.abs(this.player.x - this.bell.x) > 78) {
      this.hint();
      return;
    }
    this.openGate(true);
    this.saveCheckpoint();
    this.streetAudio.gateChime(0);
    this.ui.say(t('lobbyBellAnswer'));
    this.objective();
  }

  private openGate(animate: boolean): void {
    this.opened = true;
    this.bell?.setTint(0xdaf9b7);
    const barrier = this.barrier;
    if (barrier) {
      barrier.destroy();
      this.barrier = undefined;
      const art = this.barrierArt;
      this.barrierArt = undefined;
      if (art && animate && !settings.reducedFx) {
        this.tweens.add({
          targets: art,
          y: art.y - art.displayHeight,
          alpha: 0,
          duration: 380,
          onComplete: () => art.destroy(),
        });
      } else art?.destroy();
    }
  }

  private pickUp(index: number, announce = true): void {
    if (!this.opened) return;
    if (this.sorted.has(index)) {
      this.ui.say(t('filedAlready'));
      return;
    }
    if (this.settleParcel) return;
    if (this.carried === index) return;
    if (this.carried !== undefined) {
      // Keep one parcel attached until it reaches its shelf. Replacing it here
      // would teleport the previous prop back to a distant pickup target.
      this.ui.say(t('carryingParcel', { label: t(parcels[this.carried].label) }));
      this.objective();
      return;
    }
    this.carriedArt?.destroy();
    this.carried = index;
    this.packageArt[index].setVisible(false);
    this.carriedArt = this.parcelProp(index, this.player.x, this.player.y)
      .setScale(0.48)
      .setDepth(DEPTH.player + 1);
    if (announce) {
      this.streetAudio.interaction('parcel');
      this.saveCheckpoint();
      this.ui.say(t('carryingParcel', { label: t(parcels[index].label) }));
      this.objective();
      const source = this.packageArt[index];
      this.carriedArt.setPosition(source.x, source.y).setScale(1);
      this.animateParcel(
        this.player.x + 18 * this.player.direction,
        this.player.y + 11,
        0.48,
        () => {},
        true,
      );
    } else {
      this.carriedArt.setPosition(this.player.x + 18 * this.player.direction, this.player.y + 11);
    }
  }

  private animateParcel(
    x: number,
    y: number,
    scale: number,
    finish: () => void,
    follow = false,
  ): void {
    const art = this.carriedArt;
    if (!art) return;
    this.cat.setFrame(9);
    this.ui.setInteractionPrompt(undefined);
    const start = { x: art.x, y: art.y, scale: art.scaleX, progress: 0 };
    let settled = false;
    const complete = () => {
      if (settled) return;
      settled = true;
      this.tweens.killTweensOf(start);
      art
        .setPosition(
          follow ? this.player.x + 18 * this.player.direction : x,
          follow ? this.player.y + 11 : y,
        )
        .setScale(scale);
      this.settleParcel = undefined;
      finish();
      this.cat.setFrame(0);
    };
    this.settleParcel = complete;
    if (settings.reducedFx) complete();
    else
      this.tweens.add({
        targets: start,
        progress: 1,
        duration: 320,
        ease: 'Sine.easeInOut',
        onComplete: complete,
        onUpdate: () =>
          art
            .setPosition(
              Phaser.Math.Linear(
                start.x,
                follow ? this.player.x + 18 * this.player.direction : x,
                start.progress,
              ),
              Phaser.Math.Linear(start.y, follow ? this.player.y + 11 : y, start.progress),
            )
            .setScale(Phaser.Math.Linear(start.scale, scale, start.progress)),
      });
  }

  private deliver(index: number): void {
    if (!this.opened) return;
    const label = t(parcels[index].label);
    if (this.carried === undefined) {
      this.ui.say(t('needParcel'));
      return;
    }
    if (this.carried !== index) {
      this.streetAudio.interaction('wrong');
      this.ui.say(t('wrongShelf', { label, held: t(parcels[this.carried].label) }));
      return;
    }
    if (index > 0 && !(this.puzzles.prepared & (1 << index))) {
      this.handling(index);
      return;
    }
    if (this.settleParcel) return;
    this.animateParcel(parcels[index].shelf, floor - 8, 1, () => {
      this.sorted.add(index);
      this.carried = undefined;
      this.carriedArt?.destroy();
      this.carriedArt = undefined;
      this.packageArt[index].setPosition(parcels[index].shelf, floor - 8).setVisible(true);
      this.saveCheckpoint();
      this.npcs[0]?.setFrame(2);
      this.streetAudio.interaction('parcel');
      this.streetAudio.gateChime(this.sorted.size);
      this.ui.say(t('filedParcel', { label }));
      if (this.sorted.size === parcels.length) this.ui.sayKey('lobbyAllDelivered');
      this.objective();
    });
  }

  private handling(index: number): void {
    this.beginModal(() => this.handling(index));
    this.ui.setExitAction(() => this.closePanel());
    const choices =
      index === 1
        ? [
            { label: t('teaUpright'), value: 1 },
            { label: t('teaUpsideDown'), value: 0 },
          ]
        : [
            { label: t('booksHeavyFirst'), value: 2 },
            { label: t('booksLightFirst'), value: 0 },
          ];
    this.ui.showPanel(
      t('handlingTitle'),
      [t(index === 1 ? 'teaClue' : 'booksClue')],
      choices.map((choice) => ({
        label: choice.label,
        run: () => {
          if (!this.puzzles.prepare(index, choice.value)) {
            this.wrongAnswer(() => this.handling(index), 'handlingHint');
            return;
          }
          this.saveCheckpoint();
          this.closePanel();
          this.deliver(index);
        },
      })),
      { portrait: portraits.keeper[1], content: lobbyChallengeView(index === 1 ? 'tea' : 'books') },
    );
  }

  private inspect(): void {
    this.npcs[1]?.setFrame(this.puzzles.inspection >= 3 ? 2 : 1);
    if (this.sorted.size !== parcels.length) {
      this.ui.say(t('inspectWait'));
      return;
    }
    this.ui.setExitAction(() => this.closePanel());
    this.beginModal(() => this.inspect());
    if (this.puzzles.inspection < 3) {
      const round = this.puzzles.inspection;
      this.ui.showPanel(
        t('ifti'),
        [
          // Step 4: intro + legend once (round 1); later rounds ask only.
          ...(round === 0
            ? [
                t('inspectionIntro'),
                t(
                  getDifficulty() === 'hard' && !chapterPreferences().assisted && !this.inspectorHint
                    ? 'inspectionRecall'
                    : 'inspectionLegend',
                ),
              ]
            : getDifficulty() === 'hard'
              ? [
                  t(
                    !chapterPreferences().assisted && !this.inspectorHint
                      ? 'inspectionRecall'
                      : 'inspectionLegend',
                  ),
                ]
              : []),
          t('inspectionQuestion', { item: t(parcels[round].label), count: round + 1 }),
        ],
        ['stampDiamond', 'stampCircle', 'stampPaw']
          .map((label, index) => ({
            label: t(label as 'stampDiamond' | 'stampCircle' | 'stampPaw'),
            run: () => {
              if (!this.puzzles.inspect(index)) {
                this.wrongAnswer(() => this.inspect(), 'inspectionHint');
                return;
              }
              this.streetAudio.interaction('stamp');
              this.saveCheckpoint();
              this.inspect();
            },
          }))
          .concat(
            getDifficulty() === 'hard'
              ? [
                  {
                    label: t('showLedger'),
                    run: () => {
                      this.inspectorHint = true;
                      this.inspect();
                    },
                  },
                ]
              : [],
          ),
        {
          portrait: portraits.ifti[round === 0 ? 0 : 1],
          content: lobbyChallengeView('ledger', round),
        },
      );
      return;
    }
    // Step 4: inspector verdict rides the reward card (one panel, not two).
    this.complete();
  }

  private complete(): void {
    this.ui.setExitAction(undefined);
    khadokProgress.completeChapterTwo();
    this.practice = true;
    this.saveCheckpoint();
    this.streetAudio.interaction('stamp');
    this.practiceBarrier?.destroy();
    this.practiceBarrier = undefined;
    this.ui.updatePounce(true, 0);
    this.rewardPending = true;
    this.showReward();
  }

  private showReward(): void {
    this.beginModal(() => this.showReward());
    this.ui.showPanel(
      t('stamp'),
      [t('inspectorLine'), t('pounceUnlocked'), t('pouncePayoff')],
      [
        { label: t('practiceStart'), kind: 'choice', run: () => this.startPractice() },
        { label: t('practiceSkip'), kind: 'choice', run: () => this.finishPractice() },
      ],
      { reward: true, portrait: iftiProud, kind: 'task' },
    );
  }

  private startPractice(): void {
    this.rewardPending = false;
    this.player.body.reset(2360, floor - 16);
    (this.player as KhadokPlayer).cancelAbilities();
    if (!settings.reducedFx) this.cameras.main.fadeIn(250, 17, 30, 25);
    this.closePanel();
    this.objective();
    this.ui.sayKey('practiceInstructions');
  }

  private finishPractice(): void {
    this.ui.setExitAction(undefined);
    this.completed = this.dialog = true;
    (this.player as KhadokPlayer).cancelAbilities();
    this.player.body.setVelocity(0, 0);
    writeLobbyCheckpoint(lobbyStorage(), undefined);
    this.streetAudio.gateChime(3);
    this.showEnding();
  }

  private showEnding(): void {
    this.beginModal(() => this.showEnding());
    this.ui.showPanel(
      t('clear'),
      [
        t(this.practiceHits === 7 ? 'practiceComplete' : 'practiceReturn'),
        t('chapterTwoEnding'),
        t('stairsReady'),
      ],
      [
        { label: t('stairsNext'), kind: 'choice', run: () => void this.enterStairs() },
        { label: t('back'), run: () => this.scene.start(SCENES.TITLE) },
        {
          label: t('practiceAgain'),
          run: () => {
            this.practiceHits = 0;
            this.rings.forEach((ring) => ring.setStrokeStyle(3, 0xe8d394));
            this.completed = false;
            this.saveCheckpoint();
            this.startPractice();
          },
        },
        { label: t('replay'), run: () => this.restartPuzzle() },
      ],
      { reward: true, portrait: keeperProud, kind: 'choice' },
    );
  }

  private stairLoading = false;
  private async enterStairs(): Promise<void> {
    if (this.stairLoading) return;
    this.stairLoading = true;
    khadokProgress.beginStairs();
    input.releaseAll();
    this.ui.showPanel(t('chapterThree'), [t('stairsTransition')], []);
    try {
      const [{ StairScene }] = await Promise.all([
        import('./StairScene'),
        new Promise((resolve) => this.time.delayedCall(settings.reducedFx ? 0 : 600, resolve)),
      ]);
      if (!this.scene.isActive()) return;
      if (!this.scene.manager.keys[STAIR_SCENE]) this.scene.manager.add(STAIR_SCENE, StairScene);
      sceneHandoff(this, STAIR_SCENE, t('chapterThree'));
      this.scene.start(STAIR_SCENE, { portalArrival: true });
    } catch {
      this.stairLoading = false;
      if (this.scene.isActive())
        this.ui.showPanel(
          t('loadError'),
          [],
          [
            { label: t('retry'), run: () => reloadChapter('KhadokStairs') },
            { label: t('back'), run: () => this.showEnding() },
          ],
        );
    }
  }

  private objective(): void {
    this.ui.updateCollectibles(
      t('bonusCount', { count: this.postcards.toString(2).replace(/0/g, '').length }),
    );
    if (this.practice)
      this.ui.updateObjectiveKey('practiceObjective', {
        count: this.practiceHits.toString(2).replace(/0/g, '').length,
        key: pounceKey() === 'SHIFT' ? 'Shift' : 'X',
      });
    else if (!this.paperwork) this.ui.updateObjective(t('lobbyPaperwork'));
    else if (!this.opened) this.ui.updateObjectiveKey('lobbyBell');
    else if (this.carried !== undefined)
      this.ui.updateObjectiveKey('lobbyCarryToShelf', {
        label: t(parcels[this.carried].label),
        symbol: ['◆', '●', '✦'][this.carried],
      });
    else if (this.sorted.size < parcels.length)
      this.ui.updateObjective(t('lobbySort', { count: this.sorted.size, total: parcels.length }));
    else this.ui.updateObjective(t('lobbyInspect'));
  }

  private hint(): void {
    if (!this.dialog)
      this.ui.sayKey(!this.paperwork ? 'lobbyPaperwork' : !this.opened ? 'noBell' : 'lobbyHint');
  }

  private closePanel(): void {
    if (this.health.remaining === 0) {
      this.healthRecovery();
      return;
    }
    this.dialog = false;
    this.paused = false;
    this.activeModal = this.pausedModal = undefined;
    this.ui.setExitAction(undefined);
    this.ui.clearMovement();
    input.releaseAll();
    (this.player as KhadokPlayer).cancelAbilities();
    this.ui.root.dataset.lobbyOpening = 'false';
    delete this.ui.root.dataset.view;
    this.ui.hidePanel(this.game.canvas);
  }

  private pause(): void {
    this.settleParcel?.();
    if (this.paused) {
      this.resumePanel();
      return;
    }
    this.pausedModal = this.dialog ? this.activeModal : undefined;
    this.dialog = true;
    this.paused = true;
    // The ending deliberately cleared its checkpoint. Pausing must not
    // recreate a completed practice checkpoint with no remaining ring trigger.
    if (!this.completed) this.saveCheckpoint();
    this.ui.setExitAction(undefined);
    this.showPause();
  }

  private beginModal(reopen: () => void): void {
    this.activeModal = reopen;
    this.dialog = true;
    this.paused = false;
    input.releaseAll();
    this.player.body.setVelocity(0, 0);
    (this.player as KhadokPlayer).cancelAbilities();
  }

  private resumePanel(): void {
    const reopen = this.pausedModal;
    this.pausedModal = undefined;
    this.paused = false;
    delete this.ui.root.dataset.view;
    if (reopen) reopen();
    else this.closePanel();
  }

  private escapePanel(): void {
    if (this.health.remaining === 0 && this.ui.root.dataset.view !== 'settings') {
      this.scene.start(SCENES.TITLE);
      return;
    }
    if (this.settleParcel) {
      this.settleParcel();
      return;
    }
    if (this.ui.root.dataset.view === 'settings') this.showPause();
    else if (this.paused) this.resumePanel();
    else if (this.completed) this.scene.start(SCENES.TITLE);
    else if (this.rewardPending) this.startPractice();
    else if (this.dialog) this.closePanel();
    else this.pause();
  }

  private showPause(): void {
    this.ui.root.dataset.view = 'pause';
    this.ui.showPanel(
      t('paused'),
      [],
      [
        { label: t('resume'), run: () => this.resumePanel() },
        { label: t('restart'), run: () => this.scene.restart() },
        { label: t('pauseSettings'), run: () => this.showSettings() },
        { label: t('menuReturn'), run: () => this.scene.start(SCENES.TITLE) },
      ],
    );
  }
  private healthRecovery(): void {
    this.beginModal(() => this.healthRecovery());
    this.ui.setExitAction(() => this.scene.start(SCENES.TITLE));
    this.ui.showPanel(
      t('bossGameOver'),
      [],
      [
        {
          label: t('retryCheckpoint'),
          run: () => {
            this.health.refill();
            this.ui.updateLives(3);
            this.saveCheckpoint();
            this.closePanel();
          },
        },
        { label: t('menuReturn'), run: () => this.scene.start(SCENES.TITLE) },
      ],
    );
  }

  private showSettings(): void {
    this.ui.root.dataset.view = 'settings';
    const view = settingsView(
      this.streetAudio,
      (changed) => {
        if (changed) {
          this.ui.refreshLanguage(t('chapterTwo'));
          this.objective();
          const refresh = () =>
            this.localizedSigns.forEach(({ view, key }) => {
              if (view.active)
                view
                  .setText(t(key))
                  .setFontFamily(language === 'bn' ? 'Noto Sans Bengali' : 'system-ui');
            });
          refresh();
          if (language === 'bn')
            void document.fonts.load('600 14px "Noto Sans Bengali"', 'দারোয়ান').then(refresh);
        }
        this.showSettings();
      },
      false,
    );
    const extras = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = t('chapterTwo');
    extras.append(legend);
    const action = (label: string, run: () => void) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.onclick = run;
      extras.append(button);
    };
    action(t('pounceBinding', { key: pounceKey() === 'SHIFT' ? 'Shift' : 'X' }), () => {
      switchPounceKey();
      this.objective();
      this.showSettings();
    });
    action(t('lobbyReset'), () => this.restartPuzzle());
    if (!this.completed)
      action(t('hint'), () => {
        this.closePanel();
        this.hint();
      });
    if (this.practice && !this.completed) action(t('practiceSkip'), () => this.finishPractice());
    view.append(extras);
    this.ui.showPanel(
      t('settings'),
      [],
      [{ label: t('settingsBack'), run: () => this.showPause() }],
      { volume: view },
    );
  }

  private restartPuzzle(): void {
    writeLobbyCheckpoint(lobbyStorage(), undefined);
    this.scene.restart();
  }

  private saveCheckpoint(): boolean {
    const current = { x: Math.round(this.player.x), y: Math.round(this.player.y) };
    if (
      this.player.body.blocked.down &&
      validLobbyPosition({ opened: this.opened, practice: this.practice }, current)
    )
      this.lastSafePosition = current;
    return writeLobbyCheckpoint(lobbyStorage(), {
      version: 1,
      paperwork: this.paperwork,
      lives: this.health.remaining,
      opened: this.opened,
      sorted: [...this.sorted],
      carried: this.carried,
      formStep: this.puzzles.formStep,
      inspection: this.puzzles.inspection,
      prepared: this.puzzles.prepared,
      practice: this.practice,
      practiceHits: this.practiceHits,
      pounceCooldown: Math.ceil((this.player as KhadokPlayer).pounce.cooldownMs),
      postcards: this.postcards,
      ...(this.lastSafePosition &&
      validLobbyPosition({ opened: this.opened, practice: this.practice }, this.lastSafePosition)
        ? { position: { ...this.lastSafePosition } }
        : {}),
    });
  }
}

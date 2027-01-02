import { reloadChapter } from './sceneHandoff';
import Phaser from 'phaser';
import { GameScene } from '@/scenes/GameScene';
import { SCENES } from '@/config/game';
import { input } from '@/systems/InputManager';
import { settings } from '@/systems/Settings';
import { KhadokPlayer, PLAYER_SPEC } from './KhadokPlayer';
import { StreetOverlay } from './StreetOverlay';
import { StreetAudio } from './StreetAudio';
import { khadokProgress } from './progress';
import { t, th, language } from './localization';
import { settingsView } from './settingsView';
import { chapterOneCast } from './castAssets';
import { makeLobbySurfaces } from './lobbyArt';
import { installLobbyResolution } from './lobbyPresentation';
import { catPose } from './catPose';
import { getDifficulty } from './difficulty';
import { chapterPreferences } from './preferences';
import { ThreeHearts } from './campaignStats';
import { InteractionInput } from './interactionInput';
import { fifthChapter } from './campaign';
import {
  LadyDonEncounter,
  freshKitchen,
  KITCHEN_SCENE,
  type KitchenCheckpoint,
  type KitchenPhase,
} from './kitchenState';
import kitchenArt from './art/kitchen-v1.webp';
import roofArt from './art/rooftop-v1.webp';
import motherArt from './art/lady-don-actions-v2.webp';
import smokeArt from './art/lady-don-smoke.webp';
import tukiArt from './art/tuktuki-v2.webp';
import { evictTextures } from './textureEviction';
import { CompanionMotion, celebrationPose } from './companionMotion';
import { KitchenBanter } from './kitchenBanter';
import { enterPartTwo } from './partTwoEntry';
import { RooftopRest } from './RooftopRest';

/** Earned kitchen ambush, rescue and rooftop endpoint. Saved rooftop departure leads into the Part II montage. */
export class KitchenScene extends GameScene {
  private ui!: StreetOverlay;
  private music = new StreetAudio('lobby');
  private state: KitchenCheckpoint = freshKitchen();
  private encounter!: LadyDonEncounter;
  private health = new ThreeHearts();
  private cat!: Phaser.GameObjects.Sprite;
  private mother!: Phaser.GameObjects.Sprite;
  private tuki!: Phaser.GameObjects.Sprite;
  private back!: Phaser.GameObjects.Image;
  private roofRest!: RooftopRest;
  private fx!: Phaser.GameObjects.Graphics;
  private shadows!: Phaser.GameObjects.Graphics;
  private door!: Phaser.GameObjects.Rectangle;
  private doorLeaf!: Phaser.GameObjects.Image;
  private modal = false;
  private paused = false;
  private view: 'world' | 'pause' | 'settings' | 'ending' = 'world';
  private failed = false;
  private keys = new InteractionInput();
  private saveMs = 0;
  private shotSerial = 0;
  private shotPose = 0;
  private punchHit = false;
  private transitionBusy = false;
  private tukiX = 180;
  private companion = new CompanionMotion(180);
  private banter = new KitchenBanter();
  private banterMs = 10500;
  private danceMs = 0;
  private danceElapsed = 0;
  private danceButton?: HTMLButtonElement;
  private lastPhase: KitchenPhase = 'approach';
  private shots: { id: number; x: number; y: number; vx: number; vy: number }[] = [];
  private puffs: { x: number; y: number; life: number }[] = [];
  private rotate?: HTMLElement;
  private skipButton?: HTMLButtonElement;
  constructor() {
    super(KITCHEN_SCENE);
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
    for (const [key, url] of [
      ['khadok.kitchen.back', kitchenArt],
      ['khadok.kitchen.roof', roofArt],
    ])
      if (!this.textures.exists(key)) this.load.image(key, url);
    if (!this.textures.exists('khadok.kitchen.mother'))
      this.load.spritesheet('khadok.kitchen.mother', motherArt, {
        frameWidth: 512,
        frameHeight: 512,
      });
    if (!this.textures.exists('khadok.kitchen.smoke'))
      this.load.spritesheet('khadok.kitchen.smoke', smokeArt, {
        frameWidth: 627,
        frameHeight: 627,
      });
    if (!this.textures.exists('khadok.kitchen.tuki'))
      this.load.spritesheet('khadok.kitchen.tuki', tukiArt, { frameWidth: 384, frameHeight: 240 });
    if (!this.textures.exists(chapterOneCast.mimo.key))
      this.load.spritesheet(chapterOneCast.mimo.key, chapterOneCast.mimo.url, {
        frameWidth: 384,
        frameHeight: 240,
      });
  }
  override create(data: { loading?: { element: HTMLElement } } = {}) {
    data.loading?.element.remove();
    khadokProgress.refresh();
    if (!khadokProgress.kitchenUnlocked) {
      this.scene.start(SCENES.TITLE);
      return;
    }
    this.modal = this.paused = this.transitionBusy = false;
    this.view = 'world';
    this.keys = new InteractionInput();
    this.saveMs = this.shotPose = 0;
    this.shots = [];
    this.puffs = [];
    this.state = khadokProgress.kitchen ?? freshKitchen();
    this.tukiX = this.state.position.x - 75;
    this.companion = new CompanionMotion(this.tukiX);
    this.banter = new KitchenBanter();
    this.banterMs = 10500;
    this.danceMs = this.danceElapsed = 0;
    this.punchHit = false;
    this.lastPhase = this.state.phase;
    this.encounter = new LadyDonEncounter(this.state);
    this.health = new ThreeHearts(this.state.lives);
    if (this.state.phase === 'fight' && this.health.remaining > 0)
      this.health.invulnerableMs = 1400;
    this.music = new StreetAudio('lobby');
    this.ui = new StreetOverlay(
      {
        interact: { label: t('interact'), run: () => this.interact() },
        hint: { label: t('hint'), run: () => this.ui.sayKey('kitchenHelp') },
        pause: { label: t('pause'), run: () => this.pause() },
        echo: { label: t('echo'), run: () => {} },
      },
      t('chapterFive'),
      true,
    );
    this.ui.root.classList.add('khadok-kitchen');
    this.events.once('shutdown', () => {
      input.releaseAll();
      this.ui.destroy();
      this.music.destroy();
      evictTextures(this, ['khadok.kitchen.']);
    });
    if (this.failed) {
      this.ui.showPanel(
        t('loadError'),
        [],
        [
          {
            label: t('retry'),
            run: () => {
              const u = new URL(location.href);
              u.searchParams.set('khadok-retry', 'kitchen');
              location.replace(u);
            },
          },
          { label: t('menuReturn'), run: () => this.scene.start(SCENES.TITLE) },
        ],
      );
      return;
    }
    this.resetWorld(fifthChapter);
    this.buildWorld(fifthChapter.playerStart, makeLobbySurfaces(this), false);
    const p = this.player as KhadokPlayer;
    p.body.reset(this.state.position.x, this.state.position.y);
    p.setVisible(false);
    p.pounce.cooldownMs = this.state.pounceCooldown;
    p.slide.cooldownMs = this.state.slideCooldown;
    p.vanish.cooldownMs = this.state.vanishCooldown;
    p.vanish.remainingMs = this.state.vanishMs;
    if (!khadokProgress.vanish) {
      p.vanish.cooldownMs = p.vanish.remainingMs = 0;
    }
    for (const o of this.children.list)
      if (
        o instanceof Phaser.GameObjects.Image &&
        (o.texture.key.startsWith('khadok.lobby.floor') || o.texture.key === 'goal')
      )
        o.setVisible(false);
    this.back = this.add
      .image(0, 0, 'khadok.kitchen.back', '__BASE')
      .setOrigin(0)
      .setDisplaySize(1280, 540)
      .setDepth(-30);
    this.door = this.add.rectangle(1090, 212, 178, 352, 0x302719, 0).setDepth(5);
    const kitchenTexture = this.textures.get('khadok.kitchen.back');
    if (!kitchenTexture.has('door-leaf')) kitchenTexture.add('door-leaf', 0, 1310, 55, 240, 610);
    this.doorLeaf = this.add
      .image(1000, 36, 'khadok.kitchen.back', 'door-leaf')
      .setOrigin(0)
      .setDisplaySize(180, 350)
      .setDepth(6);
    this.mother = this.add
      .sprite(1005, 456, 'khadok.kitchen.mother', 0)
      .setOrigin(0.5, 0.955)
      .setScale(295 / 512)
      .setDepth(24);
    this.cat = this.add
      .sprite(p.x, p.y + 13, chapterOneCast.mimo.key, 0)
      .setOrigin(0.5, 0.96)
      .setScale(0.2)
      .setDepth(30);
    this.tuki = this.add
      .sprite(160, 448, 'khadok.kitchen.tuki', 0)
      .setOrigin(0.5, 0.96)
      .setScale(0.22)
      .setDepth(29)
      .setVisible(false);
    this.shadows = this.add.graphics().setDepth(23);
    this.roofRest = new RooftopRest(this);
    this.fx = this.add.graphics().setDepth(35);
    for (const x of [40, 1240]) {
      const edge = this.add.rectangle(x, 280, 24, 560, 0, 0);
      this.physics.add.existing(edge, true);
      this.level.solids.add(edge);
    }
    this.cameras.main.stopFollow();
    this.cameras.main.setBounds(0, 0, 1280, 544).centerOn(640, 270);
    this.events.once('shutdown', installLobbyResolution(this));
    this.ui.addPounce(() => this.sprint());
    this.ui.addSlidePunch(() => this.punch());
    this.ui.addVanish(() => this.vanish());
    this.ui.addFishFire(() => this.fire());
    this.ui.setEchoAvailable(false);
    this.bind();
    this.rotate = document.createElement('aside');
    this.rotate.className = 'khadok-rotate-tip';
    this.rotate.textContent = t('rotateKitchen');
    this.rotate.setAttribute('role', 'status');
    this.ui.root.append(this.rotate);
    this.skipButton = document.createElement('button');
    this.skipButton.type = 'button';
    this.skipButton.className = 'khadok-story-skip';
    this.skipButton.textContent = t('skipScene');
    this.skipButton.onclick = () => this.skipStory();
    this.ui.root.append(this.skipButton);
    this.danceButton = document.createElement('button');
    this.danceButton.type = 'button';
    this.danceButton.className = 'khadok-dance-action';
    this.danceButton.textContent = th('danceAction');
    this.danceButton.onclick = (event) => {
      this.celebrate();
      if (event.detail > 0) {
        this.game.canvas.tabIndex = -1;
        this.game.canvas.focus({ preventScroll: true });
      }
    };
    this.ui.root.append(this.danceButton);
    this.ui.groupKitchenSkills();
    this.paint(0);
    this.ui.updateLives(this.health.remaining);
    this.save();
    if (!this.health.remaining) this.gameOver();
    else if (this.state.phase === 'roof') this.ending();
    else {
      const resumedLine = {
        approach: 'kitchenArrival',
        door: 'ladyEntrance',
        fight: 'kitchenResume',
        cornered: 'mimoCornered',
        rescue: 'tukiEntrance',
        practice: 'vanishLesson',
        escape: 'kitchenEscape',
        roof: 'roofArrival',
      } as const;
      this.ui.say(t(resumedLine[this.state.phase]));
    }
  }
  private bind() {
    const keyboard = this.input.keyboard;
    const on = (key: string, run: () => void) => {
      const fn = (e: KeyboardEvent) => {
        if (this.keys.accept(e)) run();
      };
      keyboard?.on('keydown-' + key, fn);
      this.events.once('shutdown', () => keyboard?.off('keydown-' + key, fn));
    };
    on('E', () => this.interact());
    on('ENTER', () => this.skipStory());
    on('J', () => this.fire());
    on('F', () => this.punch());
    on('SHIFT', () => this.sprint());
    on('X', () => this.sprint());
    on('V', () => this.vanish());
    on('B', () => this.celebrate());
    on('H', () => this.ui.sayKey('kitchenHelp'));
    on('P', () => this.pause());
    on('ESC', () => {
      if (this.view === 'settings') this.pausePanel();
      else if (this.paused) this.resume();
      else if (!this.modal) this.pause();
    });
    on('R', () => {
      if (!this.health.remaining) this.retry();
      else {
        this.save();
        this.scene.restart();
      }
    });
  }
  override update(time: number, delta: number) {
    if (this.failed || !this.ui || !this.player) return;
    this.ui.tick(delta);
    this.music.setBoss(this.state.phase === 'fight' || this.state.phase === 'cornered');
    this.music.sync(
      this.paused
        ? 'paused'
        : this.modal
          ? 'dialogue'
          : this.state.phase === 'roof'
            ? 'complete'
            : 'playing',
    );
    if (this.modal) return;
    const cinematic = ['door', 'cornered', 'rescue'].includes(this.state.phase);
    const ms = cinematic ? Math.min(100, Math.max(0, delta)) : this.advanceWorld(time, delta);
    this.health.step(ms);
    this.shotPose = Math.max(0, this.shotPose - ms);
    if (this.danceMs > 0) {
      if (
        Math.abs(this.player.body.velocity.x) > 12 ||
        Math.abs(this.player.body.velocity.y) > 5 ||
        input.jumpHeld
      )
        this.danceMs = 0;
      else {
        this.danceMs = Math.max(0, this.danceMs - ms);
        this.danceElapsed += ms;
      }
    }
    if (cinematic) {
      input.releaseAll();
      this.ui.clearMovement();
      this.player.body.setVelocity(0, 0);
      this.state.clock = Math.min(12000, this.state.clock + ms);
      this.cinematic();
    } else if (this.state.phase === 'approach' && this.player.x >= 760) this.phase('door');
    else if (this.state.phase === 'fight') this.fight(ms);
    else if (this.state.phase === 'practice' && (this.player as KhadokPlayer).vanish.active)
      this.phase('escape');
    else if (this.state.phase === 'escape') {
      if (this.player.x > 1060 && !(this.player as KhadokPlayer).vanish.active) {
        this.player.body.reset(1040, this.player.y);
        this.player.body.setVelocityX(0);
        this.ui.say(t('vanishAtDoor'));
      }
      if (this.player.x >= 1150 && (this.player as KhadokPlayer).vanish.active) this.phase('roof');
    }
    if (this.state.phase === 'roof' && this.player.x > 1060 && !this.transitionBusy) {
      void this.departRoof();
      return;
    }
    if (['practice', 'escape', 'roof'].includes(this.state.phase)) {
      this.companion.step(
        ms,
        this.player.x,
        this.player.body.velocity.x,
        !settings.reducedFx && !this.player.body.blocked.down && this.player.body.velocity.y < -30,
      );
      this.tukiX = this.companion.x;
    }
    this.banterMs -= ms;
    if (
      this.banterMs <= 0 &&
      this.ui.canShowAmbient &&
      chapterPreferences().captions &&
      ['approach', 'fight', 'practice', 'escape', 'roof'].includes(this.state.phase)
    ) {
      this.ui.sayAmbient(
        this.banter.next(
          this.state.phase === 'fight'
            ? 'fight'
            : this.state.phase === 'approach'
              ? 'approach'
              : this.state.phase === 'roof'
                ? 'together'
                : 'escape',
        ),
        'kitchen-banter', undefined, { x: 0.62, y: 0.42 },
      );
      this.banterMs = 12000 + Math.random() * 5000;
    }
    if (this.state.phase === 'fight' && this.input.keyboard?.addKey('J').isDown) this.fire();
    this.paint(time);
    this.saveMs += ms;
    if (this.saveMs >= 700) {
      this.saveMs = 0;
      this.save();
    }
  }
  private phase(next: KitchenPhase) {
    if (this.state.phase === next) return;
    this.encounter.transition(next);
    this.danceMs = 0;
    this.banterMs = 10500;
    this.shots = [];
    this.player.body.setVelocity(0, 0);
    (this.player as KhadokPlayer).cancelAbilities();
    input.releaseAll();
    this.ui.clearMovement();
    if (next === 'fight') {
      this.player.body.reset(340, 435);
      this.state.attackClock = 0;
      this.encounter.fired = this.encounter.second = false;
      this.ui.say(t('ladyEntrance'));
    }
    if (next === 'cornered') {
      this.health.remaining = 1;
      this.ui.updateLives(1);
      this.player.body.reset(470, 435);
      this.ui.say(t('mimoCornered'));
    }
    if (next === 'rescue') {
      this.ui.say(t('tukiEntrance'));
      this.music.gateChime(2);
    }
    if (next === 'practice') {
      this.health.refill();
      // Keep the rescue's actual positions when control returns. The follower
      // closes the gap naturally instead of both cats snapping to new marks.
      this.tukiX = this.tuki.x;
      this.companion = new CompanionMotion(this.tukiX);
      this.companion.side = this.tukiX > this.player.x ? 1 : -1;
      this.ui.say(t('vanishLesson'));
    }
    if (next === 'escape') {
      // The first demonstration must remain active when control returns.
      const p = this.player as KhadokPlayer;
      p.vanish.remainingMs = 2800;
      p.vanish.cooldownMs = 6500;
      this.ui.say(t('kitchenEscape'));
    }
    if (next === 'roof') {
      this.health.refill();
      this.player.body.reset(340, 435);
      this.tukiX = 265;
      this.companion = new CompanionMotion(265);
      this.music.setBoss(false);
      this.ui.sayEssential(t('roofArrival'), t('chapterFive'));
      if (!settings.reducedFx) this.cameras.main.fadeIn(650, 18, 33, 29);
    }
    this.save();
    this.ui.updateLives(this.health.remaining);
    if (next === 'roof') this.ending(); // Step 4B: no auto-depart timer.
  }
  private cinematic() {
    const c = this.state.clock;
    if (this.state.phase === 'door' && c > 2200) this.phase('fight');
    else if (this.state.phase === 'cornered' && c > 2000) this.phase('rescue');
    else if (this.state.phase === 'rescue' && c > 5200) this.phase('practice');
  }
  private skipStory() {
    if (this.modal) return;
    // Record the cinematic story being skipped so Pause -> Recap
    // preserves the complete intended sequence.
    if (this.state.phase === 'door') {
      this.ui.recordSkippedStory(t('chapterFive'), [t('ladyEntrance')]);
      this.phase('fight');
    } else if (this.state.phase === 'cornered') {
      this.ui.recordSkippedStory(t('chapterFive'), [t('mimoCornered'), t('tukiEntrance')]);
      this.phase('rescue');
    } else if (this.state.phase === 'rescue') {
      this.ui.recordSkippedStory(t('chapterFive'), [t('tukiEntrance'), t('vanishLesson')]);
      this.phase('practice');
    }
  }
  private fight(ms: number) {
    const p = this.player as KhadokPlayer;
    this.encounter.pace =
      (getDifficulty() === 'relaxed' ? 1.3 : getDifficulty() === 'hard' ? 0.85 : 1) *
      (chapterPreferences().assisted ? 1.15 : 1);
    if (p.x < 160 || p.x > 920) {
      p.body.reset(Phaser.Math.Clamp(p.x, 160, 920), p.y);
      p.body.setVelocityX(0);
    }
    const wasAttacking = this.encounter.attacking,
      oldWave = this.encounter.serial;
    this.encounter.step(ms, p.x);
    if ((!wasAttacking && this.encounter.attacking) || this.encounter.serial !== oldWave)
      this.music.pounce();
    if (this.state.phase === 'cornered') {
      this.health.remaining = 1;
      this.ui.updateLives(1);
      this.player.body.reset(470, 435);
      this.shots = [];
      input.releaseAll();
      this.ui.clearMovement();
      this.ui.say(t('mimoCornered'));
      this.save();
      return;
    }
    for (const w of [...this.encounter.waves]) {
      if (p.slide.active && Math.abs(w.x - p.x) < 75) {
        this.encounter.waves = this.encounter.waves.filter((a) => a !== w);
        this.encounter.hit(true);
        this.puff(w.x, 430);
      } else if (
        !p.vanish.active &&
        p.body.bottom > 412 &&
        Math.min(w.x, w.previousX) < p.body.right &&
        Math.max(w.x, w.previousX) > p.body.left
      )
        this.damage();
    }
    if (
      this.encounter.pattern === 1 &&
      this.encounter.attacking &&
      !p.vanish.active &&
      Math.abs(p.x - this.state.aimX) < 65
    )
      this.damage();
    if (p.slide.active && !this.punchHit && p.x > 810) {
      if (this.encounter.hit(true)) {
        this.punchHit = true;
        this.puff(980, 370);
        this.music.interaction('stamp');
      }
    }
    if (!p.slide.active) this.punchHit = false;
    for (const s of this.shots) {
      s.x += (s.vx * ms) / 1000;
      s.y += (s.vy * ms) / 1000;
      if (s.x >= 945) {
        if (this.encounter.hit()) {
          this.puff(970, s.y);
          this.music.interaction('parcel');
        }
        s.x = 1400;
      }
    }
    this.shots = this.shots.filter((s) => s.x < 1250);
  }
  private fire() {
    if (this.modal || !this.encounter?.fire()) return;
    const x = this.player.x + 20,
      y = this.player.y - 8;
    this.shots.push({
      id: ++this.shotSerial,
      x,
      y,
      vx: 850,
      vy: (365 - y) / Math.max(0.05, (945 - x) / 850),
    });
    this.shotPose = 200;
    this.music.interaction('paper');
  }
  private celebrate() {
    if (this.modal || this.state.phase !== 'roof' || !this.player.body.blocked.down) return;
    this.danceMs = 2880;
    this.danceElapsed = 0;
    this.ui.say(t('danceBanter'));
    this.banterMs = 12000;
  }
  private sprint() {
    if (
      !this.modal &&
      !['door', 'cornered', 'rescue'].includes(this.state.phase) &&
      (this.player as KhadokPlayer).requestPounce()
    )
      this.music.pounce();
  }
  private punch() {
    if (
      !this.modal &&
      !['door', 'cornered', 'rescue'].includes(this.state.phase) &&
      (this.player as KhadokPlayer).requestSlidePunch()
    )
      this.music.pounce();
  }
  private vanish() {
    if (this.modal) return;
    if ((this.player as KhadokPlayer).requestVanish()) {
      this.music.gateChime(1);
      if (this.state.phase === 'practice') this.phase('escape');
      this.save();
    }
  }
  private interact() {
    if (this.modal) return;
    if (this.state.phase === 'fight') this.fire();
    else if (this.state.phase === 'practice' || this.state.phase === 'escape') this.vanish();
    else if (this.state.phase === 'roof') {
      if (this.player.x > 980) void this.departRoof();
      else this.ending();
    } else if (this.player.x >= 700) this.phase('door');
  }
  protected override onHardLanding() {
    this.music.fallVoice();
    this.damage();
  }
  private damage() {
    if (this.modal || this.state.phase !== 'fight' || !this.health.hurt()) return;
    this.ui.updateLives(this.health.remaining);
    this.puff(this.player.x, 425);
    this.music.interaction('wrong');
    this.ui.say(t('ladyHurt'));
    this.banterMs = 10500;
    this.save();
    if (!this.health.remaining) this.gameOver();
  }
  private puff(x: number, y: number) {
    if (settings.reducedFx || !chapterPreferences().effects) return;
    this.puffs.push({ x, y, life: 400 });
  }
  private paint(time: number) {
    const phase = this.state.phase,
      p = this.player as KhadokPlayer,
      c = this.state.clock,
      roof = phase === 'roof',
      rescued = ['practice', 'escape', 'roof'].includes(phase),
      reduced = settings.reducedFx;
    this.cameras.main.centerOn(
      phase === 'approach'
        ? 480
        : phase === 'escape' || roof
          ? Phaser.Math.Clamp(p.x, 480, 800)
          : phase === 'door'
            ? reduced
              ? 640
              : 480 + 160 * Math.min(1, c / 2200)
            : 640,
      270,
    );
    if (this.ui.root.dataset.kitchenPhase !== phase) {
      this.ui.root.dataset.kitchenPhase = phase;
      this.ui.setBackdrop(roof ? roofArt : kitchenArt);
      if (this.skipButton) this.skipButton.hidden = !['door', 'cornered', 'rescue'].includes(phase);
      if (this.danceButton) this.danceButton.hidden = !roof;
    }
    const background = roof ? 'khadok.kitchen.roof' : 'khadok.kitchen.back';
    if (this.back.texture.key !== background || this.back.frame.name !== '__BASE')
      this.back.setTexture(background, '__BASE');
    // A prior door crop must never influence a replay's display scale.
    this.back.setDisplaySize(1280, 540);
    this.roofRest.paint(roof, time, reduced, this.danceMs > 0);
    this.mother.setVisible(!roof && phase !== 'approach');
    const opening = phase === 'door' ? Phaser.Math.Easing.Sine.InOut(Math.min(1, c / 1600)) : 1;
    this.door
      .setVisible(!roof && phase !== 'approach')
      .setAlpha(1)
      .setFillStyle(0x302719, 1);
    this.doorLeaf
      .setVisible(!roof && phase !== 'approach')
      .setDisplaySize(180 * (1 - opening * 0.94), 350);
    this.mother
      .setPosition(phase === 'door' ? 1120 - 120 * Math.min(1, c / 1500) : 1000, 456)
      .setAlpha(phase === 'door' ? Math.min(1, c / 600) : 1);
    if (phase === 'fight' && !reduced && this.encounter.attacking)
      this.mother.x -=
        55 *
        Math.sin(Math.PI * Math.min(1, (this.state.attackClock - this.encounter.windup) / 550));
    let motherPose = 0;
    if (phase === 'fight')
      motherPose =
        this.encounter.hitCooldown > 0
          ? 4
          : this.encounter.attacking
            ? this.encounter.pattern === 1
              ? 3
              : 2
            : this.encounter.recovering
              ? 0
              : 1;
    else if (phase === 'cornered') motherPose = 2;
    else if (phase === 'rescue' || rescued) motherPose = 4;
    this.mother
      .setTexture('khadok.kitchen.mother', motherPose)
      .setDisplaySize(295, 295)
      .setAngle(
        reduced ? 0 : phase === 'fight' ? Math.sin(this.state.attackClock * 0.004) * 0.7 : 0,
      );
    if (phase === 'rescue' || rescued) {
      const reaction = phase === 'rescue' ? (c < 2300 ? 0 : c < 3200 ? 1 : c < 4400 ? 2 : 3) : 3;
      this.mother.setTexture('khadok.kitchen.smoke', reaction).setDisplaySize(295, 295);
      if (!reduced && phase === 'rescue' && c > 2400 && c < 4400)
        this.mother.setAngle(Math.sin(c * 0.023) * 1.6);
    }
    this.cat
      .setPosition(p.x, p.y + 13)
      .setFlipX(p.direction < 0)
      .setAngle(phase === 'cornered' ? -9 : 0)
      .setFrame(
        phase === 'cornered'
          ? 8
          : p.slide.active
            ? 8
            : this.shotPose > 0
              ? 9
              : phase === 'door' || phase === 'rescue' || (roof && this.modal)
                ? 0
                : catPose(
                    p.body.blocked.down,
                    p.body.velocity.x,
                    p.body.velocity.y,
                    p.x,
                    time,
                    p.pounce.active,
                  ),
      )
      .setAlpha(
        p.vanish.active
          ? 0.35
          : !reduced && this.health.invulnerableMs > 0 && Math.floor(time / 110) % 2 === 0
            ? 0.5
            : 1,
      );
    this.cat.setScale(0.2, phase === 'cornered' ? 0.175 : 0.2);
    if (this.danceMs > 0) {
      const pose = celebrationPose(this.danceElapsed, reduced);
      this.cat
        .setFrame(pose.frame)
        .setY(p.y + 13 - pose.lift)
        .setAngle(pose.angle);
    }
    const tukiVisible = phase === 'rescue' || rescued;
    this.tuki.setVisible(tukiVisible);
    if (phase === 'rescue') {
      const run = Math.min(1, c / 1700);
      this.tuki
        .setPosition(
          1210 - 570 * Phaser.Math.Easing.Sine.InOut(run),
          448 - (reduced ? 0 : Math.sin(run * Math.PI) * 90),
        )
        .setFlipX(true)
        .setFrame(c < 1700 ? 2 : c < 2600 ? 4 : 5);
    } else
      this.tuki
        .setPosition(this.tukiX, 448 - this.companion.hop)
        .setFlipX(
          Math.abs(this.companion.velocity) > 12 ? this.companion.facing < 0 : this.tukiX > p.x,
        )
        .setFrame(this.companion.frame)
        .setAlpha(p.vanish.active ? 0.35 : 1);
    if (rescued && !reduced && Math.abs(this.companion.velocity) > 20)
      this.tuki.y -= Math.abs(Math.sin((this.companion.distance / 13) * Math.PI)) * 1.2;
    if (roof && this.danceMs > 0) {
      const beat = celebrationPose(Math.max(0, this.danceElapsed - 200), reduced);
      this.tuki
        .setFrame(reduced ? 0 : beat.lift > 6 ? 3 : 1)
        .setY(448 - beat.lift * 0.65)
        .setAngle(beat.angle * 0.5);
    }
    this.shadows.clear().fillStyle(0x192c25, 0.18).fillEllipse(p.x, 449, 38, 6);
    if (tukiVisible) this.shadows.fillEllipse(this.tuki.x, 449, 38, 6);
    this.fx.clear();
    if (this.danceMs > 0) {
      this.fx.lineStyle(2, 0xffd38d, 0.55).strokeEllipse(p.x, 449, 64, 12);
      if (!reduced)
        this.fx
          .fillStyle(0xffd38d, 0.65)
          .fillCircle(p.x + 32, 414 - Math.sin(this.danceElapsed / 180) * 4, 2);
    }
    if (phase === 'fight') {
      // Attack visibility (owner report: invisible attacks). Telegraphs and
      // waves use a dark outline under a bright amber/red fill so they read
      // against the pale kitchen floor and cabinets at any size. Geometry
      // matches the existing hit tests (wave crossing, overhead |dx|<65);
      // damage, timing, hitboxes and difficulty are unchanged.
      const warning = !this.encounter.attacking && !this.encounter.recovering;
      const pulse = reduced ? 0.85 : 0.7 + 0.3 * Math.sin(time / 90);
      if (warning && this.encounter.pattern === 1) {
        // Overhead strike landing zone: filled danger ellipse + rim + ticks.
        this.fx.fillStyle(0xd6452b, 0.28 * pulse).fillEllipse(this.state.aimX, 446, 130, 16);
        this.fx.lineStyle(4, 0x5a1f14, 0.9).strokeEllipse(this.state.aimX, 446, 130, 16);
        this.fx.lineStyle(3, 0xffb03a, pulse).strokeEllipse(this.state.aimX, 446, 118, 12);
        this.fx.lineStyle(4, 0xffb03a, pulse);
        for (const dx of [-45, 0, 45])
          this.fx.lineBetween(this.state.aimX + dx, 428, this.state.aimX + dx, 440);
      } else if (warning) {
        // Sweep/pair lane: shaded floor band the wave will travel along,
        // with left-pointing chevrons showing its direction of travel.
        this.fx.fillStyle(0xd6452b, 0.45 * pulse).fillRect(180, 424, 755, 26);
        this.fx.lineStyle(4, 0x5a1f14, 0.85).lineBetween(180, 449, 935, 449);
        this.fx.lineStyle(3, 0xffb03a, pulse).lineBetween(180, 445, 935, 445);
        this.fx.lineStyle(4, 0xffb03a, 0.95 * pulse);
        for (let x = 235; x < 935; x += 90) {
          this.fx.lineBetween(x, 428, x - 15, 437);
          this.fx.lineBetween(x - 15, 437, x, 446);
        }
      }
      for (const w of this.encounter.waves) {
        // Broom-dust crescent sweeping left from Lady Don: a layered amber
        // bow (dark rim, danger-orange body, pale leading edge) with straw
        // bristle streaks and dust trailing behind it. Same centre and
        // crossing geometry as before; only the drawing changed.
        const cy = 430;
        const breathe = reduced ? 1 : 1 + 0.035 * Math.sin(time / 115 + (w.id ?? 0) * 1.7);
        const crescent = (lead: number, bow: number, half: number, thick: number) => {
          const pts: { x: number; y: number }[] = [];
          for (let i = 0; i <= 12; i++) {
            const t = -1 + i / 6;
            pts.push({ x: w.x + lead + bow * t * t, y: cy + half * breathe * t });
          }
          for (let i = 12; i >= 0; i--) {
            const t = -1 + i / 6;
            pts.push({
              x: w.x + lead + thick + (bow - thick + 4) * t * t,
              y: cy + half * breathe * t,
            });
          }
          return pts;
        };
        // Soft dust shadow on the tiles, then trailing dust motes.
        this.fx.fillStyle(0x8a4a1e, 0.22).fillEllipse(w.x + 16, 452, 96, 12);
        for (let i = 0; i < 11; i++) {
          const drift = reduced ? 0 : ((time / 14 + i * 23 + (w.id ?? 0) * 37) % 46);
          const px = w.x + 14 + ((i * 29 + (w.id ?? 0) * 13) % 58) + drift * 0.55;
          const py = cy - 24 + ((i * 17 + (w.id ?? 0) * 7) % 48) + (reduced ? 0 : Math.sin(time / 160 + i) * 2);
          this.fx
            .fillStyle(i % 3 ? 0xffd38d : 0xd98a4a, 0.28 + 0.07 * (i % 4))
            .fillCircle(px, py, 2.5 + (i % 4) * 1.2);
        }
        // Bristle streaks fanning out behind the bow (to the right).
        for (let i = -3; i <= 3; i++) {
          const wiggle = reduced ? 0 : Math.sin(time / 95 + i * 1.3 + (w.id ?? 0)) * 2.5;
          this.fx
            .lineStyle(i % 2 ? 3 : 4, i % 2 ? 0xb96026 : 0xffd38d, 0.9)
            .lineBetween(
              w.x - 8,
              cy + i * 8.5 * breathe,
              w.x + 48 + (3 - Math.abs(i)) * 8,
              cy + i * 13 * breathe + wiggle,
            );
        }
        // Layered crescent: dark rim, danger body, warm mid, pale edge.
        this.fx.fillStyle(0x5a1f14, 0.95).fillPoints(crescent(-44, 32, 37, 34), true);
        this.fx.fillStyle(0xd6452b, 0.96).fillPoints(crescent(-41, 31, 35, 30), true);
        this.fx.fillStyle(0xff8a2a, 0.96).fillPoints(crescent(-40, 30, 33, 24), true);
        this.fx.fillStyle(0xffb03a, 0.95).fillPoints(crescent(-39, 29, 30, 17), true);
        this.fx.fillStyle(0xffe2a8, 0.95).fillPoints(crescent(-38, 28, 25, 9), true);
        // Swept arcs echoing the bow, like dust curling off the broom.
        this.fx.lineStyle(3, 0xfff3d0, 0.75);
        for (const [r, a0, a1] of [
          [52, -0.85, 0.85],
          [64, -0.65, 0.65],
        ] as const) {
          this.fx.beginPath();
          this.fx.arc(w.x + 12, cy, r * breathe, Math.PI + a0, Math.PI + a1, false);
          this.fx.strokePath();
        }
      }
      if (this.encounter.pattern === 1 && this.encounter.attacking) {
        // Overhead strike column: strong fill + edges matching |dx|<65,
        // with downward chevrons showing where the broom comes down.
        this.fx.fillStyle(0xd6452b, 0.34).fillRoundedRect(this.state.aimX - 65, 318, 130, 130, 9);
        this.fx.lineStyle(4, 0xffb03a, 0.95)
          .lineBetween(this.state.aimX - 65, 320, this.state.aimX - 65, 448)
          .lineBetween(this.state.aimX + 65, 320, this.state.aimX + 65, 448);
        this.fx.lineStyle(4, 0xfff3d0, 0.9);
        for (const y of [336, 368, 400]) {
          this.fx.lineBetween(this.state.aimX - 26, y, this.state.aimX, y + 16);
          this.fx.lineBetween(this.state.aimX, y + 16, this.state.aimX + 26, y);
        }
      }
    }
    for (const s of this.shots) {
      // Thrown fish: small silhouette (forked tail, fin, gill, eye) flying
      // head-first to the right, same centre and hit test as before.
      const wag = reduced ? 0 : Math.sin(time / 70 + s.id * 2.1) * 2;
      const body = [
        { x: s.x + 15, y: s.y },
        { x: s.x + 6, y: s.y - 6 },
        { x: s.x - 6, y: s.y - 5 },
        { x: s.x - 11, y: s.y - 2 },
        { x: s.x - 11, y: s.y + 2 },
        { x: s.x - 6, y: s.y + 5 },
        { x: s.x + 6, y: s.y + 6 },
      ];
      this.fx
        .fillStyle(0xc98a3a)
        .fillTriangle(s.x - 10, s.y, s.x - 20, s.y - 8 + wag, s.x - 17, s.y)
        .fillTriangle(s.x - 10, s.y, s.x - 17, s.y, s.x - 20, s.y + 8 + wag)
        .fillTriangle(s.x - 1, s.y - 5, s.x + 4, s.y - 10, s.x + 7, s.y - 4);
      this.fx.fillStyle(0xecc67c).fillPoints(body, true);
      this.fx.lineStyle(1.5, 0x8a5a24, 0.9).strokePoints(body, true);
      this.fx.lineStyle(1.5, 0xb97f35, 0.9);
      this.fx.beginPath();
      this.fx.arc(s.x + 5, s.y, 4.5, -1.1, 1.1, false);
      this.fx.strokePath();
      this.fx.fillStyle(0x3a2410).fillCircle(s.x + 9, s.y - 1.5, 1.6);
    }
    if (!reduced) {
      for (const q of this.puffs) {
        q.life -= 16.667;
        this.fx
          .fillStyle(0xffe7b8, q.life / 800)
          .fillCircle(q.x + Math.sin(q.life) * 7, q.y - q.life * 0.02, 8 * (1 - q.life / 500));
      }
      this.puffs = this.puffs.filter((q) => q.life > 0);
    }
    if (phase === 'rescue' && c > 1750) {
      const progress = Math.min(1, (c - 1750) / 900),
        bx = 640 + 350 * progress,
        by = 420 - 180 * progress - (reduced ? 0 : 95 * Math.sin(progress * Math.PI));
      if (progress < 1) this.fx.fillStyle(0x9ac8b7).fillRoundedRect(bx, by, 11, 20, 3);
      if (c > 2500) {
        const age = (c - 2500) / 1000,
          fade = Math.max(0, 1 - age / 2.7);
        for (let i = 0; i < (reduced ? 3 : 7); i++) {
          const drift = reduced ? 0 : age * (12 + i * 2);
          this.fx
            .fillStyle(0xdce9d4, 0.32 * fade)
            .fillCircle(
              965 + (i % 3) * 23 - drift,
              230 + Math.floor(i / 3) * 26 - drift * 0.4,
              20 + Math.min(age, 1.8) * 12,
            );
        }
      }
    }
    if (p.vanish.active) {
      this.fx.lineStyle(2, 0xcbe7cc, 0.65).strokeEllipse(p.x, p.y + 10, 48, 12);
      if (tukiVisible) this.fx.strokeEllipse(this.tuki.x, 446, 45, 10);
    }
    const cue =
      this.encounter.pattern === 1
        ? th('ladyOverhead')
        : this.encounter.recovering
          ? t('ladyOpening')
          : th(this.encounter.pattern === 2 ? 'ladyPair' : 'ladySweep');
    this.ui.updateLadyDon(phase === 'fight' ? this.state.hp : undefined, cue);
    this.ui.updateFishFire(phase === 'fight', this.encounter.fishCooldown);
    this.ui.updatePounce(
      !['door', 'cornered', 'rescue'].includes(phase),
      p.pounce.cooldownMs,
      th('sprintAction'),
    );
    this.ui.updateSlidePunch(!['door', 'cornered', 'rescue'].includes(phase), p.slide.cooldownMs);
    this.ui.updateVanish(
      khadokProgress.vanish && !['door', 'cornered', 'rescue'].includes(phase),
      p.vanish.cooldownMs,
      p.vanish.active,
    );
    this.ui.updateObjectiveKey(
      phase === 'approach'
        ? 'kitchenGoal'
        : phase === 'fight'
          ? 'ladyGoal'
          : phase === 'practice'
            ? 'vanishGoal'
            : phase === 'escape'
              ? 'escapeGoal'
              : phase === 'roof'
                ? 'roofGoal'
                : 'kitchenStory',
    );
    if (this.danceButton) {
      const dance = th('danceAction');
      if (this.danceButton.textContent !== dance) this.danceButton.textContent = dance;
    }
    this.ui.setInteractionPrompt(roof && p.x > 930 ? t('partTwoContinue') : undefined);
  }
  private save() {
    if (!this.player) return;
    const p = this.player as KhadokPlayer;
    this.state.lives = this.health.remaining;
    this.state.position = {
      x: Phaser.Math.Clamp(p.x, 70, 1190),
      y: Phaser.Math.Clamp(p.y, 180, 435),
    };
    this.state.pounceCooldown = p.pounce.cooldownMs;
    this.state.slideCooldown = p.slide.cooldownMs;
    this.state.vanishCooldown = p.vanish.cooldownMs;
    this.state.vanishMs = p.vanish.remainingMs;
    khadokProgress.saveKitchen(this.state);
  }
  private gameOver() {
    this.modal = true;
    input.releaseAll();
    this.ui.clearMovement();
    this.ui.setExitAction(undefined);
    this.ui.showPanel(
      t('kitchenRetryTitle'),
      [t('kitchenRetryLine')],
      [
        { label: t('retryCheckpoint'), run: () => this.retry() },
        { label: t('menuReturn'), run: () => this.scene.start(SCENES.TITLE) },
      ],
    );
    this.ui.showDeathCard();
  }
  private retry() {
    this.encounter.retry();
    this.health.refill();
    const p = this.player as KhadokPlayer;
    p.cancelAbilities();
    p.pounce.cooldownMs = p.slide.cooldownMs = p.vanish.cooldownMs = 0;
    p.body.reset(this.state.position.x, this.state.position.y);
    this.save();
    this.scene.restart();
  }
  private async departRoof() {
    if (this.transitionBusy || this.state.phase !== 'roof') return;
    this.transitionBusy = true;
    this.modal = true;
    this.view = 'ending';
    this.save();
    input.releaseAll();
    this.ui.clearMovement();
    this.ui.showPanel(t('roofTitle'), [t('roofRunNow')], []);
    try {
      if (!(await enterPartTwo(this, true))) throw new Error('Departure unavailable');
    } catch {
      this.transitionBusy = false;
      this.ui.showPanel(
        t('loadError'),
        [],
        [
          { label: t('retry'), run: () => reloadChapter('KhadokPartTwo') },
          {
            label: t('roofExplore'),
            run: () => {
              this.modal = false;
              this.view = 'world';
              this.ui.hidePanel(this.game.canvas);
            },
          },
        ],
      );
    }
  }
  private ending() {
    this.modal = true;
    this.view = 'ending';
    this.cat.setFrame(0);
    input.releaseAll();
    this.ui.clearMovement();
    this.save();
    this.ui.setExitAction(undefined);
    // Arrival line presented in-panel (unlimited reading time);
    // drop its queued caption so exploring does not replay it.
    this.ui.dropQueuedCaption(t('roofArrival'));
    this.ui.showPanel(
      t('roofTitle'),
      [t('roofArrival'), t('roofBoundary')],
      [
        {
          label: t('partTwoContinue'),
          kind: 'choice',
          run: () => void this.departRoof(),
        },
        {
          label: t('roofExplore'),
          run: () => {
            this.modal = false;
            this.view = 'world';
            this.ui.hidePanel(this.game.canvas);
          },
        },
        {
          label: t('kitchenReplay'),
          run: () => {
            this.state = freshKitchen();
            this.health.refill();
            this.encounter = new LadyDonEncounter(this.state);
            this.player.body.reset(130, 435);
            const p = this.player as KhadokPlayer;
            p.cancelAbilities();
            p.pounce.cooldownMs = p.slide.cooldownMs = p.vanish.cooldownMs = 0;
            this.save();
            this.scene.restart();
          },
        },
        { label: t('menuReturn'), run: () => this.scene.start(SCENES.TITLE) },
      ],
      { reward: true, kind: 'choice' },
    );
  }
  private pause() {
    if (this.paused) {
      this.resume();
      return;
    }
    if (this.modal) return;
    this.paused = this.modal = true;
    this.input.keyboard?.resetKeys();
    this.view = 'pause';
    this.save();
    input.releaseAll();
    this.ui.clearMovement();
    this.player.body.setVelocity(0, 0);
    this.pausePanel();
  }
  private pausePanel() {
    this.view = 'pause';
    this.ui.setExitAction(undefined);
    this.ui.showPanel(
      t('paused'),
      [],
      [
        { label: t('resume'), run: () => this.resume() },
        {
          label: t('restart'),
          run: () => {
            this.save();
            this.scene.restart();
          },
        },
        { label: t('pauseSettings'), run: () => this.settingsPanel() },
        { label: t('menuReturn'), run: () => this.scene.start(SCENES.TITLE) },
      ],
    );
  }
  private settingsPanel() {
    this.view = 'settings';
    this.ui.showPanel(
      t('settings'),
      [],
      [{ label: t('backToPause'), run: () => this.pausePanel() }],
      {
        content: settingsView(this.music, () => {
          this.ui.refreshLanguage(t('chapterFive'));
          if (this.rotate) this.rotate.textContent = t('rotateKitchen');
          if (this.danceButton) this.danceButton.textContent = th('danceAction');
          if (this.skipButton) this.skipButton.textContent = t('skipScene');
          this.settingsPanel();
        }),
      },
    );
  }
  private resume() {
    this.modal = this.paused = false;
    this.input.keyboard?.resetKeys();
    this.view = 'world';
    input.releaseAll();
    this.ui.clearMovement();
    this.ui.hidePanel(this.game.canvas);
  }
}

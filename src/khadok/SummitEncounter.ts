import Phaser from 'phaser';
import type { GameScene } from '@/scenes/GameScene';
import { ShaonBoss, type ShaonBossSave } from './shaonBoss';
import { getDifficulty } from './difficulty';
import { chapterPreferences } from './preferences';
import { th } from './localization';
import type { KhadokPlayer } from './KhadokPlayer';
import { segmentHitsBox } from './combatGeometry';
import { settings } from '@/systems/Settings';
/** Scene adapter for the deterministic summit encounter. */
export class SummitEncounter {
  readonly model: ShaonBoss;
  private shots = new Map<number, Phaser.GameObjects.Container>();
  private gate?: Phaser.GameObjects.Rectangle;
  private guard?: Phaser.GameObjects.Rectangle;
  private warning: Phaser.GameObjects.Graphics;
  private impact: Phaser.GameObjects.Graphics;
  private blood: { x: number; y: number; vx: number; vy: number; life: number }[] = [];
  private motion = 0;
  private arrivalMs = 0;
  private arrived = false;
  private cracks?: Phaser.GameObjects.Graphics;
  private trails: Phaser.GameObjects.Graphics;
  constructor(
    private scene: GameScene,
    private player: KhadokPlayer,
    private npc: Phaser.GameObjects.Image,
    saved: ShaonBossSave | undefined,
    private callbacks: {
      hurt: () => void;
      hit: () => void;
      won: () => void;
      changed: () => void;
      thrown: () => void;
      landed?: () => void;
    },
  ) {
    this.model = new ShaonBoss(saved);
    this.arrived = !!saved?.started;
    this.warning = scene.add.graphics().setDepth(32);
    this.impact = scene.add.graphics().setDepth(35);
    this.trails = scene.add.graphics().setDepth(31);
  }
  get active() {
    return !['idle', 'defeated'].includes(this.model.phase);
  }
  begin() {
    if (this.active || this.model.phase === 'defeated') return;
    this.player.cancelAbilities();
    this.player.body.reset(1450, 467);
    this.player.body.setVelocity(0, 0);
    this.scene.cameras.main.stopFollow();
    this.scene.cameras.main.centerOn(1630, 440);
    if (!this.gate) {
      this.gate = this.scene.add.rectangle(1312, 300, 18, 420, 0x547363, 0.45).setDepth(24);
      this.scene.physics.add.existing(this.gate, true);
      this.scene.level.solids.add(this.gate);
    }
    if (!this.guard) {
      this.guard = this.scene.add.rectangle(1880, 370, 58, 220, 0, 0);
      this.scene.physics.add.existing(this.guard, true);
      this.scene.level.solids.add(this.guard);
    }
    this.model.start();
    if (!this.arrived) {
      this.arrivalMs = settings.reducedFx ? 300 : 1000;
      this.arrived = true;
      this.npc.setPosition(1880, settings.reducedFx ? 488 : -80);
    }
  }
  fire() {
    if (this.arrivalMs) return false;
    return this.model.fire(this.player.x + 24, this.player.y - 5);
  }
  step(ms: number) {
    if (this.arrivalMs > 0) {
      this.arrivalMs = Math.max(0, this.arrivalMs - ms);
      const p = 1 - this.arrivalMs / 1000;
      this.npc
        .setTexture('khadok.shaon.throw', 0)
        .setPosition(1880, settings.reducedFx ? 488 : 488 - 568 * (1 - p * p));
      if (this.arrivalMs === 0) {
        this.callbacks.landed?.();
        this.cracks ??= this.scene.add.graphics().setDepth(22);
        this.cracks.lineStyle(2, 0x5b4431, 0.85);
        for (let i = 0; i < 7; i++) {
          const dx = (i - 3) * 24;
          this.cracks
            .lineBetween(1880, 486, 1880 + dx * 0.6, 491)
            .lineBetween(1880 + dx * 0.6, 491, 1880 + dx, 487 + (i % 2) * 8);
        }
        if (!settings.reducedFx) {
          this.scene.cameras.main.shake(280, 0.008);
          this.scene.burst(1880, 480, 0xd9c4a0, 18);
        }
      }
      return;
    }
    this.motion += ms;
    this.trails.clear();
    this.impact.clear();
    if (!settings.reducedFx) {
      for (const p of this.blood) {
        const dt = ms / 1000;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 600 * dt;
        p.life -= ms;
        this.impact.fillStyle(0xa72e30, Math.max(0, p.life / 380)).fillCircle(p.x, p.y, 2.5);
      }
      this.blood = this.blood.filter((p) => p.life > 0);
    } else this.blood = [];
    if (!this.active) return;
    this.model.aim(this.player.x);
    this.model.step(ms, getDifficulty(), chapterPreferences().assisted);
    if (this.model.throwMs > 0) this.npc.setTexture('khadok.shaon.throw', 1);
    else if (this.model.phase === 'warning' && this.model.clock < 700)
      this.npc.setTexture('khadok.shaon.throw', 0);
    else this.npc.setTexture('khadok.stairs.shaon', 0);
    this.npc.setTint(this.model.hitCooldown > 0 ? 0xffb8a0 : 0xfff2df);
    this.npc.setAngle(
      settings.reducedFx
        ? 0
        : this.model.throwMs > 0
          ? -3 * (this.model.throwMs / 280)
          : this.model.phase === 'warning' && this.model.clock < 700
            ? Math.sin((this.model.clock / 700) * Math.PI) * 3
            : 0,
    );
    this.npc.setPosition(
      1880 +
        (settings.reducedFx
          ? 0
          : this.model.hitCooldown > 0
            ? Math.sin(this.model.hitCooldown * 0.07) * 3
            : 0),
      488 +
        (settings.reducedFx
          ? 0
          : this.model.phase === 'warning' && this.model.clock < 700
            ? Math.sin((this.model.clock / 700) * Math.PI) * 2
            : Math.sin(this.motion * 0.0025) * 0.7),
    );
    this.warning.clear();
    if (this.model.phase === 'warning') {
      this.warning.lineStyle(2, 0xf3ac76, 0.8);
      this.warning.strokeEllipse(this.model.aimX, 476, 50, 10);
      this.warning.lineBetween(this.model.aimX - 8, 469, this.model.aimX + 8, 481);
      this.warning.lineBetween(this.model.aimX + 8, 469, this.model.aimX - 8, 481);
    }
    const body = this.player.body;
    for (const shot of [...this.model.projectiles]) {
      if (!settings.reducedFx) {
        this.trails.lineStyle(shot.fish ? 3 : 2, shot.fish ? 0xf2cf86 : 0xc8c0a8, 0.35);
        this.trails.lineBetween(
          shot.x,
          shot.y,
          shot.x - shot.vx * 0.035,
          shot.y - (shot.vy ?? 0) * 0.035,
        );
      }
      if (!this.active) break;
      if (shot.fish) {
        if (
          segmentHitsBox(
            shot.previousX,
            shot.previousY ?? shot.y,
            shot.x,
            shot.y,
            { left: 1830, right: 1930, top: 270, bottom: 488 },
            7,
          )
        ) {
          this.model.projectiles = this.model.projectiles.filter((x) => x.id !== shot.id);
          if (this.model.counter('fish')) {
            for (let i = 0; i < 7; i++)
              this.blood.push({
                x: 1850,
                y: shot.y,
                vx: -35 - i * 13,
                vy: -65 + i * 17,
                life: 380,
              });
            this.counterResult();
          }
        }
        continue;
      }
      if (
        !shot.reflected &&
        segmentHitsBox(shot.previousX, shot.previousY ?? shot.y, shot.x, shot.y, body, 7)
      ) {
        this.model.projectiles = this.model.projectiles.filter((x) => x.id !== shot.id);
        this.callbacks.hurt();
      }
    }
    this.renderShots();
  }
  echo() {
    if (Math.abs(this.player.x - 1880) > 350) return false;
    if (!this.model.echo()) return false;
    this.model.projectiles = this.model.projectiles.filter((p) => p.fish);
    this.callbacks.changed();
    return true;
  }
  private counterResult() {
    this.callbacks.hit();
    this.callbacks.changed();
    if (this.model.phase === 'defeated') {
      this.npc.setTexture('khadok.shaon.throw', 2).setAngle(0).clearTint();
      this.warning.clear();
      this.callbacks.won();
    }
  }
  private renderShots() {
    const ids = new Set(this.model.projectiles.map((x) => x.id));
    for (const [id, art] of this.shots)
      if (!ids.has(id)) {
        art.destroy();
        this.shots.delete(id);
      }
    for (const p of this.model.projectiles) {
      let art = this.shots.get(p.id);
      if (!art) {
        // Fish feedback already plays on input; stones sound once when spawned.
        if (!p.fish) this.callbacks.thrown();
        const stone = this.scene.add
          .ellipse(0, 0, p.fish ? 25 : 19, p.fish ? 12 : 15, p.fish ? 0xf2cf86 : 0xa8a38f)
          .setStrokeStyle(2, 0xf0dfba);
        const seam = this.scene.add.graphics();
        if (p.fish) {
          seam.fillStyle(0xf2cf86).fillTriangle(-11, 0, -21, -8, -21, 8);
          seam.fillStyle(0x253d37).fillCircle(7, -2, 2);
        } else seam.lineStyle(1, 0x625f51).lineBetween(-5, -3, 4, 3);
        art = this.scene.add.container(p.x, p.y, [stone, seam]).setDepth(33);
        this.shots.set(p.id, art);
      }
      art
        .setPosition(p.x, p.y)
        .setAngle(p.fish ? Phaser.Math.RadToDeg(Math.atan2(p.vy ?? 0, p.vx)) : p.x * 0.5);
      if (p.reflected) (art.list[0] as Phaser.GameObjects.Ellipse).setFillStyle(0xa5d4ac);
    }
  }
  cue() {
    if (this.arrivalMs) return th('summitArrival');
    return th(
      this.model.phase === 'warning'
        ? this.model.pattern === 'skip'
          ? 'bossSkipCue'
          : this.model.pattern === 'pair'
            ? 'bossPairCue'
            : 'bossArcCue'
        : 'fishBossFire',
    );
  }
  stop() {
    this.trails.clear();
    this.model.projectiles = [];
    this.renderShots();
    this.warning.clear();
  }
}

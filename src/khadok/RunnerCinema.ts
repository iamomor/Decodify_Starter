import smokeArt from './art/lady-don-smoke.webp';
import { marketMaterials } from './marketMaterials';
import Phaser from 'phaser';
import market from './art/market-chapter-one-hd.webp';
import lobby from './art/lobby-panorama.webp';
import stairs from './art/stairs-wall-v1.webp';
import lift from './art/lift-foyer-v1.webp';
import kitchen from './art/kitchen-v1.webp';
import roof from './art/rooftop-v1.webp';
import saiful from './art/saiful-chapter-one-hd.webp';
import shaon from './art/shaon-arena-v2.webp';
import keeper from './art/keeper-homely-v2.webp';
import ifti from './art/ifti-homely-v2.webp';
import { chapterOneCast } from './castAssets';
import { cinemaShot } from './runnerCamera';
import { t } from './localization';

const places = { market, lobby, stairs, lift, kitchen, roof };
/** Authored animated shots: independent scenery, actors, props and effects.
 * No flattened screenshots, gameplay capture textures, HUD or timed tweens. */
export class RunnerCinema {
  static preload(scene: Phaser.Scene) {
    const pavement = marketMaterials.concrete;
    if (!scene.textures.exists(pavement.key)) scene.load.image(pavement.key, pavement.url);
    if (!scene.textures.exists('cinema.smoke'))
      scene.load.spritesheet('cinema.smoke', smokeArt, { frameWidth: 627, frameHeight: 627 });
    for (const [name, url] of Object.entries(places))
      if (!scene.textures.exists('cinema.' + name)) scene.load.image('cinema.' + name, url);
    if (!scene.textures.exists('cinema.saiful'))
      scene.load.spritesheet('cinema.saiful', saiful, { frameWidth: 320, frameHeight: 640 });
    if (!scene.textures.exists('cinema.shaon'))
      scene.load.spritesheet('cinema.shaon', shaon, { frameWidth: 640, frameHeight: 640 });
    for (const [name, url] of [
      ['keeper', keeper],
      ['ifti', ifti],
    ] as const)
      if (!scene.textures.exists('cinema.' + name))
        scene.load.spritesheet('cinema.' + name, url, { frameWidth: 320, frameHeight: 640 });
  }
  readonly root: Phaser.GameObjects.Container;
  readonly background: Phaser.GameObjects.Image;
  private readonly pavement: Phaser.GameObjects.TileSprite;
  private titleLayout = '';
  readonly actors: Phaser.GameObjects.Sprite[] = [];
  readonly effects: Phaser.GameObjects.Graphics;
  readonly contacts: Phaser.GameObjects.Graphics;
  readonly title: Phaser.GameObjects.Text;
  shot = '';
  constructor(private scene: Phaser.Scene) {
    if (!scene.textures.exists('cinema.metal')) {
      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 512;
      const c = canvas.getContext('2d')!,
        gradient = c.createLinearGradient(0, 0, 128, 0);
      for (const [stop, color] of [
        [0, '#514023'],
        [0.12, '#957548'],
        [0.35, '#ac905c'],
        [0.52, '#d5bb81'],
        [0.75, '#aa8b56'],
        [1, '#604b2a'],
      ] as const)
        gradient.addColorStop(stop, color);
      c.fillStyle = gradient;
      c.fillRect(0, 0, 128, 512);
      c.strokeStyle = '#f9e7b51a';
      for (let x = 1; x < 128; x += 2) {
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x, 512);
        c.stroke();
      }
      scene.textures.addCanvas('cinema.metal', canvas);
    }
    this.background = scene.add.image(0, 0, 'cinema.market');
    this.pavement = scene.add.tileSprite(0, 0, 1, 1, marketMaterials.concrete.key).setOrigin(0);
    this.effects = scene.add.graphics();
    this.contacts = scene.add.graphics();
    for (let i = 0; i < 8; i++)
      this.actors.push(scene.add.sprite(0, 0, chapterOneCast.mimo.key, 0).setOrigin(0.5, 1));
    this.title = scene.add
      .text(0, 0, '', {
        fontFamily: 'Noto Sans Bengali',
        fontSize: '44px',
        color: '#fff0cd',
        align: 'center',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    this.title.setShadow(0, 2, '#14201e', 6, true, true);
    this.root = scene.add
      .container(0, 0, [
        this.background,
        this.pavement,
        this.contacts,
        ...this.actors,
        this.effects,
        this.title,
      ])
      .setDepth(100)
      .setVisible(false);
  }
  setVisible(visible: boolean) {
    this.root.setVisible(visible);
  }
  paint(clock: number, w: number, h: number, reduced: boolean) {
    const editorialClock = clock * 1.5;
    const shot = cinemaShot(editorialClock),
      p = Math.max(0, Math.min(1, (editorialClock - shot.at) / (shot.end - shot.at))),
      ease = p * p * (3 - 2 * p);
    this.shot = shot.id;
    this.root.setVisible(true);
    this.actors.forEach((a) => a.setVisible(false).setAlpha(1).setAngle(0).setFlipX(false));
    this.effects.clear();
    this.contacts.clear();
    this.title.setVisible(false);
    if (shot.place === 'market') {
      this.pavement.setVisible(true).setPosition(0, h * 0.845);
      if (this.pavement.width !== w || this.pavement.height !== Math.ceil(h * 0.16))
        this.pavement.setSize(w, Math.ceil(h * 0.16));
      const travel = reduced ? 0 : ease * w * 0.09;
      const slab = Math.max(w * 0.17, h * 0.19);
      this.pavement.tilePositionX = travel;
      this.contacts
        .fillStyle(0x9b8063, 0.78)
        .fillRect(0, h * 0.845, w, h * 0.16)
        .fillStyle(0x281811, 0.48)
        .fillRect(0, h * 0.845, w, h * 0.012)
        .fillStyle(0xffdfa6, 0.52)
        .fillRect(0, h * 0.857, w, h * 0.005)
        .lineStyle(Math.max(1, h / 480), 0x453422, 0.32);
      for (let x = -travel; x <= w + slab; x += slab)
        this.contacts.lineBetween(x, h * 0.86, x + (x - w / 2) * 0.22, h);
    } else this.pavement.setVisible(false);
    this.background.setTexture('cinema.' + shot.place, '__BASE');
    const ratio =
      Math.max(w / this.background.frame.width, h / this.background.frame.height) *
      (shot.id === 'paw' ? 1.12 : 1.06 + (reduced ? 0 : ease * 0.055));
    this.background
      .setDisplaySize(this.background.frame.width * ratio, this.background.frame.height * ratio)
      .setPosition(w / 2 + (reduced ? 0 : (p - 0.5) * w * 0.055), h / 2)
      .setAlpha(1);
    if (w < h && shot.id === 'fridge')
      // The roast chicken is at 67.5% of the approved kitchen plate's width.
      this.background.setX(
        w * 0.64 - this.background.displayWidth * 0.175 + (reduced ? 0 : ease * w * 0.025),
      );
    const actor = (
      i: number,
      key: string,
      frame: number | string,
      x: number,
      y: number,
      width: number,
      aspect: number,
      contactY = y,
    ) => {
      const pixelWidth = Math.min(w * width * (w < h ? 1.35 : 1), (h * 0.76) / aspect);
      const catActor = key === chapterOneCast.mimo.key || key === 'runner.tuki-side';
      const floor = h * contactY,
        shrink = catActor ? Math.max(0.4, 1 - Math.max(0, floor - h * y) / h) : 1;
      if (key !== 'cinema.metal')
        this.contacts
          .fillStyle(0x17221d, 0.22 * shrink)
          .fillEllipse(w * x, floor, pixelWidth * 0.61 * shrink, pixelWidth * 0.07 * shrink);
      return this.actors[i]
        .setVisible(true)
        .setCrop()
        .setTexture(key, frame)
        .setOrigin(0.5, catActor ? 0.96 : 1)
        .setPosition(w * x, h * y)
        .setDisplaySize(pixelWidth, pixelWidth * aspect);
    };
    const cat = (i: number, x: number, y: number, size = 0.18, friend = false, ground = y) => {
      const moving = !['mother', 'shaon', 'title', 'lift', 'together', 'pounce'].includes(shot.id);
      const air = y < ground - 0.005;
      const step = Math.floor(clock / 95);
      const frame = friend
        ? moving
          ? 1 + (step % 2)
          : 5
        : air
          ? p < 0.5
            ? 6
            : 7
          : moving
            ? 2 + (step % 4)
            : p > 0.55 && p < 0.65
              ? 1
              : 0;
      return actor(
        i,
        friend ? 'runner.tuki-side' : chapterOneCast.mimo.key,
        reduced ? 0 : frame,
        x,
        y,
        size,
        0.625,
        ground,
      );
    };
    const marble = (index: number, left: number, top: number, width: number) => {
      const wall = this.background.texture;
      if (!wall.has('marble')) wall.add('marble', 0, 80, 850, 1370, 150);
      const height = Math.min(h * 0.052, w * width * 0.16);
      this.contacts.fillStyle(0x1f180f, 0.27).fillRect(left * w, top * h, w * width, height * 1.28);
      this.actors[index]
        .setTexture(wall.key, 'marble')
        .setVisible(true)
        .setOrigin(0, 0)
        .setPosition(left * w, top * h)
        .setDisplaySize(w * width, height);
      this.effects
        .fillStyle(0xfff6d6, 0.8)
        .fillRect(left * w, top * h, w * width, Math.max(1, height * 0.14));
    };
    const stone = (x: number, y: number, size: number) => {
      const cx = w * x,
        cy = h * y,
        r = w * size;
      const points = Array.from({ length: 6 }, (_, i) => ({
        x: cx + Math.cos((i * Math.PI) / 3 + p * 4) * r * (i % 2 ? 0.85 : 1),
        y: cy + Math.sin((i * Math.PI) / 3 + p * 4) * r * 0.75,
      }));
      this.effects
        .fillStyle(0x786754)
        .fillPoints(points, true)
        .lineStyle(2, 0xc2b297, 0.8)
        .strokePoints(points, true);
      this.effects
        .fillStyle(0xa0927b)
        .fillTriangle(points[0].x, points[0].y, points[1].x, points[1].y, cx, cy);
    };
    switch (shot.id) {
      case 'paw':
        cat(0, 0.14 + ease * 0.43, 0.89, 0.29);
        this.background.setX(Math.max(w * 0.35, w - this.background.displayWidth / 2));
        break;
      case 'saiful':
        actor(1, 'cinema.saiful', Math.floor(p * 3) % 3, 0.68, 0.92, 0.23, 2);
        cat(0, 0.15 + ease * 0.33, 0.91, 0.22);
        break;
      case 'lobby':
        actor(1, 'cinema.keeper', Math.floor(p * 3), 0.53, 0.9, 0.2, 2);
        actor(2, 'cinema.ifti', p < 0.65 ? 0 : 2, 0.8, 0.91, 0.21, 2);
        cat(3, 0.12 + ease * 0.25, 0.91, 0.2);
        break;
      case 'pounce': {
        marble(4, 0, 0.87, 0.37);
        marble(5, 0.32, 0.7, 0.34);
        marble(6, 0.62, 0.53, 0.38);
        const travel = Phaser.Math.Clamp((p - 0.12) / 0.73, 0, 1);
        const x = 0.18 + travel * 0.61;
        const ground = x < 0.35 ? 0.87 : x < 0.64 ? 0.7 : 0.53;
        const y = 0.87 - travel * 0.34 - 0.82 * travel * (1 - travel);
        const mimo = cat(0, x, y, 0.25, false, ground);
        if (!reduced && (p < 0.12 || (p > 0.85 && p < 0.92))) mimo.setFrame(8);
        break;
      }
      case 'shaon':
        marble(6, 0, 0.88, 1);
        actor(1, 'cinema.shaon', Math.floor(p * 3) % 3, 0.76, 0.89, 0.35, 1);
        cat(0, 0.22, 0.88 - Math.sin(p * Math.PI) * 0.23, 0.22, false, 0.88);
        stone(0.69 - ease * 0.65, 0.68 + ease * 0.16, 0.021);
        break;
      case 'lift': {
        actor(1, 'runner.tanisha', p < 0.4 ? 1 : 0, 0.68, 0.94, 0.19, 2);
        cat(0, 0.34, 0.93, 0.18);
        const open = Math.abs(2 * p - 1);
        for (const [i, side] of [
          [6, -1],
          [7, 1],
        ] as const)
          actor(
            i,
            'cinema.metal',
            '__BASE',
            0.5 + side * (0.25 + open * 0.5),
            1,
            0.5,
            h / (w * 0.5),
          ).setDisplaySize(w * 0.5, h);
        break;
      }
      case 'fridge':
        cat(0, 0.12 + ease * 0.47, 0.92, 0.26);
        this.effects
          .fillStyle(0xffe8ac, 0.15 + 0.15 * p)
          .fillTriangle(w * 0.72, h * 0.3, w * 0.3, h * 0.92, w * 0.95, h * 0.92);
        break;
      case 'mother':
        actor(1, 'boli.lady.v2', 1, 0.67, 0.91, 0.38, 1);
        cat(0, 0.2, 0.93, 0.19);
        this.effects.fillStyle(0x141815, 0.16).fillRect(0, 0, w, h);
        break;
      case 'rescue':
        actor(3, 'cinema.smoke', p < 0.35 ? 1 : 2, 0.77, 0.91, 0.32, 1);
        cat(0, 0.2 + ease * 0.4, 0.92 - Math.sin(p * Math.PI) * 0.055, 0.2);
        cat(1, 0.07 + ease * 0.38, 0.92 - Math.sin(p * Math.PI) * 0.04, 0.19, true);
        for (let i = 0; i < 5; i++)
          this.effects
            .fillStyle(0xd4dfd1, (1 - p) * 0.18)
            .fillCircle(
              w * (0.72 + (i % 3) * 0.035 - p * 0.035),
              h * (0.55 + Math.floor(i / 3) * 0.055 - p * 0.04),
              h * (0.022 + p * 0.03),
            );
        break;
      case 'together':
        cat(0, 0.7, 0.91, 0.25).setFlipX(true);
        cat(1, 0.26 + ease * 0.03, 0.91, 0.22, true);
        break;
      case 'pursuit':
        actor(
          1,
          'runner.lady-run',
          Math.floor(clock / 90) % 4,
          0.77 - ease * 0.14,
          0.91,
          0.35,
          1.3333,
        );
        cat(0, 0.31 - ease * 0.19, 0.91, 0.17).setFlipX(true);
        cat(2, 0.48 - ease * 0.18, 0.9, 0.16, true).setFlipX(true);
        break;
      case 'title':
        cat(0, 0.61, 0.9, 0.2);
        cat(1, 0.35, 0.9, 0.18, true);
        this.effects.fillStyle(0x102923, 0.65).fillRect(0, 0, w, h);
        this.showTitle(t('partOneComplete'), w, h, true);
        break;
    }
    if (shot.id !== 'title') {
      this.effects.fillStyle(0x0a2020, 0.06).fillRect(0, 0, w, h);
      // Step 4: single caption system (RunnerScene bottom caption only);
      // beat titles removed so two texts never compete. Keys kept unused.
      if (!reduced)
        for (let i = 0; i < 24; i++) {
          const x = (i * 193 + Math.floor(clock / 90) * 29) % Math.max(1, w),
            y = (i * 317) % Math.max(1, h);
          this.effects.fillStyle(0xfff2cf, 0.035).fillRect(x, y, 1, 1);
        }
    }
    // Restrained editorial framing; a shutter cut replaces any flashing white frame.
    const bar = h * (w < h ? 0.055 : 0.075);
    this.effects
      .fillStyle(0x07130f, 1)
      .fillRect(0, 0, w, bar)
      .fillRect(0, h - bar, w, bar);
    if (!reduced && p < 0.055)
      this.effects.fillStyle(0x06130f, (1 - p / 0.055) * 0.45).fillRect(0, 0, w, h);
  }
  private showTitle(text: string, w: number, h: number, final: boolean) {
    this.title.setVisible(true);
    const layout = [text, w, h, final].join('|');
    if (layout === this.titleLayout) return;
    this.titleLayout = layout;
    const size = final ? Math.min(w * 0.052, h * 0.09) : Math.min(w * 0.042, h * 0.052);
    this.title
      .setText(text)
      .setPosition(w / 2, h * (final ? 0.45 : 0.23))
      .setStroke('#14201e', Math.max(2, size * 0.12))
      .setFontSize(Math.max(15, Math.round(size)))
      .setWordWrapWidth(w * 0.8);
  }
}

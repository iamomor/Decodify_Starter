import Phaser from 'phaser';
import { th } from './localization';
/** Safe rooftop staging: a rest spot, a quiet lookout and a clear onward path.
 * All decorations are non-colliding and use the existing approved roof plate. */
export class RooftopRest {
  readonly root: Phaser.GameObjects.Container;
  private ink: Phaser.GameObjects.Graphics;
  private title: Phaser.GameObjects.Text;
  private exit: Phaser.GameObjects.Text;
  constructor(scene: Phaser.Scene) {
    this.ink = scene.add.graphics();
    const style = {
      fontFamily: 'Noto Sans Bengali',
      fontSize: '48px',
      color: '#fff2d8',
      backgroundColor: '#17352eea',
      padding: { x: 36, y: 24 },
    };
    this.title = scene.add
      .text(420, 355, '', style)
      .setOrigin(0.5)
      .setScale(1 / 3);
    this.exit = scene.add
      .text(1080, 345, '', style)
      .setOrigin(0.5)
      .setScale(1 / 3);
    this.root = scene.add
      .container(0, 0, [this.ink, this.title, this.exit])
      .setDepth(18)
      .setVisible(false);
  }
  paint(visible: boolean, time: number, reduced: boolean, dancing: boolean) {
    this.root.setVisible(visible);
    if (!visible) return;
    this.title.setText(th('roofRestSpot'));
    this.exit.setText(th('roofOnwardSign'));
    const g = this.ink.clear();
    // Warm patterned resting mat, visually grounded on the authored terrace.
    g.fillStyle(0x674734, 0.45).fillEllipse(440, 461, 230, 19);
    g.fillStyle(0x8e583d, 0.6).fillPoints(
      [
        { x: 335, y: 429 },
        { x: 520, y: 429 },
        { x: 555, y: 455 },
        { x: 310, y: 455 },
      ],
      true,
    );
    g.lineStyle(2, 0xe4bd7b, 0.7).lineBetween(333, 436, 530, 436).lineBetween(322, 448, 545, 448);
    for (let i = 0; i < 12; i++)
      g.lineStyle(1, 0xf0d6a4, 0.55).lineBetween(337 + i * 16, 432, 325 + i * 18, 452);
    // Paw-print wayfinding belongs to the rooftop, separate from runner lanes.
    for (let i = 0; i < 7; i++) {
      const x = 710 + i * 48,
        y = 443 + (i % 2 ? 4 : -3);
      g.fillStyle(0xd9bd80, 0.65).fillEllipse(x, y, 9, 6);
      for (let toe = 0; toe < 3; toe++) g.fillCircle(x - 4 + toe * 4, y - 6, 1.6);
    }
    g.lineStyle(2, 0xe7c68c, 0.9).lineBetween(1080, 368, 1080, 414);
    g.fillStyle(0xf1cf8f, 0.9).fillTriangle(1080, 369, 1100, 376, 1080, 383);
    if (!reduced)
      for (let i = 0; i < 9; i++) {
        const glow = 0.18 + 0.18 * Math.sin(time / 1300 + i);
        g.fillStyle(0xffd994, glow).fillCircle(135 + i * 122, 130 + Math.sin(i) * 22, 2);
      }
    if (dancing) g.lineStyle(2, 0xffdb91, 0.65).strokeEllipse(428, 447, 126, 17);
  }
}

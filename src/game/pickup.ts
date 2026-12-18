import { WEAPONS, type WeaponId } from './constants';
import { pixelCircle, pixelEllipse, px } from './art';
import { drawHeart, drawPixelText } from './font';
import type { World } from './world';

export type PickupKind = 'weapon' | 'life';

export class Pickup {
  kind: PickupKind;
  weapon?: WeaponId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age = 0;
  life = 14;
  grounded = false;
  bounces = 0;
  alive = true;

  constructor(kind: PickupKind, x: number, y: number, weapon?: WeaponId, vx = 0, vy = -70) {
    this.kind = kind;
    this.x = x;
    this.y = y;
    this.weapon = weapon;
    this.vx = vx;
    this.vy = vy;
  }

  update(dt: number, game: World): void {
    this.age += dt;
    this.life -= dt;
    if (this.life <= 0) {
      this.alive = false;
      return;
    }
    if (this.x < game.camera.x - 30) this.alive = false;
    if (!this.grounded) {
      const prevBottom = this.y + 7;
      this.vy += 520 * dt;
      this.x += this.vx * dt;
      const nextBottom = prevBottom + this.vy * dt;
      const landing = game.findLanding(prevBottom, nextBottom, this.x, true);
      if (landing) {
        this.y = landing.y - 7;
        if (this.vy > 150 && this.bounces < 1) {
          this.vy = -this.vy * 0.32;
          this.bounces += 1;
          this.vx *= 0.5;
        } else {
          this.vy = 0;
          this.vx = 0;
          this.grounded = true;
        }
      } else {
        this.y += this.vy * dt;
        if (this.y > game.camera.y + 260) this.alive = false;
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    if (!this.alive) return;
    if (this.life < 4 && Math.floor(this.age * 14) % 2 === 0) return;
    const bob = this.grounded ? Math.round(Math.sin(this.age * 5) * 1) : 0;
    const x = this.x;
    const y = this.y + bob;
    const color = this.kind === 'life' ? '#ffd166' : WEAPONS[this.weapon ?? 'N'].color;

    if (this.grounded) {
      pixelEllipse(ctx, x, y + 9, 9, 2, '#05090a', 0.35);
    }
    pixelCircle(ctx, x, y, 12, color, 0.07 + 0.03 * Math.sin(this.age * 6));
    px(ctx, x - 8, y - 8, 16, 16, '#0a0d13');
    px(ctx, x - 7, y - 7, 14, 14, '#252b39');
    px(ctx, x - 7, y - 7, 14, 2, '#646f86', 0.75);
    px(ctx, x - 7, y + 5, 14, 2, '#11151d');
    px(ctx, x - 8, y - 8, 2, 4, color);
    px(ctx, x + 6, y - 8, 2, 4, color);
    if (this.kind === 'life') {
      drawHeart(ctx, x - 4, y - 4, '#ffd166', 1, '#3a260c');
    } else {
      drawPixelText(ctx, this.weapon ?? 'N', x, y - 4, color, { align: 'center', shadow: '#0b0d12' });
    }
    // little sparkle ticks
    const blink = (this.age * 4) % 1;
    if (blink > 0.6) {
      px(ctx, x - 11, y - 12, 2, 1, '#fff5d2', 0.7);
      px(ctx, x + 9, y + 8, 1, 2, '#fff5d2', 0.5);
    }
  }
}

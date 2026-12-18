import { GROUND_Y, VIEW_H, VIEW_W, PLAYER_COLORS } from './constants';
import { drawGun, drawShadow, drawSprite, pixelCircle, pixelLine, px, type SpriteLibrary } from './art';
import { drawBackdrop, drawFlatGround } from './scenery';
import type { Backdrop, ThemeId } from './types';

/**
 * Animated attract-mode scene behind the HTML title / ending overlays.
 * The heroes run in place while the camera and parallax layers keep moving.
 */
export class TitleScene {
  readonly mode: 'title' | 'victory';
  private time = 0;

  constructor(mode: 'title' | 'victory') {
    this.mode = mode;
  }

  update(dt: number): void {
    this.time += dt;
  }

  draw(
    ctx: CanvasRenderingContext2D,
    sprites: SpriteLibrary,
    backdrops: Record<ThemeId, Backdrop>,
  ): void {
    ctx.imageSmoothingEnabled = false;
    const theme: ThemeId = this.mode === 'title' ? 'jungle' : 'dawn';
    const camX = (this.mode === 'title' ? 280 : 420) + this.time * (this.mode === 'title' ? 11 : 5);
    drawBackdrop(ctx, backdrops[theme], camX, this.time);
    ctx.save();
    ctx.translate(-Math.round(camX), 0);
    drawFlatGround(ctx, 'jungle', camX, this.time);

    const screenPositions = this.mode === 'title' ? [112, 148] : [96, 126];
    for (let i = 0; i < 2; i++) {
      const hero = sprites.heroes[i];
      const palette = PLAYER_COLORS[i];
      const screenX = screenPositions[i];
      const x = camX + screenX;
      const y = GROUND_Y;
      const phase = this.time * 11 + i * 1.7;
      const sprite =
        this.mode === 'title'
          ? hero.run[Math.floor(phase) % hero.run.length]
          : hero.stand;
      drawShadow(ctx, x, y + 1, 12, 0.3);
      const tailBaseX = x - 4;
      const tailBaseY = y - 21;
      const flutter = Math.sin(this.time * (this.mode === 'title' ? 13 : 4) + i) * 2;
      pixelLine(ctx, tailBaseX, tailBaseY, tailBaseX - 8, tailBaseY + 2 + flutter, palette.accentDark);
      pixelLine(ctx, tailBaseX, tailBaseY + 1, tailBaseX - 6, tailBaseY + 5 - flutter, palette.accent);
      px(ctx, tailBaseX - 8, tailBaseY + 2 + flutter, 2, 2, palette.accent);
      drawSprite(ctx, sprite, x - 8, y - 24);

      const aim = i === 0 ? -0.28 : -0.08;
      const shoulderX = x + 2;
      const shoulderY = y - 14;
      drawGun(ctx, hero.gun, shoulderX, shoulderY, aim);
      if (this.mode === 'title') {
        const cycle = ((this.time + i * 0.37) % 0.9) / 0.9;
        if (cycle < 0.13) {
          const mx = shoulderX + Math.cos(aim) * 11;
          const my = shoulderY + Math.sin(aim) * 11;
          pixelCircle(ctx, mx, my, 3.5, '#ffb347', 0.7);
          pixelCircle(ctx, mx, my, 1.6, '#fff7d1', 0.95);
          pixelLine(ctx, mx, my, mx + Math.cos(aim) * 7, my + Math.sin(aim) * 7, '#fff3bd', 0.8);
        }
      }
    }
    ctx.restore();

    // Subtle dark vignette so the HTML overlay text always reads cleanly.
    const gradient = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    gradient.addColorStop(0, 'rgba(3, 6, 6, 0.12)');
    gradient.addColorStop(0.62, 'rgba(3, 6, 6, 0)');
    gradient.addColorStop(1, 'rgba(3, 6, 6, 0.32)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
}

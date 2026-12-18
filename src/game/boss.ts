import type { DifficultySpec } from './constants';
import { TAU, distanceSq } from './util';
import { drawShadow, pixelCircle, pixelEllipse, pixelLine, px } from './art';
import { drawPixelText } from './font';
import type { World } from './world';
import type { BossKind } from './types';

export interface BossHit {
  part: object;
  weak: boolean;
  x: number;
  y: number;
  shield?: boolean;
}

export interface Boss {
  readonly kind: BossKind;
  readonly name: string;
  readonly englishName: string;
  x: number;
  y: number;
  dying: boolean;
  done: boolean;
  introTimer: number;
  lastHitBy: 0 | 1 | null;
  update(dt: number, game: World): void;
  draw(ctx: CanvasRenderingContext2D, game: World): void;
  hitTest(x: number, y: number): BossHit | null;
  /** True when a shot at this point is on course to reach an exposed weak point. */
  wouldHitWeak(x: number, y: number, vx: number, vy: number, maxDistance: number): boolean;
  applyDamage(game: World, damage: number, owner: 0 | 1 | null, hit: BossHit | null): void;
  splashDamage(game: World, x: number, y: number, radius: number, damage: number, owner: 0 | 1 | null): boolean;
  getHealthFraction(): number;
  getContactBox(): { x: number; y: number; w: number; h: number };
}

function bossBeam(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thickness: number,
  outline: string,
  body: string,
  light: string,
): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const length = Math.hypot(dx, dy) || 1;
  const nx = -dy / length;
  const ny = dx / length;
  for (let o = thickness; o >= -thickness; o--) {
    let color = outline;
    if (o === 0) color = light;
    else if (Math.abs(o) <= Math.floor(thickness / 2)) color = body;
    pixelLine(ctx, x0 + nx * o, y0 + ny * o, x1 + nx * o, y1 + ny * o, color);
  }
}

function inCircle(x: number, y: number, cx: number, cy: number, r: number): boolean {
  return (x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r;
}

function rayHitsCircle(
  x: number,
  y: number,
  vx: number,
  vy: number,
  maxDistance: number,
  cx: number,
  cy: number,
  r: number,
): boolean {
  const length = Math.hypot(vx, vy);
  if (length < 0.0001) return inCircle(x, y, cx, cy, r);
  const ux = vx / length;
  const uy = vy / length;
  const ox = x - cx;
  const oy = y - cy;
  const projection = -(ox * ux + oy * uy);
  const t = Math.max(0, Math.min(maxDistance, projection));
  const px = x + ux * t;
  const py = y + uy * t;
  return inCircle(px, py, cx, cy, r);
}

abstract class BossBase implements Boss {
  abstract readonly kind: BossKind;
  abstract readonly name: string;
  abstract readonly englishName: string;
  x: number;
  y: number;
  dying = false;
  done = false;
  introTimer = 1.9;
  lastHitBy: 0 | 1 | null = null;
  hitFlash = 0;
  protected deathTimer = 0;
  protected deathDuration = 2.6;
  protected explosionTimer = 0;
  protected armorPart: object = {};
  protected corePart: object = {};

  constructor(x: number, y: number) {
    this.x = x;
    this.y = y;
  }

  abstract hitTest(x: number, y: number): BossHit | null;
  abstract wouldHitWeak(x: number, y: number, vx: number, vy: number, maxDistance: number): boolean;
  abstract applyDamage(game: World, damage: number, owner: 0 | 1 | null, hit: BossHit | null): void;
  abstract splashDamage(game: World, x: number, y: number, radius: number, damage: number, owner: 0 | 1 | null): boolean;
  abstract getHealthFraction(): number;
  abstract getContactBox(): { x: number; y: number; w: number; h: number };
  protected abstract think(dt: number, game: World): void;
  protected abstract deathBox(): { x: number; y: number; w: number; h: number };
  abstract draw(ctx: CanvasRenderingContext2D, game: World): void;

  protected startDying(game: World): void {
    if (this.dying) return;
    this.dying = true;
    this.deathTimer = this.deathDuration;
    this.explosionTimer = 0;
    game.onBossDefeated(this);
  }

  update(dt: number, game: World): void {
    this.hitFlash = Math.max(0, this.hitFlash - dt);
    if (this.introTimer > 0) this.introTimer = Math.max(0, this.introTimer - dt);
    if (this.dying) {
      this.updateDeath(dt, game);
      return;
    }
    if (this.introTimer > 0) return;
    this.think(dt, game);
  }

  protected updateDeath(dt: number, game: World): void {
    this.deathTimer -= dt;
    this.explosionTimer -= dt;
    if (this.explosionTimer <= 0) {
      this.explosionTimer = 0.11 + Math.random() * 0.08;
      const box = this.deathBox();
      const ex = box.x + Math.random() * box.w;
      const ey = box.y + Math.random() * box.h;
      game.particles.explode(ex, ey, 1.1 + Math.random() * 0.8);
      game.addShake(4 + Math.random() * 4, 0.14);
      if (Math.random() < 0.5) game.audio.playSfx('explosion');
    }
    if (this.deathTimer <= 0 && !this.done) {
      this.done = true;
      const box = this.deathBox();
      game.particles.bigExplosion(box.x + box.w / 2, box.y + box.h / 2);
      game.audio.playSfx('explosionBig');
      game.addShake(16, 0.55);
      game.flash('#fff1c2', 0.5);
    }
  }

  protected popup(game: World, x: number, y: number, text: string, color: string): void {
    game.particles.addPopup(x, y, text, color);
  }
}

/* ------------------------------------------------------------------ */
/*  Mission 1 boss: IRON WARDEN                                        */
/* ------------------------------------------------------------------ */

export class WardenBoss extends BossBase {
  readonly kind = 'warden' as const;
  readonly name = '铁壁机甲';
  readonly englishName = 'IRON WARDEN';

  private hp: number;
  private maxHp: number;
  private phase = 1;
  private aimA = Math.PI - 0.16;
  private aimB = Math.PI + 0.12;
  private aimCore = Math.PI;
  private cannonTimer = 1.9;
  private fanTimer = 2.6;
  private shellTimer = 4.6;
  private burstLeft = 0;
  private burstTimer = 0;
  private burstSide = 0;
  private muzzleA = 0;
  private muzzleB = 0;
  private muzzleCore = 0;
  private smokeTimer = 0;

  constructor(x: number, y: number, diff: DifficultySpec) {
    super(x, y);
    this.maxHp = Math.round(140 * diff.bossHealth);
    this.hp = this.maxHp;
    this.deathDuration = 2.5;
  }

  getHealthFraction(): number {
    return this.dying ? 0 : Math.max(0, this.hp / this.maxHp);
  }

  getContactBox(): { x: number; y: number; w: number; h: number } {
    return { x: this.x - 58, y: this.y - 150, w: 116, h: 150 };
  }

  protected deathBox(): { x: number; y: number; w: number; h: number } {
    return { x: this.x - 58, y: this.y - 148, w: 116, h: 148 };
  }

  hitTest(x: number, y: number): BossHit | null {
    if (this.dying) return null;
    if (inCircle(x, y, this.x - 28, this.y - 100, 21)) {
      return { part: this.corePart, weak: true, x: this.x - 28, y: this.y - 100 };
    }
    if (x >= this.x - 64 && x <= this.x + 56 && y >= this.y - 156 && y <= this.y) {
      return { part: this.armorPart, weak: false, x, y };
    }
    return null;
  }

  wouldHitWeak(x: number, y: number, vx: number, vy: number, maxDistance: number): boolean {
    if (this.dying) return false;
    return rayHitsCircle(x, y, vx, vy, maxDistance, this.x - 28, this.y - 100, 21);
  }

  applyDamage(game: World, damage: number, owner: 0 | 1 | null, hit: BossHit | null): void {
    if (this.dying || damage <= 0) return;
    if (hit && !hit.weak) return;
    if (hit && hit.part !== this.corePart) return;
    this.lastHitBy = owner;
    this.hp -= damage;
    this.hitFlash = 0.08;
    if (this.phase === 1 && this.hp / this.maxHp <= 0.56) {
      this.phase = 2;
      game.audio.playSfx('bossAlarm');
      game.addShake(10, 0.45);
      game.flash('#ffc27a', 0.16);
      this.cannonTimer = Math.min(this.cannonTimer, 0.9);
      this.fanTimer = Math.min(this.fanTimer, 1.2);
      this.shellTimer = Math.min(this.shellTimer, 1.4);
      this.popup(game, this.x - 28, this.y - 132, 'OVERDRIVE', '#ffb347');
      this.smokeTimer = 0;
    }
    if (this.hp <= 0) {
      this.hp = 0;
      this.startDying(game);
    }
  }

  splashDamage(game: World, x: number, y: number, radius: number, damage: number, owner: 0 | 1 | null): boolean {
    if (this.dying) return false;
    if (distanceSq(x, y, this.x - 28, this.y - 100) <= (radius + 21) * (radius + 21)) {
      this.applyDamage(game, damage, owner, {
        part: this.corePart,
        weak: true,
        x: this.x - 28,
        y: this.y - 100,
      });
      return true;
    }
    return false;
  }

  protected think(dt: number, game: World): void {
    const target = game.nearestPlayer(this.x - 40, this.y - 100);
    const targetCenter = target?.getCenter() ?? null;
    if (targetCenter) {
      this.aimA = Math.atan2(targetCenter.y - (this.y - 126), targetCenter.x - (this.x - 40));
      this.aimB = Math.atan2(targetCenter.y - (this.y - 126), targetCenter.x - (this.x + 26));
      this.aimCore = Math.atan2(targetCenter.y - (this.y - 100), targetCenter.x - (this.x - 28));
    }

    this.cannonTimer -= dt;
    this.fanTimer -= dt;
    this.shellTimer -= dt;
    this.muzzleA = Math.max(0, this.muzzleA - dt);
    this.muzzleB = Math.max(0, this.muzzleB - dt);
    this.muzzleCore = Math.max(0, this.muzzleCore - dt);
    this.smokeTimer -= dt;

    if (this.phase === 2 && this.smokeTimer <= 0) {
      this.smokeTimer = 0.28;
      game.particles.smoke(this.x + 24 + Math.random() * 12, this.y - 110, 4, '#4a423d', 0.7, -26, 0.32);
      game.particles.emberTrail(this.x + 34, this.y - 82, '#ff8a2a');
    }

    if (!targetCenter) return;

    // shoulder cannon bursts
    if (this.burstLeft > 0) {
      this.burstTimer -= dt;
      if (this.burstTimer <= 0) {
        const side = this.burstSide;
        this.burstSide = side === 0 ? 1 : 0;
        const pivotX = this.x + (side === 0 ? -40 : 26);
        const pivotY = this.y - 126;
        const angle = side === 0 ? this.aimA : this.aimB;
        const tipX = pivotX + Math.cos(angle) * 32;
        const tipY = pivotY + Math.sin(angle) * 32;
        game.spawnEnemyBullet({
          x: tipX,
          y: tipY,
          vx: Math.cos(angle) * 145 * game.diff.bossBulletSpeed,
          vy: Math.sin(angle) * 145 * game.diff.bossBulletSpeed,
          kind: 'bullet',
          color: '#ff8a3a',
          core: '#fff0b8',
        });
        this.burstLeft -= 1;
        this.burstTimer = 0.13;
        if (side === 0) this.muzzleA = 0.09;
        else this.muzzleB = 0.09;
        game.audio.playSfx('enemyShoot');
      }
    } else if (this.cannonTimer <= 0) {
      this.burstLeft = this.phase === 2 ? 5 : 3;
      this.burstTimer = 0;
      this.burstSide = 0;
      this.cannonTimer =
        (this.phase === 2 ? 1.75 : 2.35) * game.diff.bossInterval * (0.9 + Math.random() * 0.22);
    }

    // core fan
    if (this.fanTimer <= 0) {
      const count = this.phase === 2 ? 5 : 3;
      const half = (count - 1) / 2;
      for (let i = -half; i <= half; i++) {
        const angle = this.aimCore + i * 0.17;
        game.spawnEnemyBullet({
          x: this.x - 28 + Math.cos(angle) * 16,
          y: this.y - 100 + Math.sin(angle) * 16,
          vx: Math.cos(angle) * 108 * game.diff.bossBulletSpeed,
          vy: Math.sin(angle) * 108 * game.diff.bossBulletSpeed,
          kind: 'orb',
          radius: 3.4,
          color: '#ff6a4a',
          core: '#fff0c2',
        });
      }
      this.muzzleCore = 0.15;
      this.fanTimer =
        (this.phase === 2 ? 2.4 : 3.1) * game.diff.bossInterval * (0.9 + Math.random() * 0.22);
      game.audio.playSfx('enemyShoot');
      game.addShake(2, 0.08);
    }

    // phase-two mortar pods
    if (this.phase === 2 && this.shellTimer <= 0) {
      const players = game.players.filter((p) => p.alive).map((p) => p.getCenter());
      for (let i = 0; i < 2; i++) {
        const aim = players[i % Math.max(1, players.length)] ?? targetCenter;
        const flight = 1.0 + Math.random() * 0.2;
        const startX = this.x + (i === 0 ? 12 : 38);
        const startY = this.y - 146;
        const dx = aim.x + (i === 0 ? -16 : 16) - startX;
        const dy = aim.y - 8 - startY;
        const g = 380;
        const vx = dx / flight;
        const vy = (dy - 0.5 * g * flight * flight) / flight;
        game.spawnEnemyBullet({
          x: startX,
          y: startY,
          vx,
          vy,
          kind: 'shell',
          gravity: g,
          life: flight + 0.8,
          splash: 26,
          radius: 4.8,
          color: '#ff7a3a',
        });
      }
      this.shellTimer = 5.2 * game.diff.bossInterval * (0.9 + Math.random() * 0.2);
      game.audio.playSfx('enemyShoot');
    }
  }

  draw(ctx: CanvasRenderingContext2D, game: World): void {
    const x = this.x;
    const y = this.y;
    const t = game.time;
    const sway = Math.round(Math.sin(t * 1.5) * 1);
    const hot = this.phase === 2 ? 1 : 0;
    const pulse = 0.5 + 0.5 * Math.sin(t * (this.phase === 2 ? 8 : 4.5));
    const outline = '#0a0c12';
    const dark = '#1b202b';
    const body = '#2e3544';
    const light = '#465066';
    const hi = '#748096';
    const rust = '#693b2a';

    // legs
    this.drawLeg(ctx, x - 38, y);
    this.drawLeg(ctx, x + 32, y);

    const ty = y - 142 + sway;

    // pelvis and waist
    px(ctx, x - 46, y - 68, 92, 16, dark);
    px(ctx, x - 42, y - 68, 84, 4, body);
    px(ctx, x - 30, y - 58, 60, 8, outline);
    for (let i = 0; i < 8; i++) {
      px(ctx, x - 40 + i * 10, y - 61, 5, 3, i % 2 === 0 ? '#c9932f' : '#1b1a16', 0.75);
    }

    // back shoulder housing
    px(ctx, x - 64, ty + 8, 38, 32, dark);
    px(ctx, x - 62, ty + 10, 34, 6, body);
    px(ctx, x - 60, ty + 12, 12, 22, light, 0.5);
    // main torso
    px(ctx, x - 54, ty, 108, 86, outline);
    px(ctx, x - 51, ty + 3, 102, 80, body);
    px(ctx, x - 48, ty + 5, 96, 7, light);
    px(ctx, x - 48, ty + 5, 62, 2, hi, 0.55);
    px(ctx, x + 30, ty + 10, 18, 68, dark);
    px(ctx, x + 35, ty + 14, 10, 56, light, 0.35);
    // layered front armor plates
    px(ctx, x - 55, ty + 22, 34, 52, light, 0.55);
    px(ctx, x - 51, ty + 26, 28, 12, body);
    px(ctx, x - 47, ty + 48, 22, 22, dark);
    px(ctx, x - 43, ty + 52, 14, 3, rust, 0.8);
    px(ctx, x - 43, ty + 60, 14, 3, rust, 0.7);
    // lower chest plates
    px(ctx, x - 38, ty + 70, 66, 10, light, 0.55);
    px(ctx, x - 34, ty + 72, 58, 2, hi, 0.5);
    px(ctx, x + 18, ty + 44, 26, 24, dark);
    px(ctx, x + 22, ty + 48, 18, 4, '#161b24');
    for (let i = 0; i < 3; i++) {
      px(ctx, x + 24, ty + 56 + i * 6, 14, 2, '#ff8a2a', 0.5 + pulse * 0.35);
    }
    // rivets
    for (let i = 0; i < 7; i++) {
      px(ctx, x - 46 + i * 14, ty + 83, 2, 2, '#7c889d', 0.65);
    }
    px(ctx, x + 14, ty + 18, 2, 2, hi, 0.6);
    px(ctx, x + 14, ty + 30, 2, 2, hi, 0.6);
    // hazard stripe and decal
    for (let i = 0; i < 6; i++) {
      px(ctx, x - 28 + i * 8, ty + 72, 4, 4, i % 2 === 0 ? '#f0b33d' : '#262116', 0.8);
    }
    drawPixelText(ctx, 'W-01', x + 22, ty + 28, '#9aa7ba', { alpha: 0.42, shadow: '#11141b' });
    // vent grille on back
    for (let i = 0; i < 4; i++) {
      px(ctx, x + 36, ty + 62 + i * 5, 10, 2, '#0e1118');
    }

    // head / sensor dome
    px(ctx, x - 36, ty - 14, 46, 20, outline);
    px(ctx, x - 33, ty - 11, 40, 16, light);
    px(ctx, x - 30, ty - 9, 34, 4, hi, 0.6);
    px(ctx, x - 34, ty - 2, 28, 6, '#0b0e14');
    for (let i = 0; i < 3; i++) {
      px(ctx, x - 31 + i * 8, ty, 5, 2, '#ff5a3a', 0.75 + pulse * 0.25);
    }
    px(ctx, x - 1, ty - 10, 6, 12, dark);
    px(ctx, x + 2, ty - 16, 2, 8, rust);
    // top pods
    px(ctx, x + 16, ty - 6, 38, 12, dark);
    for (let i = 0; i < 3; i++) {
      px(ctx, x + 20 + i * 10, ty - 4, 6, 7, outline);
      px(ctx, x + 22 + i * 10, ty - 3, 2, 4, '#ff8a2a', 0.55 + pulse * 0.35);
    }
    px(ctx, x + 16, ty - 6, 38, 2, hi, 0.45);

    // chest core housing
    const cx = x - 28;
    const cy = y - 100 + sway;
    pixelCircle(ctx, cx, cy, 31 + pulse * 2, '#ff7a2a', 0.08 + hot * 0.06);
    pixelCircle(ctx, cx, cy, 26, outline);
    pixelCircle(ctx, cx, cy, 23, light);
    pixelCircle(ctx, cx, cy, 20, dark);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.3;
      px(ctx, cx + Math.cos(a) * 21, cy + Math.sin(a) * 21, 2, 2, hi);
    }
    // shutters partially framing the core
    px(ctx, cx - 25, cy - 5, 8, 10, dark);
    px(ctx, cx + 17, cy - 5, 8, 10, dark);
    px(ctx, cx - 5, cy - 27, 10, 8, dark);
    px(ctx, cx - 5, cy + 19, 10, 8, dark);
    const coreR = 15 + pulse * (this.phase === 2 ? 2.2 : 0.8);
    pixelCircle(ctx, cx, cy, coreR + 3, '#8a2414');
    pixelCircle(ctx, cx, cy, coreR, '#e84822');
    pixelCircle(ctx, cx, cy, coreR - 4, '#ff8a2a');
    pixelCircle(ctx, cx, cy, coreR - 8, '#ffbe52');
    pixelCircle(ctx, cx, cy, coreR - 11, '#fff1aa', 0.95);
    pixelCircle(ctx, cx - 4, cy - 4, 3, '#ffffff', 0.7);
    if (this.hitFlash > 0) {
      pixelCircle(ctx, cx, cy, 27, '#ffffff', Math.min(0.55, this.hitFlash * 7));
    }

    // shoulder cannons
    const pivA = { x: x - 40, y: y - 126 + sway };
    const pivB = { x: x + 26, y: y - 126 + sway };
    pixelCircle(ctx, pivA.x, pivA.y, 11, outline);
    pixelCircle(ctx, pivA.x, pivA.y, 9, light);
    pixelCircle(ctx, pivA.x, pivA.y, 5, dark);
    pixelCircle(ctx, pivB.x, pivB.y, 11, outline);
    pixelCircle(ctx, pivB.x, pivB.y, 9, light);
    pixelCircle(ctx, pivB.x, pivB.y, 5, dark);
    const tipAX = pivA.x + Math.cos(this.aimA) * 34;
    const tipAY = pivA.y + Math.sin(this.aimA) * 34;
    const tipBX = pivB.x + Math.cos(this.aimB) * 34;
    const tipBY = pivB.y + Math.sin(this.aimB) * 34;
    bossBeam(ctx, pivA.x, pivA.y, tipAX, tipAY, 4, outline, light, hi);
    bossBeam(ctx, pivB.x, pivB.y, tipBX, tipBY, 4, outline, light, hi);
    // muzzle glows
    if (this.muzzleA > 0) {
      pixelCircle(ctx, tipAX + Math.cos(this.aimA) * 3, tipAY + Math.sin(this.aimA) * 3, 7, '#ffb347', 0.65);
      pixelCircle(ctx, tipAX, tipAY, 3.5, '#fff3bd', 0.95);
      pixelLine(ctx, tipAX, tipAY, tipAX + Math.cos(this.aimA) * 14, tipAY + Math.sin(this.aimA) * 14, '#fff3bd', 0.8);
    }
    if (this.muzzleB > 0) {
      pixelCircle(ctx, tipBX + Math.cos(this.aimB) * 3, tipBY + Math.sin(this.aimB) * 3, 7, '#ffb347', 0.65);
      pixelCircle(ctx, tipBX, tipBY, 3.5, '#fff3bd', 0.95);
      pixelLine(ctx, tipBX, tipBY, tipBX + Math.cos(this.aimB) * 14, tipBY + Math.sin(this.aimB) * 14, '#fff3bd', 0.8);
    }
    if (this.muzzleCore > 0) {
      pixelCircle(ctx, cx, cy, 34, '#ffd166', 0.25);
    }

    // phase-two heat
    if (this.phase === 2) {
      for (let i = 0; i < 3; i++) {
        const hx = x - 20 + i * 22;
        const h = 5 + Math.floor(Math.abs(Math.sin(t * 9 + i)) * 7);
        px(ctx, hx, ty + 68 - h, 3, h, '#ff8a2a', 0.5);
      }
    }

    // frame
    px(ctx, x - 64, ty + 84, 122, 3, outline, 0.6);
    px(ctx, x - 58, ty + 5, 3, 76, hi, 0.35);
  }

  private drawLeg(ctx: CanvasRenderingContext2D, cx: number, y: number): void {
    px(ctx, cx - 18, y - 64, 36, 64, '#0c0f16');
    px(ctx, cx - 15, y - 61, 30, 58, '#232a38');
    px(ctx, cx - 13, y - 58, 10, 40, '#3d4659', 0.8);
    px(ctx, cx - 2, y - 58, 4, 44, '#121721', 0.85);
    px(ctx, cx - 20, y - 40, 40, 16, '#1b212d');
    px(ctx, cx - 17, y - 38, 34, 5, '#4d586c', 0.65);
    px(ctx, cx + 6, y - 35, 8, 8, '#0e121a');
    px(ctx, cx + 8, y - 33, 4, 4, '#ff8a2a', 0.75);
    px(ctx, cx - 20, y - 10, 44, 10, '#11151d');
    px(ctx, cx - 24, y - 6, 8, 6, '#2b3140');
    px(ctx, cx + 14, y - 6, 8, 6, '#2b3140');
    px(ctx, cx - 13, y - 8, 26, 6, '#343c4c');
    for (let i = 0; i < 3; i++) {
      px(ctx, cx - 10 + i * 8, y - 56, 2, 2, '#78859c', 0.7);
    }
    px(ctx, cx - 6, y - 2, 12, 2, '#07090d');
  }
}

/* ------------------------------------------------------------------ */
/*  Mission 2 boss: THE CRUCIBLE                                       */
/* ------------------------------------------------------------------ */

interface NodeState {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  part: object;
  fireTimer: number;
  burstLeft: number;
  burstTimer: number;
}

export class CrucibleBoss extends BossBase {
  readonly kind = 'crucible' as const;
  readonly name = '熔炉核心';
  readonly englishName = 'THE CRUCIBLE';

  private coreHp: number;
  private maxCoreHp: number;
  private nodes: NodeState[] = [];
  private shieldPart: object = {};
  private shieldDown = false;
  private phase = 0;
  private coreX: number;
  private coreY: number;
  private coreFanTimer = 2.4;
  private ringTimer = 1.6;
  private ringOffset = 0;
  private minionTimer = 7;
  private coreMuzzle = 0;
  private lastHitNode = -1;
  private nodeSmokeTimer = 0;

  constructor(x: number, y: number, diff: DifficultySpec) {
    super(x, y);
    this.coreX = x;
    this.coreY = y - 84;
    this.maxCoreHp = Math.round(120 * diff.bossHealth);
    this.coreHp = this.maxCoreHp;
    this.deathDuration = 2.8;
    const nodeHp = Math.max(10, Math.round(20 * diff.bossHealth));
    const offsets = [
      { dx: -52, dy: -120 },
      { dx: -64, dy: -86 },
      { dx: -52, dy: -52 },
    ];
    this.nodes = offsets.map((o, index) => ({
      x: x + o.dx,
      y: y + o.dy,
      hp: nodeHp,
      maxHp: nodeHp,
      alive: true,
      part: {},
      fireTimer: 0.9 + index * 0.5,
      burstLeft: 0,
      burstTimer: 0,
    }));
  }

  getHealthFraction(): number {
    if (this.dying) return 0;
    let remaining = this.coreHp;
    let total = this.maxCoreHp;
    for (const node of this.nodes) {
      remaining += Math.max(0, node.hp);
      total += node.maxHp;
    }
    return Math.max(0, Math.min(1, remaining / total));
  }

  getContactBox(): { x: number; y: number; w: number; h: number } {
    return { x: this.x - 70, y: this.y - 152, w: 128, h: 152 };
  }

  protected deathBox(): { x: number; y: number; w: number; h: number } {
    return { x: this.x - 72, y: this.y - 150, w: 132, h: 150 };
  }

  hitTest(x: number, y: number): BossHit | null {
    if (this.dying) return null;
    for (let i = 0; i < this.nodes.length; i++) {
      const node = this.nodes[i];
      if (node.alive && inCircle(x, y, node.x, node.y, 13)) {
        return { part: node.part, weak: true, x: node.x, y: node.y };
      }
    }
    if (inCircle(x, y, this.coreX, this.coreY, 26)) {
      if (!this.shieldDown) {
        return { part: this.shieldPart, weak: false, x: this.coreX, y: this.coreY, shield: true };
      }
      return { part: this.corePart, weak: true, x: this.coreX, y: this.coreY };
    }
    if (x >= this.x - 72 && x <= this.x + 56 && y >= this.y - 154 && y <= this.y) {
      return { part: this.armorPart, weak: false, x, y };
    }
    return null;
  }

  wouldHitWeak(x: number, y: number, vx: number, vy: number, maxDistance: number): boolean {
    if (this.dying) return false;
    for (const node of this.nodes) {
      if (node.alive && rayHitsCircle(x, y, vx, vy, maxDistance, node.x, node.y, 13)) return true;
    }
    if (this.shieldDown && rayHitsCircle(x, y, vx, vy, maxDistance, this.coreX, this.coreY, 26)) return true;
    return false;
  }

  applyDamage(game: World, damage: number, owner: 0 | 1 | null, hit: BossHit | null): void {
    if (this.dying || damage <= 0 || !hit || !hit.weak) return;
    this.lastHitBy = owner;
    this.hitFlash = 0.08;

    if (hit.part === this.corePart) {
      if (!this.shieldDown) return;
      this.lastHitNode = -1;
      this.coreHp -= damage;
      if (this.phase === 1 && this.coreHp / this.maxCoreHp <= 0.4) {
        this.phase = 2;
        game.audio.playSfx('bossAlarm');
        game.addShake(11, 0.5);
        game.flash('#ffc07a', 0.2);
        this.coreFanTimer = Math.min(this.coreFanTimer, 0.8);
        this.ringTimer = Math.min(this.ringTimer, 0.7);
        this.minionTimer = Math.min(this.minionTimer, 2);
        this.popup(game, this.coreX, this.coreY - 48, 'CORE OVERLOAD', '#ffb347');
      }
      if (this.coreHp <= 0) {
        this.coreHp = 0;
        this.startDying(game);
      }
      return;
    }

    const nodeIndex = this.nodes.findIndex((node) => node.part === hit.part);
    if (nodeIndex >= 0) {
      const node = this.nodes[nodeIndex];
      if (!node.alive) return;
      this.lastHitNode = nodeIndex;
      node.hp -= damage;
      if (node.hp <= 0) {
        node.hp = 0;
        node.alive = false;
        game.particles.explode(node.x, node.y, 1.2);
        game.audio.playSfx('explosion');
        game.addShake(5, 0.2);
        if (this.nodes.every((n) => !n.alive)) {
          this.shieldDown = true;
          this.phase = Math.max(this.phase, 1);
          this.ringTimer = 1.0;
          this.coreFanTimer = 1.4;
          this.minionTimer = 6;
          game.audio.playSfx('explosionBig');
          game.audio.playSfx('bossAlarm');
          game.addShake(13, 0.55);
          game.flash('#c8f6ff', 0.32);
          this.popup(game, this.coreX, this.coreY - 50, 'SHIELD DOWN', '#bff4ff');
        }
      }
    }
  }

  splashDamage(game: World, x: number, y: number, radius: number, damage: number, owner: 0 | 1 | null): boolean {
    if (this.dying) return false;
    let hitAnything = false;
    for (const node of this.nodes) {
      if (!node.alive) continue;
      if (distanceSq(x, y, node.x, node.y) <= (radius + 13) * (radius + 13)) {
        this.applyDamage(game, damage, owner, { part: node.part, weak: true, x: node.x, y: node.y });
        hitAnything = true;
        if (this.dying) return true;
      }
    }
    if (
      this.shieldDown &&
      distanceSq(x, y, this.coreX, this.coreY) <= (radius + 26) * (radius + 26)
    ) {
      this.applyDamage(game, damage, owner, {
        part: this.corePart,
        weak: true,
        x: this.coreX,
        y: this.coreY,
      });
      hitAnything = true;
    }
    return hitAnything;
  }

  protected think(dt: number, game: World): void {
    const target = game.nearestPlayer(this.x - 20, this.y - 84);
    const center = target?.getCenter() ?? null;
    this.coreMuzzle = Math.max(0, this.coreMuzzle - dt);
    this.nodeSmokeTimer -= dt;

    if (this.nodeSmokeTimer <= 0) {
      this.nodeSmokeTimer = 0.2;
      for (const node of this.nodes) {
        if (!node.alive) {
          game.particles.smoke(node.x + Math.random() * 4 - 2, node.y, 3, '#4a3b36', 0.6, -15, 0.25);
        }
      }
      if (this.shieldDown) {
        game.particles.emberTrail(this.coreX + Math.random() * 20 - 10, this.coreY + 20, '#ff8a2a');
      }
    }

    // shield generator nodes fire bursts while alive
    for (const node of this.nodes) {
      if (!node.alive) continue;
      node.fireTimer -= dt;
      if (node.burstLeft > 0) {
        node.burstTimer -= dt;
        if (node.burstTimer <= 0 && center) {
          const angle = Math.atan2(center.y - node.y, center.x - node.x) + (Math.random() * 2 - 1) * 0.04;
          game.spawnEnemyBullet({
            x: node.x + Math.cos(angle) * 6,
            y: node.y + Math.sin(angle) * 6,
            vx: Math.cos(angle) * 112 * game.diff.bossBulletSpeed,
            vy: Math.sin(angle) * 112 * game.diff.bossBulletSpeed,
            kind: 'bullet',
            color: '#ff9b4a',
            core: '#fff0b8',
          });
          node.burstLeft -= 1;
          node.burstTimer = 0.13;
          game.audio.playSfx('enemyShoot');
        }
      } else if (node.fireTimer <= 0 && center) {
        node.burstLeft = 2;
        node.burstTimer = 0;
        node.fireTimer = 2.5 * game.diff.bossInterval * (0.85 + Math.random() * 0.3);
      }
    }

    // shield energy arcs
    if (!this.shieldDown) return;

    this.ringTimer -= dt;
    this.coreFanTimer -= dt;
    this.minionTimer -= dt;

    if (this.ringTimer <= 0 && center) {
      const count = this.phase === 2 ? 18 : 14;
      this.ringOffset += 0.19;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * TAU + this.ringOffset;
        game.spawnEnemyBullet({
          x: this.coreX + Math.cos(angle) * 22,
          y: this.coreY + Math.sin(angle) * 22,
          vx: Math.cos(angle) * 78 * game.diff.bossBulletSpeed,
          vy: Math.sin(angle) * 78 * game.diff.bossBulletSpeed,
          kind: 'orb',
          radius: 3.2,
          color: '#ff5a86',
          core: '#fff0d0',
        });
      }
      this.ringTimer =
        (this.phase === 2 ? 2.0 : 2.8) * game.diff.bossInterval * (0.92 + Math.random() * 0.16);
      this.coreMuzzle = 0.18;
      game.audio.playSfx('enemyShoot');
      game.addShake(2.5, 0.1);
    }

    if (this.coreFanTimer <= 0 && center) {
      const base = Math.atan2(center.y - this.coreY, center.x - this.coreX);
      for (let i = -1; i <= 1; i++) {
        const angle = base + i * 0.16;
        game.spawnEnemyBullet({
          x: this.coreX + Math.cos(angle) * 24,
          y: this.coreY + Math.sin(angle) * 24,
          vx: Math.cos(angle) * 122 * game.diff.bossBulletSpeed,
          vy: Math.sin(angle) * 122 * game.diff.bossBulletSpeed,
          kind: 'orb',
          radius: 3.5,
          color: '#ff7a3a',
          core: '#fff4c2',
        });
      }
      this.coreFanTimer = 2.3 * game.diff.bossInterval * (0.9 + Math.random() * 0.2);
      this.coreMuzzle = 0.18;
      game.audio.playSfx('enemyShoot');
    }

    if (this.phase === 2 && this.minionTimer <= 0) {
      game.spawnRuntimeEnemy('drone', this.x - 42, 78);
      this.minionTimer = 8.5;
      game.audio.playSfx('warning');
    }
  }

  draw(ctx: CanvasRenderingContext2D, game: World): void {
    const x = this.x;
    const y = this.y;
    const t = game.time;
    const pulse = 0.5 + 0.5 * Math.sin(t * 6);
    const enraged = this.phase === 2;
    const outline = '#080a0f';
    const dark = '#141822';
    const body = '#262c37';
    const light = '#3d4654';
    const hi = '#6f7c8c';
    const glow = this.shieldDown ? '#ff7a2a' : '#5fd0ff';

    // soot / smoke behind the furnace
    for (let i = 0; i < 4; i++) {
      const sy = ((t * 18 + i * 37) % 90) / 90;
      pixelEllipse(ctx, x + 30 + Math.sin(t + i) * 8, y - 150 - sy * 70, 12 + sy * 8, 8 + sy * 5, '#231d25', 0.22 * (1 - sy));
    }

    // pedestal
    drawShadow(ctx, x, y, 150, 0.32);
    px(ctx, x - 64, y - 32, 120, 32, outline);
    px(ctx, x - 60, y - 30, 112, 28, body);
    px(ctx, x - 56, y - 28, 104, 6, light);
    px(ctx, x - 56, y - 28, 62, 2, hi, 0.5);
    for (let i = 0; i < 10; i++) {
      px(ctx, x - 54 + i * 10, y - 18, 6, 6, i % 2 === 0 ? '#f0a12e' : '#171a1f', 0.7);
    }
    px(ctx, x - 64, y - 8, 120, 3, outline, 0.7);

    // left generator rack
    px(ctx, x - 72, y - 146, 40, 118, outline);
    px(ctx, x - 69, y - 143, 34, 112, body);
    px(ctx, x - 66, y - 140, 8, 100, light, 0.55);
    px(ctx, x - 40, y - 140, 5, 100, outline);
    for (let i = 0; i < 4; i++) {
      px(ctx, x - 66, y - 126 + i * 24, 26, 3, dark);
    }
    // right furnace stack
    px(ctx, x + 24, y - 150, 34, 126, outline);
    px(ctx, x + 27, y - 147, 28, 120, dark);
    px(ctx, x + 30, y - 144, 8, 110, body, 0.85);
    px(ctx, x + 43, y - 140, 8, 100, '#0d1118');
    for (let i = 0; i < 4; i++) {
      px(ctx, x + 31, y - 132 + i * 26, 20, 3, light, 0.4);
    }
    // top crown / chimney lips
    px(ctx, x + 20, y - 158, 42, 10, outline);
    px(ctx, x + 23, y - 156, 36, 6, light);
    px(ctx, x - 36, y - 150, 36, 8, dark);
    // furnace window slits
    for (let i = 0; i < 3; i++) {
      const gy = y - 120 + i * 30;
      px(ctx, x + 34, gy, 12, 8, '#1a0f0d');
      px(ctx, x + 35, gy + 1, 10, 5, enraged ? '#ffb347' : '#ff7a2a', 0.7 + pulse * 0.25);
    }
    // hazard markings
    for (let i = 0; i < 5; i++) {
      px(ctx, x - 60 + i * 9, y - 44, 5, 4, i % 2 === 0 ? '#ffcf66' : '#1d1b16', 0.8);
    }

    // giant reactor ring
    pixelCircle(ctx, this.coreX, this.coreY, 50 + pulse * 2, glow, 0.06);
    pixelCircle(ctx, this.coreX, this.coreY, 46, outline);
    pixelCircle(ctx, this.coreX, this.coreY, 43, body);
    pixelCircle(ctx, this.coreX, this.coreY, 38, light);
    pixelCircle(ctx, this.coreX, this.coreY, 34, outline);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      px(ctx, this.coreX + Math.cos(a) * 40, this.coreY + Math.sin(a) * 40, 3, 3, hi, 0.75);
    }
    // core interior
    if (this.shieldDown) {
      pixelCircle(ctx, this.coreX, this.coreY, 32, '#3b130d');
      pixelCircle(ctx, this.coreX, this.coreY, 28, '#8a2b13');
      pixelCircle(ctx, this.coreX, this.coreY, 23 + (enraged ? pulse * 2 : pulse), '#ff5a26');
      pixelCircle(ctx, this.coreX, this.coreY, 18 + pulse * 1.5, '#ffb347');
      pixelCircle(ctx, this.coreX, this.coreY, 13, '#ffe38a');
      pixelCircle(ctx, this.coreX, this.coreY, 7, '#fffbe0', 0.95);
      // rotating vanes
      for (let i = 0; i < 4; i++) {
        const a = t * (enraged ? 1.8 : 0.8) + (i * TAU) / 4;
        const x0 = this.coreX + Math.cos(a) * 26;
        const y0 = this.coreY + Math.sin(a) * 26;
        const x1 = this.coreX + Math.cos(a + 0.7) * 17;
        const y1 = this.coreY + Math.sin(a + 0.7) * 17;
        pixelLine(ctx, x0, y0, x1, y1, '#ffcf66', 0.7);
      }
    } else {
      pixelCircle(ctx, this.coreX, this.coreY, 31, '#0f2231');
      pixelCircle(ctx, this.coreX, this.coreY, 27, '#1f566f');
      pixelCircle(ctx, this.coreX, this.coreY, 21, '#3a9fc4', 0.75);
      pixelCircle(ctx, this.coreX, this.coreY, 14, '#9feaff', 0.6 + pulse * 0.25);
      for (let i = 0; i < 6; i++) {
        const a = -t * 1.2 + (i * TAU) / 6;
        pixelLine(
          ctx,
          this.coreX + Math.cos(a) * 10,
          this.coreY + Math.sin(a) * 10,
          this.coreX + Math.cos(a) * 28,
          this.coreY + Math.sin(a) * 28,
          '#b8f3ff',
          0.55,
        );
      }
    }
    if (this.hitFlash > 0) {
      const fx = this.lastHitNode >= 0 ? this.nodes[this.lastHitNode] : null;
      if (fx && fx.alive) {
        pixelCircle(ctx, fx.x, fx.y, 15, '#ffffff', Math.min(0.6, this.hitFlash * 7));
      } else {
        pixelCircle(ctx, this.coreX, this.coreY, 34, '#ffffff', Math.min(0.45, this.hitFlash * 6));
      }
    }
    if (this.coreMuzzle > 0) {
      pixelCircle(ctx, this.coreX, this.coreY, 56, '#ffd166', 0.22);
    }

    // shield emitters (nodes)
    for (const node of this.nodes) {
      px(ctx, node.x - 15, node.y - 15, 30, 30, outline);
      pixelCircle(ctx, node.x, node.y, 14, dark);
      pixelCircle(ctx, node.x, node.y, 12, light);
      if (node.alive) {
        const nodePulse = 0.5 + 0.5 * Math.sin(t * 5 + node.x * 0.2);
        pixelCircle(ctx, node.x, node.y, 12, '#1b3a48');
        pixelCircle(ctx, node.x, node.y, 9, '#5fd0ff', 0.6 + nodePulse * 0.25);
        pixelCircle(ctx, node.x, node.y, 5, '#d5f7ff', 0.8);
        pixelCircle(ctx, node.x, node.y, 3, '#ffffff', 0.9);
        // mounting clamps
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * TAU + 0.4;
          px(ctx, node.x + Math.cos(a) * 13 - 1, node.y + Math.sin(a) * 13 - 1, 3, 3, hi, 0.8);
        }
      } else {
        pixelCircle(ctx, node.x, node.y, 9, '#0d1117');
        pixelCircle(ctx, node.x, node.y, 5, '#3a2b2a');
        px(ctx, node.x - 8, node.y + 2, 16, 2, '#1b1414');
        if (Math.sin(t * 7 + node.x) > 0.6) {
          px(ctx, node.x - 2, node.y - 2, 4, 4, '#ff8a2a', 0.7);
        }
      }
    }

    // shield energy lines when generators remain
    if (!this.shieldDown) {
      for (const node of this.nodes) {
        if (!node.alive) continue;
        const alpha = 0.25 + 0.18 * Math.sin(t * 7 + node.y);
        pixelLine(ctx, node.x, node.y, this.coreX, this.coreY, '#8fe8ff', alpha);
        pixelLine(ctx, node.x + 2, node.y - 2, this.coreX, this.coreY, '#ffffff', alpha * 0.4);
      }
      pixelCircle(ctx, this.coreX, this.coreY, 49, '#9feaff', 0.14 + pulse * 0.08);
      pixelCircle(ctx, this.coreX, this.coreY, 54, '#5fd0ff', 0.06);
    }

    // face-like sensor eyes
    px(ctx, x - 22, y - 150, 48, 12, dark);
    px(ctx, x - 18, y - 148, 12, 5, '#0b0d12');
    px(ctx, x + 8, y - 148, 12, 5, '#0b0d12');
    px(ctx, x - 15, y - 147, 6, 2, '#ff5a3a', 0.75 + pulse * 0.25);
    px(ctx, x + 11, y - 147, 6, 2, '#ff5a3a', 0.75 + pulse * 0.25);

    // rivets along the body edge
    for (let i = 0; i < 8; i++) {
      px(ctx, x - 70, y - 130 + i * 13, 2, 2, hi, 0.45);
    }
    // dying / low health sparkle
    if (this.dying || this.getHealthFraction() < 0.25) {
      if (Math.sin(t * 18) > 0.3) {
        px(ctx, this.coreX + Math.sin(t * 9) * 18, this.coreY - 20, 2, 2, '#fff3bd', 0.8);
      }
    }
  }
}

export function createBoss(kind: BossKind, x: number, y: number, diff: DifficultySpec): Boss {
  if (kind === 'warden') return new WardenBoss(x, y, diff);
  return new CrucibleBoss(x, y, diff);
}


import { GRAVITY, MAX_FALL_SPEED, VIEW_H, VIEW_W, WEAPONS, type WeaponId } from './constants';
import {
  drawGun,
  drawShadow,
  drawSprite,
  pixelCircle,
  pixelEllipse,
  pixelLine,
  px,
  whiteSprite,
  type CharacterSprites,
} from './art';
import { drawHeart, drawPixelText } from './font';
import type { World } from './world';
import type { Player } from './player';
import type { EnemyKind } from './types';

type DropType = WeaponId | '1UP';

function beam(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  dark: string,
  light: string,
  shine: string,
): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const length = Math.hypot(dx, dy) || 1;
  const nx = -dy / length;
  const ny = dx / length;
  pixelLine(ctx, x0 + nx * 1.6, y0 + ny * 1.6, x1 + nx * 1.6, y1 + ny * 1.6, dark);
  pixelLine(ctx, x0 - nx * 1.6, y0 - ny * 1.6, x1 - nx * 1.6, y1 - ny * 1.6, dark);
  pixelLine(ctx, x0, y0, x1, y1, light);
  pixelLine(ctx, x0 - nx * 0.5, y0 - ny * 0.5, x1 - nx * 0.5, y1 - ny * 0.5, shine, 0.75);
}

function dropColor(drop: DropType | undefined): string {
  if (!drop) return '#ffe9a3';
  if (drop === '1UP') return '#ffd166';
  return WEAPONS[drop].color;
}

export class Enemy {
  readonly kind: EnemyKind;

  x: number;
  y: number;
  vx = 0;
  vy = 0;
  facing: 1 | -1 = -1;
  hp: number;
  maxHp: number;
  drop?: DropType;

  alive = true;
  onGround = false;
  contactDamage: boolean;
  age = 0;
  hitFlash = 0;
  aimAngle = Math.PI;
  shootTimer = 1;
  burstLeft = 0;
  burstTimer = 0;
  muzzleTimer = 0;
  jumpCooldown = 0;
  baseY: number;
  lastHitBy: 0 | 1 | null = null;

  constructor(kind: EnemyKind, x: number, y: number, drop?: DropType) {
    this.kind = kind;
    this.x = x;
    this.y = y;
    this.baseY = y;
    this.drop = drop;

    switch (kind) {
      case 'soldier':
        this.hp = 1;
        this.contactDamage = true;
        this.shootTimer = 0.8 + Math.random() * 0.8;
        break;
      case 'elite':
        this.hp = 2;
        this.contactDamage = true;
        this.shootTimer = 0.7 + Math.random() * 0.7;
        break;
      case 'runner':
        this.hp = 1;
        this.contactDamage = true;
        this.shootTimer = 999;
        this.jumpCooldown = Math.random() * 0.5;
        break;
      case 'turret':
        this.hp = 4;
        this.contactDamage = true;
        this.shootTimer = 0.9 + Math.random() * 0.8;
        break;
      case 'mortar':
        this.hp = 5;
        this.contactDamage = true;
        this.shootTimer = 1.2 + Math.random() * 0.8;
        break;
      case 'drone':
        this.hp = 2;
        this.contactDamage = true;
        this.shootTimer = 0.8 + Math.random() * 0.7;
        this.vx = -52;
        break;
      case 'pod':
        this.hp = 1;
        this.contactDamage = false;
        this.shootTimer = 999;
        this.vx = -46;
        break;
      case 'crate':
        this.hp = 2;
        this.contactDamage = false;
        this.shootTimer = 999;
        break;
      case 'barrel':
        this.hp = 1;
        this.contactDamage = false;
        this.shootTimer = 999;
        break;
    }
    this.maxHp = this.hp;
  }

  getHurtbox(): { x: number; y: number; w: number; h: number } {
    switch (this.kind) {
      case 'soldier':
      case 'elite':
      case 'runner':
        return { x: this.x - 5, y: this.y - 22, w: 10, h: 22 };
      case 'turret':
        return { x: this.x - 11, y: this.y - 16, w: 22, h: 16 };
      case 'mortar':
        return { x: this.x - 12, y: this.y - 18, w: 24, h: 18 };
      case 'drone':
        return { x: this.x - 11, y: this.y - 7, w: 22, h: 14 };
      case 'pod':
        return { x: this.x - 10, y: this.y - 7, w: 20, h: 14 };
      case 'crate':
        return { x: this.x - 7, y: this.y - 14, w: 14, h: 14 };
      case 'barrel':
        return { x: this.x - 6, y: this.y - 14, w: 12, h: 14 };
    }
  }

  takeDamage(game: World, damage: number, owner: 0 | 1 | null, hitX: number, hitY: number): boolean {
    if (!this.alive) return false;
    this.hp -= damage;
    this.hitFlash = 0.09;
    if (owner !== null) this.lastHitBy = owner;
    if (this.hp <= 0) {
      this.alive = false;
      game.onEnemyKilled(this, owner, hitX, hitY);
    }
    return true;
  }

  private canShoot(game: World): boolean {
    return this.x > game.camera.x - 8 && this.x < game.camera.x + VIEW_W + 2;
  }

  private fireAt(
    game: World,
    x: number,
    y: number,
    angle: number,
    speed: number,
    kind: 'bullet' | 'orb' | 'shell' = 'bullet',
    jitter = 0.03,
  ): void {
    const a = angle + (Math.random() * 2 - 1) * jitter;
    game.spawnEnemyBullet({
      x,
      y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      kind,
    });
    this.muzzleTimer = 0.055;
    game.audio.playSfx('enemyShoot');
  }

  update(dt: number, game: World): void {
    if (!this.alive) return;
    this.age += dt;
    this.hitFlash = Math.max(0, this.hitFlash - dt);
    this.muzzleTimer = Math.max(0, this.muzzleTimer - dt);
    const target = game.nearestPlayer(this.x, this.y - 12);

    switch (this.kind) {
      case 'soldier':
      case 'elite':
        this.updateInfantry(dt, game, target, this.kind === 'elite');
        break;
      case 'runner':
        this.updateRunner(dt, game, target);
        break;
      case 'turret':
        this.updateTurret(dt, game, target);
        break;
      case 'mortar':
        this.updateMortar(dt, game, target);
        break;
      case 'drone':
        this.updateDrone(dt, game, target);
        break;
      case 'pod':
        this.updatePod(dt, game);
        break;
      case 'crate':
      case 'barrel':
        break;
    }

    if (this.alive && this.x < game.camera.x - 70 && this.kind !== 'crate' && this.kind !== 'barrel') {
      this.alive = false;
    }
  }

  private applyGroundPhysics(dt: number, game: World): void {
    const prevY = this.y;
    this.vy = Math.min(MAX_FALL_SPEED, this.vy + GRAVITY * dt);
    const nextY = this.y + this.vy * dt;
    const landing = game.findLanding(prevY, nextY, this.x, true);
    if (landing) {
      this.y = landing.y;
      this.vy = 0;
      this.onGround = true;
    } else {
      this.y = nextY;
      this.onGround = false;
      if (this.y > VIEW_H + 30) this.alive = false;
    }
  }

  private updateInfantry(dt: number, game: World, target: Player | null, elite: boolean): void {
    const speed = elite ? 44 : 33;
    const burstCount = elite ? 3 : 1;
    const bulletSpeed = (elite ? 128 : 108) * game.diff.enemyBulletSpeed;

    if (target) {
      const dx = target.x - this.x;
      this.facing = dx >= 0 ? 1 : -1;
      const c = target.getCenter();
      this.aimAngle = Math.atan2(c.y - (this.y - 13), c.x - this.x);
    } else {
      this.aimAngle = this.facing > 0 ? 0 : Math.PI;
    }

    this.shootTimer -= dt;
    if (this.burstLeft > 0) {
      this.burstTimer -= dt;
      if (this.burstTimer <= 0) {
        this.fireAt(
          game,
          this.x + this.facing * 6,
          this.y - 13,
          this.aimAngle,
          bulletSpeed,
          'bullet',
          elite ? 0.015 : 0.045,
        );
        this.burstLeft -= 1;
        this.burstTimer = elite ? 0.14 : 0.17;
      }
    } else if (this.shootTimer <= 0 && target && this.canShoot(game)) {
      this.burstLeft = burstCount;
      this.burstTimer = 0;
      this.shootTimer =
        (elite ? 1.35 : 1.75) * game.diff.enemyInterval * (0.85 + Math.random() * 0.35);
    }

    let moving = false;
    if (target) {
      const distance = Math.abs(target.x - this.x);
      const wantsMove = distance > (elite ? 78 : 64) && this.burstLeft === 0 && this.onGround;
      if (wantsMove && game.hasSupport(this.x + this.facing * 6, this.y)) {
        this.vx = this.facing * speed;
        moving = true;
      } else {
        this.vx = 0;
      }
    } else {
      this.vx = 0;
    }

    if (moving) this.x += this.vx * dt;
    this.applyGroundPhysics(dt, game);
  }

  private updateRunner(dt: number, game: World, target: Player | null): void {
    this.jumpCooldown = Math.max(0, this.jumpCooldown - dt);
    if (target) {
      this.facing = target.x >= this.x ? 1 : -1;
      if (this.onGround && this.jumpCooldown <= 0) {
        const ahead = game.hasSupport(this.x + this.facing * 7, this.y);
        const wantsToLeap = Math.abs(target.x - this.x) < 105 && target.y < this.y - 16;
        if (!ahead || wantsToLeap) {
          this.vy = ahead ? -310 : -300;
          this.jumpCooldown = ahead ? 1.0 : 0.7;
        }
      }
      this.vx = this.facing * 82;
      this.x += this.vx * dt;
      this.aimAngle = this.facing > 0 ? 0 : Math.PI;
    } else {
      this.vx = 0;
    }
    this.applyGroundPhysics(dt, game);
  }

  private updateTurret(dt: number, game: World, target: Player | null): void {
    if (target) {
      const c = target.getCenter();
      this.aimAngle = Math.atan2(c.y - (this.y - 11), c.x - this.x);
      this.facing = c.x >= this.x ? 1 : -1;
    }
    this.shootTimer -= dt;
    if (this.burstLeft > 0) {
      this.burstTimer -= dt;
      if (this.burstTimer <= 0) {
        const pivotX = this.x;
        const pivotY = this.y - 11;
        this.fireAt(
          game,
          pivotX + Math.cos(this.aimAngle) * 13,
          pivotY + Math.sin(this.aimAngle) * 13,
          this.aimAngle,
          122 * game.diff.enemyBulletSpeed,
          'bullet',
          0.025,
        );
        this.burstLeft -= 1;
        this.burstTimer = 0.17;
      }
    } else if (this.shootTimer <= 0 && target && this.canShoot(game)) {
      this.burstLeft = 3;
      this.burstTimer = 0;
      this.shootTimer = 1.9 * game.diff.enemyInterval * (0.88 + Math.random() * 0.28);
    }
  }

  private updateMortar(dt: number, game: World, target: Player | null): void {
    this.facing = target ? (target.x >= this.x ? 1 : -1) : -1;
    this.shootTimer -= dt;
    if (this.shootTimer > 0 || !target || !this.canShoot(game)) return;

    const flight = 1.0 + Math.random() * 0.15;
    const startX = this.x;
    const startY = this.y - 18;
    const aimX = target.x + target.vx * 0.22;
    const dx = aimX - startX;
    const dy = target.y - 8 - startY;
    const g = 420;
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
      splash: 24,
      radius: 4.5,
    });
    this.shootTimer = 2.8 * game.diff.enemyInterval * (0.9 + Math.random() * 0.25);
    this.muzzleTimer = 0.12;
    game.audio.playSfx('enemyShoot');
  }

  private updateDrone(dt: number, game: World, target: Player | null): void {
    this.x += this.vx * dt;
    this.y = this.baseY + Math.sin(this.age * 2.2) * 8;
    if (target) {
      const c = target.getCenter();
      this.aimAngle = Math.atan2(c.y - (this.y + 4), c.x - this.x);
    }
    this.shootTimer -= dt;
    if (this.shootTimer <= 0 && target && this.canShoot(game)) {
      this.fireAt(
        game,
        this.x,
        this.y + 5,
        this.aimAngle,
        98 * game.diff.enemyBulletSpeed,
        'bullet',
        0.05,
      );
      this.shootTimer = 1.5 * game.diff.enemyInterval * (0.85 + Math.random() * 0.35);
    }
    if (this.x < game.camera.x - 50) this.alive = false;
  }

  private updatePod(dt: number, game: World): void {
    this.x += this.vx * dt;
    this.y = this.baseY + Math.sin(this.age * 1.9) * 12;
    if (this.x < game.camera.x - 45) this.alive = false;
  }

  /* ------------------------------------------------------------------ */
  /*  Drawing                                                            */
  /* ------------------------------------------------------------------ */

  draw(ctx: CanvasRenderingContext2D, game: World): void {
    if (!this.alive) return;
    const theme = game.stage.theme;

    switch (this.kind) {
      case 'soldier':
      case 'elite':
      case 'runner':
        this.drawInfantry(ctx, game);
        break;
      case 'turret':
        this.drawTurret(ctx, game, theme);
        break;
      case 'mortar':
        this.drawMortar(ctx, game, theme);
        break;
      case 'drone':
        this.drawDrone(ctx, game, theme);
        break;
      case 'pod':
        this.drawPod(ctx, game);
        break;
      case 'crate':
        this.drawCrate(ctx);
        break;
      case 'barrel':
        this.drawBarrel(ctx, game);
        break;
    }
  }

  private drawInfantry(ctx: CanvasRenderingContext2D, game: World): void {
    const kind = this.kind as 'soldier' | 'elite' | 'runner';
    const sprites = game.sprites[kind] as CharacterSprites;
    let sprite = sprites.stand;
    if (!this.onGround) {
      sprite = sprites.jump;
    } else if (Math.abs(this.vx) > 1) {
      sprite = sprites.run[Math.floor(this.age * 13) % sprites.run.length];
    }
    const flip = this.facing < 0;
    if (this.onGround) drawShadow(ctx, this.x, this.y + 1, 12, 0.28);
    drawSprite(ctx, sprite, this.x - 8, this.y - 24, { flipX: flip });

    if (this.kind !== 'runner') {
      const shoulderX = this.x + this.facing * 2;
      const shoulderY = this.y - 14;
      drawGun(ctx, sprites.gun, shoulderX, shoulderY, this.aimAngle);
      if (this.muzzleTimer > 0) {
        const mx = shoulderX + Math.cos(this.aimAngle) * 11;
        const my = shoulderY + Math.sin(this.aimAngle) * 11;
        pixelCircle(ctx, mx, my, 3, '#ffb347', 0.7);
        pixelCircle(ctx, mx, my, 1.4, '#fff3bd', 0.95);
      }
    }

    if (this.hitFlash > 0) {
      const prev = ctx.globalAlpha;
      ctx.globalAlpha = prev * Math.min(0.9, this.hitFlash * 10);
      drawSprite(ctx, whiteSprite(sprite), this.x - 8, this.y - 24, { flipX: flip });
      ctx.globalAlpha = prev;
    }
  }

  private drawTurret(ctx: CanvasRenderingContext2D, game: World, theme: 'jungle' | 'fortress'): void {
    const colors =
      theme === 'jungle'
        ? { dark: '#1a2018', body: '#374534', light: '#5e6e4e', shine: '#859468' }
        : { dark: '#11181c', body: '#2d3b41', light: '#56686d', shine: '#91a3a4' };
    const pivotX = this.x;
    const pivotY = this.y - 11;
    drawShadow(ctx, this.x, this.y, 26, 0.3);
    // base
    px(ctx, this.x - 11, this.y - 8, 22, 8, colors.dark);
    px(ctx, this.x - 9, this.y - 13, 18, 6, colors.body);
    px(ctx, this.x - 7, this.y - 16, 14, 4, colors.light);
    px(ctx, this.x - 9, this.y - 13, 18, 1, colors.shine, 0.75);
    px(ctx, this.x - 11, this.y - 4, 22, 2, colors.light, 0.45);
    for (const rx of [-7, -2, 4, 8]) {
      px(ctx, this.x + rx, this.y - 10, 1, 1, colors.shine, 0.8);
    }
    // sensor
    const blink = 0.55 + 0.35 * Math.sin(game.time * 4 + this.x);
    px(ctx, this.x + 5, this.y - 12, 2, 2, '#ffb347', blink);
    pixelCircle(ctx, this.x + 6, this.y - 11, 5, '#ff8a2a', 0.07);
    // barrel
    const tipX = pivotX + Math.cos(this.aimAngle) * 13;
    const tipY = pivotY + Math.sin(this.aimAngle) * 13;
    beam(ctx, pivotX, pivotY, tipX, tipY, colors.dark, colors.light, colors.shine);
    pixelCircle(ctx, pivotX, pivotY, 4, colors.body);
    pixelCircle(ctx, pivotX, pivotY, 2, colors.dark);
    if (this.muzzleTimer > 0) {
      pixelCircle(ctx, tipX + Math.cos(this.aimAngle) * 2, tipY + Math.sin(this.aimAngle) * 2, 4, '#ffb347', 0.8);
      pixelCircle(ctx, tipX, tipY, 2, '#fff3bd', 0.95);
    }
    if (this.hitFlash > 0) {
      pixelEllipse(ctx, this.x, this.y - 9, 12, 9, '#ffffff', Math.min(0.55, this.hitFlash * 6));
    }
  }

  private drawMortar(ctx: CanvasRenderingContext2D, game: World, theme: 'jungle' | 'fortress'): void {
    const colors =
      theme === 'jungle'
        ? { dark: '#1a2018', body: '#3a4737', light: '#647455', shine: '#8c9d73' }
        : { dark: '#11181c', body: '#303e44', light: '#5d7074', shine: '#9caeb0' };
    drawShadow(ctx, this.x, this.y, 28, 0.3);
    px(ctx, this.x - 12, this.y - 7, 24, 7, colors.dark);
    px(ctx, this.x - 10, this.y - 11, 20, 5, colors.body);
    px(ctx, this.x - 8, this.y - 14, 16, 4, colors.light);
    px(ctx, this.x - 8, this.y - 14, 16, 1, colors.shine, 0.7);
    for (const rx of [-7, 0, 7]) px(ctx, this.x + rx, this.y - 9, 1, 1, colors.shine, 0.8);
    // tube pointing up and toward the player side
    const baseX = this.x + this.facing * 2;
    const baseY = this.y - 10;
    const tipX = baseX - this.facing * 8;
    const tipY = baseY - 16;
    beam(ctx, baseX, baseY, tipX, tipY, colors.dark, colors.light, colors.shine);
    pixelCircle(ctx, baseX, baseY, 4, colors.body);
    px(ctx, tipX - 3, tipY - 1, 6, 3, colors.dark);
    px(ctx, tipX - 2, tipY - 1, 4, 1, colors.shine, 0.7);
    const blink = 0.55 + 0.35 * Math.sin(game.time * 3 + this.x);
    px(ctx, this.x - this.facing * 8, this.y - 12, 2, 2, '#ffb347', blink);
    if (this.muzzleTimer > 0) {
      pixelCircle(ctx, tipX, tipY - 2, 5, '#ffb347', 0.7);
      pixelCircle(ctx, tipX, tipY - 2, 2, '#fff3bd', 0.95);
    }
    if (this.hitFlash > 0) {
      pixelEllipse(ctx, this.x, this.y - 10, 13, 10, '#ffffff', Math.min(0.55, this.hitFlash * 6));
    }
  }

  private drawDrone(ctx: CanvasRenderingContext2D, game: World, theme: 'jungle' | 'fortress'): void {
    const colors =
      theme === 'jungle'
        ? { dark: '#161c18', body: '#3d4a3e', light: '#6e7f68', rotor: '#98a790' }
        : { dark: '#0e1418', body: '#344349', light: '#66797d', rotor: '#a2b3b5' };
    const x = this.x;
    const y = this.y;
    // rotor blur
    const spin = Math.sin(game.time * 40 + this.x) > 0;
    const blade = spin ? 14 : 9;
    pixelLine(ctx, x - 13 * (blade / 14), y - 8, x + 13 * (blade / 14), y - 8, colors.rotor, 0.75);
    pixelLine(ctx, x - 9, y - 7, x + 9, y - 7, colors.light, 0.55);
    px(ctx, x - 1, y - 9, 2, 3, colors.dark);
    // fuselage
    pixelEllipse(ctx, x, y, 11, 4, colors.body);
    pixelEllipse(ctx, x, y - 2, 7, 3, colors.light);
    px(ctx, x - 9, y - 3, 14, 2, colors.light, 0.65);
    px(ctx, x + 7, y - 2, 4, 2, colors.dark);
    // cockpit / sensor
    px(ctx, x + 2, y - 1, 3, 2, '#ffb347');
    pixelCircle(ctx, x + 3, y, 5, '#ff8a2a', 0.06);
    // skids
    pixelLine(ctx, x - 6, y + 4, x - 6, y + 7, colors.dark);
    pixelLine(ctx, x + 5, y + 4, x + 5, y + 7, colors.dark);
    px(ctx, x - 8, y + 7, 7, 1, colors.dark);
    px(ctx, x + 2, y + 7, 7, 1, colors.dark);
    if (this.muzzleTimer > 0) {
      pixelCircle(ctx, x, y + 5, 3.5, '#ffb347', 0.75);
      pixelCircle(ctx, x, y + 5, 1.5, '#fff3bd', 0.95);
    }
    if (this.hitFlash > 0) {
      pixelEllipse(ctx, x, y, 12, 7, '#ffffff', Math.min(0.6, this.hitFlash * 6));
    }
  }

  private drawPod(ctx: CanvasRenderingContext2D, game: World): void {
    const x = this.x;
    const y = this.y;
    const color = dropColor(this.drop);
    pixelCircle(ctx, x, y, 15, color, 0.07 + 0.04 * Math.sin(game.time * 5 + x));
    pixelEllipse(ctx, x, y, 11, 6, '#171b24');
    pixelEllipse(ctx, x, y, 9, 4.5, '#3b4152');
    pixelEllipse(ctx, x, y - 2, 6, 2.2, '#8a90a3');
    px(ctx, x - 7, y - 1, 14, 2, '#1c202a');
    // glowing window
    pixelEllipse(ctx, x, y, 5.5, 3.4, color, 0.25);
    pixelEllipse(ctx, x, y, 4, 2.2, color);
    const label = this.drop === '1UP' ? '1' : this.drop ?? '?';
    drawPixelText(ctx, label, x, y - 3, '#12151d', { align: 'center' });
    // thruster sparkle
    const flicker = Math.sin(game.time * 24 + x) > 0;
    px(ctx, x - 8, y + 5, 2, flicker ? 3 : 1, '#ffb347', 0.85);
    px(ctx, x + 6, y + 5, 2, flicker ? 2 : 1, '#ff7a2f', 0.85);
    // rotating rim lights
    for (let i = 0; i < 4; i++) {
      const a = game.time * 2.2 + (i * Math.PI) / 2;
      px(ctx, x + Math.cos(a) * 9, y + Math.sin(a) * 5, 1, 1, '#fff1b8', 0.65);
    }
    if (this.hitFlash > 0) {
      pixelEllipse(ctx, x, y, 11, 6, '#ffffff', Math.min(0.6, this.hitFlash * 6));
    }
  }

  private drawCrate(ctx: CanvasRenderingContext2D): void {
    const x = this.x;
    const y = this.y;
    drawShadow(ctx, x, y, 18, 0.3);
    px(ctx, x - 7, y - 14, 14, 14, '#4e3420');
    px(ctx, x - 7, y - 14, 14, 2, '#8d633c');
    px(ctx, x - 7, y - 14, 2, 14, '#7a5635');
    px(ctx, x + 5, y - 14, 2, 14, '#2c1c12');
    px(ctx, x - 7, y - 2, 14, 2, '#2c1c12');
    for (let i = 1; i < 3; i++) px(ctx, x - 6, y - 14 + i * 4.5, 12, 1, '#332317', 0.55);
    pixelLine(ctx, x - 5, y - 12, x + 5, y - 2, '#2a1a11', 0.65);
    pixelLine(ctx, x + 5, y - 12, x - 5, y - 2, '#2a1a11', 0.65);
    // metal corner brackets
    px(ctx, x - 7, y - 14, 3, 3, '#7e8a8f');
    px(ctx, x + 4, y - 14, 3, 3, '#7e8a8f');
    px(ctx, x - 7, y - 3, 3, 3, '#7e8a8f');
    px(ctx, x + 4, y - 3, 3, 3, '#7e8a8f');
    if (this.drop) {
      if (this.drop === '1UP') {
        drawHeart(ctx, x - 4, y - 11, '#ffd166', 1, '#2a190e');
      } else {
        drawPixelText(ctx, this.drop, x, y - 11, dropColor(this.drop), {
          align: 'center',
          shadow: '#22140d',
        });
      }
    }
    if (this.hitFlash > 0) {
      px(ctx, x - 7, y - 14, 14, 14, '#ffffff', Math.min(0.45, this.hitFlash * 5));
    }
  }

  private drawBarrel(ctx: CanvasRenderingContext2D, game: World): void {
    const x = this.x;
    const y = this.y;
    drawShadow(ctx, x, y, 16, 0.3);
    px(ctx, x - 6, y - 14, 12, 14, '#a93226');
    px(ctx, x - 6, y - 14, 4, 14, '#d95639', 0.8);
    px(ctx, x + 3, y - 14, 3, 14, '#5f1814');
    px(ctx, x - 6, y - 14, 12, 2, '#e46a45');
    px(ctx, x - 6, y - 5, 12, 2, '#5f1814');
    px(ctx, x - 6, y - 10, 12, 1, '#4b1210', 0.7);
    px(ctx, x - 2, y - 8, 4, 3, '#ffd166');
    px(ctx, x - 1, y - 8, 2, 2, '#2d1110');
    if (this.hitFlash > 0) {
      px(ctx, x - 6, y - 14, 12, 14, '#ffffff', Math.min(0.5, this.hitFlash * 6));
    }
    if (Math.sin(game.time * 3 + x) > 0.8) {
      pixelCircle(ctx, x, y - 7, 3, '#ffd166', 0.05);
    }
  }
}

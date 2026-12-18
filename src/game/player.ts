import {
  GRAVITY,
  HAZARD_Y,
  JUMP_VELOCITY,
  MAX_FALL_SPEED,
  PLAYER_COLORS,
  PLAYER_SPEED,
  VIEW_H,
  VIEW_W,
  WEAPONS,
  EXTRA_LIFE_EVERY,
  type WeaponId,
} from './constants';
import { drawGun, drawShadow, drawSprite, pixelCircle, pixelLine, px } from './art';
import type { PlayerControls } from './input';
import type { PlatformDef } from './types';
import type { World } from './world';
import { clamp } from './util';

export type PlayerState = 'alive' | 'dead' | 'out';

export class Player {
  readonly index: 0 | 1;

  x: number;
  y: number;
  vx = 0;
  vy = 0;
  facing: 1 | -1 = 1;
  aimX = 1;
  aimY = 0;

  weapon: WeaponId = 'N';
  lives: number;
  score = 0;
  nextExtraLife = EXTRA_LIFE_EVERY;
  alive = true;
  out = false;

  onGround = false;
  standingPlatform: PlatformDef | null = null;
  prone = false;

  invuln = 0;
  respawnTimer = 0;
  fireCooldown = 0;
  muzzleTimer = 0;
  jumpBuffer = 0;
  coyote = 0;
  dropTimer = 0;
  runPhase = 0;
  animTime = 0;
  runDustTimer = 0;

  constructor(index: 0 | 1, lives: number, x: number, y: number) {
    this.index = index;
    this.lives = lives;
    this.x = x;
    this.y = y;
  }

  get state(): PlayerState {
    if (this.alive) return 'alive';
    return this.out ? 'out' : 'dead';
  }

  getHurtbox(): { x: number; y: number; w: number; h: number } | null {
    if (!this.alive) return null;
    if (this.prone) {
      return { x: this.x - 9, y: this.y - 10, w: 18, h: 10 };
    }
    return { x: this.x - 5, y: this.y - 22, w: 10, h: 22 };
  }

  getCenter(): { x: number; y: number } {
    return { x: this.x, y: this.y - (this.prone ? 5 : 12) };
  }

  getShoulder(): { x: number; y: number } {
    if (this.prone) {
      return { x: this.x + this.facing * 7, y: this.y - 5 };
    }
    return { x: this.x + this.facing * 2, y: this.y - 14 };
  }

  getMuzzle(): { x: number; y: number } {
    const shoulder = this.getShoulder();
    return {
      x: shoulder.x + this.aimX * 11,
      y: shoulder.y + this.aimY * 11,
    };
  }

  equipWeapon(weapon: WeaponId): void {
    this.weapon = weapon;
    this.fireCooldown = 0;
  }

  addLife(): void {
    this.lives += 1;
    if (this.out) {
      this.out = false;
      this.respawnTimer = 1.0;
    }
  }

  update(dt: number, controls: PlayerControls, game: World): void {
    this.animTime += dt;
    this.invuln = Math.max(0, this.invuln - dt);
    this.muzzleTimer = Math.max(0, this.muzzleTimer - dt);

    if (!this.alive) {
      if (this.lives > 0 && !this.out) {
        this.respawnTimer -= dt;
        if (this.respawnTimer <= 0) this.respawn(game);
      }
      return;
    }

    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.onGround) this.coyote = 0.09;
    else this.coyote = Math.max(0, this.coyote - dt);

    const horizontal = (controls.right ? 1 : 0) - (controls.left ? 1 : 0);
    if (horizontal !== 0) this.facing = horizontal > 0 ? 1 : -1;
    const grounded = this.onGround;
    this.prone = grounded && controls.down && !controls.up;

    // Resolve the eight-way aiming direction.
    let ax: number = this.facing;
    let ay: number = 0;
    if (this.prone) {
      ax = this.facing;
      ay = 0;
    } else if (grounded) {
      if (controls.up) {
        ax = horizontal !== 0 ? this.facing : 0;
        ay = -1;
      }
    } else if (controls.up) {
      ax = horizontal !== 0 ? this.facing : 0;
      ay = -1;
    } else if (controls.down) {
      ax = horizontal !== 0 ? this.facing : 0;
      ay = 1;
    }
    const aimLength = Math.hypot(ax, ay) || 1;
    this.aimX = ax / aimLength;
    this.aimY = ay / aimLength;

    this.vx = this.prone ? 0 : horizontal * PLAYER_SPEED;

    // Jump buffering and coyote time make the platforming forgiving.
    if (controls.jumpPressed) this.jumpBuffer = 0.11;
    else this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);

    if (this.jumpBuffer > 0 && (this.onGround || this.coyote > 0)) {
      if (controls.down && this.onGround && this.standingPlatform) {
        this.dropTimer = 0.22;
        this.y += 2;
        this.vy = 45;
        this.onGround = false;
        this.standingPlatform = null;
        this.coyote = 0;
        this.jumpBuffer = 0;
        this.prone = false;
      } else {
        this.vy = JUMP_VELOCITY;
        this.onGround = false;
        this.standingPlatform = null;
        this.jumpBuffer = 0;
        this.coyote = 0;
        this.prone = false;
        game.audio.playSfx('jump');
        game.particles.smoke(this.x - this.facing * 3, this.y - 1, 2, '#9b8b6d', 0.22, -10, 0.25);
      }
    }

    if (!controls.jump && this.vy < -150) {
      this.vy = -150;
    }

    const prevY = this.y;
    const minX = game.camera.x + 6;
    const maxX = game.camera.x + VIEW_W - 6;
    this.x = clamp(this.x + this.vx * dt, minX, maxX);
    this.vy = Math.min(MAX_FALL_SPEED, this.vy + GRAVITY * dt);
    this.dropTimer = Math.max(0, this.dropTimer - dt);
    const nextY = this.y + this.vy * dt;
    const landing = game.findLanding(prevY, nextY, this.x, this.dropTimer <= 0);

    if (landing) {
      const impact = this.vy;
      this.y = landing.y;
      this.vy = 0;
      this.onGround = true;
      this.standingPlatform = landing.platform;
      this.dropTimer = 0;
      this.coyote = 0.09;
      if (impact > 200) {
        game.audio.playSfx('land');
        game.particles.smoke(this.x, this.y - 1, 3, '#a08e70', 0.28, -12, 0.25);
      }
    } else {
      this.onGround = false;
      this.standingPlatform = null;
      this.y = nextY;
      if (this.y > HAZARD_Y + 2) {
        if (game.godMode) {
          if (this.y > VIEW_H + 28) {
            this.respawn(game);
          }
        } else {
          this.die(game, 'fall');
          return;
        }
      }
    }

    if (this.onGround && Math.abs(this.vx) > 1 && !this.prone) {
      this.runPhase += dt * 11.5;
      this.runDustTimer -= dt;
      if (this.runDustTimer <= 0) {
        this.runDustTimer = 0.2;
        game.particles.smoke(this.x - this.facing * 5, this.y - 1, 2, '#7f725c', 0.2, -8, 0.22);
      }
    } else {
      this.runDustTimer = 0;
    }

    if (controls.fire && this.fireCooldown <= 0) {
      if (game.playerShoot(this)) {
        this.fireCooldown = WEAPONS[this.weapon].cadence;
        this.muzzleTimer = 0.055;
      } else {
        this.fireCooldown = 0.03;
      }
    }
  }

  respawn(game: World): void {
    const x = game.findSafeSpawnX(game.camera.x + 60 + this.index * 22);
    this.x = x;
    this.y = -12;
    this.vx = 0;
    this.vy = 0;
    this.facing = 1;
    this.aimX = 1;
    this.aimY = 0;
    this.weapon = 'N';
    this.alive = true;
    this.onGround = false;
    this.standingPlatform = null;
    this.prone = false;
    this.invuln = 2.5;
    this.fireCooldown = 0;
    this.jumpBuffer = 0;
    this.coyote = 0;
    this.dropTimer = 0;
    this.muzzleTimer = 0;
  }

  die(game: World, reason: 'hit' | 'fall'): void {
    if (!this.alive) return;
    if (this.invuln > 0 && reason === 'hit') return;
    if (game.godMode && reason === 'hit') return;
    this.alive = false;
    this.lives = Math.max(0, this.lives - 1);
    this.out = this.lives <= 0;
    this.respawnTimer = this.out ? 0 : 1.25;
    this.weapon = 'N';
    this.vx = 0;
    this.vy = 0;
    this.prone = false;
    this.onGround = false;
    this.standingPlatform = null;
    this.invuln = 0;
    game.onPlayerDied(this, reason);
  }

  draw(ctx: CanvasRenderingContext2D, game: World): void {
    if (!this.alive) return;
    const sprites = game.sprites.heroes[this.index];
    const palette = PLAYER_COLORS[this.index];
    let alpha = 1;
    if (this.invuln > 0) {
      const blink = Math.floor(this.animTime * 26) % 2 === 0;
      alpha = blink ? 1 : 0.32;
    }

    if (this.onGround) {
      drawShadow(ctx, this.x, this.y + 1, this.prone ? 22 : 12, 0.3);
    }

    const facingLeft = this.facing < 0;
    const drawY = this.prone ? this.y - 10 : this.y - 24;
    const drawX = this.prone ? this.x - 12 : this.x - 8;

    const prevAlpha = ctx.globalAlpha;
    ctx.globalAlpha = prevAlpha * alpha;

    // bandana tails, drawn behind the body
    const tailBaseX = this.prone
      ? this.x + this.facing * 7
      : this.x - this.facing * 4;
    const tailBaseY = this.prone ? this.y - 7 : this.y - 21;
    const flutter = Math.sin(this.animTime * (this.onGround && Math.abs(this.vx) > 1 ? 14 : 5));
    const tailColor = palette.accent;
    const tailDark = palette.accentDark;
    pixelLine(ctx, tailBaseX, tailBaseY, tailBaseX - this.facing * 8, tailBaseY + 2 + flutter * 2, tailDark);
    pixelLine(ctx, tailBaseX, tailBaseY + 1, tailBaseX - this.facing * 6, tailBaseY + 5 - flutter * 2, tailColor);
    px(ctx, tailBaseX - this.facing * 8, tailBaseY + 2 + flutter * 2, 2, 2, tailColor);

    let sprite;
    if (this.prone) {
      sprite = sprites.prone;
    } else if (!this.onGround) {
      sprite = sprites.jump;
    } else if (Math.abs(this.vx) > 1) {
      sprite = sprites.run[Math.floor(this.runPhase) % sprites.run.length];
    } else {
      sprite = sprites.stand;
    }
    drawSprite(ctx, sprite, drawX, drawY, { flipX: facingLeft });

    const shoulder = this.getShoulder();
    drawGun(ctx, sprites.gun, shoulder.x, shoulder.y, Math.atan2(this.aimY, this.aimX));

    if (this.muzzleTimer > 0) {
      const muzzle = this.getMuzzle();
      const spec = WEAPONS[this.weapon];
      pixelCircle(ctx, muzzle.x, muzzle.y, 3, spec.glow, 0.7);
      pixelCircle(ctx, muzzle.x, muzzle.y, 1.5, '#fff8d6', 0.95);
      pixelLine(
        ctx,
        muzzle.x,
        muzzle.y,
        muzzle.x + this.aimX * 6,
        muzzle.y + this.aimY * 6,
        '#fff3bd',
        0.9,
      );
    }

    ctx.globalAlpha = prevAlpha;
  }
}

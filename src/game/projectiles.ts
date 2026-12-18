import type { WeaponId } from './constants';
import { WEAPONS } from './constants';
import { pixelCircle, pixelLine } from './art';

export type EnemyBulletKind = 'bullet' | 'orb' | 'shell';

export interface PlayerBullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  owner: 0 | 1;
  weapon: WeaponId;
  damage: number;
  life: number;
  maxLife: number;
  radius: number;
  pierce: boolean;
  splash: number;
  hit: Set<unknown>;
  age: number;
}

export interface EnemyBullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind: EnemyBulletKind;
  gravity: number;
  life: number;
  maxLife: number;
  radius: number;
  splash: number;
  color: string;
  core: string;
  trailTimer: number;
  age: number;
}

export interface EnemyBulletOptions {
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind?: EnemyBulletKind;
  gravity?: number;
  life?: number;
  radius?: number;
  splash?: number;
  color?: string;
  core?: string;
}

export function makeEnemyBullet(options: EnemyBulletOptions): EnemyBullet {
  const kind = options.kind ?? 'bullet';
  const radius = options.radius ?? (kind === 'orb' ? 4 : kind === 'shell' ? 4.5 : 2.5);
  const life = options.life ?? (kind === 'shell' ? 3.5 : 5);
  return {
    x: options.x,
    y: options.y,
    vx: options.vx,
    vy: options.vy,
    kind,
    gravity: options.gravity ?? (kind === 'shell' ? 420 : 0),
    life,
    maxLife: life,
    radius,
    splash: options.splash ?? (kind === 'shell' ? 24 : 0),
    color: options.color ?? '#ff7248',
    core: options.core ?? '#fff0b8',
    trailTimer: 0,
    age: 0,
  };
}

export function drawPlayerBullet(ctx: CanvasRenderingContext2D, bullet: PlayerBullet, time: number): void {
  const spec = WEAPONS[bullet.weapon];
  const speed = Math.hypot(bullet.vx, bullet.vy) || 1;
  const dx = bullet.vx / speed;
  const dy = bullet.vy / speed;

  if (bullet.weapon === 'L') {
    const length = 13;
    const startX = bullet.x - dx * length;
    const startY = bullet.y - dy * length;
    // thick inner line plus soft halo lines
    pixelLine(ctx, startX, startY, bullet.x, bullet.y, spec.glow, 0.4);
    pixelLine(ctx, startX + dy * 1.5, startY - dx * 1.5, bullet.x + dy * 1.5, bullet.y - dx * 1.5, spec.glow, 0.5);
    pixelLine(ctx, startX - dy * 1.5, startY + dx * 1.5, bullet.x - dy * 1.5, bullet.y + dx * 1.5, '#ffffff', 0.85);
    pixelCircle(ctx, bullet.x, bullet.y, 2, '#fff', 0.9);
    return;
  }

  if (bullet.weapon === 'F') {
    const pulse = 0.5 + 0.5 * Math.sin(time * 22 + bullet.x * 0.2);
    pixelCircle(ctx, bullet.x, bullet.y, 6 + pulse, '#ff5a26', 0.28);
    pixelCircle(ctx, bullet.x, bullet.y, 4.5, '#ff7a2f', 0.95);
    pixelCircle(ctx, bullet.x - dx * 2, bullet.y - dy * 2, 3, '#ffd166', 0.95);
    pixelCircle(ctx, bullet.x, bullet.y, 1.5, '#fff8dc', 0.95);
    return;
  }

  if (bullet.weapon === 'S') {
    pixelCircle(ctx, bullet.x, bullet.y, 2.5, spec.glow, 0.55);
    pixelCircle(ctx, bullet.x, bullet.y, 1.6, spec.color, 0.95);
    pixelCircle(ctx, bullet.x, bullet.y, 0.8, '#ffffff', 0.95);
    return;
  }

  pixelCircle(ctx, bullet.x, bullet.y, 2.3, spec.glow, 0.5);
  pixelCircle(ctx, bullet.x, bullet.y, 1.7, spec.color, 0.95);
  pixelCircle(ctx, bullet.x, bullet.y, 0.8, '#ffffff', 0.95);
}

export function drawEnemyBullet(ctx: CanvasRenderingContext2D, bullet: EnemyBullet, time: number): void {
  const pulse = 0.5 + 0.5 * Math.sin(time * 12 + bullet.x * 0.13 + bullet.y * 0.07);
  if (bullet.kind === 'shell') {
    pixelCircle(ctx, bullet.x, bullet.y, bullet.radius + 1.6, '#1b0e0c', 0.9);
    pixelCircle(ctx, bullet.x, bullet.y, bullet.radius, bullet.color, 0.95);
    pixelCircle(ctx, bullet.x - 1, bullet.y - 1, bullet.radius * 0.55, bullet.core, 0.95);
    pixelCircle(ctx, bullet.x + 2, bullet.y - 2, 1 + pulse, '#ffd166', 0.75);
    return;
  }
  if (bullet.kind === 'orb') {
    pixelCircle(ctx, bullet.x, bullet.y, bullet.radius + 4, bullet.color, 0.1);
    pixelCircle(ctx, bullet.x, bullet.y, bullet.radius + 1.6, '#1c0d10', 0.85);
    pixelCircle(ctx, bullet.x, bullet.y, bullet.radius, bullet.color, 0.95);
    pixelCircle(ctx, bullet.x - 0.6, bullet.y - 0.6, bullet.radius * 0.52, bullet.core, 0.95);
    return;
  }
  pixelCircle(ctx, bullet.x, bullet.y, 4, bullet.color, 0.12);
  pixelCircle(ctx, bullet.x, bullet.y, 3, '#230f0e', 0.85);
  pixelCircle(ctx, bullet.x, bullet.y, 2.2, bullet.color, 0.95);
  pixelCircle(ctx, bullet.x, bullet.y, 1, bullet.core, 0.95);
}

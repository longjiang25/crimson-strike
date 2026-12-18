import {
  DIFFICULTIES,
  EXTRA_LIFE_EVERY,
  HAZARD_Y,
  HUD_H,
  PLAYER_COLORS,
  SCORES,
  VIEW_H,
  VIEW_W,
  WEAPONS,
  type DifficultyId,
  type DifficultySpec,
  type WeaponId,
} from './constants';
import type { AudioEngine, SfxId } from './audio';
import type { SpriteLibrary } from './art';
import { px } from './art';
import { createBoss, type Boss } from './boss';
import { drawHeart, drawPixelText } from './font';
import type { Input, PlayerControls } from './input';
import { ParticleSystem } from './particles';
import { Pickup } from './pickup';
import { Player } from './player';
import { Enemy } from './enemy';
import {
  makeEnemyBullet,
  drawEnemyBullet,
  drawPlayerBullet,
  type EnemyBullet,
  type EnemyBulletOptions,
  type PlayerBullet,
} from './projectiles';
import { drawBackdrop, drawStageTerrain } from './scenery';
import { getStage } from './stage-data';
import type {
  Backdrop,
  EnemyKind,
  GroundSegment,
  PlatformDef,
  SpawnDef,
  StageDef,
  ThemeId,
} from './types';
import { circleRectOverlap, clamp, formatScore, rectsOverlap } from './util';

export interface WorldSettings {
  screenShake: boolean;
}

export interface WorldCallbacks {
  onBossStart?: () => void;
  onStageClear?: () => void;
  onGameOver?: () => void;
}

export interface WorldOptions {
  stageIndex: number;
  playerCount: 1 | 2;
  difficulty: DifficultyId;
  scores?: [number, number];
  lives?: [number, number];
  checkpoint?: number;
  sprites: SpriteLibrary;
  backdrops: Record<ThemeId, Backdrop>;
  audio: AudioEngine;
  settings: WorldSettings;
  callbacks?: WorldCallbacks;
  godMode?: boolean;
}

interface PendingSpawn {
  time: number;
  def: SpawnDef;
  ordinal: number;
}

const SHOOT_SFX: Record<WeaponId, SfxId> = {
  N: 'shootN',
  M: 'shootM',
  S: 'shootS',
  L: 'shootL',
  F: 'shootF',
};

const WEAPON_LABEL: Record<WeaponId, string> = {
  N: 'RIFLE',
  M: 'MACHINE GUN',
  S: 'SPREAD',
  L: 'LASER',
  F: 'FLAME',
};

export class World {
  readonly stage: StageDef;
  readonly stageIndex: number;
  readonly playerCount: 1 | 2;
  readonly difficulty: DifficultyId;
  readonly diff: DifficultySpec;
  readonly audio: AudioEngine;
  readonly sprites: SpriteLibrary;
  readonly backdrops: Record<ThemeId, Backdrop>;
  readonly settings: WorldSettings;
  readonly particles = new ParticleSystem();
  readonly callbacks: WorldCallbacks;

  camera = { x: 0, y: 0 };
  players: Player[] = [];
  enemies: Enemy[] = [];
  enemyBullets: EnemyBullet[] = [];
  playerBullets: PlayerBullet[] = [];
  pickups: Pickup[] = [];
  boss: Boss | null = null;

  time = 0;
  elapsed = 0;
  clearTime = 0;
  kills = 0;
  checkpointIndex = 0;

  bossTriggered = false;
  bossDefeated = false;
  stageClearSignaled = false;
  gameOverSignaled = false;
  gameOverPending = false;
  godMode: boolean;

  private nextSpawnIndex = 0;
  private pendingSpawns: PendingSpawn[] = [];
  private gameOverTimer = 0;
  private clearDelay = 0.8;
  private shakeTime = 0;
  private shakeMagnitude = 0;
  private flashColor = '#ffffff';
  private flashAlpha = 0;
  private flashTime = 0;
  private flashDuration = 0.25;

  constructor(options: WorldOptions) {
    this.stageIndex = clamp(options.stageIndex, 0, 1);
    this.stage = getStage(this.stageIndex);
    this.playerCount = options.playerCount;
    this.difficulty = options.difficulty;
    this.diff = DIFFICULTIES[options.difficulty];
    this.audio = options.audio;
    this.sprites = options.sprites;
    this.backdrops = options.backdrops;
    this.settings = options.settings;
    this.callbacks = options.callbacks ?? {};
    this.godMode = options.godMode ?? false;

    const requestedCheckpoint = options.checkpoint ?? 0;
    this.checkpointIndex = clamp(requestedCheckpoint, 0, Math.max(0, this.stage.checkpoints.length - 1));
    this.camera.x = this.stage.checkpoints[this.checkpointIndex] ?? 0;

    const scores = options.scores ?? [0, 0];
    const lives = options.lives ?? [this.diff.startLives, this.diff.startLives];
    for (let i = 0; i < this.playerCount; i++) {
      const index = i as 0 | 1;
      const preferred = this.checkpointIndex > 0 ? this.camera.x + 178 + i * 26 : 72 + i * 34;
      const x = this.findSafeSpawnX(preferred);
      const y = this.groundSurfaceAt(x) ?? 176;
      const player = new Player(index, lives[i] ?? this.diff.startLives, x, y);
      player.score = scores[i] ?? 0;
      player.nextExtraLife = (Math.floor(player.score / EXTRA_LIFE_EVERY) + 1) * EXTRA_LIFE_EVERY;
      this.players.push(player);
    }

    if (this.checkpointIndex > 0) {
      const edge = this.camera.x + VIEW_W;
      while (this.nextSpawnIndex < this.stage.spawns.length && this.stage.spawns[this.nextSpawnIndex].at <= edge) {
        this.nextSpawnIndex++;
      }
    }
  }

  get stageTime(): number {
    return this.bossDefeated ? this.clearTime : this.elapsed;
  }

  get totalScore(): number {
    return this.players.reduce((sum, player) => sum + player.score, 0);
  }

  /* ------------------------------------------------------------------ */
  /*  Main simulation                                                    */
  /* ------------------------------------------------------------------ */

  update(dt: number, input: Input): void {
    if (this.gameOverSignaled || this.stageClearSignaled) return;
    this.time += dt;
    if (!this.bossDefeated) this.elapsed += dt;
    this.shakeTime = Math.max(0, this.shakeTime - dt);
    if (this.shakeTime <= 0) this.shakeMagnitude = 0;
    this.flashTime = Math.max(0, this.flashTime - dt);

    if (this.bossDefeated) {
      this.boss?.update(dt, this);
      if (this.boss?.done) {
        this.clearDelay -= dt;
        if (this.clearDelay <= 0) this.triggerStageClear();
      }
      this.particles.update(dt);
      return;
    }

    const controls: PlayerControls[] = this.players.map((player) =>
      input.getPlayerControls(player.index, this.playerCount === 1),
    );
    for (let i = 0; i < this.players.length; i++) {
      this.players[i].update(dt, controls[i], this);
    }
    this.updateCamera(dt);
    this.checkCheckpoints();

    if (!this.bossTriggered && !this.boss) {
      const reached = this.players.some((player) => player.alive && player.x >= this.stage.bossTriggerX);
      if (reached) this.triggerBoss();
    }

    if (!this.bossTriggered && !this.gameOverPending) {
      this.triggerDueSpawns();
    }
    if (!this.bossTriggered) {
      this.updatePendingSpawns();
    }

    if (this.boss) this.boss.update(dt, this);

    for (const enemy of this.enemies) {
      if (enemy.alive) enemy.update(dt, this);
    }

    this.updatePlayerBullets(dt);

    if (!this.bossDefeated) {
      this.updateEnemyBullets(dt);
      this.handleContacts();
      this.updatePickups(dt);
      this.cleanupEntities();
    } else {
      this.cleanupAfterBossDefeat();
    }

    this.particles.update(dt);

    if (this.gameOverPending) {
      if (this.players.some((player) => !player.out)) {
        this.gameOverPending = false;
        this.gameOverTimer = 0;
      } else {
        this.gameOverTimer -= dt;
        if (this.gameOverTimer <= 0) {
          this.gameOverSignaled = true;
          this.callbacks.onGameOver?.();
        }
      }
    }
  }

  private updateCamera(dt: number): void {
    const alive = this.players.filter((player) => player.alive);
    if (alive.length === 0) return;
    const maxX = Math.max(...alive.map((player) => player.x));
    const target = clamp(maxX - VIEW_W * 0.55, 0, this.stage.cameraLockX);
    if (target > this.camera.x) {
      const factor = 1 - Math.exp(-10 * dt);
      this.camera.x += (target - this.camera.x) * factor;
      if (target - this.camera.x < 0.25) this.camera.x = target;
    }
    this.camera.x = clamp(this.camera.x, 0, this.stage.cameraLockX);
  }

  private checkCheckpoints(): void {
    for (let i = this.checkpointIndex + 1; i < this.stage.checkpoints.length; i++) {
      if (this.camera.x >= this.stage.checkpoints[i]) {
        this.checkpointIndex = i;
        this.audio.playSfx('checkpoint');
        this.particles.addPopup(this.camera.x + VIEW_W / 2, 62, 'CHECKPOINT', '#9feaff');
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Terrain helpers                                                    */
  /* ------------------------------------------------------------------ */

  findLanding(
    prevFootY: number,
    newFootY: number,
    x: number,
    allowPlatforms: boolean,
  ): { y: number; platform: PlatformDef | null } | null {
    let best: { y: number; platform: PlatformDef | null } | null = null;
    for (const seg of this.stage.ground) {
      if (x < seg.x1 || x > seg.x2) continue;
      if (prevFootY <= seg.y + 0.001 && newFootY >= seg.y) {
        if (!best || seg.y < best.y) best = { y: seg.y, platform: null };
      }
    }
    if (allowPlatforms) {
      for (const platform of this.stage.platforms) {
        if (x < platform.x || x > platform.x + platform.w) continue;
        if (prevFootY <= platform.y + 0.001 && newFootY >= platform.y) {
          if (!best || platform.y < best.y) best = { y: platform.y, platform };
        }
      }
    }
    return best;
  }

  hasSupport(x: number, y: number): boolean {
    for (const seg of this.stage.ground) {
      if (x >= seg.x1 && x <= seg.x2 && Math.abs(seg.y - y) < 1.6) return true;
    }
    for (const platform of this.stage.platforms) {
      if (x >= platform.x && x <= platform.x + platform.w && Math.abs(platform.y - y) < 1.6) return true;
    }
    return false;
  }

  private isSolidPoint(x: number, y: number): boolean {
    for (const seg of this.stage.ground) {
      if (x >= seg.x1 && x <= seg.x2 && y >= seg.y && y <= VIEW_H + 40) return true;
    }
    return false;
  }

  private groundSegmentAt(x: number): GroundSegment | undefined {
    for (const seg of this.stage.ground) {
      if (x >= seg.x1 + 1 && x <= seg.x2 - 1) return seg;
    }
    return undefined;
  }

  private groundSurfaceAt(x: number): number | null {
    return this.groundSegmentAt(x)?.y ?? null;
  }

  findSafeSpawnX(preferredX: number): number {
    const minX = this.camera.x + 24;
    const maxX = this.camera.x + VIEW_W - 24;
    const preferred = clamp(preferredX, minX, maxX);
    if (this.groundSegmentAt(preferred)) return preferred;
    for (let offset = 8; offset <= maxX - minX; offset += 8) {
      const right = preferred + offset;
      if (right <= maxX && this.groundSegmentAt(right)) return right;
      const left = preferred - offset;
      if (left >= minX && this.groundSegmentAt(left)) return left;
    }
    return preferred;
  }

  private resolveGroundSpawn(x: number): { x: number; y: number } {
    const containing = this.groundSegmentAt(x);
    if (containing) return { x, y: containing.y };
    let best: GroundSegment | null = null;
    let bestScore = Number.POSITIVE_INFINITY;
    let bestX = x;
    for (const seg of this.stage.ground) {
      const px0 = clamp(x, seg.x1 + 14, seg.x2 - 14);
      const distance = Math.abs(px0 - x);
      const score = distance + (seg.x2 < x ? 90 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = seg;
        bestX = px0;
      }
    }
    return { x: bestX, y: best?.y ?? 176 };
  }

  nearestPlayer(x: number, y: number): Player | null {
    let best: Player | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const player of this.players) {
      if (!player.alive) continue;
      const cx = player.x;
      const cy = player.y - (player.prone ? 5 : 12);
      const d = (cx - x) * (cx - x) + (cy - y) * (cy - y);
      if (d < bestDistance) {
        bestDistance = d;
        best = player;
      }
    }
    return best;
  }

  /* ------------------------------------------------------------------ */
  /*  Spawning                                                           */
  /* ------------------------------------------------------------------ */

  private triggerDueSpawns(): void {
    while (
      this.nextSpawnIndex < this.stage.spawns.length &&
      this.camera.x + VIEW_W >= this.stage.spawns[this.nextSpawnIndex].at
    ) {
      const def = this.stage.spawns[this.nextSpawnIndex];
      this.nextSpawnIndex++;
      const count = def.count ?? 1;
      const gap = def.gap ?? 0;
      const delay = def.delay ?? 0;
      for (let i = 0; i < count; i++) {
        this.pendingSpawns.push({ time: this.time + delay + i * gap, def, ordinal: i });
      }
    }
  }

  private updatePendingSpawns(): void {
    for (let i = this.pendingSpawns.length - 1; i >= 0; i--) {
      const pending = this.pendingSpawns[i];
      if (pending.time <= this.time) {
        this.pendingSpawns.splice(i, 1);
        if (!this.bossTriggered && !this.gameOverPending) {
          this.releaseSpawn(pending.def, pending.ordinal);
        }
      }
    }
  }

  private releaseSpawn(def: SpawnDef, ordinal: number): void {
    const kind = def.kind;
    const spacing = def.spacing ?? 0;
    let x: number;
    let y: number;
    const flying = kind === 'pod' || kind === 'drone';
    if (def.x !== undefined) {
      x = def.x + ordinal * spacing;
      y = def.y ?? this.groundSurfaceAt(x) ?? 176;
    } else if (flying) {
      x = this.camera.x + VIEW_W + 48 + ordinal * spacing;
      y = def.y ?? (kind === 'pod' ? 82 : 80);
    } else {
      const rawX = this.camera.x + VIEW_W + 48 + ordinal * spacing;
      const resolved = this.resolveGroundSpawn(rawX);
      x = resolved.x;
      y = def.y ?? resolved.y;
    }
    const enemy = new Enemy(kind, x, y, def.drop);
    this.enemies.push(enemy);
  }

  spawnRuntimeEnemy(kind: EnemyKind, x: number, y: number, drop?: WeaponId | '1UP'): Enemy {
    const enemy = new Enemy(kind, x, y, drop);
    this.enemies.push(enemy);
    return enemy;
  }

  /* ------------------------------------------------------------------ */
  /*  Player shooting                                                    */
  /* ------------------------------------------------------------------ */

  playerShoot(player: Player): boolean {
    const spec = WEAPONS[player.weapon];
    let active = 0;
    for (const bullet of this.playerBullets) {
      if (bullet.owner === player.index) active++;
    }
    if (active >= spec.maxBullets) return false;
    const muzzle = player.getMuzzle();
    const baseAngle = Math.atan2(player.aimY, player.aimX);
    for (let i = 0; i < spec.count; i++) {
      const t = spec.count === 1 ? 0 : (i / (spec.count - 1)) * 2 - 1;
      const angle = baseAngle + t * spec.spread * (Math.PI / 180);
      this.playerBullets.push({
        x: muzzle.x,
        y: muzzle.y,
        vx: Math.cos(angle) * spec.bulletSpeed,
        vy: Math.sin(angle) * spec.bulletSpeed,
        owner: player.index,
        weapon: player.weapon,
        damage: spec.damage,
        life: spec.life,
        maxLife: spec.life,
        radius: spec.radius,
        pierce: spec.pierce,
        splash: spec.splash,
        hit: new Set<unknown>(),
        age: 0,
      });
    }
    this.particles.muzzle(muzzle.x, muzzle.y, baseAngle, spec.glow);
    this.audio.playSfx(SHOOT_SFX[player.weapon]);
    return true;
  }

  private updatePlayerBullets(dt: number): void {
    const bullets = this.playerBullets;
    for (let i = bullets.length - 1; i >= 0; i--) {
      if (this.bossDefeated) break;
      const bullet = bullets[i];
      const speed = Math.hypot(bullet.vx, bullet.vy);
      const steps = Math.max(1, Math.ceil((speed * dt) / 3));
      let remove = false;
      for (let s = 0; s < steps && !remove; s++) {
        const sdt = dt / steps;
        bullet.x += bullet.vx * sdt;
        bullet.y += bullet.vy * sdt;
        bullet.life -= sdt;
        bullet.age += sdt;

        if (this.isSolidPoint(bullet.x, bullet.y)) {
          if (bullet.weapon === 'F') {
            this.playerSplash(bullet.x, bullet.y, bullet.splash, bullet.damage, bullet.owner);
          } else {
            this.particles.hitSpark(bullet.x, bullet.y, WEAPONS[bullet.weapon].glow, 3);
          }
          remove = true;
          break;
        }

        let hitEnemy = false;
        for (const enemy of this.enemies) {
          if (!enemy.alive || bullet.hit.has(enemy)) continue;
          if (!circleRectOverlap(bullet.x, bullet.y, 1.8, enemy.getHurtbox())) continue;
          bullet.hit.add(enemy);
          enemy.takeDamage(this, bullet.damage, bullet.owner, bullet.x, bullet.y);
          this.particles.hitSpark(bullet.x, bullet.y, WEAPONS[bullet.weapon].color, 4);
          if (bullet.weapon === 'F') {
            this.playerSplash(bullet.x, bullet.y, bullet.splash, bullet.damage, bullet.owner);
          }
          if (!bullet.pierce || bullet.weapon === 'F') remove = true;
          hitEnemy = true;
          break;
        }
        if (hitEnemy) {
          if (remove) break;
          if (this.bossDefeated) break;
          continue;
        }

        if (this.boss && !this.boss.dying) {
          const hit = this.boss.hitTest(bullet.x, bullet.y);
          if (hit && !bullet.hit.has(hit.part)) {
            bullet.hit.add(hit.part);
            if (hit.weak) {
              this.boss.applyDamage(this, bullet.damage, bullet.owner, hit);
              this.particles.hitSpark(bullet.x, bullet.y, '#ffe9a3', 5);
              this.audio.playSfx('bossHit');
              if (bullet.weapon === 'F') {
                this.playerSplash(bullet.x, bullet.y, bullet.splash, bullet.damage, bullet.owner);
              }
              if (!bullet.pierce || bullet.weapon === 'F') remove = true;
            } else {
              // Armor only stops shots that are not on course to reach an exposed
              // core or reactor node behind the front plating.
              const aimedAtWeak = this.boss.wouldHitWeak(bullet.x, bullet.y, bullet.vx, bullet.vy, 120);
              if (!aimedAtWeak) {
                const shielded = hit.shield === true;
                this.particles.hitSpark(bullet.x, bullet.y, shielded ? '#8fe8ff' : '#ffcf66', 4);
                this.audio.playSfx(shielded ? 'shield' : 'metal');
                remove = true;
              }
            }
            if (this.bossDefeated) remove = true;
          }
        }

        if (!remove && bullet.life <= 0) remove = true;
        if (
          !remove &&
          (bullet.x < this.camera.x - 28 ||
            bullet.x > this.camera.x + VIEW_W + 28 ||
            bullet.y < -28 ||
            bullet.y > VIEW_H + 28)
        ) {
          remove = true;
        }
      }
      if (remove || bullet.life <= 0) bullets.splice(i, 1);
    }
  }

  private playerSplash(x: number, y: number, radius: number, damage: number, owner: 0 | 1): void {
    this.particles.explode(x, y, 0.72);
    this.damageEnemiesInRadius(x, y, radius, damage, owner);
    if (this.boss && !this.boss.dying) {
      if (this.boss.splashDamage(this, x, y, radius, damage, owner)) {
        this.particles.hitSpark(x, y, '#ffd166', 5);
        this.audio.playSfx('bossHit');
      }
    }
  }

  private damageEnemiesInRadius(
    x: number,
    y: number,
    radius: number,
    damage: number,
    owner: 0 | 1 | null,
  ): void {
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      if (!circleRectOverlap(x, y, radius, enemy.getHurtbox())) continue;
      enemy.takeDamage(this, damage, owner, x, y);
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Enemy bullets                                                      */
  /* ------------------------------------------------------------------ */

  spawnEnemyBullet(options: EnemyBulletOptions): void {
    if (this.enemyBullets.length >= 280) return;
    this.enemyBullets.push(makeEnemyBullet(options));
  }

  private updateEnemyBullets(dt: number): void {
    const bullets = this.enemyBullets;
    for (let i = bullets.length - 1; i >= 0; i--) {
      const bullet = bullets[i];
      bullet.age += dt;
      bullet.life -= dt;
      bullet.vy += bullet.gravity * dt;
      bullet.x += bullet.vx * dt;
      bullet.y += bullet.vy * dt;

      let remove = false;

      if (bullet.kind === 'shell') {
        bullet.trailTimer -= dt;
        if (bullet.trailTimer <= 0) {
          bullet.trailTimer = 0.045;
          this.particles.smoke(bullet.x, bullet.y, 2, '#5c4c44', 0.3, -10, 0.24);
        }
      }

      // Player impacts
      for (const player of this.players) {
        if (!player.alive || player.invuln > 0 || this.godMode) continue;
        const hurtbox = player.getHurtbox();
        if (!hurtbox) continue;
        if (!circleRectOverlap(bullet.x, bullet.y, Math.max(1.6, bullet.radius - 0.6), hurtbox)) continue;
        player.die(this, 'hit');
        if (bullet.kind === 'shell') {
          this.enemyShellExplosion(bullet.x, bullet.y, bullet.splash);
        }
        remove = true;
        break;
      }

      if (!remove && this.isSolidPoint(bullet.x, bullet.y)) {
        if (bullet.kind === 'shell') {
          this.enemyShellExplosion(bullet.x, bullet.y, bullet.splash);
        } else {
          this.particles.hitSpark(bullet.x, bullet.y, '#ffb347', 2);
        }
        remove = true;
      }

      if (
        !remove &&
        (bullet.x < this.camera.x - 30 ||
          bullet.x > this.camera.x + VIEW_W + 30 ||
          bullet.y < -40 ||
          bullet.y > VIEW_H + 24)
      ) {
        if (bullet.kind === 'shell' && bullet.y > VIEW_H) {
          this.enemyShellExplosion(bullet.x, HAZARD_Y + 2, bullet.splash);
        }
        remove = true;
      }

      if (!remove && bullet.life <= 0) {
        if (bullet.kind === 'shell') {
          this.enemyShellExplosion(bullet.x, Math.min(bullet.y, HAZARD_Y + 2), bullet.splash);
        }
        remove = true;
      }

      if (remove) bullets.splice(i, 1);
    }
  }

  private enemyShellExplosion(x: number, y: number, radius: number): void {
    this.particles.explode(x, y, 1.15);
    this.audio.playSfx('explosion');
    this.addShake(4.5, 0.2);
    for (const player of this.players) {
      if (!player.alive || player.invuln > 0 || this.godMode) continue;
      const hurtbox = player.getHurtbox();
      if (!hurtbox) continue;
      if (circleRectOverlap(x, y, radius, hurtbox)) player.die(this, 'hit');
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Collisions and pickups                                             */
  /* ------------------------------------------------------------------ */

  private handleContacts(): void {
    for (const enemy of this.enemies) {
      if (!enemy.alive || !enemy.contactDamage) continue;
      const hurtbox = enemy.getHurtbox();
      for (const player of this.players) {
        if (!player.alive || player.invuln > 0 || this.godMode) continue;
        const playerBox = player.getHurtbox();
        if (playerBox && rectsOverlap(hurtbox, playerBox)) player.die(this, 'hit');
      }
    }
    if (this.boss && !this.boss.dying) {
      const bossBox = this.boss.getContactBox();
      for (const player of this.players) {
        if (!player.alive || player.invuln > 0 || this.godMode) continue;
        const playerBox = player.getHurtbox();
        if (playerBox && rectsOverlap(bossBox, playerBox)) player.die(this, 'hit');
      }
    }
  }

  private updatePickups(dt: number): void {
    for (const pickup of this.pickups) {
      if (!pickup.alive) continue;
      pickup.update(dt, this);
      if (!pickup.alive) continue;
      for (const player of this.players) {
        if (!player.alive) continue;
        const box = player.getHurtbox();
        if (!box) continue;
        if (!circleRectOverlap(pickup.x, pickup.y, 11, box)) continue;

        if (pickup.kind === 'life') {
          player.addLife();
          this.audio.playSfx('oneUp');
          this.particles.addPopup(player.x, player.y - 36, '1UP', '#ffd166');
        } else if (pickup.weapon) {
          player.equipWeapon(pickup.weapon);
          this.audio.playSfx('weapon');
          this.particles.addPopup(
            player.x,
            player.y - 36,
            WEAPON_LABEL[pickup.weapon],
            WEAPONS[pickup.weapon].color,
          );
        }
        pickup.alive = false;
        break;
      }
    }
  }

  private cleanupEntities(): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (!this.enemies[i].alive) this.enemies.splice(i, 1);
    }
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      if (!this.pickups[i].alive) this.pickups.splice(i, 1);
    }
  }

  private cleanupAfterBossDefeat(): void {
    for (const enemy of this.enemies) {
      if (enemy.alive) this.particles.explode(enemy.x, enemy.y - 8, 0.72);
    }
    this.enemies.length = 0;
    this.enemyBullets.length = 0;
    this.playerBullets.length = 0;
    this.pickups.length = 0;
    this.pendingSpawns.length = 0;
  }

  /* ------------------------------------------------------------------ */
  /*  Kills, damage and scoring                                          */
  /* ------------------------------------------------------------------ */

  private awardScore(
    player: Player,
    amount: number,
    x?: number,
    y?: number,
    showPopup = true,
  ): void {
    player.score += amount;
    if (showPopup && x !== undefined && y !== undefined) {
      this.particles.addPopup(x, y, `+${amount}`, '#ffe9a3');
    }
    while (player.score >= player.nextExtraLife) {
      player.nextExtraLife += EXTRA_LIFE_EVERY;
      player.addLife();
      this.audio.playSfx('oneUp');
      this.particles.addPopup(player.x, player.y - 36, '1UP', '#ffd166');
    }
  }

  onEnemyKilled(enemy: Enemy, ownerHint: 0 | 1 | null, _hitX: number, _hitY: number): void {
    const owner = ownerHint ?? enemy.lastHitBy ?? 0;
    const player = this.players.find((p) => p.index === owner) ?? this.players[0];
    if (player) this.awardScore(player, SCORES[enemy.kind], enemy.x, enemy.y - 14);
    this.kills += 1;
    const x = enemy.x;
    const y = enemy.y;

    switch (enemy.kind) {
      case 'soldier':
      case 'elite':
      case 'runner':
        this.particles.explode(x, y - 10, 0.72);
        this.particles.smoke(x, y - 18, 3, '#6a5e55', 0.4, -22, 0.35);
        this.audio.playSfx('hit');
        break;
      case 'turret':
      case 'mortar':
        this.particles.explode(x, y - 10, 1.15);
        this.audio.playSfx('explosion');
        this.addShake(2.5, 0.16);
        break;
      case 'drone':
        this.particles.explode(x, y, 0.9);
        this.audio.playSfx('explosion');
        break;
      case 'pod':
        this.particles.explode(x, y, 0.9);
        this.audio.playSfx('explosion');
        this.dropPickup(enemy);
        break;
      case 'crate':
        this.audio.playSfx('crate');
        this.particles.smoke(x, y - 8, 3, '#7c5e40', 0.5, -12, 0.4);
        this.particles.hitSpark(x, y - 9, '#d9b070', 5);
        this.dropPickup(enemy);
        break;
      case 'barrel': {
        this.particles.explode(x, y - 7, 1.35);
        this.audio.playSfx('explosion');
        this.addShake(5.5, 0.28);
        this.damageEnemiesInRadius(x, y - 7, 38, 3, owner);
        for (const playerInBlast of this.players) {
          if (!playerInBlast.alive || this.godMode) continue;
          const hurtbox = playerInBlast.getHurtbox();
          if (hurtbox && circleRectOverlap(x, y - 7, 38, hurtbox)) {
            playerInBlast.die(this, 'hit');
          }
        }
        break;
      }
    }
  }

  private dropPickup(enemy: Enemy): void {
    if (!enemy.drop) return;
    const isLife = enemy.drop === '1UP';
    const pickup = new Pickup(
      isLife ? 'life' : 'weapon',
      enemy.x,
      enemy.kind === 'crate' ? enemy.y - 10 : enemy.y,
      isLife ? undefined : (enemy.drop as WeaponId),
      Math.random() * 50 - 25,
      -85,
    );
    this.pickups.push(pickup);
  }

  onPlayerDied(player: Player, reason: 'hit' | 'fall'): void {
    if (reason === 'fall') {
      const color = this.stage.theme === 'fortress' ? '#ffb347' : '#9fe4e8';
      this.particles.splash(player.x, HAZARD_Y + 1, color);
      this.audio.playSfx(this.stage.theme === 'fortress' ? 'explosion' : 'splash');
    } else {
      this.particles.explode(player.x, player.y - 12, 1.3);
      this.audio.playSfx('playerDie');
      this.addShake(7, 0.28);
      this.flash('#ff5a3a', 0.12, 0.18);
    }

    if (this.players.every((p) => p.out)) {
      this.pendingSpawns.length = 0;
      if (!this.gameOverPending) {
        this.gameOverPending = true;
        this.gameOverTimer = 1.5;
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Boss lifecycle                                                     */
  /* ------------------------------------------------------------------ */

  private triggerBoss(): void {
    this.bossTriggered = true;
    this.pendingSpawns.length = 0;
    this.boss = createBoss(this.stage.boss, this.stage.bossX, this.stage.bossY, this.diff);
    this.audio.playSfx('warning');
    this.callbacks.onBossStart?.();
  }

  onBossDefeated(boss: Boss): void {
    if (this.bossDefeated) return;
    this.bossDefeated = true;
    this.clearTime = this.elapsed;
    this.gameOverPending = false;
    this.gameOverTimer = 0;
    this.pendingSpawns.length = 0;
    this.kills += 1;
    const owner = boss.lastHitBy ?? 0;
    const winner = this.players.find((p) => p.index === owner) ?? this.players[0];
    if (winner) {
      this.awardScore(winner, SCORES.boss, boss.x - 28, boss.y - 104);
    }
    for (const player of this.players) {
      player.score += 5000;
      while (player.score >= player.nextExtraLife) {
        player.nextExtraLife += EXTRA_LIFE_EVERY;
        player.addLife();
        this.audio.playSfx('oneUp');
        this.particles.addPopup(player.x, player.y - 36, '1UP', '#ffd166');
      }
      player.invuln = Math.max(player.invuln, 30);
    }
    this.audio.playSfx('bossDie');
    this.addShake(12, 0.55);
    this.flash('#fff1c2', 0.18, 0.3);
  }

  private triggerStageClear(): void {
    if (this.stageClearSignaled) return;
    this.stageClearSignaled = true;
    this.callbacks.onStageClear?.();
  }

  /* ------------------------------------------------------------------ */
  /*  Feedback helpers                                                   */
  /* ------------------------------------------------------------------ */

  addShake(magnitude: number, duration: number): void {
    if (!this.settings.screenShake) return;
    this.shakeMagnitude = Math.max(this.shakeMagnitude, magnitude);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  flash(color: string, alpha: number, duration = 0.25): void {
    this.flashColor = color;
    this.flashAlpha = alpha;
    this.flashTime = duration;
    this.flashDuration = duration;
  }

  private shakeOffset(): { x: number; y: number } {
    if (!this.settings.screenShake || this.shakeTime <= 0) return { x: 0, y: 0 };
    const intensity = this.shakeMagnitude * Math.min(1, this.shakeTime * 7);
    return {
      x: Math.round(Math.sin(this.time * 147) * intensity),
      y: Math.round(Math.cos(this.time * 173) * intensity * 0.7),
    };
  }

  /* ------------------------------------------------------------------ */
  /*  Rendering                                                          */
  /* ------------------------------------------------------------------ */

  draw(ctx: CanvasRenderingContext2D): void {
    ctx.imageSmoothingEnabled = false;
    const shake = this.shakeOffset();
    const camX = Math.round(this.camera.x);
    ctx.save();
    ctx.translate(shake.x, shake.y);
    drawBackdrop(ctx, this.backdrops[this.stage.backdropTheme], camX, this.time);
    ctx.save();
    ctx.translate(-camX, 0);
    drawStageTerrain(ctx, this.stage, this.stage.theme, this.camera.x, this.time);
    for (const pickup of this.pickups) pickup.draw(ctx);
    for (const enemy of this.enemies) if (enemy.alive) enemy.draw(ctx, this);
    if (this.boss) this.boss.draw(ctx, this);
    for (const player of this.players) player.draw(ctx, this);
    for (const bullet of this.playerBullets) drawPlayerBullet(ctx, bullet, this.time);
    for (const bullet of this.enemyBullets) drawEnemyBullet(ctx, bullet, this.time);
    this.particles.draw(ctx);
    this.particles.drawPopups(ctx);
    ctx.restore();
    ctx.restore();

    if (this.flashTime > 0) {
      const alpha = this.flashAlpha * clamp(this.flashTime / this.flashDuration, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.restore();
    }

    this.drawHud(ctx);
  }

  private drawPlayerHud(
    ctx: CanvasRenderingContext2D,
    player: Player,
    align: 'left' | 'right',
    anchorX: number,
  ): void {
    const totalWidth = 92;
    const x0 = align === 'left' ? anchorX : anchorX - totalWidth;
    const labelX = x0;
    const heartX = x0 + 14;
    const livesX = heartX + 9;
    const weaponX = livesX + 11 + 3;
    const scoreX = weaponX + 11 + 3;
    const accent = PLAYER_COLORS[player.index].accent;
    const dim = player.out;
    const labelColor = dim ? '#6d675a' : accent;
    const textColor = dim ? '#6d675a' : '#f4e9d4';
    const weaponColor = dim ? '#6d675a' : WEAPONS[player.weapon].color;

    drawPixelText(ctx, `P${player.index + 1}`, labelX, 3, labelColor, { shadow: '#050709' });
    drawHeart(ctx, heartX, 5, labelColor, 1, '#050709');
    drawPixelText(ctx, String(Math.min(99, player.lives)), livesX, 3, textColor, { shadow: '#050709' });
    px(ctx, weaponX, 3, 11, 11, weaponColor);
    px(ctx, weaponX + 1, 4, 9, 9, '#0a0e12');
    drawPixelText(ctx, player.weapon, weaponX + 3, 5, weaponColor, { shadow: '#050709' });
    drawPixelText(ctx, formatScore(player.score, 7), scoreX, 3, textColor, { shadow: '#050709' });
  }

  private drawHud(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.fillStyle = 'rgba(5, 9, 11, 0.66)';
    ctx.fillRect(0, 0, VIEW_W, HUD_H);
    ctx.fillStyle = 'rgba(255, 209, 102, 0.18)';
    ctx.fillRect(0, HUD_H, VIEW_W, 1);

    const leftAnchor = 5;
    const rightAnchor = VIEW_W - 5;
    if (this.players[0]) this.drawPlayerHud(ctx, this.players[0], 'left', leftAnchor);
    if (this.players[1]) this.drawPlayerHud(ctx, this.players[1], 'right', rightAnchor);

    const stageLabel = `STAGE ${this.stageIndex + 1}  ${this.stage.english}`;
    drawPixelText(ctx, stageLabel, VIEW_W / 2, 2, '#ffe7b0', { align: 'center', shadow: '#050709' });
    const barX = VIEW_W / 2 - 75;
    const barY = 12;
    const barW = 150;
    const barH = 3;
    px(ctx, barX - 1, barY - 1, barW + 2, barH + 2, '#030607');
    px(ctx, barX, barY, barW, barH, '#2a2118');
    const fraction = clamp(this.camera.x / Math.max(1, this.stage.cameraLockX), 0, 1);
    const fillW = Math.round(barW * fraction);
    if (fillW > 0) {
      px(ctx, barX, barY, fillW, barH, '#ffb347');
      px(ctx, barX, barY, fillW, 1, '#ffe7a0');
    }
    for (let i = 1; i < 4; i++) {
      px(ctx, barX + Math.round((barW * i) / 4), barY, 1, barH, '#0a0e10', 0.7);
    }

    if (this.boss) {
      const health = this.boss.getHealthFraction();
      drawPixelText(ctx, `BOSS  ${this.boss.englishName}`, VIEW_W / 2, 187, '#ffd166', {
        align: 'center',
        shadow: '#050709',
      });
      const bossBarX = VIEW_W / 2 - 86;
      const bossBarY = 199;
      const bossBarW = 172;
      const bossBarH = 5;
      px(ctx, bossBarX - 1, bossBarY - 1, bossBarW + 2, bossBarH + 2, '#d0a24a');
      px(ctx, bossBarX, bossBarY, bossBarW, bossBarH, '#1b0d0b');
      const fill = Math.round((bossBarW - 2) * health);
      if (fill > 0) {
        px(ctx, bossBarX + 1, bossBarY + 1, fill, bossBarH - 2, health < 0.25 ? '#ff4a38' : '#ff8a2a');
        px(ctx, bossBarX + 1, bossBarY + 1, fill, 1, '#ffe7a0');
      }
      for (let i = 1; i < 4; i++) {
        px(ctx, bossBarX + Math.round((bossBarW * i) / 4), bossBarY + 1, 1, bossBarH - 2, '#3c1b12', 0.9);
      }
    }

    if (this.boss && this.boss.introTimer > 0) {
      const blink = Math.floor(this.time * 9) % 2 === 0;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.fillRect(0, 76, VIEW_W, 58);
      ctx.fillStyle = 'rgba(255, 122, 47, 0.6)';
      ctx.fillRect(0, 76, VIEW_W, 2);
      ctx.fillRect(0, 132, VIEW_W, 2);
      drawPixelText(ctx, 'WARNING', VIEW_W / 2, 83, '#ff4c38', {
        align: 'center',
        scale: 3,
        shadow: '#320b09',
        alpha: blink ? 1 : 0.55,
      });
      drawPixelText(ctx, this.boss.englishName, VIEW_W / 2, 113, '#ffd166', {
        align: 'center',
        shadow: '#120b06',
        alpha: 0.92,
      });
    }

    ctx.restore();
  }

  /* ------------------------------------------------------------------ */
  /*  Small debug helpers used by the browser test harness               */
  /* ------------------------------------------------------------------ */

  debugAddScore(playerIndex: 0 | 1, amount: number): void {
    const player = this.players.find((p) => p.index === playerIndex);
    if (player) this.awardScore(player, amount, player.x, player.y - 30);
  }

  debugWarp(progressX: number): void {
    this.camera.x = clamp(progressX, 0, this.stage.cameraLockX);
    for (const player of this.players) {
      player.x = this.findSafeSpawnX(this.camera.x + 180 + player.index * 24);
      player.y = this.groundSurfaceAt(player.x) ?? 176;
      player.vx = 0;
      player.vy = 0;
      player.onGround = false;
    }
  }

  debugDamageBoss(amount: number): void {
    const boss = this.boss;
    if (!boss || boss.dying) return;
    // Scan the boss silhouette for exposed weak points. This is only used by
    // the automated browser checks; normal gameplay uses real projectiles.
    for (let pass = 0; pass < 8 && !boss.dying; pass++) {
      let found = false;
      for (let y = boss.y - 164; y <= boss.y && !boss.dying; y += 8) {
        for (let x = boss.x - 90; x <= boss.x + 64; x += 8) {
          const hit = boss.hitTest(x, y);
          if (hit && hit.weak) {
            boss.applyDamage(this, amount, 0, hit);
            found = true;
            if (boss.dying) return;
            break;
          }
        }
      }
      if (!found) return;
    }
  }
}

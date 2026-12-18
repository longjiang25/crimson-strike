import { pixelCircle, pixelEllipse, pixelRing, px } from './art';
import { drawPixelText, pixelTextWidth } from './font';
import { RNG, TAU } from './util';

export type ParticleKind = 'spark' | 'smoke' | 'ring' | 'debris' | 'glow' | 'drop';

export interface Particle {
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  gravity: number;
  drag: number;
  grow: number;
  alpha: number;
}

export interface Popup {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  text: string;
  color: string;
}

export interface ExplosionPalette {
  hot: string;
  mid: string;
  dark: string;
  smoke: string;
}

export const EXPLOSION_PALETTE: ExplosionPalette = {
  hot: '#fff3b0',
  mid: '#ffb347',
  dark: '#ff5a26',
  smoke: '#3d302d',
};

export const BLUE_EXPLOSION: ExplosionPalette = {
  hot: '#e6fbff',
  mid: '#7be3ff',
  dark: '#2b86c7',
  smoke: '#233442',
};

export class ParticleSystem {
  readonly particles: Particle[] = [];
  readonly popups: Popup[] = [];
  private rng = new RNG(0xc0ffee);
  private maxParticles = 700;

  clear(): void {
    this.particles.length = 0;
    this.popups.length = 0;
  }

  add(particle: Partial<Particle> & Pick<Particle, 'kind' | 'x' | 'y'>): Particle {
    if (this.particles.length >= this.maxParticles) {
      this.particles.splice(0, Math.ceil(this.maxParticles * 0.08));
    }
    const full: Particle = {
      kind: particle.kind,
      x: particle.x,
      y: particle.y,
      vx: particle.vx ?? 0,
      vy: particle.vy ?? 0,
      life: particle.life ?? 0.5,
      maxLife: particle.life ?? 0.5,
      size: particle.size ?? 1,
      color: particle.color ?? '#ffb347',
      gravity: particle.gravity ?? 0,
      drag: particle.drag ?? 0,
      grow: particle.grow ?? 0,
      alpha: particle.alpha ?? 1,
    };
    this.particles.push(full);
    return full;
  }

  sparks(x: number, y: number, count: number, colors: string[], speed = 110, angle = 0, spread = TAU): void {
    for (let i = 0; i < count; i++) {
      const a = angle + this.rng.range(-spread / 2, spread / 2);
      const s = speed * this.rng.range(0.35, 1);
      this.add({
        kind: 'spark',
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: this.rng.range(0.18, 0.48),
        size: this.rng.chance(0.3) ? 2 : 1,
        color: this.rng.pick(colors),
        gravity: 90,
        drag: 2.4,
      });
    }
  }

  muzzle(x: number, y: number, angle: number, color: string): void {
    for (let i = 0; i < 4; i++) {
      const a = angle + this.rng.range(-0.3, 0.3);
      const s = this.rng.range(40, 150);
      this.add({
        kind: 'spark',
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: this.rng.range(0.04, 0.1),
        size: i === 0 ? 3 : 2,
        color: i === 0 ? '#fff8d6' : color,
        gravity: 0,
        drag: 3,
      });
    }
    this.add({
      kind: 'glow',
      x: x + Math.cos(angle) * 2,
      y: y + Math.sin(angle) * 2,
      life: 0.07,
      size: 5,
      color,
      alpha: 0.45,
    });
  }

  hitSpark(x: number, y: number, color = '#fff3b0', count = 5): void {
    this.sparks(x, y, count, [color, '#ffd166', '#ff8a3a'], 125);
    this.add({ kind: 'glow', x, y, life: 0.09, size: 5, color, alpha: 0.4 });
  }

  smoke(x: number, y: number, size: number, color: string, life = 0.5, rise = -18, alpha = 0.5): void {
    this.add({
      kind: 'smoke',
      x,
      y,
      vx: this.rng.range(-8, 8),
      vy: rise * this.rng.range(0.6, 1.2),
      life,
      size,
      color,
      gravity: -10,
      drag: 1.4,
      grow: 1.6,
      alpha,
    });
  }

  explode(x: number, y: number, power = 1, palette: ExplosionPalette = EXPLOSION_PALETTE): void {
    const count = Math.round(8 * power);
    this.sparks(x, y, count, [palette.hot, palette.mid, palette.dark], 150 * Math.sqrt(power));
    this.add({
      kind: 'ring',
      x,
      y,
      life: 0.32,
      size: 18 * power,
      color: palette.hot,
      alpha: 0.8,
    });
    this.add({
      kind: 'glow',
      x,
      y,
      life: 0.26,
      size: 17 * power,
      color: palette.mid,
      alpha: 0.55,
    });
    for (let i = 0; i < Math.round(4 * power); i++) {
      this.smoke(
        x + this.rng.range(-10 * power, 10 * power),
        y + this.rng.range(-10 * power, 6 * power),
        this.rng.range(4, 8) * power,
        i % 2 === 0 ? palette.smoke : '#5c463a',
        this.rng.range(0.45, 0.9),
        -20,
        0.42,
      );
    }
    for (let i = 0; i < Math.round(4 * power); i++) {
      const a = this.rng.range(0, TAU);
      const s = this.rng.range(50, 130) * Math.sqrt(power);
      this.add({
        kind: 'debris',
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 60,
        life: this.rng.range(0.4, 0.8),
        size: this.rng.range(1, 2.5),
        color: this.rng.pick([palette.dark, '#4a3a34', palette.smoke]),
        gravity: 380,
        drag: 1,
      });
    }
  }

  bigExplosion(x: number, y: number, palette: ExplosionPalette = EXPLOSION_PALETTE): void {
    this.explode(x, y, 2.4, palette);
    this.sparks(x, y, 26, [palette.hot, palette.mid, palette.dark], 240);
    this.add({ kind: 'ring', x, y, life: 0.5, size: 46, color: palette.mid, alpha: 0.55 });
  }

  splash(x: number, y: number, color = '#9fe4e8'): void {
    for (let i = 0; i < 18; i++) {
      const a = -Math.PI / 2 + this.rng.range(-1.1, 1.1);
      const s = this.rng.range(50, 170);
      this.add({
        kind: 'drop',
        x: x + this.rng.range(-8, 8),
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: this.rng.range(0.3, 0.7),
        size: this.rng.chance(0.4) ? 2 : 1,
        color: i % 3 === 0 ? '#ffffff' : color,
        gravity: 360,
        drag: 0.6,
      });
    }
    this.add({ kind: 'ring', x, y, life: 0.35, size: 22, color: '#d9f4f1', alpha: 0.45 });
  }

  emberTrail(x: number, y: number, color: string): void {
    this.add({
      kind: 'glow',
      x,
      y,
      vx: this.rng.range(-6, 6),
      vy: this.rng.range(-4, 4),
      life: 0.18,
      size: this.rng.range(2, 4),
      color,
      alpha: 0.35,
    });
  }

  addPopup(x: number, y: number, text: string, color = '#ffe9a3'): void {
    this.popups.push({
      x,
      y,
      life: 0.95,
      maxLife: 0.95,
      text,
      color,
    });
    if (this.popups.length > 30) this.popups.shift();
  }

  update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      if (p.drag > 0) {
        const f = Math.max(0, 1 - p.drag * dt);
        p.vx *= f;
        p.vy *= f;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'smoke') p.size += p.grow * dt;
    }
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const popup = this.popups[i];
      popup.life -= dt;
      popup.y -= 22 * dt;
      if (popup.life <= 0) this.popups.splice(i, 1);
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      const t = Math.max(0, p.life / p.maxLife);
      const alpha = t * p.alpha;
      if (p.kind === 'ring') {
        pixelRing(ctx, p.x, p.y, p.size * (1 - t), 1.5, p.color, alpha);
      } else if (p.kind === 'smoke') {
        pixelEllipse(ctx, p.x, p.y, p.size, p.size * 0.72, p.color, alpha * 0.65);
      } else if (p.kind === 'glow') {
        pixelCircle(ctx, p.x, p.y, p.size, p.color, alpha * 0.4);
      } else if (p.kind === 'spark' || p.kind === 'drop') {
        const size = Math.max(1, Math.round(p.size));
        px(ctx, p.x, p.y, size, size, p.color, Math.min(1, alpha * 1.3));
      } else if (p.kind === 'debris') {
        px(ctx, p.x, p.y, Math.max(1, p.size), Math.max(1, p.size), p.color, alpha);
      }
    }
  }

  drawPopups(ctx: CanvasRenderingContext2D): void {
    for (const popup of this.popups) {
      const t = Math.max(0, popup.life / popup.maxLife);
      const alpha = t > 0.5 ? 1 : t * 2;
      const width = pixelTextWidth(popup.text, 1);
      drawPixelText(ctx, popup.text, popup.x - width / 2, popup.y, popup.color, {
        shadow: '#0a0b0f',
        alpha,
      });
    }
  }
}

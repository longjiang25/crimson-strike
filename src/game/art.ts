import {
  CHARACTER_UPPER,
  GUN_FRAME,
  LOWER_IDLE,
  LOWER_JUMP,
  LOWER_RUN_A,
  LOWER_RUN_B,
  LOWER_RUN_C,
  PRONE_FRAME,
} from './sprite-data';

export interface Sprite {
  canvas: HTMLCanvasElement;
  w: number;
  h: number;
}

type Palette = Record<string, string>;

export interface CharacterSprites {
  stand: Sprite;
  run: Sprite[];
  jump: Sprite;
  prone: Sprite;
  gun: Sprite;
  palette: Palette;
}

const HERO_BASE: Palette = {
  k: '#17121d',
  K: '#17121d',
  a: '#3d8fe2',
  s: '#f3b78b',
  w: '#f2ead6',
  c: '#c7bb9e',
  p: '#30425b',
  o: '#8b5a2f',
};

export const HERO_PALETTES: [Palette, Palette] = [
  { ...HERO_BASE },
  { ...HERO_BASE, a: '#e1463c', p: '#44313c', o: '#7b4a2a' },
];

export const ENEMY_PALETTES: Record<'soldier' | 'elite' | 'runner', Palette> = {
  soldier: {
    k: '#15131a',
    K: '#15131a',
    a: '#7f8b4c',
    s: '#d9a476',
    w: '#697a45',
    c: '#485329',
    p: '#333b26',
    o: '#3a2c1e',
  },
  elite: {
    k: '#15131a',
    K: '#15131a',
    a: '#b0452f',
    s: '#dba77a',
    w: '#4b5057',
    c: '#30353a',
    p: '#262b34',
    o: '#211c1a',
  },
  runner: {
    k: '#15131a',
    K: '#15131a',
    a: '#b99654',
    s: '#d7a273',
    w: '#b4a06c',
    c: '#7e724a',
    p: '#4b4533',
    o: '#2f2418',
  },
};

const GUN_PALETTE: Palette = {
  k: '#15121c',
  h: '#a5a9b8',
  g: '#3a3b48',
};

const ENEMY_GUN_PALETTE: Palette = {
  k: '#15131a',
  h: '#aba78a',
  g: '#3b392e',
};

function compose(top: string[], bottom: string[]): string[] {
  return [...top, ...bottom];
}

export function makeSprite(rows: string[], palette: Palette, name = 'sprite'): Sprite {
  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  if (width === 0) throw new Error(`${name}: empty sprite rows`);
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].length !== width) {
      throw new Error(`${name}: row ${i} has length ${rows[i].length}, expected ${width}`);
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  ctx.imageSmoothingEnabled = false;
  for (let y = 0; y < height; y++) {
    const row = rows[y];
    for (let x = 0; x < width; x++) {
      const ch = row[x];
      if (ch === '.' || ch === ' ') continue;
      const color = palette[ch];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return { canvas, w: width, h: height };
}

function buildCharacter(palette: Palette, gunPalette: Palette): CharacterSprites {
  const body = (lower: string[], name: string): Sprite =>
    makeSprite(compose(CHARACTER_UPPER, lower), palette, name);
  return {
    stand: body(LOWER_IDLE, 'character-stand'),
    run: [
      body(LOWER_RUN_A, 'character-run-a'),
      body(LOWER_RUN_B, 'character-run-b'),
      body(LOWER_RUN_C, 'character-run-c'),
      body(LOWER_RUN_B, 'character-run-b2'),
    ],
    jump: body(LOWER_JUMP, 'character-jump'),
    prone: makeSprite(PRONE_FRAME, palette, 'character-prone'),
    gun: makeSprite(GUN_FRAME, gunPalette, 'character-gun'),
    palette,
  };
}

export interface SpriteLibrary {
  heroes: [CharacterSprites, CharacterSprites];
  soldier: CharacterSprites;
  elite: CharacterSprites;
  runner: CharacterSprites;
}

export function createSpriteLibrary(): SpriteLibrary {
  return {
    heroes: [
      buildCharacter(HERO_PALETTES[0], GUN_PALETTE),
      buildCharacter(HERO_PALETTES[1], GUN_PALETTE),
    ],
    soldier: buildCharacter(ENEMY_PALETTES.soldier, ENEMY_GUN_PALETTE),
    elite: buildCharacter(ENEMY_PALETTES.elite, ENEMY_GUN_PALETTE),
    runner: buildCharacter(ENEMY_PALETTES.runner, ENEMY_GUN_PALETTE),
  };
}

/* ------------------------------------------------------------------ */
/*  Pixel primitives                                                   */
/* ------------------------------------------------------------------ */

export function px(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  alpha = 1,
): void {
  const prev = ctx.globalAlpha;
  if (alpha !== 1) ctx.globalAlpha = prev * alpha;
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  ctx.globalAlpha = prev;
}

export function pixelEllipse(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: string,
  alpha = 1,
): void {
  const prev = ctx.globalAlpha;
  if (alpha !== 1) ctx.globalAlpha = prev * alpha;
  ctx.fillStyle = color;
  const icx = Math.round(cx);
  const icy = Math.round(cy);
  const irx = Math.max(0, Math.round(rx));
  const iry = Math.max(0, Math.round(ry));
  for (let dy = -iry; dy <= iry; dy++) {
    const ratio = iry === 0 ? 0 : dy / iry;
    const half = Math.floor(irx * Math.sqrt(Math.max(0, 1 - ratio * ratio)));
    ctx.fillRect(icx - half, icy + dy, half * 2 + 1, 1);
  }
  ctx.globalAlpha = prev;
}

export function pixelCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string,
  alpha = 1,
): void {
  pixelEllipse(ctx, cx, cy, r, r, color, alpha);
}

export function pixelRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  thickness: number,
  color: string,
  alpha = 1,
): void {
  const prev = ctx.globalAlpha;
  if (alpha !== 1) ctx.globalAlpha = prev * alpha;
  ctx.fillStyle = color;
  const icx = Math.round(cx);
  const icy = Math.round(cy);
  const outer = Math.max(0, Math.round(r));
  const inner = Math.max(0, Math.round(r - thickness));
  for (let dy = -outer; dy <= outer; dy++) {
    const ratio = outer === 0 ? 0 : dy / outer;
    const half = Math.floor(outer * Math.sqrt(Math.max(0, 1 - ratio * ratio)));
    let innerHalf = -1;
    if (Math.abs(dy) <= inner) {
      const innerRatio = inner === 0 ? 0 : dy / inner;
      innerHalf = Math.floor(inner * Math.sqrt(Math.max(0, 1 - innerRatio * innerRatio)));
    }
    if (innerHalf < 0) {
      ctx.fillRect(icx - half, icy + dy, half * 2 + 1, 1);
    } else {
      const leftWidth = half - innerHalf;
      if (leftWidth > 0) {
        ctx.fillRect(icx - half, icy + dy, leftWidth, 1);
        ctx.fillRect(icx + innerHalf + 1, icy + dy, leftWidth, 1);
      }
    }
  }
  ctx.globalAlpha = prev;
}

export function pixelLine(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: string,
  alpha = 1,
): void {
  const prev = ctx.globalAlpha;
  if (alpha !== 1) ctx.globalAlpha = prev * alpha;
  ctx.fillStyle = color;
  let x = Math.round(x0);
  let y = Math.round(y0);
  const ex = Math.round(x1);
  const ey = Math.round(y1);
  const dx = Math.abs(ex - x);
  const dy = Math.abs(ey - y);
  const sx = x < ex ? 1 : -1;
  const sy = y < ey ? 1 : -1;
  let err = dx - dy;
  for (let i = 0; i < 600; i++) {
    ctx.fillRect(x, y, 1, 1);
    if (x === ex && y === ey) break;
    const e2 = err * 2;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
    }
  }
  ctx.globalAlpha = prev;
}

export function drawSprite(
  ctx: CanvasRenderingContext2D,
  sprite: Sprite,
  x: number,
  y: number,
  options: { flipX?: boolean; alpha?: number; scale?: number } = {},
): void {
  const scale = options.scale ?? 1;
  const prevAlpha = ctx.globalAlpha;
  if (options.alpha !== undefined) ctx.globalAlpha = prevAlpha * options.alpha;
  if (options.flipX) {
    ctx.save();
    ctx.translate(Math.round(x) + Math.round(sprite.w * scale), Math.round(y));
    ctx.scale(-1, 1);
    ctx.drawImage(
      sprite.canvas,
      0,
      0,
      sprite.w,
      sprite.h,
      0,
      0,
      sprite.w * scale,
      sprite.h * scale,
    );
    ctx.restore();
  } else {
    ctx.drawImage(
      sprite.canvas,
      0,
      0,
      sprite.w,
      sprite.h,
      Math.round(x),
      Math.round(y),
      sprite.w * scale,
      sprite.h * scale,
    );
  }
  ctx.globalAlpha = prevAlpha;
}

/**
 * Draws the rifle sprite so its muzzle points along `angle`.
 * The sprite is mirrored vertically when aiming left so the grip stays
 * underneath the barrel.
 */
export function drawGun(
  ctx: CanvasRenderingContext2D,
  gun: Sprite,
  x: number,
  y: number,
  angle: number,
  scale = 1,
): void {
  const prev = ctx.globalAlpha;
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.rotate(angle);
  if (Math.cos(angle) < 0) ctx.scale(1, -1);
  if (scale !== 1) ctx.scale(scale, scale);
  ctx.drawImage(gun.canvas, -3, -2);
  ctx.restore();
  ctx.globalAlpha = prev;
}

const whiteCache = new WeakMap<HTMLCanvasElement, Sprite>();

/** A pure-white silhouette used for enemy hit flashes. */
export function whiteSprite(sprite: Sprite): Sprite {
  const cached = whiteCache.get(sprite.canvas);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = sprite.w;
  canvas.height = sprite.h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sprite.canvas, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, sprite.w, sprite.h);
  const result: Sprite = { canvas, w: sprite.w, h: sprite.h };
  whiteCache.set(sprite.canvas, result);
  return result;
}

export function withAlpha(ctx: CanvasRenderingContext2D, alpha: number, fn: () => void): void {
  const prev = ctx.globalAlpha;
  ctx.globalAlpha = prev * alpha;
  fn();
  ctx.globalAlpha = prev;
}

export function drawShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  alpha = 0.25,
): void {
  pixelEllipse(ctx, x, y, width / 2, 2, '#05090a', alpha);
}

// Re-exported here so callers can keep their art imports in one place.
export { LOWER_RUN_A, LOWER_RUN_B, LOWER_RUN_C, LOWER_IDLE, LOWER_JUMP, PRONE_FRAME, GUN_FRAME };

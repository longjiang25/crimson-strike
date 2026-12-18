import { GROUND_Y, HAZARD_Y, VIEW_H, VIEW_W } from './constants';
import { pixelCircle, pixelEllipse, pixelLine, px } from './art';
import type {
  Backdrop,
  BackdropLayer,
  DecoDef,
  GroundSegment,
  PlatformDef,
  StageDef,
  TerrainTheme,
  ThemeId,
} from './types';
import { RNG, TAU, hash2 } from './util';

export type { Backdrop } from './types';

const LAYER_W = 768;

function makeCanvas(width = LAYER_W, height = VIEW_H): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function makeLayer(seed: number, draw: (ctx: CanvasRenderingContext2D, rng: RNG) => void): HTMLCanvasElement {
  const canvas = makeCanvas();
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  ctx.imageSmoothingEnabled = false;
  draw(ctx, new RNG(seed));
  return canvas;
}

interface JungleStyle {
  id: ThemeId;
  sky: string[];
  sun: {
    x: number;
    y: number;
    r: number;
    core: string;
    inner: string;
    glow: string;
    slits: number;
  };
  cloud: { light: string; mid: string; dark: string; alpha: number; count: number; yMin: number; yMax: number };
  mountain: {
    far: string;
    farRim: string;
    near: string;
    nearRim: string;
    farBase: number;
    farAmp: number;
    nearBase: number;
    nearAmp: number;
  };
  haze: { color: string; alpha: number };
  trees: {
    back: string;
    backLight: string;
    front: string;
    frontLight: string;
    trunk: string;
    trunkLight: string;
    vine: string;
  };
  near: { dark: string; mid: string; light: string };
  ambient: 'fireflies' | 'motes';
  birds: boolean;
}

const JUNGLE_DUSK: JungleStyle = {
  id: 'jungle',
  sky: [
    '#111124',
    '#1c1430',
    '#2a1737',
    '#3d1c3e',
    '#552143',
    '#722a45',
    '#933543',
    '#b64441',
    '#d8573d',
    '#ed703e',
    '#f78c49',
    '#ffab5b',
  ],
  sun: { x: 302, y: 132, r: 42, core: '#ffd47f', inner: '#fff0bd', glow: '#ff8a3a', slits: 4 },
  cloud: { light: '#f59c68', mid: '#bd665a', dark: '#773852', alpha: 0.5, count: 7, yMin: 50, yMax: 116 },
  mountain: {
    far: '#34183c',
    farRim: '#6e2a49',
    near: '#482043',
    nearRim: '#a13f48',
    farBase: 148,
    farAmp: 44,
    nearBase: 162,
    nearAmp: 31,
  },
  haze: { color: '#ff9a5a', alpha: 0.032 },
  trees: {
    back: '#1c3a39',
    backLight: '#285148',
    front: '#0f2b2c',
    frontLight: '#1a3e35',
    trunk: '#0b2322',
    trunkLight: '#15332e',
    vine: '#12352c',
  },
  near: { dark: '#061513', mid: '#0a201c', light: '#123027' },
  ambient: 'fireflies',
  birds: true,
};

const JUNGLE_DAWN: JungleStyle = {
  id: 'dawn',
  sky: [
    '#1d2c50',
    '#2d3b60',
    '#494a74',
    '#6b577f',
    '#906a87',
    '#b67c8b',
    '#d89787',
    '#eeb47f',
    '#ffd08e',
    '#ffe2a6',
    '#fff0c4',
    '#fff9e2',
  ],
  sun: { x: 306, y: 114, r: 52, core: '#fff1b8', inner: '#fffbe8', glow: '#ffd48a', slits: 2 },
  cloud: { light: '#ffd6b4', mid: '#e5a290', dark: '#a27486', alpha: 0.52, count: 7, yMin: 48, yMax: 112 },
  mountain: {
    far: '#4b4f76',
    farRim: '#85749b',
    near: '#3e5069',
    nearRim: '#9b8589',
    farBase: 146,
    farAmp: 38,
    nearBase: 160,
    nearAmp: 27,
  },
  haze: { color: '#ffe0a8', alpha: 0.04 },
  trees: {
    back: '#2b5a47',
    backLight: '#3f7358',
    front: '#1e4739',
    frontLight: '#2e5e4a',
    trunk: '#17332b',
    trunkLight: '#25473c',
    vine: '#285743',
  },
  near: { dark: '#0f2b22', mid: '#173a2c', light: '#254f3b' },
  ambient: 'motes',
  birds: true,
};

interface FactoryStyle {
  sky: string[];
  glow: string;
  cloud: { light: string; mid: string; dark: string; alpha: number; count: number };
  haze: { color: string; alpha: number };
  far: { main: string; mid: string; rim: string; light: string; hot: string; smoke: string; smokeLight: string };
  mid: { dark: string; body: string; light: string; rim: string; amber: string; hot: string };
  near: { dark: string; mid: string; light: string; rivet: string };
}

const FACTORY: FactoryStyle = {
  sky: [
    '#03050b',
    '#050810',
    '#080b15',
    '#0d0e1a',
    '#14101c',
    '#1d121d',
    '#28141e',
    '#36171d',
    '#471a1b',
    '#5b1e18',
    '#702516',
    '#882e15',
  ],
  glow: '#ff6a2a',
  cloud: { light: '#342633', mid: '#201925', dark: '#100e18', alpha: 0.72, count: 6 },
  haze: { color: '#ff5a26', alpha: 0.028 },
  far: {
    main: '#090a13',
    mid: '#11121d',
    rim: '#241922',
    light: '#ff8a2a',
    hot: '#ffd27a',
    smoke: '#18131f',
    smokeLight: '#34232c',
  },
  mid: {
    dark: '#070a11',
    body: '#131722',
    light: '#252b37',
    rim: '#3a2023',
    amber: '#ff8a2a',
    hot: '#ffd27a',
  },
  near: { dark: '#04070d', mid: '#080b13', light: '#111621', rivet: '#1d2431' },
};

/* ------------------------------------------------------------------ */
/*  Sky / atmosphere layers                                            */
/* ------------------------------------------------------------------ */

function drawBandedSky(ctx: CanvasRenderingContext2D, colors: string[]): void {
  const bandHeight = VIEW_H / colors.length;
  for (let i = 0; i < colors.length; i++) {
    const y = Math.floor(i * bandHeight);
    const nextY = Math.floor((i + 1) * bandHeight);
    px(ctx, 0, y, VIEW_W, nextY - y, colors[i]);
    if (i < colors.length - 1) {
      const next = colors[i + 1];
      const yy = nextY - 3;
      for (let row = 0; row < 3; row++) {
        for (let x = (row % 2); x < VIEW_W; x += 2) {
          if ((x / 2 + row + i) % 3 === 0) {
            px(ctx, x, yy + row, 1, 1, next);
          }
        }
      }
    }
  }
}

function createSunLayer(style: JungleStyle): HTMLCanvasElement {
  return makeLayer(0x51a, (ctx) => {
    const { x, y, r, core, inner, glow, slits } = style.sun;
    // soft halo rings
    for (let i = 5; i >= 1; i--) {
      pixelCircle(ctx, x, y, r + i * 9, glow, 0.045);
    }
    pixelCircle(ctx, x, y, r, core);
    pixelCircle(ctx, x, y, Math.round(r * 0.8), inner);
    pixelCircle(ctx, x, y, Math.round(r * 0.48), '#fffbe9', 0.7);
    // retro horizontal slits across the lower half
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000';
    for (let i = 0; i < slits; i++) {
      const dy = Math.round(r * 0.2 + i * Math.max(5, r / 9));
      if (dy >= r) break;
      const half = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)));
      ctx.fillRect(x - half, y + dy, half * 2 + 1, i === slits - 1 ? 4 : 2);
    }
    ctx.restore();
  });
}

function drawCloudShape(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  colors: { light: string; mid: string; dark: string },
  alpha: number,
): void {
  const prev = ctx.globalAlpha;
  ctx.globalAlpha = alpha;
  pixelEllipse(ctx, x, y + height * 0.45, width * 0.5, height * 0.45, colors.dark);
  pixelEllipse(ctx, x - width * 0.25, y + height * 0.2, width * 0.28, height * 0.55, colors.mid);
  pixelEllipse(ctx, x + width * 0.12, y, width * 0.38, height * 0.62, colors.mid);
  pixelEllipse(ctx, x + width * 0.32, y + height * 0.35, width * 0.24, height * 0.4, colors.dark);
  pixelEllipse(ctx, x - width * 0.1, y - height * 0.1, width * 0.25, height * 0.32, colors.light);
  pixelEllipse(ctx, x + width * 0.18, y - height * 0.18, width * 0.2, height * 0.28, colors.light);
  ctx.globalAlpha = prev;
}

function createCloudLayer(style: JungleStyle): HTMLCanvasElement {
  return makeLayer(0xc10d, (ctx, rng) => {
    for (let i = 0; i < style.cloud.count; i++) {
      const x = rng.range(0, LAYER_W);
      const y = rng.range(style.cloud.yMin, style.cloud.yMax);
      const w = rng.range(90, 210);
      const h = rng.range(12, 28);
      const alpha = style.cloud.alpha * rng.range(0.7, 1.1);
      const draw = (ox: number): void =>
        drawCloudShape(
          ctx,
          ox,
          y,
          w,
          h,
          { light: style.cloud.light, mid: style.cloud.mid, dark: style.cloud.dark },
          alpha,
        );
      draw(x);
      draw(x - LAYER_W);
      draw(x + LAYER_W);
    }
    // thin high-altitude streaks
    for (let i = 0; i < 8; i++) {
      const x = rng.range(0, LAYER_W);
      const y = rng.range(30, 90);
      const w = rng.range(30, 90);
      px(ctx, x, y, w, 1, style.cloud.light, 0.16);
      px(ctx, x + 10, y + 2, w * 0.6, 1, style.cloud.mid, 0.12);
    }
  });
}

function paintRidge(
  ctx: CanvasRenderingContext2D,
  base: number,
  amp: number,
  color: string,
  rim: string,
  seed: number,
): void {
  const rng = new RNG(seed);
  const parts = [
    { k: 2, weight: 0.42, phase: rng.next() },
    { k: 3, weight: 0.28, phase: rng.next() },
    { k: 5, weight: 0.17, phase: rng.next() },
    { k: 7, weight: 0.09, phase: rng.next() },
    { k: 11, weight: 0.04, phase: rng.next() },
  ];
  const heights = new Int16Array(LAYER_W);
  for (let x = 0; x < LAYER_W; x++) {
    let value = 0;
    for (const part of parts) {
      const t = ((x / LAYER_W) * part.k + part.phase) % 1;
      const tri = 1 - Math.abs(2 * t - 1);
      value += tri * part.weight;
    }
    heights[x] = Math.round(base - value * amp);
  }
  for (let x = 0; x < LAYER_W; x++) {
    const y = heights[x];
    px(ctx, x, y, 1, VIEW_H - y, color);
    px(ctx, x, y, 1, Math.max(1, Math.round((VIEW_H - y) * 0.018)), rim, 0.65);
    if (hash2(x, y, seed) > 0.92) {
      px(ctx, x, y + 1, 1, rng.int(2, 6), rim, 0.2);
    }
  }
}

function createMountainLayer(style: JungleStyle): HTMLCanvasElement {
  return makeLayer(0x34a1, (ctx) => {
    const m = style.mountain;
    paintRidge(ctx, m.farBase, m.farAmp, m.far, m.farRim, 0x22a);
    paintRidge(ctx, m.nearBase, m.nearAmp, m.near, m.nearRim, 0x77b);
    // a low valley haze band
    for (let i = 0; i < 6; i++) {
      px(ctx, 0, 150 + i * 4, LAYER_W, 2, style.haze.color, style.haze.alpha * (1 + i * 0.25));
    }
  });
}

function drawJungleTree(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  height: number,
  seed: number,
  colors: { base: string; light: string; trunk: string; trunkLight: string; vine: string },
  wrapWidth: number,
): void {
  const crownRx = height * 0.27;
  const drawOne = (ox: number): void => {
    const rng = new RNG(seed);
    const trunkW = Math.max(3, Math.round(height * 0.05));
    const topY = baseY - height;
    const trunkTop = topY + height * 0.24;
    px(ctx, ox - trunkW / 2, trunkTop, trunkW, baseY - trunkTop, colors.trunk);
    px(ctx, ox - trunkW / 2, trunkTop, 1, baseY - trunkTop, colors.trunkLight, 0.8);
    // a couple of crooked branches
    for (let b = 0; b < 3; b++) {
      const by = trunkTop + rng.range(0, height * 0.2);
      const dir = rng.chance(0.5) ? -1 : 1;
      pixelLine(
        ctx,
        ox,
        by,
        ox + dir * rng.range(height * 0.12, height * 0.3),
        by - rng.range(height * 0.1, height * 0.22),
        colors.trunk,
      );
    }
    // canopy clumps
    const clumps = 10;
    for (let j = 0; j < clumps; j++) {
      const angle = rng.range(0, TAU);
      const dist = rng.range(0, crownRx * 0.7);
      const cx = ox + Math.cos(angle) * dist * 1.3;
      const cy = topY + height * 0.2 + Math.sin(angle) * dist * 0.55;
      const rx = crownRx * rng.range(0.45, 0.85);
      const ry = crownRx * rng.range(0.25, 0.45);
      pixelEllipse(ctx, cx, cy, rx, ry, colors.base);
    }
    // sun-kissed upper clumps
    for (let j = 0; j < 5; j++) {
      const cx = ox + rng.range(-crownRx * 0.5, crownRx * 0.65);
      const cy = topY + height * rng.range(0.08, 0.2);
      pixelEllipse(ctx, cx, cy, crownRx * rng.range(0.28, 0.5), crownRx * rng.range(0.12, 0.22), colors.light, 0.55);
    }
    // hanging vines
    for (let j = 0; j < 4; j++) {
      const vx = ox + rng.range(-crownRx, crownRx);
      const vy = topY + height * rng.range(0.22, 0.3);
      const len = rng.range(height * 0.1, height * 0.38);
      pixelLine(ctx, vx, vy, vx + rng.range(-5, 5), vy + len, colors.vine);
      for (let k = 0; k < 3; k++) {
        pixelEllipse(
          ctx,
          vx + rng.range(-4, 4),
          vy + len * rng.range(0.3, 1),
          2,
          1,
          colors.vine,
        );
      }
    }
  };
  for (const offset of [-wrapWidth, 0, wrapWidth]) {
    drawOne(x + offset);
  }
}

function createJungleTreesLayer(style: JungleStyle, near: boolean): HTMLCanvasElement {
  return makeLayer(near ? 0x9e11 : 0x7a11, (ctx, rng) => {
    if (near) {
      // foreground foliage framing the top of the screen; no trunks.
      for (let i = 0; i < 5; i++) {
        const x = rng.range(0, LAYER_W);
        const seed = rng.int(1, 100000);
        const sway = rng.range(0, 1);
        for (const wrap of [-LAYER_W, 0, LAYER_W]) {
          const local = new RNG(seed);
          const cx = x + wrap;
          for (let j = 0; j < 9; j++) {
            const bx = cx + local.range(-38, 38);
            const by = local.range(-12, 28);
            const rx = local.range(18, 42);
            const ry = local.range(8, 19);
            pixelEllipse(ctx, bx, by, rx, ry, j % 3 === 0 ? style.near.light : style.near.mid);
          }
          for (let j = 0; j < 4; j++) {
            const vx = cx + local.range(-36, 36);
            const len = local.range(35, 120) + sway * 15;
            pixelLine(ctx, vx, 22, vx + local.range(-10, 10), 22 + len, style.near.mid);
            for (let k = 0; k < 4; k++) {
              pixelEllipse(
                ctx,
                vx + local.range(-8, 8),
                22 + len * local.range(0.35, 1),
                4,
                2,
                style.near.dark,
              );
            }
          }
          // dark leaf mass at the bottom corners
          for (let j = 0; j < 7; j++) {
            pixelEllipse(
              ctx,
              cx + local.range(-60, 60),
              168 + local.range(-6, 12),
              local.range(16, 32),
              local.range(6, 12),
              style.near.dark,
            );
          }
        }
      }
      return;
    }

    // Back row: lighter, shorter, busier silhouettes.
    for (let i = 0; i < 11; i++) {
      const x = rng.range(0, LAYER_W);
      const height = rng.range(62, 104);
      const seed = rng.int(1, 100000);
      drawJungleTree(
        ctx,
        x,
        208,
        height,
        seed,
        {
          base: style.trees.back,
          light: style.trees.backLight,
          trunk: style.trees.trunk,
          trunkLight: style.trees.trunkLight,
          vine: style.trees.vine,
        },
        LAYER_W,
      );
    }
    // Front row: taller, deeper silhouettes.
    for (let i = 0; i < 8; i++) {
      const x = rng.range(0, LAYER_W);
      const height = rng.range(88, 152);
      const seed = rng.int(1, 100000);
      drawJungleTree(
        ctx,
        x,
        212,
        height,
        seed,
        {
          base: style.trees.front,
          light: style.trees.frontLight,
          trunk: style.trees.trunk,
          trunkLight: style.trees.trunkLight,
          vine: style.trees.vine,
        },
        LAYER_W,
      );
    }
    // low undergrowth
    for (let i = 0; i < 36; i++) {
      const x = rng.range(0, LAYER_W);
      const y = rng.range(158, 176);
      pixelEllipse(ctx, x, y, rng.range(8, 20), rng.range(3, 7), style.trees.front, 0.9);
    }
  });
}

function createHazeLayer(color: string, alpha: number, seed: number): HTMLCanvasElement {
  return makeLayer(seed, (ctx, rng) => {
    for (let i = 0; i < 26; i++) {
      const y = rng.range(108, 188);
      const h = rng.int(1, 3);
      px(ctx, 0, y, LAYER_W, h, color, alpha * rng.range(0.6, 1.5));
    }
    for (let i = 0; i < 8; i++) {
      const x = rng.range(0, LAYER_W);
      const y = rng.range(80, 140);
      pixelEllipse(ctx, x, y, rng.range(40, 110), rng.range(2, 5), color, alpha * 1.1);
    }
  });
}

/* ------------------------------------------------------------------ */
/*  Industrial layers                                                  */
/* ------------------------------------------------------------------ */

function drawSmokePuffs(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  colors: { smoke: string; smokeLight: string },
  alpha: number,
  seed: number,
): void {
  const rng = new RNG(seed);
  const prev = ctx.globalAlpha;
  ctx.globalAlpha = alpha;
  for (let i = 0; i < 7; i++) {
    const pxOff = -i * size * 1.4 + rng.range(-size, size);
    const pyOff = -i * size * 1.15 + rng.range(-size, size);
    const radius = size * (0.5 + i * 0.15);
    pixelEllipse(
      ctx,
      x + pxOff,
      y + pyOff,
      radius,
      radius * 0.8,
      i % 2 === 0 ? colors.smoke : colors.smokeLight,
    );
  }
  ctx.globalAlpha = prev;
}

function drawFactoryFar(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  kind: 'stack' | 'tank' | 'hall' | 'tower' | 'crane',
  height: number,
  width: number,
  seed: number,
  s: FactoryStyle['far'],
): void {
  const local = new RNG(seed);
  if (kind === 'stack') {
    px(ctx, x - width / 2, baseY - height, width, height, s.main);
    px(ctx, x - width / 2, baseY - height, Math.max(1, width * 0.3), height, s.mid, 0.7);
    px(ctx, x - width / 2 - 1, baseY - height, width + 2, 3, s.rim);
    px(ctx, x - width / 2 - 2, baseY - height + 1, width + 4, 2, s.mid);
    for (let i = 1; i < 4; i++) {
      px(ctx, x - width / 2, baseY - height * (i / 4), width, 2, s.rim, 0.7);
    }
    px(ctx, x - 2, baseY - height - 3, 4, 3, s.rim);
    const lightColor = local.chance(0.5) ? s.light : s.hot;
    px(ctx, x - width / 2 + 2, baseY - height + 6, 2, 2, lightColor);
    drawSmokePuffs(
      ctx,
      x + width * 0.3,
      baseY - height - 6,
      local.range(4, 7),
      { smoke: s.smoke, smokeLight: s.smokeLight },
      0.55,
      seed + 101,
    );
  } else if (kind === 'tank') {
    pixelEllipse(ctx, x, baseY - height + 2, width / 2, 6, s.rim);
    px(ctx, x - width / 2, baseY - height + 4, width, height - 4, s.main);
    px(ctx, x - width / 2 + 3, baseY - height + 6, width * 0.22, height - 8, s.mid, 0.8);
    px(ctx, x - width / 2, baseY - height + height * 0.38, width, 2, s.rim);
    px(ctx, x - width / 2, baseY - height + height * 0.72, width, 2, s.rim);
    px(ctx, x + width * 0.22, baseY - height + 10, 1, height - 14, s.mid);
    for (let i = 0; i < 3; i++) {
      px(ctx, x - width / 2 + 6 + i * 8, baseY - height + height * 0.5, 2, 2, s.light, 0.8);
    }
    px(ctx, x - 2, baseY - height - 5, 2, 6, s.rim);
    const steamX = x + width / 2 - 4;
    for (let i = 0; i < 5; i++) {
      pixelEllipse(
        ctx,
        steamX + local.range(-5, 5),
        baseY - height - 6 - i * 7,
        5 + i,
        4 + i * 0.5,
        s.smokeLight,
        0.22,
      );
    }
  } else if (kind === 'hall') {
    px(ctx, x - width / 2, baseY - height, width, height, s.main);
    for (let i = 0; i < 4; i++) {
      const tx = x - width / 2 + i * (width / 4);
      px(ctx, tx, baseY - height - 6, width / 4 - 1, 7, s.main);
      // sawtooth glass roof with weak glow
      px(ctx, tx + 1, baseY - height - 3, width / 4 - 4, 2, s.rim, 0.35);
    }
    px(ctx, x - width / 2, baseY - height, width, 2, s.rim);
    for (let i = 0; i < Math.floor(width / 5); i++) {
      if (local.chance(0.42)) {
        px(
          ctx,
          x - width / 2 + 3 + i * 5,
          baseY - height + height * local.range(0.35, 0.7),
          2,
          2,
          local.chance(0.28) ? s.hot : s.light,
          0.9,
        );
      }
    }
    px(ctx, x + width * 0.3, baseY - height - 10, 2, 11, s.rim);
    px(ctx, x + width * 0.3, baseY - height - 10, 9, 1, s.rim, 0.8);
  } else if (kind === 'tower') {
    const legW = Math.max(3, width * 0.14);
    px(ctx, x - width / 2, baseY - height * 0.5, legW, height * 0.5, s.main);
    px(ctx, x + width / 2 - legW, baseY - height * 0.5, legW, height * 0.5, s.main);
    px(ctx, x - width * 0.35, baseY - height, legW, height * 0.55, s.main);
    px(ctx, x + width * 0.35 - legW, baseY - height, legW, height * 0.55, s.main);
    for (let i = 0; i < 4; i++) {
      const yy = baseY - height * (0.15 + i * 0.2);
      px(ctx, x - width * 0.45, yy, width * 0.9, 1, s.rim, 0.8);
      pixelLine(ctx, x - width * 0.35, yy, x - width * 0.1, yy - height * 0.14, s.rim, 0.6);
      pixelLine(ctx, x + width * 0.35, yy, x + width * 0.1, yy - height * 0.14, s.rim, 0.6);
    }
    px(ctx, x - 2, baseY - height - 8, 4, 9, s.rim);
    px(ctx, x - 1, baseY - height - 11, 2, 4, s.main);
    px(ctx, x - 1, baseY - height - 12, 2, 2, local.chance(0.5) ? s.light : s.hot);
    px(ctx, x - width * 0.3, baseY - height * 0.5, width * 0.6, 4, s.main);
  } else {
    // crane
    px(ctx, x - width / 2, baseY - height, 3, height, s.main);
    for (let i = 0; i < height; i += 10) {
      pixelLine(ctx, x - width / 2, baseY - height + i, x - width / 2 + 3, baseY - height + i + 10, s.rim, 0.65);
      pixelLine(ctx, x - width / 2 + 3, baseY - height + i, x - width / 2, baseY - height + i + 10, s.rim, 0.65);
    }
    px(ctx, x - width / 2 - 2, baseY - height - 2, width * 0.7 + 6, 3, s.main);
    px(ctx, x - width / 2 - 2, baseY - height - 2, width * 0.7 + 6, 1, s.rim, 0.7);
    pixelLine(ctx, x - width / 2, baseY - height - 2, x - width / 2 + width * 0.26, baseY - height - 18, s.rim, 0.7);
    pixelLine(ctx, x + width * 0.2, baseY - height, x + width * 0.2, baseY - height + 20, s.rim, 0.65);
    px(ctx, x + width * 0.2 - 2, baseY - height + 20, 4, 4, s.light, 0.75);
    px(ctx, x - width * 0.3, baseY - height + 6, 2, 3, s.hot);
  }
}

function createFactoryFarLayer(style: FactoryStyle): HTMLCanvasElement {
  const s = style.far;
  return makeLayer(0xfac1, (ctx, rng) => {
    // last thin band of glowing trench behind the buildings
    px(ctx, 0, 182, LAYER_W, VIEW_H - 182, '#070810');
    const kinds: Array<'stack' | 'tank' | 'hall' | 'tower' | 'crane'> = ['stack', 'tank', 'hall', 'tower', 'crane'];
    const structures: Array<{ x: number; kind: (typeof kinds)[number]; h: number; w: number; seed: number }> = [];
    for (let i = 0; i < 17; i++) {
      structures.push({
        x: rng.range(0, LAYER_W),
        kind: kinds[i % kinds.length],
        h: rng.range(32, 96),
        w: rng.range(22, 62),
        seed: rng.int(1, 100000),
      });
    }
    // sort by height so shorter structures sit in front at the skyline edge
    structures.sort((a, b) => a.h - b.h);
    for (const st of structures) {
      for (const offset of [-LAYER_W, 0, LAYER_W]) {
        drawFactoryFar(ctx, st.x + offset, 198, st.kind, st.h, st.w, st.seed, s);
      }
    }
    // warm glow along the base line
    for (let i = 0; i < 8; i++) {
      px(ctx, 0, 180 + i * 2, LAYER_W, 2, style.glow, 0.03 + i * 0.004);
    }
  });
}

function drawMidTank(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  width: number,
  height: number,
  seed: number,
  s: FactoryStyle['mid'],
): void {
  const local = new RNG(seed);
  pixelEllipse(ctx, x, baseY - height + 6, width / 2, 12, s.dark);
  px(ctx, x - width / 2, baseY - height + 8, width, height - 8, s.body);
  px(ctx, x - width / 2 + 5, baseY - height + 10, Math.max(3, width * 0.13), height - 16, s.light, 0.55);
  // panel bands and seams
  for (let i = 1; i < 5; i++) {
    px(ctx, x - width / 2, baseY - height + 8 + (height * i) / 5, width, 3, s.dark);
    px(ctx, x - width / 2, baseY - height + 9 + (height * i) / 5, width, 1, s.rim, 0.8);
  }
  for (let i = 0; i < 8; i++) {
    px(ctx, x - width / 2 + (width * (i + 0.5)) / 8, baseY - height + 12, 1, height - 20, s.dark, 0.55);
  }
  // ladder
  px(ctx, x + width * 0.28, baseY - height + 14, 2, height - 16, s.light, 0.8);
  for (let i = 0; i < 12; i++) {
    px(ctx, x + width * 0.28 - 2, baseY - height + 20 + i * 7, 6, 1, s.light, 0.5);
  }
  // warning stripes and lights
  px(ctx, x - width / 2, baseY - 20, width, 5, s.rim, 0.75);
  for (let i = 0; i < 9; i++) {
    px(ctx, x - width / 2 + 4 + i * 7, baseY - 20, 4, 5, s.amber, 0.45);
  }
  for (let i = 0; i < 4; i++) {
    px(
      ctx,
      x - width * 0.3 + i * width * 0.18,
      baseY - height + height * local.range(0.28, 0.45),
      2,
      2,
      local.chance(0.35) ? s.hot : s.amber,
    );
  }
  // top vent with flame glow
  px(ctx, x - 2, baseY - height - 8, 5, 14, s.dark);
  px(ctx, x - 1, baseY - height - 12, 3, 5, s.amber, 0.8);
  pixelCircle(ctx, x + 2, baseY - height - 16, 12, s.amber, 0.06);
  // a pipe leading away
  px(ctx, x + width / 2, baseY - height + height * 0.42, 80, 8, s.body);
  px(ctx, x + width / 2, baseY - height + height * 0.42, 80, 2, s.light, 0.7);
  px(ctx, x + width / 2 + 22, baseY - height + height * 0.42 - 1, 6, 10, s.dark);
  px(ctx, x + width / 2 + 58, baseY - height + height * 0.42 - 1, 6, 10, s.dark);
}

function drawMidTruss(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  width: number,
  height: number,
  s: FactoryStyle['mid'],
): void {
  const half = width / 2;
  px(ctx, x - half, baseY - height, 4, height, s.dark);
  px(ctx, x + half - 4, baseY - height, 4, height, s.dark);
  for (let i = 0; i < height; i += 22) {
    px(ctx, x - half, baseY - height + i, width, 2, s.body);
    pixelLine(ctx, x - half, baseY - height + i, x + half, baseY - height + i + 22, s.light, 0.35);
    pixelLine(ctx, x + half, baseY - height + i, x - half, baseY - height + i + 22, s.light, 0.25);
  }
  px(ctx, x - half - 6, baseY - height - 8, width + 12, 9, s.body);
  px(ctx, x - half - 6, baseY - height - 8, width + 12, 2, s.light, 0.4);
  px(ctx, x - 2, baseY - height - 20, 4, 13, s.dark);
  px(ctx, x - 2, baseY - height - 24, 4, 4, s.amber);
  pixelCircle(ctx, x, baseY - height - 22, 10, s.amber, 0.08);
  // hanging chains with hooks
  for (let i = 0; i < 3; i++) {
    const cx = x - half + 20 + i * (width - 40) / 2;
    const len = 30 + i * 20;
    px(ctx, cx, baseY - height + 6, 1, len, s.light, 0.35);
    px(ctx, cx - 3, baseY - height + 6 + len, 7, 2, s.dark);
    px(ctx, cx - 1, baseY - height + 10 + len, 3, 5, s.dark);
  }
}

function drawMidGantry(
  ctx: CanvasRenderingContext2D,
  x: number,
  baseY: number,
  width: number,
  s: FactoryStyle['mid'],
): void {
  const top = 96;
  px(ctx, x, top, width, 7, s.body);
  px(ctx, x, top, width, 2, s.light, 0.55);
  px(ctx, x, baseY - 46, width, 3, s.dark);
  for (let i = 0; i < 5; i++) {
    const px0 = x + (width * i) / 5;
    px(ctx, px0, top + 6, 3, baseY - top - 6, s.dark);
    px(ctx, px0, top + 6, 1, baseY - top - 6, s.light, 0.35);
  }
  // machines on the gantry
  for (let i = 0; i < 4; i++) {
    const bx = x + 14 + i * (width / 4.4);
    px(ctx, bx, top - 24, 32, 25, s.dark);
    px(ctx, bx + 2, top - 22, 20, 21, s.body);
    px(ctx, bx + 5, top - 17, 14, 4, s.light, 0.55);
    px(ctx, bx + 8, top - 10, 3, 3, s.amber);
    px(ctx, bx + 14, top - 10, 3, 3, s.amber, 0.6);
    px(ctx, bx + 24, top - 30, 3, 6, s.dark);
  }
  // pipework underneath
  for (let i = 0; i < 3; i++) {
    px(ctx, x + 20, top + 44 + i * 15, width - 40, 6, i === 1 ? s.light : s.dark, 0.7);
    px(ctx, x + 20, top + 44 + i * 15, width - 40, 1, s.rim, 0.7);
  }
  px(ctx, x + width * 0.4, baseY - 70, 10, 70, s.body);
  px(ctx, x + width * 0.4, baseY - 70, 2, 70, s.light, 0.3);
}

function createFactoryMidLayer(style: FactoryStyle): HTMLCanvasElement {
  const s = style.mid;
  return makeLayer(0xfac2, (ctx) => {
    const wrap = (x: number, fn: (ox: number) => void): void => {
      fn(x);
      fn(x - LAYER_W);
      fn(x + LAYER_W);
    };
    wrap(110, (x) => drawMidTank(ctx, x, 212, 82, 140, 0x21, s));
    wrap(430, (x) => drawMidTruss(ctx, x, 212, 110, 130, s));
    wrap(640, (x) => drawMidGantry(ctx, x, 212, 190, s));
    // foreground pipe run at the bottom
    px(ctx, 0, 168, LAYER_W, 7, s.dark, 0.9);
    px(ctx, 0, 168, LAYER_W, 2, s.light, 0.4);
    px(ctx, 0, 190, LAYER_W, 10, s.dark, 0.9);
    px(ctx, 0, 190, LAYER_W, 2, s.rim, 0.4);
    for (let x = 0; x < LAYER_W; x += 96) {
      px(ctx, x, 164, 7, 18, s.body);
      px(ctx, x, 164, 2, 18, s.light, 0.35);
      px(ctx, x + 20, 166, 2, 2, s.amber, 0.8);
    }
    for (let i = 0; i < 20; i++) {
      const gx = i * 39 + (i % 2) * 12;
      const gy = 176 + (i % 3) * 8;
      pixelCircle(ctx, gx, gy, 2, s.light, 0.25);
    }
  });
}

function createFactoryNearLayer(style: FactoryStyle): HTMLCanvasElement {
  const c = style.near;
  return makeLayer(0xfac3, (ctx, rng) => {
    // overhead girder
    px(ctx, 0, 10, LAYER_W, 9, c.mid);
    px(ctx, 0, 10, LAYER_W, 2, c.light, 0.7);
    px(ctx, 0, 17, LAYER_W, 2, c.dark);
    for (let x = 0; x < LAYER_W; x += 24) {
      px(ctx, x, 12, 2, 2, c.rivet);
      pixelLine(ctx, x, 19, x + 12, 30, c.mid, 0.6);
      pixelLine(ctx, x + 24, 19, x + 12, 30, c.mid, 0.6);
    }
    px(ctx, 0, 29, LAYER_W, 2, c.mid);
    // vertical columns at intervals
    for (const x of [120, 460, 700]) {
      for (const ox of [x, x - LAYER_W, x + LAYER_W]) {
        px(ctx, ox, 30, 10, 150, c.mid);
        px(ctx, ox, 30, 2, 150, c.light, 0.55);
        px(ctx, ox + 8, 30, 2, 150, c.dark);
        for (let y = 46; y < 175; y += 28) {
          px(ctx, ox - 1, y, 12, 3, c.rivet);
        }
        px(ctx, ox - 4, 20, 18, 8, c.mid);
        px(ctx, ox - 4, 20, 18, 2, c.light, 0.5);
      }
    }
    // chains and hooks
    for (let i = 0; i < 6; i++) {
      const x = rng.range(0, LAYER_W);
      const len = rng.range(40, 110);
      for (const ox of [x, x - LAYER_W, x + LAYER_W]) {
        px(ctx, ox, 30, 1, len, c.light, 0.3);
        px(ctx, ox - 2, 30 + len, 5, 3, c.mid);
        px(ctx, ox - 1, 33 + len, 3, 7, c.mid);
      }
    }
    // chains of warning lights along the beam
    for (let x = 30; x < LAYER_W; x += 128) {
      pixelCircle(ctx, x, 14, 5, '#ff7a2f', 0.1);
      px(ctx, x - 1, 13, 2, 2, '#ffb347');
    }
  });
}

/* ------------------------------------------------------------------ */
/*  Backdrop assembly                                                  */
/* ------------------------------------------------------------------ */

function buildJungleBackdrop(style: JungleStyle): Backdrop {
  const sun = createSunLayer(style);
  const clouds = createCloudLayer(style);
  const mountains = createMountainLayer(style);
  const haze = createHazeLayer(style.haze.color, style.haze.alpha, 0x4a2);
  const mid = createJungleTreesLayer(style, false);
  const near = createJungleTreesLayer(style, true);
  const layers: BackdropLayer[] = [
    { image: sun, factor: 0.02 },
    { image: clouds, factor: 0.055 },
    { image: mountains, factor: 0.12 },
    { image: haze, factor: 0.16 },
    { image: mid, factor: 0.29 },
    { image: near, factor: 0.53 },
  ];
  return {
    id: style.id,
    sky: (ctx) => drawBandedSky(ctx, style.sky),
    layers,
    ambient: (ctx, cameraX, time) => drawJungleAmbient(ctx, style, cameraX, time),
  };
}

function buildFortressBackdrop(): Backdrop {
  const glow = makeLayer(0x910, (ctx) => {
    pixelEllipse(ctx, 384, 190, 300, 58, FACTORY.glow, 0.1);
    pixelEllipse(ctx, 384, 188, 220, 38, '#ff8a3a', 0.12);
    pixelEllipse(ctx, 384, 184, 130, 22, '#ffb65c', 0.1);
    // rising heat shimmer bands
    for (let i = 0; i < 8; i++) {
      px(ctx, 0, 138 + i * 5, LAYER_W, 2, '#ff8a3a', 0.014);
    }
  });
  const clouds = makeLayer(0x911, (ctx, rng) => {
    for (let i = 0; i < FACTORY.cloud.count; i++) {
      const x = rng.range(0, LAYER_W);
      const y = rng.range(46, 112);
      const w = rng.range(110, 250);
      const h = rng.range(16, 36);
      for (const ox of [x, x - LAYER_W, x + LAYER_W]) {
        drawCloudShape(
          ctx,
          ox,
          y,
          w,
          h,
          {
            light: FACTORY.cloud.light,
            mid: FACTORY.cloud.mid,
            dark: FACTORY.cloud.dark,
          },
          FACTORY.cloud.alpha,
        );
      }
    }
  });
  const far = createFactoryFarLayer(FACTORY);
  const haze = createHazeLayer(FACTORY.haze.color, FACTORY.haze.alpha, 0x912);
  const mid = createFactoryMidLayer(FACTORY);
  const near = createFactoryNearLayer(FACTORY);
  const layers: BackdropLayer[] = [
    { image: glow, factor: 0.015 },
    { image: clouds, factor: 0.045 },
    { image: far, factor: 0.1 },
    { image: haze, factor: 0.15 },
    { image: mid, factor: 0.29 },
    { image: near, factor: 0.5 },
  ];
  return {
    id: 'fortress',
    sky: (ctx) => drawBandedSky(ctx, FACTORY.sky),
    layers,
    ambient: (ctx, cameraX, time) => drawFortressAmbient(ctx, time, cameraX),
  };
}

function drawJungleAmbient(
  ctx: CanvasRenderingContext2D,
  style: JungleStyle,
  cameraX: number,
  time: number,
): void {
  // birds in the distance
  if (style.birds) {
    for (let i = 0; i < 4; i++) {
      const x = (((time * (4.5 + i * 0.6) + i * 137) % (VIEW_W + 80)) + VIEW_W + 80) % (VIEW_W + 80) - 40;
      const y = 42 + i * 7 + Math.sin(time * 0.9 + i * 1.7) * 3;
      const flap = Math.sin(time * 7 + i * 2.2) > 0 ? 0 : 2;
      const color = style.id === 'dawn' ? 'rgba(48,52,72,0.75)' : 'rgba(30,18,30,0.8)';
      pixelLine(ctx, x - 4, y - flap, x, y, color);
      pixelLine(ctx, x, y, x + 4, y - flap, color);
    }
  }
  // fireflies / dust motes
  const count = style.ambient === 'fireflies' ? 18 : 14;
  for (let i = 0; i < count; i++) {
    const baseX = i * 53.3 + 21;
    const drift = Math.sin(time * 0.35 + i * 1.3) * 18;
    const x = (((baseX + drift - cameraX * 0.32) % (VIEW_W + 30)) + VIEW_W + 30) % (VIEW_W + 30) - 15;
    const y = 112 + (i % 7) * 11 + Math.sin(time * 0.7 + i * 2.1) * 7;
    if (style.ambient === 'fireflies') {
      const flicker = 0.35 + 0.3 * Math.sin(time * 2.4 + i * 3.1);
      pixelCircle(ctx, x, y, 3, '#ffd166', 0.05 + 0.04 * flicker);
      px(ctx, x, y, 1, 1, i % 3 === 0 ? '#fff7c2' : '#ffd166', 0.65 + flicker * 0.3);
    } else {
      const alpha = 0.28 + 0.2 * Math.sin(time * 0.8 + i);
      px(ctx, x, y, i % 4 === 0 ? 2 : 1, 1, '#fff6d8', alpha);
    }
  }
}

function drawFortressAmbient(ctx: CanvasRenderingContext2D, time: number, cameraX: number): void {
  // drifting embers
  for (let i = 0; i < 30; i++) {
    const speed = 10 + (i % 5) * 4;
    const cycle = ((time * speed + i * 47) % (VIEW_H + 30)) / (VIEW_H + 30);
    const x = (((i * 41.7 + Math.sin(time * 0.6 + i) * 16 - cameraX * 0.4) % (VIEW_W + 20)) + VIEW_W + 20) % (VIEW_W + 20) - 10;
    const y = VIEW_H + 10 - cycle * (VIEW_H + 20);
    const flicker = 0.45 + 0.35 * Math.sin(time * 3 + i * 1.8);
    if (i % 4 === 0) pixelCircle(ctx, x, y, 3, '#ff7a2f', 0.05 * flicker);
    px(ctx, x, y, i % 6 === 0 ? 2 : 1, i % 6 === 0 ? 2 : 1, i % 3 === 0 ? '#ffd166' : '#ff7a2f', 0.4 + flicker * 0.4);
  }
  // a few blinking warning lights aligned with the far skyline
  for (let i = 0; i < 5; i++) {
    if (Math.sin(time * 1.7 + i * 2.3) < 0.55) continue;
    const x = (((i * 173 + 44 - cameraX * 0.1) % LAYER_W) + LAYER_W) % LAYER_W;
    if (x < VIEW_W) {
      px(ctx, x, 112 + (i % 3) * 12, 2, 1, '#ffb347', 0.8);
    }
  }
}

let cachedBackdrops: Record<ThemeId, Backdrop> | null = null;

export function createBackdrops(): Record<ThemeId, Backdrop> {
  if (!cachedBackdrops) {
    cachedBackdrops = {
      jungle: buildJungleBackdrop(JUNGLE_DUSK),
      fortress: buildFortressBackdrop(),
      dawn: buildJungleBackdrop(JUNGLE_DAWN),
    };
  }
  return cachedBackdrops;
}

export function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  backdrop: Backdrop,
  cameraX: number,
  time: number,
): void {
  backdrop.sky(ctx);
  for (const layer of backdrop.layers) {
    const offset = ((cameraX * layer.factor) % LAYER_W + LAYER_W) % LAYER_W;
    const ix = -Math.round(offset);
    ctx.drawImage(layer.image, ix, 0);
    if (offset > 0) ctx.drawImage(layer.image, ix + LAYER_W, 0);
  }
  backdrop.ambient(ctx, cameraX, time);
}

/* ------------------------------------------------------------------ */
/*  Terrain rendering                                                  */
/* ------------------------------------------------------------------ */

interface TerrainPatterns {
  jungle: CanvasPattern;
  fortress: CanvasPattern;
}

const patternCache = new WeakMap<CanvasRenderingContext2D, TerrainPatterns>();

function createDirtTile(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 48;
  canvas.height = 48;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  const rng = new RNG(0x3301);
  px(ctx, 0, 0, 48, 48, '#382a23');
  for (let i = 0; i < 90; i++) {
    const x = rng.int(0, 47);
    const y = rng.int(0, 47);
    const colors = ['#2b201b', '#31241d', '#423026', '#4a3629', '#2a1e18'];
    px(ctx, x, y, rng.chance(0.2) ? 2 : 1, rng.chance(0.18) ? 2 : 1, rng.pick(colors), rng.range(0.55, 0.95));
  }
  for (let i = 0; i < 7; i++) {
    const x = rng.int(0, 47);
    const y = rng.int(0, 47);
    px(ctx, x, y, 1, rng.int(3, 8), '#251a15', 0.7);
  }
  return canvas;
}

function createMetalTile(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 48;
  canvas.height = 48;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  const rng = new RNG(0x3302);
  px(ctx, 0, 0, 48, 48, '#1a2326');
  // panel seams
  px(ctx, 0, 0, 48, 1, '#0b1113');
  px(ctx, 0, 23, 48, 2, '#10171a');
  px(ctx, 0, 0, 1, 48, '#0b1113');
  px(ctx, 23, 0, 2, 48, '#10171a');
  // subtle panel shading
  px(ctx, 1, 1, 22, 22, '#1f292c', 0.65);
  px(ctx, 25, 25, 22, 22, '#1e272a', 0.6);
  // rivets
  for (const [x, y] of [
    [4, 4],
    [19, 4],
    [4, 19],
    [19, 19],
    [28, 28],
    [43, 28],
    [28, 43],
    [43, 43],
    [28, 4],
    [43, 4],
    [4, 28],
    [19, 28],
  ] as const) {
    px(ctx, x, y, 2, 2, '#2d3a3d');
    px(ctx, x, y, 1, 1, '#55676a');
  }
  for (let i = 0; i < 24; i++) {
    px(ctx, rng.int(0, 47), rng.int(0, 47), rng.int(1, 3), 1, '#263236', rng.range(0.4, 0.8));
  }
  return canvas;
}

function getPatterns(ctx: CanvasRenderingContext2D): TerrainPatterns {
  let patterns = patternCache.get(ctx);
  if (!patterns) {
    const jungle = ctx.createPattern(createDirtTile(), 'repeat');
    const fortress = ctx.createPattern(createMetalTile(), 'repeat');
    if (!jungle || !fortress) throw new Error('Could not create terrain patterns');
    patterns = { jungle, fortress };
    patternCache.set(ctx, patterns);
  }
  return patterns;
}

function drawGroundSegment(
  ctx: CanvasRenderingContext2D,
  theme: TerrainTheme,
  seg: GroundSegment,
  cameraX: number,
  time: number,
): void {
  const { x1, x2, y } = seg;
  const left = x1;
  const right = x2;
  if (right < cameraX - 24 || left > cameraX + VIEW_W + 24) return;
  const width = right - left;
  const patterns = getPatterns(ctx);

  // deep dirt / metal fill
  ctx.fillStyle = theme === 'jungle' ? patterns.jungle : patterns.fortress;
  ctx.fillRect(left, y + 6, width, VIEW_H - y - 6);

  // shadow under the top crust
  px(ctx, left, y + 6, width, 3, '#0a0c0d', 0.32);

  if (theme === 'jungle') {
    px(ctx, left, y, width, 2, '#4e763b');
    px(ctx, left, y + 2, width, 2, '#365a31');
    px(ctx, left, y + 4, width, 2, '#27442a');
    // top lit dashes and grass tufts
    const from = Math.max(left, Math.floor((cameraX - 30) / 5) * 5);
    const to = Math.min(right, cameraX + VIEW_W + 30);
    for (let x = from; x < to; x += 5) {
      const h = hash2(x, y, 17);
      if (h > 0.52) {
        px(ctx, x, y, 2, 1, h > 0.82 ? '#86a952' : '#6f9246');
      }
      if (h > 0.71) {
        const tuft = Math.floor(hash2(x, y + 5, 19) * 3) + 1;
        px(ctx, x + 1, y - tuft, 1, tuft, tuft > 2 ? '#577d3b' : '#3f6331');
        if (h > 0.93) px(ctx, x + 2, y - 1, 1, 1, '#89a853');
      }
    }
    // little roots creeping out of the soil
    for (let x = from + 13; x < to; x += 37) {
      if (hash2(x, y, 23) > 0.55) {
        px(ctx, x, y + 5 + Math.floor(hash2(x, y, 24) * 8), 2, 1, '#2a1d17', 0.8);
      }
    }
  } else {
    px(ctx, left, y, width, 2, '#879594');
    px(ctx, left, y + 2, width, 2, '#46545a');
    px(ctx, left, y + 4, width, 2, '#222c31');
    px(ctx, left, y, width, 1, '#b0bcb9', 0.55);
    // rivets and hazard stripes on the rim
    for (let x = Math.ceil(left / 24) * 24; x < right; x += 24) {
      px(ctx, x + 2, y + 1, 2, 1, '#d3dbd6', 0.75);
      px(ctx, x + 2, y + 3, 2, 1, '#182024');
    }
    const hz = Math.floor(left / 64);
    px(ctx, left, y + 6, width, 2, '#ffc14f', 0.14);
    if (hz % 3 === 0) {
      for (let x = left + 6; x < Math.min(right, left + 38); x += 8) {
        px(ctx, x, y, 4, 1, '#ffcf66', 0.4);
      }
    }
    // illuminated vents in the deck
    for (let x = Math.ceil(left / 96) * 96 + 30; x < right; x += 96) {
      px(ctx, x, y + 8, 10, 2, '#0a0f12');
      px(ctx, x + 1, y + 8, 8, 1, '#ff8a2a', 0.5 + Math.sin(time * 2 + x) * 0.2);
    }
  }

  // cliff faces at the ends of a solid ground segment
  px(ctx, left, y, 2, VIEW_H - y, theme === 'jungle' ? '#1b120e' : '#070b0d');
  px(ctx, left + 2, y + (theme === 'jungle' ? 6 : 4), 1, VIEW_H - y, '#0e0b09', 0.55);
  px(ctx, right - 2, y, 2, VIEW_H - y, theme === 'jungle' ? '#1b120e' : '#070b0d');
  px(ctx, right - 3, y + (theme === 'jungle' ? 6 : 4), 1, VIEW_H - y, '#0e0b09', 0.55);
}

function drawPlatform(
  ctx: CanvasRenderingContext2D,
  theme: TerrainTheme,
  platform: PlatformDef,
  cameraX: number,
  time: number,
): void {
  const { x, y, w } = platform;
  if (x + w < cameraX - 24 || x > cameraX + VIEW_W + 24) return;
  const kind = platform.kind ?? (theme === 'jungle' ? 'wood' : 'metal');
  // cast shadow below
  px(ctx, x + 3, y + 8, w - 6, 2, '#000000', 0.22);

  if (kind === 'wood' || kind === 'stone') {
    if (kind === 'wood') {
      px(ctx, x, y, w, 5, '#593b26');
      px(ctx, x, y, w, 2, '#a47646');
      px(ctx, x + 1, y, w - 2, 1, '#d0a066', 0.8);
      px(ctx, x, y + 4, w, 1, '#2c1b11');
      px(ctx, x, y, 2, 5, '#28190f');
      px(ctx, x + w - 2, y, 2, 5, '#28190f');
      for (let px0 = x + 9; px0 < x + w - 3; px0 += 11) {
        px(ctx, px0, y + 1, 1, 4, '#3b2718', 0.75);
      }
      // hanging vines / roots
      for (let px0 = x + 8; px0 < x + w - 4; px0 += 23) {
        const h = 7 + Math.floor(hash2(px0, y, 31) * 18);
        const sway = Math.round(Math.sin(time * 1.3 + px0 * 0.3) * 1);
        pixelLine(ctx, px0, y + 5, px0 + sway, y + 5 + h, '#1f3b2a');
        pixelEllipse(ctx, px0 + sway, y + 5 + h, 2, 1, '#2d5537');
      }
    } else {
      px(ctx, x, y, w, 6, '#46474f');
      px(ctx, x, y, w, 2, '#8d8d97');
      px(ctx, x + 1, y, w - 2, 1, '#b6b6bf', 0.7);
      px(ctx, x, y + 5, w, 1, '#202027');
      px(ctx, x, y, 2, 6, '#22232a');
      px(ctx, x + w - 2, y, 2, 6, '#22232a');
      // moss and cracks
      for (let px0 = x + 6; px0 < x + w - 6; px0 += 13) {
        if (hash2(px0, y, 37) > 0.45) {
          px(ctx, px0, y, 3, 1, '#527342', 0.85);
          px(ctx, px0 + 1, y + 1, 1, 1, '#39592e', 0.8);
        }
      }
      for (let px0 = x + 12; px0 < x + w - 8; px0 += 29) {
        pixelLine(ctx, px0, y + 2, px0 + 2, y + 4, '#23242b', 0.7);
      }
    }
  } else {
    // metal catwalk
    px(ctx, x, y, w, 6, '#3e4c50');
    px(ctx, x, y, w, 2, '#aab6b4');
    px(ctx, x + 1, y, w - 2, 1, '#d2dbd7', 0.65);
    px(ctx, x, y + 5, w, 1, '#11181b');
    px(ctx, x, y, 2, 6, '#0d1315');
    px(ctx, x + w - 2, y, 2, 6, '#0d1315');
    for (let px0 = Math.ceil(x / 16) * 16 + 4; px0 < x + w - 3; px0 += 16) {
      px(ctx, px0, y + 1, 2, 2, '#e1e9e4', 0.65);
      px(ctx, px0, y + 4, 2, 1, '#1d272b');
    }
    for (let px0 = x + 24; px0 < x + w - 10; px0 += 56) {
      px(ctx, px0, y + 4, 4, 2, '#ffb347', 0.55 + Math.sin(time * 3 + px0) * 0.2);
      pixelCircle(ctx, px0 + 2, y + 5, 4, '#ff8a2a', 0.07);
    }
    // underside struts
    for (let px0 = x + 14; px0 < x + w - 8; px0 += 42) {
      px(ctx, px0, y + 6, 2, 3, '#0c1114');
      px(ctx, px0 - 1, y + 9, 4, 1, '#0c1114');
    }
  }
}

function drawHazardBackground(
  ctx: CanvasRenderingContext2D,
  theme: TerrainTheme,
  cameraX: number,
  time: number,
): void {
  const left = cameraX - 8;
  const right = cameraX + VIEW_W + 8;
  const width = right - left;
  if (theme === 'jungle') {
    // dark gap / bank recess
    px(ctx, left, GROUND_Y, width, HAZARD_Y - GROUND_Y, '#071416');
    px(ctx, left, GROUND_Y, width, 3, '#0a1d1b', 0.9);
    // water body
    px(ctx, left, HAZARD_Y, width, VIEW_H - HAZARD_Y, '#0c2e35');
    px(ctx, left, HAZARD_Y, width, 2, '#2d6961');
    px(ctx, left, HAZARD_Y + 2, width, 3, '#113f42');
    px(ctx, left, HAZARD_Y + 8, width, 4, '#0d3238');
    px(ctx, left, HAZARD_Y + 16, width, 4, '#0a282e');
    // animated shimmers
    for (let i = 0; i < 24; i++) {
      const screenX = ((i * 71.3 + time * (7 + (i % 4) * 3) + (i % 3) * 41) % (VIEW_W + 60)) - 30;
      const x = cameraX + screenX;
      const y = HAZARD_Y + 4 + (i % 5) * 4;
      const len = 4 + (i % 3) * 4;
      const color = i % 4 === 0 ? '#e1a45b' : i % 3 === 0 ? '#62a59a' : '#2f746b';
      px(ctx, x, y, len, 1, color, i % 4 === 0 ? 0.22 : 0.35);
    }
    if (Math.sin(time * 1.8) > 0.6) {
      const x = cameraX + ((time * 23 + 70) % VIEW_W);
      px(ctx, x, HAZARD_Y + 6, 2, 1, '#b9d9c9', 0.35);
    }
  } else {
    px(ctx, left, GROUND_Y, width, HAZARD_Y - GROUND_Y, '#110705');
    px(ctx, left, GROUND_Y, width, 4, '#2a0d08', 0.9);
    px(ctx, left, HAZARD_Y, width, VIEW_H - HAZARD_Y, '#391209');
    px(ctx, left, HAZARD_Y, width, 2, '#ff7a2f');
    px(ctx, left, HAZARD_Y + 2, width, 4, '#8a2c12');
    px(ctx, left, HAZARD_Y + 7, width, 5, '#5a1c0f');
    px(ctx, left, HAZARD_Y + 14, width, 6, '#34100a');
    for (let i = 0; i < 22; i++) {
      const screenX = ((i * 79.7 + time * (4 + (i % 3) * 3)) % (VIEW_W + 40)) - 20;
      const x = cameraX + screenX;
      const y = HAZARD_Y + 3 + (i % 4) * 5;
      const len = 2 + (i % 4) * 3;
      px(ctx, x, y, len, 1, i % 3 === 0 ? '#ffd166' : '#ff8a3a', 0.35);
      if (i % 5 === 0) {
        pixelCircle(ctx, x, y + 2, 2, '#ffb347', 0.2);
      }
    }
  }
}

export function drawFlatGround(
  ctx: CanvasRenderingContext2D,
  theme: TerrainTheme,
  cameraX: number,
  time: number,
): void {
  drawGroundSegment(ctx, theme, { x1: cameraX - 20, x2: cameraX + VIEW_W + 20, y: GROUND_Y }, cameraX, time);
}

export function drawStageTerrain(
  ctx: CanvasRenderingContext2D,
  stage: StageDef,
  theme: TerrainTheme,
  cameraX: number,
  time: number,
): void {
  drawHazardBackground(ctx, theme, cameraX, time);
  for (const seg of stage.ground) drawGroundSegment(ctx, theme, seg, cameraX, time);
  for (const platform of stage.platforms) drawPlatform(ctx, theme, platform, cameraX, time);
  for (const deco of stage.decos) drawDeco(ctx, deco, theme, time);
}

function bush(ctx: CanvasRenderingContext2D, x: number, y: number, theme: TerrainTheme, flip: boolean): void {
  const dark = theme === 'jungle' ? '#183728' : '#1a2226';
  const mid = theme === 'jungle' ? '#254d31' : '#273338';
  const light = theme === 'jungle' ? '#3d6a41' : '#35484b';
  const dir = flip ? -1 : 1;
  pixelEllipse(ctx, x, y - 5, 15, 8, dark);
  pixelEllipse(ctx, x + dir * 10, y - 10, 12, 9, dark);
  pixelEllipse(ctx, x - dir * 9, y - 8, 11, 8, mid, 0.9);
  pixelEllipse(ctx, x + dir * 4, y - 14, 10, 7, mid);
  pixelEllipse(ctx, x + dir * 12, y - 14, 6, 4, light, 0.8);
  pixelEllipse(ctx, x - dir * 4, y - 10, 6, 4, light, 0.5);
  for (let i = 0; i < 3; i++) {
    px(ctx, x - 8 + i * 7, y - 18 - (i % 2) * 3, 1, 5, mid, 0.8);
  }
}

function fern(ctx: CanvasRenderingContext2D, x: number, y: number, theme: TerrainTheme, flip: boolean): void {
  const dir = flip ? -1 : 1;
  const colors = theme === 'jungle' ? ['#21482e', '#37663f', '#56834e'] : ['#1c2b30', '#2a3e43', '#3f575a'];
  for (let i = -2; i <= 2; i++) {
    const endX = x + dir * (i * 8 + (i === 0 ? 0 : 2));
    const endY = y - 16 - Math.abs(i) * -3 - (i === 0 ? 5 : 0);
    pixelLine(ctx, x, y, endX, endY, colors[i % 2 === 0 ? 0 : 1]);
    pixelEllipse(ctx, endX + dir * 2, endY, 4, 2, colors[2], 0.65);
  }
}

function rock(ctx: CanvasRenderingContext2D, x: number, y: number, theme: TerrainTheme): void {
  const dark = theme === 'jungle' ? '#2d2b2a' : '#171e22';
  const mid = theme === 'jungle' ? '#484540' : '#2c383d';
  const light = theme === 'jungle' ? '#69635a' : '#46575d';
  pixelEllipse(ctx, x, y - 5, 13, 7, dark);
  pixelEllipse(ctx, x - 1, y - 7, 9, 6, mid);
  pixelEllipse(ctx, x + 3, y - 10, 6, 3, light, 0.7);
  pixelEllipse(ctx, x + 12, y - 3, 5, 3, mid, 0.9);
}

function pillar(ctx: CanvasRenderingContext2D, x: number, y: number, theme: TerrainTheme): void {
  if (theme === 'jungle') {
    px(ctx, x - 8, y - 34, 16, 34, '#3f4147');
    px(ctx, x - 8, y - 34, 5, 34, '#5b5d62', 0.75);
    px(ctx, x + 3, y - 34, 5, 34, '#2b2d33');
    px(ctx, x - 10, y - 36, 20, 4, '#4c4e54');
    px(ctx, x - 9, y - 4, 18, 4, '#313338');
    // broken top
    px(ctx, x - 10, y - 41, 9, 5, '#46484e');
    px(ctx, x - 3, y - 39, 4, 5, '#3f4147');
    // cracks & moss
    pixelLine(ctx, x - 1, y - 32, x + 2, y - 20, '#282a2f', 0.7);
    px(ctx, x - 7, y - 20, 5, 2, '#345237', 0.8);
    px(ctx, x + 4, y - 2, 6, 2, '#2d4a32', 0.7);
  } else {
    px(ctx, x - 5, y - 40, 10, 40, '#262a33');
    px(ctx, x - 5, y - 40, 2, 40, '#3d434f', 0.7);
    px(ctx, x + 3, y - 40, 2, 40, '#12151b');
    px(ctx, x - 8, y - 3, 16, 3, '#191d25');
    px(ctx, x - 3, y - 44, 6, 5, '#2b303a');
    px(ctx, x - 2, y - 45, 4, 2, '#ffc14f', 0.75);
    pixelCircle(ctx, x, y - 44, 8, '#ff8a2a', 0.06);
  }
}

function sign(ctx: CanvasRenderingContext2D, x: number, y: number, theme: TerrainTheme): void {
  const post = theme === 'jungle' ? '#5a3d26' : '#39454a';
  px(ctx, x - 1, y - 28, 3, 28, post);
  px(ctx, x - 11, y - 38, 22, 14, '#14181a');
  px(ctx, x - 10, y - 37, 20, 12, '#e0a12f');
  px(ctx, x - 8, y - 37, 16, 3, '#17191a');
  px(ctx, x - 8, y - 31, 16, 2, '#17191a');
  px(ctx, x - 1, y - 34, 3, 7, '#1b1b19');
  px(ctx, x - 1, y - 26, 3, 2, '#1b1b19');
  px(ctx, x - 13, y - 24, 6, 2, '#14181a', 0.8);
}

function vent(ctx: CanvasRenderingContext2D, x: number, y: number, theme: TerrainTheme, time: number): void {
  if (theme === 'jungle') {
    pixelEllipse(ctx, x, y - 2, 13, 3, '#1b2527');
    pixelEllipse(ctx, x, y - 3, 10, 2, '#0f1719');
    for (let i = 0; i < 4; i++) {
      px(ctx, x - 9 + i * 5, y - 5, 2, 3, '#3b5a40', 0.8);
    }
  } else {
    px(ctx, x - 14, y - 4, 28, 4, '#0b1013');
    px(ctx, x - 12, y - 5, 24, 2, '#2c383d');
    for (let i = 0; i < 6; i++) {
      px(ctx, x - 11 + i * 5, y - 4, 2, 3, '#ff8a2a', 0.35);
    }
    for (let i = 0; i < 3; i++) {
      const rise = (time * (9 + i * 3) + i * 17) % 38;
      const alpha = 0.18 * (1 - rise / 38);
      pixelEllipse(ctx, x + Math.sin(time + i * 2) * 4, y - 8 - rise, 6 + rise * 0.16, 4 + rise * 0.08, '#c9c2b3', alpha);
    }
  }
}

function pipe(ctx: CanvasRenderingContext2D, x: number, y: number, theme: TerrainTheme): void {
  if (theme === 'jungle') {
    // old stone aqueduct fragment
    px(ctx, x - 10, y - 30, 20, 30, '#3b3d42');
    px(ctx, x - 10, y - 30, 4, 30, '#56585d', 0.7);
    px(ctx, x + 4, y - 30, 6, 30, '#27292e');
    px(ctx, x - 12, y - 33, 24, 4, '#4b4d52');
    px(ctx, x - 11, y - 2, 22, 3, '#2a2c30');
    px(ctx, x - 3, y - 28, 5, 24, '#16191d');
  } else {
    const body = '#2a3039';
    px(ctx, x - 8, y - 48, 16, 48, body);
    px(ctx, x - 8, y - 48, 4, 48, '#3c444f');
    px(ctx, x + 4, y - 48, 4, 48, '#151a21');
    for (let i = 0; i < 3; i++) {
      px(ctx, x - 10, y - 42 + i * 15, 20, 4, '#1c2229');
      px(ctx, x - 10, y - 42 + i * 15, 20, 1, '#4b5561', 0.6);
    }
    px(ctx, x - 9, y - 52, 18, 4, '#2f3640');
    px(ctx, x - 1, y - 56, 4, 4, '#ff8a2a', 0.7);
  }
}

function lamp(ctx: CanvasRenderingContext2D, x: number, y: number, theme: TerrainTheme, time: number): void {
  const pole = theme === 'jungle' ? '#2d2a25' : '#2d3640';
  px(ctx, x - 1, y - 40, 3, 40, pole);
  px(ctx, x, y - 40, 1, 40, '#5b5a50', 0.35);
  px(ctx, x - 5, y - 44, 11, 4, '#14181a');
  const flicker = 0.75 + Math.sin(time * 5 + x) * 0.08;
  px(ctx, x - 4, y - 43, 9, 2, '#ffd166', flicker);
  pixelCircle(ctx, x, y - 42, 14, '#ffb347', 0.06);
  pixelCircle(ctx, x, y - 42, 6, '#ffd166', 0.08);
  px(ctx, x - 2, y - 46, 5, 2, '#2a2620');
}

function rubble(ctx: CanvasRenderingContext2D, x: number, y: number, theme: TerrainTheme): void {
  const dark = theme === 'jungle' ? '#2a2622' : '#151a1f';
  const mid = theme === 'jungle' ? '#47403a' : '#2a3338';
  px(ctx, x - 8, y - 3, 7, 3, dark);
  px(ctx, x, y - 5, 9, 5, mid);
  px(ctx, x + 9, y - 2, 5, 2, dark);
  px(ctx, x - 12, y - 1, 4, 1, mid, 0.8);
}

export function drawDeco(
  ctx: CanvasRenderingContext2D,
  deco: DecoDef,
  theme: TerrainTheme,
  time: number,
): void {
  const { x, y, kind } = deco;
  const flip = deco.flip ?? false;
  switch (kind) {
    case 'bush':
      bush(ctx, x, y, theme, flip);
      break;
    case 'fern':
      fern(ctx, x, y, theme, flip);
      break;
    case 'rock':
      rock(ctx, x, y, theme);
      break;
    case 'pillar':
      pillar(ctx, x, y, theme);
      break;
    case 'sign':
      sign(ctx, x, y, theme);
      break;
    case 'vent':
      vent(ctx, x, y, theme, time);
      break;
    case 'pipe':
      pipe(ctx, x, y, theme);
      break;
    case 'lamp':
      lamp(ctx, x, y, theme, time);
      break;
    case 'rubble':
      rubble(ctx, x, y, theme);
      break;
    case 'crate':
      px(ctx, x - 8, y - 15, 16, 15, '#3a2a1e');
      px(ctx, x - 8, y - 15, 16, 2, '#8e6a45');
      px(ctx, x - 8, y - 15, 2, 15, '#6d5134');
      px(ctx, x + 6, y - 15, 2, 15, '#1f1611');
      pixelLine(ctx, x - 6, y - 13, x + 6, y - 1, '#221811', 0.7);
      pixelLine(ctx, x + 6, y - 13, x - 6, y - 1, '#221811', 0.7);
      break;
    case 'canopy':
      pixelEllipse(ctx, x, y - 12, 30, 14, '#0b211c');
      pixelEllipse(ctx, x + 14, y - 20, 22, 12, '#0e2a22');
      pixelEllipse(ctx, x - 18, y - 8, 20, 10, '#0a1c18');
      pixelEllipse(ctx, x + 6, y - 24, 13, 7, '#17382c', 0.8);
      break;
  }
}

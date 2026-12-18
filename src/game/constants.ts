export const VIEW_W = 384;
export const VIEW_H = 216;
export const HUD_H = 18;
export const STEP = 1 / 60;
export const GRAVITY = 900;
export const GROUND_Y = 176;
export const HAZARD_Y = 188;
export const PLAYER_SPEED = 114;
export const JUMP_VELOCITY = -332;
export const MAX_FALL_SPEED = 540;
export const PLAYER_W = 16;
export const PLAYER_H = 24;

export type WeaponId = 'N' | 'M' | 'S' | 'L' | 'F';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  cadence: number;
  bulletSpeed: number;
  damage: number;
  maxBullets: number;
  count: number;
  spread: number;
  color: string;
  glow: string;
  radius: number;
  pierce: boolean;
  splash: number;
  life: number;
}

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  N: {
    id: 'N',
    name: '标准步枪',
    cadence: 0.17,
    bulletSpeed: 470,
    damage: 1,
    maxBullets: 4,
    count: 1,
    spread: 0,
    color: '#ffe9a3',
    glow: '#ffb347',
    radius: 1.5,
    pierce: false,
    splash: 0,
    life: 1.1,
  },
  M: {
    id: 'M',
    name: '机枪',
    cadence: 0.075,
    bulletSpeed: 500,
    damage: 1,
    maxBullets: 8,
    count: 1,
    spread: 0,
    color: '#ffd38a',
    glow: '#ff8a3a',
    radius: 1.5,
    pierce: false,
    splash: 0,
    life: 1.0,
  },
  S: {
    id: 'S',
    name: '散弹',
    cadence: 0.27,
    bulletSpeed: 395,
    damage: 1,
    maxBullets: 15,
    count: 5,
    spread: 22,
    color: '#9feeff',
    glow: '#36b7df',
    radius: 1.6,
    pierce: false,
    splash: 0,
    life: 0.95,
  },
  L: {
    id: 'L',
    name: '激光',
    cadence: 0.24,
    bulletSpeed: 760,
    damage: 2,
    maxBullets: 2,
    count: 1,
    spread: 0,
    color: '#f1d5ff',
    glow: '#b574ff',
    radius: 1.7,
    pierce: true,
    splash: 0,
    life: 0.7,
  },
  F: {
    id: 'F',
    name: '火焰',
    cadence: 0.34,
    bulletSpeed: 250,
    damage: 2,
    maxBullets: 2,
    count: 1,
    spread: 0,
    color: '#ffd37a',
    glow: '#ff5a26',
    radius: 4,
    pierce: false,
    splash: 18,
    life: 0.9,
  },
};

export const WEAPON_ORDER: WeaponId[] = ['S', 'M', 'L', 'F'];

export type DifficultyId = 'easy' | 'normal' | 'hard';

export interface DifficultySpec {
  id: DifficultyId;
  name: string;
  startLives: number;
  enemyInterval: number;
  enemyBulletSpeed: number;
  bossInterval: number;
  bossBulletSpeed: number;
  bossHealth: number;
}

export const DIFFICULTIES: Record<DifficultyId, DifficultySpec> = {
  easy: {
    id: 'easy',
    name: '新兵',
    startLives: 5,
    enemyInterval: 1.28,
    enemyBulletSpeed: 0.85,
    bossInterval: 1.2,
    bossBulletSpeed: 0.86,
    bossHealth: 0.85,
  },
  normal: {
    id: 'normal',
    name: '老兵',
    startLives: 3,
    enemyInterval: 1,
    enemyBulletSpeed: 1,
    bossInterval: 1,
    bossBulletSpeed: 1,
    bossHealth: 1,
  },
  hard: {
    id: 'hard',
    name: '地狱',
    startLives: 2,
    enemyInterval: 0.76,
    enemyBulletSpeed: 1.16,
    bossInterval: 0.78,
    bossBulletSpeed: 1.16,
    bossHealth: 1.18,
  },
};

export const PLAYER_COLORS = [
  { accent: '#4ea6ff', accentDark: '#1d4f99', accentLight: '#a6d7ff', label: 'P1' },
  { accent: '#ff6d5e', accentDark: '#8f2422', accentLight: '#ffb3a6', label: 'P2' },
] as const;

export const PLAYER_BULLET_PALETTE = {
  player: '#fff2b0',
  playerHot: '#ffffff',
  enemy: '#ff8a4e',
  enemyHot: '#fff0c2',
};

export const EXTRA_LIFE_EVERY = 30000;
export const CONTINUE_SECONDS = 10;

export const SCORES = {
  soldier: 100,
  elite: 250,
  runner: 150,
  turret: 300,
  mortar: 400,
  drone: 250,
  pod: 300,
  crate: 50,
  barrel: 50,
  boss: 5000,
} as const;

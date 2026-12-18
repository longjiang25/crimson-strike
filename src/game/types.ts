import type { WeaponId } from './constants';

export type ThemeId = 'jungle' | 'fortress' | 'dawn';
export type TerrainTheme = 'jungle' | 'fortress';

export interface BackdropLayer {
  image: HTMLCanvasElement;
  factor: number;
}

export interface Backdrop {
  id: ThemeId;
  sky: (ctx: CanvasRenderingContext2D) => void;
  layers: BackdropLayer[];
  ambient: (ctx: CanvasRenderingContext2D, cameraX: number, time: number) => void;
}

export type EnemyKind =
  | 'soldier'
  | 'elite'
  | 'runner'
  | 'turret'
  | 'mortar'
  | 'drone'
  | 'pod'
  | 'crate'
  | 'barrel';

export type BossKind = 'warden' | 'crucible';

export interface GroundSegment {
  x1: number;
  x2: number;
  y: number;
}

export type PlatformKind = 'wood' | 'stone' | 'metal';

export interface PlatformDef {
  x: number;
  y: number;
  w: number;
  kind?: PlatformKind;
}

export type DecoKind =
  | 'bush'
  | 'fern'
  | 'rock'
  | 'pillar'
  | 'sign'
  | 'vent'
  | 'pipe'
  | 'lamp'
  | 'rubble'
  | 'crate'
  | 'canopy';

export interface DecoDef {
  x: number;
  y: number;
  kind: DecoKind;
  flip?: boolean;
  scale?: number;
}

/**
 * Spawn definitions are triggered when `camera.x + VIEW_W >= at`.
 * `x`/`y` place a unit at an explicit world position; otherwise it enters from
 * the right edge of the screen. `count` units are released `gap` seconds apart.
 */
export interface SpawnDef {
  at: number;
  kind: EnemyKind;
  x?: number;
  y?: number;
  count?: number;
  gap?: number;
  spacing?: number;
  delay?: number;
  drop?: WeaponId | '1UP';
}

export interface StageDef {
  id: string;
  title: string;
  english: string;
  kicker: string;
  description: string;
  hint: string;
  theme: TerrainTheme;
  backdropTheme: ThemeId;
  music: 'stage1' | 'stage2';
  bossMusic: 'boss';
  width: number;
  boss: BossKind;
  bossName: string;
  bossTriggerX: number;
  cameraLockX: number;
  bossX: number;
  bossY: number;
  ground: GroundSegment[];
  platforms: PlatformDef[];
  decos: DecoDef[];
  spawns: SpawnDef[];
  checkpoints: number[];
  clearLine: string;
}

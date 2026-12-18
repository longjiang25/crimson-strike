import type { DifficultyId } from './constants';
import { isTouchDevice } from './util';

export interface GameSettings {
  difficulty: DifficultyId;
  musicVolume: number;
  sfxVolume: number;
  screenShake: boolean;
  crt: boolean;
  touchControls: boolean;
  muted: boolean;
}

export interface ScoreEntry {
  score: number;
  stage: number;
  completed: boolean;
  players: 1 | 2;
  difficulty: DifficultyId;
  date: string;
  time: number;
  kills: number;
}

const SETTINGS_KEY = 'crimson-strike:settings:v1';
const SCORES_KEY = 'crimson-strike:scores:v1';

export function defaultSettings(): GameSettings {
  return {
    difficulty: 'normal',
    musicVolume: 55,
    sfxVolume: 80,
    screenShake: true,
    crt: true,
    touchControls: isTouchDevice(),
    muted: false,
  };
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
}

export function loadSettings(): GameSettings {
  const defaults = defaultSettings();
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      difficulty:
        parsed.difficulty === 'easy' || parsed.difficulty === 'normal' || parsed.difficulty === 'hard'
          ? parsed.difficulty
          : defaults.difficulty,
      musicVolume: clampNumber(parsed.musicVolume, 0, 100, defaults.musicVolume),
      sfxVolume: clampNumber(parsed.sfxVolume, 0, 100, defaults.sfxVolume),
      screenShake: typeof parsed.screenShake === 'boolean' ? parsed.screenShake : defaults.screenShake,
      crt: typeof parsed.crt === 'boolean' ? parsed.crt : defaults.crt,
      touchControls: typeof parsed.touchControls === 'boolean' ? parsed.touchControls : defaults.touchControls,
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : defaults.muted,
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Storage can be unavailable in private windows; the game still runs.
  }
}

export function loadHighScores(): ScoreEntry[] {
  try {
    const raw = window.localStorage.getItem(SCORES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const cleaned: ScoreEntry[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const candidate = item as Partial<ScoreEntry>;
      if (typeof candidate.score !== 'number' || !Number.isFinite(candidate.score)) continue;
      const difficulty: DifficultyId =
        candidate.difficulty === 'easy' || candidate.difficulty === 'normal' || candidate.difficulty === 'hard'
          ? candidate.difficulty
          : 'normal';
      cleaned.push({
        score: Math.max(0, Math.floor(candidate.score)),
        stage: clampNumber(candidate.stage, 1, 2, 1),
        completed: candidate.completed === true,
        players: candidate.players === 2 ? 2 : 1,
        difficulty,
        date: typeof candidate.date === 'string' ? candidate.date : '',
        time: clampNumber(candidate.time, 0, 999999, 0),
        kills: clampNumber(candidate.kills, 0, 99999, 0),
      });
    }
    return cleaned.sort((a, b) => b.score - a.score).slice(0, 8);
  } catch {
    return [];
  }
}

export function addHighScore(entry: ScoreEntry): { entries: ScoreEntry[]; rank: number } {
  const entries = loadHighScores();
  const record: ScoreEntry = { ...entry, score: Math.max(0, Math.floor(entry.score)) };
  entries.push(record);
  entries.sort((a, b) => b.score - a.score);
  const rankIndex = entries.indexOf(record);
  const trimmed = entries.slice(0, 8);
  try {
    window.localStorage.setItem(SCORES_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage errors
  }
  return { entries: trimmed, rank: rankIndex >= 0 && rankIndex < 8 ? rankIndex + 1 : -1 };
}

export function bestScore(): number {
  return loadHighScores()[0]?.score ?? 0;
}

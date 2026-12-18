import {
  CONTINUE_SECONDS,
  DIFFICULTIES,
  STEP,
  type DifficultyId,
} from './game/constants';
import { createBackdrops } from './game/scenery';
import { createSpriteLibrary } from './game/art';
import { AudioEngine } from './game/audio';
import { Input } from './game/input';
import { STAGES } from './game/stage-data';
import { TitleScene } from './game/title-scene';
import { World } from './game/world';
import {
  addHighScore,
  loadHighScores,
  loadSettings,
  saveSettings,
  type GameSettings,
  type ScoreEntry,
} from './game/storage';
import { formatScore, formatTime } from './game/util';
import type { Backdrop } from './game/types';

type Mode =
  | 'title'
  | 'options'
  | 'howto'
  | 'scores'
  | 'intro'
  | 'playing'
  | 'paused'
  | 'stageclear'
  | 'continue'
  | 'gameover'
  | 'victory';

type IntroMode = 'start' | 'next' | 'continue' | 'checkpoint';
type ReturnMode = 'title' | 'paused';

const SCREEN_FOR_MODE: Partial<Record<Mode, string>> = {
  title: 'screen-title',
  options: 'screen-options',
  howto: 'screen-howto',
  scores: 'screen-scores',
  intro: 'screen-intro',
  paused: 'screen-paused',
  stageclear: 'screen-stageclear',
  continue: 'screen-continue',
  gameover: 'screen-gameover',
  victory: 'screen-victory',
};

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element #${id}`);
  return element as T;
}

export class App {
  mode: Mode = 'title';
  background: 'title' | 'world' | 'victory' = 'title';
  world: World | null = null;
  stageIndex = 0;
  playerCount: 1 | 2 = 1;
  runDifficulty: DifficultyId = 'normal';
  runKills = 0;
  runTime = 0;
  continues = 0;
  highScores: ScoreEntry[] = [];
  lastRank = -1;
  runRecorded = false;
  debugGodMode = false;

  private readonly shell: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly input = new Input();
  private readonly audio = new AudioEngine();
  private readonly sprites = createSpriteLibrary();
  private readonly backdrops: Record<'jungle' | 'fortress' | 'dawn', Backdrop> = createBackdrops();
  private readonly titleScene = new TitleScene('title');
  private readonly victoryScene = new TitleScene('victory');
  private readonly screens: HTMLElement[];
  private settings: GameSettings;
  private returnMode: ReturnMode = 'title';
  private introMode: IntroMode = 'start';
  private introTimer = 0;
  private continueTimer = 0;
  private continueLastCount = CONTINUE_SECONDS;
  private committedWorld: World | null = null;
  private lastTime = 0;
  private accumulator = 0;
  private toastHandle = 0;

  constructor() {
    this.shell = byId('shell');
    this.canvas = byId<HTMLCanvasElement>('game');
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas is unavailable');
    this.ctx = ctx;
    this.screens = Array.from(document.querySelectorAll<HTMLElement>('.screen'));
    this.settings = loadSettings();
    this.highScores = loadHighScores();

    this.bindEvents();
    this.syncSettingsUi();
    this.applySettings();
    this.renderScores();
    this.syncShell();
    this.syncPwaUi();
    this.showTitle();
  }

  start(): void {
    window.requestAnimationFrame(this.frame);
  }

  /* ------------------------------------------------------------------ */
  /*  Boot / event wiring                                                */
  /* ------------------------------------------------------------------ */

  private bindEvents(): void {
    this.shell.addEventListener('click', this.onShellClick);
    window.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    const musicSlider = byId<HTMLInputElement>('opt-music');
    musicSlider.addEventListener('input', () => {
      this.settings.musicVolume = Number(musicSlider.value);
      byId<HTMLOutputElement>('opt-music-val').textContent = musicSlider.value;
      this.applySettings();
      saveSettings(this.settings);
    });
    const sfxSlider = byId<HTMLInputElement>('opt-sfx');
    sfxSlider.addEventListener('input', () => {
      this.settings.sfxVolume = Number(sfxSlider.value);
      byId<HTMLOutputElement>('opt-sfx-val').textContent = sfxSlider.value;
      this.applySettings();
      saveSettings(this.settings);
    });
  }

  private onVisibilityChange = (): void => {
    if (document.hidden && this.mode === 'playing') this.pauseGame();
  };

  private onShellClick = (event: MouseEvent): void => {
    this.audio.unlock();
    const target = event.target as HTMLElement | null;
    if (!target) return;
    const button = target.closest('button');
    if (!button) return;

    if (button.closest('.screen')) {
      this.audio.playSfx('menuSelect');
    }

    const actionButton = button.dataset.action;
    if (actionButton) {
      this.handleAction(actionButton);
      return;
    }
    const difficulty = button.dataset.difficulty;
    if (difficulty === 'easy' || difficulty === 'normal' || difficulty === 'hard') {
      this.setDifficulty(difficulty);
      return;
    }

    switch (button.id) {
      case 'btn-next-stage':
        this.advanceFromStageClear();
        break;
      case 'btn-continue':
        this.continueRun();
        break;
      case 'btn-surrender':
        this.finalizeGameOver();
        break;
      case 'btn-gameover-retry':
        this.retryRun();
        break;
      case 'btn-gameover-title':
        this.returnToTitle();
        break;
      case 'btn-victory-again':
        this.againFromVictory();
        break;
      case 'btn-victory-title':
        this.returnToTitle();
        break;
      case 'btn-quick-pause':
        if (this.mode === 'playing') this.pauseGame();
        this.blurActive();
        break;
      case 'btn-quick-mute':
        this.toggleMute();
        this.blurActive();
        break;
      case 'btn-quick-fullscreen':
        this.toggleFullscreen();
        this.blurActive();
        break;
      case 'opt-shake':
        this.settings.screenShake = !this.settings.screenShake;
        this.applySettings();
        saveSettings(this.settings);
        this.syncSettingsUi();
        break;
      case 'opt-crt':
        this.settings.crt = !this.settings.crt;
        this.applySettings();
        saveSettings(this.settings);
        this.syncSettingsUi();
        break;
      case 'opt-touch':
        this.settings.touchControls = !this.settings.touchControls;
        this.applySettings();
        saveSettings(this.settings);
        this.syncSettingsUi();
        break;
    }
  };

  private handleAction(action: string): void {
    switch (action) {
      case 'start-1p':
        this.requestMobileFullscreen();
        this.startRun(1);
        break;
      case 'start-2p':
        this.requestMobileFullscreen();
        this.startRun(2);
        break;
      case 'options':
        this.openOptions(this.mode === 'paused' ? 'paused' : 'title');
        break;
      case 'howto':
        this.openHowto(this.mode === 'paused' ? 'paused' : 'title');
        break;
      case 'scores':
        this.openScores();
        break;
      case 'back':
        this.closeSubScreen();
        break;
      case 'resume':
        this.resumeGame();
        break;
      case 'restart-checkpoint':
        this.restartFromCheckpoint();
        break;
      case 'quit-run':
        this.quitRun();
        break;
    }
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat) return;
    const target = event.target as HTMLElement | null;
    const inField =
      !!target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable);

    if (event.code === 'KeyM' && !inField) {
      event.preventDefault();
      this.toggleMute();
      return;
    }
    if (event.code === 'KeyF' && !inField) {
      event.preventDefault();
      this.toggleFullscreen();
      return;
    }

    if (this.mode === 'playing') {
      if (event.code === 'Escape' || event.code === 'KeyP') {
        event.preventDefault();
        this.pauseGame();
      }
      return;
    }

    if (this.mode === 'intro') {
      if (event.code === 'Enter' || event.code === 'NumpadEnter' || event.code === 'Space') {
        event.preventDefault();
        this.skipIntro();
      }
      return;
    }

    const confirm = event.code === 'Enter' || event.code === 'NumpadEnter';

    if (this.mode === 'title') {
      if (event.code === 'ArrowUp' || event.code === 'ArrowDown') {
        event.preventDefault();
        this.moveMenuFocus(event.code === 'ArrowDown' ? 1 : -1);
      } else if (confirm && !this.isControlFocused()) {
        event.preventDefault();
        this.startRun(1);
      }
      return;
    }

    if (this.mode === 'paused') {
      if (event.code === 'Escape' || event.code === 'KeyP') {
        event.preventDefault();
        this.resumeGame();
      } else if (event.code === 'ArrowUp' || event.code === 'ArrowDown') {
        event.preventDefault();
        this.moveMenuFocus(event.code === 'ArrowDown' ? 1 : -1);
      } else if (confirm && !this.isControlFocused()) {
        event.preventDefault();
        this.resumeGame();
      }
      return;
    }

    if (this.mode === 'options' || this.mode === 'howto' || this.mode === 'scores') {
      if (event.code === 'Escape') {
        event.preventDefault();
        this.closeSubScreen();
      }
      return;
    }

    if (this.mode === 'continue') {
      if (event.code === 'Escape') {
        event.preventDefault();
        this.finalizeGameOver();
      } else if (confirm && !this.isControlFocused()) {
        event.preventDefault();
        this.continueRun();
      }
      return;
    }

    if (this.mode === 'stageclear') {
      if (confirm && !this.isControlFocused()) {
        event.preventDefault();
        this.advanceFromStageClear();
      }
      return;
    }

    if (this.mode === 'gameover') {
      if (event.code === 'Escape') {
        event.preventDefault();
        this.returnToTitle();
      } else if (confirm && !this.isControlFocused()) {
        event.preventDefault();
        this.retryRun();
      }
      return;
    }

    if (this.mode === 'victory') {
      if (event.code === 'Escape') {
        event.preventDefault();
        this.returnToTitle();
      } else if (confirm && !this.isControlFocused()) {
        event.preventDefault();
        this.againFromVictory();
      }
    }
  };

  private isControlFocused(): boolean {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement)) return false;
    const tag = active.tagName;
    return tag === 'BUTTON' || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || active.isContentEditable;
  }

  private moveMenuFocus(direction: 1 | -1): void {
    const screenId = SCREEN_FOR_MODE[this.mode];
    if (!screenId) return;
    const screen = byId(screenId);
    const items = Array.from(screen.querySelectorAll<HTMLElement>('.menu-item'));
    if (items.length === 0) return;
    const active = document.activeElement as HTMLElement | null;
    let index = items.findIndex((item) => item === active);
    if (index < 0) index = 0;
    else index = (index + direction + items.length) % items.length;
    this.audio.playSfx('menuMove');
    items[index].focus({ preventScroll: true });
  }

  /* ------------------------------------------------------------------ */
  /*  Settings / view sync                                               */
  /* ------------------------------------------------------------------ */

  private applySettings(): void {
    this.audio.setVolumes(this.settings.musicVolume, this.settings.sfxVolume);
    this.audio.setMuted(this.settings.muted);
    this.syncShell();
  }

  private syncShell(): void {
    this.shell.classList.toggle('crt-on', this.settings.crt);
    this.shell.classList.toggle('touch-on', this.settings.touchControls);
    this.shell.classList.toggle('is-muted', this.settings.muted);
    this.shell.classList.toggle('is-playing', this.mode === 'playing');
    this.shell.dataset.mode = this.mode;
    this.input.enabled = this.mode === 'playing';
  }

  private syncSettingsUi(): void {
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-difficulty]')) {
      button.setAttribute('aria-checked', String(button.dataset.difficulty === this.settings.difficulty));
    }
    const musicSlider = byId<HTMLInputElement>('opt-music');
    musicSlider.value = String(this.settings.musicVolume);
    byId<HTMLOutputElement>('opt-music-val').textContent = String(this.settings.musicVolume);
    const sfxSlider = byId<HTMLInputElement>('opt-sfx');
    sfxSlider.value = String(this.settings.sfxVolume);
    byId<HTMLOutputElement>('opt-sfx-val').textContent = String(this.settings.sfxVolume);
    this.setToggleUi(byId<HTMLButtonElement>('opt-shake'), this.settings.screenShake);
    this.setToggleUi(byId<HTMLButtonElement>('opt-crt'), this.settings.crt);
    this.setToggleUi(byId<HTMLButtonElement>('opt-touch'), this.settings.touchControls);
    const notes: Record<DifficultyId, string> = {
      easy: '新兵：5 条命，敌方射速与弹速更慢。第一次进入丛林，从这里开始。',
      normal: '老兵：3 条命，标准街机强度。死亡会丢失当前武器，续关从检查点开始。',
      hard: '地狱：2 条命，弹如雨下。为熟悉八向枪法和平台跳跃的战士准备。',
    };
    byId('difficulty-note').textContent = notes[this.settings.difficulty];
  }

  private setToggleUi(button: HTMLButtonElement, on: boolean): void {
    button.setAttribute('aria-checked', String(on));
    const label = button.querySelector('span');
    if (label) label.textContent = on ? 'ON' : 'OFF';
  }

  private setDifficulty(difficulty: DifficultyId): void {
    this.settings.difficulty = difficulty;
    this.syncSettingsUi();
    saveSettings(this.settings);
    if (this.world && this.returnMode === 'paused') {
      this.showToast('难度调整将从下一次任务开始生效');
    }
  }

  private toggleMute(): void {
    this.settings.muted = !this.settings.muted;
    applySettingsVolume(this.audio, this.settings);
    this.syncShell();
    saveSettings(this.settings);
    this.updateMuteButton();
    this.showToast(this.settings.muted ? '声音：关闭' : '声音：开启');
  }

  private updateMuteButton(): void {
    const button = byId<HTMLButtonElement>('btn-quick-mute');
    button.setAttribute('aria-label', this.settings.muted ? '取消静音' : '静音');
    button.title = this.settings.muted ? '取消静音 (M)' : '静音 (M)';
  }

  private async toggleFullscreen(): Promise<void> {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      this.showToast('当前浏览器不支持全屏模式');
    }
  }

  /** Touch devices: use the start tap to request fullscreen while we have a user gesture. */
  private requestMobileFullscreen(): void {
    if (!window.matchMedia('(pointer: coarse)').matches) return;
    if (document.fullscreenElement) return;
    if (document.fullscreenEnabled !== true) return;
    const root = document.documentElement;
    if (typeof root.requestFullscreen !== 'function') return;
    root
      .requestFullscreen()
      .then(() => {
        try {
          const orientation = screen.orientation as ScreenOrientation & {
            lock?: (orientation: 'landscape') => Promise<void>;
          };
          const lockResult = orientation.lock?.('landscape');
          if (lockResult) void lockResult.catch(() => undefined);
        } catch {
          // Some browsers block orientation locking; the in-game rotate hint still applies.
        }
      })
      .catch(() => {
        // Browsers without fullscreen (notably iPhone Safari) keep playing in-page.
      });
  }

  /** Hides browser-only controls when the game is installed as an app or lacks the API. */
  private syncPwaUi(): void {
    const fullscreenButton = byId<HTMLButtonElement>('btn-quick-fullscreen');
    const browserFs = typeof document.documentElement.requestFullscreen === 'function';
    const canFullscreen = browserFs && document.fullscreenEnabled === true;
    const displayFullscreen = window.matchMedia('(display-mode: fullscreen)').matches;
    fullscreenButton.hidden = !canFullscreen || displayFullscreen;

    const nav = navigator as Navigator & { standalone?: boolean };
    const installed =
      displayFullscreen ||
      window.matchMedia('(display-mode: standalone)').matches ||
      nav.standalone === true;
    this.shell.classList.toggle('pwa-standalone', installed);
  }

  private showToast(message: string): void {
    const toast = byId('toast');
    toast.textContent = message;
    toast.classList.add('show');
    window.clearTimeout(this.toastHandle);
    this.toastHandle = window.setTimeout(() => toast.classList.remove('show'), 1800);
  }

  /* ------------------------------------------------------------------ */
  /*  Screen / modal plumbing                                            */
  /* ------------------------------------------------------------------ */

  private setMode(mode: Mode): void {
    this.mode = mode;
    const screenId = SCREEN_FOR_MODE[mode];
    for (const screen of this.screens) {
      screen.classList.toggle('active', screen.id === screenId);
    }
    this.syncShell();
  }

  private queueFocus(selector: string): void {
    window.requestAnimationFrame(() => {
      if (this.mode === 'playing' || this.mode === 'intro') return;
      const element = document.querySelector<HTMLElement>(selector);
      if (element && element.offsetParent !== null) {
        element.focus({ preventScroll: true });
      }
    });
  }

  private blurActive(): void {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  private updateTitleBest(): void {
    const best = this.highScores[0]?.score ?? 0;
    byId('title-best').textContent = formatScore(best, 7);
  }

  private renderScores(): void {
    const tbody = byId<HTMLTableSectionElement>('scores-body');
    const table = document.querySelector<HTMLTableElement>('.score-table');
    const empty = byId('scores-empty');
    tbody.replaceChildren();
    if (this.highScores.length === 0) {
      table?.classList.add('hidden');
      empty.classList.add('show');
      return;
    }
    table?.classList.remove('hidden');
    empty.classList.remove('show');
    this.highScores.forEach((entry, index) => {
      const row = document.createElement('tr');
      const values = [
        String(index + 1).padStart(2, '0'),
        formatScore(entry.score, 7),
        entry.completed ? '通关' : `STAGE ${entry.stage}`,
        entry.players === 2 ? '2P' : '1P',
        DIFFICULTIES[entry.difficulty].name,
        entry.date ? entry.date.slice(0, 10) : '—',
      ];
      for (const value of values) {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.appendChild(cell);
      }
      tbody.appendChild(row);
    });
  }

  /* ------------------------------------------------------------------ */
  /*  Title / modals                                                     */
  /* ------------------------------------------------------------------ */

  private showTitle(): void {
    this.world = null;
    this.background = 'title';
    this.setMode('title');
    this.input.reset();
    this.blurActive();
    this.audio.stopMusic(0.22);
    this.audio.playMusic('title');
    this.updateTitleBest();
    this.updateMuteButton();
    this.queueFocus('#screen-title .title-menu .menu-item');
  }

  private openOptions(returnTo: ReturnMode): void {
    this.returnMode = returnTo;
    this.background = returnTo === 'paused' ? 'world' : 'title';
    this.setMode('options');
    this.syncSettingsUi();
    this.queueFocus(`[data-difficulty="${this.settings.difficulty}"]`);
  }

  private openHowto(returnTo: ReturnMode): void {
    this.returnMode = returnTo;
    this.background = returnTo === 'paused' ? 'world' : 'title';
    this.setMode('howto');
    this.queueFocus('#screen-howto [data-action="back"]');
  }

  private openScores(): void {
    this.returnMode = 'title';
    this.background = 'title';
    this.setMode('scores');
    this.renderScores();
    this.updateTitleBest();
    this.queueFocus('#screen-scores [data-action="back"]');
  }

  private closeSubScreen(): void {
    if (this.mode !== 'options' && this.mode !== 'howto' && this.mode !== 'scores') return;
    if (this.returnMode === 'paused' && this.world) {
      this.background = 'world';
      this.setMode('paused');
      this.queueFocus('#screen-paused .pause-menu .menu-item');
    } else {
      this.background = 'title';
      this.setMode('title');
      this.updateTitleBest();
      this.queueFocus('#screen-title .title-menu .menu-item');
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Run lifecycle                                                      */
  /* ------------------------------------------------------------------ */

  startRun(players: 1 | 2): void {
    this.audio.unlock();
    this.playerCount = players;
    this.runDifficulty = this.settings.difficulty;
    this.runKills = 0;
    this.runTime = 0;
    this.continues = 0;
    this.lastRank = -1;
    this.runRecorded = false;
    this.committedWorld = null;
    this.world = null;
    const startLives = DIFFICULTIES[this.runDifficulty].startLives;
    this.beginStage(0, {
      scores: [0, 0],
      lives: [startLives, startLives],
      checkpoint: 0,
      introMode: 'start',
    });
  }

  private beginStage(
    stageIndex: number,
    options: {
      scores: [number, number];
      lives: [number, number];
      checkpoint: number;
      introMode: IntroMode;
    },
  ): void {
    this.stageIndex = stageIndex;
    const stage = STAGES[stageIndex];
    this.world = new World({
      stageIndex,
      playerCount: this.playerCount,
      difficulty: this.runDifficulty,
      scores: options.scores,
      lives: options.lives,
      checkpoint: options.checkpoint,
      sprites: this.sprites,
      backdrops: this.backdrops,
      audio: this.audio,
      settings: this.settings,
      godMode: this.debugGodMode,
      callbacks: {
        onBossStart: () => {
          if (this.mode === 'playing') this.audio.playMusic('boss');
        },
        onStageClear: () => {
          this.handleStageClear();
        },
        onGameOver: () => {
          this.handleWorldGameOver();
        },
      },
    });
    this.background = 'world';
    this.introMode = options.introMode;
    this.introTimer = options.introMode === 'continue' ? 1.45 : 2.55;
    this.populateIntro(stage.kicker);
    this.setMode('intro');
    this.input.reset();
    this.input.releaseAllTouch();
    this.blurActive();
    this.audio.playMusic(stage.music);
    this.syncShell();
  }

  private populateIntro(kicker: string): void {
    const stage = STAGES[this.stageIndex];
    const kickerText =
      this.introMode === 'continue'
        ? 'CONTINUE / CHECKPOINT'
        : this.introMode === 'checkpoint'
          ? 'RETRY CHECKPOINT'
          : kicker;
    byId('intro-kicker').textContent = kickerText;
    byId('intro-stage').textContent = `STAGE ${this.stageIndex + 1}`;
    byId('intro-title').textContent = stage.title;
    byId('intro-desc').textContent = stage.description;
    byId('intro-hint').textContent = stage.hint;
  }

  skipIntro(): void {
    if (this.mode === 'intro') this.startPlaying();
  }

  private startPlaying(): void {
    if (this.mode !== 'intro') return;
    this.background = 'world';
    this.setMode('playing');
    this.input.reset();
    this.input.enabled = true;
    this.blurActive();
    this.syncShell();
  }

  private handleStageClear(): void {
    if (!this.world) return;
    this.commitWorldStats();
    this.setMode('stageclear');
    this.input.releaseAllTouch();
    this.blurActive();
    this.audio.stopMusic(0.16);
    this.audio.playSfx('clear');
    this.populateStageClear();
    this.queueFocus('#btn-next-stage');
    this.syncShell();
  }

  private populateStageClear(): void {
    const world = this.world;
    if (!world) return;
    byId('clear-title').textContent = this.stageIndex === STAGES.length - 1 ? 'FINAL STAGE CLEAR' : 'STAGE CLEAR';
    byId('clear-score').textContent = formatScore(world.totalScore, 7);
    byId('clear-time').textContent = formatTime(world.stageTime);
    byId('clear-kills').textContent = String(world.kills);
    byId('clear-bonus').textContent = '每人 +5000';
    byId('clear-line').textContent = world.stage.clearLine;
    const nextLabel = byId('btn-next-stage').querySelector('span');
    if (nextLabel) nextLabel.textContent = this.stageIndex === STAGES.length - 1 ? '进入结局' : '继续';
  }

  advanceFromStageClear(): void {
    if (this.mode !== 'stageclear' || !this.world) return;
    const world = this.world;
    if (this.stageIndex < STAGES.length - 1) {
      const startLives = DIFFICULTIES[this.runDifficulty].startLives;
      const scores: [number, number] = [
        world.players[0]?.score ?? 0,
        world.players[1]?.score ?? 0,
      ];
      const lives: [number, number] = [
        Math.max(world.players[0]?.lives ?? startLives, startLives),
        Math.max(world.players[1]?.lives ?? startLives, startLives),
      ];
      this.beginStage(this.stageIndex + 1, {
        scores,
        lives,
        checkpoint: 0,
        introMode: 'next',
      });
    } else {
      this.goVictory();
    }
  }

  private goVictory(): void {
    if (!this.world) return;
    const rank = this.recordRun(true);
    this.background = 'victory';
    this.setMode('victory');
    this.input.releaseAllTouch();
    this.blurActive();
    this.audio.stopMusic(0.2);
    this.audio.playMusic('victory');
    this.populateVictory(rank);
    this.queueFocus('#btn-victory-again');
    this.syncShell();
  }

  private populateVictory(rank: number): void {
    const world = this.world;
    if (!world) return;
    byId('victory-score').textContent = formatScore(world.totalScore, 7);
    byId('victory-time').textContent = formatTime(this.runTime);
    byId('victory-kills').textContent = String(this.runKills);
    byId('victory-continues').textContent = String(this.continues);
    const record = byId('victory-record');
    record.classList.remove('dim');
    record.textContent = rank === 1 ? 'NEW RECORD' : rank > 1 ? `TOP ${rank}` : '记录已归档';
  }

  private handleWorldGameOver(): void {
    if (!this.world) return;
    if (this.mode !== 'playing') return;
    this.background = 'world';
    this.continueTimer = CONTINUE_SECONDS;
    this.continueLastCount = CONTINUE_SECONDS;
    byId('continue-count').textContent = String(CONTINUE_SECONDS);
    this.setMode('continue');
    this.input.releaseAllTouch();
    this.blurActive();
    this.audio.stopMusic(0.2);
    this.audio.playSfx('gameOver');
    this.queueFocus('#btn-continue');
    this.syncShell();
  }

  continueRun(): void {
    if (this.mode !== 'continue' || !this.world) return;
    const world = this.world;
    this.commitWorldStats();
    this.continues += 1;
    const scores: [number, number] = [
      world.players[0]?.score ?? 0,
      world.players[1]?.score ?? 0,
    ];
    const startLives = DIFFICULTIES[this.runDifficulty].startLives;
    const checkpoint = world.checkpointIndex;
    this.beginStage(this.stageIndex, {
      scores,
      lives: [startLives, startLives],
      checkpoint,
      introMode: 'continue',
    });
  }

  finalizeGameOver(): void {
    if (!this.world) return;
    if (this.mode !== 'continue' && this.mode !== 'gameover') return;
    this.commitWorldStats();
    const rank = this.recordRun(false);
    this.background = 'world';
    this.setMode('gameover');
    this.input.releaseAllTouch();
    this.blurActive();
    this.audio.stopMusic(0.2);
    this.populateGameOver(rank);
    this.queueFocus('#btn-gameover-retry');
    this.syncShell();
  }

  private populateGameOver(rank: number): void {
    const world = this.world;
    if (!world) return;
    byId('over-score').textContent = formatScore(world.totalScore, 7);
    byId('over-stage').textContent = `STAGE ${this.stageIndex + 1}`;
    byId('over-kills').textContent = String(this.runKills);
    byId('over-time').textContent = formatTime(this.runTime);
    byId('over-record').textContent =
      rank === 1
        ? 'NEW RECORD · 作战档案已更新'
        : rank > 1
          ? '作战记录已写入档案。'
          : '本次作战未留下记录。';
  }

  retryRun(): void {
    if (this.mode !== 'gameover') return;
    this.startRun(this.playerCount);
  }

  againFromVictory(): void {
    if (this.mode !== 'victory') return;
    this.startRun(this.playerCount);
  }

  returnToTitle(): void {
    this.showTitle();
  }

  private quitRun(): void {
    if (!this.world) {
      this.showTitle();
      return;
    }
    this.commitWorldStats();
    this.recordRun(false);
    this.showTitle();
  }

  /* ------------------------------------------------------------------ */
  /*  Pause                                                              */
  /* ------------------------------------------------------------------ */

  private pauseGame(): void {
    if (this.mode !== 'playing' || !this.world) return;
    this.background = 'world';
    this.setMode('paused');
    this.input.releaseAllTouch();
    this.input.reset();
    this.audio.pauseMusic();
    this.audio.playSfx('pause');
    this.blurActive();
    this.queueFocus('#screen-paused .pause-menu .menu-item');
    this.syncShell();
  }

  private resumeGame(): void {
    if (this.mode !== 'paused' || !this.world) return;
    this.background = 'world';
    this.setMode('playing');
    this.audio.resumeMusic();
    this.audio.playSfx('resume');
    this.input.reset();
    this.input.enabled = true;
    this.blurActive();
    this.syncShell();
  }

  private restartFromCheckpoint(): void {
    if (!this.world) return;
    const world = this.world;
    this.commitWorldStats();
    const scores: [number, number] = [
      world.players[0]?.score ?? 0,
      world.players[1]?.score ?? 0,
    ];
    const startLives = DIFFICULTIES[this.runDifficulty].startLives;
    this.beginStage(this.stageIndex, {
      scores,
      lives: [startLives, startLives],
      checkpoint: world.checkpointIndex,
      introMode: 'checkpoint',
    });
  }

  /* ------------------------------------------------------------------ */
  /*  Stats / high scores                                                */
  /* ------------------------------------------------------------------ */

  private commitWorldStats(): void {
    const world = this.world;
    if (!world || this.committedWorld === world) return;
    this.runKills += world.kills;
    this.runTime += world.stageTime;
    this.committedWorld = world;
  }

  private recordRun(completed: boolean): number {
    if (this.runRecorded) return this.lastRank;
    const world = this.world;
    if (!world) return -1;
    this.commitWorldStats();
    const score = world.totalScore;
    if (score <= 0 && !completed) {
      this.runRecorded = true;
      return -1;
    }
    const entry: ScoreEntry = {
      score,
      stage: completed ? STAGES.length : this.stageIndex + 1,
      completed,
      players: this.playerCount,
      difficulty: this.runDifficulty,
      date: new Date().toISOString().slice(0, 10),
      time: this.runTime,
      kills: this.runKills,
    };
    const result = addHighScore(entry);
    this.highScores = result.entries;
    this.lastRank = result.rank;
    this.runRecorded = true;
    this.updateTitleBest();
    this.renderScores();
    return result.rank;
  }

  /* ------------------------------------------------------------------ */
  /*  Game loop                                                          */
  /* ------------------------------------------------------------------ */

  private frame = (now: number): void => {
    if (!this.lastTime) this.lastTime = now;
    const delta = Math.min(0.1, Math.max(0, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.accumulator += delta;
    let steps = 0;
    while (this.accumulator >= STEP && steps < 6) {
      this.input.beginStep();
      this.update(STEP);
      this.input.endStep();
      this.accumulator -= STEP;
      steps++;
    }
    if (steps === 6) this.accumulator = 0;
    this.render();
    window.requestAnimationFrame(this.frame);
  };

  private update(dt: number): void {
    this.titleScene.update(dt);
    this.victoryScene.update(dt);
    const modeBeforePad = this.mode;
    this.handleGamepad();
    if (this.mode !== modeBeforePad) return;

    if (this.mode === 'intro') {
      this.introTimer -= dt;
      if (this.introTimer <= 0) this.startPlaying();
    } else if (this.mode === 'playing') {
      this.world?.update(dt, this.input);
    } else if (this.mode === 'continue') {
      this.updateContinueCountdown(dt);
    }
  }

  private handleGamepad(): void {
    const confirm = this.input.padConfirmPressed;
    const start = this.input.padStartPressed;
    if (!confirm && !start) return;
    const focused = document.activeElement;
    const focusedButton =
      focused instanceof HTMLButtonElement && focused.offsetParent !== null ? focused : null;

    switch (this.mode) {
      case 'playing':
        if (start) this.pauseGame();
        break;
      case 'title':
        if (confirm && focusedButton && focusedButton.closest('#screen-title')) {
          focusedButton.click();
        } else if (confirm || start) {
          this.startRun(1);
        }
        break;
      case 'paused':
        if (start) this.resumeGame();
        else if (confirm) {
          if (focusedButton && focusedButton.closest('#screen-paused')) focusedButton.click();
          else this.resumeGame();
        }
        break;
      case 'intro':
        if (confirm || start) this.skipIntro();
        break;
      case 'stageclear':
        if (confirm || start) this.advanceFromStageClear();
        break;
      case 'continue':
        if (confirm || start) this.continueRun();
        break;
      case 'gameover':
        if (confirm || start) this.retryRun();
        break;
      case 'victory':
        if (confirm || start) this.againFromVictory();
        break;
      case 'options':
      case 'howto':
      case 'scores':
        if (start) this.closeSubScreen();
        break;
    }
  }

  private updateContinueCountdown(dt: number): void {
    this.continueTimer -= dt;
    const count = Math.max(0, Math.ceil(this.continueTimer));
    if (count !== this.continueLastCount) {
      this.continueLastCount = count;
      byId('continue-count').textContent = String(count);
      if (count > 0) this.audio.playSfx('tick');
    }
    if (this.continueTimer <= 0) this.finalizeGameOver();
  }

  render(): void {
    this.ctx.imageSmoothingEnabled = false;
    if (this.background === 'title') {
      this.titleScene.draw(this.ctx, this.sprites, this.backdrops);
    } else if (this.background === 'victory') {
      this.victoryScene.draw(this.ctx, this.sprites, this.backdrops);
    } else if (this.world) {
      this.world.draw(this.ctx);
    } else {
      this.titleScene.draw(this.ctx, this.sprites, this.backdrops);
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Debug helpers for the automated browser checks                     */
  /* ------------------------------------------------------------------ */

  debugStart(players: 1 | 2 = 1): void {
    this.startRun(players);
  }

  debugSkipIntro(): void {
    this.skipIntro();
  }

  debugJumpToBoss(): void {
    const world = this.world;
    if (!world) return;
    const stage = world.stage;
    world.camera.x = stage.cameraLockX;
    for (const player of world.players) {
      player.alive = true;
      player.out = false;
      player.lives = Math.max(player.lives, 3);
      player.x = stage.bossTriggerX + 2;
      player.y = 176;
      player.vx = 0;
      player.vy = 0;
      player.onGround = false;
      player.invuln = Math.max(player.invuln, 1.5);
    }
  }

  debugKillBoss(): void {
    const world = this.world;
    if (!world?.boss || world.boss.dying) return;
    for (let i = 0; i < 12 && world.boss && !world.boss.dying; i++) {
      world.debugDamageBoss(99999);
    }
  }

  debugSetGodMode(value: boolean): void {
    this.debugGodMode = value;
    if (this.world) this.world.godMode = value;
  }
}

function applySettingsVolume(audio: AudioEngine, settings: GameSettings): void {
  audio.setVolumes(settings.musicVolume, settings.sfxVolume);
  audio.setMuted(settings.muted);
}

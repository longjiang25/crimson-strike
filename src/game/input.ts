export type PlayerAction = 'left' | 'right' | 'up' | 'down' | 'fire' | 'jump';

export interface PlayerControls {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  fire: boolean;
  jump: boolean;
  firePressed: boolean;
  jumpPressed: boolean;
}

interface KeyBinding {
  left: string[];
  right: string[];
  up: string[];
  down: string[];
  fire: string[];
  jump: string[];
}

const P1_KEYS: KeyBinding = {
  left: ['KeyA'],
  right: ['KeyD'],
  up: ['KeyW'],
  down: ['KeyS'],
  fire: ['KeyJ'],
  jump: ['KeyK'],
};

const SOLO_EXTRA_KEYS: KeyBinding = {
  left: ['ArrowLeft'],
  right: ['ArrowRight'],
  up: ['ArrowUp'],
  down: ['ArrowDown'],
  fire: ['KeyZ'],
  jump: ['KeyX'],
};

const P2_KEYS: KeyBinding = {
  left: ['ArrowLeft'],
  right: ['ArrowRight'],
  up: ['ArrowUp'],
  down: ['ArrowDown'],
  fire: ['Comma', 'Numpad1'],
  jump: ['Period', 'Numpad2'],
};

const GAMEPLAY_CODES = new Set([
  ...Object.values(P1_KEYS).flat(),
  ...Object.values(SOLO_EXTRA_KEYS).flat(),
  ...Object.values(P2_KEYS).flat(),
]);

const EMPTY_CONTROLS: PlayerControls = {
  left: false,
  right: false,
  up: false,
  down: false,
  fire: false,
  jump: false,
  firePressed: false,
  jumpPressed: false,
};

interface PadState {
  connected: boolean;
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  fire: boolean;
  jump: boolean;
  start: boolean;
  confirm: boolean;
}

const EMPTY_PAD: PadState = {
  connected: false,
  left: false,
  right: false,
  up: false,
  down: false,
  fire: false,
  jump: false,
  start: false,
  confirm: false,
};

function padEdge(cur: PadState, prev: PadState, key: 'fire' | 'jump' | 'start' | 'confirm'): boolean {
  return cur[key] && !prev[key];
}

export class Input {
  enabled = false;

  private keysDown = new Set<string>();
  private pendingPressed = new Set<string>();
  private stepPressed = new Set<string>();

  private bindingP1: KeyBinding = P1_KEYS;
  private bindingSoloExtra: KeyBinding = SOLO_EXTRA_KEYS;
  private bindingP2: KeyBinding = P2_KEYS;

  private touchHeld: Record<PlayerAction, number> = {
    left: 0,
    right: 0,
    up: 0,
    down: 0,
    fire: 0,
    jump: 0,
  };
  private pendingTouchPressed = new Set<PlayerAction>();
  private stepTouchPressed = new Set<PlayerAction>();
  private touchButtons = new Map<PlayerAction, HTMLButtonElement[]>();
  private activePointers = new Map<number, PlayerAction>();

  private padCur: PadState[] = [];
  private padPrev: PadState[] = [];
  private _padStartPressed = false;
  private _padConfirmPressed = false;

  constructor() {
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.bindTouch();
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }
    if (this.enabled && GAMEPLAY_CODES.has(event.code)) {
      event.preventDefault();
    }
    if (!event.repeat) {
      this.pendingPressed.add(event.code);
    }
    this.keysDown.add(event.code);
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    this.keysDown.delete(event.code);
  };

  private onBlur = (): void => {
    this.keysDown.clear();
    this.releaseAllTouch();
  };

  private onVisibility = (): void => {
    if (document.hidden) {
      this.keysDown.clear();
      this.releaseAllTouch();
    }
  };

  private bindTouch(): void {
    const nodes = document.querySelectorAll<HTMLButtonElement>('[data-touch]');
    for (const node of nodes) {
      const action = node.dataset.touch as PlayerAction | undefined;
      if (!action) continue;
      const list = this.touchButtons.get(action) ?? [];
      list.push(node);
      this.touchButtons.set(action, list);

      node.addEventListener('pointerdown', (event) => {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        event.preventDefault();
        node.setPointerCapture(event.pointerId);
        if (!this.activePointers.has(event.pointerId)) {
          this.activePointers.set(event.pointerId, action);
          if (this.touchHeld[action] === 0) {
            this.pendingTouchPressed.add(action);
          }
          this.touchHeld[action] += 1;
          this.refreshTouchClasses();
        }
      });
      const release = (event: PointerEvent): void => {
        const heldAction = this.activePointers.get(event.pointerId);
        if (!heldAction) return;
        this.activePointers.delete(event.pointerId);
        this.touchHeld[heldAction] = Math.max(0, this.touchHeld[heldAction] - 1);
        this.refreshTouchClasses();
      };
      node.addEventListener('pointerup', release);
      node.addEventListener('pointercancel', release);
      node.addEventListener('lostpointercapture', release);
      node.addEventListener('contextmenu', (event) => event.preventDefault());
    }
  }

  private refreshTouchClasses(): void {
    for (const [action, buttons] of this.touchButtons) {
      const down = this.touchHeld[action] > 0;
      for (const button of buttons) button.classList.toggle('is-down', down);
    }
  }

  releaseAllTouch(): void {
    this.activePointers.clear();
    for (const action of Object.keys(this.touchHeld) as PlayerAction[]) {
      this.touchHeld[action] = 0;
    }
    this.pendingTouchPressed.clear();
    this.stepTouchPressed.clear();
    this.refreshTouchClasses();
  }

  reset(): void {
    this.pendingPressed.clear();
    this.stepPressed.clear();
    this.releaseAllTouch();
    this._padStartPressed = false;
    this._padConfirmPressed = false;
  }

  /** Call at the start of every fixed step. */
  beginStep(): void {
    this.stepPressed = new Set(this.pendingPressed);
    this.pendingPressed.clear();
    this.stepTouchPressed = new Set(this.pendingTouchPressed);
    this.pendingTouchPressed.clear();

    this.padPrev = this.padCur;
    this.padCur = this.readPads();
    this._padStartPressed = false;
    this._padConfirmPressed = false;
    for (let i = 0; i < this.padCur.length; i++) {
      const cur = this.padCur[i];
      const prev = this.padPrev[i] ?? EMPTY_PAD;
      if (!cur?.connected) continue;
      if (padEdge(cur, prev, 'start')) this._padStartPressed = true;
      if (padEdge(cur, prev, 'confirm')) this._padConfirmPressed = true;
    }
  }

  endStep(): void {
    this.stepPressed.clear();
    this.stepTouchPressed.clear();
    this._padStartPressed = false;
    this._padConfirmPressed = false;
  }

  get padStartPressed(): boolean {
    return this._padStartPressed;
  }

  get padConfirmPressed(): boolean {
    return this._padConfirmPressed;
  }

  private readPads(): PadState[] {
    const raw = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    const out: PadState[] = [];
    for (let i = 0; i < 4; i++) {
      const gp = raw[i];
      if (!gp || !gp.connected) {
        out.push({ ...EMPTY_PAD });
        continue;
      }
      const axisX = gp.axes[0] ?? 0;
      const axisY = gp.axes[1] ?? 0;
      const dead = 0.38;
      const button = (index: number): boolean => gp.buttons[index]?.pressed ?? false;
      out.push({
        connected: true,
        left: button(14) || axisX < -dead,
        right: button(15) || axisX > dead,
        up: button(12) || axisY < -dead,
        down: button(13) || axisY > dead,
        fire: button(2) || button(5) || button(7),
        jump: button(0) || button(1),
        start: button(9),
        confirm: button(0),
      });
    }
    return out;
  }

  private heldFromBinding(binding: KeyBinding, action: PlayerAction): boolean {
    const codes = binding[action];
    for (const code of codes) {
      if (this.keysDown.has(code)) return true;
    }
    return false;
  }

  private pressedFromBinding(binding: KeyBinding, action: 'fire' | 'jump'): boolean {
    const codes = binding[action];
    for (const code of codes) {
      if (this.stepPressed.has(code)) return true;
    }
    return false;
  }

  getPlayerControls(player: 0 | 1, solo: boolean): PlayerControls {
    if (player === 1 && solo) return { ...EMPTY_CONTROLS };

    const primary = player === 0 ? this.bindingP1 : this.bindingP2;
    const extra = player === 0 && solo ? this.bindingSoloExtra : null;

    const readHeld = (action: PlayerAction): boolean => {
      if (this.heldFromBinding(primary, action)) return true;
      if (extra && this.heldFromBinding(extra, action)) return true;
      if (player === 0) return this.touchHeld[action] > 0;
      return false;
    };

    const readPressed = (action: 'fire' | 'jump'): boolean => {
      if (this.pressedFromBinding(primary, action)) return true;
      if (extra && this.pressedFromBinding(extra, action)) return true;
      if (player === 0 && this.stepTouchPressed.has(action)) return true;
      return false;
    };

    let left = readHeld('left');
    let right = readHeld('right');
    let up = readHeld('up');
    let down = readHeld('down');
    let fire = readHeld('fire');
    let jump = readHeld('jump');
    let firePressed = readPressed('fire');
    let jumpPressed = readPressed('jump');

    const padIndex = player === 0 ? this.firstConnectedPad() : 1;
    if (padIndex >= 0) {
      const cur = this.padCur[padIndex];
      const prev = this.padPrev[padIndex] ?? EMPTY_PAD;
      if (cur?.connected) {
        left ||= cur.left;
        right ||= cur.right;
        up ||= cur.up;
        down ||= cur.down;
        fire ||= cur.fire;
        jump ||= cur.jump;
        firePressed ||= padEdge(cur, prev, 'fire');
        jumpPressed ||= padEdge(cur, prev, 'jump');
      }
    }

    // Cancel opposing directions so holding both doesn't jitter.
    if (left && right) {
      left = false;
      right = false;
    }
    if (up && down) {
      // Let 'down' win for prone; players can let go to aim up.
      up = false;
    }

    return { left, right, up, down, fire, jump, firePressed, jumpPressed };
  }

  private firstConnectedPad(): number {
    for (let i = 0; i < this.padCur.length; i++) {
      if (this.padCur[i]?.connected) return i;
    }
    return -1;
  }
}

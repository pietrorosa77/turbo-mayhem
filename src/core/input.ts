export type Action =
  | 'up' | 'down' | 'left' | 'right'
  | 'front' | 'rear' | 'mine'
  | 'pause' | 'confirm' | 'back' | 'reset' | 'mute' | 'fps';

const CODE_MAP: Record<string, Action> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  KeyZ: 'front',
  KeyX: 'rear',
  KeyC: 'mine',
  Escape: 'pause',
  KeyP: 'pause',
  Enter: 'confirm',
  NumpadEnter: 'confirm',
  Backspace: 'back',
  KeyR: 'reset',
  KeyM: 'mute',
  KeyF: 'fps',
};

/** Letters are matched by character on Latin layouts so the fire keys still work on Dvorak/AZERTY/QWERTZ. */
const KEY_MAP: Record<string, Action> = {
  z: 'front',
  x: 'rear',
  c: 'mine',
  p: 'pause',
  r: 'reset',
  m: 'mute',
  f: 'fps',
};

const PREVENT = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Enter', 'Backspace']);

/**
 * One mapping per key event: on Latin layouts the typed letter wins (so Dvorak/AZERTY players press the
 * key labelled Z/X/C/P/R), everywhere else (Cyrillic, IME, arrows, Escape...) the physical key is used.
 */
export function actionsFor(e: Pick<KeyboardEvent, 'code' | 'key'>): Action[] {
  if (e.key.length === 1) {
    const letter = e.key.toLowerCase();
    if (letter >= 'a' && letter <= 'z') {
      const byKey = KEY_MAP[letter];
      return byKey ? [byKey] : [];
    }
  }
  const byCode = CODE_MAP[e.code];
  return byCode ? [byCode] : [];
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
}

export type PressListener = (action: Action, e: KeyboardEvent) => void;

export class Input {
  private readonly held = new Map<string, Action[]>();
  private readonly listeners = new Set<PressListener>();

  constructor() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.releaseAll);
    document.addEventListener('visibilitychange', this.releaseAll);
  }

  isDown(action: Action): boolean {
    for (const actions of this.held.values()) if (actions.includes(action)) return true;
    return false;
  }

  /** Subscribe to key presses (auto-repeat ignored). Returns an unsubscribe function. */
  onPress(fn: PressListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  releaseAll = (): void => {
    this.held.clear();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    const typing = isTyping(e.target);
    if (!typing && (PREVENT.has(e.code) || PREVENT.has(e.key))) e.preventDefault();
    if (typing && e.code !== 'Escape' && e.code !== 'ArrowUp' && e.code !== 'ArrowDown' && e.code !== 'Enter') return;
    const actions = actionsFor(e);
    if (!actions.length) return;
    this.held.set(e.code, actions);
    if (e.repeat) return;
    for (const action of actions) for (const fn of this.listeners) fn(action, e);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.held.delete(e.code);
  };
}

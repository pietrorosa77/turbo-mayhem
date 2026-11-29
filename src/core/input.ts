import { actionOf, tokenFor, type BindAction, type KeyBindings, type KeyLike } from './keymap';

/**
 * What a key press means. The first six are the menu keys, which never change: the arrows (and whatever keys
 * drive the car), Enter and Backspace. The rest are the actions the player can put on keys of their own choice.
 */
export type Action = 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back' | BindAction;

/** Keys with a fixed meaning that cannot be rebound. Escape pauses or goes back, in the race and in the menus. */
const FIXED = new Map<string, Action>([
  ['Escape', 'pause'],
  ['Enter', 'confirm'],
  ['NumpadEnter', 'confirm'],
  ['Backspace', 'back'],
]);

const ARROWS = new Map<string, Action>([
  ['ArrowUp', 'up'],
  ['ArrowDown', 'down'],
  ['ArrowLeft', 'left'],
  ['ArrowRight', 'right'],
]);

/** In the menus the keys that steer and accelerate the car also move the selection. */
const DRIVING_KEYS = new Map<BindAction, Action>([
  ['accel', 'up'],
  ['brake', 'down'],
  ['steerL', 'left'],
  ['steerR', 'right'],
]);

const PREVENT = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Enter', 'Backspace']);

/** Keys that still reach the game while a text box has the focus. */
const TYPING_KEYS = new Set(['Escape', 'ArrowUp', 'ArrowDown', 'Enter']);

/**
 * One meaning per key event. While racing (`playing`) a key does what it is bound to; in the menus the arrows
 * always navigate, so the screens stay usable whatever the arrows were bound to.
 */
export function actionsFor(e: KeyLike, bindings: KeyBindings, playing: boolean): Action[] {
  const fixed = FIXED.get(e.code);
  if (fixed) return [fixed];
  const token = tokenFor(e);
  const bound = token ? actionOf(bindings, token) : undefined;
  if (!playing) {
    const nav = ARROWS.get(e.code) ?? (bound && DRIVING_KEYS.get(bound));
    if (nav) return [nav];
  }
  return bound ? [bound] : [];
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
}

export type PressListener = (action: Action, e: KeyboardEvent) => void;

export interface InputContext {
  /** The keys in force right now. */
  bindings(): KeyBindings;
  /** True while a race is being driven, as opposed to a menu (or the pause screen) being up. */
  playing(): boolean;
}

export class Input {
  private readonly held = new Map<string, Action[]>();
  private readonly listeners = new Set<PressListener>();
  private captureFn: ((e: KeyboardEvent) => void) | null = null;

  constructor(private readonly context: InputContext) {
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

  /**
   * Hands the very next key press to `fn` instead of the game, for choosing a key. Returns a function that
   * stops waiting (harmless once the key has come).
   */
  capture(fn: (e: KeyboardEvent) => void): () => void {
    this.captureFn = fn;
    return () => {
      if (this.captureFn === fn) this.captureFn = null;
    };
  }

  releaseAll = (): void => {
    this.held.clear();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.captureFn) {
      e.preventDefault();
      if (e.repeat) return;
      const fn = this.captureFn;
      this.captureFn = null;
      fn(e);
      return;
    }
    const typing = isTyping(e.target);
    if (!typing && (PREVENT.has(e.code) || PREVENT.has(e.key))) e.preventDefault();
    if (typing && !TYPING_KEYS.has(e.code)) return;
    // Browser and system shortcuts (Ctrl+R, Cmd+F, Alt+Left...) are not game keys.
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const actions = actionsFor(e, this.context.bindings(), this.context.playing());
    if (!actions.length) return;
    // A key the player chose must not also scroll the page or open the browser's quick find.
    if (!typing && e.code !== 'Escape') e.preventDefault();
    this.held.set(e.code, actions);
    if (e.repeat) return;
    for (const action of actions) for (const fn of this.listeners) fn(action, e);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.held.delete(e.code);
  };
}

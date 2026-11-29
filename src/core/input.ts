import { actionOf, partsOf, tokenFor, type DriveAction, type KeyBindings, type KeyLike, type SystemAction } from './keymap';

/**
 * What a key press means. The menu keys never change: the arrows (and whatever keys drive a car), Enter and Backspace.
 * The rest are the actions the players can put on keys of their own choice.
 */
export type Action = 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back' | DriveAction | SystemAction;

/** A key press: what it means and which player pressed it (-1 for keys that belong to nobody, like the arrows or Esc). */
export interface Press {
  action: Action;
  player: number;
}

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

/** In the menus the keys that steer and accelerate a car also move the selection, whoever's car it is. */
const DRIVING_KEYS = new Map<string, Action>([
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
export function pressFor(e: KeyLike, bindings: KeyBindings, playing: boolean): Press | null {
  const fixed = FIXED.get(e.code);
  if (fixed) return { action: fixed, player: -1 };
  const token = tokenFor(e);
  const id = token ? actionOf(bindings, token) : undefined;
  const parts = id ? partsOf(id) : undefined;
  if (!playing) {
    const nav = ARROWS.get(e.code) ?? (parts ? DRIVING_KEYS.get(parts.action) : undefined);
    if (nav) return { action: nav, player: parts ? parts.player : -1 };
  }
  return parts ? { action: parts.action, player: parts.player } : null;
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
}

export type PressListener = (action: Action, player: number) => void;

export interface InputContext {
  /** The keys in force right now. */
  bindings(): KeyBindings;
  /** True while a race is being driven, as opposed to a menu (or the pause screen) being up. */
  playing(): boolean;
}

export class Input {
  private readonly held = new Map<string, Press>();
  private readonly listeners = new Set<PressListener>();
  private captureFn: ((e: KeyboardEvent) => void) | null = null;

  constructor(private readonly context: InputContext) {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.releaseAll);
    document.addEventListener('visibilitychange', this.releaseAll);
  }

  /** Whether one of the keys of `player` for `action` is being held. */
  isDown(player: number, action: Action): boolean {
    for (const press of this.held.values()) if (press.player === player && press.action === action) return true;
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
    const press = pressFor(e, this.context.bindings(), this.context.playing());
    if (!press) return;
    // A key the player chose must not also scroll the page or open the browser's quick find.
    if (!typing && e.code !== 'Escape') e.preventDefault();
    this.held.set(e.code, press);
    if (e.repeat) return;
    for (const fn of this.listeners) fn(press.action, press.player);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.held.delete(e.code);
  };
}

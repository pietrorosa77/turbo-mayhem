/**
 * Which keys do what. Pure data and rules, no DOM, so it can be tested and saved with the settings.
 *
 * A key is identified by a "token": the typed letter for a-z (so the key labelled Z is Z on Dvorak or AZERTY too),
 * otherwise the physical key name from KeyboardEvent.code ("ArrowUp", "Space", "Digit5", "Numpad4"...).
 */

export type BindAction = 'accel' | 'brake' | 'steerL' | 'steerR' | 'front' | 'rear' | 'mine' | 'reset' | 'pause' | 'mute' | 'fps';

export const BIND_ACTIONS: readonly BindAction[] = ['accel', 'brake', 'steerL', 'steerR', 'front', 'rear', 'mine', 'reset', 'pause', 'mute', 'fps'];

export const BIND_LABELS: Readonly<Record<BindAction, string>> = {
  accel: 'ACCELERATE',
  brake: 'BRAKE / REVERSE',
  steerL: 'STEER LEFT',
  steerR: 'STEER RIGHT',
  front: 'FRONT WEAPON',
  rear: 'REAR WEAPON',
  mine: 'DROP MINE',
  reset: 'RESET CAR',
  pause: 'PAUSE',
  mute: 'SOUND ON / OFF',
  fps: 'SHOW FRAME RATE',
};

/** Every action always has at least one key and at most this many. */
export const MAX_KEYS_PER_ACTION = 2;

export type KeyBindings = { readonly [A in BindAction]: readonly string[] };

export const DEFAULT_BINDINGS: KeyBindings = {
  accel: ['ArrowUp'],
  brake: ['ArrowDown'],
  steerL: ['ArrowLeft'],
  steerR: ['ArrowRight'],
  front: ['z'],
  rear: ['x'],
  mine: ['c'],
  reset: ['r'],
  pause: ['p'],
  mute: ['m'],
  fps: ['f'],
};

type Draft = Record<BindAction, string[]>;

function draftOf(map: KeyBindings): Draft {
  const out = {} as Draft;
  for (const action of BIND_ACTIONS) out[action] = [...map[action]];
  return out;
}

export function defaultBindings(): KeyBindings {
  return draftOf(DEFAULT_BINDINGS);
}

/* ------------------------------------------------------------------- keys */

export interface KeyLike {
  code: string;
  key: string;
}

/**
 * The key a keyboard event stands for, or null if it cannot be told. On Latin layouts the typed letter wins, on
 * other layouts (Cyrillic, Greek, IME...) the letter at the same place on a QWERTY keyboard is used.
 */
export function tokenFor(e: KeyLike): string | null {
  if (e.key.length === 1) {
    const typed = e.key.toLowerCase();
    if (/^[a-z]$/.test(typed)) return typed;
  }
  const physical = /^Key([A-Z])$/.exec(e.code);
  if (physical) return physical[1]!.toLowerCase();
  return e.code && e.code !== 'Unidentified' ? e.code : null;
}

/** Keys that may be bound, with the text shown for them. Anything else is kept for the menus or the browser. */
const NAMED_KEYS = new Map<string, string>([
  ['ArrowUp', '↑'],
  ['ArrowDown', '↓'],
  ['ArrowLeft', '←'],
  ['ArrowRight', '→'],
  ['Space', 'SPACE'],
  ['ShiftLeft', 'L-SHIFT'],
  ['ShiftRight', 'R-SHIFT'],
  ['Insert', 'INS'],
  ['Delete', 'DEL'],
  ['Home', 'HOME'],
  ['End', 'END'],
  ['PageUp', 'PG UP'],
  ['PageDown', 'PG DN'],
  ['Minus', '-'],
  ['Equal', '='],
  ['BracketLeft', '['],
  ['BracketRight', ']'],
  ['Backslash', '\\'],
  ['Semicolon', ';'],
  ['Quote', "'"],
  ['Backquote', '`'],
  ['Comma', ','],
  ['Period', '.'],
  ['Slash', '/'],
  ['IntlBackslash', '<'],
  ['NumpadAdd', 'NUM +'],
  ['NumpadSubtract', 'NUM -'],
  ['NumpadMultiply', 'NUM *'],
  ['NumpadDivide', 'NUM /'],
  ['NumpadDecimal', 'NUM .'],
]);

/**
 * Escape, Enter and Backspace always work the same in the menus; Tab moves the focus; Ctrl, Alt, the Windows/Command
 * key and the function keys belong to the browser and the system; the lock keys do not report being held.
 */
export function isBindable(token: string): boolean {
  return /^[a-z]$/.test(token) || /^(Digit|Numpad)\d$/.test(token) || NAMED_KEYS.has(token);
}

export function keyLabel(token: string): string {
  const digit = /^(Digit|Numpad)(\d)$/.exec(token);
  if (digit) return digit[1] === 'Digit' ? digit[2]! : `NUM ${digit[2]}`;
  return NAMED_KEYS.get(token) ?? token.toUpperCase();
}

/** The text for the first key of an action, which is the one shown on screen. */
export function bindingLabel(map: KeyBindings, action: BindAction): string {
  return keyLabel(map[action][0] ?? '');
}

/** The action a key is bound to. A key does one thing only, so there is at most one. */
export function actionOf(map: KeyBindings, token: string): BindAction | undefined {
  for (const action of BIND_ACTIONS) if (map[action].includes(token)) return action;
  return undefined;
}

/* ----------------------------------------------------------------- editing */

export type BindResult =
  | { ok: true; bindings: KeyBindings; note: string | null }
  | { ok: false; reason: string };

const refuse = (reason: string): BindResult => ({ ok: false, reason });

/**
 * Puts a key on an action, in the first or second key position (a position past the last key adds one).
 * A key that already does something else is swapped with the key being replaced; when the position was empty the
 * key is taken from the other action instead, unless that was its only key. Never changes the map it is given.
 */
export function bindKey(map: KeyBindings, action: BindAction, position: number, token: string): BindResult {
  if (!isBindable(token)) return refuse('That key is reserved - try another one');
  const keys = [...map[action]];
  const at = Math.max(0, Math.min(position, keys.length, MAX_KEYS_PER_ACTION - 1));
  const replaced = keys[at];
  if (replaced === token) return { ok: true, bindings: map, note: null };

  const draft = draftOf(map);
  const owner = actionOf(map, token);
  let note: string | null = null;

  if (owner === action) {
    // Already one of this action's keys: just change their order.
    if (replaced === undefined) return { ok: true, bindings: map, note: null };
    draft[action] = keys.map((k) => (k === token ? replaced : k === replaced ? token : k));
    return { ok: true, bindings: draft, note: null };
  }

  if (owner !== undefined) {
    const theirs = draft[owner];
    const index = theirs.indexOf(token);
    if (replaced !== undefined) {
      theirs[index] = replaced;
      note = `${BIND_LABELS[owner]} now uses ${keyLabel(replaced)}`;
    } else if (theirs.length > 1) {
      theirs.splice(index, 1);
      note = `${keyLabel(token)} taken from ${BIND_LABELS[owner]}`;
    } else {
      return refuse(`${keyLabel(token)} is the only key for ${BIND_LABELS[owner]}`);
    }
  }

  if (replaced === undefined) draft[action] = [...keys, token];
  else draft[action] = keys.map((k, i) => (i === at ? token : k));
  return { ok: true, bindings: draft, note };
}

/** Removes one of an action's keys. The last key cannot be removed: change it instead. */
export function clearKey(map: KeyBindings, action: BindAction, position: number): BindResult {
  const keys = map[action];
  if (position >= keys.length) return refuse('There is no key there');
  if (keys.length === 1) return refuse(`${BIND_LABELS[action]} needs a key - pick another one instead`);
  const draft = draftOf(map);
  draft[action] = keys.filter((_, i) => i !== position);
  return { ok: true, bindings: draft, note: null };
}

/** Checks bindings that came from storage. Anything off at all gives the defaults back, never a half-broken setup. */
export function sanitizeBindings(value: unknown): KeyBindings {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return defaultBindings();
  const source = value as Record<string, unknown>;
  const seen = new Set<string>();
  const out = {} as Draft;
  for (const action of BIND_ACTIONS) {
    const keys = source[action];
    if (!Array.isArray(keys) || keys.length < 1 || keys.length > MAX_KEYS_PER_ACTION) return defaultBindings();
    for (const key of keys) {
      if (typeof key !== 'string' || !isBindable(key) || seen.has(key)) return defaultBindings();
      seen.add(key);
    }
    out[action] = [...(keys as string[])];
  }
  return out;
}
